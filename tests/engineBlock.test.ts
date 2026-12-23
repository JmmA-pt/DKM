import { describe, expect, it } from 'vitest';
import {
  type BlockLayout,
  buildBankMeshes,
  buildCaseMeshes,
  computeBlockLayout,
  cutPlanes,
  cutSide,
} from '../src/graphics/engineBlock';
import {
  buildRodMeshes,
  computeCrankLayout,
  ROD_SWEEP_R,
  WEB_PIN_R,
} from '../src/graphics/rotatingAssembly';
import { triangulate, type P2 } from '../src/graphics/solidBuilder';
import { checkSolid, type Engine, engine, type Fmt } from './engineFixtures';

const SCALES = [0.72, 1, 1.32];
const FORMATS: Fmt[] = ['I', 'VR', 'V', 'W', 'B'];
const PISTON_R = 0.905;

const layoutOf = (e: Engine): BlockLayout =>
  computeBlockLayout({ ...e, mains: computeCrankLayout(e).mains });

function forEachEngine(counts: number[], cb: (e: Engine, l: BlockLayout, label: string) => void): void {
  for (const fmt of FORMATS)
    for (const angle of fmt === 'V' || fmt === 'W' ? [60, 90] : [90])
      for (const n of counts)
        for (const bs of SCALES)
          for (const ss of SCALES) {
            const e = engine(fmt, n, angle, bs, ss);
            cb(e, layoutOf(e), `${fmt}${n}@${angle} b${bs} s${ss}`);
          }
}

const ALL = Array.from({ length: 16 }, (_, i) => i + 1);

describe('triangulate', () => {
  it('covers a holed outline exactly', () => {
    const ring = (u: number, v: number, r: number): P2[] =>
      Array.from({ length: 24 }, (_, i): P2 => {
        const a = (-i / 24) * Math.PI * 2;
        return [u + Math.cos(a) * r, v + Math.sin(a) * r];
      });
    const loops: P2[][] = [
      [[-4, -2], [4, -2], [4, 2], [-4, 2]],
      ring(-2.4, -0.7, 0.9), ring(-0.8, 0.7, 0.9), ring(0.8, -0.7, 0.9), ring(2.4, 0.7, 0.9),
    ];
    const pts = loops.flat();
    const tris = triangulate(loops);
    let area = 0;
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = [pts[tris[i]], pts[tris[i + 1]], pts[tris[i + 2]]];
      const t = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
      expect(t).toBeGreaterThan(0);
      area += t;
    }
    const hole = 0.5 * 24 * Math.sin((Math.PI * 2) / 24) * 0.81;
    expect(area).toBeCloseTo(32 - 4 * hole, 9);
    expect(tris.length / 3).toBe(pts.length + 2 * 4 - 2);
  });
});

describe('engine block layout', () => {
  it('keeps real walls between neighbouring bores, liners and water jackets', () => {
    forEachEngine(ALL, (e, l, label) => {
      expect(l.boreR, label).toBeGreaterThan(e.cylR * PISTON_R);
      expect(l.linerR - l.boreR, label).toBeGreaterThan(0.004);
      expect(l.barrelR - l.holeR, label).toBeGreaterThan(0.002);
      for (const bank of l.banks) {
        for (const a of bank.cyls) {
          const reach = (t: number, r: number) => Math.abs(t * Math.tan(a.tilt)) + r / Math.cos(a.tilt);
          expect(reach(l.deck, l.holeR), label).toBeLessThan(l.halfW - 0.015);
          expect(reach(l.jacketTop, l.barrelR), label).toBeLessThan(l.jacketHalfW - 0.004);
          expect(Math.abs(a.x) + l.barrelR, label).toBeLessThan(l.lenX - 0.02);
          for (const b of bank.cyls) {
            if (b.x <= a.x) continue;
            const gap = (t: number) =>
              Math.hypot(b.x - a.x, t * (Math.tan(b.tilt) - Math.tan(a.tilt)) * Math.cos(a.tilt));
            expect(gap(l.bankBot) - 2 * l.holeR, `${label} bores`).toBeGreaterThan(0.002);
            expect(gap(l.jacketBot) - 2 * l.barrelR, `${label} jackets`).toBeGreaterThan(0.002);
          }
        }
      }
    });
  });

  it('contains the pistons from bottom to top dead centre', () => {
    forEachEngine([4], (e, l, label) => {
      const lowestRing = e.rodLen - e.crankR + 0.07 * e.pistonH;
      expect(l.bankBot, label).toBeLessThan(lowestRing);
      expect(l.deck, label).toBeGreaterThan(e.rodLen + e.crankR + 0.5 * e.pistonH);
      expect(l.jacketTop, label).toBeGreaterThan(l.jacketBot + 0.1);
    });
  });

  it('clears the turning crank, counterweights and conrods', () => {
    const rods = new Map<string, Array<[number, number, number]>>();
    forEachEngine([2, 5, 8], (e, l, label) => {
      const crank = computeCrankLayout(e);
      const sweep = e.crankR + ROD_SWEEP_R;
      expect(l.bankBot, label).toBeGreaterThan(Math.max(e.crankR + WEB_PIN_R, crank.cwR));
      for (const wall of l.walls)
        for (let i = 0; i < wall.length; i++) {
          const [p, q] = [wall[i], wall[(i + 1) % wall.length]];
          for (let k = 0; k <= 8; k++) {
            const y = p[0] + ((q[0] - p[0]) * k) / 8;
            const z = p[1] + ((q[1] - p[1]) * k) / 8;
            expect(Math.hypot(y, z), `${label} case`).toBeGreaterThan(sweep);
          }
        }
      for (const s of [...l.bulkheads, ...l.endPlates])
        for (const w of [...crank.webs, ...crank.pins])
          expect(s.x1 <= w.x0 || s.x0 >= w.x1, `${label} bulkhead`).toBe(true);

      const rodKey = `${e.rodLen}|${crank.rodW}|${e.cylR}`;
      let verts = rods.get(rodKey);
      if (!verts) {
        const { pos } = buildRodMeshes({ rodLen: e.rodLen, rodW: crank.rodW, cylR: e.cylR }, 'lo').body;
        const seen = new Map<string, [number, number, number]>();
        for (let i = 0; i < pos.length; i += 3)
          seen.set(`${pos[i]}|${pos[i + 1]}|${pos[i + 2]}`, [pos[i], pos[i + 1], pos[i + 2]]);
        verts = [...seen.values()];
        rods.set(rodKey, verts);
      }
      let hits = 0;
      for (const c of e.cyls)
        for (let step = 0; step < 24; step++) {
          const phi = (step / 24) * Math.PI * 2;
          const v = e.crankR * Math.sin(phi);
          const u = e.crankR * Math.cos(phi);
          const lean = c.angle - Math.asin(v / e.rodLen);
          const pinY = u * Math.cos(c.angle) - v * Math.sin(c.angle);
          const pinZ = u * Math.sin(c.angle) + v * Math.cos(c.angle);
          for (const [rx, ry, rz] of verts) {
            const y = pinY + ry * Math.cos(lean) - rz * Math.sin(lean);
            const z = pinZ + ry * Math.sin(lean) + rz * Math.cos(lean);
            for (const bank of l.banks) {
              const t = y * Math.cos(bank.angle) + z * Math.sin(bank.angle);
              const lat = -y * Math.sin(bank.angle) + z * Math.cos(bank.angle);
              if (t < l.bankBot || t > l.deck || Math.abs(lat) > l.halfW) continue;
              if (l.banks.length > 1 && z * bank.angle < 0) continue;
              const inBore = bank.cyls.some(
                (b) => Math.hypot(c.x + rx - b.x, (lat - t * Math.tan(b.tilt)) * Math.cos(b.tilt)) < l.boreR
              );
              if (!inBore) hits++;
            }
          }
        }
      expect(hits, `${label} rod through block`).toBe(0);
    });
  });
});

