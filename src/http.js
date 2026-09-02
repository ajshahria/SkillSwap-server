class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}
const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
function notFound(req, res) { res.status(404).json({ message: `Route not found: ${req.method} ${req.path}` }); }
function errorHandler(error, req, res, _next) {
  const status = error.status || (error.code === 11000 ? 409 : 500);
  const message = error.code === 11000 ? "A record with those details already exists" : error.message || "Internal server error";
  if (status >= 500) console.error(`${req.method} ${req.path}:`, error);
  res.status(status).json({ message, ...(error.details ? { details: error.details } : {}) });
}
module.exports = { HttpError, asyncHandler, notFound, errorHandler };
