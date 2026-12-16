# AeroNavigator Live

Real-time flight tracking and weather-aware route planning.

- **Live map** of aircraft positions pushed over Socket.IO, scoped to each client's viewport.
- **Flight details** (callsign, altitude, speed, heading, origin country) on click.
- **Weather panel** powered by Open-Meteo (wind, visibility, precipitation).
- **Route planner** using A* over a waypoint graph with weather-weighted edge costs.
- **Persistence** of saved routes and search history in MongoDB Atlas.
- **Caching layer** with TTLs to stay inside OpenSky rate limits.

## Architecture

```
                    ┌────────────────────────────────────────────┐
                    │                  CLIENT (Vercel)            │
                    │  React (Vite) + Tailwind + react-leaflet     │
                    │  socket.io-client                            │
                    └───────────┬───────────────────┬────────────┘
                          REST (HTTP)          WebSocket (Socket.IO)
                                │                       │
                    ┌───────────▼───────────────────────▼────────────┐
                    │              BACKEND (Render)                  │
                    │  Express (routes → controllers → services)    │
                    │  Socket.IO (grid-cell viewport rooms)         │
                    │  TTL cache (node-cache)                       │
                    │  A* route planner                             │
                    └────┬──────────────────────┬───────────────────┘
                         │                      │
              OpenSky Network API        Open-Meteo API
              (live flight states)       (weather, keyless)
                         │
                    MongoDB Atlas (saved routes, search history)
```

## Repository layout

```
client/   React + Vite + Tailwind + react-leaflet frontend
server/   Node.js + Express + Socket.IO backend (MVC layout)
```

## Development setup

```bash
# 1. Backend
cd server
cp .env.example .env       # defaults work for Phase 1
npm install
npm run dev                # http://localhost:4000

# 2. Frontend (new terminal)
cd client
npm install
npm run dev                # http://localhost:5173
```

## Phases

- [x] Phase 1 — Scaffolding: Express + Socket.IO bootstrap, MVC skeleton, error handling, CORS, rate limiting; React + Vite + Tailwind + Leaflet client with health/socket status wiring.
- [x] Phase 2 — OpenSky + Open-Meteo service layer with TTL cache, `GET /api/flights`, `GET /api/weather`, unit tests.
- [x] Phase 3 — Live flight pipeline: quota-aware poller, snapshot + room-scoped delta emission, plane markers with dead-reckoning movement, details panel, search/filter.
- [x] Phase 4 — Weather panel and map overlay: point/click weather, per-flight weather, grid overlay with penalty-colored wind arrows, precipitation badges.
- [x] Phase 5 — A* route planner with weather-weighted edges, airport catalog/graph, planner UI, and route rendering.
- [x] Phase 6 — MongoDB persistence (saved routes, search history).
- [ ] Phase 7 — Deployment (Vercel, Render, Atlas).

## Live socket protocol

The client maintains one Socket.IO connection and subscribes to its map viewport:

1. Client → server: `viewport:subscribe` `{ south, west, north, east }` (throttled server-side to one per 750 ms; ack returns the joined rooms).
2. Server → client: `flights:snapshot` `{ time, count, flights[] }` — viewport-scoped bootstrap, capped at 2,500 flights.
3. Server → client: `flights:update` `{ time, added[], updated[], removed[] }` — deltas, emitted only to the grid-cell rooms covering each subscriber's viewport (5° cells, `cell:<latIdx>:<lonIdx>`); world-zoom clients fall back to the `flights:all` room.
4. Client → server: `viewport:unsubscribe` leaves all rooms.

Poller cadence is derived from the OpenSky daily credit budget (anonymous ≈ every 16 min, authenticated ≈ every 96 s; `OPENSKY_POLL_INTERVAL_MS` overrides), polling pauses while no sockets are connected, 429s back off by `retryAfterSeconds + 15s`, and `/api/health` reports cadence, connection count, snapshot size, and remaining credits. Between updates the client dead-reckons marker positions from each flight's reported ground speed and heading, so aircraft glide instead of teleporting; marker rendering is capped by zoom level to keep the DOM fast.

## REST API

