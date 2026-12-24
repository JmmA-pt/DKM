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
  /** Generating radius of the epitrochoid (equals rotor circumradius to apex center). */
  R: number;
  /** Eccentricity (Mazda 13B ratio e / R ≈ 0.145). */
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
const STAT_TEETH = 12;
const ROT_TEETH = 18;
const GEAR_MODULE_SCALE = 1 / 3; // m = e / 3 so stat pitch = 2e and rotor pitch = 3e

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

/** Closed rotor flank curve in local (y, z) frame with apexes at 0, 2π/3, 4π/3. */
export function wankelRotorOutline(
  rotorR: number,
  flankBulge: number,
  perSide: number,
  tipChamfer = 0.015
): P2[] {
  const pts: P2[] = [];
  for (let k = 0; k < 3; k++) {
    const a0 = (k / 3) * Math.PI * 2;
    const a1 = ((k + 1) / 3) * Math.PI * 2;
    const ay0 = Math.cos(a0) * rotorR;
    const az0 = Math.sin(a0) * rotorR;
    const ay1 = Math.cos(a1) * rotorR;
    const az1 = Math.sin(a1) * rotorR;
    const midA = (a0 + a1) * 0.5;
    const outY = Math.cos(midA);
    const outZ = Math.sin(midA);

    for (let s = 0; s < perSide; s++) {
      const u = s / perSide;
      // Slightly blunted apex shoulders match real machined rotor seal lands
      const apexFade = Math.sin(Math.PI * u);
      const bulge = flankBulge * Math.pow(Math.max(0, apexFade), 0.92);
      const tipPull = s === 0 ? tipChamfer * rotorR : 0;
      const py = (1 - u) * ay0 + u * ay1 + outY * bulge - Math.cos(a0) * tipPull;
      const pz = (1 - u) * az0 + u * az1 + outZ * bulge - Math.sin(a0) * tipPull;
      pts.push([py, pz]);
    }
  }
  return pts;
}

/** Returns angular distance wrapped to [0, π]. */
function angleDist(a: number, b: number): number {
  const twoPi = Math.PI * 2;
  const d = Math.abs((((a - b) % twoPi) + twoPi) % twoPi);
  return d > Math.PI ? twoPi - d : d;
}

