import { type CrankSpan, MAIN_R, type MeshDetail, ROD_SWEEP_R, WEB_PIN_R } from './rotatingAssembly';
import { alongX, alongY, arc, convexHull, type Frame, type P2, SolidBuilder } from './solidBuilder';
import type { MeshData } from './webglCore';

/**
 * Procedural cylinder block for the ICE viewer: bored banks with liners and water jackets,
 * crankcase walls, main-bearing bulkheads and caps, plus the planes of the section cut.
 *
 * The cut is done in the shader, which paints back faces as solid metal. That only works
 * on closed solids, and touching solids need a small gap so their faces never coincide.
 *
 * Bank coordinates: `t` runs from the crank axis towards the deck, `l` across the bank.
 * Case coordinates are (y, z) pairs.
 */

export interface BlockCylinder {
  x: number;
  /** Absolute angle of the bore axis around the crankshaft. */
  angle: number;
  /** 0 for inline/VR engines; -1 / +1 for the two banks of V, W and boxer engines. */
  bank: number;
}

export interface BlockInput {
  cyls: BlockCylinder[];
  /** One angle for inline/VR engines, or the -Z and +Z banks in that order. */
  bankAngles: number[];
  mains: CrankSpan[];
  cylR: number;
  crankR: number;
  rodLen: number;
  deckDist: number;
  halfLenX: number;
}

export interface BlockBank {
  angle: number;
  /** `tilt` is the bore angle relative to the bank (VR and W engines). */
  cyls: Array<{ x: number; tilt: number }>;
}

export interface BlockLayout {
  banks: BlockBank[];
  lenX: number;
  halfW: number;
  bankBot: number;
  deck: number;
  boreR: number;
  linerR: number;
  holeR: number;
  barrelR: number;
  jacketBot: number;
  jacketTop: number;
  jacketHalfW: number;
  jacketEndX: number;
  /** Lower edge of the crankcase and its outer half width there. */
  skirtBot: number;
  skirtHalfZ: number;
  walls: P2[][];
  /** Convex outline of the space inside the crankcase, from the +Z lower corner round to -Z. */
  inside: P2[];
  bulkheads: CrankSpan[];
  endPlates: CrankSpan[];
}

const GAP = 0.002;
const WALL = 0.045;
const JOURNAL_HOLE_R = MAIN_R + 0.006;
const ROD_SHANK_HALF = 0.05;
const DECK_CHAMFER = 0.01;

/** Lowest height at which a straight bore wall clears the conrod through a full turn. */
function boreClearance(crankR: number, rodLen: number, wall: number): number {
  let top = 0;
  for (let i = 0; i <= 90; i++) {
    const phi = (i / 90) * Math.PI;
    const u = crankR * Math.cos(phi);
    const v = crankR * Math.sin(phi);
    const side = wall - v;
    if (side < ROD_SWEEP_R) {
      top = Math.max(top, u + (side > 0 ? Math.sqrt(ROD_SWEEP_R ** 2 - side ** 2) : ROD_SWEEP_R));
    }
    if (v > wall - ROD_SHANK_HALF) {
      const along = 1 - (wall - ROD_SHANK_HALF) / v;
      top = Math.max(top, u + along * Math.sqrt(rodLen ** 2 - v ** 2) + ROD_SHANK_HALF * (v / rodLen));
    }
  }
  return top;
}

