const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createUserService } = require("../src/users/service");

const admin = { id: "aaaaaaaaaaaaaaaaaaaaaaaa", role: "admin" };
const employee = { id: "bbbbbbbbbbbbbbbbbbbbbbbb", role: "employee" };
const support = { id: "cccccccccccccccccccccccc", role: "support" };

function makeUser(overrides = {}) {
  return {
    _id: "dddddddddddddddddddddddd",
    name: "Support User",
    email: "support@example.test",
    role: "support",
    isActive: true,
    deactivatedAt: null,
    accountHistory: [],
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    save: async function () { return this; },
    ...overrides,
  };
}

function makeStore({ user = makeUser(), activeAssignments = 0 } = {}) {
  const created = [];
  let lastFilter;
  const User = {
    async create(input) {
      created.push(input);
      return makeUser({ ...input, _id: "eeeeeeeeeeeeeeeeeeeeeeee" });
    },
    find(filter) {
      lastFilter = filter;
      const chain = {
        select() { return chain; },
        sort() { return chain; },
        skip() { return chain; },
        limit() { return chain; },
        lean: async () => [user],
      };
      return chain;
    },
    async countDocuments() { return 1; },
    async findById() { return user; },
  };
  const Ticket = {
    async countDocuments(filter) {
      assert.deepEqual(filter, {
        assignee: user._id,
        status: { $nin: ["Resolved", "Closed"] },
      });
      return activeAssignments;
    },
  };
  return { User, Ticket, created, getFilter: () => lastFilter, user };
}

test("user creation is administrator-only, allowlisted, hashed, and excludes sensitive fields", async () => {
  const store = makeStore();
  const service = createUserService({
    ...store,
    hashPassword: async (value, rounds) => `hash:${rounds}:${value}`,
  });
  const result = await service.createUser(admin, {
    name: "New Employee",
    email: "NEW@example.test",
    password: "a-long-demo-password",
    role: "employee",
  });
  assert.equal(result.email, "new@example.test");
  assert.equal(result.role, "employee");
  assert.equal("passwordHash" in result, false);
  assert.equal("password" in result, false);
  assert.equal(store.created[0].passwordHash, "hash:12:a-long-demo-password");
  assert.equal("password" in store.created[0], false);
  assert.equal(store.created[0].accountHistory[0].action, "created");
  assert.equal(store.created[0].accountHistory[0].actor, admin.id);

  await assert.rejects(
    service.createUser(employee, {}),
    (error) => error.status === 403,
  );
  await assert.rejects(
    service.createUser(admin, {
      name: "Admin",
      email: "admin@example.test",
      password: "a-long-demo-password",
      role: "admin",
    }),
    (error) => error.status === 400,
  );
  await assert.rejects(
    service.createUser(admin, {
      name: "Employee",
      email: "employee@example.test",
      password: "a-long-demo-password",
      role: "employee",
      isActive: false,
    }),
    (error) => error.status === 400,
  );
});

test("duplicate account emails return a safe conflict", async () => {
  const store = makeStore();
  store.User.create = async () => {
    const error = new Error("duplicate key");
    error.code = 11000;
    throw error;
  };
  const service = createUserService(store);
  await assert.rejects(
    service.createUser(admin, {
      name: "Duplicate",
      email: "support@example.test",
      password: "a-long-demo-password",
      role: "employee",
    }),
    (error) => error.status === 409 && error.code === "EMAIL_IN_USE",
  );
});

test("user listing applies validated filters and returns paginated safe profiles", async () => {
  const store = makeStore();
  const service = createUserService(store);
  const result = await service.listUsers(admin, {
    page: "2",
    limit: "10",
    role: "support",
    isActive: "false",
    q: "support",
  });

  assert.equal(result.page, 2);
  assert.equal(result.limit, 10);
  assert.equal(result.total, 1);
  assert.equal(result.items[0].email, "support@example.test");
  assert.equal("passwordHash" in result.items[0], false);
  assert.equal(store.getFilter().role, "support");
  assert.equal(store.getFilter().isActive, false);
  assert.equal(store.getFilter().$or[0].name.source, "support");

  await assert.rejects(
    service.listUsers(employee, {}),
    (error) => error.status === 403,
  );
  await assert.rejects(
    service.listUsers(admin, { limit: "1000" }),
    (error) => error.status === 400,
  );
});

test("support deactivation is blocked until unresolved assigned tickets are reassigned", async () => {
  const store = makeStore({ activeAssignments: 2 });
  const service = createUserService(store);
  await assert.rejects(
    service.updateAccountStatus(admin, store.user._id, { isActive: false }),
    (error) => error.status === 409 && error.code === "ACTIVE_TICKETS_REMAIN",
  );
  assert.equal(store.user.isActive, true);
  assert.equal(store.user.accountHistory.length, 0);

  const clearStore = makeStore({ activeAssignments: 0 });
  const clearService = createUserService(clearStore);
  const deactivated = await clearService.updateAccountStatus(
    admin,
    clearStore.user._id,
    { isActive: false },
  );
  assert.equal(deactivated.isActive, false);
  assert.ok(deactivated.deactivatedAt instanceof Date);
  assert.equal(clearStore.user.sessionVersion, 1);
  assert.equal(clearStore.user.assignmentRevision, 1);
  assert.deepEqual(clearStore.user.accountHistory[0], {
    action: "deactivated",
    actor: admin.id,
    at: clearStore.user.accountHistory[0].at,
  });
  assert.ok(clearStore.user.accountHistory[0].at instanceof Date);
});

test("reactivation is audited, state changes are idempotent, and administrators are protected", async () => {
  const inactive = makeUser({ isActive: false, deactivatedAt: new Date() });
  const store = makeStore({ user: inactive });
  const service = createUserService(store);
  const reactivated = await service.updateAccountStatus(admin, inactive._id, { isActive: true });
  assert.equal(reactivated.isActive, true);
  assert.equal(reactivated.deactivatedAt, null);
  assert.equal(inactive.accountHistory[0].action, "reactivated");
  assert.equal(inactive.accountHistory[0].actor, admin.id);

  const historyLength = inactive.accountHistory.length;
  await service.updateAccountStatus(admin, inactive._id, { isActive: true });
  assert.equal(inactive.accountHistory.length, historyLength);

  const adminUser = makeUser({ role: "admin" });
  const adminStore = makeStore({ user: adminUser });
  await assert.rejects(
    createUserService(adminStore).updateAccountStatus(admin, adminUser._id, { isActive: false }),
    (error) => error.status === 403 && error.code === "PROTECTED_ACCOUNT",
  );
  await assert.rejects(
    service.updateAccountStatus(support, inactive._id, { isActive: false }),
    (error) => error.status === 403,
  );
});
