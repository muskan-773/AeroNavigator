/**
 * Persistence end-to-end check: boots an in-memory MongoDB, spawns the API
 * against it, exercises saved-routes and history endpoints over HTTP, then
 * tears both down. Run with: npm run verify:persistence
 *
 * Requires network access on first run to download the mongodb-memory-server
 * binary. The script intentionally prints only ids/counts — never secrets —
 * and exists to complement the unit suite with real mongoose + HTTP wiring.
 */
const { spawn } = require('child_process');
const { MongoMemoryServer } = require('mongodb-memory-server');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, body) {
  const res = await fetch(`http://localhost:4002${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

const resultFixture = (path, distanceKm) => ({
  path,
  distanceKm,
  adjustedCostKm: distanceKm,
  directKm: distanceKm,
  detourKm: 0,
  durationHours: +(distanceKm / 850).toFixed(2),
  directDurationHours: +(distanceKm / 850).toFixed(2),
  waypoints: path.map((iata) => ({ iata, latitude: 0, longitude: 0 })),
  segments: [],
});

async function main() {
  const mongo = await MongoMemoryServer.create();
  const uri = mongo.getUri('aeronavigator');
  console.log('mongo-uri-ready');

  const server = spawn('node', ['src/server.js'], {
    cwd: __dirname + '/..',
    env: { ...process.env, PORT: '4002', MONGO_URI: uri },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (d) => process.stdout.write(`[api] ${d}`));
  server.stderr.on('data', (d) => process.stderr.write(`[api!] ${d}`));

  try {
    // Wait for API readiness (health endpoint becomes reachable).
    let health = null;
    for (let i = 0; i < 40; i += 1) {
      try {
        health = await call('GET', '/api/health');
        break;
      } catch {
        await wait(500);
      }
    }
    if (!health || health.status !== 200) throw new Error('API failed to become healthy');

    const created = await call('POST', '/api/saved-routes', {
      name: 'Atlantic shuttle',
      origin: 'lhr',
      destination: 'JFK',
      weatherWeight: 2,
      result: resultFixture(['LHR', 'JFK'], 5540),
    });
    console.log('create saved-route:', created.status, created.json.savedRoute?._id ? 'id-ok' : created.json);
    if (created.status !== 201) throw new Error('create failed');

    const listed = await call('GET', '/api/saved-routes');
    console.log('list saved-routes:', listed.status, 'count=', listed.json.count,
      'name=', listed.json.savedRoutes?.[0]?.name,
      'origin-upper=', listed.json.savedRoutes?.[0]?.origin);
    if (listed.json.count !== 1) throw new Error('expected one saved route');

    // Plan a route; backend should record history automatically.
    const plan = await call('POST', '/api/routes/plan', { origin: 'LHR', destination: 'JFK', weatherWeight: 1 });
    console.log('plan:', plan.status, plan.json.path?.join('->'), `${plan.json.distanceKm}km`);

    const flightSearch = await call('POST', '/api/history', { type: 'flight-search', query: 'filters {"callsign":"BAW"}' });
    console.log('history record:', flightSearch.status, JSON.stringify(flightSearch.json));

    const history = await call('GET', '/api/history');
    console.log('history list:', history.status, 'count=', history.json.count,
      'types=', history.json.history?.map((h) => h.type).join(','));
    if ((history.json.count || 0) < 2) throw new Error('expected route-plan + flight-search entries');

    const deleted = await call('DELETE', `/api/saved-routes/${listed.json.savedRoutes[0]._id}`);
    console.log('delete saved-route:', deleted.status, JSON.stringify(deleted.json));

    const gone = await call('DELETE', `/api/saved-routes/${listed.json.savedRoutes[0]._id}`);
    console.log('delete again (expect 404):', gone.status, JSON.stringify(gone.json));

    const cleared = await call('DELETE', '/api/history');
    console.log('clear history:', cleared.status, JSON.stringify(cleared.json));
    const emptyHistory = await call('GET', '/api/history');
    if (emptyHistory.json.count !== 0) throw new Error('history should be empty');

    console.log('PERSISTENCE-E2E-PASS');
  } finally {
    server.kill('SIGTERM');
    await wait(1000);
    await mongo.stop();
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error('PERSISTENCE-E2E-FAIL:', err.message);
    process.exit(1);
  }
);
