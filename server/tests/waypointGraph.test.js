const test = require('node:test');
const assert = require('node:assert/strict');

const { buildWaypointGraph } = require('../src/services/waypointGraph');
const airportsData = require('../src/data/airports.json');

const longHaulEdges = require('../src/data/longHaulEdges.json');

const airport = (iata, latitude, longitude) => ({
  iata, name: `${iata} Intl`, city: iata, country: 'Testland', latitude, longitude,
});

function reachable(graph, from, to) {
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length) {
    const node = queue.shift();
    for (const edge of graph.adjacency.get(node)) {
      if (!seen.has(edge.to)) {
        seen.add(edge.to);
        queue.push(edge.to);
      }
    }
  }
  return seen.has(to);
}

test('every node in the real catalog is present with at least one edge', () => {
  const graph = buildWaypointGraph(airportsData);
  assert.equal(graph.nodes.size, airportsData.length);
  for (const iata of graph.nodes.keys()) {
    const edges = graph.adjacency.get(iata);
    assert.ok(edges.length >= 1, `${iata} has no edges`);
    for (const edge of edges) {
      assert.ok(edge.distanceKm > 0);
      assert.ok(graph.nodes.has(edge.to), `${iata} references unknown node ${edge.to}`);
    }
  }
});

test('the real catalog graph is fully connected', () => {
  const graph = buildWaypointGraph(airportsData);
  const first = airportsData[0].iata;
  for (const airportEntry of airportsData) {
    assert.ok(
      reachable(graph, first, airportEntry.iata),
      `${airportEntry.iata} unreachable from ${first}`
    );
  }
});

test('k-nearest neighbors are the closest airports, and split clusters get bridged', () => {
  // Cluster 1: a hub surrounded by satellites; every node's k-NN stays
  // inside the cluster. Cluster 2: two mutually-near airports far away —
  // k-NN alone leaves the two clusters disconnected, so the connectivity
  // pass must add a bridge edge.
  const fixture = [
    airport('HUB', 0, 0),
    airport('N1', 0, 1), // ~111 km
    airport('N2', 0, 2), // ~222 km
    airport('N3', 1, 0), // ~111 km
    airport('N4', 0, 3), // ~333 km
    airport('FAR1', 45, 45),
    airport('FAR2', 45.2, 45), // ~22 km from FAR1
    airport('FAR3', 45.1, 45.3), // keeps every FAR node's k=2 neighbors intra-cluster
  ];
  const graph = buildWaypointGraph(fixture, { k: 2 });

  // HUB's own k-NN picks its two closest satellites; other satellites may
  // additionally point back at HUB, so assert membership, not exact sets.
  const hubNeighbors = new Set(graph.adjacency.get('HUB').map((e) => e.to));
  assert.ok(hubNeighbors.has('N1'), 'HUB should connect to its nearest satellite N1');
  assert.ok(hubNeighbors.has('N3'), 'HUB should connect to its nearest satellite N3');
  assert.ok(!hubNeighbors.has('FAR1') && !hubNeighbors.has('FAR2'), 'HUB must not connect to the far cluster via k-NN');

  // The two clusters were disjoint before bridging; exactly one bridge
  // should join them, making every node reachable from HUB.
  assert.ok(graph.bridges >= 1, `expected >=1 bridge, got ${graph.bridges}`);
  for (const node of fixture.map((a) => a.iata)) {
    assert.ok(reachable(graph, 'HUB', node), `${node} should be bridged into the component`);
  }
});

test('edge distances are symmetric and adjacency is undirected', () => {
  const graph = buildWaypointGraph(airportsData.slice(0, 12));
  for (const [from, edges] of graph.adjacency) {
    for (const edge of edges) {
      const reverse = graph.adjacency.get(edge.to).find((e) => e.to === from);
      assert.ok(reverse, `missing reverse edge ${edge.to}->${from}`);
      assert.equal(reverse.distanceKm, edge.distanceKm);
    }
  }
});

test('every curated long-haul corridor references known, distinct airports', () => {
  const codes = new Set(airportsData.map((a) => a.iata));
  assert.ok(longHaulEdges.length >= 20, 'expected a meaningful corridor list');
  for (const edge of longHaulEdges) {
    assert.ok(edge.from && edge.to, 'corridor entries need from/to');
    assert.ok(codes.has(edge.from), `unknown corridor origin ${edge.from}`);
    assert.ok(codes.has(edge.to), `unknown corridor destination ${edge.to}`);
    assert.notEqual(edge.from, edge.to);
  }
});

test('graph with curated corridors stays connected and absorbs them', () => {
  const graph = buildWaypointGraph(airportsData, { longHaulEdges });
  assert.ok(graph.curatedEdges >= 20, `expected most corridors merged, got ${graph.curatedEdges}`);
  const first = airportsData[0].iata;
  for (const airportEntry of airportsData) {
    assert.ok(reachable(graph, first, airportEntry.iata), `${airportEntry.iata} unreachable`);
  }
  // LAX-NRT must now be a direct adjacency (it is a curated corridor).
  assert.ok(graph.adjacency.get('LAX').some((e) => e.to === 'NRT'), 'LAX-NRT corridor missing');
});

test('neighbor lists are sorted by ascending distance', () => {
  const graph = buildWaypointGraph(airportsData.slice(0, 20));
  for (const edges of graph.adjacency.values()) {
    for (let i = 1; i < edges.length; i += 1) {
      assert.ok(edges[i - 1].distanceKm <= edges[i].distanceKm);
    }
  }
});
