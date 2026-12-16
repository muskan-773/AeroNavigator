const { haversineKm } = require('./haversine');

/**
 * Waypoint graph construction (see README "Route planner" for the write-up).
 *
 * Nodes: the static airport catalog. Edges: each airport connects to its k
 * nearest neighbors by great-circle distance — this yields short, flyable
 * hops where traffic actually exists, instead of a dense all-pairs graph
 * whose A* frontier would be enormous and whose routes would zig-zag.
 *
 * Connectivity guarantee: k-NN alone can leave isolated components (e.g. a
 * lone oceanic hub). After the k-NN pass we run union-find over the edge
 * set and, while more than one component remains, add an edge between the
 * geographically closest pair of airports lying in different components.
 * Every added bridge is the shortest possible cross-component hop, so the
 * augmentation adds minimal "unnatural" connectivity.
 */
function buildWaypointGraph(airports, { k = 4, longHaulEdges = [] } = {}) {
  const nodes = new Map(airports.map((a) => [a.iata, a]));
  const adjacency = new Map(airports.map((a) => [a.iata, []]));

  const hasEdge = (from, to) => adjacency.get(from).some((e) => e.to === to);
  const addEdge = (from, to) => {
    if (from === to || hasEdge(from, to)) return false;
    const distanceKm = haversineKm(nodes.get(from), nodes.get(to));
    adjacency.get(from).push({ to, distanceKm });
    adjacency.get(to).push({ to: from, distanceKm });
    return true;
  };

  // k-nearest-neighbor pass.
  for (const airport of airports) {
    const ranked = airports
      .filter((other) => other.iata !== airport.iata)
      .map((other) => ({ iata: other.iata, distanceKm: haversineKm(airport, other) }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, k);
    for (const neighbor of ranked) addEdge(airport.iata, neighbor.iata);
  }

  // Curated long-haul corridors (data/longHaulEdges.json): hub-to-hub nonstop
  // routes (JFK-LHR, LAX-NRT, SIN-SYD, ...) that nearest-neighbor geometry can
  // never produce because they span oceans. Unknown codes and duplicates are
  // skipped; distances still come from Haversine over the endpoints.
  let curatedEdges = 0;
  for (const edge of longHaulEdges || []) {
    if (!edge || typeof edge.from !== 'string' || typeof edge.to !== 'string') continue;
    const from = edge.from.trim().toUpperCase();
    const to = edge.to.trim().toUpperCase();
    if (!nodes.has(from) || !nodes.has(to)) continue;
    if (addEdge(from, to)) curatedEdges += 1;
  }

  // Union-find over current edges.
  const parent = new Map(airports.map((a) => [a.iata, a.iata]));
  const find = (x) => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const [from, edges] of adjacency) {
    for (const edge of edges) union(from, edge.to);
  }

  const componentOf = (iata) => find(iata);
  let bridges = 0;
  // Bridge components with the shortest cross-component airport pair.
  // The catalog is small (~90 nodes), so the O(c·n²) loop is trivial.
  for (;;) {
    const components = new Map(); // root -> [iata]
    for (const iata of nodes.keys()) {
      const root = componentOf(iata);
      if (!components.has(root)) components.set(root, []);
      components.get(root).push(iata);
    }
    if (components.size <= 1) break;

    let best = null;
    for (const [rootA, membersA] of components) {
      for (const [rootB, membersB] of components) {
        if (rootA >= rootB) continue;
        for (const a of membersA) {
          for (const b of membersB) {
            const d = haversineKm(nodes.get(a), nodes.get(b));
            if (!best || d < best.distanceKm) best = { a, b, distanceKm: d };
          }
        }
      }
    }
    if (!best) break; // cannot happen with >1 component, but guards loops
    addEdge(best.a, best.b);
    union(best.a, best.b);
    bridges += 1;
  }

  // Deterministic iteration order: neighbors sorted by distance.
  for (const [iata, edges] of adjacency) {
    edges.sort((x, y) => x.distanceKm - y.distanceKm || x.to.localeCompare(y.to));
    adjacency.set(iata, edges);
  }

  return { nodes, adjacency, bridges, curatedEdges };
}

module.exports = { buildWaypointGraph };
