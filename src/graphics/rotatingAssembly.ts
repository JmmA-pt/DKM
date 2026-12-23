import { alongX, alongY, arc, convexHull, type Frame, type P2, SolidBuilder } from './solidBuilder';
import type { MeshData } from './webglCore';

/**
 * Procedural crankshaft, conrod and piston geometry for the ICE viewer.
 * Pure functions only: no WebGL and no viewer state. The crank runs along X and a
 * phase of 0 points a crankpin towards +Y, turning towards +Z.
 */

export type MeshDetail = 'hi' | 'lo';

export interface CrankCylinder {
  x: number;
  phase: number;
  /** 0 for inline/VR engines; -1 / +1 for the two banks of V, W and boxer engines. */
  bank: number;
}

export interface CrankLayoutInput {
  cyls: CrankCylinder[];
  cylR: number;
  crankR: number;
  rodLen: number;
  pistonH: number;
  halfLenX: number;
}

export interface CrankSpan {
  x0: number;
  x1: number;
}

export interface CrankPin extends CrankSpan {
  phase: number;
}

/** `phases` holds one crankpin angle for a counterweighted web, two for a thin flying web. */
export interface CrankWeb extends CrankSpan {
  phases: number[];
}

export interface CrankLayout {
  mains: CrankSpan[];
  pins: CrankPin[];
  webs: CrankWeb[];
  rodW: number;
  cwR: number;
  crankR: number;
  halfLenX: number;
}

export const MAIN_R = 0.11;
const PIN_R = 0.078;
const ROD_SIDE_CLEARANCE = 0.008;
const SHAFT_OVERHANG = 0.02;
/** Furthest reach of the big end and its bolts from the crankpin centre. */
export const ROD_SWEEP_R = 0.156;
/** Lowest point of the piston skirt, as a fraction of the piston height. */
export const SKIRT_BOTTOM = 0.43;

export function computeCrankLayout(input: CrankLayoutInput): CrankLayout {
  const { cylR, crankR, rodLen, pistonH, halfLenX } = input;
  const cyls = [...input.cyls].sort((a, b) => a.x - b.x);

  const isPair = (a: CrankCylinder, b: CrankCylinder) => a.bank !== b.bank && b.x - a.x < cylR;
  const samePin = (a: CrankCylinder, b: CrankCylinder) => Math.cos(a.phase - b.phase) > 0.9998;

  let rodW = cylR * 0.48;
  for (let i = 1; i < cyls.length; i++) {
    if (!isPair(cyls[i - 1], cyls[i])) continue;
    const gap = cyls[i].x - cyls[i - 1].x;
    rodW = Math.min(rodW, gap * (samePin(cyls[i - 1], cyls[i]) ? 0.9 : 0.62));
  }
  const pinHalf = rodW / 2 + ROD_SIDE_CLEARANCE;

  // Throws are runs of neighbouring crankpins with no main journal between them
  const throws: CrankPin[][] = [];
  cyls.forEach((c, i) => {
    const prev = cyls[i - 1];
    const pin = { x0: c.x - pinHalf, x1: c.x + pinHalf, phase: c.phase };
    if (!prev || !isPair(prev, c)) {
      throws.push([pin]);
      return;
    }
    const current = throws[throws.length - 1];
    if (samePin(prev, c)) current[current.length - 1].x1 = pin.x1;
    else current.push(pin);
  });

  let webT = cylR * 0.5;
  for (let i = 1; i < throws.length; i++) {
    const prev = throws[i - 1];
    webT = Math.min(webT, (throws[i][0].x0 - prev[prev.length - 1].x1) * 0.27);
  }

  const mains: CrankSpan[] = [];
  const pins: CrankPin[] = [];
  const webs: CrankWeb[] = [];
  let cursor = -halfLenX - SHAFT_OVERHANG;
  for (const run of throws) {
    const first = run[0];
    const last = run[run.length - 1];
    mains.push({ x0: cursor, x1: first.x0 - webT });
    webs.push({ x0: first.x0 - webT, x1: first.x0, phases: [first.phase] });
    run.forEach((pin, i) => {
      if (i > 0) webs.push({ x0: run[i - 1].x1, x1: pin.x0, phases: [run[i - 1].phase, pin.phase] });
      pins.push(pin);
    });
    webs.push({ x0: last.x1, x1: last.x1 + webT, phases: [last.phase] });
    cursor = last.x1 + webT;
  }
  mains.push({ x0: cursor, x1: halfLenX + SHAFT_OVERHANG });

  // Counterweights must clear the oil pan and any piston at bottom dead centre
  const cwR = Math.min(
    crankR * 1.45,
    crankR + 0.085,
    rodLen - crankR - pistonH * SKIRT_BOTTOM - 0.012
  );
  return { mains, pins, webs, rodW, cwR, crankR, halfLenX };
}

