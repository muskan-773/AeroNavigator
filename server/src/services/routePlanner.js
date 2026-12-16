const { haversineKm } = require('./haversine');
const { astar } = require('./astar');

/**
 * Pure route planner: airport graph + per-node weather penalties in, route
 * summary out. No I/O, no network — the caller (routePlannerService) supplies
 * penalties from the cached batched weather fetch, which keeps this module
 * deterministic under unit tests.
 *
 * Edge cost: distanceKm · (1 + weatherWeight · penalty), where the edge's
 * penalty is the mean of its two endpoint node penalties (see README for why
 * node weather beats per-edge midpoint fetches).
 *
 * Heuristic: straight-line Haversine distance to the destination. Admissible
 * because every edge costs at least its distance (multiplier ≥ 1), and any
 * remaining path's distance sum is at least the straight-line remainder —
 * so h never overestimates the true remaining cost. It is also consistent
 * (h(a) ≤ dist(a,b) ≤ cost(a,b)), so the first goal pop is optimal.
 */
const CRUISE_KMH = 850;
const MIN_WEIGHT = 0;
const MAX_WEIGHT = 5;

function planRoute({ graph, origin, destination, weatherWeight = 1, penalties = new Map() }) {
  const from = String(origin || '').trim().toUpperCase();
  const to = String(destination || '').trim().toUpperCase();

  if (!graph.nodes.has(from)) return { error: 'unknown-origin' };
  if (!graph.nodes.has(to)) return { error: 'unknown-destination' };
  if (from === to) return { error: 'same-airport' };

  const weight = Number.isFinite(weatherWeight) ? weatherWeight : 1;
  const goalNode = graph.nodes.get(to);

  const heuristic = (node) => haversineKm(graph.nodes.get(node), goalNode);
  const nodePenalty = (node) => penalties.get(node) ?? 0;
  const edgePenalty = (a, b) => (nodePenalty(a) + nodePenalty(b)) / 2;
  const edgeCost = (a, b, distanceKm) => distanceKm * (1 + weight * edgePenalty(a, b));

  const search = astar({
    adjacency: graph.adjacency,
    start: from,
    goal: to,
    heuristic,
    edgeCost,
  });
  if (!search) return { error: 'unreachable' };

  const waypoints = search.path.map((iata) => {
    const airport = graph.nodes.get(iata);
    return {
      iata,
      name: airport.name,
      city: airport.city,
      country: airport.country,
      latitude: airport.latitude,
      longitude: airport.longitude,
      penalty: nodePenalty(iata),
    };
  });

  const segments = [];
  for (let i = 0; i < search.path.length - 1; i += 1) {
    const a = search.path[i];
    const b = search.path[i + 1];
    const edge = graph.adjacency.get(a).find((e) => e.to === b);
    const distanceKm = edge.distanceKm;
    const penalty = edgePenalty(a, b);
    segments.push({
      from: a,
      to: b,
      distanceKm,
      penalty,
      costKm: distanceKm * (1 + weight * penalty),
    });
  }

  const originAirport = graph.nodes.get(from);
  const destinationAirport = graph.nodes.get(to);
  const directKm = haversineKm(originAirport, destinationAirport);

  return {
    path: search.path,
    waypoints,
    segments,
    distanceKm: Math.round(search.pathDistanceKm),
    adjustedCostKm: Math.round(search.cost),
    directKm: Math.round(directKm),
    detourKm: Math.round(search.pathDistanceKm - directKm),
    durationHours: +(search.pathDistanceKm / CRUISE_KMH).toFixed(2),
    directDurationHours: +(directKm / CRUISE_KMH).toFixed(2),
    weatherWeight: weight,
  };
}

module.exports = { planRoute, CRUISE_KMH, MIN_WEIGHT, MAX_WEIGHT };
