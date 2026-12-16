const AppError = require('../utils/AppError');
const { savedRouteCreate } = require('../validation/schemas');
const { parseOr400 } = require('../validation/parse');
const persistence = require('../services/persistence.service');

function parseLimit(raw, fallback = 20) {
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
    throw new AppError(400, 'limit must be an integer between 1 and 100');
  }
  return parsed;
}

async function createSavedRoute(req, res) {
  const payload = parseOr400(savedRouteCreate, req.body || {}, 'saved route payload');
  const doc = await persistence.createSavedRoute(payload);
  res.status(201).json({ savedRoute: doc });
}

async function listSavedRoutes(req, res) {
  const routes = await persistence.listSavedRoutes(parseLimit(req.query.limit));
  res.json({ count: routes.length, savedRoutes: routes });
}

async function deleteSavedRoute(req, res) {
  await persistence.deleteSavedRoute(req.params.id);
  res.json({ deleted: req.params.id });
}

module.exports = { createSavedRoute, listSavedRoutes, deleteSavedRoute };
