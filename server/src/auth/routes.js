const { Router } = require("express");
const { rateLimit } = require("express-rate-limit");
const { z } = require("zod");
const { createAuthService } = require("./service");
const {
  CSRF_COOKIE,
  createCsrfToken,
  csrfCookieOptions,
  requireCsrf,
} = require("./csrf");

const SESSION_COOKIE = "intraserve_session";
const SESSION_TTL_MS = 15 * 60 * 1000;

function sessionCookieOptions(config) {
  return {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_MS,
  };
}

function createAuthRouter({ User, config, comparePassword }) {
  const router = Router();
  const service = createAuthService({ User, config, comparePassword });
  const csrf = requireCsrf(config);
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: { code: "RATE_LIMITED", message: "Too many login attempts. Try again later." },
    },
  });

  router.get("/csrf", (_req, res) => {
    const token = createCsrfToken(config.CSRF_SECRET);
    res.cookie(CSRF_COOKIE, token, csrfCookieOptions(config));
    return res.status(200).json({ data: { csrfToken: token } });
  });

  router.post("/login", loginLimiter, csrf, async (req, res, next) => {
    try {
      const result = await service.login(req.body);
      if (!result.ok) {
        return res.status(result.status).json({
          error: { code: result.code, message: result.message },
        });
      }
      res.cookie(SESSION_COOKIE, result.token, sessionCookieOptions(config));
      return res.status(200).json({ data: { user: result.user } });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/logout", csrf, (_req, res) => {
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions(config));
    return res.status(204).end();
  });

  router.get("/me", async (req, res, next) => {
    try {
      const user = await service.authenticate(req.cookies[SESSION_COOKIE]);
      if (!user) {
        return res.status(401).json({
          error: { code: "UNAUTHENTICATED", message: "Authentication is required." },
        });
      }
      return res.status(200).json({ data: { user } });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = {
  SESSION_COOKIE,
  createAuthRouter,
  sessionCookieOptions,
};