| Endpoint | Params | Notes |
| --- | --- | --- |
| `GET /api/health` | — | Liveness probe. Reports poller cadence/state and OpenSky quota. |
| `GET /api/flights` | optional `lamin,lomin,lamax,lomax`, `limit` (1–2000, default 500) | Live state vectors from OpenSky. All-or-none bbox params; area capped at 62,500 sq°. |
| `GET /api/weather` | required `latitude,longitude` | Current conditions from Open-Meteo plus the derived `penalty` score. |
| `GET /api/weather/grid` | required `lamin,lomin,lamax,lomax`; optional `step` (degrees, 0.1–30, default 5) | Snapped coarse grid of points over the viewport; each point carries full `weather` and `penalty`. Served by one Open-Meteo multi-location request, cached 10 minutes, ≤100 points. |
| `GET /api/airports` | optional `q`, `limit` (1–100) | Search the static 90-airport catalog (IATA/city/name/country, exact-IATA and prefix ranked first). |
| `POST /api/routes/plan` | body `{ origin, destination, weatherWeight? }` | A* route over the airport waypoint graph: ordered waypoints, segments, distance, weather-adjusted cost, duration (850 km/h cruise), direct-route comparison, `weatherUsed` flag. |
| `POST/GET/DELETE /api/saved-routes` | body `{ name, origin, destination, weatherWeight?, result }`; `GET ?limit=`; `DELETE /:id` | Named route snapshots in MongoDB. Full planner result is stored verbatim so loading re-renders without re-running A*. |
| `POST/GET/DELETE /api/history` | body `{ type: route-plan\|flight-search, query }`; `GET ?limit=`; `DELETE /` clears | Recent-search ledger. Route plans and flight searches are recorded automatically; the client also records filter-set flight searches. |

## Persistence

`MONGO_URI` (Atlas in production) enables two Mongoose collections:

- **SavedRoute** — `name`, `origin`, `destination`, `weatherWeight`, full `result` snapshot, `createdAt`. Writes are capped at the 50 most recent documents.
- **SearchHistory** — `type` (`route-plan` | `flight-search`), `query`, `createdAt`. Retention is doubly bounded: a 30-day TTL index lets MongoDB expire old entries, and writes are capped at 200 documents (oldest trimmed on insert).

Request bodies are validated with Zod schemas (`src/validation/schemas.js`) that mirror the planner's output contract, so a stored route always carries the fields needed to render it; failures return field-level 400 details through the centralized error handler. Persistence degrades gracefully: without `MONGO_URI` — or when the connection drops — every persistence endpoint answers a clear 503 while flights, weather, and planning keep working, history recording is silently skipped, and route-plan/flight-search responses are unaffected. This path is exercised both by unit tests (guard mapping) and by an in-memory-MongoDB end-to-end run used during development.

## Route planner

**Graph construction.** Nodes are the 90 airports in `server/src/data/airports.json`; each node connects to its **k=4 nearest neighbors** by great-circle distance. Nearest-neighbor edges keep hops short and flyable, where real traffic corridors exist, instead of a dense all-pairs graph whose A* frontier would explode and whose routes would zig-zag. On top of that, a curated list of **long-haul hub corridors** (`data/longHaulEdges.json`, ~47 entries such as JFK–LHR, LAX–NRT, SFO–ICN, HNL–NRT, SIN–SYD, DXB–LHR, DOH–SIN, JNB–DXB, GRU–MAD, SYD–AKL) is merged in — nonstop routes that nearest-neighbor geometry can never produce because they cross oceans; unknown codes and duplicates are skipped and distances still come from Haversine over the endpoints. k-NN plus corridors alone can still leave components split (oceanic gaps), so a union-find pass runs over the edge set and, while more than one component remains, adds an edge between the geographically closest cross-component airport pair — every bridge is the shortest possible hop, so augmentation adds minimal unnatural connectivity. The whole graph is built lazily, once per process, and every graph path is reachable by construction. Curated corridors are cost edges, not hard-wired legs: a strong weather penalty at a corridor endpoint can still make a multi-hop alternative cheaper (covered by unit tests).

