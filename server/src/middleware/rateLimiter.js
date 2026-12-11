const rateLimit = require('express-rate-limit');

/**
 * Global limiter for the REST API. Socket.IO traffic does not pass through
 * Express middleware, so socket-level abuse control lives in sockets/index.js.
 */
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

module.exports = { apiLimiter };
