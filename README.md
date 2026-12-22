# AeroNavigator Live

Real-time flight tracking and weather-aware route planning, built as an end-to-end full-stack system: a Socket.IO push pipeline for live air traffic, an Open-Meteo weather layer with a unit-tested penalty model, and an A* route planner whose edge costs price weather into the route.

**Live client:** https://aero-navigator.vercel.app
**Live API:** https://aeronavigator-api.onrender.com
**Health probe:** https://aeronavigator-api.onrender.com/api/health

## What it does

- **Live flight map** — aircraft positions pushed over Socket.IO, scoped per client viewport, with markers rotated by heading and dead-reckoned between updates so planes glide instead of teleporting.
- **Flight details** — click any aircraft for callsign, altitude, speed, heading, origin country, vertical rate — plus current weather at the aircraft's position.
- **Weather layer** — click anywhere for point conditions (temperature, wind, gusts, precipitation, visibility, cloud cover) and toggle a viewport overlay of penalty-colored wind arrows with precipitation badges.
- **Weather-aware route planner** — pick origin/destination airports and a weather weight; A* plans over an airport waypoint graph whose edge costs combine Haversine distance with a weather penalty, and the map renders the planned route against the dashed direct great-circle route.
- **Persistence** — save routes and revisit a recent-search ledger (route plans and flight searches) stored in MongoDB Atlas, with TTL and cap-based retention.
- **Quota-resilient data access** — TTL caching with single-flight dedupe and stale-on-error fallback keeps a single Node process inside OpenSky's daily credit budgets, with budget-derived poll cadence, idle pause, and 429 backoff.

## Production status

Verified by direct probes of the deployed services:

| Subsystem | Status | Evidence |
| --- | --- | --- |
| Client hosting + API wiring | ✅ live | Vercel serves the bundle; it targets the Render API with no localhost references |
| API health / production config | ✅ live | `/api/health` → `status: ok`, `nodeEnv: production`, OpenSky `authenticated: true`, ~96 s poll cadence |
| Socket.IO transport | ✅ live | handshake returns a session id with websocket upgrade advertised |
| Airports catalog | ✅ live | `GET /api/airports` returns the 90-airport catalog |
| Route planner + weather (Open-Meteo) | ✅ live | production `POST /api/routes/plan` returned `JFK → NRT → SIN` with `weatherUsed: true` |
| Live flight feed (OpenSky) | ⚠️ pending ops | `snapshotSize: 0` with recurring upstream 503s despite a connected client and valid credentials — diagnose via the `[opensky] upstream failure` log line in Render logs |
| Browser REST access | ✅ live | responses echo `access-control-allow-origin: https://aero-navigator.vercel.app` for the client origin |
| Saved routes / history | ⚠️ pending ops | returns the documented 503 until `MONGO_URI` is configured on Render |

The three ⚠️ rows are environment-variable / upstream-network operations, not code defects — the graceful-degradation behaviors they exercise (clean 503s, planner working without persistence, poller backoff) are themselves tested features.

## Architecture

```mermaid
flowchart LR
  subgraph CLIENT["Client — Vercel (React + Vite + Tailwind + react-leaflet)"]
    UI["Map, flight markers, weather overlay,\nroute planner, saved routes"]
    SOCK["socket.io-client (singleton)"]
    REST["fetch wrappers"]
  end

  subgraph API["API — Render (Node.js + Express + Socket.IO)"]
    ROUTES["Routes / Controllers\n(Zod-validated REST)"]
    SOCKSVC["Socket layer\n(quantized viewport grid-cell rooms)"]
    POLLER["Flight poller\n(quota-aware cadence, diff engine)"]
    PLANNER["A* route planner\n(Haversine + weather-weighted edges)"]
    CACHE["TTL cache\n(single-flight, stale-on-error)"]
    PERSIST["Mongoose models\n(SavedRoute, SearchHistory)"]
  end

  OPENSKY["OpenSky Network API\n(OAuth2 client credentials)"]
  METEO["Open-Meteo API\n(keyless)"]
  ATLAS[("MongoDB Atlas")]

  UI --> REST --> ROUTES
  UI <--> SOCK <--> SOCKSVC
  SOCKSVC <--> POLLER
  POLLER --> CACHE --> OPENSKY
  ROUTES --> PLANNER --> CACHE
  ROUTES --> CACHE --> METEO
  POLLER --> METEO
  ROUTES --> PERSIST --> ATLAS
```

The request path is strictly layered: routes → controllers (Zod validation, centralized errors) → services (upstream I/O, caching, planning) → models. Upstream schemas (OpenSky positional state arrays, Open-Meteo hourly/current splits) are quarantined inside pure normalizer modules, which is what makes them cheap to unit-test.

