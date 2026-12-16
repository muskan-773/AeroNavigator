const mongoose = require('mongoose');

/**
 * A named route plan snapshot. The full planner result is stored verbatim so
 * a saved route can be re-rendered (and re-costed) later without re-running
 * A* — historical weather context intentionally frozen at save time.
 */
const savedRouteSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    origin: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
    destination: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
    weatherWeight: { type: Number, required: true, min: 0, max: 5, default: 1 },
    result: { type: mongoose.Schema.Types.Mixed, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

savedRouteSchema.index({ createdAt: -1 });

module.exports = mongoose.model('SavedRoute', savedRouteSchema);
