const mongoose = require('mongoose');

/**
 * Recent-search ledger for route plans and flight searches. Two retention
 * mechanisms: a 30-day TTL index (Mongo deletes old entries automatically)
 * plus a hard document cap enforced at write time in the persistence service,
 * so the collection stays bounded even under bursty recording.
 */
const searchHistorySchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      enum: ['route-plan', 'flight-search'],
    },
    query: { type: String, required: true, trim: true, minlength: 1, maxlength: 300 },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

searchHistorySchema.index({ createdAt: -1 });
// TTL: expire documents 30 days after createdAt.
searchHistorySchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

module.exports = mongoose.model('SearchHistory', searchHistorySchema);