## Tech stack

| Layer | Choices |
| --- | --- |
| Frontend | React 18, Vite 5, Tailwind CSS, Leaflet / react-leaflet, socket.io-client |
| Backend | Node.js, Express, Socket.IO, helmet, morgan, express-rate-limit, Zod |
| Data | OpenSky Network (live state vectors, OAuth2 client credentials), Open-Meteo (weather, keyless) |
| Persistence | MongoDB Atlas via Mongoose (saved routes, search history with TTL + caps) |
| Tests | Node built-in test runner — 74 unit tests — plus an in-memory-MongoDB persistence E2E script |
| Deployment | Client on Vercel, API on Render (`render.yaml` blueprint) |

## Repository layout

```
client/        React + Vite + Tailwind + react-leaflet frontend (vercel.json: build/output/SPA rewrites)
server/        Node.js + Express + Socket.IO backend
  src/routes/      HTTP routing
  src/controllers/ validation + orchestration
  src/services/    OpenSky/Open-Meteo access, cache, poller, A* planner, persistence
  src/models/      Mongoose schemas
  src/data/        airports catalog + curated long-haul corridors (JSON)
  src/validation/  Zod schemas
  tests/           74 unit tests
render.yaml    Render service blueprint (env var names only, no values)
```

## Run it locally

```bash
# Backend
cd server
cp .env.example .env        # add OPENSKY_CLIENT_ID / _SECRET; MONGO_URI optional
npm install
npm test                    # 74 unit tests
npm run verify:persistence  # optional: in-memory MongoDB persistence E2E
npm run dev                 # http://localhost:4000

# Frontend (second terminal)
cd client
npm install
npm run dev                 # http://localhost:5173 (proxies /api and /socket.io)
```

Anonymous OpenSky credentials work locally (400 credits/day, ~16-minute live-update cadence); adding API-client credentials drops the cadence to ~96 s.

## Environment variables

`server/.env` (and the same names as Render env vars):

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | prod | Listen port — Render injects it; do not set |
| `NODE_ENV` | – | `production` enables helmet + combined morgan logging; `test` silences morgan |
| `CORS_ORIGIN` | yes (prod) | Comma-separated allowed origins; must exactly match the Vercel URL |
| `MONGO_URI` | no | Atlas connection string; without it persistence endpoints return 503 and everything else works |
| `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET` | recommended | OAuth2 client credentials from the OpenSky account page's API client |
| `OPENSKY_TOKEN_URL`, `OPENSKY_BASE_URL` | no | Endpoint overrides |
| `OPENSKY_POLL_INTERVAL_MS` | no | Explicit poller cadence override (clamped 10 s–1 h) |
| `OPEN_METEO_BASE_URL` | no | Open-Meteo endpoint override |

`client/.env`:

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | Empty in dev (Vite proxy); in production the Render API URL — used by both REST calls and the Socket.IO connection |

## API reference

| Endpoint | Params / body | Notes |
| --- | --- | --- |
| `GET /api/health` | – | Liveness probe (Render health check); reports poller cadence/state and OpenSky quota |
| `GET /api/flights` | optional `lamin,lomin,lamax,lomax`, `limit` (1–2000) | Live state vectors; all-or-none bbox params; area capped at 62,500 sq° |
| `GET /api/weather` | required `latitude,longitude` | Point conditions plus the derived `penalty` score |
| `GET /api/weather/grid` | required bbox; optional `step` (0.1–30°) | Snapped ≤100-point grid; one Open-Meteo multi-location request; cached 10 min |
| `GET /api/airports` | optional `q`, `limit` | Search the static 90-airport catalog, exact-IATA ranked first |
| `POST /api/routes/plan` | `{ origin, destination, weatherWeight? }` | A* route: waypoints, segments, distance, weather-adjusted cost, duration (850 km/h), direct-route comparison, `weatherUsed` |
| `POST/GET/DELETE /api/saved-routes` | `{ name, origin, destination, weatherWeight?, result }`; `?limit=`; `DELETE /:id` | Named route snapshots; capped at 50 documents |
| `POST/GET/DELETE /api/history` | `{ type: route-plan\|flight-search, query }`; `?limit=`; `DELETE /` clears | Recent-search ledger; plans and flight searches recorded automatically |

## Live socket protocol

1. Client → server: `viewport:subscribe` `{ south, west, north, east }` whenever the map settles (throttled server-side to one per 750 ms; the ack returns joined rooms).
2. Server → client: `flights:snapshot` — viewport-scoped bootstrap, capped at 2,500 flights.
3. Server → client: `flights:update` — deltas (`added`, `updated`, `removed`) emitted only to the grid-cell rooms covering each subscriber's viewport; world-zoom clients fall back to a `flights:all` room.
4. Client → server: `viewport:unsubscribe` leaves all rooms.

