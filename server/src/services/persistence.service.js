const mongoose = require('mongoose');

const env = require('../config/env');
const AppError = require('../utils/AppError');
const SavedRoute = require('../models/SavedRoute');
const SearchHistory = require('../models/SearchHistory');

/**
 * Persistence composition layer. Every public method first passes through the
 * availability guard: with no MONGO_URI (local dev before Phase 7 deploys
 * Atlas) or without a live connection, reads and writes raise a clean 503
 * instead of crashing the request path. History recording is additionally
 * best-effort — a recording failure must never fail the user's actual action.
 */
const HISTORY_CAP = 200;
const SAVED_ROUTES_CAP = 50;
const HISTORY_TTL_DAYS = 30;

function isPersistenceEnabled() {
  return Boolean(env.mongoUri) && mongoose.connection.readyState === 1;
}

function ensurePersistence() {
  if (!isPersistenceEnabled()) {
    throw new AppError(503, 'Persistence unavailable: MONGO_URI is not configured or the database is not connected');
  }
}

/** Pure factory for unit-testing the guard mapping. */
function buildGuard(enabled, message = 'unavailable') {
  return () => {
    if (!enabled) throw new AppError(503, message);
  };
}

async function trimCollection(Model, cap) {
  const count = await Model.countDocuments();
  if (count <= cap) return 0;
  const overflow = count - cap;
  const oldest = await Model.find().sort({ createdAt: 1 }).limit(overflow).select({ _id: 1 });
  const ids = oldest.map((doc) => doc._id);
  await Model.deleteMany({ _id: { $in: ids } });
  return ids.length;
}

async function createSavedRoute(payload) {
  ensurePersistence();
  const doc = await SavedRoute.create(payload);
  await trimCollection(SavedRoute, SAVED_ROUTES_CAP);
  return doc;
}

async function listSavedRoutes(limit = 20) {
  ensurePersistence();
  return SavedRoute.find().sort({ createdAt: -1 }).limit(limit).lean();
}

async function deleteSavedRoute(id) {
  ensurePersistence();
  if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid saved route id');
  }
  const outcome = await SavedRoute.deleteOne({ _id: id });
  if (outcome.deletedCount === 0) throw new AppError(404, 'Saved route not found');
  return id;
}

async function recordHistory(type, query) {
  if (!isPersistenceEnabled()) return null;
  try {
    await SearchHistory.create({ type, query: String(query).slice(0, 300) });
    await trimCollection(SearchHistory, HISTORY_CAP);
    return true;
  } catch (err) {
    console.warn(`[history] recording skipped: ${err.message}`);
    return false;
  }
}

async function listHistory(limit = 20) {
  ensurePersistence();
  return SearchHistory.find().sort({ createdAt: -1 }).limit(limit).lean();
}

async function clearHistory() {
  ensurePersistence();
  const outcome = await SearchHistory.deleteMany({});
  return outcome.deletedCount || 0;
}

module.exports = {
  createSavedRoute,
  listSavedRoutes,
  deleteSavedRoute,
  recordHistory,
  listHistory,
  clearHistory,
  isPersistenceEnabled,
  _internals: { buildGuard, trimCollection, HISTORY_CAP, SAVED_ROUTES_CAP, HISTORY_TTL_DAYS },
};
