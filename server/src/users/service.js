const bcrypt = require("bcryptjs");
const { z } = require("zod");
const { withTransaction: runTransaction } = require("../db");

const objectIdPattern = /^[a-f\d]{24}$/i;

const createUserSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128).refine((value) => !bcrypt.truncates(value)),
  role: z.enum(["employee", "support"]),
}).strict();

const listUsersSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  role: z.enum(["employee", "support", "admin"]).optional(),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
  q: z.string().trim().min(1).max(120).optional(),
}).strict();

const accountStatusSchema = z.object({
  isActive: z.boolean(),
}).strict();

function domainError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function safeUser(user) {
  return {
    id: String(user._id || user.id),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
    deactivatedAt: user.deactivatedAt || null,
  };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function createUserService({
  User,
  Ticket,
  hashPassword = bcrypt.hash,
  withTransaction = runTransaction,
}) {
  function requireAdmin(user) {
    if (user.role !== "admin") {
      throw domainError(403, "FORBIDDEN", "Only administrators can manage users.");
    }
  }

  async function createUser(actor, input) {
    requireAdmin(actor);
    const parsed = createUserSchema.safeParse(input);
    if (!parsed.success) {
      throw domainError(400, "INVALID_INPUT", "User fields are invalid.");
    }

    try {
      const createdAt = new Date();
      const user = await User.create({
        name: parsed.data.name,
        email: parsed.data.email,
        role: parsed.data.role,
        passwordHash: await hashPassword(parsed.data.password, 12),
        isActive: true,
        deactivatedAt: null,
        accountHistory: [{ action: "created", actor: actor.id, at: createdAt }],
      });
      return safeUser(user);
    } catch (error) {
      if (error.code === 11000) {
        throw domainError(409, "EMAIL_IN_USE", "An account with that email already exists.");
      }
      throw error;
    }
  }

  async function listUsers(actor, input) {
    requireAdmin(actor);
    const parsed = listUsersSchema.safeParse(input);
    if (!parsed.success) {
      throw domainError(400, "INVALID_INPUT", "User filters are invalid.");
    }

    const filter = {};
    if (parsed.data.role) filter.role = parsed.data.role;
    if (parsed.data.isActive !== undefined) filter.isActive = parsed.data.isActive;
    if (parsed.data.q) {
      const expression = new RegExp(escapeRegex(parsed.data.q), "i");
      filter.$or = [{ name: expression }, { email: expression }];
    }

    const skip = (parsed.data.page - 1) * parsed.data.limit;
    const [users, total] = await Promise.all([
      User.find(filter)
        .select("name email role isActive createdAt deactivatedAt")
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    return {
      items: users.map(safeUser),
      page: parsed.data.page,
      limit: parsed.data.limit,
      total,
      pages: Math.ceil(total / parsed.data.limit),
    };
  }

  async function updateAccountStatus(actor, userId, input) {
    requireAdmin(actor);
    if (!objectIdPattern.test(userId)) {
      throw domainError(400, "INVALID_ID", "User id is invalid.");
    }
    const parsed = accountStatusSchema.safeParse(input);
    if (!parsed.success) {
      throw domainError(400, "INVALID_INPUT", "Account status is invalid.");
    }

    return withTransaction({ User, Ticket }, async (session) => {
      let targetQuery = User.findById(userId);
      if (session) targetQuery = targetQuery.session(session);
      const target = await targetQuery;
      if (!target) throw domainError(404, "NOT_FOUND", "User was not found.");
      if (target.role === "admin") {
        throw domainError(403, "PROTECTED_ACCOUNT", "Administrator accounts cannot be managed here.");
      }
      if (target.isActive === parsed.data.isActive) return safeUser(target);

      if (!parsed.data.isActive && target.role === "support") {
        let assignmentQuery = Ticket.countDocuments({
          assignee: target._id,
          status: { $nin: ["Resolved", "Closed"] },
        });
        if (session) assignmentQuery = assignmentQuery.session(session);
        const activeAssignments = await assignmentQuery;
        if (activeAssignments > 0) {
          throw domainError(
            409,
            "ACTIVE_TICKETS_REMAIN",
            "Reassign the support user's unresolved tickets before deactivation.",
          );
        }
      }

      const at = new Date();
      target.isActive = parsed.data.isActive;
      target.deactivatedAt = parsed.data.isActive ? null : at;
      if (!parsed.data.isActive) {
        target.sessionVersion = (target.sessionVersion || 0) + 1;
        target.assignmentRevision = (target.assignmentRevision || 0) + 1;
      }
      if (!Array.isArray(target.accountHistory)) target.accountHistory = [];
      target.accountHistory.push({
        action: parsed.data.isActive ? "reactivated" : "deactivated",
        actor: actor.id,
        at,
      });
      if (session) await target.save({ session });
      else await target.save();
      return safeUser(target);
    });
  }

  return { createUser, listUsers, updateAccountStatus };
}

module.exports = {
  accountStatusSchema,
  createUserSchema,
  createUserService,
  listUsersSchema,
  safeUser,
};
