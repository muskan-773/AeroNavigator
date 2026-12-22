# AeroNavigator Live

Real-time flight tracking and weather-aware route planning.

- **Live map** of aircraft positions pushed over Socket.IO, scoped to each client's viewport.
- **Flight details** (callsign, altitude, speed, heading, origin country) on click, with weather at the aircraft's position.
- **Weather panel + overlay** (wind arrows rotated by direction, penalty-colored, precipitation badges) from Open-Meteo.
- **Route planner** using A* over an airport waypoint graph with weather-weighted edge costs, direct-route comparison, and saved routes.
- **Persistence** of saved routes and search history in MongoDB Atlas.
- **Caching layer** with TTLs (single-flight dedupe and stale-on-error fallback) to stay inside OpenSky rate limits.

## Live deployment

| Component | URL |
| --- | --- |
| Client (Vercel) | https://aero-navigator.vercel.app |
| API (Render) | https://aeronavigator-api.onrender.com |
| Health probe | https://aeronavigator-api.onrender.com/api/health |

Deployment status (verified by direct production probes): client bundle correctly targets the Render API (no localhost references), `/api/health` reports `status: ok`, `nodeEnv: production`, OpenSky `authenticated: true`, and a ~96 s poll cadence; the Socket.IO handshake succeeds; `/api/airports` serves the catalog; and `POST /api/routes/plan` returned a live weather-aware route (`JFK → NRT → SIN`, `weatherUsed: true`). Operational caveats tracked in **Deployment → Troubleshooting**: browser REST access additionally requires `CORS_ORIGIN` to match the client URL exactly, saved routes require `MONGO_URI`, and the live flight feed depends on OpenSky reachability from Render's network.

## Build phases

1. Scaffolding: Express + Socket.IO bootstrap, MVC skeleton, centralized errors/CORS/rate limiting; React + Vite + Tailwind + Leaflet client.
2. OpenSky + Open-Meteo service layer with TTL cache and REST endpoints; unit tests.
3. Live flight pipeline: quota-aware poller, snapshot + room-scoped delta emission, markers with dead-reckoning movement, details panel, search/filter.
4. Weather UI: point/click weather, per-flight weather, grid overlay with penalty-colored wind arrows.
5. A* route planner with weather-weighted edges, curated long-haul corridors, planner UI, route rendering.
6. MongoDB persistence: saved routes and search history with TTL/caps and graceful 503 degradation.
7. Deployment readiness: helmet/morgan/proxy trust, `render.yaml`, `vercel.json`, production env wiring, docs — followed by live deployment (see **Live deployment**).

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

## Tech stack

| Layer | Choices |
| --- | --- |
| Frontend | React 18, Vite 5, Tailwind CSS, Leaflet / react-leaflet, socket.io-client |
| Backend | Node.js, Express, Socket.IO, helmet, morgan, express-rate-limit, Zod |
| Data | OpenSky Network (live state vectors, OAuth2 client credentials), Open-Meteo (weather, keyless) |
| Persistence | MongoDB Atlas via Mongoose (saved routes, search history with TTL + caps) |
| Tests | Node built-in test runner (74 unit tests) plus an in-memory-MongoDB persistence E2E script |
| Deployment | Frontend on Vercel, API on Render (blueprint in `render.yaml`) |

## Repository layout

```
client/   React + Vite + Tailwind + react-leaflet frontend (vercel.json: build/output/SPA rewrites)
server/   Node.js + Express + Socket.IO backend (routes → controllers → services)
render.yaml  Render service blueprint (env var names only)
```

## Local setup

```bash
# 1. Backend
cd server
cp .env.example .env       # add OPENSKY_CLIENT_ID / _SECRET (and MONGO_URI when testing persistence)
npm install
npm test                   # 74 unit tests
npm run verify:persistence # optional: boots in-memory MongoDB and exercises persistence endpoints
npm run dev                # http://localhost:4000

# 2. Frontend (new terminal)
cd client
npm install
npm run dev                # http://localhost:5173 (proxies /api and /socket.io to :4000)
```

