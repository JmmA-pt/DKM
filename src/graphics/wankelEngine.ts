import { computeUnitFireAngles } from '../physics/icePhysics';
import type { MeshDetail } from './rotatingAssembly';
import { alongX, type Frame, type P2, SolidBuilder, unit2 } from './solidBuilder';
import type { MeshData } from './webglCore';

/**
 * Procedural Wankel rotary engine geometry (housing, trochoid liner, coolant jacket,
 * end/intermediate irons, side ports, stationary phasing gears, eccentric shaft,
 * triangular rotor with combustion recesses, internal ring gear, apex/corner/side seals,
 * tie-bolts, and perpendicular leading/trailing spark plugs).
 *
 * Pure geometry module (no WebGL / DOM). Eccentric shaft runs along X; the cross-section
 * is the (Y, Z) plane with angle 0 pointing towards +Y and turning towards +Z.
 *
 * Proportions follow the Mazda 13B: 105 mm generating radius, 15 mm eccentricity, 80 mm
 * housings, 43 / 74 mm journals, 34 / 51 tooth gears and 18 tension bolts. The iron width and
 * the casting outline are estimated from photographs of dismantled engines.
 */

export interface WankelInput {
  nRotors: number;
  wScale: number;
  porting: string;
  portCount: number;
  sealType: string;
}

export interface WankelAnchor {
  y: number;
  z: number;
  ny: number;
  nz: number;
  theta: number;
}

export interface WankelSpan {
  x0: number;
  x1: number;
}

export interface WankelRotorSpec {
  index: number;
  x: number;
  phase: number;
}

export interface WankelLayout {
  nRotors: number;
  wScale: number;
  /** Model units per real millimetre. */
  mm: number;
  /** Generating radius of the epitrochoid (equals rotor circumradius to apex center). */
  R: number;
  /** Eccentricity (Mazda 13B: R / e = 7). */
  e: number;
  /** Inner working wall offset from generating radius (small clearance for apex seal). */
  housingW: number;
  ironW: number;
  pitchX: number;
  stackW: number;
  halfLenX: number;
  /** Outer perimeter wall thickness beyond the epitrochoid inner working surface. */
  wallT: number;
  mainR: number;
  eccR: number;
  /** Stationary external gear (fixed to iron) and rotor internal ring gear (exact 2:3 ratio). */
  statGearTeeth: number;
  rotGearTeeth: number;
  statPitchR: number;
  rotPitchR: number;
  rotorW: number;
  rotorFlankBulge: number;
  rotorRecessDepth: number;
  sealThickness: number;
  sealRadialH: number;
  sumpY: number;
  /** Water pump axis (y, z) on the front cover. */
  pump: P2;
  porting: string;
  portCount: number;
  sealType: string;
  isPeripheralPort: boolean;
  isSixPort: boolean;
  rotors: WankelRotorSpec[];
  irons: WankelSpan[];
  /** Tension tie-bolt positions (y, z) around the outer epitrochoid flange. */
  bolts: P2[];
  boltHoleR: number;
  /** Coolant jacket angular arcs strictly between tension bolts and port/plug bosses. */
  jacketArcs: Array<[number, number]>;
  leadingPlug: WankelAnchor;
  trailingPlug: WankelAnchor;
  exhaustPort: WankelAnchor;
  intakePort: WankelAnchor;
}

const GAP = 0.002;
const STAT_TEETH = 34;
const ROT_TEETH = 51;
const GEAR_MODULE_SCALE = 4 / STAT_TEETH; // so stat pitch = 2e and rotor pitch = 3e
/** Draws rotaries at the same size per millimetre as the piston engines (86 mm bore = 0.6). */
const TRUE_SCALE = (105 * 0.6) / 86 / 0.96;

/** Casting outline outside the oval, in mm: spark plug wall, mounting feet and flat pan rail. */
const CASE_MM: P2[] = [
  [103, 88], [103, 127], [-95, 125], [-150, 153], [-157, 153],
  [-157, -157], [-140, -157], [-60, -120],
];
/** Triangular lightening windows between the oval and the feet, in mm. */
const WINDOWS_MM: P2[][] = [
  [[-106, 110], [-147, 143], [-147, 88]],
  [[-100, -113], [-146, -88], [-146, -147]],
];

/** Exact Wankel epitrochoid point in (y, z) for generating radius R and eccentricity e. */
export function epitrochoidPoint(theta: number, R: number, e: number): P2 {
  return [
    R * Math.cos(theta) + e * Math.cos(3 * theta),
    R * Math.sin(theta) + e * Math.sin(3 * theta),
  ];
}

/** Outward unit normal of the epitrochoid in (y, z) at parameter theta. */
export function epitrochoidNormal(theta: number, R: number, e: number): P2 {
  const dy = -R * Math.sin(theta) - 3 * e * Math.sin(3 * theta);
  const dz = R * Math.cos(theta) + 3 * e * Math.cos(3 * theta);
  // Rotating tangent (dy, dz) clockwise by 90 deg yields outward normal (dz, -dy)
  return unit2(dz, -dy);
}

/** Exact parallel offset point outside the epitrochoid at normal distance `offset`. */
export function epitrochoidOffset(theta: number, R: number, e: number, offset: number): P2 {
  const [y, z] = epitrochoidPoint(theta, R, e);
  const [ny, nz] = epitrochoidNormal(theta, R, e);
  return [y + ny * offset, z + nz * offset];
}

