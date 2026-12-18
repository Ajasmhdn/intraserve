const dotenv = require("dotenv");
const { z } = require("zod");

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGO_URI: z.string().min(1),
  CLIENT_ORIGIN: z.string().url(),
  JWT_SECRET: z.string().min(32),
  CSRF_SECRET: z.string().min(32),
  SEED_ADMIN_NAME: z.string().trim().min(1).optional(),
  SEED_ADMIN_EMAIL: z.string().trim().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().min(12).optional(),
});

function loadConfig(source = process.env) {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid environment configuration: ${fields}`);
  }
  return result.data;
}

module.exports = { loadConfig };
