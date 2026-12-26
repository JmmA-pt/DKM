import { describe, expect, it } from 'vitest';
import { buildTubularFrame, type FrameTube, type TubularFrameInput } from '../src/graphics/tubularFrame';
import type { EngineEnvelope, TubularLayout } from '../src/physics/tubularChassis';

// front, back, up, down, half width, gearbox tail; turbo: half width, x0, x1
const env = (
  frontMm: number, backMm: number, upMm: number, downMm: number, halfWidthMm: number, tailMm: number,
  turbo?: [number, number, number]
): EngineEnvelope => ({
  frontMm, backMm, upMm, downMm, halfWidthMm, tailMm,
  turbo: turbo ? { halfWidthMm: turbo[0], x0Mm: turbo[1], x1Mm: turbo[2] } : null,
});

const ENGINES: Record<string, EngineEnvelope | null> = {
  I3: env(455, 286, 381, 159, 279, 848),
  I4: env(546, 386, 381, 159, 279, 948),
  I6: env(697, 566, 390, 159, 279, 1110),
  V8: env(473, 590, 355, 159, 314, 993),
  'V8 biturbo': env(473, 433, 355, 159, 314, 993, [531, -106, 179]),
  V12: env(662, 757, 329, 150, 244, 1178),
  V16: env(847, 939, 323, 146, 289, 1363),
  'V16 quad turbo': env(847, 939, 323, 146, 289, 1363, [501, -394, 920]),
  I16: env(1493, 1442, 378, 158, 281, 1941),
  'Boxer 6': env(396, 509, 294, 202, 375, 913),
  'Rotary 4': env(510, 439, 364, 368, 287, 1031),
  // tallest and widest the envelope formulas give: big-bore twincharged and turbo engines
  'twincharged I4': env(560, 500, 614, 170, 320, 950),
  'big turbo I3': env(520, 420, 528, 170, 420, 900),
  // a short engine whose turbo reaches behind the block
  'one-cylinder turbo V': env(250, 190, 381, 159, 279, 700, [520, -106, 420]),
  'one-cylinder quad turbo V': env(300, 190, 381, 159, 279, 700, [500, -250, 560]),
  electric: null,
};

type Position = 'front' | 'mid_rear' | 'mid' | 'rear';
const POSITIONS: Position[] = ['front', 'mid_rear', 'mid', 'rear'];
const up10 = (v: number) => Math.ceil(v / 10) * 10;

/** The layout rules of the contract, by hand. */
function layoutOf(e: EngineEnvelope | null, pos: Position, base = 2700): TubularLayout {
  const kind = pos === 'front' ? 'front' : 'mid';
  const turned = pos === 'rear';
  let wb = base;
  let ex: number;
  let bay: [number, number];
  if (kind === 'front') {
    if (e) {
      ex = Math.max(e.frontMm - 230, 0.6 * e.frontMm, e.turbo ? 250 - e.turbo.x0Mm : 0);
      bay = [0, ex + e.backMm + 60];
    } else {
      bay = [0, 620];
      ex = 310;
    }
    wb = Math.max(wb, up10(bay[1] + 1150));
  } else if (!e) {
    bay = [wb - 620, wb];
    ex = wb - 310;
  } else if (turned) {
    // bay[0] = wb + 100 + back - tail - 80 must reach 1050
    wb = Math.max(wb, up10(1050 - Math.min(100 + e.backMm - e.tailMm - 80, -300)));
    ex = wb + 100 + e.backMm;
    bay = [Math.min(ex - e.tailMm - 80, wb - 300), wb];
  } else {
    wb = Math.max(wb, up10(1050 + 60 + e.frontMm + e.backMm + 120));
    ex = pos === 'mid_rear'
      ? wb - 120 - e.backMm
      : Math.min(wb - 120 - e.backMm, Math.max(1110 + e.frontMm, wb - 200 - e.tailMm));
    bay = [ex - e.frontMm - 60, wb];
  }
  const cabinMm: [number, number] = kind === 'front'
    ? [bay[1], Math.min(wb - 130, bay[1] + 1500)]
    : [Math.max(Math.max(80, Math.min(260, bay[0] - 1050)), bay[0] - 1500), bay[0]];
  const tailMm = kind === 'front'
    ? wb + 560
    : Math.max(wb + 520, e ? (turned ? ex + e.frontMm + 90 : ex + e.tailMm + 130) : 0);
  return {
    kind, turned, engine: e, wheelbaseMm: wb, lengthMm: wb + 1800, engineXMm: ex,
    bayMm: bay, cabinMm, tailMm, floorMm: -((e ? e.downMm : 155) + (turned ? 80 : 35)),
  };
}

function inputOf(layout: TubularLayout, maxHalfMm = 640, tunnelHalfMm = 230): TubularFrameInput {
  const e = layout.engine;
  return {
    layout, railHalfMm: 404, sillHalfMm: 560, maxHalfMm, roofMm: 1085,
    noseMm: layout.kind === 'front' && e ? Math.min(-620, layout.engineXMm - e.frontMm - 250) : -600,
    tailMm: layout.tailMm,
    // rails 105 mm off the ground, wheels of 330 mm
    axleMm: layout.floorMm + 203,
    tunnelHalfMm,
  };
}

type Box = [x0: number, x1: number, y0: number, y1: number, half: number];

function engineBoxes(l: TubularLayout): Box[] {
  const e = l.engine;
  if (!e) return [];
  const at = (d0: number, d1: number): [number, number] =>
    l.turned ? [l.engineXMm - d1, l.engineXMm - d0] : [l.engineXMm + d0, l.engineXMm + d1];
  const boxes: Box[] = [
    [...at(-e.frontMm, e.backMm), -e.downMm, e.upMm, e.halfWidthMm],
    [...at(e.backMm, e.tailMm), -125, 125, 122],
  ];
  if (e.turbo) boxes.push([...at(e.turbo.x0Mm, e.turbo.x1Mm), -15, 200, e.turbo.halfWidthMm]);
  return boxes;
}

