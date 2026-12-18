const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { z } = require("zod");

const loginSchema = z
  .object({
    email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
    password: z.string().min(1).max(128),
  })
  .strict();

function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

function createAuthService({ User, config, comparePassword = bcrypt.compare }) {
  async function login(input) {
    const parsed = loginSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, status: 400, code: "INVALID_INPUT", message: "Enter a valid email and password." };
    }
    const user = await User.findOne({ email: parsed.data.email, isActive: true }).select("+passwordHash");
    if (!user || !(await comparePassword(parsed.data.password, user.passwordHash))) {
      return { ok: false, status: 401, code: "INVALID_CREDENTIALS", message: "Email or password is incorrect." };
    }
    const token = jwt.sign({ sessionVersion: user.sessionVersion || 0 }, config.JWT_SECRET, {
      subject: user._id.toString(),
      expiresIn: "15m",
      issuer: "intraserve",
      audience: "intraserve-web",
    });
    return { ok: true, token, user: publicUser(user) };
  }

  async function authenticate(token) {
    if (!token) return null;
    let payload;
    try {
      payload = jwt.verify(token, config.JWT_SECRET, {
        issuer: "intraserve",
        audience: "intraserve-web",
      });
    } catch {
      return null;
    }
    if (!payload || typeof payload.sub !== "string") return null;
    const user = await User.findById(payload.sub);
    if (!user || !user.isActive) return null;
    const tokenVersion = payload.sessionVersion === undefined ? 0 : payload.sessionVersion;
    if (!Number.isInteger(tokenVersion) || tokenVersion !== (user.sessionVersion || 0)) {
      return null;
    }
    return publicUser(user);
  }

  return { authenticate, login };
}

module.exports = { createAuthService, loginSchema, publicUser };
