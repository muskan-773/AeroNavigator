/**
 * Operational error with an HTTP status code.
 * Anything thrown that is NOT an instance of AppError is treated as an
 * unexpected bug and logged with a stack trace (see middleware/errorHandler).
 */
class AppError extends Error {
  constructor(statusCode, message, details = {}) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;