Viewports are quantized to fixed 5° grid cells (`cell:<latIdx>:<lonIdx>`) rather than exact bounding boxes — exact viewports never collide, so per-bbox rooms would defeat fan-out entirely; cells are shared across clients, and a room-count cap bounds membership with the `flights:all` fallback at world zoom.

## Route planner

**Graph.** Nodes are the 90 airports of `server/src/data/airports.json`. Each airport connects to its **k=4 nearest neighbors** by great-circle distance; a curated list of ~47 **long-haul hub corridors** (`data/longHaulEdges.json` — JFK–LHR, LAX–NRT, SFO–ICN, SIN–SYD, DXB–LHR, GRU–MAD, SYD–AKL, …) is then merged in, because nearest-neighbor geometry can never produce ocean-spanning nonstops; unknown codes and duplicates are skipped. A union-find pass finally bridges any remaining components with the shortest cross-component airport pair, guaranteeing every pair of airports is mutually reachable. Corridors are cost edges, not hard-wired legs — a strong weather penalty at a corridor endpoint can still make a multi-hop alternative cheaper, which unit tests demonstrate.

**Edge cost.**

```
cost(a,b) = haversine(a,b) · (1 + weatherWeight · penalty(a,b))
penalty(a,b) = (p(a) + p(b)) / 2        # endpoint weather penalties averaged
```

**Heuristic admissibility.** `h(n)` is the Haversine distance from `n` to the destination. Every edge costs at least its own distance (`1 + weatherWeight·penalty ≥ 1`, penalties non-negative), so any remaining path costs at least its length, which is at least the straight-line remainder — `h` never overestimates. It is also consistent (`h(a) ≤ dist(a,b) ≤ cost(a,b)`), so the first goal expansion is provably optimal.

**Weather strategy.** Node weather is fetched once per plan for all graph nodes in a single Open-Meteo multi-location request, cached ten minutes and reused across plans — instead of per-edge midpoint fetches serialized inside A* expansion. Endpoint averaging over midpoints is the accepted approximation. If Open-Meteo is unavailable, penalties fall back to zero and the response carries `weatherUsed: false` — planning degrades to distance-optimal routing rather than failing.

## Weather penalty

Both weather endpoints attach a `penalty` in [0, 1] — one number meaning "how bad is it to fly through here", consumed by the overlay's colors and the planner's edge costs alike:

```
penalty = 0.35·wind + 0.20·gust + 0.20·precip + 0.15·vis + 0.10·code
```

| Component | Score | Anchors |
| --- | --- | --- |
| wind | `wind_speed_10m / 60 km/h` | 60 km/h sustained ≈ operational max |
| gust | `wind_gusts_10m / 100 km/h` | 100 km/h gusts ≈ severe |
| precip | `precipitation / 10 mm/h` | 10 mm/h ≈ heavy rain |
| vis | `(10000 m − visibility) / 9500 m` | ≥10 km → 0; ≤500 m → 1 |
| code | WMO severity ladder | thunderstorm 1.0 > heavy snow showers 0.9 > snowfall 0.8 > heavy rain 0.75 > moderate rain 0.6 > drizzle 0.3 > clear 0 |

Missing wind/gust/precip/code values contribute 0 (optimistic-neutral); missing visibility contributes 0.5 (pessimistic-neutral — the riskier assumption for aviation). The function lives as a pure module with unit tests over every component's anchors and monotonicity.

## Caching & quotas

OpenSky `/states/all` costs 1–4 credits depending on bbox area; the anonymous tier allows 400 credits/day, authenticated 4,000/day. Every upstream read flows through a TTL cache — flights 10 s keyed by quantized bbox, point weather 5 min, weather grid and route-node weather 10 min — with **single-flight dedupe** (concurrent misses for one key share a single upstream call) and **stale-on-error fallback** (a failed refresh serves the last good value flagged `stale: true`). The poller derives its cadence from the daily credit budget (~16 min anonymous, ~96 s authenticated), pauses while zero sockets are connected, backs off 429s by `retryAfterSeconds + 15 s`, and reports cadence, snapshot size, and remaining credits through `/api/health`. Upstream OpenSky calls use a 30 s timeout sized for PaaS egress and log a structured `[opensky] upstream failure` line (status, code, message) that maps Render logs directly to timeout / DNS-egress / auth / quota causes.

## Persistence

- **SavedRoute** — name, origin, destination, weatherWeight, full planner-result snapshot, createdAt; capped at the 50 most recent documents.
- **SearchHistory** — `route-plan` | `flight-search`, query, createdAt; doubly bounded by a 30-day TTL index (Mongo expires old entries) and a 200-document write cap (oldest trimmed on insert).