**Edge cost.** For an edge of Haversine length `d` between airports `a` and `b`:

```
cost(a,b) = d · (1 + weatherWeight · penalty(a,b)),   penalty(a,b) = (p(a) + p(b)) / 2
```

where `p(x)` is the Phase-4 `weatherPenalty` evaluated at airport `x` and `weatherWeight` is the user slider (0–3 in the UI, 0–5 accepted by the API).

**Heuristic admissibility.** `h(n)` is the Haversine straight-line distance from `n` to the destination. Every edge costs at least its own distance (`1 + weatherWeight·penalty ≥ 1`, penalties are non-negative), so the true cost of any remaining path is at least that path's length, which is at least the straight-line remainder. Hence `h` never overestimates — A* returns an optimal route. `h` is also consistent (`h(a) ≤ d(a,b) ≤ cost(a,b)`), so the first time the goal is popped the route is final.

**Why node weather instead of per-edge midpoint fetches.** Weather is fetched once per planning request for every graph node via Open-Meteo's multi-location endpoint — a single upstream call for ~90 coordinates — cached ten minutes, so weight tweaks and subsequent plans cost zero additional requests. Per-edge midpoint fetches during A* expansion would batch one request per expansion round, serialize the search around network latency, and re-fetch overlapping edges across plans. The price is endpoint-penalty averaging instead of true midpoint weather, acceptable because consecutive hops are short relative to weather-system scale.

**Degradation.** If Open-Meteo is unavailable, penalties fall back to zero and the response carries `weatherUsed: false` — planning degrades to pure-distance routing rather than failing. Unknown/non-IATA codes, origin = destination, and out-of-range weights return descriptive 400s.

## Weather penalty

Both weather endpoints attach a `penalty` in [0, 1] — a single "how bad is it to fly through here" score. The overlay colors markers by it today, and the Phase 5 A* planner will reuse the same function as the weather term of its edge cost, which is why it lives as a pure module (`server/src/services/weatherPenalty.js`) with unit tests rather than inside either consumer.

Formula (component weights sum to 1):

```
penalty = 0.35·wind + 0.20·gust + 0.20·precip + 0.15·vis + 0.10·code
```

Each component is clamped to [0, 1]:

| Component | Score | Anchors |
| --- | --- | --- |
| wind | `wind_speed_10m / 60 km/h` | 60 km/h sustained ≈ operational max |
| gust | `wind_gusts_10m / 100 km/h` | 100 km/h gusts ≈ severe |
| precip | `precipitation / 10 mm/h` | 10 mm/h ≈ heavy rain |
| vis | `(10000 m − visibility) / 9500 m` | ≥10 km → 0; ≤500 m → 1 |
| code | WMO weather-code severity ladder | thunderstorm 1.0 > heavy snow showers 0.9 > snowfall 0.8 > heavy rain 0.75 > moderate rain 0.6 > drizzle 0.3 > clear 0 |

Missing-data policy: absent wind/gust/precip/code values contribute 0 (optimistic-neutral); missing visibility contributes 0.5 (pessimistic-neutral, since unknown visibility is the riskier assumption for aviation).

Responses carry `cached` / `stale` flags so consumers can tell a fresh upstream fetch from a TTL hit or an error-path stale fallback.

## Configuration & authentication

Copy `server/.env.example` to `server/.env`.

- **OpenSky:** OAuth2 client credentials. Create an API client on the OpenSky account page, set `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET`; the server exchanges them for ~30-minute Bearer tokens at `OPENSKY_TOKEN_URL` and refreshes them 30s before expiry. Without credentials the server runs anonymously: 400 credits/day for `/states/*` and 10s data resolution. `/states/all` costs 1–4 credits per query depending on bbox area, so the service layer caches every response for 10s keyed by a quantized bbox.
- **Open-Meteo:** keyless; responses cached 5 minutes keyed by ~1 km coordinate rounding.
- **MongoDB (`MONGO_URI`):** only needed from Phase 6.

Run the backend unit tests (cache semantics, state-vector/weather normalizers, async error forwarding):

```bash
cd server && npm test
```


## Screenshots

_To be added during Phase 7._
