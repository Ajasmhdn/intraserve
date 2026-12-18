const { createHmac, randomBytes, timingSafeEqual } = require("node:crypto");

const CSRF_COOKIE = "intraserve_csrf";
const CSRF_HEADER = "x-csrf-token";

function signature(nonce, secret) {
  return createHmac("sha256", secret).update(nonce).digest("hex");
}

function createCsrfToken(secret) {
  const nonce = randomBytes(32).toString("hex");
  return `${nonce}.${signature(nonce, secret)}`;
}

function isValidCsrfToken(token, secret) {
  if (typeof token !== "string") return false;
  const [nonce, supplied, ...extra] = token.split(".");
  if (
    !nonce ||
    !supplied ||
    extra.length ||
    !/^[a-f0-9]{64}$/.test(nonce) ||
    !/^[a-f0-9]{64}$/.test(supplied)
  ) {
    return false;
  }
  const expected = Buffer.from(signature(nonce, secret), "hex");
  const actual = Buffer.from(supplied, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function csrfCookieOptions(config) {
  return {
    httpOnly: false,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  };
}

function requireCsrf(config) {
  return (req, res, next) => {
    const origin = req.get("origin");
    const cookieToken = req.cookies[CSRF_COOKIE];
    const headerToken = req.get(CSRF_HEADER);
    if (
      origin !== config.CLIENT_ORIGIN ||
      typeof cookieToken !== "string" ||
      typeof headerToken !== "string" ||
      cookieToken !== headerToken ||
      !isValidCsrfToken(cookieToken, config.CSRF_SECRET)
    ) {
      return res.status(403).json({
        error: { code: "CSRF_REJECTED", message: "Request could not be verified." },
      });
    }
    return next();
  };
}

module.exports = {
  CSRF_COOKIE,
  CSRF_HEADER,
  createCsrfToken,
  csrfCookieOptions,
  isValidCsrfToken,
  requireCsrf,
};
