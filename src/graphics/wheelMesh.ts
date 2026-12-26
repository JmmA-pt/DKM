import { type Frame, type P2, type P3, SolidBuilder, triangulate } from './solidBuilder';
import type { MeshData } from './webglCore';
import type { TireCompound, WheelDesign } from '../types/powertrain';

/** Tyre and rim solids. Wheel axis is local +Z, centred on the origin, +Z is the visible face. */

export const WHEEL_UNITS_PER_MM = 3.1 / 2700;

export interface TireMeshInput { outerR: number; rimR: number; halfW: number; compound: TireCompound }
export interface RimMeshInput { rimR: number; halfW: number; design: WheelDesign; faceBackZ: number }

const TAU = Math.PI * 2;
const AXIS: Frame = { o: [0, 0, 0], a: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] };
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const smooth = (t: number) => t * t * (3 - 2 * t);
const polar = (r: number, a: number, z: number): P3 => [r * Math.cos(a), r * Math.sin(a), z];

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (v: P3): P3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * Skins a closed solid through cross-section loops of equal point count. With `cap` (triangle
 * indices into a loop) the two ends are closed, without it the last loop joins the first.
 * Normals are smoothed across creases shallower than ~45°, and turned outwards as a whole.
 */
function loft(b: SolidBuilder, st: P3[][], cap?: number[]): void {
  const n = st[0].length;
  const spans = cap ? st.length - 1 : st.length;
  const at = (j: number, i: number) => st[j % st.length][i % n];
  let volume = 0;
  const addVolume = (p: P3, q: P3, r: P3, side: number) => (volume += side * dot(p, cross(q, r)));
  const faces = range(spans).map((j) =>
    range(n).map((i) => {
      const [p, q, r, s] = [at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)];
      addVolume(p, q, r, 1);
      addVolume(p, r, s, 1);
      return unit(cross(sub(r, p), sub(s, q)));
    })
  );
  const ends = cap ? [[st[0], -1], [st[st.length - 1], 1]] as Array<[P3[], number]> : [];
  for (const [loop, side] of ends) {
    for (let i = 1; i < n - 1; i++) addVolume(loop[0], loop[i], loop[i + 1], side);
  }
  const out = volume < 0 ? -1 : 1;

  const normal = (j: number, i: number, own: P3): P3 => {
    const sum: P3 = [0, 0, 0];
    for (const dj of [-1, 0]) {
      for (const di of [-1, 0]) {
        const row = cap ? faces[j + dj] : faces[(j + dj + spans) % spans];
        const f = row?.[(i + di + n) % n];
        if (f && dot(f, own) > 0.7) for (let k = 0; k < 3; k++) sum[k] += f[k] * out;
      }
    }
    return unit(sum);
  };
  for (let j = 0; j < spans; j++) {
    for (let i = 0; i < n; i++) {
      const own = faces[j][i];
      b.quad(
        [at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)],
        [normal(j, i, own), normal(j, i + 1, own), normal(j + 1, i + 1, own), normal(j + 1, i, own)]
      );
    }
  }
  for (const [loop, side] of ends) {
    const newell: P3 = [0, 0, 0];
    for (let i = 1; i < n - 1; i++) {
      const c = cross(sub(loop[i], loop[0]), sub(loop[i + 1], loop[0]));
      for (let k = 0; k < 3; k++) newell[k] += c[k] * side * out;
    }
    const nrm = unit(newell);
    for (let t = 0; t < cap!.length; t += 3) {
      b.tri([loop[cap![t]], loop[cap![t + 1]], loop[cap![t + 2]]], [nrm, nrm, nrm]);
    }
  }
}

const capOf = (section: P2[]): number[] => {
  const area = section.reduce((s, p, i) => {
    const q = section[(i + 1) % section.length];
    return s + p[0] * q[1] - q[0] * p[1];
  }, 0);
  if (area > 0) return triangulate([section]);
  const last = section.length - 1;
  return triangulate([[...section].reverse()]).map((i) => last - i);
};

// ---------------------------------------------------------------------------- tyre