## Environment variables

### `server/.env`

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | prod | Listen port (Render injects it). |
| `NODE_ENV` | – | `production` enables helmet/morgan `combined` logging; `test` silences morgan. |
| `CORS_ORIGIN` | yes (prod) | Comma-separated allowed origins — the Vercel client URL(s). |
| `MONGO_URI` | no | MongoDB Atlas URI. Without it, persistence endpoints return 503 and everything else works. |
| `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET` | recommended | OAuth2 client credentials; anonymous works at 400 credits/day and a ~16-minute poll cadence. |
| `OPENSKY_TOKEN_URL`, `OPENSKY_BASE_URL` | no | Endpoint overrides. |
| `OPENSKY_POLL_INTERVAL_MS` | no | Explicit poller cadence override (clamped 10 s–1 h). |
| `OPEN_METEO_BASE_URL` | no | Open-Meteo endpoint override. |

### `client/.env`

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | Empty in dev (Vite proxy). In production set to the Render API URL — REST calls **and** the Socket.IO connection both target it. |

## REST API reference

| Endpoint | Params | Notes |
| --- | --- | --- |
| `GET /api/health` | – | Liveness probe (Render health check). Reports poller cadence/state and OpenSky quota. |
| `GET /api/flights` | optional `lamin,lomin,lamax,lomax`, `limit` (1–2000, default 500) | Live state vectors from OpenSky. All-or-none bbox params; area capped at 62,500 sq°. |
| `GET /api/weather` | required `latitude,longitude` | Current conditions from Open-Meteo plus the derived `penalty` score. |
| `GET /api/weather/grid` | required `lamin,lomin,lamax,lomax`; optional `step` (0.1–30°, default 5) | Snapped coarse grid over the viewport; each point carries `weather` + `penalty`. One Open-Meteo multi-location request, cached 10 min, ≤100 points. |
| `GET /api/airports` | optional `q`, `limit` (1–100) | Search the static 90-airport catalog (exact-IATA and prefix ranked first). |
| `POST /api/routes/plan` | body `{ origin, destination, weatherWeight? }` | A* route: ordered waypoints, segments, distance, weather-adjusted cost, duration (850 km/h), direct-route comparison, `weatherUsed` flag. |
| `POST/GET/DELETE /api/saved-routes` | body `{ name, origin, destination, weatherWeight?, result }`; `GET ?limit=`; `DELETE /:id` | Named route snapshots (full result stored verbatim). Capped at 50 documents. |
| `POST/GET/DELETE /api/history` | body `{ type: route-plan\|flight-search, query }`; `GET ?limit=`; `DELETE /` clears | Recent-search ledger. Route plans and flight searches recorded automatically. |

## Live socket protocol

1. Client → server: `viewport:subscribe` `{ south, west, north, east }` (throttled server-side to one per 750 ms; ack returns joined rooms).
2. Server → client: `flights:snapshot` `{ time, count, flights[] }` — viewport-scoped bootstrap, capped at 2,500 flights.
3. Server → client: `flights:update` `{ time, added[], updated[], removed[] }` — deltas emitted only to the grid-cell rooms covering each subscriber's viewport (5° cells, `cell:<latIdx>:<lonIdx>`); world-zoom clients fall back to the `flights:all` room.
4. Client → server: `viewport:unsubscribe` leaves all rooms.

Between updates the client dead-reckons marker positions from each flight's ground speed and heading, so aircraft glide instead of teleporting; marker rendering is capped by zoom level.

## Route planner

