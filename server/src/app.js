const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const User = require("./models/User");
const { createAuthRouter } = require("./auth/routes");
const { errorHandler, notFound } = require("./middleware/errorHandler");

function createApp({ config, userModel = User, comparePassword } = {}) {
  if (!config) throw new Error("Application configuration is required.");
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: config.CLIENT_ORIGIN,
      credentials: true,
      methods: ["GET", "POST"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    }),
  );
  app.use(express.json({ limit: "16kb", strict: true }));
  app.use(cookieParser());
  app.get("/health", (_req, res) => res.status(200).json({ data: { status: "ok" } }));
  app.use(
    "/api/auth",
    createAuthRouter({ User: userModel, config, comparePassword }),
  );
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
