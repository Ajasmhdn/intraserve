const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { createApp } = require("../src/app");

const config = {
  NODE_ENV: "test",
  PORT: 4000,
  MONGO_URI: "mongodb://127.0.0.1:27017/intraserve_test",
  CLIENT_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "ticket-api-jwt-secret-that-is-at-least-32-characters",
  CSRF_SECRET: "ticket-api-csrf-secret-that-is-at-least-32-characters",
};

const users = {
  "aaaaaaaaaaaaaaaaaaaaaaa1": {
    _id: { toString: () => "aaaaaaaaaaaaaaaaaaaaaaa1" },
    name: "Employee",
    email: "employee@example.test",
    role: "employee",
    isActive: true,
    passwordHash: "hash",
  },
  "bbbbbbbbbbbbbbbbbbbbbbb1": {
    _id: { toString: () => "bbbbbbbbbbbbbbbbbbbbbbb1" },
    name: "Support A",
    email: "support-a@example.test",
    role: "support",
    isActive: true,
    passwordHash: "hash",
  },
  "bbbbbbbbbbbbbbbbbbbbbbb2": {
    _id: { toString: () => "bbbbbbbbbbbbbbbbbbbbbbb2" },
    name: "Support B",
    email: "support-b@example.test",
    role: "support",
    isActive: true,
    passwordHash: "hash",
  },
  "ccccccccccccccccccccccc1": {
    _id: { toString: () => "ccccccccccccccccccccccc1" },
    name: "Administrator",
    email: "admin@example.test",
    role: "admin",
    isActive: true,
    passwordHash: "hash",
  },
};

let server;
let baseUrl;
let ticket;
const comments = [];

const userModel = {
  findOne(query) {
    if (query._id) {
      return {
        lean: async () => users[query._id] || null,
      };
    }
    const found = Object.values(users).find(
      (user) => user.email === query.email && user.isActive === query.isActive,
    );
    return { select: async () => found || null };
  },
  findById(id) {
    return Promise.resolve(users[id] || null);
  },
  async findOneAndUpdate(query, update) {
    const user = users[query._id];
    if (
      !user ||
      user.role !== query.role ||
      user.isActive !== query.isActive
    ) return null;
    user.assignmentRevision = (user.assignmentRevision || 0) +
      update.$inc.assignmentRevision;
    return user;
  },
};

const ticketModel = {
  async create(input) {
    ticket = {
      _id: "aaaaaaaaaaaaaaaaaaaaaaaa",
      assignee: null,
      statusHistory: [{
        from: null,
        to: "Open",
        actor: input.owner,
        at: new Date(),
      }],
      assignmentHistory: [],
      ...input,
      save: async function () { return this; },
    };
    return ticket;
  },
  find(filter) {
    const chain = {
      sort() { return chain; },
      skip() { return chain; },
      limit() { return chain; },
      lean: async () => ticket ? [ticket] : [],
    };
    return chain;
  },
  async countDocuments() { return ticket ? 1 : 0; },
  findOne(filter) {
    if (!ticket) return { lean: async () => null };
    if (filter.status && filter.status.$nin &&
        ["Resolved", "Closed"].includes(ticket.status)) {
      return null;
    }
    if (filter.status && filter.status.$nin) return ticket;
    if (filter._id && String(filter._id) !== ticket._id) {
      return { lean: async () => null };
    }
    if (filter.owner && ticket.owner !== filter.owner) {
      return { lean: async () => null };
    }
    if (filter.assignee && ticket.assignee !== filter.assignee) {
      return { lean: async () => null };
    }
    if (filter.status && ticket.status !== filter.status) {
      return { lean: async () => null };
    }
    return { lean: async () => ticket };
  },
  async findById(id) {
    return ticket && ticket._id === id ? ticket : null;
  },
};

const commentModel = {
  async create(input) {
    const comment = { ...input, _id: "bbbbbbbbbbbbbbbbbbbbbbbb" };
    comments.push(comment);
    return comment;
  },
  find() {
    const chain = {
      sort() { return chain; },
      lean: async () => [...comments],
    };
    return chain;
  },
};

