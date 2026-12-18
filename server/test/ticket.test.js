const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createTicketService, scopeFilter } = require("../src/tickets/service");

function makeTicket(overrides = {}) {
  return {
    _id: "aaaaaaaaaaaaaaaaaaaaaaaa",
    title: "Printer issue",
    description: "Office printer is unavailable",
    category: "IT Support",
    status: "Open",
    owner: "bbbbbbbbbbbbbbbbbbbbbbbb",
    assignee: null,
    statusHistory: [],
    assignmentHistory: [],
    save: async function () { return this; },
    ...overrides,
  };
}

function makeStore(initialTicket = makeTicket()) {
  let ticket = initialTicket;
  const comments = [];

  const Ticket = {
    async create(input) {
      ticket = makeTicket({
        ...input,
        _id: "aaaaaaaaaaaaaaaaaaaaaaaa",
        save: async function () { return this; },
      });
      return ticket;
    },
    find(filter) {
      const chain = {
        sort() { return chain; },
        skip() { return chain; },
        limit() { return chain; },
        lean: async () => [ticket],
      };
      return chain;
    },
    async countDocuments() { return ticket ? 1 : 0; },
    findOne(filter) {
      if (filter && filter.status && filter.status.$nin) {
        return ticket.status === "Resolved" || ticket.status === "Closed" ? null : ticket;
      }
      if (filter && filter._id) {
        if (String(filter._id) !== String(ticket._id)) {
          return { lean: async () => null };
        }
        const scope = filter.owner || filter.assignee;
        if (filter.owner && ticket.owner !== filter.owner) {
          return { lean: async () => null };
        }
        if (filter.assignee && ticket.assignee !== filter.assignee) {
          return { lean: async () => null };
        }
      }
      return {
        lean: async () => ticket,
      };
    },
    async findById(id) {
      return String(ticket._id) === id ? ticket : null;
    },
  };

  const User = {
    async findOneAndUpdate(filter, update) {
      assert.equal(filter.role, "support");
      assert.equal(filter.isActive, true);
      assert.deepEqual(update, { $inc: { assignmentRevision: 1 } });
      return {
          _id: { toString: () => "cccccccccccccccccccccccc" },
          role: "support",
          isActive: true,
      };
    },
  };

  const Comment = {
    async create(input) {
      const comment = { ...input, _id: "dddddddddddddddddddddddd" };
      comments.push(comment);
      return comment;
    },
    find() {
      const chain = {
        sort() { return chain; },
        lean: async () => comments.filter((comment) => comment.ticket === "aaaaaaaaaaaaaaaaaaaaaaaa"),
      };
      return chain;
    },
  };

  return {
    Ticket,
    User,
    Comment,
    getTicket: () => ticket,
    comments,
  };
}

const employee = { id: "bbbbbbbbbbbbbbbbbbbbbbbb", role: "employee" };
const support = { id: "cccccccccccccccccccccccc", role: "support" };
const admin = { id: "eeeeeeeeeeeeeeeeeeeeeeee", role: "admin" };

test("role scope is limited to owner, assignee or all tickets", () => {
  assert.deepEqual(scopeFilter(employee), { owner: employee.id });
  assert.deepEqual(scopeFilter(support), { assignee: support.id });
  assert.deepEqual(scopeFilter(admin), {});
});

test("employees can create tickets and server sets owner and Open status", async () => {
  const store = makeStore();
  const service = createTicketService(store);
  const ticket = await service.createTicket(employee, {
    title: "Monitor issue",
    description: "External monitor is not detected",
    category: "IT Support",
  });
  assert.equal(ticket.owner, employee.id);
  assert.equal(ticket.status, "Open");
  assert.equal(ticket.assignee, null);
});

test("non-employees cannot create tickets", async () => {
  const store = makeStore();
  const service = createTicketService(store);
  await assert.rejects(
    service.createTicket(support, {
      title: "Monitor issue",
      description: "External monitor is not detected",
      category: "IT Support",
    }),
    (error) => error.status === 403,
  );
});

test("admin assignment sets Assigned, records reassignment and audit history", async () => {
  const store = makeStore(makeTicket({ status: "In Progress", assignee: "111111111111111111111111" }));
  const service = createTicketService(store);
  const ticket = await service.assignTicket(admin, "aaaaaaaaaaaaaaaaaaaaaaaa", {
    assigneeId: "cccccccccccccccccccccccc",
  });
  assert.equal(ticket.status, "Assigned");
  assert.equal(ticket.assignee, "cccccccccccccccccccccccc");
  assert.equal(ticket.assignmentHistory.length, 1);
  assert.equal(ticket.assignmentHistory[0].from, "111111111111111111111111");
  assert.equal(ticket.statusHistory.at(-1).from, "In Progress");
  assert.equal(ticket.statusHistory.at(-1).to, "Assigned");
});

