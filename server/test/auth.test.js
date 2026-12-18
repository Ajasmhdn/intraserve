const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { createApp } = require("../src/app");
const { isValidCsrfToken, createCsrfToken } = require("../src/auth/csrf");
const { sessionCookieOptions } = require("../src/auth/routes");
const { getSeedAdmin } = require("../src/seed-admin");
const { loadConfig } = require("../src/config/env");

const config = {
  NODE_ENV: "test",
  PORT: 4000,
  MONGO_URI: "mongodb://127.0.0.1:27017/intraserve_test",
  CLIENT_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "test-jwt-secret-that-is-at-least-32-characters",
  CSRF_SECRET: "test-csrf-secret-that-is-at-least-32-characters",
};

const employee = {
  _id: { toString: () => "user-1" },
  name: "Test Employee",
  email: "employee@example.test",
  role: "employee",
  isActive: true,
  passwordHash: "hashed-password",
};

let server;
let baseUrl;
let activeUser = { ...employee };
let loginUser = { ...employee };

const userModel = {
  findOne(query) {
    const found =
      loginUser &&
      loginUser.email === query.email &&
      loginUser.isActive === query.isActive
        ? loginUser
        : null;
    return { select: async () => found };
  },
  async findById(id) {
    return activeUser && id === activeUser._id.toString() ? activeUser : null;
  },
};

before(async () => {
  activeUser = { ...employee };
  loginUser = { ...employee };
  server = createServer(
    createApp({
      config,
      userModel,
      comparePassword: async (candidate, hash) =>
        candidate === "correct-password" && hash === "hashed-password",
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
  const cookie = response.headers.get("set-cookie").split(";")[0];
  return { cookie, token: payload.data.csrfToken };
}

test("CSRF token is signed and cannot be altered", () => {
  const token = createCsrfToken(config.CSRF_SECRET);
  assert.equal(isValidCsrfToken(token, config.CSRF_SECRET), true);
  assert.equal(isValidCsrfToken(`${token}x`, config.CSRF_SECRET), false);
  assert.equal(isValidCsrfToken(token, "a-different-secret-long-enough-to-work"), false);
});

test("session cookie is HttpOnly, SameSite lax, and Secure in production", () => {
  const options = sessionCookieOptions({ NODE_ENV: "production" });
  assert.equal(options.httpOnly, true);
  assert.equal(options.secure, true);
  assert.equal(options.sameSite, "lax");
  assert.equal(options.path, "/");
});

test("environment configuration rejects missing secrets and database URI", () => {
  assert.throws(() => loadConfig({}), /Invalid environment configuration/);
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: "test",
        CLIENT_ORIGIN: "http://localhost:5173",
        JWT_SECRET: config.JWT_SECRET,
        CSRF_SECRET: config.CSRF_SECRET,
      }),
    /Invalid environment configuration/,
  );
});

test("login rejects bad credentials and returns a safe profile for valid credentials", async () => {
  const csrf = await getCsrf();
  const badResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: config.CLIENT_ORIGIN,
      cookie: csrf.cookie,
      "x-csrf-token": csrf.token,
    },
    body: JSON.stringify({ email: employee.email, password: "wrong-password" }),
  });
  assert.equal(badResponse.status, 401);
  assert.deepEqual((await badResponse.json()).error, {
    code: "INVALID_CREDENTIALS",
    message: "Email or password is incorrect.",
  });

  const goodResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: config.CLIENT_ORIGIN,
      cookie: csrf.cookie,
      "x-csrf-token": csrf.token,
    },
    body: JSON.stringify({ email: employee.email, password: "correct-password" }),
  });
  assert.equal(goodResponse.status, 200);
  assert.deepEqual((await goodResponse.json()).data.user, {
    id: "user-1",
    name: "Test Employee",
    email: employee.email,
    role: "employee",
  });
  const sessionCookie = goodResponse.headers
    .get("set-cookie")
    .split(";")[0];
  assert.match(sessionCookie, /^intraserve_session=/);
  assert.doesNotMatch(sessionCookie, /passwordHash/);
});

test("login rejects invalid fields and unknown body fields", async () => {
  const csrf = await getCsrf();
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: config.CLIENT_ORIGIN,
      cookie: csrf.cookie,
      "x-csrf-token": csrf.token,
    },
    body: JSON.stringify({
      email: employee.email,
      password: "correct-password",
      role: "admin",
    }),
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "INVALID_INPUT");
});

test("login requires a valid CSRF token and the configured origin", async () => {
  const csrf = await getCsrf();
  const invalidOrigin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://untrusted.example",
      cookie: csrf.cookie,
      "x-csrf-token": csrf.token,
    },
    body: JSON.stringify({ email: employee.email, password: "correct-password" }),
  });
  assert.equal(invalidOrigin.status, 403);

  const missingHeader = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: config.CLIENT_ORIGIN,
      cookie: csrf.cookie,
    },
    body: JSON.stringify({ email: employee.email, password: "correct-password" }),
  });
  assert.equal(missingHeader.status, 403);
});

test("inactive accounts cannot login or use an existing session", async () => {
  const csrf = await getCsrf();
  const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: config.CLIENT_ORIGIN,
      cookie: csrf.cookie,
      "x-csrf-token": csrf.token,
    },
    body: JSON.stringify({ email: employee.email, password: "correct-password" }),
  });
  const sessionCookie = loginResponse.headers.get("set-cookie").split(";")[0];
  assert.equal(loginResponse.status, 200);

  activeUser = { ...employee, isActive: false };
  const meResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { cookie: sessionCookie },
  });
  assert.equal(meResponse.status, 401);

  activeUser = { ...employee, sessionVersion: 1 };
  const staleSessionResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { cookie: sessionCookie },
  });
  assert.equal(staleSessionResponse.status, 401);

  loginUser = { ...employee, isActive: false };
  const inactiveLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: config.CLIENT_ORIGIN,
      cookie: csrf.cookie,
      "x-csrf-token": csrf.token,
    },
    body: JSON.stringify({ email: employee.email, password: "correct-password" }),
  });
  assert.equal(inactiveLogin.status, 401);
  activeUser = { ...employee };
  loginUser = { ...employee };
});

test("admin seed inputs require a long password and normalize email", () => {
  assert.throws(
    () => getSeedAdmin({ SEED_ADMIN_NAME: "Admin", SEED_ADMIN_EMAIL: "admin@example.test", SEED_ADMIN_PASSWORD: "short" }),
    /at least 12 characters/,
  );
  assert.deepEqual(
    getSeedAdmin({
      SEED_ADMIN_NAME: " Admin ",
      SEED_ADMIN_EMAIL: "ADMIN@example.test",
      SEED_ADMIN_PASSWORD: "a-long-demo-password",
    }),
    {
      name: "Admin",
      email: "admin@example.test",
      password: "a-long-demo-password",
    },
  );
});

test("login attempts are rate limited", async () => {
  const csrf = await getCsrf();
  const sendInvalidLogin = () =>
    fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: config.CLIENT_ORIGIN,
        cookie: csrf.cookie,
        "x-csrf-token": csrf.token,
      },
      body: JSON.stringify({ email: employee.email, password: "wrong-password" }),
    });

  const responses = [];
  for (let attempt = 0; attempt < 4; attempt += 1) {
    responses.push(await sendInvalidLogin());
  }
  assert.equal(responses[3].status, 429);
  assert.equal((await responses[3].json()).error.code, "RATE_LIMITED");
});
