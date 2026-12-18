const { z } = require("zod");
const {
  CATEGORIES,
  STATUSES,
} = require("../models/Ticket");
const { withTransaction: runTransaction } = require("../db");

const categories = CATEGORIES;
const statuses = STATUSES;

const objectIdPattern = /^[a-f\d]{24}$/i;

const createTicketSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(3).max(5000),
  category: z.enum(categories),
}).strict();

const assignmentSchema = z.object({
  assigneeId: z.string().regex(objectIdPattern),
}).strict();

const statusSchema = z.object({
  status: z.enum(["In Progress", "Resolved", "Closed"]),
  reason: z.string().trim().min(3).max(1000).optional(),
}).strict();

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(statuses).optional(),
  category: z.enum(categories).optional(),
  q: z.string().trim().min(1).max(160).optional(),
}).strict();

function idString(value) {
  return value && typeof value.toString === "function" ? value.toString() : String(value || "");
}

function scopeFilter(user) {
  if (user.role === "admin") return {};
  if (user.role === "support") return { assignee: user.id };
  return { owner: user.id };
}

function canReadTicket(user, ticket) {
  if (user.role === "admin") return true;
  if (user.role === "support") return idString(ticket.assignee) === user.id;
  return idString(ticket.owner) === user.id;
}

function domainError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function createTicketService({ Ticket, Comment, User, withTransaction = runTransaction }) {
  async function createTicket(user, input) {
    if (user.role !== "employee") {
      throw domainError(403, "FORBIDDEN", "Only employees can create tickets.");
    }
    const parsed = createTicketSchema.safeParse(input);
    if (!parsed.success) {
      throw domainError(400, "INVALID_INPUT", "Ticket fields are invalid.");
    }
    const ticket = await Ticket.create({
      ...parsed.data,
      owner: user.id,
      status: "Open",
      statusHistory: [{
        from: null,
        to: "Open",
        actor: user.id,
        at: new Date(),
      }],
      assignee: null,
      assignmentHistory: [],
    });
    return ticket;
  }

  async function listTickets(user, input) {
    const parsed = listSchema.safeParse(input);
    if (!parsed.success) {
      throw domainError(400, "INVALID_INPUT", "Ticket filters are invalid.");
    }
    const scope = scopeFilter(user);
    const filter = { ...scope };
    if (parsed.data.status) filter.status = parsed.data.status;
    if (parsed.data.category) filter.category = parsed.data.category;
    if (parsed.data.q) filter.$text = { $search: parsed.data.q };

    const skip = (parsed.data.page - 1) * parsed.data.limit;
    const [items, total] = await Promise.all([
      Ticket.find(filter)
        .sort({ updatedAt: -1, _id: -1 })
        .skip(skip)
        .limit(parsed.data.limit)
        .lean(),
      Ticket.countDocuments(filter),
    ]);
    return {
      items,
      page: parsed.data.page,
      limit: parsed.data.limit,
      total,
      pages: Math.ceil(total / parsed.data.limit),
    };
  }

  async function getTicket(user, ticketId) {
    if (!objectIdPattern.test(ticketId)) {
      throw domainError(400, "INVALID_ID", "Ticket id is invalid.");
    }
    const ticket = await Ticket.findOne({ _id: ticketId, ...scopeFilter(user) }).lean();
    if (!ticket) throw domainError(404, "NOT_FOUND", "Ticket was not found.");
    return ticket;
  }

  async function assignTicket(user, ticketId, input) {
    if (user.role !== "admin") {
      throw domainError(403, "FORBIDDEN", "Only administrators can assign tickets.");
    }
    if (!objectIdPattern.test(ticketId)) {
      throw domainError(400, "INVALID_ID", "Ticket id is invalid.");
    }
    const parsed = assignmentSchema.safeParse(input);
    if (!parsed.success) {
      throw domainError(400, "INVALID_INPUT", "Assignment fields are invalid.");
    }
    return withTransaction({ User, Ticket }, async (session) => {
      const assignee = await User.findOneAndUpdate(
        {
          _id: parsed.data.assigneeId,
          role: "support",
          isActive: true,
        },
        { $inc: { assignmentRevision: 1 } },
        session ? { session } : {},
      );
      if (!assignee) {
        throw domainError(409, "ASSIGNEE_UNAVAILABLE", "The requested assignee is not an active support user.");
      }
      let ticketQuery = Ticket.findOne({
        _id: ticketId,
        status: { $nin: ["Resolved", "Closed"] },
      });
      if (session) ticketQuery = ticketQuery.session(session);
      const ticket = await ticketQuery;
      if (!ticket) {
        throw domainError(404, "NOT_FOUND", "Ticket was not found or can no longer be reassigned.");
      }
      const previousAssignee = ticket.assignee ? idString(ticket.assignee) : null;
      const previousStatus = ticket.status;
      ticket.assignee = parsed.data.assigneeId;
      ticket.status = "Assigned";
      if (!Array.isArray(ticket.assignmentHistory)) ticket.assignmentHistory = [];
      if (!Array.isArray(ticket.statusHistory)) ticket.statusHistory = [];
      ticket.assignmentHistory.push({
        from: previousAssignee,
        to: parsed.data.assigneeId,
        actor: user.id,
        at: new Date(),
      });
      ticket.statusHistory.push({
        from: previousStatus,
        to: "Assigned",
        actor: user.id,
        at: new Date(),
      });
      if (session) await ticket.save({ session });
      else await ticket.save();
      return ticket;
    });
  }

  async function transitionTicket(user, ticketId, input) {
    if (!objectIdPattern.test(ticketId)) {
      throw domainError(400, "INVALID_ID", "Ticket id is invalid.");
    }
    if (user.role === "admin") {
      throw domainError(403, "FORBIDDEN", "Administrators cannot change ticket status.");
    }
    const parsed = statusSchema.safeParse(input);
    if (!parsed.success) {
      throw domainError(400, "INVALID_INPUT", "Status fields are invalid.");
    }
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) throw domainError(404, "NOT_FOUND", "Ticket was not found.");
    if (!canReadTicket(user, ticket)) {
      throw domainError(404, "NOT_FOUND", "Ticket was not found.");
    }

    let allowed = false;
    let reopenReason = null;
    if (
      user.role === "support" &&
      ticket.status === "Assigned" &&
      parsed.data.status === "In Progress"
    ) allowed = true;
    if (
      user.role === "support" &&
      ticket.status === "In Progress" &&
      parsed.data.status === "Resolved"
    ) allowed = true;
    if (
      user.role === "employee" &&
      idString(ticket.owner) === user.id &&
      ticket.status === "Resolved" &&
      parsed.data.status === "Closed"
    ) allowed = true;
    if (
      user.role === "employee" &&
      idString(ticket.owner) === user.id &&
      ticket.status === "Resolved" &&
      parsed.data.status === "In Progress"
    ) {
      if (!parsed.data.reason) {
        throw domainError(400, "REOPEN_REASON_REQUIRED", "A reopen reason is required.");
      }
      allowed = true;
      reopenReason = parsed.data.reason;
    }
    if (!allowed) {
      throw domainError(409, "INVALID_TRANSITION", "The requested status transition is not allowed.");
    }
    const previousStatus = ticket.status;
    ticket.status = parsed.data.status;
    if (!Array.isArray(ticket.statusHistory)) ticket.statusHistory = [];
    ticket.statusHistory.push({
      from: previousStatus,
      to: parsed.data.status,
      actor: user.id,
      at: new Date(),
      reason: reopenReason,
    });
    await ticket.save();
    return ticket;
  }

  async function listComments(user, ticketId) {
    if (!objectIdPattern.test(ticketId)) {
      throw domainError(400, "INVALID_ID", "Ticket id is invalid.");
    }
    const ticket = await Ticket.findOne({ _id: ticketId, ...scopeFilter(user) }).lean();
    if (!ticket) throw domainError(404, "NOT_FOUND", "Ticket was not found.");
    return Comment.find({ ticket: ticketId }).sort({ createdAt: 1, _id: 1 }).lean();
  }

  async function addComment(user, ticketId, input) {
    if (!objectIdPattern.test(ticketId)) {
      throw domainError(400, "INVALID_ID", "Ticket id is invalid.");
    }
    if (user.role !== "employee" && user.role !== "support") {
      throw domainError(403, "FORBIDDEN", "Administrators cannot add comments.");
    }
    const parsed = z.object({ body: z.string().trim().min(1).max(2000) }).strict().safeParse(input);
    if (!parsed.success) {
      throw domainError(400, "INVALID_INPUT", "Comment fields are invalid.");
    }
    const ticket = await Ticket.findOne({ _id: ticketId, ...scopeFilter(user) }).lean();
    if (!ticket) throw domainError(404, "NOT_FOUND", "Ticket was not found.");
    return Comment.create({
      ticket: ticketId,
      author: user.id,
      body: parsed.data.body,
    });
  }

  return {
    createTicket,
    listTickets,
    getTicket,
    assignTicket,
    transitionTicket,
    listComments,
    addComment,
  };
}

module.exports = {
  assignmentSchema,
  createTicketSchema,
  createTicketService,
  listSchema,
  statusSchema,
  scopeFilter,
  canReadTicket,
};