**Graph construction.** Nodes are the 90 airports in `server/src/data/airports.json`; each node connects to its **k=4 nearest neighbors** by great-circle distance, then a curated list of **~47 long-haul hub corridors** (`data/longHaulEdges.json` — JFK–LHR, LAX–NRT, SIN–SYD, DXB–LHR, GRU–MAD, SYD–AKL, …) is merged in (unknown codes and duplicates skipped; distances from Haversine). A union-find pass then bridges any remaining components with the shortest cross-component pair, guaranteeing reachability. Corridors are cost edges, not hard-wired legs: a strong weather penalty can still make a multi-hop alternative cheaper (covered by unit tests).

**Edge cost.** `cost(a,b) = d · (1 + weatherWeight · penalty(a,b))` with `penalty(a,b)` the mean of endpoint `weatherPenalty` scores; `weatherWeight` is the UI slider (0–3; API accepts 0–5).

**Heuristic admissibility.** `h(n)` is Haversine distance to the destination. Every edge costs at least its own distance (`1 + w·penalty ≥ 1`), so any remaining path costs at least its length, which is at least the straight-line remainder — `h` never overestimates, and it is consistent, so the first goal pop is optimal.

**Weather strategy.** Node weather is fetched once per plan for all graph nodes via Open-Meteo multi-location support and cached ten minutes — one upstream call reused across plans — instead of per-edge midpoint fetches during expansion. Endpoint averaging over midpoints is the accepted approximation. If Open-Meteo is unavailable, penalties fall back to zero with `weatherUsed: false`.

## Weather penalty

Both weather endpoints attach a `penalty` in [0, 1]:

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

Missing wind/gust/precip/code contribute 0; missing visibility contributes 0.5 (pessimistic-neutral for aviation).

## Caching & quotas

OpenSky `/states/all` costs 1–4 credits by bbox area; anonymous tier is 400 credits/day, authenticated 4,000/day. All upstream reads flow through a TTL cache (flights 10 s keyed by quantized bbox; point weather 5 min; weather grid and route-node weather 10 min) with single-flight dedupe (concurrent misses share one upstream call) and stale-on-error fallback (`stale: true` responses). The poller derives its cadence from the daily credit budget (~16 min anonymous, ~96 s authenticated), pauses with zero sockets, backs off 429s by `retryAfterSeconds + 15 s`, and `/api/health` exposes cadence, snapshot size, and remaining credits. Upstream OpenSky calls use a 30 s timeout (PaaS egress can be far slower than a laptop) and log a structured `[opensky] upstream failure` line — status, error code, message — so Render logs immediately distinguish timeout (`ECONNABORTED`), DNS/egress (`ENOTFOUND`/`EAI_AGAIN`), auth (`401`), and quota (`429`) failures.

## Persistence

- **SavedRoute** — name, origin, destination, weatherWeight, full result snapshot, createdAt; capped at 50 documents.
- **SearchHistory** — type (`route-plan` | `flight-search`), query, createdAt; 30-day TTL index plus a 200-document write cap.

Zod schemas validate persistence payloads against the planner output contract. Without `MONGO_URI`, or on connection loss, persistence endpoints answer a clean 503 while flights, weather, and planning keep working.

## Deployment

Live URLs are in **Live deployment** above; the steps below reproduce or repair this deployment.

### API on Render

1. Dashboard → **New → Blueprint**, pick this repository; `render.yaml` defines the service (`rootDir: server`, `npm install`, `npm start`, health check `/api/health`, free plan).
2. Fill the `sync: false` environment variables in the dashboard: `CORS_ORIGIN` (your Vercel URL), `MONGO_URI` (Atlas URI), `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET` (and optionally the URL/override vars). Render injects `PORT`; leave it unset.
3. Deploy and confirm `GET <api>/api/health` returns `{"status":"ok", ...}`.

### Database on MongoDB Atlas