describe('engine block meshes', () => {
  it('builds closed, outward-facing solids for every layout and detail', () => {
    for (const detail of ['hi', 'lo'] as const)
      for (const [fmt, n, angle] of [
        ['I', 1, 90], ['I', 4, 90], ['I', 16, 90], ['VR', 6, 90], ['V', 1, 60], ['V', 5, 60],
        ['V', 8, 90], ['W', 16, 90], ['W', 12, 60], ['B', 6, 90],
      ] as Array<[Fmt, number, number]>)
        for (const [bs, ss] of [[1, 1], [0.72, 1.32], [1.32, 0.72]]) {
          const l = layoutOf(engine(fmt, n, angle, bs, ss));
          const label = `${detail} ${fmt}${n}@${angle} b${bs} s${ss}`;
          const parts: Array<[string, ReturnType<typeof buildCaseMeshes>['block'] | null]> = [
            ...Object.entries(buildCaseMeshes(l, detail)),
            ...l.banks.flatMap((b) => Object.entries(buildBankMeshes(l, b, detail))),
          ];
          for (const [name, mesh] of parts) if (mesh) checkSolid(mesh, `${label} ${name}`);
        }
  }, 20_000);
});

describe('section cut', () => {
  it('follows the camera without flickering around the middle', () => {
    expect(cutSide(1, 5, 6)).toBe(1);
    expect(cutSide(1, -5, 6)).toBe(-1);
    expect(cutSide(1, -0.3, 6)).toBe(1);
    expect(cutSide(-1, 0.3, 6)).toBe(-1);
  });

  const removed = (planes: number[][], y: number, z: number) =>
    planes.some(([, ny, nz, w]) => ny * y + nz * z > w);

  it('removes the camera half of an inline engine and nothing when closed', () => {
    const open = cutPlanes([0], 1, 0.66, true);
    expect(removed(open.main, 0.5, 0.2)).toBe(true);
    expect(removed(open.main, 0.5, -0.2)).toBe(false);
    expect(removed(open.banks[0], 0.5, 0.2)).toBe(true);
    const closed = cutPlanes([0], 1, 0.66, false);
    expect(removed(closed.main, 0.5, 0.2)).toBe(false);
    expect(removed(closed.banks[0], 0.5, 0.2)).toBe(false);
  });

  it('steps through a V and always keeps each bank on its own side', () => {
    const a = Math.PI / 4;
    const open = cutPlanes([-a, a], 1, 0.66, true);
    expect(removed(open.main, 0, 0.1)).toBe(true);
    expect(removed(open.banks[1], 0.4, 0.3)).toBe(false);
    expect(removed(open.banks[1], 0.7, 0.7)).toBe(true);
    expect(removed(open.banks[0], 0.7, -0.7)).toBe(false);
    const closed = cutPlanes([-a, a], 1, 0.66, false);
    expect(removed(closed.banks[1], 0.7, 0.7)).toBe(false);
    expect(removed(closed.banks[1], 0.4, -0.1)).toBe(true);
    expect(removed(closed.banks[0], 0.4, 0.1)).toBe(true);
  });

  it('opens a boxer horizontally', () => {
    const open = cutPlanes([-Math.PI / 2, Math.PI / 2], 1, 0.66, true);
    for (const p of [open.main, ...open.banks]) {
      expect(removed(p, 0.2, p === open.banks[0] ? -0.5 : 0.5) || p === open.main).toBe(true);
    }
    expect(removed(open.main, -0.2, 0.1)).toBe(false);
    expect(removed(open.banks[1], -0.2, 0.5)).toBe(false);
  });
});
