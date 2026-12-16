const airportService = require('./airportService');
const longHaulEdges = require('../data/longHaulEdges.json');
const { buildWaypointGraph } = require('./waypointGraph');
const { planRoute, CRUISE_KMH, MIN_WEIGHT, MAX_WEIGHT } = require('./routePlanner');
const routeWeather = require('./routeWeather.service');
const AppError = require('../utils/AppError');

/**
 * Composition root for planning: builds (once) the waypoint graph from the
 * static airport catalog, gathers cached node weather penalties, and runs the
 * pure A* planner. The graph is static, so it is constructed lazily exactly
 * once per process.
 */
let graphPromise = null;

function getGraph() {
  if (!graphPromise) {
    graphPromise = Promise.resolve(
      buildWaypointGraph(airportService.listAirports(), { longHaulEdges })
    );
  }
  return graphPromise;
}

const messageFor = {
  'unknown-origin': 'Unknown origin airport code',
  'unknown-destination': 'Unknown destination airport code',
  'same-airport': 'Origin and destination must differ',
  unreachable: 'No route found between these airports in the waypoint graph',
};

async function planRouteWithWeather({ origin, destination, weatherWeight }) {
  const graph = await getGraph();

  const weight = weatherWeight === undefined || weatherWeight === null ? 1 : Number(weatherWeight);
  if (!Number.isFinite(weight) || weight < MIN_WEIGHT || weight > MAX_WEIGHT) {
    throw new AppError(400, `weatherWeight must be a number between ${MIN_WEIGHT} and ${MAX_WEIGHT}`);
  }

  const { penalties, weatherUsed } = await routeWeather.getNodePenalties(
    [...graph.nodes.values()]
  );

  const result = planRoute({ graph, origin, destination, weatherWeight: weight, penalties });
  if (result.error) {
    const hint =
      result.error === 'unknown-origin' || result.error === 'unknown-destination'
        ? '. Use GET /api/airports to list supported codes'
        : '';
    throw new AppError(400, `${messageFor[result.error]}${hint}`);
  }

  return { ...result, weatherUsed, cruiseKmh: CRUISE_KMH };
}

module.exports = { planRouteWithWeather, getGraph };