/** Closed CCW ring around the epitrochoid offset by `offset`. */
function epitrochoidRing(R: number, e: number, offset: number, segs: number): P2[] {
  return Array.from({ length: segs }, (_, i) =>
    epitrochoidOffset((i / segs) * Math.PI * 2, R, e, offset)
  );
}

/** Anchor descriptor on the epitrochoid inner working surface at angle `theta`. */
function makeAnchor(theta: number, R: number, e: number, wallOffset = 0): WankelAnchor {
  const [y, z] = epitrochoidOffset(theta, R, e, wallOffset);
  const [ny, nz] = epitrochoidNormal(theta, R, e);
  return { y, z, ny, nz, theta };
}

/** Point on flank `k` at `u` (0..1 between its apexes): an arc through both, `flankBulge` high. */
function flankPoint(rotorR: number, flankBulge: number, k: number, u: number, inset = 0): P2 {
  const half = rotorR * Math.sin(Math.PI / 3);
  const arcR = (half * half + flankBulge * flankBulge) / (2 * flankBulge);
  const w = (2 * u - 1) * half;
  const out = rotorR * 0.5 + flankBulge - arcR + Math.sqrt(arcR * arcR - w * w) - inset;
  const mid = ((k + 0.5) / 3) * Math.PI * 2;
  return [
    Math.cos(mid) * out - Math.sin(mid) * w,
    Math.sin(mid) * out + Math.cos(mid) * w,
  ];
}

/**
 * Closed rotor flank curve in local (y, z) frame with apexes at 0, 2π/3, 4π/3.
 * `dent` sinks the middle of each flank, for the combustion recess.
 */
export function wankelRotorOutline(
  rotorR: number,
  flankBulge: number,
  perSide: number,
  tipChamfer = 0.015,
  dent: (u: number) => number = () => 0
): P2[] {
  const pts: P2[] = [];
  for (let k = 0; k < 3; k++) {
    for (let s = 0; s < perSide; s++) {
      const u = s / perSide;
      const [y, z] = flankPoint(rotorR, flankBulge, k, u, dent(u));
      // Slightly blunted apex shoulders match real machined rotor seal lands
      const keep = s === 0 ? 1 - tipChamfer : 1;
      pts.push([y * keep, z * keep]);
    }
  }
  return pts;
}

/** Distance along the wall at `offset` outside the epitrochoid, from the plug-side waist (θ = π/2). */
function wallArc(R: number, e: number, offset: number) {
  const N = 720;
  const start = Math.PI * 0.5;
  const at = [0];
  let prev = epitrochoidOffset(start, R, e, offset);
  for (let i = 1; i <= N; i++) {
    const p = epitrochoidOffset(start + (i / N) * Math.PI * 2, R, e, offset);
    at.push(at[i - 1] + Math.hypot(p[0] - prev[0], p[1] - prev[1]));
    prev = p;
  }
  const total = at[N];
  return {
    total,
    distance(theta: number): number {
      const f = (((theta - start) / (Math.PI * 2)) % 1 + 1) % 1 * N;
      const i = Math.min(N - 1, Math.floor(f));
      return at[i] + (at[i + 1] - at[i]) * (f - i);
    },
    theta(s: number): number {
      const turns = Math.floor(s / total);
      const r = s - turns * total;
      const i = Math.min(N - 1, Math.max(0, at.findIndex((d) => d > r) - 1));
      return start + (turns + (i + (r - at[i]) / (at[i + 1] - at[i])) / N) * Math.PI * 2;
    },
  };
}

/** Outer casting outline shared by housings and irons: the oval wall joined to `CASE_MM`. */
function caseOutline({ R, e, wallT, mm }: WankelLayout, inset: number, segs: number): P2[] {
  const TAU = Math.PI * 2;
  const angle = ([y, z]: P2) => (Math.atan2(z, y) + TAU) % TAU;
  const corners = CASE_MM.map(([y, z]): P2 => [y * mm, z * mm]);
  const at = corners.map(angle);
  const oval = epitrochoidRing(R, e, wallT, 360);
  const ovalAt = oval.map(angle);
  const hit = (p: P2, q: P2, a: number) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return (p[0] * q[1] - p[1] * q[0]) / (c * (q[1] - p[1]) - s * (q[0] - p[0]));
  };
  const free = Array.from({ length: segs }, (_, i) => (i / segs) * TAU).filter((a) =>
    at.every((c) => Math.abs(a - c) > 0.02)
  );
  return [...free, ...at].sort((a, b) => a - b).map((a) => {
    const i = (ovalAt.findIndex((o, k) => k > 0 && o > a) + 360) % 360 || 359;
    let r = i === 359 ? Math.hypot(...oval[359]) : hit(oval[i - 1], oval[i], a);
    const j = at.findIndex((c, k) => k > 0 && a >= at[k - 1] - 1e-9 && a <= c + 1e-9);
    if (j > 0) r = Math.max(r, hit(corners[j - 1], corners[j], a));
    return [Math.cos(a) * (r - inset), Math.sin(a) * (r - inset)];
  });
}

const caseWindows = (mm: number): P2[][] =>
  WINDOWS_MM.map((w) => w.map(([y, z]): P2 => [y * mm, z * mm]));

