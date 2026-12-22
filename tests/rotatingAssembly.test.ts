import { describe, expect, it } from 'vitest';
import {
  buildCrankMeshes,
  buildPistonMeshes,
  buildRodMeshes,
  computeCrankLayout,
  ROD_SWEEP_R,
  type CrankLayoutInput,
} from '../src/graphics/rotatingAssembly';
import { checkSolid, engine, type Fmt } from './engineFixtures';

const SCALES = [0.72, 1, 1.32];
const FORMATS: Fmt[] = ['I', 'VR', 'V', 'W', 'B'];

function forEachEngine(cb: (input: CrankLayoutInput, label: string) => void): void {
  for (const fmt of FORMATS)
    for (const angle of [60, 90])
      for (let n = 1; n <= 16; n++)
        for (const bs of SCALES)
          for (const ss of SCALES) cb(engine(fmt, n, angle, bs, ss), `${fmt}${n}@${angle} b${bs} s${ss}`);
}

describe('crankshaft layout', () => {
  it('keeps journals and webs contiguous without overlaps for every engine', () => {
    forEachEngine((input, label) => {
      const l = computeCrankLayout(input);
      const parts = [...l.mains, ...l.pins, ...l.webs].sort((a, b) => a.x0 - b.x0);
      for (const p of parts) expect(p.x1 - p.x0, label).toBeGreaterThan(0.012);
      for (let i = 1; i < parts.length; i++)
        expect(parts[i].x0, label).toBeCloseTo(parts[i - 1].x1, 6);
      expect(parts[0].x0, label).toBeCloseTo(-input.halfLenX - 0.02, 6);
      expect(parts[parts.length - 1].x1, label).toBeCloseTo(input.halfLenX + 0.02, 6);
    });
  });

  it('gives every rod its own room on a crankpin at its own angle', () => {
    forEachEngine((input, label) => {
      const l = computeCrankLayout(input);
      const spans = input.cyls
        .map((c) => {
          const pin = l.pins.find((p) => c.x - l.rodW / 2 >= p.x0 && c.x + l.rodW / 2 <= p.x1);
          expect(pin, label).toBeDefined();
          expect(Math.cos(pin!.phase - c.phase), label).toBeGreaterThan(0.9998);
          return c.x;
        })
        .sort((a, b) => a - b);
      for (let i = 1; i < spans.length; i++)
        expect(spans[i] - spans[i - 1], label).toBeGreaterThan(l.rodW);
    });
  });

  it('keeps counterweights clear of the piston skirt at bottom dead centre', () => {
    forEachEngine((input, label) => {
      const skirt = input.rodLen - input.crankR - input.pistonH * 0.43;
      expect(computeCrankLayout(input).cwR, label).toBeLessThan(skirt);
    });
  });

  it('shares crankpins only when firing angles allow it', () => {
    const count = (fmt: Fmt, n: number, angle: number) => {
      const l = computeCrankLayout(engine(fmt, n, angle));
      return [l.pins.length, l.mains.length];
    };
    expect(count('I', 4, 90)).toEqual([4, 5]);
    expect(count('V', 8, 90)).toEqual([4, 5]);
    expect(count('V', 12, 60)).toEqual([6, 7]);
    expect(count('V', 8, 60)).toEqual([8, 5]);
    expect(count('B', 6, 90)).toEqual([6, 4]);
  });
});

describe('rotating assembly meshes', () => {
  const extremes: Array<[string, CrankLayoutInput]> = [
    ['I1', engine('I', 1)],
    ['I4', engine('I', 4)],
    ['V5', engine('V', 5)],
    ['V6', engine('V', 6, 60)],
    ['V8', engine('V', 8)],
    ['V8 American', engine('V', 8, 90, 1, 1, 'Americano')],
    ['B6', engine('B', 6)],
    ['VR6', engine('VR', 6)],
    ['I16', engine('I', 16)],
    ['W16', engine('W', 16)],
    ['W16 small', engine('W', 16, 90, 0.72, 1.32)],
    ['V8 oversquare', engine('V', 8, 90, 1.32, 0.72)],
  ];

  for (const [label, input] of extremes) {
    it(`builds closed outward-facing solids for ${label}`, () => {
      const layout = computeCrankLayout(input);
      for (const detail of ['hi', 'lo'] as const) {
        const rodSpec = { rodLen: input.rodLen, rodW: layout.rodW, cylR: input.cylR };
        const all = {
          ...buildCrankMeshes(layout, detail),
          ...Object.fromEntries(
            Object.entries(buildRodMeshes(rodSpec, detail)).map(([k, m]) => [`rod.${k}`, m])
          ),
          ...Object.fromEntries(
            [0, 2, 4].flatMap((valves) =>
              Object.entries(
                buildPistonMeshes({ cylR: input.cylR, pistonH: input.pistonH, valves }, detail)
              ).map(([k, m]) => [`piston${valves}.${k}`, m])
            )
          ),
        };
        for (const [name, mesh] of Object.entries(all)) {
          if (detail === 'lo' && name === 'oilHoles') expect(mesh.idx.length).toBe(0);
          else checkSolid(mesh, `${label} ${detail} ${name}`);
        }
      }
    });
  }

  it('keeps the piston inside the bore and above the counterweight clearance line', () => {
    for (const bs of SCALES) {
      const cylR = 0.3 * bs;
      const pistonH = 0.32 * bs;
      const meshes = buildPistonMeshes({ cylR, pistonH, valves: 4 }, 'hi');
      for (const mesh of Object.values(meshes))
        for (let i = 0; i < mesh.pos.length; i += 3) {
          expect(Math.hypot(mesh.pos[i], mesh.pos[i + 2])).toBeLessThan(cylR);
          expect(mesh.pos[i + 1]).toBeGreaterThanOrEqual(-pistonH * 0.43 - 1e-6);
        }
    }
  });

  it('declares the real reach of the big end', () => {
    const { body, bolts } = buildRodMeshes({ rodLen: 0.66, rodW: 0.14, cylR: 0.3 }, 'hi');
    let reach = 0;
    for (const { pos } of [body, bolts])
      for (let i = 0; i < pos.length; i += 3)
        if (pos[i + 1] < 0) reach = Math.max(reach, Math.hypot(pos[i + 1], pos[i + 2]));
    expect(reach).toBeLessThanOrEqual(ROD_SWEEP_R);
    expect(reach).toBeGreaterThan(ROD_SWEEP_R - 0.01);
  });
});

describe('V8 crankshaft', () => {
  it.each([
    ['Europeu', [0, 180, 180, 0]],
    ['Americano', [0, 90, 270, 180]],
  ] as const)('of the %s kind has its throws at %j degrees from the first', (kind, expected) => {
    const { pins } = computeCrankLayout(engine('V', 8, 90, 1, 1, kind));
    const degrees = pins.map(
      (p) => Math.round(((p.phase - pins[0].phase) * 180) / Math.PI + 720) % 360
    );
    expect(degrees).toEqual(expected);
  });
});