1. Create a free cluster, a database user, and allow network access (Render egress requires `0.0.0.0/0` or Render's static-IP allowlist).
2. Copy the standard connection string into Render's `MONGO_URI`.

### Client on Vercel

1. Import the repo in Vercel; set **Root Directory = `client`** (`vercel.json` handles build/output/SPA rewrites).
2. Add the environment variable `VITE_API_URL=https://<your-render-service>.onrender.com` (production). Leave `CORS_ORIGIN` on Render matching exactly this URL (plus any preview URLs you want to allow).
3. Deploy, open the site, and check the status panel: both REST and Socket.IO dots must be green.

**Free-tier cold start:** Render free instances spin down after ~15 minutes idle, so the first request after a pause can take ~30–60 s and the in-memory flight snapshot/cache starts cold. The client health/socket dots recover automatically; treat the first hit as a warm-up.

### Troubleshooting

| Symptom | Cause → fix |
| --- | --- |
| Browser console CORS errors; preflight lacks `access-control-allow-origin` for the client origin | `CORS_ORIGIN` on Render missing or not exactly the client URL (no trailing slash/quotes/spaces) — set `CORS_ORIGIN=https://aero-navigator.vercel.app` and let it redeploy. |
| `/api/saved-routes` or `/api/history` returns 503 | `MONGO_URI` unset/typo'd on Render, or Atlas network access missing `0.0.0.0/0`, or no database user — fix the URI/allowlist and redeploy. |
| `/api/health` shows `opensky.authenticated: false` | OpenSky credentials missing/typo'd in Render env vars — re-copy the API client values. |
| `/api/health` shows `lastError: OpenSky is unavailable` or `/api/flights` errors | Filter Render logs for `[opensky] upstream failure`: `ECONNABORTED` = upstream timeout (30 s timeout + poller backoff absorb it); `ENOTFOUND`/`EAI_AGAIN` = DNS/egress problem on the host; `status: 401` = bad credentials; `status: 429` = daily credits exhausted (`creditsRemaining` shows the balance). |
| Map shows no markers although sockets connect | Poller only spends credits with at least one client connected — keep the tab open ~2 minutes, then re-check `/api/health` for `snapshotSize > 0`. |
| Site unreachable or very slow right after idle | Free-tier cold start — see note above. |

## Testing

```bash
cd server && npm test                # 74 unit tests: cache, normalizers, diff, cells,
                                      # poll cadence, haversine, graph, A*, persistence
cd server && npm run verify:persistence # in-memory MongoDB E2E for saved routes/history
cd client && npm run build           # production bundle
```

## Known limitations

- **Graph-based routes:** planning is only as rich as the 90-airport catalog and k=4 + curated-corridor graph; exotic city pairs may detour, and great-circle legs are straight lines, not curved airways or FIR-aware tracks.
- **Weather snapshot:** penalties come from current conditions at node airports (averaged per edge), not forecasts along the route; a saved route keeps the weather context frozen at save time.
- **OpenSky quota:** anonymous access allows 400 credits/day and 10 s data resolution; cadence adapts but ultra-frequent live updates require authenticated credentials. Data itself excludes MLAT positions.
- **In-memory cache:** single-instance TTL cache means no cross-process sharing; scaling the API horizontally would move it to Redis. Similarly, Socket.IO rooms work within one instance; multi-instance deployments need a Redis adapter.
- **Client-side filtering:** flight search filters the subscribed snapshot in the browser; it is not a global flight database query.

## Screenshots

Capture these against the live deployment URLs above (or locally with `npm run dev` in both apps).

- Live map with aircraft markers rotated by heading and the status panel showing REST + Socket.IO as connected.
- Flight details side panel including weather at the aircraft's position with the penalty bar.
- Weather overlay enabled: wind arrows colored by severity and precipitation badges, with the header chip showing grid cell count.
- Weather panel for a clicked map point (temperature, wind, gusts, precipitation, visibility, penalty).
- Route planner panel: origin/destination pickers, weather weight slider, and a planned JFK→SIN route rendered with the dashed direct-route comparison.
- Saved routes + recent searches panel listing a saved route and history entries.
- `/api/health` response showing poller cadence and OpenSky credits remaining.