/** Computes complete geometric layout for a 1–4 rotor Wankel engine. */
export function computeWankelLayout(input: WankelInput): WankelLayout {
  const nRotors = Math.max(1, Math.min(4, Math.round(input.nRotors || 2)));
  const wScale = Math.max(0.75, Math.min(1.26, input.wScale || 1)) * TRUE_SCALE;
  const R = 0.96 * wScale;
  const mm = R / 105;
  const e = 15 * mm;
  const housingW = 80 * mm;
  const ironW = 45 * mm;
  const pitchX = housingW + ironW;
  const stackW = nRotors * pitchX + ironW;
  const halfLenX = stackW * 0.5 + 0.1;
  const wallT = 30 * mm;
  const mainR = 21.5 * mm;
  const eccR = 37 * mm;

  const isPeripheralPort = input.porting === 'Peripheral Port';
  const isSixPort = input.portCount === 6;

  // Match Mazda 13B phase layout; spark plugs sit symmetrically around +Z minor waist (θ = π/2)
  const leadingPlug = makeAnchor(Math.PI * 0.5 + 0.35, R, e, 0);
  const trailingPlug = makeAnchor(Math.PI * 0.5 - 0.38, R, e, 0);
  // Exhaust port sits on the lower -Z lobe; peripheral intake sits on the upper -Z lobe
  const exhaustPort = makeAnchor(-Math.PI * 0.5 - 0.68, R, e, 0);
  const intakePort = makeAnchor(-Math.PI * 0.5 + 0.44, R, e, 0);

  const phases = computeUnitFireAngles('WANKEL', nRotors, true).map((ang) => -ang);
  const startRx = -((nRotors - 1) * pitchX) * 0.5;
  const rotors: WankelRotorSpec[] = Array.from({ length: nRotors }, (_, i) => ({
    index: i,
    x: startRx + i * pitchX,
    phase: phases[i],
  }));

  const irons: WankelSpan[] = Array.from({ length: nRotors + 1 }, (_, i) => {
    const cx = startRx - pitchX * 0.5 + i * pitchX;
    return { x0: cx - ironW * 0.5, x1: cx + ironW * 0.5 };
  });

  // Tension bolts evenly spread along the wall, moved clear of spark plugs and ports
  const boltOffset = 17 * mm;
  const boltHoleR = 5.3 * mm;
  const wall = wallArc(R, e, boltOffset);
  const obstacles = [
    { theta: leadingPlug.theta, half: 12 * mm },
    { theta: trailingPlug.theta, half: 12 * mm },
    { theta: exhaustPort.theta, half: 26 * mm },
    ...(isPeripheralPort ? [{ theta: intakePort.theta, half: 26 * mm }] : []),
  ].map((o) => ({ s: wall.distance(o.theta), half: o.half }));
  const apart = (a: number, b: number) =>
    ((((a - b) / wall.total + 0.5) % 1 + 1) % 1 - 0.5) * wall.total;
  const boltAt = Array.from({ length: 18 }, (_, i) => {
    let s = (i / 18) * wall.total;
    for (const o of obstacles) {
      const d = apart(s, o.s);
      const clear = o.half + boltHoleR + mm;
      if (Math.abs(d) < clear) s = o.s + (d >= 0 ? clear : -clear);
    }
    return s;
  }).sort((a, b) => a - b);
  const bolts = boltAt.map((s) => epitrochoidOffset(wall.theta(s), R, e, boltOffset));

  // Coolant passages fill the wall between neighbouring bolts, except across plugs and ports
  const jacketArcs: Array<[number, number]> = [];
  boltAt.forEach((s, i) => {
    const s0 = s + 9.5 * mm;
    const s1 = (boltAt[i + 1] ?? boltAt[0] + wall.total) - 9.5 * mm;
    const half = (s1 - s0) * 0.5;
    if (half < 4 * mm) return;
    if (obstacles.some((o) => Math.abs(apart(s0 + half, o.s)) < half + o.half)) return;
    jacketArcs.push([wall.theta(s0), wall.theta(s1)]);
  });

  const sealThickness =
    input.sealType === 'Aço Nitretado 3mm'
      ? 0.036 * wScale
      : input.sealType === 'Cerâmica Carbono'
        ? 0.026 * wScale
        : 0.024 * wScale;

  // The housing waist comes within R - 2e = 0.714 R of the rotor centre; the chord sits at 0.5 R
  const rotorFlankBulge = 0.2 * R;
  const rotorRecessDepth = 6.5 * mm;

  return {
    nRotors,
    wScale,
    mm,
    R,
    e,
    housingW,
    ironW,
    pitchX,
    stackW,
    halfLenX,
    wallT,
    mainR,
    eccR,
    statGearTeeth: STAT_TEETH,
    rotGearTeeth: ROT_TEETH,
    statPitchR: 2 * e,
    rotPitchR: 3 * e,
    rotorW: housingW * 0.965,
    rotorFlankBulge,
    rotorRecessDepth,
    sealThickness,
    sealRadialH: 0.056 * wScale,
    sumpY: CASE_MM[4][0] * mm,
    pump: [82 * mm, 22 * mm],
    porting: input.porting,
    portCount: input.portCount,
    sealType: input.sealType,
    isPeripheralPort,
    isSixPort,
    rotors,
    irons,
    bolts,
    boltHoleR,
    jacketArcs,
    leadingPlug,
    trailingPlug,
    exhaustPort,
    intakePort,
  };
}

/** Frame centered along X with local +u pointing along `(ny, nz)` in the YZ plane. */
function radialFrame(x: number, y: number, z: number, ny: number, nz: number): Frame {
  const [ay, az] = unit2(ny, nz);
  return {
    o: [x, y, z],
    a: [0, ay, az],
    u: [1, 0, 0],
    v: [0, -az, ay],
  };
}

