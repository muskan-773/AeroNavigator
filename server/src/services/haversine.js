/**
 * Great-circle distance between two { latitude, longitude } points, in
 * kilometers, using the Haversine formula on a spherical Earth (mean radius
 * 6,371 km). Accuracy ~0.5% vs. an ellipsoidal model — more than enough for
 * route-cost ranking, where only relative distances matter.
 */
const EARTH_RADIUS_KM = 6371;
const toRad = (deg) => (deg * Math.PI) / 180;

function haversineKm(a, b) {
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const dLat = lat2 - lat1;
  const dLon = toRad(b.longitude - a.longitude);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

module.exports = { haversineKm, EARTH_RADIUS_KM };
