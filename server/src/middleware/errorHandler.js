const AppError = require('../utils/AppError');

/**
 * Centralized 404: no route matched.
 */
function notFoundHandler(req, res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Centralized error handler. Must be registered last.
 * - Operational AppErrors -> status + message + optional details
 * - Anything else -> 500 with a generic message; full error logged server-side
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const statusCode = err instanceof AppError && err.statusCode ? err.statusCode : 500;
  const isOperational = err instanceof AppError && err.isOperational;

  if (!isOperational) {
    console.error('[error] Unexpected failure:', err);
  }

  res.status(statusCode).json({
    error: isOperational ? err.message : 'Internal server error',
    ...(isOperational && err.details && Object.keys(err.details).length ? { details: err.details } : {}),
  });
}

module.exports = { notFoundHandler, errorHandler };
