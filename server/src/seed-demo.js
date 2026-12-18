const bcrypt = require("bcryptjs");
const { z } = require("zod");
const User = require("./models/User");
const { loadConfig } = require("./config/env");
const { connectDatabase } = require("./db");
const { getSeedAdmin, seedInitialAdmin } = require("./seed-admin");

const demoAccountSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128).refine((value) => !bcrypt.truncates(value)),
});

function getDemoAccounts(source = process.env) {
  const flag = source.DEMO_ACCOUNTS_ENABLED;
  if (
    flag !== undefined &&
    flag !== "" &&
    flag !== true &&
    flag !== false &&
    flag !== "true" &&
    flag !== "false"
  ) {
    throw new Error("DEMO_ACCOUNTS_ENABLED must be true or false.");
  }
  const enabled = flag === true || flag === "true";
  if (!enabled) return [];
  if (source.NODE_ENV === "production") {
    throw new Error("Demo account seeding is prohibited in production.");
  }

  return ["employee", "support"].map((role) => {
    const prefix = role === "employee" ? "DEMO_EMPLOYEE" : "DEMO_SUPPORT";
    const parsed = demoAccountSchema.safeParse({
      name: source[`${prefix}_NAME`],
      email: source[`${prefix}_EMAIL`],
      password: source[`${prefix}_PASSWORD`],
    });
    if (!parsed.success) {
      throw new Error(`Set valid ${prefix}_NAME, ${prefix}_EMAIL, and ${prefix}_PASSWORD values.`);
    }
    return { ...parsed.data, role };
  });
}

async function seedDemoAccounts({
  source = process.env,
  UserModel = User,
  hashPassword = bcrypt.hash,
} = {}) {
  const accounts = getDemoAccounts(source);
  if (accounts.length === 0) return { created: 0, skipped: true };

  let created = 0;
  for (const account of accounts) {
    const existing = await UserModel.findOne({ email: account.email });
    if (existing) {
      if (existing.role !== account.role) {
        throw new Error(`The configured demo email conflicts with an existing ${account.role} account.`);
      }
      continue;
    }
    await UserModel.create({
      name: account.name,
      email: account.email,
      passwordHash: await hashPassword(account.password, 12),
      role: account.role,
      isActive: true,
    });
    created += 1;
  }
  return { created, skipped: false };
}

async function main() {
  const config = loadConfig();
  const accounts = getDemoAccounts(process.env);
  if (accounts.length === 0) {
    console.log("Demo account seeding is disabled; no changes made.");
    return;
  }
  getSeedAdmin(config);

  await connectDatabase(config.MONGO_URI);
  try {
    const adminResult = await seedInitialAdmin({ source: config });
    const result = await seedDemoAccounts({ source: process.env });
    const created = result.created + (adminResult.created ? 1 : 0);
    console.log(created
      ? `${created} demo account(s) created.`
      : "Demo accounts already exist; no changes made.");
  } finally {
    await require("mongoose").disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    const safeErrors = new Set([
      "Demo account seeding is prohibited in production.",
      "DEMO_ACCOUNTS_ENABLED must be true or false.",
      "Set valid DEMO_EMPLOYEE_NAME, DEMO_EMPLOYEE_EMAIL, and DEMO_EMPLOYEE_PASSWORD values.",
      "Set valid DEMO_SUPPORT_NAME, DEMO_SUPPORT_EMAIL, and DEMO_SUPPORT_PASSWORD values.",
      "Set SEED_ADMIN_NAME, a valid SEED_ADMIN_EMAIL, and a password of at least 12 characters.",
      "The configured seed email belongs to a non-admin account.",
    ]);
    const safeMessage = safeErrors.has(error.message)
      ? error.message
      : "Database operation failed; verify connectivity without sharing credentials.";
    console.error(`Demo seed failed: ${safeMessage}`);
    process.exitCode = 1;
  });
}

module.exports = { getDemoAccounts, seedDemoAccounts };
