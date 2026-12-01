/** A line between two points of a graph (indexes), `w` its weight: how many links it stands for. */
export type Edge = { a: number; b: number; w: number };
export type Point = [number, number];
const GRAVITY = 4;

/**
 * Places points by forces (Fruchterman-Reingold): every pair pushes apart, linked pairs pull together by their weight's
 * log, `pinned` stays where it starts. Starts from `start` and has no randomness, so the same graph draws the same way.
 * `radius` keeps big points from covering each other. The result fits the unit square with a margin.
 */
export function layout(
  start: readonly Point[],
  edges: readonly Edge[],
  radius: readonly number[],
  pinned = -1,
): Point[] {
  const n = start.length;
  const p = start.map(([x, y]) => [x, y] as Point);
  if (n < 2) return p.map(() => [0.5, 0.5]);
  const k = 1.5 / Math.sqrt(n);
  const iters = 220;
  for (let it = 0; it < iters; it++) {
    const t = 0.08 * (1 - it / iters) + 0.002;
    const d = p.map((): Point => [0, 0]);
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = p[i]![0] - p[j]![0];
        const dy = p[i]![1] - p[j]![1];
        const dist = Math.hypot(dx, dy) || 1e-4;
        const gap = Math.max(dist - (radius[i] ?? 0) - (radius[j] ?? 0), 0.004);
        const f = (k * k) / gap / dist;
        d[i]![0] += dx * f;
        d[i]![1] += dy * f;
        d[j]![0] -= dx * f;
        d[j]![1] -= dy * f;
      }
    for (const e of edges) {
      const dx = p[e.a]![0] - p[e.b]![0];
      const dy = p[e.a]![1] - p[e.b]![1];
      const f = (Math.hypot(dx, dy) / k) * (1 + Math.log1p(e.w) * 0.5);
      d[e.a]![0] -= dx * f;
      d[e.a]![1] -= dy * f;
      d[e.b]![0] += dx * f;
      d[e.b]![1] += dy * f;
    }
    for (let i = 0; i < n; i++) {
      if (i === pinned) continue;
      // Gravity toward the middle keeps points that no line holds from drifting off.
      d[i]![0] += (0.5 - p[i]![0]) * GRAVITY;
      d[i]![1] += (0.5 - p[i]![1]) * GRAVITY;
      const len = Math.hypot(d[i]![0], d[i]![1]) || 1;
      const step = Math.min(len, t);
      p[i]![0] += (d[i]![0] / len) * step;
      p[i]![1] += (d[i]![1] / len) * step;
    }
  }
  return fit(p, pinned);
}

/** Scales the points into [0.07, 0.93] keeping their shape; a pinned point stays at the middle. */
function fit(p: Point[], pinned: number): Point[] {
  const c = pinned >= 0 ? p[pinned]! : null;
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  const half = c
    ? Math.max(...p.map((q) => Math.max(Math.abs(q[0] - c[0]), Math.abs(q[1] - c[1]))))
    : Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2;
  const mid: Point = c ?? [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2];
  const s = half > 0 ? 0.43 / half : 1;
  return p.map(([x, y]) => [0.5 + (x - mid[0]) * s, 0.5 + (y - mid[1]) * s]);
}