interface Tread {
  /** Circumferential grooves: centres as fractions of the tread half width. */
  grooves: number[];
  width: number;
  depth: number;
  /** Lateral cuts, 'hi' only: how many, samples per pitch, outer zone start and V slant. */
  cuts?: { pitches: number; samples: number; from: number; slant: number; width: number };
}

const SHOULDER_SIPES = { pitches: 28, samples: 3, from: 0.74, slant: 0.3, width: 0.3 };

const TREADS: Record<TireCompound, Tread> = {
  slick: { grooves: [], width: 0, depth: 0 },
  drag: { grooves: [-0.34, 0.34], width: 0.01, depth: 0.004 },
  semi_slick: {
    grooves: [-0.3, 0.3], width: 0.014, depth: 0.01,
    cuts: { pitches: 14, samples: 5, from: 0.5, slant: 2.2, width: 0.2 },
  },
  sport: {
    grooves: [-0.5, 0, 0.5], width: 0.014, depth: 0.011,
    cuts: { pitches: 22, samples: 4, from: 0.66, slant: 1.4, width: 0.22 },
  },
  touring: { grooves: [-0.62, -0.23, 0.23, 0.62], width: 0.013, depth: 0.01, cuts: SHOULDER_SIPES },
  eco: { grooves: [-0.6, -0.21, 0.21, 0.6], width: 0.01, depth: 0.009, cuts: SHOULDER_SIPES },
  wet: {
    grooves: [-0.66, -0.34, 0, 0.34, 0.66], width: 0.015, depth: 0.014,
    cuts: { pitches: 20, samples: 4, from: 0.08, slant: 2.6, width: 0.24 },
  },
  all_terrain: { grooves: [], width: 0, depth: 0.024 },
};

export function buildTireMesh(i: TireMeshInput, detail: 'hi' | 'lo'): MeshData {
  const { outerR, rimR, halfW, compound } = i;
  const hi = detail === 'hi';
  const b = new SolidBuilder();
  const H = outerR - rimR;
  const tread = TREADS[compound];
  const tw = halfW * 0.8;
  const zr = halfW * 0.86;
  const crown = Math.min(0.008, H * 0.07);
  const depth = Math.min(tread.depth, H * 0.2);
  const blocks = compound === 'all_terrain' && hi;
  const baseDrop = blocks ? depth : 0;
  const topR = (z: number) => outerR - crown * smooth(clamp((Math.abs(z) / tw - 0.45) / 0.55, 0, 1));

  // Right half from tread edge down to the bead, as [z, r]
  const side = (f: number, h: number): P2 => [f, rimR + H * h];
  const rib = zr + (halfW - zr) * 0.5;
  const wall: P2[] = [
    [halfW * 0.9, outerR - crown - H * 0.07 - baseDrop],
    side(halfW * 0.97, 0.76 - (blocks ? 0.08 : 0)),
    side(halfW, 0.55),
    ...(hi ? [side(rib, 0.27), side(rib + (halfW - zr) * 0.45, 0.23), side(rib, 0.19)] : []),
    [zr + 0.001, rimR + Math.min(0.012, H * 0.12)],
    [zr - 0.004, rimR],
  ];

  // Tread from centre to edge, as z positions with their groove depth
  const half: Array<[number, number]> = [];
  const zs = hi ? [0, 0.5, 1] : [0, 0.45, 0.75, 1];
  const grooves = hi ? tread.grooves.map((g) => g * tw) : [];
  const gw = Math.min(tread.width, tw * 0.13);
  for (const f of zs) {
    const z = f * tw;
    if (grooves.every((g) => Math.abs(z - g) > gw * 0.75)) half.push([z, 0]);
  }
  for (const g of grooves) {
    if (g < -1e-9) continue;
    for (const [dz, d] of [[-0.5, 0], [-0.3, 1], [0.3, 1], [0.5, 0]]) {
      if (g + dz * gw >= -1e-9) half.push([Math.max(0, g + dz * gw), d * depth]);
    }
  }
  half.sort((a, c) => a[0] - c[0]);
  const top: P2[] = half.map(([z, d]) => [z, topR(z) - d - baseDrop]);
  const right: P2[] = [...top, ...wall];
  const mirrored = right.filter(([z]) => z > 0).map(([z, r]): P2 => [-z, r]).reverse();
  const profile = [...mirrored, ...right];

  const cuts = hi ? tread.cuts : undefined;
  const samples = cuts?.samples ?? 1;
  const pitches = cuts?.pitches ?? (hi ? (blocks ? 64 : 72) : 28);
  // Sample 1 of each pitch is the cut; samples 0 and 2 are its lips
  const fractions = cuts
    ? [0, cuts.width / 2, cuts.width, ...range(samples - 3).map((k) => cuts.width + ((1 - cuts.width) * (k + 1)) / (samples - 2))]
    : [0];
  const cutDepth = Math.min(0.01, H * 0.14);
  const stations = range(pitches * samples).map((s) => {
    const a = (TAU * (Math.floor(s / samples) + fractions[s % samples])) / pitches;
    return profile.map(([z, r], k): P3 => {
      const isWall = k < mirrored.length - top.length || k >= mirrored.length + top.length + 1;
      const inZone = cuts && s % samples === 1 && !isWall && Math.abs(z) >= cuts.from * tw;
      const twist = cuts ? (cuts.slant * Math.min(Math.abs(z), tw)) / outerR * 0.6 : 0;
      return polar(inZone ? r - cutDepth : r, a + twist, z);
    });
  });
  loft(b, stations);

  if (blocks) addBlocks(b, i, topR, depth);
  return b.build();
}

