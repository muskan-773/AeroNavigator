const { z } = require('zod');

const iata = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{3}$/, 'IATA codes are exactly three letters')
  .transform((value) => value.toUpperCase());

/**
 * Snapshot of a planner result. Required keys mirror what routePlanner returns
 * so a stored route is always renderable; passthrough keeps any extra fields
 * (cruiseKmh, weatherUsed, …) for forward compatibility.
 */
const routeResult = z
  .object({
    path: z.array(z.string()).min(2),
    distanceKm: z.number().finite(),
    adjustedCostKm: z.number().finite(),
    directKm: z.number().finite(),
    detourKm: z.number().finite(),
    durationHours: z.number().finite(),
    directDurationHours: z.number().finite(),
    waypoints: z.array(z.any()),
    segments: z.array(z.any()),
  })
  .passthrough();

const savedRouteCreate = z.object({
  name: z.string().trim().min(1).max(80),
  origin: iata,
  destination: iata,
  weatherWeight: z.number().finite().min(0).max(5).default(1),
  result: routeResult,
});

const historyRecord = z.object({
  type: z.enum(['route-plan', 'flight-search']),
  query: z.string().trim().min(1).max(300),
});

module.exports = { savedRouteCreate, historyRecord, iata };
