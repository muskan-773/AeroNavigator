const env = require('../config/env');
const poller = require('../services/flightPoller.service');
const openskyService = require('../services/opensky.service');

/**
 * GET /api/health — liveness plus live-pipeline observability (poll cadence,
 * connection count, snapshot size, OpenSky quota state) for the client status
 * panel and for Render uptime probes.
 */
function getHealth(req, res) {
  res.json({
    status: 'ok',
    uptimeSeconds: Math.round(process.uptime()),
    nodeEnv: env.nodeEnv,
    time: new Date().toISOString(),
    poller: poller.getStatus(),
    opensky: openskyService.getQuotaState(),
  });
}

module.exports = { getHealth };
