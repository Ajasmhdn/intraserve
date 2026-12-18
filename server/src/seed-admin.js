const bcrypt = require("bcryptjs");
const User = require("./models/User");
const { loadConfig } = require("./config/env");
const { connectDatabase } = require("./db");

function getSeedAdmin(source = process.env) {
  const name = source.SEED_ADMIN_NAME?.trim();
  const email = source.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = source.SEED_ADMIN_PASSWORD;
  if (!name || !email || !password || password.length < 12) {
    throw new Error("Set SEED_ADMIN_NAME, a valid SEED_ADMIN_EMAIL, and a password of at least 12 characters.");
  }
  return { name, email, password };
}

async function seedInitialAdmin({ source = process.env, UserModel = User, hashPassword = bcrypt.hash }) {
  const seed = getSeedAdmin(source);
  const existing = await UserModel.findOne({ email: seed.email });
  if (existing) {
    if (existing.role !== "admin") {
      throw new Error("The configured seed email belongs to a non-admin account.");
    }
    return { created: false };
  }
  await UserModel.create({
    name: seed.name,
    email: seed.email,
    passwordHash: await hashPassword(seed.password, 12),
    role: "admin",
    isActive: true,
  });
  return { created: true };
}

async function main() {
  const config = loadConfig();
  await connectDatabase(config.MONGO_URI);
  try {
    const result = await seedInitialAdmin({ source: config });
    console.log(result.created ? "Initial administrator created." : "Administrator already exists; no changes made.");
  } finally {
    await require("mongoose").disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Admin seed failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { getSeedAdmin, seedInitialAdmin };