const rotate = (pts: P2[], a: number): P2[] =>
  pts.map(([y, z]) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)]);

export const WEB_PIN_R = PIN_R + 0.028;

/** Web outline with the crankpin lobe towards +Y and the counterweight fan opposite. */
function webOutline(crankR: number, cwR: number, detail: MeshDetail): P2[] {
  const k = detail === 'hi' ? 1 : 0.5;
  const hubR = Math.min(MAIN_R + 0.02, cwR - 0.004);
  const tangent = Math.acos((hubR - WEB_PIN_R) / crankR);
  const shoulder = 1.72;
  const back = Math.PI * 2;
  return [
    ...arc(crankR, 0, WEB_PIN_R, -tangent, tangent, 14 * k),
    ...arc(0, 0, hubR, tangent, shoulder, 4 * k),
    ...arc(0, 0, cwR, shoulder + 0.14, back - shoulder - 0.14, 22 * k),
    ...arc(0, 0, hubR, back - shoulder, back - tangent, 4 * k),
  ];
}

export function buildCrankMeshes(
  layout: CrankLayout,
  detail: MeshDetail
): Record<'forged' | 'ground' | 'tungsten' | 'oilHoles', MeshData> {
  const { crankR, cwR, halfLenX } = layout;
  const hi = detail === 'hi';
  const segs = hi ? 24 : 12;
  const forged = new SolidBuilder();
  const ground = new SolidBuilder();
  const tungsten = new SolidBuilder();
  const oilHoles = new SolidBuilder();

  const outline = webOutline(crankR, cwR, detail);
  const slugR = Math.min(0.045, (cwR - MAIN_R) * 0.34);
  const slugDist = cwR - slugR - 0.014;
  for (const web of layout.webs) {
    const chamfer = Math.min(0.012, (web.x1 - web.x0) * 0.2);
    if (web.phases.length === 1) {
      const phase = web.phases[0];
      forged.plate(rotate(outline, phase), web.x0, web.x1, chamfer, [0, 0]);
      for (const side of [-0.42, 0.42]) {
        const a = phase + Math.PI + side;
        const at = alongX(Math.cos(a) * slugDist, Math.sin(a) * slugDist);
        tungsten.cylinder(at, web.x0 - 0.002, web.x1 + 0.002, slugR, hi ? 16 : 8);
      }
    } else {
      const lobes = web.phases.flatMap((phase) =>
        arc(Math.cos(phase) * crankR, Math.sin(phase) * crankR, WEB_PIN_R, 0, Math.PI * 2, segs)
      );
      const hull = convexHull(lobes);
      const mid = web.phases.map((p): P2 => [Math.cos(p) * crankR * 0.5, Math.sin(p) * crankR * 0.5]);
      forged.plate(hull, web.x0, web.x1, chamfer, [mid[0][0] + mid[1][0], mid[0][1] + mid[1][1]]);
    }
  }

  // Journals are sunk slightly into the webs and blend out with a rolled fillet
  const journal = (span: CrankSpan, r: number, y: number, z: number) => {
    const f = 0.008;
    const sink = 0.004;
    const { x0, x1 } = span;
    const fillet: P2[] = hi ? [[0, f], [f * 0.29, f * 0.29], [f, 0]] : [[0, 0]];
    ground.lathe(
      alongX(y, z),
      [
        [x0 - sink, 0],
        [x0 - sink, r + fillet[0][1]],
        ...fillet.map(([t, h]): P2 => [x0 + t, r + h]),
        ...[...fillet].reverse().map(([t, h]): P2 => [x1 - t, r + h]),
        [x1 + sink, r + fillet[0][1]],
        [x1 + sink, 0],
      ],
      segs
    );
  };
  layout.mains.forEach((main, i) => {
    journal(main, MAIN_R, 0, 0);
    if (!hi) return;
    // Oil drillings are shown as dark plugs flush with the journal, not cut into the mesh
    const a = layout.webs.find((w) => w.x0 >= main.x1 - 1e-6)?.phases[0] ?? i;
    const radial: Frame = {
      o: [(main.x0 + main.x1) / 2, 0, 0],
      a: [0, Math.cos(a), Math.sin(a)],
      u: [1, 0, 0],
      v: [0, -Math.sin(a), Math.cos(a)],
    };
    oilHoles.cylinder(radial, -MAIN_R - 0.0015, MAIN_R + 0.0015, 0.016, 12);
  });
  for (const pin of layout.pins)
    journal(pin, PIN_R, Math.cos(pin.phase) * crankR, Math.sin(pin.phase) * crankR);

  // Stepped nose with a key for the damper
  const nose = -halfLenX - 0.24;
  ground.lathe(
    alongX(),
    [
      [nose, 0], [nose, 0.062], [nose + 0.008, 0.07], [-halfLenX - 0.11, 0.07],
      [-halfLenX - 0.104, 0.09], [-halfLenX - 0.012, 0.09], [-halfLenX - 0.012, 0],
    ],
    segs
  );
  ground.box(nose + 0.03, -halfLenX - 0.115, 0.055, 0.084, -0.013, 0.013, 0.002);

  // Bolted flywheel flange
  forged.lathe(
    alongX(),
    [
      [halfLenX + 0.014, 0], [halfLenX + 0.014, 0.164], [halfLenX + 0.02, 0.17],
      [halfLenX + 0.05, 0.17], [halfLenX + 0.05, 0],
    ],
    hi ? 36 : 14
  );
  if (hi) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const at = alongX(Math.cos(a) * 0.143, Math.sin(a) * 0.143);
      ground.cylinder(at, halfLenX + 0.002, halfLenX + 0.018, 0.016, 6);
    }
  }

  return {
    forged: forged.build(),
    ground: ground.build(),
    tungsten: tungsten.build(),
    oilHoles: oilHoles.build(),
  };
}

