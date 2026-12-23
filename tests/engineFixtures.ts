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
  const vertCount = pos.length / 3;
  expect(vertCount, label).toBeLessThan(65536);
  expect(idx.length, label).toBeGreaterThan(0);

  const vertKeys = new Array<string>(vertCount);
  for (let i = 0; i < vertCount; i++) {
    const o = i * 3;
    const x = Math.round(pos[o] * 1e5) || 0;
    const y = Math.round(pos[o + 1] * 1e5) || 0;
    const z = Math.round(pos[o + 2] * 1e5) || 0;
    vertKeys[i] = `${x},${y},${z}`;
  }

  const edgeMap = new Map<string, Map<string, number>>();
  const addEdge = (ka: string, kb: string) => {
    let inner = edgeMap.get(ka);
    if (!inner) {
      inner = new Map<string, number>();
      edgeMap.set(ka, inner);
    }
    inner.set(kb, (inner.get(kb) ?? 0) + 1);
  };

  let volume = 0;
  let badNormals = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const i0 = idx[t];
    const i1 = idx[t + 1];
    const i2 = idx[t + 2];
    const o0 = i0 * 3;
    const o1 = i1 * 3;
    const o2 = i2 * 3;

    const ax = pos[o0];
    const ay = pos[o0 + 1];
    const az = pos[o0 + 2];
    const ux = pos[o1] - ax;
    const uy = pos[o1 + 1] - ay;
    const uz = pos[o1 + 2] - az;
    const wx = pos[o2] - ax;
    const wy = pos[o2 + 1] - ay;
    const wz = pos[o2 + 2] - az;

    const gx = uy * wz - uz * wy;
    const gy = uz * wx - ux * wz;
    const gz = ux * wy - uy * wx;
    volume += (ax * gx + ay * gy + az * gz) / 6;

    for (let e = 0; e < 3; e++) {
      const iv = e === 0 ? i0 : e === 1 ? i1 : i2;
      const inOff = iv * 3;
      const nx = norm[inOff];
      const ny = norm[inOff + 1];
      const nz = norm[inOff + 2];
      if (Math.abs(Math.hypot(nx, ny, nz) - 1) > 1e-3) badNormals++;
      if (nx * gx + ny * gy + nz * gz <= 0) badNormals++;
    }

    const k0 = vertKeys[i0];
    const k1 = vertKeys[i1];
    const k2 = vertKeys[i2];
    addEdge(k0, k1);
    addEdge(k1, k2);
    addEdge(k2, k0);
  }
  expect(badNormals, `${label} normals`).toBe(0);
  expect(volume, `${label} volume`).toBeGreaterThan(0);
  let open = 0;
  for (const [ka, targets] of edgeMap) {
    for (const [kb, count] of targets) {
      if ((edgeMap.get(kb)?.get(ka) ?? 0) !== count) open++;
    }
  }
  expect(open, `${label} open edges`).toBe(0);
}
