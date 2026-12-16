/**
 * Generic A* over an adjacency map. Kept free of domain knowledge (distances,
 * weather, airports) so it is unit-testable with tiny fixture graphs and
 * injectable cost/heuristic functions.
 *
 * The heap orders candidates by f = g + h with h as tie-breaker, which keeps
 * expansion focused toward the goal and pops goal-adjacent nodes early.
 */
class MinHeap {
  constructor() {
    this.items = [];
  }

  get size() {
    return this.items.length;
  }

  push(item) {
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.better(this.items[i], this.items[parent])) {
        [this.items[i], this.items[parent]] = [this.items[parent], this.items[i]];
        i = parent;
      } else break;
    }
  }

  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = 2 * i + 2;
        let best = i;
        if (left < this.items.length && this.better(this.items[left], this.items[best])) best = left;
        if (right < this.items.length && this.better(this.items[right], this.items[best])) best = right;
        if (best === i) break;
        [this.items[i], this.items[best]] = [this.items[best], this.items[i]];
        i = best;
      }
    }
    return top;
  }

  better(a, b) {
    if (a.f !== b.f) return a.f < b.f;
    return a.h < b.h;
  }
}

/**
 * @param {object} params
 * @param {Map<string, {to: string, distanceKm: number}[]>} params.adjacency
 * @param {string} params.start
 * @param {string} params.goal
 * @param {(node: string) => number} params.heuristic lower-bound cost-to-go
 * @param {(from: string, to: string, distanceKm: number) => number} params.edgeCost
 * @returns {?{path: string[], cost: number, pathDistanceKm: number}}
 */
function astar({ adjacency, start, goal, heuristic, edgeCost }) {
  if (!adjacency.has(start) || !adjacency.has(goal)) return null;

  const gScore = new Map([[start, 0]]);
  const cameFrom = new Map();
  const closed = new Set();
  const open = new MinHeap();
  const h0 = heuristic(start);
  open.push({ node: start, g: 0, f: h0, h: h0 });

  while (open.size > 0) {
    const current = open.pop();
    if (closed.has(current.node)) continue;
    closed.add(current.node);

    if (current.node === goal) {
      const path = [goal];
      let cursor = goal;
      let pathDistanceKm = 0;
      while (cameFrom.has(cursor)) {
        const prev = cameFrom.get(cursor);
        const edge = adjacency.get(prev).find((e) => e.to === cursor);
        pathDistanceKm += edge ? edge.distanceKm : 0;
        path.unshift(prev);
        cursor = prev;
      }
      return { path, cost: current.g, pathDistanceKm };
    }

    for (const edge of adjacency.get(current.node)) {
      if (closed.has(edge.to)) continue;
      const tentative = current.g + edgeCost(current.node, edge.to, edge.distanceKm);
      const known = gScore.get(edge.to);
      if (known === undefined || tentative < known) {
        gScore.set(edge.to, tentative);
        cameFrom.set(edge.to, current.node);
        const h = heuristic(edge.to);
        open.push({ node: edge.to, g: tentative, f: tentative + h, h });
      }
    }
  }

  return null;
}

module.exports = { astar, MinHeap };