Zod schemas validate persistence payloads against the planner's output contract, so any stored route always carries the fields needed to render it; failures return field-level 400 details through the centralized error handler. Without `MONGO_URI` — or on connection loss — persistence endpoints answer a clean 503 while flights, weather, and planning keep working, and history recording is silently skipped.

## Testing

```bash
cd server && npm test                  # 74 unit tests: cache semantics, normalizers,
                                       # flight diff, cell routing, poll cadence, haversine,
                                       # graph connectivity/corridors, A* fixtures, persistence
cd server && npm run verify:persistence # boots in-memory MongoDB; exercises saved routes
                                       # and history over live HTTP
cd client && npm run build              # production bundle
```

Notable test cases: weather penalties steering A* onto a geometrically longer but cheaper detour (and ignoring that same penalty at `weatherWeight: 0`); the cache's concurrent-miss single-flight proof; and the graph's cluster-bridging construction guarantee.

## Deployment

The deployment referenced at the top is reproduced by these steps.

**API — Render**

1. render.com → **New → Blueprint** → select this repository → Apply (`render.yaml` defines `rootDir: server`, `npm install` → `npm start`, health check `/api/health`, free plan).
2. Fill the `sync: false` env vars: `CORS_ORIGIN` (the exact Vercel URL), `MONGO_URI` (Atlas URI), `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET`; leave `PORT` to Render.
3. Deploy; confirm `GET <api>/api/health` returns `status: ok` with `opensky.authenticated: true`.

**Database — MongoDB Atlas**

1. Free M0 cluster → database user (username/password) → **Network Access: allow `0.0.0.0/0`** (Render egress IPs aren't fixed on the free tier).
2. Copy the `mongodb+srv://…` connection string (password substituted) into Render's `MONGO_URI`.

**Client — Vercel**

1. Import the repository with **Root Directory = `client`**; `vercel.json` supplies build, output, and SPA rewrites.
2. Set the production env var `VITE_API_URL` to the Render URL.
3. Deploy; then set `CORS_ORIGIN` on Render to the resulting Vercel URL exactly, so browsers can call the API.

**Free-tier cold start:** Render free instances sleep after ~15 idle minutes; the first request afterwards can take ~30–60 s and starts caches cold. The client's status dots recover on their own — treat the first hit as warm-up.

### Troubleshooting

| Symptom | Cause → fix |
| --- | --- |
| Browser CORS errors; preflight lacks `access-control-allow-origin` | `CORS_ORIGIN` missing or not exactly the client URL (no trailing slash/quotes/spaces) — set it on Render and let it redeploy |
| `/api/saved-routes` → 503 | `MONGO_URI` unset/typo'd, Atlas network access missing `0.0.0.0/0`, or no database user |
| `/api/health` shows `authenticated: false` | OpenSky credentials missing/typo'd in Render env vars |
| `/api/flights` errors or health shows `OpenSky is unavailable` | Filter Render logs for `[opensky] upstream failure`: `ECONNABORTED` = timeout; `ENOTFOUND`/`EAI_AGAIN` = DNS/egress; `401` = bad credentials; `429` = daily credits exhausted |
| Sockets connect but no markers appear | The poller only spends credits with a client connected — keep the tab open ~2 minutes, then re-check `snapshotSize` in health |
| Slow/unreachable site right after idle | Free-tier cold start |

## Known limitations

- **Graph-based routes** — planning spans a 90-airport catalog with k=4 plus curated-corridor edges; exotic pairs may detour, and legs are straight great-circles, not curved airways or FIR-aware tracks.
- **Weather snapshot** — penalties come from current conditions at node airports averaged per edge, not forecasts along the route; saved routes keep their weather context frozen at save time.
- **OpenSky quota & data** — anonymous access allows 400 credits/day with 10-second data resolution; cadence adapts, and MLAT positions are absent from the dataset.
- **Single-instance design** — the TTL cache and Socket.IO rooms are in-process; horizontal scaling implies Redis for both.
- **Client-side filtering** — flight search filters the subscribed snapshot in the browser, not a global flight-database query.

## Screenshots

Capture against the live URLs above or a local dev run:

1. Live map with heading-rotated aircraft and a green REST + Socket.IO status panel.
2. Flight details side panel including weather at the aircraft's position with the penalty bar.
3. Weather overlay on: severity-colored wind arrows, precipitation badges, grid-cell count chip.
4. Point-weather panel from a map click.
5. Route planner panel with a planned JFK→SIN route and the dashed direct-route comparison.
6. Saved routes + recent searches panel with a saved route loaded.
7. `/api/health` response showing poll cadence and remaining OpenSky credits.
