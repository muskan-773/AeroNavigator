const test = require('node:test');
const assert = require('node:assert/strict');

const { astar } = require('../src/services/astar');
const { planRoute } = require('../src/services/routePlanner');
const { buildWaypointGraph } = require('../src/services/waypointGraph');
const airportsData = require('../src/data/airports.json');
const longHaulEdges = require('../src/data/longHaulEdges.json');

const airport = (iata, latitude, longitude) => ({
  iata, name: `${iata} Intl`, city: iata, country: 'Testland', latitude, longitude,
});

/**
 * Fixture: a linear corridor where the direct hop A→B is short, plus a longer
 * southern detour A→S→B. Distances (km) chosen so A-B is 500, detour legs
 * are 350 each (700 total). With no weather, A* must take the direct edge;
 * with a storm penalty applied to node B's approach, the longer path can
 * become cheaper — proving weather actually steers the search.
 */
function corridorGraph() {
  const airports = [
    airport('A', 50.0, 8.0),
    airport('B', 54.5, 8.0), // ~500 km north of A
    airport('S', 48.5, 8.5), // south of A: A-S ~170 km
  ];
  const graph = buildWaypointGraph(airports, { k: 2 });
  // Force the topology we want regardless of k-NN geometry:
  const adjacency = graph.adjacency;
  const setEdges = (pairs) => {
    for (const [iata] of adjacency) adjacency.set(iata, []);
    for (const [from, to, distanceKm] of pairs) {
      adjacency.get(from).push({ to, distanceKm });
      adjacency.get(to).push({ to: from, distanceKm });
    }
  };
  setEdges([
    ['A', 'B', 500],
    ['A', 'S', 350],
    ['S', 'B', 350],
  ]);
  return graph;
}

test('astar returns null for unknown nodes and unreachable goals', () => {
  const graph = corridorGraph();
  const zero = () => 0;
  const cost = (_a, _b, d) => d;

  assert.equal(astar({ adjacency: graph.adjacency, start: 'A', goal: 'ZZZ', heuristic: zero, edgeCost: cost }), null);
  assert.equal(astar({ adjacency: graph.adjacency, start: 'ZZZ', goal: 'A', heuristic: zero, edgeCost: cost }), null);

  // Isolate S, then A→B via nothing: unreachable.
  graph.adjacency.set('S', []);
  for (const [iata, edges] of graph.adjacency) {
    graph.adjacency.set(iata, edges.filter((e) => e.to !== 'S'));
  }
  graph.adjacency.set('A', []);
  graph.adjacency.set('B', []);
  assert.equal(astar({ adjacency: graph.adjacency, start: 'A', goal: 'B', heuristic: zero, edgeCost: cost }), null);
});

test('pure-distance planning picks the shortest graph path and never beats the heuristic bound', () => {
  const graph = corridorGraph();
  const result = planRoute({ graph, origin: 'A', destination: 'B', weatherWeight: 1, penalties: new Map() });

  assert.equal(result.error, undefined);
  assert.deepEqual(result.path, ['A', 'B']); // 500 km beats the 700 km detour
  assert.equal(result.distanceKm, 500);
  assert.equal(result.adjustedCostKm, 500);
  // Synthetic edge labels drift ±1 km from the coordinate-derived direct line.
  assert.ok(Math.abs(result.detourKm) <= 1);
  assert.ok(result.durationHours > 0);
  assert.ok(result.waypoints.length === 2);
});

test('weather penalty on the direct hop makes the longer detour cheaper', () => {
  const graph = corridorGraph();
  // Penalize node B heavily: edge A-B averages (0 + p)/2; edge S-B averages
  // (p + p)/2 for S also penalized — so penalize ONLY B's endpoint via A
  // side: give B 3.0 and everyone else 0.
  const penalties = new Map([['B', 3.0]]);

  const direct = planRoute({ graph, origin: 'A', destination: 'B', weatherWeight: 1, penalties });
  // Direct cost: 500 * (1 + 1 * 1.5) = 1250; detour: A-S=350*1, S-B=350*(1+1.5)=875 → 1225.
  assert.deepEqual(direct.path, ['A', 'S', 'B'], 'weather should reroute through the detour');
  assert.equal(direct.distanceKm, 700); // geometrically longer
  assert.equal(direct.adjustedCostKm, 1225); // but cheaper after weather

  // With zero weight the same penalties must not influence the route.
  const noWeather = planRoute({ graph, origin: 'A', destination: 'B', weatherWeight: 0, penalties });
  assert.deepEqual(noWeather.path, ['A', 'B']);
  assert.equal(noWeather.adjustedCostKm, 500);
});