export interface RodSpec {
  rodLen: number;
  rodW: number;
  cylR: number;
}

/** Conrod with the crankpin at the origin and the small end at +Y. */
export function buildRodMeshes(
  { rodLen, rodW, cylR }: RodSpec,
  detail: MeshDetail
): Record<'body' | 'bronze' | 'bolts', MeshData> {
  const hi = detail === 'hi';
  const segs = hi ? 28 : 12;
  const k = cylR / 0.3;
  const body = new SolidBuilder();
  const half = rodW / 2;
  const boreR = PIN_R + 0.008;
  const bigR = 0.112;

  // Split big end: two half rings with bolt shoulders and a visible parting line
  const steps = hi ? 20 : 8;
  for (const side of [1, -1]) {
    const ring = (radius: (a: number) => number): P2[] =>
      Array.from({ length: steps + 1 }, (_, i): P2 => {
        const a = (i / steps) * Math.PI;
        return [side * (Math.sin(a) * radius(a) + 0.002), Math.cos(a) * radius(a)];
      });
    const shoulder = (a: number) => {
      const t = Math.max(0, 1 - Math.min(a, Math.PI - a) / 0.75);
      return bigR + 0.024 * t * t * (3 - 2 * t);
    };
    body.band(alongX(), ring(shoulder), ring(() => boreR), -half, half);
  }

  const eyeHalf = half * 0.8;
  const eyeR = 0.074 * k;
  const bushR = 0.058 * k;
  body.tube(alongX(rodLen, 0), -eyeHalf, eyeHalf, bushR, eyeR, segs);

  const y0 = 0.09;
  const y1 = rodLen - bushR - 0.004 * k;
  const hx = half * 0.62;
  const stations: Array<[number, number, number]> = [
    [0, 0.078, hx * 1.2],
    [0.09, 0.058, hx * 1.08],
    [0.24, 0.044, hx],
    [0.6, 0.036, hx * 0.94],
    [0.88, 0.036 * k, hx * 0.92],
    [1, 0.044 * k, hx * 0.92],
  ];
  body.iBeam(stations.map(([t, hz, w]) => [y0 + (y1 - y0) * t, hz, w]));

  const bronze = new SolidBuilder()
    .tube(alongX(rodLen, 0), -eyeHalf - 0.002, eyeHalf + 0.002, 0.05 * k, bushR, segs)
    .tube(alongX(), -half - 0.002, half + 0.002, PIN_R + 0.001, boreR, segs);

  const bolts = new SolidBuilder();
  for (const z of [-0.112, 0.112]) {
    bolts.cylinder(alongY(0, z), -0.082, -0.046, 0.019, 6);
    bolts.cylinder(alongY(0, z), -0.05, 0.028, 0.009, hi ? 12 : 6);
  }

  return { body: body.build(), bronze: bronze.build(), bolts: bolts.build() };
}

export interface PistonSpec {
  cylR: number;
  pistonH: number;
  /** Valve pockets in the crown: 4, 2, or 0 for two-strokes. */
  valves: number;
}

