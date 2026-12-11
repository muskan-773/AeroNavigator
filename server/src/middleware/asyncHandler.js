/**
 * Express 4 does not forward rejected promises from async route handlers to
 * the error middleware (Express 5 changes this). Wrapping every async
 * controller keeps centralized error handling authoritative for async flows
 * too — without this, one bad query param can take down the whole process
 * via an unhandled rejection.
 */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = asyncHandler;