/** Computes complete geometric layout for a 1–4 rotor Wankel engine. */
export function computeWankelLayout(input: WankelInput): WankelLayout {
  const nRotors = Math.max(1, Math.min(4, Math.round(input.nRotors || 2)));
  const wScale = Math.max(0.75, Math.min(1.26, input.wScale || 1));
  const R = 0.96 * wScale;
  const e = 0.145 * R;
  const housingW = 0.48 * wScale;
  const ironW = 0.145 * wScale;
  const pitchX = housingW + ironW;
  const stackW = nRotors * pitchX + ironW;
  const halfLenX = Math.max(0.78, stackW * 0.5 + 0.1);
  const wallT = 0.24 * wScale;
  const mainR = 0.11 * Math.min(1.12, Math.max(0.86, wScale));
  const eccR = mainR + e * 1.04;

  const isPeripheralPort = input.porting === 'Peripheral Port';
  const isSixPort = input.portCount === 6;

  // Match Mazda 13B phase layout; spark plugs sit symmetrically around +Z minor waist (θ = π/2)
  const leadingPlug = makeAnchor(Math.PI * 0.5 + 0.19, R, e, 0);
  const trailingPlug = makeAnchor(Math.PI * 0.5 - 0.17, R, e, 0);
  // Exhaust port sits on the lower -Z lobe; peripheral intake sits on the upper -Z lobe
  const exhaustPort = makeAnchor(-Math.PI * 0.5 - 0.34, R, e, 0);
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

  // 12 tension bolts on outer epitrochoid ring, nudged clear of spark plugs and port bosses
  const boltOffset = wallT * 0.56;
  const boltHoleR = 0.029 * wScale;
  const avoidedAngles = [
    leadingPlug.theta,
    trailingPlug.theta,
    exhaustPort.theta,
    ...(isPeripheralPort ? [intakePort.theta] : []),
  ];
  const bolts: P2[] = [];
  const boltAngles: number[] = [];
  const rawCount = 12;
  for (let i = 0; i < rawCount; i++) {
    let theta = (i / rawCount) * Math.PI * 2 + 0.12;
    for (const avoid of avoidedAngles) {
      if (angleDist(theta, avoid) < 0.16) {
        const diff = (((theta - avoid + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        theta = avoid + (diff >= 0 ? 0.19 : -0.19);
      }
    }
    boltAngles.push(theta);
    bolts.push(epitrochoidOffset(theta, R, e, boltOffset));
  }

  // Build non-overlapping coolant jacket arcs in clear spans between adjacent bolts/ports
  const sortedNorm = boltAngles
    .map((a) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2))
    .sort((a, b) => a - b);
  const jacketArcs: Array<[number, number]> = [];
  const arcMargin = 0.12;
  for (let i = 0; i < sortedNorm.length; i++) {
    const a0 = sortedNorm[i] + arcMargin;
    const next = i + 1 < sortedNorm.length ? sortedNorm[i + 1] : sortedNorm[0] + Math.PI * 2;
    const a1 = next - arcMargin;
    if (a1 - a0 < 0.18) continue;
    const mid = 0.5 * (a0 + a1);
    const hitsPort =
      angleDist(mid, exhaustPort.theta) < 0.20 ||
      angleDist(mid, leadingPlug.theta) < 0.13 ||
      angleDist(mid, trailingPlug.theta) < 0.13 ||
      (isPeripheralPort && angleDist(mid, intakePort.theta) < 0.22);
    if (hitsPort) continue;
    jacketArcs.push([a0, a1]);
  }

  const sealThickness =
    input.sealType === 'Aço Nitretado 3mm'
      ? 0.036 * wScale
      : input.sealType === 'Cerâmica Carbono'
        ? 0.026 * wScale
        : 0.024 * wScale;

  // Max safe midpoint distance is R - 2e = 0.71 R; chord midpoint = 0.5 R -> bulge 0.155 R leaves safe crescent gap
  const rotorFlankBulge = 0.155 * R;
  const rotorRecessDepth = 0.044 * R;

  return {
    nRotors,
    wScale,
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
    rotorW: housingW * 0.90,
    rotorFlankBulge,
    rotorRecessDepth,
    sealThickness,
    sealRadialH: 0.056 * wScale,
    sumpY: -(R + e + wallT) - 0.01,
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

  const housing = new SolidBuilder().prism(alongX(), [
    { t: -halfW, outer: epitrochoidRing(R, e, wallT - cham, segs), holes: [innerHole, ...boltHoles] },
    { t: -halfW + cham, outer: epitrochoidRing(R, e, wallT, segs), holes: [innerHole, ...boltHoles] },
    { t: halfW - cham, outer: epitrochoidRing(R, e, wallT, segs), holes: [innerHole, ...boltHoles] },
    { t: halfW, outer: epitrochoidRing(R, e, wallT - cham, segs), holes: [innerHole, ...boltHoles] },
  ]);

  // Cooling fins integrated around the upper & lower major lobes (distinct from bolt bosses)
  for (let fi = -1; fi <= 1; fi++) {
    const fx = fi * (housingW * 0.27);
    const finW = 0.016 * layout.wScale;
    const finH = 0.068 * layout.wScale;
    const topY = R + e + wallT + finH * 0.5 - 0.02 * layout.wScale;
    housing.box(fx - finW, fx + finW, topY - finH * 0.5, topY + finH * 0.5, -0.44 * R, 0.44 * R, 0.004 * layout.wScale);
  }

  // Hollow water jacket cavities + matching closed coolant solid (GAP inside each cavity)
  const jacketIn = linerOuterOff + 0.042 * layout.wScale;
  const jacketOut = wallT - 0.036 * layout.wScale;
  const water = new SolidBuilder();
  if (jacketOut - jacketIn > 0.04 * layout.wScale) {
    const jx0 = -halfW + 0.05 * layout.wScale;
    const jx1 = halfW - 0.05 * layout.wScale;
    const arcSegs = hi ? 8 : 4;
    for (const [a0, a1] of layout.jacketArcs) {
      const cavityLoop = jacketBandOutline(R, e, a0, a1, jacketIn, jacketOut, arcSegs);
      const waterLoop = jacketBandOutline(R, e, a0 + 0.015, a1 - 0.015, jacketIn + GAP, jacketOut - GAP, arcSegs);
      housing.cavity((b) =>
        b.prism(alongX(), [
          { t: jx0, outer: cavityLoop },
          { t: jx1, outer: cavityLoop },
        ])
      );
      water.prism(alongX(), [
        { t: jx0 + GAP, outer: waterLoop },
        { t: jx1 - GAP, outer: waterLoop },
      ]);
    }
  }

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
  const exhF = radialFrame(0, layout.exhaustPort.y, layout.exhaustPort.z, layout.exhaustPort.ny, layout.exhaustPort.nz);
  bosses.tube(exhF, wallT * 0.45, wallT + 0.065 * layout.wScale, 0.066 * layout.wScale, 0.112 * layout.wScale, portSegs);
  bosses.tube(exhF, wallT + 0.04 * layout.wScale, wallT + 0.08 * layout.wScale, 0.066 * layout.wScale, 0.132 * layout.wScale, portSegs);

  if (layout.isPeripheralPort) {
    const intF = radialFrame(0, layout.intakePort.y, layout.intakePort.z, layout.intakePort.ny, layout.intakePort.nz);
    bosses.tube(intF, wallT * 0.45, wallT + 0.07 * layout.wScale, 0.072 * layout.wScale, 0.118 * layout.wScale, portSegs);
    bosses.tube(intF, wallT + 0.045 * layout.wScale, wallT + 0.085 * layout.wScale, 0.072 * layout.wScale, 0.138 * layout.wScale, portSegs);
  }

  for (const plug of [layout.leadingPlug, layout.trailingPlug]) {
    const pF = radialFrame(0, plug.y, plug.z, plug.ny, plug.nz);
    bosses.cylinder(pF, wallT * 0.45, wallT + 0.03 * layout.wScale, 0.062 * layout.wScale, hi ? 14 : 8);
    // Hex metal plug shell
    plugShell.cylinder(pF, wallT + 0.028 * layout.wScale, wallT + 0.095 * layout.wScale, 0.042 * layout.wScale, 6);
    // Ribbed ceramic insulator + HT boot tip
    plugCeramic.lathe(
      pF,
      [
        [wallT + 0.095 * layout.wScale, 0],
        [wallT + 0.095 * layout.wScale, 0.032 * layout.wScale],
        [wallT + 0.125 * layout.wScale, 0.034 * layout.wScale],
        [wallT + 0.135 * layout.wScale, 0.025 * layout.wScale],
        [wallT + 0.155 * layout.wScale, 0.034 * layout.wScale],
        [wallT + 0.165 * layout.wScale, 0.026 * layout.wScale],
        [wallT + 0.195 * layout.wScale, 0.038 * layout.wScale],
        [wallT + 0.22 * layout.wScale, 0.038 * layout.wScale],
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
}

/**
 * Epitrochoid-matched iron housing plates (end & intermediate plates), tension tie-bolts
 * with hex heads/nuts spanning the whole stack, fixed 12-tooth stationary phasing gears,
 * and recessed kidney-shaped side intake port inserts reflecting the configured porting.
 */
export function buildWankelIronMeshes(
  layout: WankelLayout,
  detail: MeshDetail
): WankelIronMeshes {
  const hi = detail === 'hi';
  const segs = hi ? 64 : 32;
  const holeSegs = hi ? 10 : 6;
  const { R, e, ironW, wallT, mainR, boltHoleR, bolts, statPitchR } = layout;
  const halfW = ironW * 0.5;
  const cham = 0.012 * layout.wScale;
  const journalHoleR = mainR + 0.008 * layout.wScale;

  const holes = [
    circleHole([0, 0], journalHoleR, hi ? 24 : 12),
    ...bolts.map((b) => circleHole(b, boltHoleR + GAP, holeSegs)),
  ];

  // Slightly oversized outer skirt blends cleanly onto the oil sump flange
  const iron = new SolidBuilder().prism(alongX(), [
    { t: -halfW, outer: epitrochoidRing(R, e, wallT - cham * 0.5, segs), holes },
    { t: -halfW + cham, outer: epitrochoidRing(R, e, wallT + 0.006 * layout.wScale, segs), holes },
    { t: halfW - cham, outer: epitrochoidRing(R, e, wallT + 0.006 * layout.wScale, segs), holes },
    { t: halfW, outer: epitrochoidRing(R, e, wallT - cham * 0.5, segs), holes },
  ]);

  // Fixed 12-tooth external phasing gear (protrudes from the iron face into rotor recess)
  const gearModule = e * GEAR_MODULE_SCALE;
  const statOuter = externalGearOutline(
    layout.statGearTeeth,
    statPitchR,
    gearModule * 0.82,
    gearModule * 1.05,
    0
  );
  const statHole = circleHole([0, 0], mainR + 0.006 * layout.wScale, hi ? 20 : 12);
  const gearLen = layout.housingW * 0.145;
  const stationaryGear = new SolidBuilder().prism(alongX(), [
    { t: -gearLen * 0.5, outer: statOuter, holes: [statHole] },
    { t: gearLen * 0.5, outer: statOuter, holes: [statHole] },
  ]);

  // Perimeter tension tie-bolts spanning all housings & irons with front/rear hex heads + washers
  const boltsBuilder = new SolidBuilder();
  const halfStack = layout.stackW * 0.5;
  const shaftR = boltHoleR * 0.72;
  const headR = boltHoleR * 1.48;
  for (const [by, bz] of bolts) {
    const f = alongX(by, bz);
    boltsBuilder.cylinder(f, -halfStack - 0.012 * layout.wScale, halfStack + 0.012 * layout.wScale, shaftR, 6);
    boltsBuilder.cylinder(f, -halfStack - 0.046 * layout.wScale, -halfStack - 0.006 * layout.wScale, headR, 6);
    boltsBuilder.cylinder(f, halfStack + 0.006 * layout.wScale, halfStack + 0.046 * layout.wScale, headR, 6);
  }

  // Side intake port kidney plates on inner iron face (scales with porting selection)
  let sidePorts: MeshData | null = null;
  if (!layout.isPeripheralPort) {
    const portB = new SolidBuilder();
    const isStreet = layout.porting === 'Street Port';
    const isHalfBridge = layout.porting === 'Half-Bridge';
    const isFullBridge = layout.porting === 'Full-Bridge';
    const aStart = -Math.PI * 0.5 + (isStreet || isFullBridge ? 0.18 : 0.28);
    const aEnd = -Math.PI * 0.5 + (isFullBridge ? 0.96 : isHalfBridge ? 0.88 : isStreet ? 0.82 : 0.68);
    const thick = (isFullBridge ? 0.125 : isStreet ? 0.105 : 0.088) * layout.wScale;
    const portOutline = kidneyPortOutline(0.64 * R, thick, aStart, aEnd, hi ? 10 : 6);
    portB.prism(alongX(), [
      { t: -0.012 * layout.wScale, outer: portOutline },
      { t: 0.012 * layout.wScale, outer: portOutline },
    ]);
    if (isHalfBridge || isFullBridge) {
      const bridgeOutline = kidneyPortOutline(
        0.79 * R,
        (isFullBridge ? 0.042 : 0.032) * layout.wScale,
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
      const auxOutline = kidneyPortOutline(0.68 * R, 0.068 * layout.wScale, aEnd + 0.08, aEnd + 0.36, hi ? 6 : 4);
      portB.prism(alongX(), [
        { t: -0.011 * layout.wScale, outer: auxOutline },
        { t: 0.011 * layout.wScale, outer: auxOutline },
      ]);
    }
    sidePorts = portB.build();
  }

  return {
    iron: iron.build(),
    stationaryGear: stationaryGear.build(),
    bolts: boltsBuilder.build(),
    sidePorts,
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
    const lx0 = r.x - housingW * 0.28;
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
 * combustion bathtub recesses, exact 18-tooth internal phasing ring gear (3:2 with the
 * fixed 12-tooth stationary gear), apex seal blades + corner seal buttons, and dual oil
 * control / flank side seals on both faces.
 */
export function buildWankelRotorMeshes(
  layout: WankelLayout,
  detail: MeshDetail
): WankelRotorMeshes {
  const hi = detail === 'hi';
  const perSide = hi ? 14 : 7;
  const { R, e, eccR, rotorW, rotorFlankBulge, rotPitchR, sealThickness, sealRadialH } = layout;
  const halfW = rotorW * 0.5;
  const cham = 0.014 * layout.wScale;
  const bodyR = R - 0.008 * layout.wScale;
  const boreR = eccR + 0.004 * layout.wScale;

  const boreHole = circleHole([0, 0], boreR, hi ? 24 : 12);
  const bodyOuter = wankelRotorOutline(bodyR, rotorFlankBulge, perSide, 0.016);
  const bodyOuterCham = wankelRotorOutline(bodyR - cham * 0.45, rotorFlankBulge - cham * 0.25, perSide, 0.016);

  const body = new SolidBuilder().prism(alongX(), [
    { t: -halfW, outer: bodyOuterCham, holes: [boreHole] },
    { t: -halfW + cham, outer: bodyOuter, holes: [boreHole] },
    { t: halfW - cham, outer: bodyOuter, holes: [boreHole] },
    { t: halfW, outer: bodyOuterCham, holes: [boreHole] },
  ]);

  // Burnished concave combustion bathtub recess flush on each of the 3 rotor flanks
  const recess = new SolidBuilder();
  const recessLenX = rotorW * 0.62;
  for (let k = 0; k < 3; k++) {
    const midA = ((k + 0.5) / 3) * Math.PI * 2;
    const my = Math.cos(midA);
    const mz = Math.sin(midA);
    const ty = -mz;
    const tz = my;
    const flankDist = bodyR * 0.5 + rotorFlankBulge;
    const pHalf = bodyR * 0.34;
    const pThick = 0.022 * layout.wScale;
    const py = my * (flankDist - pThick * 0.28);
    const pz = mz * (flankDist - pThick * 0.28);
    const corners: P2[] = [
      [py - ty * pHalf - my * pThick * 0.5, pz - tz * pHalf - mz * pThick * 0.5],
      [py + ty * pHalf - my * pThick * 0.5, pz + tz * pHalf - mz * pThick * 0.5],
      [py + ty * (pHalf * 0.88) + my * pThick * 0.45, pz + tz * (pHalf * 0.88) + mz * pThick * 0.45],
      [py - ty * (pHalf * 0.88) + my * pThick * 0.45, pz - tz * (pHalf * 0.88) + mz * pThick * 0.45],
    ];
    recess.prism(alongX(), [
      { t: -recessLenX * 0.5, outer: corners },
      { t: recessLenX * 0.5, outer: corners },
    ]);
  }

  // Exact 18-tooth internal phasing ring gear on the -X face (wraps stationary 12T gear)
  const gearModule = e * GEAR_MODULE_SCALE;
  const gearHole = internalGearHole(
    layout.rotGearTeeth,
    rotPitchR,
    gearModule * 0.80,
    gearModule * 1.05,
    Math.PI / layout.rotGearTeeth
  );
  const gearOuterR = Math.min(rotPitchR + 0.58 * e, bodyR * 0.5 + rotorFlankBulge - 0.05 * layout.wScale);
  const gearOuter = circleHole([0, 0], gearOuterR, hi ? 28 : 16);
  const gx0 = -layout.housingW * 0.48;
  const gx1 = -layout.housingW * 0.35;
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
    const cBtnR = Math.max(0.022 * layout.wScale, sealThickness * 1.05);
    const cy = ny * (bodyR - cBtnR * 1.15);
    const cz = nz * (bodyR - cBtnR * 1.15);
    seals.cylinder(alongX(cy, cz), -halfW - 0.01 * layout.wScale, -halfW + 0.004 * layout.wScale, cBtnR, hi ? 10 : 6);
    seals.cylinder(alongX(cy, cz), halfW - 0.004 * layout.wScale, halfW + 0.01 * layout.wScale, cBtnR, hi ? 10 : 6);
  }

  // Curved side seals tracing each flank + dual concentric oil control rings on both faces
  const sideSeals = new SolidBuilder();
  const sStripThick = 0.014 * layout.wScale;
  const oilRingIn = boreR + 0.028 * layout.wScale;
  const oilRingOut = oilRingIn + 0.022 * layout.wScale;
  const oilRingSegs = hi ? 24 : 14;
  for (const sgnX of [-1, 1]) {
    const faceIn = sgnX * (halfW - 0.003 * layout.wScale);
    const faceOut = sgnX * (halfW + 0.012 * layout.wScale);
    const t0 = Math.min(faceIn, faceOut);
    const t1 = Math.max(faceIn, faceOut);
    // Concentric oil control scraper ring around eccentric bearing hub (on +X face; -X has internal gear)
    if (sgnX > 0) {
      sideSeals.tube(alongX(), t0, t1, oilRingIn, oilRingOut, oilRingSegs);
      sideSeals.tube(alongX(), t0, t1, oilRingOut + 0.032 * layout.wScale, oilRingOut + 0.05 * layout.wScale, oilRingSegs);
    }
    // 3 flank side seal strips connecting adjacent corner seals
    for (let k = 0; k < 3; k++) {
      const a0 = (k / 3) * Math.PI * 2;
      const a1 = ((k + 1) / 3) * Math.PI * 2;
      const midA = (a0 + a1) * 0.5;
      const outY = Math.cos(midA);
      const outZ = Math.sin(midA);
      const outerStrip: P2[] = [];
      const innerStrip: P2[] = [];
      const steps = hi ? 8 : 4;
      for (let s = 0; s <= steps; s++) {
        const u = 0.08 + (s / steps) * 0.84;
        const bulge = rotorFlankBulge * Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.92);
        const py = (1 - u) * Math.cos(a0) * bodyR + u * Math.cos(a1) * bodyR + outY * bulge;
        const pz = (1 - u) * Math.sin(a0) * bodyR + u * Math.sin(a1) * bodyR + outZ * bulge;
        outerStrip.push([py - outY * 0.045 * layout.wScale, pz - outZ * 0.045 * layout.wScale]);
        innerStrip.push([
          py - outY * (0.045 * layout.wScale + sStripThick),
          pz - outZ * (0.045 * layout.wScale + sStripThick),
        ]);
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
