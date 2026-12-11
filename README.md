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
- [ ] Phase 2 — OpenSky & Open-Meteo services with TTL cache.
- [ ] Phase 3 — Live flight tracking pipeline, markers, details panel, search/filter.
- [ ] Phase 4 — Weather panel and map overlay.
- [ ] Phase 5 — A* route planner with weather-weighted edges.
- [ ] Phase 6 — MongoDB persistence (saved routes, search history).
- [ ] Phase 7 — Deployment (Vercel, Render, Atlas).

## Screenshots

_To be added during Phase 7._
