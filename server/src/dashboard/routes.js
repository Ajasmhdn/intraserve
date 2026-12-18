const { Router } = require("express");
const { requireAuth } = require("../middleware/requireAuth");
const { createDashboardService } = require("./service");

function createDashboardRouter({ User, Ticket, config }) {
  const router = Router();
  const service = createDashboardService({ Ticket });
  router.use(requireAuth({ User, config }));
  router.get("/stats", async (req, res, next) => {
    try {
      const stats = await service.getStats(req.user);
      return res.status(200).json({ data: { stats } });
    } catch (error) {
      return next(error);
    }
  });
  return router;
}

module.exports = { createDashboardRouter };