export function computeBlockLayout(input: BlockInput): BlockLayout {
  const { cyls, bankAngles, mains, cylR, crankR, rodLen, deckDist, halfLenX } = input;
  const banks = bankAngles.map((angle): BlockBank => ({
    angle,
    cyls: cyls
      .filter((c) => bankAngles.length === 1 || c.bank === Math.sign(angle))
      .map((c) => ({ x: c.x, tilt: c.angle - angle }))
      .sort((a, b) => a.x - b.x),
  }));
  const lenX = halfLenX * 1.02;
  const deck = deckDist;
  const boreR = cylR * 0.92;
  // Opposed banks also have to clear the other bank's big ends, which swing past outside their bores
  const crankReach = crankR + (banks.length > 1 ? ROD_SWEEP_R : WEB_PIN_R);
  const bankBot = Math.max(crankReach, boreClearance(crankR, rodLen, boreR - 0.006)) + 0.012;

  // Half the distance between neighbouring bore axes at height t, tightest pair of the engine
  const halfPitch = (t: number) => {
    let best = Infinity;
    for (const bank of banks)
      for (let i = 1; i < bank.cyls.length; i++) {
        const [a, b] = [bank.cyls[i - 1], bank.cyls[i]];
        const lateral = t * (Math.tan(b.tilt) - Math.tan(a.tilt)) * Math.cos(a.tilt);
        best = Math.min(best, Math.hypot(b.x - a.x, lateral) / 2);
      }
    return best;
  };
  const jacketBot = bankBot + (deck - bankBot) * 0.3;
  const jacketTop = deck - 0.055;
  const holeR = Math.min(cylR * 0.99, halfPitch(bankBot) - cylR * 0.008);
  const barrelR = Math.min(holeR + cylR * 0.045, halfPitch(jacketBot) - cylR * 0.01);

  const tilt = Math.max(0, ...banks.flatMap((b) => b.cyls.map((c) => Math.abs(c.tilt))));
  const halfW = deck * Math.tan(tilt) + (cylR * 1.06) / Math.cos(tilt) + cylR * 0.13;
  const endMargin = lenX - Math.max(...cyls.map((c) => Math.abs(c.x)));

  // Crankcase, worked out on the +Z side and mirrored
  const a = Math.abs(bankAngles[bankAngles.length - 1]);
  const [ca, sa] = [Math.cos(a), Math.sin(a)];
  const seat = bankBot - GAP;
  const atSeat = (l: number): P2 => [seat * ca - l * sa, seat * sa + l * ca];
  const underBank = ([y, z]: P2) => y * ca + Math.abs(z) * sa <= seat;
  const mirror = (pts: P2[]) => pts.map(([y, z]): P2 => [y, -z]).reverse();
  const sweep = crankR + ROD_SWEEP_R + 0.012;

  const boxer = a > 1.5;
  const skirtBot = Math.min(-crankR - 0.1, atSeat(halfW)[0] - 0.04);
  const skirtIn = boxer ? Math.min(sweep, seat - 0.01) : sweep;

  /** Shortest outline from p to q that stays outside a circle around the crankshaft. */
  const around = (p: P2, q: P2, r: number): P2[] => {
    const turn = (a: P2, b: P2) => a[0] * b[1] - a[1] * b[0];
    const way = Math.sign(turn(p, q));
    const bulge = arc(0, 0, r, 0, Math.PI * 2, 120).filter((c) => {
      const between = turn(p, c) * way > 0 && turn(c, q) * way > 0;
      const beyond = turn([q[0] - p[0], q[1] - p[1]], [c[0] - p[0], c[1] - p[1]]) * way < -1e-6;
      return between && beyond && underBank(c) && c[0] >= skirtBot;
    });
    const hull = convexHull([p, q, ...bulge]);
    const start = hull.indexOf(p);
    const path = [...hull.slice(start), ...hull.slice(0, start)];
    return path[path.length - 1] === q ? path : [path[0], ...path.slice(1).reverse()];
  };
  const wallIn = around([skirtBot, skirtIn], atSeat(halfW - WALL), sweep);
  const wallOut = around([skirtBot, skirtIn + WALL], atSeat(halfW), sweep + WALL);
  const wall = [...wallOut, ...[...wallIn].reverse()];
  const walls = [wall, mirror(wall)];

  // Lid between the banks, when they do not already meet over the crankshaft
  let ceiling: P2[] = a === 0 ? [] : [[seat / ca, 0]];
  const valley = atSeat(-halfW);
  if (a > 0 && valley[1] > 2 * GAP) {
    const inner = atSeat(WALL - halfW);
    ceiling = around(inner, [inner[0], -inner[1]], sweep);
    const lid = around(valley, [valley[0], -valley[1]], sweep + WALL);
    walls.push([...lid, ...[...ceiling].reverse()]);
  }
  const inside = [...wallIn, ...ceiling, ...mirror(wallIn)].map(([y, z]): P2 => [y * 0.99, z * 0.99]);

  // Bearing bulkheads sit between the crank webs; the outer two also close the case
  const bulkheads: CrankSpan[] = [];
  const endPlates: CrankSpan[] = [];
  mains.forEach((m, i) => {
    let x0 = Math.max(m.x0, -lenX);
    let x1 = Math.min(m.x1, lenX);
    if (i === 0) {
      const t = Math.min(0.05, (x1 - x0) * 0.35);
      endPlates.push({ x0, x1: x0 + t });
      x0 += t;
    } else if (i === mains.length - 1) {
      const t = Math.min(0.05, (x1 - x0) * 0.35);
      endPlates.push({ x0: x1 - t, x1 });
      x1 -= t;
    }
    const w = Math.min(0.13, (x1 - x0) * 0.62);
    const mid = (x0 + x1) / 2;
    if (w > 0.03) bulkheads.push({ x0: mid - w / 2, x1: mid + w / 2 });
  });

  return {
    banks,
    lenX,
    halfW,
    bankBot,
    deck,
    boreR,
    linerR: holeR - GAP,
    holeR,
    barrelR,
    jacketBot,
    jacketTop,
    jacketHalfW: halfW - cylR * 0.07,
    jacketEndX: Math.min(cylR * 1.24, endMargin - cylR * 0.08),
    skirtBot,
    skirtHalfZ: skirtIn + WALL,
    walls,
    inside,
    bulkheads,
    endPlates,
  };
}

