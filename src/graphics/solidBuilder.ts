import type { MeshData } from './webglCore';

/** Builds closed, outward-facing triangle solids for the procedural engine parts. */

export type P2 = [number, number];
export type P3 = [number, number, number];

/** Local axes: `a` is the axis of revolution/extrusion, `u` and `v` span the section. */
export interface Frame {
  o: P3;
  a: P3;
  u: P3;
  v: P3;
}

export const alongX = (y = 0, z = 0): Frame => ({ o: [0, y, z], a: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] });
export const alongY = (x = 0, z = 0): Frame => ({ o: [x, 0, z], a: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1] });

export const unit2 = (x: number, y: number): P2 => {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};

export interface PrismLevel {
  t: number;
  outer: P2[];
  holes?: P2[][];
}

const signedArea = (pts: P2[]): number =>
  pts.reduce((sum, p, i) => {
    const q = pts[(i + 1) % pts.length];
    return sum + (p[0] * q[1] - q[0] * p[1]) / 2;
  }, 0);

const cross = (a: P2, b: P2, c: P2): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/**
 * Ear-clipping triangulation of a counter-clockwise outline followed by clockwise holes.
 * Returns indices into the concatenated loops and never adds or drops a boundary point.
 */
export function triangulate(loops: P2[][]): number[] {
  const pts = loops.flat();
  let base = 0;
  const rings = loops.map((loop) => {
    const ring = loop.map((_, i) => base + i);
    base += loop.length;
    return ring;
  });
  let ring = rings[0];
  const same = (a: P2, b: P2) => a[0] === b[0] && a[1] === b[1];

  // Join each hole to the outline with a bridge from its rightmost point, right to left
  const holes = rings.slice(1).map((hole) => {
    const start = hole.reduce((m, _, i) => (pts[hole[i]][0] > pts[hole[m]][0] ? i : m), 0);
    return [...hole.slice(start), ...hole.slice(0, start)];
  });
  holes.sort((a, b) => pts[b[0]][0] - pts[a[0]][0]);
  for (const hole of holes) {
    const m = pts[hole[0]];
    const n = ring.length;
    let hitU = Infinity;
    let hit = -1;
    for (let i = 0; i < n; i++) {
      const a = pts[ring[i]];
      const b = pts[ring[(i + 1) % n]];
      if (a[1] > m[1] || b[1] < m[1] || a[1] === b[1]) continue;
      const u = a[0] + ((m[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
      if (u < m[0] || u >= hitU) continue;
      hitU = u;
      hit = a[0] > b[0] ? i : (i + 1) % n;
    }
    const corner = pts[ring[hit]];
    const wedge: [P2, P2, P2] =
      corner[1] < m[1] ? [m, corner, [hitU, m[1]]] : [m, [hitU, m[1]], corner];
    let best = hit;
    let bestSlope = Infinity;
    for (let i = 0; i < n; i++) {
      const p = pts[ring[i]];
      if (p[0] <= m[0]) continue;
      const inWedge = i === hit || [0, 1, 2].every((k) => cross(wedge[k], wedge[(k + 1) % 3], p) >= 0);
      const prev = pts[ring[(i + n - 1) % n]];
      const next = pts[ring[(i + 1) % n]];
      const sees =
        cross(prev, p, next) >= 0
          ? cross(prev, p, m) >= 0 && cross(p, next, m) >= 0
          : cross(prev, p, m) >= 0 || cross(p, next, m) >= 0;
      if (!inWedge || !sees) continue;
      const slope = Math.abs(p[1] - m[1]) / (p[0] - m[0]);
      if (slope < bestSlope || (slope === bestSlope && p[0] < pts[ring[best]][0])) {
        best = i;
        bestSlope = slope;
      }
    }
    ring = [...ring.slice(0, best + 1), ...hole, hole[0], ...ring.slice(best)];
  }

  const out: number[] = [];
  let i = 0;
  let misses = 0;
  while (ring.length > 3 && misses <= ring.length) {
    const n = ring.length;
    i %= n;
    const [ia, ib, ic] = [ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n]];
    const [a, b, c] = [pts[ia], pts[ib], pts[ic]];
    const area = cross(a, b, c);
    const spike = same(a, c);
    const ear =
      spike ||
      (area > 1e-12 &&
        !ring.some((k) => {
          const p = pts[k];
          if (same(p, a) || same(p, b) || same(p, c)) return false;
          return cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
        }));
    if (!ear) {
      i++;
      misses++;
      continue;
    }
    if (!spike) out.push(ia, ib, ic);
    ring.splice(i, 1);
    misses = 0;
    i++;
  }
  if (ring.length === 3 && cross(pts[ring[0]], pts[ring[1]], pts[ring[2]]) > 1e-12) out.push(...ring);
  return out;
}

/** Normals at both ends of each segment, smoothed across joints shallower than ~45°. */
function segmentNormals(flat: P2[], closed: boolean): Array<[P2, P2]> {
  const n = flat.length;
  const blend = (i: number, j: number): P2 => {
    if (!closed && (j < 0 || j >= n)) return flat[i];
    const a = flat[i];
    const b = flat[(j + n) % n];
    return a[0] * b[0] + a[1] * b[1] > 0.7 ? unit2(a[0] + b[0], a[1] + b[1]) : a;
  };
  return flat.map((_, i) => [blend(i, i - 1), blend(i, i + 1)]);
}

export class SolidBuilder {
  private readonly pos: number[] = [];
  private readonly norm: number[] = [];
  private sign = 1;

  /** Runs `add` with every surface turned inside out, to carve a closed void into a solid. */
  cavity(add: (b: this) => void): this {
    this.sign = -1;
    add(this);
    this.sign = 1;
    return this;
  }

  /** Adds a triangle, winding it to agree with its normals. Collapsed triangles are dropped. */
  tri(p: [P3, P3, P3], normals: [P3, P3, P3]): void {
    const n = normals.map((v) => v.map((c) => c * this.sign)) as [P3, P3, P3];
    const same = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-7;
    const [a, b, c] = p;
    if (same(a, b) || same(b, c) || same(a, c)) return;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    const facing =
      (uy * wz - uz * wy) * (n[0][0] + n[1][0] + n[2][0]) +
      (uz * wx - ux * wz) * (n[0][1] + n[1][1] + n[2][1]) +
      (ux * wy - uy * wx) * (n[0][2] + n[1][2] + n[2][2]);
    for (const i of facing >= 0 ? [0, 1, 2] : [0, 2, 1]) {
      this.pos.push(...p[i]);
      this.norm.push(...n[i]);
    }
  }

  quad(p: [P3, P3, P3, P3], n: [P3, P3, P3, P3]): void {
    this.tri([p[0], p[1], p[2]], [n[0], n[1], n[2]]);
    this.tri([p[0], p[2], p[3]], [n[0], n[2], n[3]]);
  }

  /**
   * Revolves a [distance along axis, radius] profile. Material lies to the right of the
   * travel direction, so an outer wall runs along +axis and a bore runs back.
   */
  lathe(f: Frame, profile: P2[], segs: number, closed = false): this {
    const count = closed ? profile.length : profile.length - 1;
    const at = (i: number) => profile[i % profile.length];
    const flat = Array.from({ length: count }, (_, i) =>
      unit2(-(at(i + 1)[1] - at(i)[1]), at(i + 1)[0] - at(i)[0])
    );
    const normals = segmentNormals(flat, closed);
    const dirs = Array.from({ length: segs }, (_, s): P3 => {
      const c = Math.cos((s / segs) * Math.PI * 2);
      const d = Math.sin((s / segs) * Math.PI * 2);
      return [f.u[0] * c + f.v[0] * d, f.u[1] * c + f.v[1] * d, f.u[2] * c + f.v[2] * d];
    });
    const point = ([t, r]: P2, d: P3): P3 => [
      f.o[0] + f.a[0] * t + d[0] * r,
      f.o[1] + f.a[1] * t + d[1] * r,
      f.o[2] + f.a[2] * t + d[2] * r,
    ];
    const normal = ([t, r]: P2, d: P3): P3 => [
      f.a[0] * t + d[0] * r,
      f.a[1] * t + d[1] * r,
      f.a[2] * t + d[2] * r,
    ];
    for (let i = 0; i < count; i++) {
      const p = at(i);
      const q = at(i + 1);
      const [np, nq] = normals[i];
      for (let s = 0; s < segs; s++) {
        const d = dirs[s];
        const e = dirs[(s + 1) % segs];
        this.quad(
          [point(p, d), point(q, d), point(q, e), point(p, e)],
          [normal(np, d), normal(nq, d), normal(nq, e), normal(np, e)]
        );
      }
    }
    return this;
  }

  cylinder(f: Frame, t0: number, t1: number, r: number, segs: number): this {
    return this.lathe(f, [[t0, 0], [t0, r], [t1, r], [t1, 0]], segs);
  }

  tube(f: Frame, t0: number, t1: number, rIn: number, rOut: number, segs: number): this {
    return this.lathe(f, [[t0, rIn], [t0, rOut], [t1, rOut], [t1, rIn]], segs, true);
  }

  /** Extrudes a counter-clockwise (y, z) outline along X. It must be star-shaped around `c`. */
  plate(outline: P2[], x0: number, x1: number, chamfer: number, c: P2): this {
    const n = outline.length;
    const at = (i: number) => outline[(i + n) % n];
    const flat = outline.map((p, i) => unit2(at(i + 1)[1] - p[1], -(at(i + 1)[0] - p[0])));
    const normals = segmentNormals(flat, true);
    const inset = outline.map((p, i): P2 => {
      const a = flat[(i - 1 + n) % n];
      const b = flat[i];
      const m = unit2(a[0] + b[0], a[1] + b[1]);
      const d = chamfer / Math.max(0.5, m[0] * b[0] + m[1] * b[1]);
      return [p[0] - m[0] * d, p[1] - m[1] * d];
    });
    const s = Math.SQRT1_2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [p, q] = [outline[i], outline[j]];
      const [np, nq] = normals[i];
      const wallP: P3 = [0, np[0], np[1]];
      const wallQ: P3 = [0, nq[0], nq[1]];
      this.quad(
        [[x0 + chamfer, ...p], [x1 - chamfer, ...p], [x1 - chamfer, ...q], [x0 + chamfer, ...q]],
        [wallP, wallP, wallQ, wallQ]
      );
      for (const [face, edge, side] of [[x0, x0 + chamfer, -1], [x1, x1 - chamfer, 1]]) {
        const bevP: P3 = [side * s, np[0] * s, np[1] * s];
        const bevQ: P3 = [side * s, nq[0] * s, nq[1] * s];
        const cap: P3 = [side, 0, 0];
        this.quad(
          [[edge, ...p], [edge, ...q], [face, ...inset[j]], [face, ...inset[i]]],
          [bevP, bevQ, bevQ, bevP]
        );
        this.tri([[face, ...c], [face, ...inset[i]], [face, ...inset[j]]], [cap, cap, cap]);
      }
    }
    return this;
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, chamfer: number): this {
    return this.plate([[y0, z0], [y1, z0], [y1, z1], [y0, z1]], x0, x1, chamfer, [
      (y0 + y1) / 2,
      (z0 + z1) / 2,
    ]);
  }

  /** Extrudes the open band between two matching (u, v) polylines from t0 to t1. */
  band(f: Frame, outer: P2[], inner: P2[], t0: number, t1: number): this {
    const point = (p: P2, t: number): P3 => [
      f.o[0] + f.u[0] * p[0] + f.v[0] * p[1] + f.a[0] * t,
      f.o[1] + f.u[1] * p[0] + f.v[1] * p[1] + f.a[1] * t,
      f.o[2] + f.u[2] * p[0] + f.v[2] * p[1] + f.a[2] * t,
    ];
    const dir = (p: P2): P3 => [
      f.u[0] * p[0] + f.v[0] * p[1],
      f.u[1] * p[0] + f.v[1] * p[1],
      f.u[2] * p[0] + f.v[2] * p[1],
    ];
    const wall = (line: P2[], away: P2[]) => {
      const flat = line.slice(1).map((q, i): P2 => {
        const nrm = unit2(q[1] - line[i][1], -(q[0] - line[i][0]));
        const outward = nrm[0] * (line[i][0] - away[i][0]) + nrm[1] * (line[i][1] - away[i][1]);
        return outward >= 0 ? nrm : [-nrm[0], -nrm[1]];
      });
      segmentNormals(flat, false).forEach(([np, nq], i) => {
        const [a, b] = [line[i], line[i + 1]];
        this.quad(
          [point(a, t0), point(a, t1), point(b, t1), point(b, t0)],
          [dir(np), dir(np), dir(nq), dir(nq)]
        );
      });
    };
    wall(outer, inner);
    wall(inner, outer);
    for (let i = 0; i < outer.length - 1; i++) {
      for (const [t, side] of [[t0, -1], [t1, 1]]) {
        const n: P3 = [f.a[0] * side, f.a[1] * side, f.a[2] * side];
        this.quad(
          [point(outer[i], t), point(outer[i + 1], t), point(inner[i + 1], t), point(inner[i], t)],
          [n, n, n, n]
        );
      }
    }
    const end = outer.length - 1;
    for (const [i, next] of [[0, 1], [end, end - 1]]) {
      const nrm = unit2(outer[i][1] - inner[i][1], -(outer[i][0] - inner[i][0]));
      const back = nrm[0] * (outer[next][0] - outer[i][0]) + nrm[1] * (outer[next][1] - outer[i][1]);
      const n = dir(back > 0 ? [-nrm[0], -nrm[1]] : nrm);
      this.quad(
        [point(outer[i], t0), point(outer[i], t1), point(inner[i], t1), point(inner[i], t0)],
        [n, n, n, n]
      );
    }
    return this;
  }

  /** Lofts an I-section along Y. Each station is [y, half depth in z, half width in x]. */
  iBeam(stations: P3[]): this {
    const section = ([y, hz, hx]: P3): P3[] => {
      const web = hx * 0.36;
      const f = hz - Math.min(hz * 0.42, 0.02);
      const xz: P2[] = [
        [-hx, -hz], [hx, -hz], [hx, -f], [web, -f], [web, f], [hx, f],
        [hx, hz], [-hx, hz], [-hx, f], [-web, f], [-web, -f], [-hx, -f],
      ];
      return xz.map(([x, z]) => [x, y, z]);
    };
    const rings = stations.map(section);
    for (let k = 1; k < rings.length; k++) {
      for (let i = 0; i < 12; i++) {
        const j = (i + 1) % 12;
        const [a, b] = [rings[k - 1][i], rings[k - 1][j]];
        const [nx, nz] = unit2(b[2] - a[2], -(b[0] - a[0]));
        const n: P3 = [nx, 0, nz];
        this.quad([a, b, rings[k][j], rings[k][i]], [n, n, n, n]);
      }
    }
    const fans = [
      [0, 1, 2], [0, 2, 3], [0, 3, 10], [0, 10, 11], [3, 4, 9], [3, 9, 10],
      [7, 8, 9], [7, 9, 4], [7, 4, 5], [7, 5, 6],
    ];
    for (const [ring, side] of [[rings[0], -1], [rings[rings.length - 1], 1]] as Array<[P3[], number]>) {
      const n: P3 = [0, side, 0];
      for (const [a, b, c] of fans) this.tri([ring[a], ring[b], ring[c]], [n, n, n]);
    }
    return this;
  }

  /** Upward-facing height field over a disc; its rim matches a Y lathe with the same `segs`. */
  crown(radius: number, rings: number, segs: number, height: (x: number, z: number) => number): this {
    const e = radius * 0.01;
    const vertex = (ring: number, s: number): [P3, P3] => {
      const r = (ring / rings) * radius;
      const a = ((s % segs) / segs) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const dx = (height(x + e, z) - height(x - e, z)) / (2 * e);
      const dz = (height(x, z + e) - height(x, z - e)) / (2 * e);
      const l = Math.hypot(dx, 1, dz);
      return [[x, height(x, z), z], [-dx / l, 1 / l, -dz / l]];
    };
    for (let i = 0; i < rings; i++) {
      for (let s = 0; s < segs; s++) {
        const c = [vertex(i, s), vertex(i + 1, s), vertex(i + 1, s + 1), vertex(i, s + 1)];
        this.quad([c[0][0], c[1][0], c[2][0], c[3][0]], [c[0][1], c[1][1], c[2][1], c[3][1]]);
      }
    }
    return this;
  }

  /**
   * Lofts a holed outline through `levels` along the frame axis, in (u, v) coordinates.
   * Every level needs the same point counts, with matching points along each generatrix.
   */
  prism(f: Frame, levels: PrismLevel[]): this {
    const flip = signedArea(levels[0].outer) < 0;
    const loops = levels.map(({ outer, holes = [] }) => [
      flip ? [...outer].reverse() : outer,
      ...holes.map((h) => (signedArea(h) > 0 ? [...h].reverse() : h)),
    ]);
    const point = (p: P2, t: number): P3 => [
      f.o[0] + f.u[0] * p[0] + f.v[0] * p[1] + f.a[0] * t,
      f.o[1] + f.u[1] * p[0] + f.v[1] * p[1] + f.a[1] * t,
      f.o[2] + f.u[2] * p[0] + f.v[2] * p[1] + f.a[2] * t,
    ];
    const dir = ([u, v, a]: P3): P3 => {
      const l = Math.hypot(u, v, a);
      return [0, 1, 2].map((k) => (f.u[k] * u + f.v[k] * v + f.a[k] * a) / l) as P3;
    };

    for (let k = 1; k < levels.length; k++) {
      const [t0, t1] = [levels[k - 1].t, levels[k].t];
      loops[k].forEach((top, li) => {
        const low = loops[k - 1][li];
        const n = top.length;
        const flat = top.map((_, i): P3 => {
          const j = (i + 1) % n;
          const [nu, nv] = unit2(
            top[j][1] - top[i][1] + low[j][1] - low[i][1],
            -(top[j][0] - top[i][0] + low[j][0] - low[i][0])
          );
          const du = (top[i][0] + top[j][0] - low[i][0] - low[j][0]) / 2;
          const dv = (top[i][1] + top[j][1] - low[i][1] - low[j][1]) / 2;
          return [nu, nv, -(nu * du + nv * dv) / (t1 - t0)];
        });
        const blend = (a: P3, b: P3): P3 =>
          a[0] * b[0] + a[1] * b[1] > 0.7 ? [a[0] + b[0], a[1] + b[1], a[2] + b[2]] : a;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const ni = dir(blend(flat[i], flat[(i + n - 1) % n]));
          const nj = dir(blend(flat[i], flat[j]));
          this.quad(
            [point(low[i], t0), point(top[i], t1), point(top[j], t1), point(low[j], t0)],
            [ni, ni, nj, nj]
          );
        }
      });
    }

    const last = levels.length - 1;
    const same = loops[0].every((loop, li) =>
      loop.every((p, i) => p[0] === loops[last][li][i][0] && p[1] === loops[last][li][i][1])
    );
    const bottom = triangulate(loops[0]);
    for (const [k, side, tris] of [
      [0, -1, bottom],
      [last, 1, same ? bottom : triangulate(loops[last])],
    ] as Array<[number, number, number[]]>) {
      const pts = loops[k].flat();
      const n = dir([0, 0, side]);
      const at = (i: number) => point(pts[tris[i]], levels[k].t);
      for (let i = 0; i < tris.length; i += 3) this.tri([at(i), at(i + 1), at(i + 2)], [n, n, n]);
    }
    return this;
  }

  build(): MeshData {
    return {
      pos: new Float32Array(this.pos),
      norm: new Float32Array(this.norm),
      idx: Uint16Array.from({ length: this.pos.length / 3 }, (_, i) => i),
    };
  }
}

export const arc = (cx: number, cy: number, r: number, a0: number, a1: number, steps: number): P2[] =>
  Array.from({ length: steps + 1 }, (_, i): P2 => {
    const a = a0 + ((a1 - a0) * i) / steps;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });

/** Counter-clockwise convex hull (monotone chain). */
export function convexHull(points: P2[]): P2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (pts: P2[]) => {
    const out: P2[] = [];
    for (const p of pts) {
      while (out.length >= 2) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}
