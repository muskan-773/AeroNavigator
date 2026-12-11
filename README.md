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
- [ ] Phase 4 — Weather panel and map overlay.
- [ ] Phase 5 — A* route planner with weather-weighted edges.
- [ ] Phase 6 — MongoDB persistence (saved routes, search history).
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
| `GET /api/health` | — | Liveness probe. |
| `GET /api/flights` | optional `lamin,lomin,lamax,lomax`, `limit` (1–2000, default 500) | Live state vectors from OpenSky. All-or-none bbox params; area capped at 62,500 sq°. |
| `GET /api/weather` | required `latitude,longitude` | Current conditions from Open-Meteo (temp, humidity, precipitation, wind, gusts, visibility). |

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
