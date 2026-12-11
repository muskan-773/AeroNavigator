const test = require('node:test');
const assert = require('node:assert/strict');

const {
  CELL_SIZE_DEG,
  cellForPosition,
  cellForFlight,
  cellsForBbox,
  groupFlightsByCell,
} = require('../src/services/flightCells');

test('cellForPosition quantizes coordinates into 5-degree cells', () => {
  assert.equal(CELL_SIZE_DEG, 5);
  assert.equal(cellForPosition(47.3, 8.5), 'cell:9:1');
  assert.equal(cellForPosition(-33.9, 151.2), 'cell:-7:30');
  assert.equal(cellForPosition(0.2, -0.2), 'cell:0:-1'); // [-5, 0) longitudes are cell -1
});

test('cell boundaries land in the expected cell', () => {
  assert.equal(cellForPosition(45, 10), 'cell:9:2'); // exact multiple of 5
  assert.equal(cellForPosition(44.999, 10), 'cell:8:2');
  assert.equal(cellForPosition(50, 179.9), 'cell:10:35');
  assert.equal(cellForPosition(10, -180), 'cell:2:-36');
});

test('cellForFlight routes positioned flights and rejects bad ones', () => {
  assert.equal(cellForFlight({ latitude: 47.1, longitude: 8.3 }), 'cell:9:1');
  assert.equal(cellForFlight(null), null);
  assert.equal(cellForFlight({ latitude: null, longitude: 8.3 }), null);
  assert.equal(cellForFlight({ latitude: 'x', longitude: 8.3 }), null);
});

test('a flight inside a bbox maps to one of the rooms that bbox subscribes to', () => {
  // Roughly central Europe.
  const bbox = { south: 40, west: 0, north: 52, east: 25 };
  const rooms = new Set(cellsForBbox(bbox));

  const samplePoints = [
    [41.0, 0.5], [46.2, 8.5], [51.5, 0.4], [48.8, 2.3], [50.9, 24.5], [40.5, 24.9],
  ];
  for (const [lat, lon] of samplePoints) {
    assert.ok(rooms.has(cellForPosition(lat, lon)), `room for (${lat},${lon}) missing from bbox rooms`);
  }
});

test('groupByCell buckets flights and ignores unpositioned entries', () => {
  const groups = groupFlightsByCell([
    { icao24: 'a', latitude: 47.1, longitude: 8.3 },
    { icao24: 'b', latitude: 47.9, longitude: 9.1 }, // same cell as 'a'
    { icao24: 'c', latitude: 10.0, longitude: 20.0 },
    { icao24: 'bad', latitude: null, longitude: null },
  ]);

  assert.deepEqual([...groups.keys()].sort(), ['cell:2:4', 'cell:9:1']);
  assert.deepEqual(groups.get('cell:9:1').map((f) => f.icao24), ['a', 'b']);
  assert.deepEqual(groups.get('cell:2:4').map((f) => f.icao24), ['c']);
});
