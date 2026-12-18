const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { createApp } = require("../src/app");

const config = {
  NODE_ENV: "test",
  PORT: 4000,
  MONGO_URI: "mongodb://127.0.0.1:27017/intraserve_test",
  CLIENT_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "user-api-jwt-secret-that-is-at-least-32-characters",
  CSRF_SECRET: "user-api-csrf-secret-that-is-at-least-32-characters",
};

const ids = {
  employee: "aaaaaaaaaaaaaaaaaaaaaaa1",
  support: "bbbbbbbbbbbbbbbbbbbbbbb1",
  support2: "bbbbbbbbbbbbbbbbbbbbbbb2",
  admin: "ccccccccccccccccccccccc1",
  newUser: "ddddddddddddddddddddddd1",
  ticket: "eeeeeeeeeeeeeeeeeeeeeee1",
};

function makeUser(id, role, name, email) {
  return {
    _id: id,
    name,
    email,
    role,
    passwordHash: "hashed-password",
    isActive: true,
    deactivatedAt: null,
    sessionVersion: 0,
    assignmentRevision: 0,
    accountHistory: [],
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    async save() {
      users.set(id, this);
      return this;
    },
  };
}

const users = new Map([
  [ids.employee, makeUser(ids.employee, "employee", "Employee", "employee@example.test")],
  [ids.support, makeUser(ids.support, "support", "Support", "support@example.test")],
  [ids.support2, makeUser(ids.support2, "support", "Support 2", "support2@example.test")],
  [ids.admin, makeUser(ids.admin, "admin", "Administrator", "admin@example.test")],
]);
const ticket = {
  _id: ids.ticket,
  assignee: ids.support,
  status: "Assigned",
  assignmentHistory: [],
  statusHistory: [],
  async save() { return this; },
};
let dashboardMatch;
let server;
let baseUrl;

const userModel = {
  findOne(query) {
    if (query._id) {
      const user = users.get(query._id);
      return {
        lean: async () => user || null,
        select: async () => user || null,
      };
    }
    const user = [...users.values()].find((candidate) =>
      candidate.email === query.email &&
      (query.isActive === undefined || candidate.isActive === query.isActive),
    );
    return { select: async () => user || null };
  },
  async findOneAndUpdate(query, update) {
    const user = users.get(query._id);
    if (
      !user ||
      user.role !== query.role ||
      user.isActive !== query.isActive
    ) return null;
    user.assignmentRevision += update.$inc.assignmentRevision;
    return user;
  },
  async findById(id) {
    return users.get(id) || null;
  },
  find(filter) {
    const chain = {
      select() { return chain; },
      sort() { return chain; },
      skip() { return chain; },
      limit() { return chain; },
      lean: async () => [...users.values()].filter((user) => {
        if (filter.role && user.role !== filter.role) return false;
        if (filter.isActive !== undefined && user.isActive !== filter.isActive) return false;
        return true;
      }),
    };
    return chain;
  },
  async countDocuments(filter) {
    return [...users.values()].filter((user) =>
      (!filter.role || user.role === filter.role) &&
      (filter.isActive === undefined || user.isActive === filter.isActive),
    ).length;
  },
  async create(input) {
    const user = makeUser(
      ids.newUser,
      input.role,
      input.name,
      input.email,
    );
    Object.assign(user, input);
    users.set(ids.newUser, user);
    return user;
  },
};

const ticketModel = {
  async countDocuments(filter) {
    return ticket.assignee === filter.assignee &&
      !["Resolved", "Closed"].includes(ticket.status)
      ? 1
      : 0;
  },
  findOne(filter) {
    if (filter._id !== ticket._id) return null;
    if (
      filter.status?.$nin &&
      filter.status.$nin.includes(ticket.status)
    ) return null;
    return ticket;
  },
  async aggregate(pipeline) {
    dashboardMatch = pipeline[0].$match;
    return [{ _id: "Open", count: 1 }];
  },
};

before(async () => {
  server = createServer(
    createApp({
      config,
      userModel,
      ticketModel,
      commentModel: {},
      comparePassword: async (candidate) => candidate === "correct-password",
      hashPassword: async (password) => `hashed:${password}`,
    }),
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

async function getCsrf() {
  const response = await fetch(`${baseUrl}/api/auth/csrf`);
  const payload = await response.json();
  return {
    cookie: response.headers.get("set-cookie").split(";")[0],
    token: payload.data.csrfToken,
  };
}

async function login(email) {
  const csrf = await getCsrf();
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: config.CLIENT_ORIGIN,
      cookie: csrf.cookie,
      "x-csrf-token": csrf.token,
    },
    body: JSON.stringify({ email, password: "correct-password" }),
  });
  assert.equal(response.status, 200);
  return {
    csrf,
    cookies: `${csrf.cookie}; ${response.headers.get("set-cookie").split(";")[0]}`,
  };
}