/** External spur gear outline in (y, z) with tooth peaks at `angleOffset + k * 2π/teeth`. */
function externalGearOutline(
  teeth: number,
  pitchR: number,
  addendum: number,
  dedendum: number,
  angleOffset = 0
): P2[] {
  const pts: P2[] = [];
  const rOut = pitchR + addendum;
  const rRoot = pitchR - dedendum;
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const base = angleOffset + i * step;
    const angles: Array<[number, number]> = [
      [base - step * 0.34, rRoot],
      [base - step * 0.16, rOut],
      [base + step * 0.16, rOut],
      [base + step * 0.34, rRoot],
    ];
    for (const [a, r] of angles) pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

/** Internal ring gear hole outline (clockwise in (y, z) before prism flip). */
function internalGearHole(
  teeth: number,
  pitchR: number,
  addendum: number,
  dedendum: number,
  angleOffset = 0
): P2[] {
  const pts: P2[] = [];
  const rTip = pitchR - addendum;
  const rRoot = pitchR + dedendum;
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const base = angleOffset + i * step;
    const angles: Array<[number, number]> = [
      [base - step * 0.34, rRoot],
      [base - step * 0.16, rTip],
      [base + step * 0.16, rTip],
      [base + step * 0.34, rRoot],
    ];
    for (const [a, r] of angles) pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

/** Rounded polygon for a bolt hole in (y, z). */
function circleHole([cy, cz]: P2, r: number, segs: number): P2[] {
  return Array.from({ length: segs }, (_, i) => {
    const a = (i / segs) * Math.PI * 2;
    return [cy + Math.cos(a) * r, cz + Math.sin(a) * r];
  });
}

/** Closed arc band in (y, z) along the epitrochoid between [a0, a1] at wall offsets [rIn, rOut]. */
function jacketBandOutline(
  R: number,
  e: number,
  a0: number,
  a1: number,
  offIn: number,
  offOut: number,
  segs: number
): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= segs; i++) {
    out.push(epitrochoidOffset(a0 + ((a1 - a0) * i) / segs, R, e, offOut));
  }
  for (let i = segs; i >= 0; i--) {
    out.push(epitrochoidOffset(a0 + ((a1 - a0) * i) / segs, R, e, offIn));
  }
  return out;
}

/** Kidney-shaped side intake port outline in (y, z) on an iron working face. */
function kidneyPortOutline(
  rMid: number,
  halfThick: number,
  a0: number,
  a1: number,
  segs: number
): P2[] {
  const outer: P2[] = [];
  const inner: P2[] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = a0 + (a1 - a0) * u;
    const taper = Math.sin(Math.PI * u);
    const w = halfThick * (0.45 + 0.55 * taper);
    outer.push([(rMid + w) * Math.cos(a), (rMid + w) * Math.sin(a)]);
    inner.push([(rMid - w) * Math.cos(a), (rMid - w) * Math.sin(a)]);
  }
  return [...outer, ...inner.reverse()];
}

export interface WankelHousingMeshes {
  housing: MeshData;
  liner: MeshData;
  water: MeshData;
  bosses: MeshData;
  plugShell: MeshData;
  plugCeramic: MeshData;
}

/**
 * Single-rotor epitrochoidal housing casting (reusable across all rotor stations),
 * hard-chrome trochoid liner sleeve, internal coolant jacket solid, machined port/plug
 * bosses, and perpendicular leading/trailing spark plugs.
 */
