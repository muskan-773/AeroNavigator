const AppError = require('../utils/AppError');
const { historyRecord } = require('../validation/schemas');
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

/** POST /api/history { type, query } — used by flight-search recording. */
async function recordHistory(req, res) {
  const payload = parseOr400(historyRecord, req.body || {}, 'history payload');
  const persisted = await persistence.recordHistory(payload.type, payload.query);
  res.json({ recorded: persisted === true });
}

/** GET /api/history?limit= */
async function listHistory(req, res) {
  const entries = await persistence.listHistory(parseLimit(req.query.limit));
  res.json({ count: entries.length, history: entries });
}

/** DELETE /api/history — clears the ledger. */
async function clearHistory(req, res) {
  const deletedCount = await persistence.clearHistory();
  res.json({ deletedCount });
}

module.exports = { recordHistory, listHistory, clearHistory };
