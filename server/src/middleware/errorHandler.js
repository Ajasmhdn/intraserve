function notFound(_req, res) {
  return res.status(404).json({
    error: { code: "NOT_FOUND", message: "The requested resource was not found." },
  });
}

function errorHandler(error, _req, res, _next) {
  if (res.headersSent) return;
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
    ? error.status
    : 500;
  return res.status(status).json({
    error: {
      code: status === 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR",
      message: status === 500 ? "An unexpected error occurred." : error.message,
    },
  });
}

module.exports = { errorHandler, notFound };