export function buildWankelHousingMeshes(
  layout: WankelLayout,
  detail: MeshDetail
): WankelHousingMeshes {
  const hi = detail === 'hi';
  const segs = hi ? 72 : 36;
  const holeSegs = hi ? 10 : 6;
  const { R, e, housingW, wallT, boltHoleR, bolts } = layout;
  const halfW = housingW * 0.5;
  const linerOuterOff = 0.022 * layout.wScale;
  const cham = 0.012 * layout.wScale;

  const innerHole = epitrochoidRing(R, e, linerOuterOff + GAP, segs);
  const boltHoles = bolts.map((b) => circleHole(b, boltHoleR + GAP, holeSegs));

  // Coolant passages run right through the housing, as closed water columns
  const jacketIn = 8 * layout.mm;
  const jacketOut = 25 * layout.mm;
  const arcSegs = hi ? 6 : 3;
  const jackets = layout.jacketArcs.map(([a0, a1]) =>
    jacketBandOutline(R, e, a0, a1, jacketIn, jacketOut, arcSegs)
  );
  const water = new SolidBuilder();
  for (const [a0, a1] of layout.jacketArcs) {
    const loop = jacketBandOutline(R, e, a0 + 0.008, a1 - 0.008, jacketIn + GAP, jacketOut - GAP, arcSegs);
    water.prism(alongX(), [
      { t: -halfW + GAP, outer: loop },
      { t: halfW - GAP, outer: loop },
    ]);
  }

  const holes = [innerHole, ...boltHoles, ...jackets, ...caseWindows(layout.mm)];
  const housing = new SolidBuilder().prism(alongX(), [
    { t: -halfW, outer: caseOutline(layout, cham, segs), holes },
    { t: -halfW + cham, outer: caseOutline(layout, 0, segs), holes },
    { t: halfW - cham, outer: caseOutline(layout, 0, segs), holes },
    { t: halfW, outer: caseOutline(layout, cham, segs), holes },
  ]);

  // Closed hard-chrome / Nikasil steel trochoid working liner sleeve
  const liner = new SolidBuilder().prism(alongX(), [
    { t: -halfW, outer: epitrochoidRing(R, e, linerOuterOff, segs), holes: [epitrochoidRing(R, e, 0, segs)] },
    { t: halfW, outer: epitrochoidRing(R, e, linerOuterOff, segs), holes: [epitrochoidRing(R, e, 0, segs)] },
  ]);

  // Machined external bosses & flanged port collars (exhaust, optional peripheral intake, spark plugs)
  const bosses = new SolidBuilder();
  const plugShell = new SolidBuilder();
  const plugCeramic = new SolidBuilder();

  const portSegs = hi ? 20 : 12;
  const { mm } = layout;
  const port = ({ y, z, ny, nz }: WankelAnchor) => {
    const f = radialFrame(0, y, z, ny, nz);
    bosses.tube(f, 4 * mm, wallT + 7 * mm, 19 * mm, 24 * mm, portSegs);
    bosses.tube(f, wallT + 2 * mm, wallT + 9 * mm, 19 * mm, 30 * mm, portSegs);
    // Manifold studs on opposite corners of the flange
    for (const s of [-1, 1]) {
      const stud = radialFrame(s * 25 * mm, y - nz * s * 25 * mm, z + ny * s * 25 * mm, ny, nz);
      bosses.cylinder(stud, wallT - 6 * mm, wallT + 4 * mm, 9 * mm, hi ? 12 : 8);
      bosses.cylinder(stud, wallT, wallT + 24 * mm, 4 * mm, hi ? 8 : 6);
    }
  };
  port(layout.exhaustPort);
  if (layout.isPeripheralPort) port(layout.intakePort);

  // Threaded lugs on the crown of the casting
  for (const s of [-1, 1]) {
    const lug = makeAnchor(s * 0.16 + 0.1, R, e);
    bosses.cylinder(
      radialFrame(s * 17 * mm, lug.y, lug.z, lug.ny, lug.nz),
      wallT - 4 * mm,
      wallT + 9 * mm,
      9 * mm,
      hi ? 14 : 8
    );
  }

  for (const plug of [layout.leadingPlug, layout.trailingPlug]) {
    const pF = radialFrame(0, plug.y, plug.z, plug.ny, plug.nz);
    bosses.cylinder(pF, wallT * 0.45, wallT + 0.03 * layout.wScale, 12 * mm, hi ? 16 : 8);
    // Hex metal plug shell
    plugShell.cylinder(pF, wallT + 0.028 * layout.wScale, wallT + 0.095 * layout.wScale, 9 * mm, 6);
    // Ribbed ceramic insulator + HT boot tip
    plugCeramic.lathe(
      pF,
      [
        [wallT + 0.095 * layout.wScale, 0],
        [wallT + 0.095 * layout.wScale, 0.048 * layout.wScale],
        [wallT + 0.125 * layout.wScale, 0.051 * layout.wScale],
        [wallT + 0.135 * layout.wScale, 0.038 * layout.wScale],
        [wallT + 0.155 * layout.wScale, 0.051 * layout.wScale],
        [wallT + 0.165 * layout.wScale, 0.039 * layout.wScale],
        [wallT + 0.195 * layout.wScale, 0.057 * layout.wScale],
        [wallT + 0.22 * layout.wScale, 0.057 * layout.wScale],
        [wallT + 0.22 * layout.wScale, 0],
      ],
      hi ? 12 : 8
    );
  }

  return {
    housing: housing.build(),
    liner: liner.build(),
    water: water.build(),
    bosses: bosses.build(),
    plugShell: plugShell.build(),
    plugCeramic: plugCeramic.build(),
  };
}

export interface WankelIronMeshes {
  iron: MeshData;
  stationaryGear: MeshData;
  bolts: MeshData;
  sidePorts: MeshData | null;
  cover: MeshData;
}

/**
 * Epitrochoid-matched iron housing plates (end & intermediate plates), tension tie-bolts
 * with hex heads/nuts spanning the whole stack, fixed 34-tooth stationary phasing gears,
 * and recessed kidney-shaped side intake port inserts reflecting the configured porting.
 */
