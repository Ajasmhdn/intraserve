const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createDashboardService } = require("../src/dashboard/service");

const employee = { id: "aaaaaaaaaaaaaaaaaaaaaaaa", role: "employee" };
const support = { id: "bbbbbbbbbbbbbbbbbbbbbbbb", role: "support" };
const admin = { id: "cccccccccccccccccccccccc", role: "admin" };

test("dashboard aggregates only the authenticated user's ticket scope", async () => {
  const filters = [];
  const Ticket = {
    async aggregate(pipeline) {
      const filter = pipeline[0].$match;
      filters.push(filter);
      if (filter.owner) return [{ _id: "Open", count: 2 }];
      if (filter.assignee) return [{ _id: "Resolved", count: 1 }];
      return [
        { _id: "Open", count: 3 },
        { _id: "Resolved", count: 2 },
      ];
    },
  };
  const service = createDashboardService({ Ticket });

  const employeeStats = await service.getStats(employee);
  assert.deepEqual(filters[0], { owner: employee.id });
  assert.equal(employeeStats.total, 2);
  assert.deepEqual(employeeStats.byStatus, {
    Open: 2,
    Assigned: 0,
    "In Progress": 0,
    Resolved: 0,
    Closed: 0,
  });

  const supportStats = await service.getStats(support);
  assert.deepEqual(filters[1], { assignee: support.id });
  assert.equal(supportStats.total, 1);
  assert.equal(supportStats.byStatus.Resolved, 1);

  const adminStats = await service.getStats(admin);
  assert.deepEqual(filters[2], {});
  assert.equal(adminStats.total, 5);
  assert.equal(adminStats.byStatus.Open, 3);
});

test("dashboard returns zero totals for users without visible tickets", async () => {
  const Ticket = { aggregate: async () => [] };
  const stats = await createDashboardService({ Ticket }).getStats(employee);
  assert.equal(stats.total, 0);
  assert.deepEqual(stats.byStatus, {
    Open: 0,
    Assigned: 0,
    "In Progress": 0,
    Resolved: 0,
    Closed: 0,
  });
});