function mutationHeaders(auth) {
  return {
    "content-type": "application/json",
    origin: config.CLIENT_ORIGIN,
    cookie: auth.cookies,
    "x-csrf-token": auth.csrf.token,
  };
}

test("user APIs are admin-only and never return password hashes", async () => {
  const unauthenticated = await fetch(`${baseUrl}/api/users`);
  assert.equal(unauthenticated.status, 401);

  const employeeAuth = await login("employee@example.test");
  const forbidden = await fetch(`${baseUrl}/api/users`, {
    headers: { cookie: employeeAuth.cookies },
  });
  assert.equal(forbidden.status, 403);

  const supportAuth = await login("support@example.test");
  const supportCreate = await fetch(`${baseUrl}/api/users`, {
    method: "POST",
    headers: mutationHeaders(supportAuth),
    body: JSON.stringify({
      name: "Another Employee",
      email: "another@example.test",
      password: "a-long-demo-password",
      role: "employee",
    }),
  });
  assert.equal(supportCreate.status, 403);

  const adminAuth = await login("admin@example.test");
  const created = await fetch(`${baseUrl}/api/users`, {
    method: "POST",
    headers: mutationHeaders(adminAuth),
    body: JSON.stringify({
      name: "New Support",
      email: "NEW-SUPPORT@example.test",
      password: "a-long-demo-password",
      role: "support",
    }),
  });
  assert.equal(created.status, 201);
  const createdPayload = await created.json();
  assert.equal(createdPayload.data.user.email, "new-support@example.test");
  assert.equal("passwordHash" in createdPayload.data.user, false);

  const list = await fetch(`${baseUrl}/api/users?role=support&limit=1`, {
    headers: { cookie: adminAuth.cookies },
  });
  assert.equal(list.status, 200);
  const listPayload = await list.json();
  assert.equal(listPayload.data.limit, 1);
  assert.equal(listPayload.data.items.some((user) => "passwordHash" in user), false);
});

test("support deactivation requires reassignment and invalidates prior sessions after reactivation", async () => {
  const adminAuth = await login("admin@example.test");
  const supportAuth = await login("support@example.test");
  const endpoint = `${baseUrl}/api/users/${ids.support}/status`;

  const blocked = await fetch(endpoint, {
    method: "PATCH",
    headers: mutationHeaders(adminAuth),
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(blocked.status, 409);
  assert.equal((await blocked.json()).error.code, "ACTIVE_TICKETS_REMAIN");

  const reassigned = await fetch(`${baseUrl}/api/tickets/${ids.ticket}/assignment`, {
    method: "PATCH",
    headers: mutationHeaders(adminAuth),
    body: JSON.stringify({ assigneeId: ids.support2 }),
  });
  assert.equal(reassigned.status, 200);
  assert.equal(ticket.assignee, ids.support2);

  const deactivated = await fetch(endpoint, {
    method: "PATCH",
    headers: mutationHeaders(adminAuth),
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(deactivated.status, 200);
  assert.equal((await deactivated.json()).data.user.isActive, false);
  assert.equal(users.get(ids.support).sessionVersion, 1);

  const deniedSession = await fetch(`${baseUrl}/api/dashboard/stats`, {
    headers: { cookie: supportAuth.cookies },
  });
  assert.equal(deniedSession.status, 401);

  const reactivated = await fetch(endpoint, {
    method: "PATCH",
    headers: mutationHeaders(adminAuth),
    body: JSON.stringify({ isActive: true }),
  });
  assert.equal(reactivated.status, 200);
  assert.equal((await reactivated.json()).data.user.isActive, true);

  const staleSession = await fetch(`${baseUrl}/api/dashboard/stats`, {
    headers: { cookie: supportAuth.cookies },
  });
  assert.equal(staleSession.status, 401);
});

test("dashboard stats endpoint scopes employees and support to their own tickets", async () => {
  const unauthenticated = await fetch(`${baseUrl}/api/dashboard/stats`);
  assert.equal(unauthenticated.status, 401);

  const employeeAuth = await login("employee@example.test");
  const employeeStats = await fetch(`${baseUrl}/api/dashboard/stats`, {
    headers: { cookie: employeeAuth.cookies },
  });
  assert.equal(employeeStats.status, 200);
  assert.deepEqual(dashboardMatch, { owner: ids.employee });

  const supportAuth = await login("support@example.test");
  const supportStats = await fetch(`${baseUrl}/api/dashboard/stats`, {
    headers: { cookie: supportAuth.cookies },
  });
  assert.equal(supportStats.status, 200);
  assert.deepEqual(dashboardMatch, { assignee: ids.support });

  const adminAuth = await login("admin@example.test");
  const adminStats = await fetch(`${baseUrl}/api/dashboard/stats`, {
    headers: { cookie: adminAuth.cookies },
  });
  assert.equal(adminStats.status, 200);
  assert.deepEqual(dashboardMatch, {});
});