const bankFrame = (angle: number): Frame => ({
  o: [0, 0, 0],
  a: [0, Math.cos(angle), Math.sin(angle)],
  u: [1, 0, 0],
  v: [0, -Math.sin(angle), Math.cos(angle)],
});

/** Rectangle in (x, l) with cut corners. */
const cutRect = (x0: number, x1: number, halfL: number, c: number): P2[] => [
  [x0 + c, -halfL], [x1 - c, -halfL], [x1, c - halfL], [x1, halfL - c],
  [x1 - c, halfL], [x0 + c, halfL], [x0, halfL - c], [x0, c - halfL],
];

/** Block casting, liners, coolant and head gasket of one bank. */
export function buildBankMeshes(
  layout: BlockLayout,
  bank: BlockBank,
  detail: MeshDetail
): { block: MeshData; liners: MeshData | null; water: MeshData | null; gasket: MeshData } {
  const { lenX, halfW, bankBot, deck, jacketBot, jacketTop } = layout;
  const segs = detail === 'hi' ? 40 : 16;
  const frame = bankFrame(bank.angle);
  /** Section of a tilted bore by the plane at height t. */
  const bore = (c: BlockBank['cyls'][number], r: number, t: number): P2[] =>
    Array.from({ length: segs }, (_, i): P2 => {
      const a = (i / segs) * Math.PI * 2;
      return [c.x + Math.cos(a) * r, t * Math.tan(c.tilt) + (Math.sin(a) * r) / Math.cos(c.tilt)];
    });
  const bores = (r: number, t: number) => bank.cyls.map((c) => bore(c, r, t));

  const outer = (inset: number) => cutRect(inset - lenX, lenX - inset, halfW - inset, 0.018);
  const block = new SolidBuilder().prism(frame, [
    { t: bankBot, outer: outer(0), holes: bores(layout.holeR, bankBot) },
    {
      t: deck - DECK_CHAMFER,
      outer: outer(0),
      holes: bores(layout.holeR, deck - DECK_CHAMFER),
    },
    { t: deck, outer: outer(DECK_CHAMFER), holes: bores(layout.holeR, deck) },
  ]);
  const gasketR = Math.min(layout.boreR * 1.03, layout.holeR);
  const gasket = new SolidBuilder().prism(
    frame,
    [deck + GAP, deck + 0.009].map((t) => ({ t, outer: outer(0.004), holes: bores(gasketR, t) }))
  );
  if (!bank.cyls.length) {
    return { block: block.build(), liners: null, water: null, gasket: gasket.build() };
  }

  // The coolant is a solid of its own, a hair smaller than the void it fills
  const x0 = bank.cyls[0].x - layout.jacketEndX;
  const x1 = bank.cyls[bank.cyls.length - 1].x + layout.jacketEndX;
  const jacket = (gap: number) =>
    [jacketBot + gap, jacketTop - gap].map((t) => ({
      t,
      outer: cutRect(x0 + gap, x1 - gap, layout.jacketHalfW - gap, layout.boreR * 0.32),
      holes: bores(layout.barrelR + gap, t),
    }));
  block.cavity((b) => b.prism(frame, jacket(0)));
  const water = new SolidBuilder().prism(frame, jacket(GAP));

  const liners = new SolidBuilder();
  for (const c of bank.cyls)
    liners.prism(
      frame,
      [bankBot, deck].map((t) => ({
        t,
        outer: bore(c, layout.linerR, t),
        holes: [bore(c, layout.boreR, t)],
      }))
    );
  return { block: block.build(), liners: liners.build(), water: water.build(), gasket: gasket.build() };
}

