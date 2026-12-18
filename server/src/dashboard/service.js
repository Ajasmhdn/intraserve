const { STATUSES } = require("../models/Ticket");
const { scopeFilter } = require("../tickets/service");

function createDashboardService({ Ticket }) {
  async function getStats(user) {
    const rows = await Ticket.aggregate([
      { $match: scopeFilter(user) },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);
    const byStatus = Object.fromEntries(STATUSES.map((status) => [status, 0]));
    for (const row of rows) {
      if (Object.hasOwn(byStatus, row._id)) byStatus[row._id] = row.count;
    }
    return {
      total: Object.values(byStatus).reduce((sum, count) => sum + count, 0),
      byStatus,
    };
  }

  return { getStats };
}

module.exports = { createDashboardService };