export function buildWankelIronMeshes(
  layout: WankelLayout,
  detail: MeshDetail
): WankelIronMeshes {
  const hi = detail === 'hi';
  const segs = hi ? 64 : 32;
  const holeSegs = hi ? 10 : 6;
  const { R, e, ironW, mainR, boltHoleR, bolts, statPitchR, mm } = layout;
  const halfW = ironW * 0.5;
  const cham = 0.012 * layout.wScale;
  const journalHoleR = mainR + 0.008 * layout.wScale;

  const holes = [
    circleHole([0, 0], journalHoleR, hi ? 24 : 12),
    ...bolts.map((b) => circleHole(b, boltHoleR + GAP, holeSegs)),
  ];

  holes.push(...caseWindows(layout.mm));
  const iron = new SolidBuilder().prism(alongX(), [
    { t: -halfW, outer: caseOutline(layout, cham * 0.5, segs), holes },
    { t: -halfW + cham, outer: caseOutline(layout, -0.006 * layout.wScale, segs), holes },
    { t: halfW - cham, outer: caseOutline(layout, -0.006 * layout.wScale, segs), holes },
    { t: halfW, outer: caseOutline(layout, cham * 0.5, segs), holes },
  ]);

  // Fixed 34-tooth external phasing gear (protrudes from the iron face into rotor recess)
  const gearModule = e * GEAR_MODULE_SCALE;
  const statOuter = externalGearOutline(
    layout.statGearTeeth,
    statPitchR,
    gearModule * 0.82,
    gearModule * 1.05,
    0
  );
  const statHole = circleHole([0, 0], mainR + 0.006 * layout.wScale, hi ? 20 : 12);
  const gearLen = layout.housingW * 0.18;
  const stationaryGear = new SolidBuilder().prism(alongX(), [
    { t: -gearLen * 0.5, outer: statOuter, holes: [statHole] },
    { t: gearLen * 0.5, outer: statOuter, holes: [statHole] },
  ]);

  // Perimeter tension tie-bolts spanning all housings & irons with rear hex heads; they thread into the front iron
  const boltsBuilder = new SolidBuilder();
  const halfStack = layout.stackW * 0.5;
  const shaftR = boltHoleR * 0.72;
  const headR = boltHoleR * 1.48;
  for (const [by, bz] of bolts) {
    const f = alongX(by, bz);
    boltsBuilder.cylinder(f, -halfStack + 8 * mm, halfStack + 0.012 * layout.wScale, shaftR, 6);
    boltsBuilder.cylinder(f, halfStack + 0.006 * layout.wScale, halfStack + 0.046 * layout.wScale, headR, 6);
  }

  // Side intake port kidney plates on inner iron face (scales with porting selection)
  let sidePorts: MeshData | null = null;
  if (!layout.isPeripheralPort) {
    const portB = new SolidBuilder();
    const isStreet = layout.porting === 'Street Port';
    const isHalfBridge = layout.porting === 'Half-Bridge';
    const isFullBridge = layout.porting === 'Full-Bridge';
    const aStart = -Math.PI * 0.5 + (isStreet || isFullBridge ? 0.52 : 0.62);
    const aEnd = -Math.PI * 0.5 + (isFullBridge ? 1.3 : isHalfBridge ? 1.26 : isStreet ? 1.24 : 1.14);
    const thick = (isFullBridge ? 14 : isStreet ? 13 : 11.5) * mm;
    const portOutline = kidneyPortOutline(0.74 * R, thick, aStart, aEnd, hi ? 10 : 6);
    portB.prism(alongX(), [
      { t: -0.012 * layout.wScale, outer: portOutline },
      { t: 0.012 * layout.wScale, outer: portOutline },
    ]);
    if (isHalfBridge || isFullBridge) {
      const bridgeOutline = kidneyPortOutline(
        0.93 * R,
        (isFullBridge ? 4.5 : 3.5) * mm,
        aStart + 0.04,
        aEnd - 0.02,
        hi ? 8 : 4
      );
      portB.prism(alongX(), [
        { t: -0.011 * layout.wScale, outer: bridgeOutline },
        { t: 0.011 * layout.wScale, outer: bridgeOutline },
      ]);
    }
    if (layout.isSixPort) {
      const auxOutline = kidneyPortOutline(0.8 * R, 8 * mm, aEnd + 0.08, aEnd + 0.36, hi ? 6 : 4);
      portB.prism(alongX(), [
        { t: -0.011 * layout.wScale, outer: auxOutline },
        { t: 0.011 * layout.wScale, outer: auxOutline },
      ]);
    }
    sidePorts = portB.build();
  }

  // Aluminium front cover with the water pump housing on its upper side
  const front = -layout.stackW * 0.5;
  const coverOut: P2[] = [
    [70, -62], [96, -20], [96, 48], [70, 84], [0, 104], [-90, 112], [-152, 128],
    [-152, -128], [-90, -112], [0, -96],
  ].map(([y, z]): P2 => [y * mm, z * mm]);
  const coverIn = coverOut.map(([y, z]): P2 => [y * 0.95, z * 0.95]);
  const snout = [circleHole([0, 0], 30 * mm, hi ? 24 : 12)];
  const cover = new SolidBuilder().prism(alongX(), [
    { t: front - 30 * mm, outer: coverIn, holes: snout },
    { t: front - 26 * mm, outer: coverOut, holes: snout },
    { t: front, outer: coverOut, holes: snout },
  ]);
  const pump = alongX(...layout.pump);
  cover.cylinder(pump, front - 42 * mm, front - 28 * mm, 36 * mm, hi ? 28 : 14);
  cover.cylinder(pump, front - 56 * mm, front - 40 * mm, 13 * mm, hi ? 16 : 10);
  for (const [y, z] of coverOut) {
    cover.cylinder(alongX(y * 0.93, z * 0.93), front - 35 * mm, front - 28 * mm, 5.5 * mm, 6);
  }

  return {
    iron: iron.build(),
    stationaryGear: stationaryGear.build(),
    bolts: boltsBuilder.build(),
    sidePorts,
    cover: cover.build(),
  };
}

export interface WankelShaftMeshes {
  forged: MeshData;
  ground: MeshData;
  oilHoles: MeshData;
}

/**
 * Continuous rigid eccentric shaft along X matching rotatingAssembly.ts conventions:
 * stepped ground main journals, offset eccentric rotor lobes at exact (e cos φ_i, e sin φ_i),
 * forged transition shoulders, and drilled oil feed galleries.
 */