/** All-terrain lugs: staggered rows of closed prisms standing on the lowered tread base. */
function addBlocks(b: SolidBuilder, i: TireMeshInput, topR: (z: number) => number, depth: number): void {
  const { outerR, rimR, halfW } = i;
  const H = outerR - rimR;
  const tw = halfW * 0.8;
  const base = outerR - depth;
  const shoulder: P2[] = [
    [tw * 0.42, base - 0.004],
    [tw * 0.42, topR(tw * 0.42)],
    [tw * 0.8, topR(tw * 0.8)],
    [tw, topR(tw)],
    [halfW * 0.97, topR(tw) - Math.min(0.02, H * 0.14)],
    [halfW + 0.003, rimR + H * 0.69],
    [halfW * 0.93, rimR + H * 0.66],
    [tw * 0.94, base - depth * 0.6],
  ];
  const centre: P2[] = [
    [-tw * 0.28, base - 0.004],
    [-tw * 0.28, topR(0)],
    [tw * 0.28, topR(0)],
    [tw * 0.28, base - 0.004],
  ];
  const count = 18;
  const pitch = TAU / count;
  const rows: Array<[P2[], number, number]> = [
    [shoulder, 0, 0],
    [shoulder.map(([z, r]): P2 => [-z, r]), 0.5, 0],
    [centre, 0.25, 0.35],
  ];
  for (const [section, offset, skew] of rows) {
    const cap = capOf(section);
    for (let k = 0; k < count; k++) {
      const a0 = (k + offset) * pitch;
      loft(
        b,
        [0, 0.31, 0.62].map((f) =>
          section.map(([z, r]) => polar(r, a0 + f * pitch + (skew * z) / outerR, z))
        ),
        cap
      );
    }
  }
}

// ---------------------------------------------------------------------------- rim

interface Face {
  b: SolidBuilder;
  hi: boolean;
  rimR: number;
  hubR: number;
  /** Spoke thickness, limited by the room in front of the caliper. */
  T: number;
  front: (r: number) => number;
  back: (r: number) => number;
}