/** Differential of each axle, and its halfshafts out to the wheels. */
const axleBoxes = ({ layout: l, axleMm: y }: TubularFrameInput): Box[] =>
  [0, l.wheelbaseMm].flatMap((x): Box[] => [
    [x - 165, x + 165, y - 150, y + 150, 180],
    [x - 35, x + 35, y - 35, y + 35, 1e4],
  ]);

/** True when the tube comes closer than `gap` to the box. Points at |z| >= `sideLimit` are forgiven. */
function hits(t: FrameTube, [x0, x1, y0, y1, half]: Box, gap: number, sideLimit = Infinity): boolean {
  const len = Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1], t.b[2] - t.a[2]);
  const n = Math.max(1, Math.ceil(len / 8));
  for (let k = 0; k <= n; k++) {
    const [x, y, z] = t.a.map((v, j) => v + ((t.b[j] - v) * k) / n);
    if (Math.abs(z) >= sideLimit) continue;
    const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1), Math.max(Math.abs(z) - half, 0));
    if (d < t.r + gap - 1e-6) return true;
  }
  return false;
}

function distToTube(p: number[], t: FrameTube): number {
  const d = t.b.map((v, j) => v - t.a[j]);
  const len2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  const u = Math.max(0, Math.min(1, d.reduce((s, v, j) => s + v * (p[j] - t.a[j]), 0) / len2));
  return Math.hypot(...d.map((v, j) => t.a[j] + v * u - p[j]));
}

/** Number of separate pieces: two tubes touch when an end of one lies on the other. */
function pieces(tubes: FrameTube[]): number {
  const root = tubes.map((_, k) => k);
  const find = (k: number): number => (root[k] === k ? k : (root[k] = find(root[k])));
  tubes.forEach((s, i) => {
    tubes.forEach((t, j) => {
      if (distToTube(s.a, t) < 1 || distToTube(s.b, t) < 1) root[find(i)] = find(j);
    });
  });
  return new Set(tubes.map((_, k) => find(k))).size;
}

const describeTube = (t: FrameTube) => `${t.part} r${t.r} ${t.a.map(Math.round)} -> ${t.b.map(Math.round)}`;

function check(input: TubularFrameInput) {
  const l = input.layout;
  const { tubes, nodes } = buildTubularFrame(input);
  const clamped = engineBoxes(l).some((b) => b[4] + 55 > input.maxHalfMm);
  const side = clamped ? input.maxHalfMm - 30 : Infinity;

  expect(tubes.every((t) => [...t.a, ...t.b, t.r].every(Number.isFinite))).toBe(true);
  expect(tubes.filter((t) => Math.hypot(...t.a.map((v, j) => v - t.b[j])) < 5).map(describeTube)).toEqual([]);
  const inEngine = tubes.filter((t) => t.part !== 'mount' && engineBoxes(l).some((b) => hits(t, b, 10, side)));
  expect(inEngine.map(describeTube)).toEqual([]);
  expect(tubes.filter((t) => axleBoxes(input).some((b) => hits(t, b, 0))).map(describeTube)).toEqual([]);
  expect(pieces(tubes)).toBe(1);
  // rails: tubes that run mostly along x
  const longRails = tubes.filter((t) => {
    const [dx, dy, dz] = t.a.map((v, j) => Math.abs(t.b[j] - v));
    return t.part === 'frame' && dx > 2 * Math.max(dy, dz) && dx > 610;
  });
  expect(longRails.map(describeTube)).toEqual([]);
  for (const t of tubes) {
    for (const p of [t.a, t.b]) {
      expect(nodes.some((n) => Math.hypot(...n.p.map((v, j) => v - p[j])) < 1 && n.r >= t.r * 1.12 - 1e-9)).toBe(true);
    }
  }
  return { tubes, nodes };
}

describe('tubular frame', () => {
  for (const [name, e] of Object.entries(ENGINES)) {
    for (const pos of POSITIONS) {
      it(`${name}, ${pos}: clears the engine and the differentials, one piece`, () => {
        const { tubes } = check(inputOf(layoutOf(e, pos)));
        expect(tubes.some((t) => t.part === 'mount')).toBe(e !== null);
      });
    }
  }

  it('stays in one piece with a very long wheelbase', () => {
    for (const pos of POSITIONS) {
      check(inputOf(layoutOf(ENGINES.V8, pos, 6000)));
      check(inputOf(layoutOf(null, pos, 6000)));
    }
  });

  it('never gets wider than maxHalfMm, giving way only sideways', () => {
    for (const pos of POSITIONS) {
      const { tubes } = check(inputOf(layoutOf(ENGINES['V16 quad turbo'], pos), 450));
      expect(Math.max(...tubes.flatMap((t) => [Math.abs(t.a[2]), Math.abs(t.b[2])]))).toBeLessThanOrEqual(560);
    }
  });

  it('is mirror symmetric apart from single diagonals', () => {
    const { tubes } = buildTubularFrame(inputOf(layoutOf(ENGINES['V8 biturbo'], 'mid_rear')));
    const key = (a: number[], b: number[]) => [a, b].map((p) => p.map(Math.round).join()).sort().join('|');
    const all = new Set(tubes.map((t) => key(t.a, t.b)));
    const lonely = tubes.filter((t) => !all.has(key([t.a[0], t.a[1], -t.a[2]], [t.b[0], t.b[1], -t.b[2]])));
    for (const t of lonely) expect(t.a[2] * t.b[2]).toBeLessThan(0);
  });
});
