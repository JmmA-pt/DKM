import { expect } from 'vitest';
import type { BlockCylinder } from '../src/graphics/engineBlock';
import type { CrankCylinder, CrankLayoutInput } from '../src/graphics/rotatingAssembly';
import type { MeshData } from '../src/graphics/webglCore';
import { computeUnitFireAngles } from '../src/physics/icePhysics';
import type { V8Sound } from '../src/types/powertrain';

export type Fmt = 'I' | 'VR' | 'V' | 'W' | 'B';

export interface Engine extends CrankLayoutInput {
  cyls: Array<CrankCylinder & BlockCylinder>;
  bankAngles: number[];
  deckDist: number;
}

/** Mirrors the cylinder placement in IceMotor3DViewer.rebuildScene(). */
export function engine(fmt: Fmt, n: number, vAngle = 90, bs = 1, ss = 1, v8?: V8Sound): Engine {
  const cylR = 0.3 * bs;
  const fire = computeUnitFireAngles(fmt, n, false, v8);
  const cyls: Engine['cyls'] = [];
  let bankAngles = [0];
  let halfLenX: number;
  if (fmt === 'I' || fmt === 'VR') {
    const step = cylR * (fmt === 'VR' ? 1.9 : 2.38);
    halfLenX = Math.max(0.85, n * step * 0.5 + cylR * 0.45);
    for (let i = 0; i < n; i++) {
      const angle = fmt === 'VR' ? (i % 2 ? 0.19 : -0.19) : 0;
      cyls.push({ x: -((n - 1) * step) / 2 + i * step, phase: angle - fire[i], bank: 0, angle });
    }
  } else {
    const nA = Math.ceil(n / 2);
    const step = cylR * (fmt === 'W' ? 1.9 : fmt === 'B' ? 2.45 : 2.4);
    const off = step * (fmt === 'B' ? 0.14 : 0.12);
    const wide = vAngle === 90;
    const base =
      fmt === 'W' ? (wide ? 0.8 : 0.62) : fmt === 'B' ? Math.PI / 2 : wide ? Math.PI / 4 : Math.PI / 6;
    bankAngles = [-base, base];
    halfLenX = Math.max(0.88, nA * step * 0.5 + cylR * 0.55);
    for (let i = 0; i < n; i++) {
      const bank = i < nA ? -1 : 1;
      const col = i < nA ? i : i - nA;
      const sub = fmt === 'W' ? (col % 2 ? 0.19 : -0.19) : 0;
      cyls.push({
        x: -((nA - 1) * step) / 2 + col * step + bank * off,
        phase: bank * base + sub - fire[i],
        bank,
        angle: bank * base + sub,
      });
    }
  }
  const crankR = 0.2 * ss;
  const rodLen = 0.66 * ss;
  const pistonH = 0.32 * bs;
  const deckDist = rodLen + crankR + pistonH * 0.55 + 0.05;
  return { cyls, bankAngles, cylR, crankR, rodLen, pistonH, deckDist, halfLenX };
}

export function checkSolid(mesh: MeshData, label: string): void {
  const { pos, norm, idx } = mesh;
  expect(pos.length / 3, label).toBeLessThan(65536);
  expect(idx.length, label).toBeGreaterThan(0);
  const edges = new Map<string, number>();
  const key = (i: number) =>
    [0, 1, 2].map((k) => Math.round(pos[i * 3 + k] * 1e5) || 0).join(',');
  let volume = 0;
  let badNormals = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]];
    const [a, b, c] = v.map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const g = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    volume += (a[0] * g[0] + a[1] * g[1] + a[2] * g[2]) / 6;
    for (let e = 0; e < 3; e++) {
      const i = v[e];
      const n = [norm[i * 3], norm[i * 3 + 1], norm[i * 3 + 2]];
      if (Math.abs(Math.hypot(...n) - 1) > 1e-3) badNormals++;
      if (n[0] * g[0] + n[1] * g[1] + n[2] * g[2] <= 0) badNormals++;
      const ka = key(v[e]);
      const kb = key(v[(e + 1) % 3]);
      edges.set(`${ka}|${kb}`, (edges.get(`${ka}|${kb}`) ?? 0) + 1);
    }
  }
  expect(badNormals, `${label} normals`).toBe(0);
  expect(volume, `${label} volume`).toBeGreaterThan(0);
  let open = 0;
  for (const [k, count] of edges) {
    const [ka, kb] = k.split('|');
    if ((edges.get(`${kb}|${ka}`) ?? 0) !== count) open++;
  }
  expect(open, `${label} open edges`).toBe(0);
}
