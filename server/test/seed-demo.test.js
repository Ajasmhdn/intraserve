const { test } = require("node:test");
const assert = require("node:assert/strict");
const { getDemoAccounts, seedDemoAccounts } = require("../src/seed-demo");

const enabledDemoEnv = {
  NODE_ENV: "development",
  DEMO_ACCOUNTS_ENABLED: "true",
  DEMO_EMPLOYEE_NAME: "Demo Employee",
  DEMO_EMPLOYEE_EMAIL: "EMPLOYEE@example.test",
  DEMO_EMPLOYEE_PASSWORD: "employee-demo-password",
  DEMO_SUPPORT_NAME: "Demo Support",
  DEMO_SUPPORT_EMAIL: "SUPPORT@example.test",
  DEMO_SUPPORT_PASSWORD: "support-demo-password",
};

test("demo seeding is disabled by default and prohibited in production", async () => {
  assert.deepEqual(getDemoAccounts({ NODE_ENV: "development" }), []);
  const result = await seedDemoAccounts({ source: { NODE_ENV: "development" } });
  assert.deepEqual(result, { created: 0, skipped: true });

  assert.throws(
    () => getDemoAccounts({ ...enabledDemoEnv, NODE_ENV: "production" }),
    /prohibited in production/,
  );
});

test("demo seeding requires valid demo-only account inputs", () => {
  assert.throws(
    () => getDemoAccounts({ ...enabledDemoEnv, DEMO_SUPPORT_PASSWORD: "" }),
    /Set valid DEMO_SUPPORT_NAME, DEMO_SUPPORT_EMAIL, and DEMO_SUPPORT_PASSWORD/,
  );
  assert.deepEqual(
    getDemoAccounts(enabledDemoEnv).map(({ email, role }) => ({ email, role })),
    [
      { email: "employee@example.test", role: "employee" },
      { email: "support@example.test", role: "support" },
    ],
  );
});

test("demo seed creates only employee and support accounts and is idempotent", async () => {
  const records = new Map();
  const created = [];
  const UserModel = {
    async findOne({ email }) {
      return records.get(email) || null;
    },
    async create(input) {
      created.push(input);
      records.set(input.email, input);
      return input;
    },
  };
  const options = {
    source: enabledDemoEnv,
    UserModel,
    hashPassword: async (password, rounds) => `hash:${rounds}:${password}`,
  };

  assert.deepEqual(await seedDemoAccounts(options), { created: 2, skipped: false });
  assert.deepEqual(await seedDemoAccounts(options), { created: 0, skipped: false });
  assert.deepEqual(created.map(({ role }) => role), ["employee", "support"]);
  assert.equal(created[0].passwordHash, "hash:12:employee-demo-password");
  assert.equal("password" in created[0], false);
});