/** A straight tapered spoke from hub angle `from` to rim angle `to`; width follows t = 0 (hub) .. 1 (tip). */
function spoke(
  f: Face,
  from: number,
  to: number,
  width: (t: number) => number,
  opts: { base?: number; tip?: number; groove?: number; lift?: number } = {}
): void {
  const r0 = opts.base ?? f.hubR * 0.7;
  const tip = opts.tip ?? f.rimR - 0.005;
  const steps = f.hi ? 6 : 2;
  const groove = f.hi ? opts.groove ?? 0 : 0;
  const lift = opts.lift ?? 0;
  const [a, c] = [polar(r0, from, 0), polar(tip, to, 0)];
  const [dx, dy] = [c[0] - a[0], c[1] - a[1]];
  const length = Math.hypot(dx, dy);
  const centre = (t: number): P2 => [a[0] + dx * t, a[1] + dy * t];
  const section = (t: number): P2[] => {
    const r = Math.hypot(...centre(t));
    const h = width(t) / 2;
    const zf = f.front(r) - lift;
    const zb = f.back(r);
    const th = zf - zb;
    if (!f.hi) return [[-h, zb], [h, zb], [h, zf], [-h, zf]];
    const bev = Math.min(h * 0.35, th * 0.35);
    const g = groove * th;
    return [
      [-h, zb], [h, zb], [h, zf - bev], [h - bev, zf],
      ...(groove ? [[h * 0.34, zf], [h * 0.18, zf - g], [-h * 0.18, zf - g], [-h * 0.34, zf]] as P2[] : []),
      [-h + bev, zf], [-h, zf - bev],
    ];
  };
  const stations = range(steps + 1).map((k) => {
    const [x, y] = centre(k / steps);
    return section(k / steps).map(([u, z]): P3 => {
      const [px, py] = [x - (u * dy) / length, y + (u * dx) / length];
      // Wide tips are pulled back so their corners stay buried in the barrel wall
      const pull = Math.min(1, (f.rimR - 0.002) / Math.hypot(px, py));
      return [px * pull, py * pull, z];
    });
  });
  loft(f.b, stations, capOf(section(0.5)));
}

/** A lathed annular disc following the face surfaces. */
function ring(f: Face, r0: number, r1: number, segs: number): void {
  const rs = range(f.hi ? 4 : 3).map((k) => r0 + ((r1 - r0) * k) / (f.hi ? 3 : 2));
  f.b.lathe(
    AXIS,
    [...[...rs].reverse().map((r): P2 => [f.front(r), r]), ...rs.map((r): P2 => [f.back(r), r])],
    segs,
    true
  );
}

/**
 * A disc from hub to barrel pierced by `count` openings between r0 and r1: two full rings and,
 * in between, the webs. `open(t)` is each opening's half angle and `twist(t)` its lean.
 */
function pierced(
  f: Face,
  count: number,
  r0: number,
  r1: number,
  open: (t: number) => number,
  twist: (t: number) => number = () => 0
): void {
  // Few openings leave wide webs, which need more facets to look round
  const few = count < 8;
  const na = f.hi ? (count > 12 ? 3 : few ? 8 : 4) : few ? 3 : 1;
  const steps = f.hi ? (few ? 10 : 8) : 2;
  const pitch = TAU / count;
  ring(f, f.hubR * 0.7, r0, count * na);
  ring(f, r1, f.rimR - 0.004, count * na);
  const cap: number[] = [];
  for (let k = 0; k < na; k++) {
    const last = 2 * na + 1;
    cap.push(k, k + 1, last - k - 1, k, last - k - 1, last - k);
  }
  for (let w = 0; w < count; w++) {
    const stations = range(steps + 1).map((s) => {
      // Cosine spacing keeps round openings round at their ends
      const t = (1 - Math.cos((Math.PI * s) / steps)) / 2;
      const r = r0 + (r1 - r0) * t;
      const h = s === 0 || s === steps ? 0 : open(t);
      const a0 = w * pitch + twist(t) + h;
      const span = pitch - 2 * h;
      const angles = range(na + 1).map((k) => a0 + (span * k) / na);
      return [
        ...angles.map((a) => polar(r, a, f.back(r))),
        ...[...angles].reverse().map((a) => polar(r, a, f.front(r))),
      ];
    });
    loft(f.b, stations, cap);
  }
}

/** Hex heads on a circle, standing on z0. */
function hexes(b: SolidBuilder, count: number, pcd: number, r: number, z0: number, z1: number, phase = 0): void {
  for (let k = 0; k < count; k++) {
    const [x, y] = polar(pcd, phase + (TAU * k) / count, 0);
    b.cylinder({ ...AXIS, o: [x, y, 0] }, z0, z1, r, 6);
  }
}