/** Piston with the wrist-pin axis at the origin and the crown at +Y. */
export function buildPistonMeshes(
  { cylR, pistonH, valves }: PistonSpec,
  detail: MeshDetail
): Record<'body' | 'coating' | 'ring1' | 'ring2' | 'ring3' | 'pin', MeshData> {
  const hi = detail === 'hi';
  const segs = hi ? 64 : 16;
  const k = cylR / 0.3;
  const R = cylR * 0.88;
  const top = pistonH * 0.5;
  const rimR = R - 0.012 * k;
  const grooveR = R * 0.86;
  const wallR = R * 0.8;
  const deckBottom = pistonH * 0.03;

  const grooves = ([[0.35, 0.07], [0.235, 0.07], [0.115, 0.09]] as P2[]).map(([y, h]) => ({
    y0: (y - h / 2) * pistonH,
    y1: (y + h / 2) * pistonH,
  }));

  const body = new SolidBuilder();
  body.lathe(
    alongY(),
    [
      [pistonH * 0.26, 0],
      [pistonH * 0.26, wallR],
      [deckBottom, wallR],
      [deckBottom, R],
      ...[...grooves].reverse().flatMap(({ y0, y1 }): P2[] => [
        [y0, R], [y0, grooveR], [y1, grooveR], [y1, R],
      ]),
      [top - 0.012 * k, R],
      [top, rimR],
    ],
    segs
  );

  // Shallow dish plus one pocket per valve, matching the valve positions in the viewer
  const pockets: Array<{ x: number; z: number; r: number }> = [];
  if (hi && valves > 0) {
    for (const x of valves === 4 ? [-0.3, 0.3] : [0])
      for (const z of [-0.34, 0.34])
        pockets.push({ x: x * cylR, z: z * cylR, r: cylR * (valves === 4 ? 0.21 : 0.29) });
  }
  const falloff = (d: number, r: number, soft: number) => {
    const t = Math.max(0, Math.min(1, (r - d) / soft + 0.5));
    return t * t * (3 - 2 * t);
  };
  body.crown(rimR, hi ? 30 : 5, segs, (x, z) => {
    const dish = falloff(Math.hypot(x, z), cylR * 0.44, cylR * 0.16) * 0.045;
    let pocket = 0;
    for (const p of pockets)
      pocket = Math.max(pocket, falloff(Math.hypot(x - p.x, z - p.z), p.r, cylR * 0.11) * 0.075);
    return top - Math.max(dish, pocket) * pistonH;
  });

  // Slipper skirt: two thrust panels tied together by the pin-boss walls
  const panel = (rOut: number, rIn: number, spread: number, y0: number, y1: number, into: SolidBuilder) => {
    const n = hi ? 14 : 5;
    for (const mid of [Math.PI / 2, -Math.PI / 2])
      into.band(
        alongY(),
        arc(0, 0, rOut, mid - spread, mid + spread, n),
        arc(0, 0, rIn, mid - spread, mid + spread, n),
        y0,
        y1
      );
  };
  panel(R * 0.99, R * 0.9, 0.86, -pistonH * SKIRT_BOTTOM, pistonH * 0.05, body);
  const bossX = cylR * 0.55;
  const wallZ = Math.sqrt((R * 0.92) ** 2 - bossX ** 2);
  for (const side of [-1, 1]) {
    const t = 0.018 * k;
    body.box(
      side * bossX - t, side * bossX + t,
      -pistonH * 0.24, pistonH * 0.05,
      -wallZ, wallZ,
      0.004 * k
    );
    const inner = side * cylR * 0.36;
    const outer = side * cylR * 0.72;
    body.cylinder(alongX(), Math.min(inner, outer), Math.max(inner, outer), 0.086 * k, hi ? 24 : 10);
  }

  const coating = new SolidBuilder();
  panel(R * 0.996, R * 0.98, 0.66, -pistonH * 0.38, -pistonH * 0.03, coating);

  const ring = ({ y0, y1 }: { y0: number; y1: number }) => {
    const gap = (y1 - y0) * 0.08;
    return new SolidBuilder()
      .tube(alongY(), y0 + gap, y1 - gap, R * 0.88, cylR * 0.905, segs)
      .build();
  };

  return {
    body: body.build(),
    coating: coating.build(),
    ring1: ring(grooves[0]),
    ring2: ring(grooves[1]),
    ring3: ring(grooves[2]),
    pin: new SolidBuilder()
      .tube(alongX(), -cylR * 0.77, cylR * 0.77, 0.027 * k, 0.05 * k, hi ? 24 : 10)
      .build(),
  };
}
