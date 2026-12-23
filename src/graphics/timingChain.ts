import type { Vec3 } from './webglCore';

/** Closed path of a timing drive in the Y-Z plane, walked in the direction the crank turns. */
export interface ChainPath {
  points: Vec3[];
  /** Distance from the start to each point; the last one is the whole length. */
  dist: number[];
}

export function chainPath(points: Vec3[]): ChainPath {
  // The crank turns from +Y to +Z, which is a positive area here
  let area = 0;
  for (let i = 1; i < points.length; i++) {
    area += points[i - 1][1] * points[i][2] - points[i][1] * points[i - 1][2];
  }
  const ordered = area < 0 ? [...points].reverse() : points;
  const dist = [0];
  for (let i = 1; i < ordered.length; i++) {
    const [a, b] = [ordered[i - 1], ordered[i]];
    dist.push(dist[i - 1] + Math.hypot(b[1] - a[1], b[2] - a[2]));
  }
  return { points: ordered, dist };
}

/** [y, z] of `count` evenly spaced pins, moved `offset` along the path. */
export function chainPins({ points, dist }: ChainPath, count: number, offset: number): number[][] {
  const total = dist[dist.length - 1];
  return Array.from({ length: count }, (_, i) => {
    const d = (((i / count) * total + offset) % total + total) % total;
    let k = 1;
    while (k < dist.length - 1 && dist[k] < d) k++;
    const t = (d - dist[k - 1]) / (dist[k] - dist[k - 1] || 1);
    const [a, b] = [points[k - 1], points[k]];
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  });
}

/**
 * Chain travel for one frame. True to the crank when slow; when fast it is held below half
 * a link, or the chain would look stopped or running backwards.
 */
export function chainStep(travel: number, pitch: number): number {
  const exact = pitch * 0.15;
  if (travel <= exact) return travel;
  return exact + pitch * 0.27 * (1 - Math.exp((exact - travel) / 0.1));
}