/** Crankcase casting with its bearing bulkheads, plus the bolted main caps. */
export function buildCaseMeshes(
  layout: BlockLayout,
  detail: MeshDetail
): Record<'block' | 'caps' | 'bolts', MeshData> {
  const { lenX, inside } = layout;
  const steps = detail === 'hi' ? 16 : 8;
  const block = new SolidBuilder();
  const caps = new SolidBuilder();
  const bolts = new SolidBuilder();
  const slab = (into: SolidBuilder, { x0, x1 }: CrankSpan, outer: P2[], holes: P2[][] = []) =>
    into.prism(alongX(), [{ t: x0, outer, holes }, { t: x1, outer, holes }]);

  for (const wall of layout.walls) slab(block, { x0: -lenX, x1: lenX }, wall);
  const journal = arc(0, 0, JOURNAL_HOLE_R, 0, Math.PI * 2, steps * 2).slice(0, -1);
  for (const plate of layout.endPlates) slab(block, plate, inside, [journal]);

  // Upper half of each bearing: the inside outline above the crank axis, less the journal
  const r = JOURNAL_HOLE_R;
  const split = GAP / 2;
  const first = inside.findIndex(([y]) => y > split);
  const last = inside.length - 1 - first;
  const cross = (p: P2, q: P2): P2 => [split, p[1] + ((q[1] - p[1]) * (split - p[0])) / (q[0] - p[0])];
  const edge = cross(inside[first - 1], inside[first]);
  const half = Math.acos(split / r);
  const saddle = [
    edge,
    ...inside.slice(first, last + 1),
    [edge[0], -edge[1]] as P2,
    ...arc(0, 0, r, -half, half, steps),
  ];
  const cap: P2[] = [
    [-split, 0.172], [-0.1, 0.172], [-0.1, 0.118], [-0.19, 0.085],
    [-0.19, -0.085], [-0.1, -0.118], [-0.1, -0.172], [-split, -0.172],
    ...arc(0, 0, r, half - Math.PI, -Math.PI - half, steps),
  ];
  for (const s of layout.bulkheads) {
    slab(block, s, saddle);
    slab(caps, s, cap);
    const boltR = Math.min(0.021, (s.x1 - s.x0) * 0.42);
    for (const z of [-0.145, 0.145])
      bolts.cylinder(alongY((s.x0 + s.x1) / 2, z), -0.126, -0.1 - GAP, boltR, 6);
  }
  return { block: block.build(), caps: caps.build(), bolts: bolts.build() };
}

/** Half-space test: a point is cut away when n · p > w. All zeros cuts nothing. */
export type CutPlane = [nx: number, ny: number, nz: number, w: number];

export interface CutPlanes {
  /** Crankcase and sump, and the whole of a single-bank engine. */
  main: [CutPlane, CutPlane];
  banks: Array<[CutPlane, CutPlane]>;
}

/** Side of the engine to open, which only changes once the camera is clearly past the middle. */
export function cutSide(previous: 1 | -1, eye: number, distance: number): 1 | -1 {
  if (Math.abs(eye) < distance * 0.1) return previous;
  return eye > 0 ? 1 : -1;
}

/**
 * Inline engines open through the crank axis facing the camera, boxers from above or below.
 * V and W engines step: the case opens at the crank axis and the near bank mid-cylinder.
 * Opposed banks are always limited to their own side, because their castings overlap.
 */
export function cutPlanes(
  bankAngles: number[],
  side: 1 | -1,
  rodLen: number,
  open: boolean
): CutPlanes {
  const none: CutPlane = [0, 0, 0, 0];
  const boxer = Math.abs(bankAngles[0]) > 1.5;
  const main: CutPlane = !open ? none : boxer ? [0, side, 0, 0] : [0, 0, side, 0];
  if (bankAngles.length === 1) return { main: [main, none], banks: [[main, none]] };
  return {
    main: [main, none],
    banks: bankAngles.map((angle): [CutPlane, CutPlane] => {
      const own = Math.sign(angle);
      const keepSide: CutPlane = [0, 0, -own, 0];
      if (!open) return [keepSide, none];
      if (boxer) return [keepSide, main];
      return [keepSide, own === side ? [0, 0, side, rodLen * Math.sin(Math.abs(angle))] : none];
    }),
  };
}