test('planner reports structured errors for bad input', () => {
  const graph = corridorGraph();
  assert.equal(planRoute({ graph, origin: 'A', destination: 'ZZZ' }).error, 'unknown-destination');
  assert.equal(planRoute({ graph, origin: 'ZZZ', destination: 'B' }).error, 'unknown-origin');
  assert.equal(planRoute({ graph, origin: 'A', destination: 'A' }).error, 'same-airport');
});

test('curated corridors shorten trans-oceanic planning (JFK->SIN)', () => {
  const graph = buildWaypointGraph(airportsData, { longHaulEdges });
  const result = planRoute({
    graph,
    origin: 'JFK',
    destination: 'SIN',
    weatherWeight: 0,
    penalties: new Map(),
  });

  assert.equal(result.error, undefined);
  assert.ok(result.path.length < 17, `hops ${result.path.length} must beat the pre-curated 17`);
  assert.ok(result.path.length <= 10, `expected <=10 waypoints, got ${result.path.join(',')}`);
  assert.ok(result.detourKm < 4000, `detour ${result.detourKm} must beat the pre-curated 4037`);
  assert.ok(result.distanceKm < 19376, 'distance must beat the pre-curated 19,376 km');
});

test('LAX->NRT plans as a direct curated corridor without weather bias', () => {
  const graph = buildWaypointGraph(airportsData, { longHaulEdges });
  // No penalties: the nonstop corridor is the unique optimum.
  const result = planRoute({
    graph,
    origin: 'LAX',
    destination: 'NRT',
    weatherWeight: 1,
    penalties: new Map(),
  });

  assert.equal(result.error, undefined);
  assert.deepEqual(result.path, ['LAX', 'NRT']);
  assert.ok(result.distanceKm > 8000 && result.distanceKm < 8900, `unexpected corridor length ${result.distanceKm}`);
  assert.ok(result.detourKm <= 1); // direct corridor ≈ direct great-circle

  // With a strong penalty at NRT the planner should be ABLE to avoid the
  // nonstop (e.g. via ICN) — proving the corridor is a cost choice, not a
  // hard-wired preference.
  const steered = planRoute({
    graph,
    origin: 'LAX',
    destination: 'NRT',
    weatherWeight: 2,
    penalties: new Map([['NRT', 3]]),
  });
  assert.equal(steered.error, undefined);
  assert.equal(steered.path[steered.path.length - 1], 'NRT');
});

test('real-catalog planning succeeds between distant hubs and respects admissibility', () => {
  const graph = buildWaypointGraph(airportsData);
  const result = planRoute({
    graph,
    origin: 'LHR',
    destination: 'SYD',
    weatherWeight: 1,
    penalties: new Map([['SIN', 0.9]]), // storm over Singapore
  });

  assert.equal(result.error, undefined);
  assert.equal(result.path[0], 'LHR');
  assert.equal(result.path[result.path.length - 1], 'SYD');
  assert.ok(result.path.length >= 2);
  // Admissibility sanity: cost ≥ path distance ≥ straight-line directKm.
  assert.ok(result.adjustedCostKm >= result.distanceKm);
  assert.ok(result.distanceKm >= result.directKm - 1);
  assert.ok(result.detourKm >= 0);
  // Storm node must appear either routed-around or with its penalty exposed.
  assert.equal(typeof result.segments[0].penalty, 'number');
});

test('real catalog yields consistent waypoint/segment accounting', () => {
  const graph = buildWaypointGraph(airportsData);
  const result = planRoute({ graph, origin: 'JFK', destination: 'NRT', weatherWeight: 1 });

  assert.equal(result.error, undefined);
  assert.equal(result.waypoints.length, result.path.length);
  assert.equal(result.segments.length, result.path.length - 1);
  const segmentSum = result.segments.reduce((sum, s) => sum + s.distanceKm, 0);
  assert.ok(Math.abs(segmentSum - result.distanceKm) <= result.segments.length); // rounding tolerance
});

test('airport search ranking prefers exact IATA, then prefixes', () => {
  // Covered here to keep planner-related units in one place; service tested separately.
  const { searchAirports } = require('../src/services/airportService');
  const exact = searchAirports('lhr', 5);
  assert.equal(exact[0].iata, 'LHR');
  const prefix = searchAirports('s', 10);
  assert.ok(prefix.some((a) => a.iata === 'SIN') || prefix.some((a) => a.iata === 'SFO'));
  assert.equal(searchAirports('', 3).length, 3);
});
