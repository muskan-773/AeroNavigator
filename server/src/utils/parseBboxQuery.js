const AppError = require('./AppError');

/**
 * Shared query-param validation for bounding-box endpoints (flights REST,
 * weather grid). Accepts lamin/lomin/lamax/lomax either all-present or all
 * absent (caller decides which is required), enforces numeric sanity,
 * geographic ranges, min < max, and an optional area cap in square degrees.
 */
function parseBboxQuery(query, { required = false, maxArea = null } = {}) {
  const { lamin, lomin, lamax, lomax } = query;
  const keys = [lamin, lomin, lamax, lomax];
  const anyProvided = keys.some((v) => v !== undefined);

  if (!anyProvided) {
    if (required) throw new AppError(400, 'bbox params required: lamin, lomin, lamax, lomax');
    return null;
  }
  if (keys.some((v) => v === undefined)) {
    throw new AppError(400, 'Provide all four bbox params: lamin, lomin, lamax, lomax');
  }

  const nums = keys.map(Number);
  if (nums.some((n) => !Number.isFinite(n))) {
    throw new AppError(400, 'bbox params must be numeric');
  }
  const [laMin, loMin, laMax, loMax] = nums;
  if (laMin >= laMax || loMin >= loMax) {
    throw new AppError(400, 'bbox min values must be strictly less than max values');
  }
  if (laMin < -90 || laMax > 90 || loMin < -180 || loMax > 180) {
    throw new AppError(400, 'bbox out of range');
  }
  if (maxArea !== null && (laMax - laMin) * (loMax - loMin) > maxArea) {
    throw new AppError(400, 'bbox too large; query a smaller region');
  }
  return { lamin: laMin, lomin: loMin, lamax: laMax, lomax: loMax };
}

module.exports = { parseBboxQuery };
