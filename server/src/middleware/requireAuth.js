const { createAuthService } = require("../auth/service");
const { SESSION_COOKIE } = require("../auth/routes");

function requireAuth({ User, config }) {
  const authService = createAuthService({ User, config });
  return async (req, res, next) => {
    try {
      const user = await authService.authenticate(req.cookies[SESSION_COOKIE]);
      if (!user) {
        return res.status(401).json({
          error: { code: "UNAUTHENTICATED", message: "Authentication is required." },
        });
      }
      req.user = user;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = { requireAuth };
