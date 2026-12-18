const { Router } = require("express");
const { z } = require("zod");
const { requireCsrf } = require("../auth/csrf");
const { requireAuth } = require("../middleware/requireAuth");
const { createUserService } = require("./service");

const objectIdPattern = /^[a-f\d]{24}$/i;

function asyncHandler(handler) {
  return (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);
}

function createUserRouter({ User, Ticket, config, hashPassword }) {
  const router = Router();
  const service = createUserService({ User, Ticket, hashPassword });
  router.use(requireAuth({ User, config }));
  const requireMutationCsrf = requireCsrf(config);

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const result = await service.listUsers(req.user, req.query);
      return res.status(200).json({ data: result });
    }),
  );

  router.post(
    "/",
    requireMutationCsrf,
    asyncHandler(async (req, res) => {
      const user = await service.createUser(req.user, req.body);
      return res.status(201).json({ data: { user } });
    }),
  );

  router.patch(
    "/:id/status",
    requireMutationCsrf,
    asyncHandler(async (req, res) => {
      const params = z.object({ id: z.string().regex(objectIdPattern) }).strict().safeParse(req.params);
      if (!params.success) {
        const error = new Error("User id is invalid.");
        error.status = 400;
        error.code = "INVALID_ID";
        throw error;
      }
      const user = await service.updateAccountStatus(req.user, params.data.id, req.body);
      return res.status(200).json({ data: { user } });
    }),
  );

  return router;
}

module.exports = { createUserRouter };