test("reassignment is rejected after resolution and admin cannot transition status", async () => {
  const resolvedStore = makeStore(makeTicket({ status: "Resolved", assignee: support.id }));
  const resolvedService = createTicketService(resolvedStore);
  await assert.rejects(
    resolvedService.assignTicket(admin, "aaaaaaaaaaaaaaaaaaaaaaaa", {
      assigneeId: "cccccccccccccccccccccccc",
    }),
    (error) => error.status === 404,
  );

  await assert.rejects(
    resolvedService.transitionTicket(admin, "aaaaaaaaaaaaaaaaaaaaaaaa", {
      status: "Closed",
    }),
    (error) => error.status === 403,
  );
});

test("support can move Assigned to In Progress and In Progress to Resolved", async () => {
  const store = makeStore(makeTicket({
    status: "Assigned",
    assignee: support.id,
  }));
  const service = createTicketService(store);
  const inProgress = await service.transitionTicket(support, "aaaaaaaaaaaaaaaaaaaaaaaa", {
    status: "In Progress",
  });
  assert.equal(inProgress.status, "In Progress");
  inProgress.status = "In Progress";
  const resolved = await service.transitionTicket(support, "aaaaaaaaaaaaaaaaaaaaaaaa", {
    status: "Resolved",
  });
  assert.equal(resolved.status, "Resolved");
});

test("employee reopen requires reason, records it, and close is owner-only", async () => {
  const store = makeStore(makeTicket({
    status: "Resolved",
    owner: employee.id,
  }));
  const service = createTicketService(store);
  await assert.rejects(
    service.transitionTicket(employee, "aaaaaaaaaaaaaaaaaaaaaaaa", {
      status: "In Progress",
    }),
    (error) => error.status === 400 && error.code === "REOPEN_REASON_REQUIRED",
  );
  const reopened = await service.transitionTicket(employee, "aaaaaaaaaaaaaaaaaaaaaaaa", {
    status: "In Progress",
    reason: "The issue returned after the first fix.",
  });
  assert.equal(reopened.status, "In Progress");
  assert.equal(reopened.statusHistory.at(-1).reason, "The issue returned after the first fix.");

  reopened.status = "Resolved";
  const closed = await service.transitionTicket(employee, "aaaaaaaaaaaaaaaaaaaaaaaa", {
    status: "Closed",
  });
  assert.equal(closed.status, "Closed");

  await assert.rejects(
    service.transitionTicket(
      { id: "999999999999999999999999", role: "employee" },
      "aaaaaaaaaaaaaaaaaaaaaaaa",
      { status: "Closed" },
    ),
    (error) => error.status === 404,
  );
});

test("invalid transitions are rejected consistently", async () => {
  const store = makeStore(makeTicket({ status: "Open", assignee: support.id }));
  const service = createTicketService(store);
  await assert.rejects(
    service.transitionTicket(support, "aaaaaaaaaaaaaaaaaaaaaaaa", {
      status: "Resolved",
    }),
    (error) => error.status === 409,
  );
});

test("only an employee owner or current support assignee can comment", async () => {
  const store = makeStore(makeTicket({
    status: "In Progress",
    owner: employee.id,
    assignee: support.id,
  }));
  const service = createTicketService(store);

  const employeeComment = await service.addComment(employee, "aaaaaaaaaaaaaaaaaaaaaaaa", {
    body: "The printer is still offline.",
  });
  assert.equal(employeeComment.author, employee.id);

  const supportComment = await service.addComment(support, "aaaaaaaaaaaaaaaaaaaaaaaa", {
    body: "I am checking the network connection.",
  });
  assert.equal(supportComment.author, support.id);

  await assert.rejects(
    service.addComment(admin, "aaaaaaaaaaaaaaaaaaaaaaaa", { body: "Admin comment" }),
    (error) => error.status === 403,
  );
});

test("comment and detail access hide tickets outside role scope", async () => {
  const store = makeStore(makeTicket({
    owner: employee.id,
    assignee: "111111111111111111111111",
  }));
  const service = createTicketService(store);
  await assert.rejects(
    service.getTicket(support, "aaaaaaaaaaaaaaaaaaaaaaaa"),
    (error) => error.status === 404,
  );
  await assert.rejects(
    service.listComments(support, "aaaaaaaaaaaaaaaaaaaaaaaa"),
    (error) => error.status === 404,
  );
});