/** Designs with a stepped lip in front of the face, and those among them whose lip is always polished. */
const STEPPED: WheelDesign[] = ['mesh', 'fuchs', 'f40', 'bbs_rs'];
export const POLISHED_LIP: WheelDesign[] = ['fuchs', 'bbs_rs'];

/** The whole rim, or just its barrel with the lip / its face, to paint them apart. */
export function buildRimMesh(i: RimMeshInput, detail: 'hi' | 'lo', part?: 'lip' | 'face'): MeshData {
  const { rimR, halfW, design, faceBackZ } = i;
  const hi = detail === 'hi';
  const b = new SolidBuilder();
  const zr = halfW * 0.86;
  const depth = zr - faceBackZ;
  const lipIn = rimR - 0.01;
  // Stepped lip, only as deep as the face room allows
  const step = !STEPPED.includes(design)
    ? 0
    : design === 'mesh' ? clamp(depth - 0.009, 0, 0.016) : clamp(Math.min(depth * 0.5, depth - 0.009), 0, 0.034);

  const barrel: P2[] = [
    [-zr, rimR + 0.012],
    ...(hi ? [[-zr + 0.012, rimR + 0.012]] as P2[] : []),
    [-zr + 0.016, rimR - 0.001],
    [zr - 0.016, rimR - 0.001],
    ...(hi ? [[zr - 0.012, rimR + 0.012]] as P2[] : []),
    [zr, rimR + 0.012],
    ...(step > 0.004
      ? ([
          [zr, rimR - 0.006], [zr - step, rimR - 0.008], [zr - step, rimR - 0.027],
          [zr - step - 0.008, rimR - 0.027], [zr - step - 0.008, lipIn],
        ] as P2[])
      : ([[zr, rimR - 0.006], [zr - 0.004, lipIn]] as P2[])),
    [-zr, lipIn],
  ];
  if (part !== 'face') b.lathe(AXIS, barrel, hi ? 60 : 28, true);
  if (part === 'lip') return b.build();

  const hubR = 0.064 * Math.sqrt(rimR / 0.25);
  const zTip = zr - step - (step > 0.004 ? 0.002 : Math.min(0.008, depth * 0.2));
  const T = clamp(zTip - faceBackZ, 0.006, design === 'steel_holes' || design === 'aero_cover' ? 0.012 : 0.03);
  const flat = design === 'aero_cover' || design === 'wire' || design === 'oz_rally';
  const concave = flat ? 0 : clamp(zTip - T - faceBackZ, 0, 0.045);
  const zHub = zTip - concave;
  const dish = (r: number) => {
    const t = clamp((r - hubR) / (lipIn - hubR), 0, 1);
    // Pressed steel rises early, holds a ridge for the holes and dips into the barrel
    if (design === 'steel_holes') {
      return zHub + concave * (smooth(clamp(t / 0.3, 0, 1)) - 0.5 * smooth(clamp((t - 0.8) / 0.2, 0, 1)));
    }
    return zHub + concave * t;
  };
  const f: Face = {
    b, hi, rimR, hubR, T,
    front: dish,
    back: (r) => Math.max(faceBackZ, dish(r) - T),
  };
  const s = rimR / 0.25;
  // Where the spokes end inside the flange of a stepped lip
  const flangeR = step > 0.004 ? rimR - 0.019 : undefined;

  if (design === 'five_spoke') {
    for (let k = 0; k < 5; k++) {
      const a = Math.PI / 2 + (TAU * k) / 5;
      spoke(f, a, a, (t) => s * (0.092 - 0.042 * t + 0.022 * t ** 4), { groove: 0.35 });
    }
  } else if (design === 'multi_spoke') {
    for (let k = 0; k < 10; k++) {
      const pair = Math.PI / 2 + (TAU * Math.floor(k / 2)) / 5;
      const dir = k % 2 ? 1 : -1;
      spoke(f, pair + dir * 0.13, pair + dir * 0.19, (t) => s * (0.029 - 0.009 * t));
    }
  } else if (design === 'mesh') {
    for (let k = 0; k < 20; k++) {
      const dir = k % 2 ? 1 : -1;
      const a = (TAU * Math.floor(k / 2)) / 10;
      spoke(f, a, a + dir * 0.55, (t) => s * (0.019 - 0.004 * t), {
        tip: flangeR,
        lift: dir > 0 ? Math.min(0.003, T * 0.25) : 0,
      });
    }
  } else if (design === 'steel_holes') {
    const rc = hubR + (lipIn - hubR) * 0.56;
    const a = Math.min((lipIn - hubR) * 0.24, rc * Math.sin(Math.PI / 10) * 0.72);
    pierced(f, 10, rc - a, rc + a, (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * (a / rc));
  } else if (design === 'aero_cover' && !hi) {
    // Slots are invisible at low detail and would blow the budget
    ring(f, hubR * 0.7, rimR - 0.004, 28);
  } else if (design === 'aero_cover') {
    pierced(
      f, 18, hubR * 1.25, rimR * 0.86,
      (t) => 0.055 * Math.sqrt(Math.sin(Math.PI * t)),
      (t) => (TAU / 18) * 1.25 * t * t
    );
  } else if (design === 'fuchs') {
    for (let k = 0; k < 5; k++) {
      const a = Math.PI / 2 + (TAU * k) / 5;
      spoke(f, a, a, (t) => s * (0.05 + 0.085 * Math.sin(Math.PI * 0.62 * t)), { tip: flangeR });
    }
  } else if (design === 'montecarlo') {
    for (let k = 0; k < 20; k++) {
      const a = (TAU * k) / 20;
      spoke(f, a, a, (t) => s * (0.013 + 0.004 * t), { lift: Math.min(0.002, T * 0.25) });
    }
    if (hi) {
      ring(f, hubR * 0.9, hubR * 1.45, 40);
      ring(f, rimR * 0.68, rimR * 0.73, 60);
    }
  } else if (design === 'f40') {
    for (let k = 0; k < 5; k++) {
      const a = Math.PI / 2 + (TAU * k) / 5;
      spoke(f, a, a, (t) => s * (0.158 - 0.055 * t), { tip: flangeR });
    }
  } else if (design === 'teledial') {
    const rc = (hubR + lipIn) / 2;
    const a = (lipIn - hubR) * 0.4;
    pierced(f, 5, rc - a, rc + a, (t) => {
      const r = rc + a * (2 * t - 1);
      return Math.acos(Math.min(1, (r * r + rc * rc - a * a) / (2 * r * rc)));
    });
  } else if (design === 'bbs_rs') {
    // Every spoke leans one and a half pitches, so they cross twice and meet in V's at the rim
    const n = hi ? 20 : 10;
    for (let k = 0; k < 2 * n; k++) {
      const dir = k % 2 ? 1 : -1;
      const a = (TAU * Math.floor(k / 2)) / n;
      spoke(f, a, a + (dir * 1.5 * TAU) / n, () => s * 0.013, {
        base: hi ? hubR * 1.35 : undefined,
        tip: flangeR,
        lift: Math.min(0.002, T * 0.25) * (dir > 0 ? 2 : 1),
      });
    }
    if (hi) ring(f, hubR * 0.9, hubR * 1.5, 40);
  } else if (design === 'minilite') {
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + (TAU * k) / 8;
      spoke(f, a, a, (t) => s * (0.036 + 0.03 * Math.sin(Math.PI * 0.8 * t) + 0.02 * t ** 6));
    }
    if (hi) ring(f, rimR * 0.87, rimR - 0.004, 60);
  } else if (design === 'te37') {
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 2 + (TAU * k) / 6;
      spoke(f, a, a, (t) => s * (0.066 - 0.022 * t + 0.03 * t ** 6));
    }
  } else if (design === 'wire') {
    // Two layers of thin wires, laced both ways
    const n = hi ? 24 : 10;
    const wire = 0.0055;
    for (const drop of [0, Math.max(0, T - wire)]) {
      const row: Face = { ...f, front: (r) => dish(r) - drop, back: (r) => dish(r) - drop - wire };
      for (let k = 0; k < n; k++) {
        const a = (TAU * (k + (drop ? 0.5 : 0))) / n;
        spoke(row, a, a + (drop ? -0.5 : 0.5), () => wire);
      }
    }
  } else if (design === 'oz_ultraleggera') {
    for (let k = 0; k < 12; k++) {
      const pair = Math.PI / 2 + (TAU * Math.floor(k / 2)) / 6;
      const dir = k % 2 ? 1 : -1;
      spoke(f, pair + dir * 0.16, pair + dir * 0.19, (t) => s * (0.026 - 0.014 * Math.sin(Math.PI * 0.6 * t)));
    }
  } else if (design === 'oz_superturismo') {
    for (let k = 0; k < 15; k++) {
      const a = Math.PI / 2 + (TAU * k) / 15;
      spoke(f, a, a, (t) => s * (0.024 - 0.012 * t + 0.01 * t ** 6), { lift: Math.min(0.002, T * 0.25) });
    }
    if (hi) ring(f, hubR * 0.9, hubR * 1.4, 45);
  } else if (design === 'oz_rally') {
    // Short spokes that overlap the edge of a big flat disc
    ring(f, hubR * 0.9, rimR * 0.62, hi ? 60 : 15);
    for (let k = 0; k < 15; k++) {
      const a = Math.PI / 2 + (TAU * k) / 15;
      spoke(f, a, a, (t) => s * (0.026 + 0.006 * t), { base: rimR * 0.52, lift: -0.003 });
    }
  } else {
    // beadlock: stubby spokes and a bolted ring clamping the outer bead
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + (TAU * k) / 8;
      spoke(f, a, a, (t) => s * (0.056 - 0.014 * Math.sin(Math.PI * t)), { groove: 0.3 });
    }
    b.tube(AXIS, zr - 0.006, zr + 0.003, rimR - 0.024, rimR + 0.011, hi ? 60 : 28);
    if (hi) hexes(b, 20, rimR - 0.008, 0.0085, zr + 0.002, zr + 0.012);
  }

  if (hi && step > 0.004 && design !== 'fuchs') {
    hexes(b, design === 'mesh' ? 24 : 30, rimR - 0.0175, 0.005, zr - step - 0.001, zr - step + 0.006, TAU / 48);
  }

  const zPad = zHub + 0.004;
  const zBack = f.back(0);
  if (design === 'aero_cover') {
    // The cover hides the lugs: just a flush centre badge
    b.cylinder(AXIS, zBack, zHub + 0.001, hubR * 0.9, hi ? 36 : 18);
    b.cylinder(AXIS, zHub, zHub + 0.007, hubR * 0.45, hi ? 24 : 12);
    return b.build();
  }
  b.cylinder(AXIS, zBack, zPad, hubR, hi ? 32 : 20);
  if (design === 'f40' || design === 'wire') {
    // Centre lock: one big nut, with ears on the wire wheel
    const h = Math.min(0.016, halfW + 0.003 - zPad);
    b.cylinder(AXIS, zPad - 0.002, zPad + h * 0.75, hubR * 0.52, design === 'f40' ? 6 : 16);
    b.cylinder(AXIS, zPad + h * 0.6, zPad + h, hubR * 0.3, 12);
    if (design === 'wire') {
      b.box(-hubR * 1.05, hubR * 1.05, -hubR * 0.17, hubR * 0.17, zPad + h * 0.06, zPad + h * 0.6, 0.001);
    }
    return b.build();
  }
  const capR = hubR * (design === 'steel_holes' ? 0.46 : 0.38);
  b.lathe(
    AXIS,
    [[zPad - 0.002, 0], [zPad - 0.002, capR], [zPad + 0.009, capR], [zPad + 0.012, capR * 0.7], [zPad + 0.012, 0]],
    hi ? 24 : 10
  );
  if (hi) hexes(b, 5, hubR * 0.7, hubR * 0.13, zPad - 0.001, zPad + 0.009, design === 'fuchs' ? -Math.PI / 2 : Math.PI / 2);
  return b.build();
}