export function buildWankelShaftMeshes(
  layout: WankelLayout,
  detail: MeshDetail
): WankelShaftMeshes {
  const hi = detail === 'hi';
  const segs = hi ? 24 : 12;
  const { e, mainR, eccR, housingW, halfLenX, rotors } = layout;

  const forged = new SolidBuilder();
  const ground = new SolidBuilder();
  const oilHoles = new SolidBuilder();

  // Main continuous shaft axis running front snout to flywheel flange
  const xFront = -halfLenX - 0.08 * layout.wScale;
  const xRear = halfLenX + 0.08 * layout.wScale;
  ground.cylinder(alongX(), xFront, xRear, mainR, segs);

  // Rear flywheel flange collar
  forged.cylinder(alongX(), halfLenX - 0.03 * layout.wScale, halfLenX + 0.04 * layout.wScale, mainR * 1.48, segs);

  // Stepped eccentric lobes (strictly inside axial range clear of stationary gear)
  for (const r of rotors) {
    const ey = e * Math.cos(r.phase);
    const ez = e * Math.sin(r.phase);
    const lobeF = alongX(ey, ez);
    const lx0 = r.x - housingW * 0.27;
    const lx1 = r.x + housingW * 0.34;
    const cham = 0.016 * layout.wScale;

    ground.lathe(
      lobeF,
      [
        [lx0, 0],
        [lx0, eccR - cham],
        [lx0 + cham, eccR],
        [lx1 - cham, eccR],
        [lx1, eccR - cham],
        [lx1, 0],
      ],
      segs
    );

    // Forged transition shoulder collars anchoring the eccentric lobe to the main shaft
    forged.cylinder(alongX(ey * 0.55, ez * 0.55), lx0 - 0.025 * layout.wScale, lx0 + 0.008 * layout.wScale, mainR + e * 0.55, segs);
    forged.cylinder(alongX(ey * 0.55, ez * 0.55), lx1 - 0.008 * layout.wScale, lx1 + 0.025 * layout.wScale, mainR + e * 0.55, segs);

    // Drilled oil feed hole exiting the outer eccentric bearing face
    const holeF = radialFrame(r.x + housingW * 0.03, ey, ez, Math.cos(r.phase), Math.sin(r.phase));
    oilHoles.cylinder(holeF, eccR - 0.018 * layout.wScale, eccR + 0.001, 0.018 * layout.wScale, hi ? 8 : 6);
  }

  return {
    forged: forged.build(),
    ground: ground.build(),
    oilHoles: oilHoles.build(),
  };
}

export interface WankelRotorMeshes {
  body: MeshData;
  recess: MeshData;
  gear: MeshData;
  seals: MeshData;
  sideSeals: MeshData;
}

/**
 * Single triangular Wankel rotor built around its own center (0, 0) in (Y, Z) with apexes
 * at 0, 2π/3, 4π/3. Includes chamfered cast body, eccentric bearing bore, 3 sculpted
 * combustion bathtub recesses, exact 51-tooth internal phasing ring gear (3:2 with the
 * fixed 34-tooth stationary gear), apex seal blades + corner seal buttons, and dual oil
 * control / flank side seals on both faces.
 */
