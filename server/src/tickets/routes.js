const { Router } = require("express");
const { z } = require("zod");
const { requireAuth } = require("../middleware/requireAuth");
const { requireCsrf } = require("../auth/csrf");
const { createTicketService } = require("./service");

const objectIdPattern = /^[a-f\d]{24}$/i;
const idParamSchema = z.object({
  id: z.string().regex(objectIdPattern),
}).strict();

function asyncHandler(handler) {
  return (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);
}

function sendError(next, error) {
  return next(error);
}

function createTicketRouter({ Ticket, Comment, User, config }) {
  const router = Router();
  const service = createTicketService({ Ticket, Comment, User });
  const authenticate = requireAuth({ User, config });
  const requireMutationCsrf = requireCsrf(config);

  router.use(authenticate);

  router.post(
    "/",
    requireMutationCsrf,
    asyncHandler(async (req, res) => {
      const ticket = await service.createTicket(req.user, req.body);
      return res.status(201).json({ data: { ticket } });
    }),
  );

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const result = await service.listTickets(req.user, req.query);
      return res.status(200).json({ data: result });
    }),
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => {
      const params = idParamSchema.safeParse(req.params);
      if (!params.success) {
        const error = new Error("Ticket id is invalid.");
        error.status = 400;
        error.code = "INVALID_ID";
        throw error;
      }
      const ticket = await service.getTicket(req.user, params.data.id);
      return res.status(200).json({ data: { ticket } });
    }),
  );

  router.patch(
    "/:id/assignment",
    requireMutationCsrf,
    asyncHandler(async (req, res) => {
      const params = idParamSchema.safeParse(req.params);
      if (!params.success) {
        const error = new Error("Ticket id is invalid.");
        error.status = 400;
        error.code = "INVALID_ID";
        throw error;
      }
      const ticket = await service.assignTicket(req.user, params.data.id, req.body);
      return res.status(200).json({ data: { ticket } });
    }),
  );

  router.patch(
    "/:id/status",
    requireMutationCsrf,
    asyncHandler(async (req, res) => {
      const params = idParamSchema.safeParse(req.params);
      if (!params.success) {
        const error = new Error("Ticket id is invalid.");
        error.status = 400;
        error.code = "INVALID_ID";
        throw error;
      }
      const ticket = await service.transitionTicket(req.user, params.data.id, req.body);
      return res.status(200).json({ data: { ticket } });
    }),
  );

  router.get(
    "/:id/comments",
    asyncHandler(async (req, res) => {
      const params = idParamSchema.safeParse(req.params);
      if (!params.success) {
        const error = new Error("Ticket id is invalid.");
        error.status = 400;
        error.code = "INVALID_ID";
        throw error;
      }
      const comments = await service.listComments(req.user, params.data.id);
      return res.status(200).json({ data: { items: comments } });
    }),
  );

  router.post(
    "/:id/comments",
    requireMutationCsrf,
    asyncHandler(async (req, res) => {
      const params = idParamSchema.safeParse(req.params);
      if (!params.success) {
        const error = new Error("Ticket id is invalid.");
        error.status = 400;
        error.code = "INVALID_ID";
        throw error;
      }
      const comment = await service.addComment(req.user, params.data.id, req.body);
      return res.status(201).json({ data: { comment } });
    }),
  );

  return router;
}

module.exports = { createTicketRouter };
