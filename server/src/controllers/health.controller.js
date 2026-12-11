const env = require('../config/env');

/**
 * GET /api/health — liveness probe for the client and for Render deploys.
 */
function getHealth(req, res) {
  res.json({
    status: 'ok',
    uptimeSeconds: Math.round(process.uptime()),
    nodeEnv: env.nodeEnv,
    time: new Date().toISOString(),
  });
}

module.exports = { getHealth };