export function buildWankelRotorMeshes(
  layout: WankelLayout,
  detail: MeshDetail
): WankelRotorMeshes {
  const hi = detail === 'hi';
  const perSide = hi ? 26 : 8;
  const { R, e, eccR, rotorW, rotorFlankBulge, rotPitchR, sealThickness, sealRadialH, mm } = layout;
  const halfW = rotorW * 0.5;
  const cham = 0.014 * layout.wScale;
  const bodyR = R - 0.008 * layout.wScale;
  const boreR = eccR + 0.004 * layout.wScale;
  const ringSegs = hi ? 32 : 16;
  const gearOuterR = 53 * mm;
  const gx0 = -layout.housingW * 0.48;
  const gx1 = -layout.housingW * 0.31;

  // Rounded combustion bathtub sunk into each flank, deepest along its middle
  const tubHalfX = rotorW * 0.29;
  const dentAt = (x: number) => (u: number) => {
    const q = Math.pow((u - 0.5) / 0.27, 4) + Math.pow(x / tubHalfX, 4);
    const f = Math.max(0, Math.min(1, (1 - q) * 1.6));
    return layout.rotorRecessDepth * f * f * (3 - 2 * f);
  };
  const outline = (x: number) => wankelRotorOutline(bodyR, rotorFlankBulge, perSide, 0.016, dentAt(x));
  const edge = wankelRotorOutline(bodyR - cham * 0.45, rotorFlankBulge - cham * 0.25, perSide, 0.016);
  const bore = (r: number) => [circleHole([0, 0], r, ringSegs)];
  const tubSteps = hi ? 14 : 4;
  // The bore opens out around the ring gear on one face and around the ribbed hub on the other
  const hubX = rotorW * 0.32;
  const body = new SolidBuilder().prism(alongX(), [
    { t: -halfW, outer: edge, holes: bore(gearOuterR) },
    { t: -halfW + cham, outer: outline(halfW), holes: bore(gearOuterR) },
    { t: gx1, outer: outline(halfW), holes: bore(gearOuterR) },
    { t: gx1 + 0.4 * mm, outer: outline(halfW), holes: bore(boreR) },
    ...Array.from({ length: tubSteps + 1 }, (_, i) => {
      const x = tubHalfX * ((2 * i) / tubSteps - 1);
      return { t: x, outer: outline(x), holes: bore(boreR) };
    }),
    { t: hubX, outer: outline(halfW), holes: bore(boreR) },
    { t: hubX + 0.4 * mm, outer: outline(halfW), holes: bore(gearOuterR) },
    { t: halfW - cham, outer: outline(halfW), holes: bore(gearOuterR) },
    { t: halfW, outer: edge, holes: bore(gearOuterR) },
  ]);
  body.tube(alongX(), hubX, halfW - 2 * mm, boreR, boreR + 5 * mm, ringSegs);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at = (r: number, w: number): P2 => [c * r - s * w, s * r + c * w];
    const rib = [
      at(boreR + 4 * mm, -2 * mm), at(gearOuterR + mm, -2 * mm),
      at(gearOuterR + mm, 2 * mm), at(boreR + 4 * mm, 2 * mm),
    ];
    body.prism(alongX(), [{ t: hubX, outer: rib }, { t: halfW - 4 * mm, outer: rib }]);
  }

  // Dark mouths of the lightening holes behind each apex, on both faces
  const recess = new SolidBuilder();
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    for (const [along, side, r] of [[78, 0, 7.5], [70, 14, 4.5], [70, -14, 4.5]]) {
      const f = alongX(
        (Math.cos(a) * along - Math.sin(a) * side) * mm,
        (Math.sin(a) * along + Math.cos(a) * side) * mm
      );
      for (const s of [-1, 1]) {
        const [t0, t1] = [s * (halfW - mm), s * (halfW + 0.3 * mm)].sort((p, q) => p - q);
        recess.cylinder(f, t0, t1, r * mm, hi ? 16 : 8);
      }
    }
  }

  // Exact 51-tooth internal phasing ring gear on the -X face (wraps the stationary 34T gear)
  const gearModule = e * GEAR_MODULE_SCALE;
  const gearHole = internalGearHole(
    layout.rotGearTeeth,
    rotPitchR,
    gearModule * 0.80,
    gearModule * 1.05
  );
  const gearOuter = circleHole([0, 0], gearOuterR, ringSegs);
  const gear = new SolidBuilder().prism(alongX(), [
    { t: gx0, outer: gearOuter, holes: [gearHole] },
    { t: gx1, outer: gearOuter, holes: [gearHole] },
  ]);

  // 3 machined apex seal blades + 6 cylindrical corner seal buttons at the rotor tips
  const seals = new SolidBuilder();
  const sealOuterR = R - 0.002 * layout.wScale;
  const sealInnerR = sealOuterR - sealRadialH;
  const sealHalfT = sealThickness * 0.5;
  const sealHalfX = rotorW * 0.505;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const ny = Math.cos(a);
    const nz = Math.sin(a);
    const ty = -nz;
    const tz = ny;
    const blade: P2[] = [
      [ny * sealInnerR - ty * sealHalfT, nz * sealInnerR - tz * sealHalfT],
      [ny * sealOuterR - ty * sealHalfT, nz * sealOuterR - tz * sealHalfT],
      [ny * sealOuterR + ty * sealHalfT, nz * sealOuterR + tz * sealHalfT],
      [ny * sealInnerR + ty * sealHalfT, nz * sealInnerR + tz * sealHalfT],
    ];
    seals.prism(alongX(), [
      { t: -sealHalfX, outer: blade },
      { t: sealHalfX, outer: blade },
    ]);

    // Front & rear circular corner seal buttons
    const cBtnR = 4.5 * mm;
    const cy = ny * (bodyR - cBtnR * 1.15);
    const cz = nz * (bodyR - cBtnR * 1.15);
    seals.cylinder(alongX(cy, cz), -halfW - 0.01 * layout.wScale, -halfW + 0.004 * layout.wScale, cBtnR, hi ? 10 : 6);
    seals.cylinder(alongX(cy, cz), halfW - 0.004 * layout.wScale, halfW + 0.01 * layout.wScale, cBtnR, hi ? 10 : 6);
  }

  // Curved side seals tracing each flank + dual concentric oil control rings on both faces
  const sideSeals = new SolidBuilder();
  const sStripThick = 0.014 * layout.wScale;
  const oilRingIn = 55 * mm;
  const oilRingOut = 57.5 * mm;
  const oilRingSegs = hi ? 40 : 16;
  for (const sgnX of [-1, 1]) {
    const faceIn = sgnX * (halfW - 0.003 * layout.wScale);
    const faceOut = sgnX * (halfW + 0.012 * layout.wScale);
    const t0 = Math.min(faceIn, faceOut);
    const t1 = Math.max(faceIn, faceOut);
    // Two concentric oil control rings around the bore
    sideSeals.tube(alongX(), t0, t1, oilRingIn, oilRingOut, oilRingSegs);
    sideSeals.tube(alongX(), t0, t1, oilRingOut + 2.5 * mm, oilRingOut + 5 * mm, oilRingSegs);
    // 3 flank side seal strips connecting adjacent corner seals
    for (let k = 0; k < 3; k++) {
      const outerStrip: P2[] = [];
      const innerStrip: P2[] = [];
      const steps = hi ? 14 : 5;
      for (let s = 0; s <= steps; s++) {
        const u = 0.08 + (s / steps) * 0.84;
        outerStrip.push(flankPoint(bodyR, rotorFlankBulge, k, u, 4 * mm));
        innerStrip.push(flankPoint(bodyR, rotorFlankBulge, k, u, 4 * mm + sStripThick));
      }
      const stripLoop = [...outerStrip, ...innerStrip.reverse()];
      sideSeals.prism(alongX(), [
        { t: t0, outer: stripLoop },
        { t: t1, outer: stripLoop },
      ]);
    }
  }

  return {
    body: body.build(),
    recess: recess.build(),
    gear: gear.build(),
    seals: seals.build(),
    sideSeals: sideSeals.build(),
  };
}