before(async () => {
  server = createServer(
    createApp({
      config,
      userModel,
      ticketModel,
      commentModel,
      comparePassword: async (candidate) => candidate === "correct-password",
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
  const session = response.headers.get("set-cookie").split(";")[0];
  return {
    csrf,
    cookies: `${csrf.cookie}; ${session}`,
  };
}

test("unauthenticated ticket access is rejected", async () => {
  const response = await fetch(`${baseUrl}/api/tickets`);
  assert.equal(response.status, 401);
});

test("employee can create a ticket and owner cannot be supplied", async () => {
  const auth = await login("employee@example.test");
  const response = await fetch(`${baseUrl}/api/tickets`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: config.CLIENT_ORIGIN,
      cookie: auth.cookies,
      "x-csrf-token": auth.csrf.token,
    },
    body: JSON.stringify({
      title: "Printer issue",
      description: "The office printer is unavailable.",
      category: "IT Support",
      owner: "ccccccccccccccccccccccc1",
    }),
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "INVALID_INPUT");

  const allowed = await fetch(`${baseUrl}/api/tickets`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: config.CLIENT_ORIGIN,
      cookie: auth.cookies,
      "x-csrf-token": auth.csrf.token,
    },
    body: JSON.stringify({
      title: "Printer issue",
      description: "The office printer is unavailable.",
      category: "IT Support",
    }),
  });
  assert.equal(allowed.status, 201);
  const payload = await allowed.json();
  assert.equal(payload.data.ticket.owner, "aaaaaaaaaaaaaaaaaaaaaaa1");
  assert.equal(payload.data.ticket.status, "Open");
});

test("admin assignment, support transition and former assignee loss are enforced", async () => {
  const adminAuth = await login("admin@example.test");
  const assigned = await fetch(
    `${baseUrl}/api/tickets/aaaaaaaaaaaaaaaaaaaaaaaa/assignment`,
    {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: config.CLIENT_ORIGIN,
        cookie: adminAuth.cookies,
        "x-csrf-token": adminAuth.csrf.token,
      },
      body: JSON.stringify({ assigneeId: "bbbbbbbbbbbbbbbbbbbbbbb1" }),
    },
  );
  const assignedPayload = await assigned.json();
  assert.equal(assigned.status, 200, JSON.stringify(assignedPayload));
  assert.equal(assignedPayload.data.ticket.status, "Assigned");

  const supportAuth = await login("support-a@example.test");
  const progress = await fetch(
    `${baseUrl}/api/tickets/aaaaaaaaaaaaaaaaaaaaaaaa/status`,
    {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: config.CLIENT_ORIGIN,
        cookie: supportAuth.cookies,
        "x-csrf-token": supportAuth.csrf.token,
      },
      body: JSON.stringify({ status: "In Progress" }),
    },
  );
  assert.equal(progress.status, 200);

  const reassign = await fetch(
    `${baseUrl}/api/tickets/aaaaaaaaaaaaaaaaaaaaaaaa/assignment`,
    {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: config.CLIENT_ORIGIN,
        cookie: adminAuth.cookies,
        "x-csrf-token": adminAuth.csrf.token,
      },
      body: JSON.stringify({ assigneeId: "bbbbbbbbbbbbbbbbbbbbbbb2" }),
    },
  );
  assert.equal(reassign.status, 200);

  const formerAssignee = await fetch(
    `${baseUrl}/api/tickets/aaaaaaaaaaaaaaaaaaaaaaaa`,
    {
      headers: {
        origin: config.CLIENT_ORIGIN,
        cookie: supportAuth.cookies,
      },
    },
  );
  assert.equal(formerAssignee.status, 404);

  const newAssignee = await login("support-b@example.test");
  const detail = await fetch(
    `${baseUrl}/api/tickets/aaaaaaaaaaaaaaaaaaaaaaaa`,
    {
      headers: {
        origin: config.CLIENT_ORIGIN,
        cookie: newAssignee.cookies,
      },
    },
  );
  assert.equal(detail.status, 200);
});

test("admin status update and reopen reason validation are enforced", async () => {
  const adminAuth = await login("admin@example.test");
  const adminStatus = await fetch(
    `${baseUrl}/api/tickets/aaaaaaaaaaaaaaaaaaaaaaaa/status`,
    {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: config.CLIENT_ORIGIN,
        cookie: adminAuth.cookies,
        "x-csrf-token": adminAuth.csrf.token,
      },
      body: JSON.stringify({ status: "Resolved" }),
    },
  );
  assert.equal(adminStatus.status, 403);

  ticket.status = "Resolved";
  const employeeAuth = await login("employee@example.test");
  const reopen = await fetch(
    `${baseUrl}/api/tickets/aaaaaaaaaaaaaaaaaaaaaaaa/status`,
    {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: config.CLIENT_ORIGIN,
        cookie: employeeAuth.cookies,
        "x-csrf-token": employeeAuth.csrf.token,
      },
      body: JSON.stringify({ status: "In Progress" }),
    },
  );
  assert.equal(reopen.status, 400);
  assert.equal((await reopen.json()).error.code, "REOPEN_REASON_REQUIRED");
});

test("comment authorization follows ticket scope", async () => {
  ticket.owner = "aaaaaaaaaaaaaaaaaaaaaaa1";
  ticket.assignee = "bbbbbbbbbbbbbbbbbbbbbbb2";
  ticket.status = "In Progress";

  const employeeAuth = await login("employee@example.test");
  const employeeComment = await fetch(
    `${baseUrl}/api/tickets/aaaaaaaaaaaaaaaaaaaaaaaa/comments`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: config.CLIENT_ORIGIN,
        cookie: employeeAuth.cookies,
        "x-csrf-token": employeeAuth.csrf.token,
      },
      body: JSON.stringify({ body: "Please provide an update." }),
    },
  );
  assert.equal(employeeComment.status, 201);

  const adminAuth = await login("admin@example.test");
  const adminComment = await fetch(
    `${baseUrl}/api/tickets/aaaaaaaaaaaaaaaaaaaaaaaa/comments`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: config.CLIENT_ORIGIN,
        cookie: adminAuth.cookies,
        "x-csrf-token": adminAuth.csrf.token,
      },
      body: JSON.stringify({ body: "Administrative note" }),
    },
  );
  assert.equal(adminComment.status, 403);
});
