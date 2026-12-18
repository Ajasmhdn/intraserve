const { test } = require("node:test");
const assert = require("node:assert/strict");
const { withTransaction } = require("../src/db");
const { createTicketService } = require("../src/tickets/service");
const { createUserService } = require("../src/users/service");

const session = {};
const admin = { id: "aaaaaaaaaaaaaaaaaaaaaaaa", role: "admin" };
const supportId = "bbbbbbbbbbbbbbbbbbbbbbbb";

test("Mongo transaction helper always ends the session and propagates operation errors", async () => {
  const calls = [];
  const fakeSession = {
    async withTransaction(operation) {
      calls.push("transaction");
      return operation();
    },
    async endSession() {
      calls.push("end");
    },
  };
  const User = {
    db: {
      async startSession() {
        calls.push("start");
        return fakeSession;
      },
    },
  };
  const result = await withTransaction({ User }, async (received) => {
    assert.equal(received, fakeSession);
    return "committed";
  });
  assert.equal(result, "committed");
  assert.deepEqual(calls, ["start", "transaction", "end"]);

  await assert.rejects(
    withTransaction({ User }, async () => {
      throw new Error("transaction failed");
    }),
    /transaction failed/,
  );
  assert.equal(calls.at(-1), "end");
});

test("ticket assignment and support deactivation enlist their shared user writes in one transaction", async () => {
  let userWriteSession;
  let ticketQuerySession;
  let ticketSaveSession;
  let userQuerySession;
  let ticketCountSession;
  let userSaveSession;
  const support = {
    _id: supportId,
    role: "support",
    isActive: true,
    sessionVersion: 0,
    assignmentRevision: 0,
    accountHistory: [],
    async save(options) {
      userSaveSession = options.session;
      return this;
    },
  };
  const ticket = {
    _id: "cccccccccccccccccccccccc",
    assignee: null,
    status: "Open",
    assignmentHistory: [],
    statusHistory: [],
    async save(options) {
      ticketSaveSession = options.session;
      return this;
    },
  };
  const User = {
    async findOneAndUpdate(_filter, _update, options) {
      userWriteSession = options.session;
      return support;
    },
    findById() {
      return {
        session: async (received) => {
          userQuerySession = received;
          return support;
        },
      };
    },
  };
  const Ticket = {
    findOne() {
      return {
        session: async (received) => {
          ticketQuerySession = received;
          return ticket;
        },
      };
    },
    countDocuments() {
      return {
        session: async (received) => {
          ticketCountSession = received;
          return 0;
        },
      };
    },
  };
  const withTestTransaction = async (_models, operation) => operation(session);

  const tickets = createTicketService({
    Ticket,
    User,
    Comment: {},
    withTransaction: withTestTransaction,
  });
  await tickets.assignTicket(admin, ticket._id, { assigneeId: supportId });
  assert.equal(userWriteSession, session);
  assert.equal(ticketQuerySession, session);
  assert.equal(ticketSaveSession, session);

  const users = createUserService({
    User,
    Ticket,
    withTransaction: withTestTransaction,
  });
  await users.updateAccountStatus(admin, supportId, { isActive: false });
  assert.equal(userQuerySession, session);
  assert.equal(ticketCountSession, session);
  assert.equal(userSaveSession, session);
});
