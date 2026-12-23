import { canJetEngineUseAfterburner } from '../physics/jetPhysics';
import type { JetConfig, JetEngineTypeId } from '../types/powertrain';
import { alongX, type P2, type P3, SolidBuilder } from './solidBuilder';
import type { MeshData } from './webglCore';

export type JetMeshDetail = 'hi' | 'lo';

export interface JetStageSpec {
  x: number;
  rHub: number;
  rTip: number;
  chord: number;
  blades: number;
  rootAngle: number;
  tipAngle: number;
  camber: number;
  spool: 1 | 2 | 3;
}

export interface JetLayout {
  type: JetEngineTypeId;
  isProp: boolean;
  isPropfan: boolean;
  isAnyProp: boolean;
  isCentrifugal: boolean;
  isRamjet: boolean;
  isScramjet: boolean;
  hasBypassDuct: boolean;
  hasAbHardware: boolean;
  abOpen: boolean;

  coreR: number;
  fanR: number;

  intakeX0: number;
  intakeX1: number;
  fanX: number;
  bypassX0: number;
  bypassX1: number;
  splitterX: number;

  compX0: number;
  compX1: number;
  compStages: JetStageSpec[];
  compStators: JetStageSpec[];

  combX0: number;
  combX1: number;

  turbX0: number;
  turbX1: number;
  turbStages: JetStageSpec[];
  turbStators: JetStageSpec[];

  tailconeX0: number;
  tailconeX1: number;

  abX0: number;
  abX1: number;

  nozX0: number;
  nozExitX: number;
  nozExitR: number;
}

const GAP = 0.004;

function cross3(a: P3, b: P3, c: P3): P3 {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const wx = c[0] - a[0];
  const wy = c[1] - a[1];
  const wz = c[2] - a[2];
  const nx = uy * wz - uz * wy;
  const ny = uz * wx - ux * wz;
  const nz = ux * wy - uy * wx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function buildLoftCapIndices(m: number): Array<[number, number, number]> {
  const tris: Array<[number, number, number]> = [[0, 1, m - 1]];
  let lo = 1;
  let hi = m - 1;
  while (hi - lo > 1) {
    tris.push([lo, lo + 1, hi]);
    lo++;
    if (hi - lo > 1) {
      tris.push([lo, hi - 1, hi]);
      hi--;
    }
  }
  return tris;
}

/**
 * Lofts a closed multi-station solid (watertight 2-manifold with paired-strip end caps).
 * Every ring in `rings` must have the same vertex count (>= 3) ordered consistently around the section.
 */
function addLoftedSolid(builder: SolidBuilder, inputRings: P3[][]): void {
  if (inputRings.length < 2 || inputRings[0].length < 3) return;
  const m = inputRings[0].length;
  const kCount = inputRings.length;
  const capIdx = buildLoftCapIndices(m);

  const collectTris = (rings: P3[][]): Array<[P3, P3, P3]> => {
    const tris: Array<[P3, P3, P3]> = [];
    for (let k = 0; k < kCount - 1; k++) {
      const r0 = rings[k];
      const r1 = rings[k + 1];
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        tris.push([r0[i], r0[j], r1[j]]);
        tris.push([r0[i], r1[j], r1[i]]);
      }
    }
    const root = rings[0];
    const tip = rings[kCount - 1];
    for (const [ia, ib, ic] of capIdx) {
      tris.push([root[ia], root[ic], root[ib]]);
      tris.push([tip[ia], tip[ib], tip[ic]]);
    }
    return tris;
  };

  let tris = collectTris(inputRings);
  let vol6 = 0;
  for (const [a, b, c] of tris) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const wx = c[0] - a[0];
    const wy = c[1] - a[1];
    const wz = c[2] - a[2];
    // Signed volume * 6 = a . ((b - a) x (c - a))
    const gx = uy * wz - uz * wy;
    const gy = uz * wx - ux * wz;
    const gz = ux * wy - uy * wx;
    vol6 += a[0] * gx + a[1] * gy + a[2] * gz;
  }

  if (vol6 < 0) {
    tris = collectTris(inputRings.map((r) => [...r].reverse()));
  }

  for (const tri of tris) {
    const n = cross3(tri[0], tri[1], tri[2]);
    builder.tri(tri, [n, n, n]);
  }
}

/**
 * Generates a cambered 2D airfoil cross-section in local (axial x, tangential t) coordinates,
 * rotated by stagger angle `staggerRad`, then mapped onto a cylinder of radius `r` at azimuth `az`.
 */
function buildAirfoilStationRing(
  cx: number,
  r: number,
  az: number,
  chord: number,
  thicknessRatio: number,
  camberRatio: number,
  staggerRad: number,
  sweepX: number,
  leanTangential: number,
  chordSamples: number
): P3[] {
  const cosS = Math.cos(staggerRad);
  const sinS = Math.sin(staggerRad);
  const localPts: P2[] = [];

  // Upper (suction) surface from leading edge (u=0) to trailing edge (u=1)
  for (let i = 0; i <= chordSamples; i++) {
    const u = i / chordSamples;
    const xc = u - 0.5;
    const yc = camberRatio * 4 * u * (1 - u);
    const yt =
      thicknessRatio *
      (1.45 * Math.sqrt(Math.max(1e-4, u)) - 0.62 * u - 0.55 * u * u + 0.28 * u * u * u);
    const tHalf = Math.max(thicknessRatio * 0.14, yt);
    localPts.push([xc * chord, (yc + tHalf) * chord]);
  }
  // Lower (pressure) surface from trailing edge back to leading edge (excluding endpoints)
  for (let i = chordSamples - 1; i >= 1; i--) {
    const u = i / chordSamples;
    const xc = u - 0.5;
    const yc = camberRatio * 4 * u * (1 - u);
    const yt =
      thicknessRatio *
      (1.45 * Math.sqrt(Math.max(1e-4, u)) - 0.62 * u - 0.55 * u * u + 0.28 * u * u * u);
    const tHalf = Math.max(thicknessRatio * 0.14, yt);
    localPts.push([xc * chord, (yc - tHalf) * chord]);
  }

  return localPts.map(([lx, lt]): P3 => {
    const ax = cx + sweepX + lx * cosS - lt * sinS;
    const tang = leanTangential + lx * sinS + lt * cosS;
    const theta = az + tang / Math.max(0.04, r);
    return [ax, Math.cos(theta) * r, Math.sin(theta) * r];
  });
}

export function computeJetLayout(c: JetConfig): JetLayout {
  const type = c.engine_type;
  const isProp = c.cycle_mode === 'Turboprop';
  const isPropfan = c.cycle_mode === 'Propfan';
  const isAnyProp = isProp || isPropfan;
  const isCentrifugal = type === 'turbojet_centrifugal' && c.cycle_mode === 'Turbojato';
  const isRamjet = c.cycle_mode === 'Ramjet' || type === 'ramjet' || type === 'turboramjet';
  const isScramjet = c.cycle_mode === 'Scramjet' || type === 'scramjet';
  const hasBypassDuct =
    !isAnyProp && !isRamjet && !isScramjet && (c.cycle_mode === 'Turbofan' || c.bpr > 0.2);
  const abSupported = canJetEngineUseAfterburner(c);
  const hasAbHardware = abSupported || isRamjet || isScramjet;
  const abOpen = hasAbHardware && (c.afterburner !== 'Desligado' || isRamjet || isScramjet);

  const fanNorm = Math.max(0, Math.min(1, (c.fan_diam_mm - 250) / 1750));
  const coreR = 0.26 + fanNorm * 0.11;
  const isHighBpr =
    hasBypassDuct && (type === 'turbofan_high' || type === 'turbofan_geared' || c.bpr >= 4.0);
  const bprBoost = 1 + Math.min(1.25, c.bpr * 0.09);
  const fanR = isAnyProp
    ? 0.78 + fanNorm * 0.56
    : hasBypassDuct
      ? Math.max(coreR * 1.28, (0.34 + fanNorm * 0.44) * (isHighBpr ? 1.22 : bprBoost * 0.84))
      : coreR * (isCentrifugal ? 1.18 : 1.04);

  const intakeX0 = isScramjet ? -2.35 : -2.12;
  const fanX = -1.64;
  const intakeX1 = hasBypassDuct ? -1.46 : -1.24;
  const splitterX = -1.34;
  const bypassX0 = intakeX1 + GAP;
  const bypassLen = isHighBpr ? 1.72 : 1.36;
  const bypassX1 = bypassX0 + bypassLen;

  const compX0 = -1.22;
  const compLen = isCentrifugal ? 0.56 : 1.08;
  const compX1 = compX0 + compLen;

  const combX0 = compX1 + GAP;
  const combX1 = combX0 + 0.68;

  const turbX0 = combX1 + GAP;
  const turbX1 = turbX0 + 0.72;

  const tailconeX0 = turbX1 + GAP;
  const tailconeX1 = tailconeX0 + 0.64;

  const abX0 = turbX1 + GAP;
  const abLen = abOpen ? 0.84 : hasAbHardware ? 0.56 : 0.36;
  const abX1 = abX0 + abLen;

  const nozX0 = abX1 + GAP;
  const nozLen = c.nozzle_type === 'Convergente-Divergente' ? 0.52 : 0.40;
  const nozExitX = nozX0 + nozLen;
  const nozExitR =
    c.nozzle_type === 'Convergente-Divergente'
      ? coreR * (abOpen ? 1.02 : 0.82)
      : coreR * 0.84;

  const compCount = Math.max(0, Math.min(6, Math.round(c.compressor_stages)));
  const turbCount = Math.max(0, Math.min(6, Math.round(c.turbine_stages)));
  const spools = c.spools === '3 Eixos' ? 3 : c.spools === '2 Eixos' ? 2 : 1;

  const compStages: JetStageSpec[] = [];
  const compStators: JetStageSpec[] = [];
  if (!isCentrifugal && compCount > 0) {
    const pitch = (compLen - 0.14) / Math.max(1, compCount);
    for (let s = 0; s < compCount; s++) {
      const frac = compCount === 1 ? 0.5 : s / (compCount - 1);
      const sx = compX0 + 0.08 + s * pitch;
      const rTip = coreR * (0.94 - frac * 0.18);
      const rHub = coreR * (0.36 + frac * 0.28);
      const chord = Math.min(0.085, pitch * 0.46);
      const spool: 1 | 2 | 3 =
        spools === 1 ? 1 : spools === 2 ? (frac < 0.38 ? 1 : 2) : frac < 0.3 ? 1 : frac < 0.65 ? 2 : 3;
      compStages.push({
        x: sx,
        rHub,
        rTip,
        chord,
        blades: Math.round(20 + s * 3),
        rootAngle: 0.42 + frac * 0.16,
        tipAngle: 0.82 + frac * 0.12,
        camber: 0.08,
        spool,
      });
      if (s < compCount - 1) {
        const stFrac = (s + 0.5) / Math.max(1, compCount - 1);
        compStators.push({
          x: sx + pitch * 0.5,
          rHub: coreR * (0.36 + stFrac * 0.28) + 0.004,
          rTip: coreR * (0.94 - stFrac * 0.18) - 0.002,
          chord: chord * 0.88,
          blades: Math.round(22 + s * 3),
          rootAngle: -0.46,
          tipAngle: -0.68,
          camber: -0.07,
          spool: 1,
        });
      }
    }
  }

  const turbStages: JetStageSpec[] = [];
  const turbStators: JetStageSpec[] = [];
  if (turbCount > 0) {
    const tLen = turbX1 - turbX0;
    const pitch = (tLen - 0.12) / Math.max(1, turbCount);
    for (let s = 0; s < turbCount; s++) {
      const frac = turbCount === 1 ? 0.4 : s / (turbCount - 1);
      const sx = turbX0 + 0.09 + s * pitch;
      const rTip = coreR * (0.78 + frac * 0.20);
      const rHub = coreR * (0.52 - frac * 0.16);
      const chord = Math.min(0.09, pitch * 0.46);
      const spool: 1 | 2 | 3 =
        spools === 3 ? (s === 0 ? 3 : s === 1 ? 2 : 1) : spools === 2 ? (s === 0 ? 2 : 1) : 1;
      // Stationary Nozzle Guide Vane (NGV) cascade immediately upstream of each turbine rotor
      turbStators.push({
        x: sx - pitch * 0.42,
        rHub: rHub + 0.005,
        rTip: rTip - 0.002,
        chord: chord * 0.86,
        blades: Math.round(22 + s * 2),
        rootAngle: -0.62,
        tipAngle: -0.82,
        camber: -0.11,
        spool: 1,
      });
      turbStages.push({
        x: sx,
        rHub,
        rTip,
        chord,
        blades: Math.round(24 + s * 3),
        rootAngle: 0.48,
        tipAngle: 0.86,
        camber: 0.11,
        spool,
      });
    }
  }

  return {
    type,
    isProp,
    isPropfan,
    isAnyProp,
    isCentrifugal,
    isRamjet,
    isScramjet,
    hasBypassDuct,
    hasAbHardware,
    abOpen,
    coreR,
    fanR,
    intakeX0,
    intakeX1,
    fanX,
    bypassX0,
    bypassX1,
    splitterX,
    compX0,
    compX1,
    compStages,
    compStators,
    combX0,
    combX1,
    turbX0,
    turbX1,
    turbStages,
    turbStators,
    tailconeX0,
    tailconeX1,
    abX0,
    abX1,
    nozX0,
    nozExitX,
    nozExitR,
  };
}

/** Builds a sculpted rotor disc + twisted 3D airfoil blades centered at local X = 0. */
export function buildAxialRotorMesh(
  spec: {
    rHub: number;
    rTip: number;
    chord: number;
    blades: number;
    rootAngle: number;
    tipAngle: number;
    camber: number;
    sweptFan?: boolean;
  },
  detail: JetMeshDetail
): MeshData {
  const hi = detail === 'hi';
  const segs = hi ? 44 : 20;
  const chordPts = hi ? 5 : 3;
  const spanStations = spec.sweptFan ? (hi ? 6 : 4) : hi ? 4 : 3;
  const b = new SolidBuilder();

  // Sculpted aerospace rotor blisk disc (hub bore -> thin web -> thick blade rim)
  const rBore = Math.max(0.055, spec.rHub * 0.36);
  const rWebIn = rBore + (spec.rHub - rBore) * 0.28;
  const rWebOut = Math.max(rWebIn + 0.015, spec.rHub - 0.025);
  const halfRim = spec.chord * 0.56;
  const halfWeb = Math.max(0.012, halfRim * 0.38);
  const halfHub = halfRim * 0.86;

  b.lathe(
    alongX(),
    [
      [-halfHub, rBore],
      [-halfHub, rWebIn],
      [-halfWeb, rWebIn + 0.008],
      [-halfWeb, rWebOut - 0.008],
      [-halfRim, rWebOut],
      [-halfRim, spec.rHub],
      [halfRim, spec.rHub],
      [halfRim, rWebOut],
      [halfWeb, rWebOut - 0.008],
      [halfWeb, rWebIn + 0.008],
      [halfHub, rWebIn],
      [halfHub, rBore],
    ],
    segs,
    true
  );

  // Twisted 3D airfoil blades seated cleanly outside spec.rHub + 0.0012 (manifold disjoint from rim)
  const bladeCount = hi ? spec.blades : Math.max(10, Math.round(spec.blades * 0.65));
  const rRoot = spec.rHub + 0.0015;
  const span = Math.max(0.03, spec.rTip - rRoot);

  for (let i = 0; i < bladeCount; i++) {
    const az = (i / bladeCount) * Math.PI * 2;
    const rings: P3[][] = [];
    for (let s = 0; s < spanStations; s++) {
      const f = s / (spanStations - 1);
      const r = rRoot + span * f;
      const stagger = spec.rootAngle + (spec.tipAngle - spec.rootAngle) * Math.pow(f, 0.82);
      const chord = spec.sweptFan
        ? spec.chord * (0.86 + 0.34 * Math.sin(f * Math.PI * 0.72))
        : spec.chord * (1.06 - 0.16 * f);
      const thick = spec.sweptFan ? 0.11 - 0.055 * f : 0.12 - 0.045 * f;
      const sweepX = spec.sweptFan ? -0.022 * Math.sin(f * Math.PI) + 0.028 * f * f : 0.006 * f;
      const leanT = spec.sweptFan ? 0.024 * Math.sin(f * Math.PI * 0.9) : 0;
      rings.push(
        buildAirfoilStationRing(
          0,
          r,
          az,
          chord,
          thick,
          spec.camber * (1 - 0.35 * f),
          stagger,
          sweepX,
          leanT,
          chordPts
        )
      );
    }
    addLoftedSolid(b, rings);
  }

  return b.build();
}

/** Builds a stationary inter-stage stator vane ring + outer shroud mounting collar in world X. */
export function buildStatorRingMesh(spec: JetStageSpec, detail: JetMeshDetail): MeshData {
  const hi = detail === 'hi';
  const segs = hi ? 40 : 18;
  const chordPts = hi ? 4 : 3;
  const b = new SolidBuilder();

  // Inner stator seal shroud ring
  const halfW = spec.chord * 0.44;
  b.tube(alongX(), spec.x - halfW, spec.x + halfW, spec.rHub - 0.012, spec.rHub - 0.0015, segs);

  const vaneCount = hi ? spec.blades : Math.max(10, Math.round(spec.blades * 0.6));
  const r0 = spec.rHub;
  const r1 = spec.rTip;
  for (let i = 0; i < vaneCount; i++) {
    const az = (i / vaneCount) * Math.PI * 2;
    const rings: P3[][] = [0, 0.5, 1].map((f) =>
      buildAirfoilStationRing(
        spec.x,
        r0 + (r1 - r0) * f,
        az,
        spec.chord * (0.94 + 0.12 * f),
        0.10,
        spec.camber,
        spec.rootAngle + (spec.tipAngle - spec.rootAngle) * f,
        0,
        0,
        chordPts
      )
    );
    addLoftedSolid(b, rings);
  }

  return b.build();
}

/** Builds a 1940s Whittle-style radial centrifugal compressor impeller with curved 3D vanes. */
export function buildCentrifugalImpellerMesh(
  rHub: number,
  rOuter: number,
  width: number,
  detail: JetMeshDetail
): MeshData {
  const hi = detail === 'hi';
  const segs = hi ? 44 : 20;
  const b = new SolidBuilder();
  const rBore = 0.075;
  const halfW = width * 0.5;

  // Contoured backplate disc curving from axial inducer hub out to radial exducer rim
  b.lathe(
    alongX(),
    [
      [-halfW, rBore],
      [-halfW, rHub],
      [-halfW * 0.25, rHub + (rOuter - rHub) * 0.22],
      [halfW * 0.45, rHub + (rOuter - rHub) * 0.68],
      [halfW * 0.72, rOuter],
      [halfW, rOuter],
      [halfW, rBore],
    ],
    segs,
    true
  );

  // Curved radial impeller vanes (inducer leading edge bent into airflow -> radial discharge)
  const vanes = hi ? 17 : 11;
  const steps = hi ? 6 : 4;
  for (let v = 0; v < vanes; v++) {
    const az0 = (v / vanes) * Math.PI * 2;
    const rings: P3[][] = [];
    for (let s = 0; s < steps; s++) {
      const f = s / (steps - 1);
      // Backplate surface curve (placed slightly off the backplate so solids remain disjoint)
      const xHub = -halfW * 0.92 + f * width * 0.80;
      const rPlate = rHub + 0.004 + Math.pow(f, 1.25) * (rOuter - rHub - 0.012);
      // Shroud edge Offset normal to the flow channel (axial inducer height -> radial exducer width)
      const vaneH = (rOuter - rHub) * (0.42 - 0.24 * f);
      const xShroud = xHub - vaneH * (0.28 + 0.52 * f);
      const rShroud = Math.min(rOuter - 0.002, rPlate + vaneH * (0.92 - 0.48 * f));
      const bend = (1 - f) * (1 - f) * 0.36;
      const halfT = 0.009;
      const aLHub = az0 + bend - halfT / rPlate;
      const aRHub = az0 + bend + halfT / rPlate;
      const aLShr = az0 + bend * 0.78 - halfT / rShroud;
      const aRShr = az0 + bend * 0.78 + halfT / rShroud;
      rings.push([
        [xHub, Math.cos(aLHub) * rPlate, Math.sin(aLHub) * rPlate],
        [xShroud, Math.cos(aLShr) * rShroud, Math.sin(aLShr) * rShroud],
        [xShroud, Math.cos(aRShr) * rShroud, Math.sin(aRShr) * rShroud],
        [xHub, Math.cos(aRHub) * rPlate, Math.sin(aRHub) * rPlate],
      ]);
    }
    addLoftedSolid(b, rings);
  }

  return b.build();
}

/** Builds a scimitar propeller / contra-rotating propfan rotor centered at local X = 0. */
export function buildPropellerRotorMesh(
  rHub: number,
  rTip: number,
  blades: number,
  contraDir: 1 | -1,
  scimitarSweep: boolean,
  detail: JetMeshDetail
): MeshData {
  const hi = detail === 'hi';
  const segs = hi ? 36 : 18;
  const chordPts = hi ? 5 : 3;
  const stations = hi ? 7 : 4;
  const b = new SolidBuilder();

  b.tube(alongX(), -0.09, 0.09, 0.06, rHub, segs);

  for (let i = 0; i < blades; i++) {
    const az = (i / blades) * Math.PI * 2;
    const rings: P3[][] = [];
    const r0 = rHub + 0.002;
    for (let s = 0; s < stations; s++) {
      const f = s / (stations - 1);
      const r = r0 + (rTip - r0) * f;
      const chord = (rTip - r0) * (0.14 + 0.14 * Math.sin(Math.pow(f, 0.75) * Math.PI * 0.92)) * (1 - 0.35 * f * f);
      const stagger = contraDir * (0.35 + 0.62 * f);
      const sweepX = scimitarSweep ? 0.12 * Math.pow(f, 2.1) - 0.03 * f : 0.02 * f;
      const leanT = scimitarSweep ? contraDir * (-0.11 * Math.pow(f, 2.0)) : 0;
      rings.push(
        buildAirfoilStationRing(
          0,
          r,
          az,
          Math.max(0.035, chord),
          0.14 - 0.07 * f,
          contraDir * 0.065,
          stagger,
          sweepX,
          leanT,
          chordPts
        )
      );
    }
    addLoftedSolid(b, rings);
  }
  return b.build();
}

/** Smooth ogive / parabolic front nose cone or supersonic Mach shock spike centered with base at X = 0. */
export function buildSpinnerConeMesh(
  baseR: number,
  length: number,
  supersonicSpike: boolean,
  detail: JetMeshDetail
): MeshData {
  const hi = detail === 'hi';
  const segs = hi ? 44 : 20;
  const steps = hi ? 14 : 7;
  const profile: P2[] = [[0, 0]];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps; // 0 = base (x=0, r=baseR), 1 = tip (x=-length, r=0)
    const x = -f * length;
    const r = supersonicSpike
      ? baseR * (1 - Math.pow(f, 0.88))
      : baseR * Math.pow(Math.max(0, 1 - f * f), 0.58);
    if (i < steps) {
      profile.push([x, Math.max(0.003, r)]);
    } else {
      profile.push([-length, 0]);
    }
  }
  // Reverse order so outer profile runs from -length -> 0 (+X travel keeps material on right)
  return new SolidBuilder().lathe(alongX(), [...profile].reverse(), segs, false).build();
}

export interface JetStaticMeshes {
  intakeShell: MeshData;
  intakeLip: MeshData | null;
  bypassShell: MeshData | null;
  splitterShell: MeshData | null;
  ogvVanes: MeshData | null;
  compShell: MeshData;
  compStators: MeshData | null;
  combOuterShell: MeshData;
  combInnerLiner: MeshData;
  turbShell: MeshData;
  turbStators: MeshData | null;
  tailconeMesh: MeshData | null;
  abShell: MeshData;
  flameholders: MeshData | null;
  nozzleShell: MeshData;
}

/** Builds all closed manifold aerospace casings, liners, guide vanes, and nozzle solids in world space. */
export function buildJetStaticMeshes(layout: JetLayout, cfg: JetConfig, detail: JetMeshDetail): JetStaticMeshes {
  const hi = detail === 'hi';
  const segs = hi ? 48 : 22;

  // 1. Intake Cowl / Bellmouth / Supersonic Pitot / Scramjet Compression Wedge
  const intakeB = new SolidBuilder();
  let intakeLipMesh: MeshData | null = null;
  if (layout.isScramjet || cfg.intake_type === 'Scramjet Wedge') {
    const wHalf = layout.coreR * 1.16;
    const hHalf = layout.coreR * 0.96;
    const wall = 0.048;
    // Upper cowl + twin side walls + lower supersonic compression ramp (all closed boxes)
    intakeB.box(layout.intakeX0 + 0.25, layout.intakeX1, hHalf - wall, hHalf + wall, -wHalf, wHalf, 0.012);
    intakeB.box(layout.intakeX0, layout.intakeX1, -hHalf - wall, -hHalf * 0.35, -wHalf, wHalf, 0.014);
    for (const sgn of [-1, 1]) {
      const zA = sgn * (wHalf - wall);
      const zB = sgn * (wHalf + wall * 0.4);
      intakeB.box(
        layout.intakeX0 + 0.16,
        layout.intakeX1,
        -hHalf * 0.35 + GAP,
        hHalf - wall - GAP,
        Math.min(zA, zB),
        Math.max(zA, zB),
        0.01
      );
    }
  } else {
    const rIn0 = layout.isAnyProp ? layout.coreR * 0.72 : layout.fanR * 0.97;
    const rIn1 = layout.isAnyProp ? layout.coreR * 0.92 : layout.fanR * 0.95;
    const thick = layout.hasBypassDuct ? 0.075 : 0.055;
    const x0 = layout.intakeX0;
    const xLip = x0 + 0.11;
    const xMid = (x0 + layout.intakeX1) * 0.55;
    const x1 = layout.intakeX1;
    intakeB.lathe(
      alongX(),
      [
        [xLip, rIn0],
        [xLip, rIn0 + thick * 1.12],
        [xMid, rIn1 + thick * 1.18],
        [x1, rIn1 + thick],
        [x1, rIn1],
        [xMid, rIn1 * 0.99],
      ],
      segs,
      true
    );
    // Separate polished anti-ice leading-edge lip ring
    const lip = new SolidBuilder();
    lip.lathe(
      alongX(),
      [
        [x0, rIn0 + thick * 0.42],
        [x0 + 0.025, rIn0 + thick * 0.92],
        [xLip - GAP, rIn0 + thick * 1.1],
        [xLip - GAP, rIn0 + 0.002],
        [x0 + 0.025, rIn0 * 0.985],
      ],
      segs,
      true
    );
    intakeLipMesh = lip.build();
  }

  // 2. Bypass Fan Nacelle, Core Splitter & Twisted Fan Outlet Guide Vanes (OGVs)
  let bypassShell: MeshData | null = null;
  let splitterShell: MeshData | null = null;
  let ogvVanes: MeshData | null = null;
  if (layout.hasBypassDuct) {
    const rIn = layout.fanR * 0.95;
    const rOut = rIn + 0.072;
    const bx0 = layout.bypassX0;
    const bx1 = layout.bypassX1;
    const bMid = bx0 + (bx1 - bx0) * 0.62;
    const rExitIn = rIn * 0.91;
    const rExitOut = rExitIn + 0.036;
    bypassShell = new SolidBuilder()
      .lathe(
        alongX(),
        [
          [bx0, rIn],
          [bx0, rOut],
          [bMid, rOut * 0.99],
          [bx1, rExitOut],
          [bx1, rExitIn],
          [bMid, rIn * 0.985],
        ],
        segs,
        true
      )
      .build();

    // Aerodynamic core splitter fairing separating bypass cold stream from compressor inlet
    const sp0 = layout.splitterX;
    const sp1 = layout.compX0 - GAP;
    const rCoreIn = layout.coreR * 0.95;
    splitterShell = new SolidBuilder()
      .lathe(
        alongX(),
        [
          [sp0, rCoreIn + 0.014],
          [sp0 + 0.04, rCoreIn + 0.052],
          [sp1, layout.coreR + 0.046],
          [sp1, rCoreIn],
          [sp0 + 0.03, rCoreIn - 0.004],
        ],
        segs,
        true
      )
      .build();

    // Cambered Fan Outlet Guide Vanes (OGVs) across the bypass annulus
    const ogvB = new SolidBuilder();
    const ogvCount = hi ? 22 : 12;
    const ogvR0 = layout.coreR + 0.05;
    const ogvR1 = rIn - 0.004;
    if (ogvR1 > ogvR0 + 0.03) {
      for (let v = 0; v < ogvCount; v++) {
        const az = (v / ogvCount) * Math.PI * 2;
        const rings: P3[][] = [0, 0.5, 1].map((f) =>
          buildAirfoilStationRing(
            sp0 + 0.12,
            ogvR0 + (ogvR1 - ogvR0) * f,
            az,
            0.14,
            0.09,
            -0.08,
            -0.28 + 0.12 * f,
            0.02 * f,
            0,
            hi ? 4 : 3
          )
        );
        addLoftedSolid(ogvB, rings);
      }
      ogvVanes = ogvB.build();
    }
  }

  // 3. Tapered Axial / Centrifugal Compressor Casing + Machined Stiffener Flanges
  const compB = new SolidBuilder();
  if (layout.isCentrifugal) {
    const rIn0 = layout.coreR * 0.86;
    const rScroll = layout.coreR * 1.44;
    const cx0 = layout.compX0;
    const cx1 = layout.compX1;
    const cMid = (cx0 + cx1) * 0.52;
    compB.lathe(
      alongX(),
      [
        [cx0, rIn0],
        [cx0, rIn0 + 0.06],
        [cMid - 0.06, rScroll],
        [cMid + 0.1, rScroll],
        [cx1, layout.coreR * 1.14],
        [cx1, layout.coreR * 1.02],
        [cMid + 0.06, rScroll - 0.065],
        [cMid - 0.04, rScroll - 0.065],
      ],
      segs,
      true
    );
  } else {
    const r0In = layout.coreR * 0.955;
    const r1In = layout.coreR * 0.775;
    const wall = 0.048;
    const cx0 = layout.compX0;
    const cx1 = layout.compX1;
    const ribs = Math.max(3, Math.min(6, layout.compStages.length));
    const outerPts: P2[] = [[cx0, r0In], [cx0, r0In + wall + 0.022]];
    for (let i = 0; i < ribs; i++) {
      const f0 = (i + 0.18) / ribs;
      const f1 = (i + 0.42) / ribs;
      const f2 = (i + 0.62) / ribs;
      const rAt = (f: number) => r0In + (r1In - r0In) * f + wall;
      outerPts.push(
        [cx0 + (cx1 - cx0) * f0, rAt(f0)],
        [cx0 + (cx1 - cx0) * (f0 + 0.02), rAt(f0) + 0.022],
        [cx0 + (cx1 - cx0) * f1, rAt(f1) + 0.022],
        [cx0 + (cx1 - cx0) * (f1 + 0.02), rAt(f1)],
        [cx0 + (cx1 - cx0) * f2, rAt(f2)]
      );
    }
    outerPts.push([cx1, r1In + wall + 0.024], [cx1, r1In]);
    compB.lathe(alongX(), outerPts, segs, true);
  }

  let compStatorsMesh: MeshData | null = null;
  if (layout.compStators.length > 0) {
    const stB = new SolidBuilder();
    const chordPts = hi ? 4 : 3;
    for (const st of layout.compStators) {
      const halfW = st.chord * 0.42;
      stB.tube(alongX(), st.x - halfW, st.x + halfW, st.rHub - 0.012, st.rHub - 0.0015, hi ? 36 : 16);
      const vCnt = hi ? st.blades : Math.max(10, Math.round(st.blades * 0.55));
      for (let i = 0; i < vCnt; i++) {
        const az = (i / vCnt) * Math.PI * 2;
        addLoftedSolid(
          stB,
          [0, 0.5, 1].map((f) =>
            buildAirfoilStationRing(
              st.x,
              st.rHub + (st.rTip - st.rHub) * f,
              az,
              st.chord,
              0.10,
              st.camber,
              st.rootAngle + (st.tipAngle - st.rootAngle) * f,
              0,
              0,
              chordPts
            )
          )
        );
      }
    }
    compStatorsMesh = stB.build();
  }

  // 4. Combustor Outer Pressure Vessel + Perforated/Canular Inner Flame Liner
  const cb0 = layout.combX0;
  const cb1 = layout.combX1;
  const cbMid = (cb0 + cb1) * 0.5;
  const rCombOuterIn = layout.coreR * 1.02;
  const combOuterShell = new SolidBuilder()
    .lathe(
      alongX(),
      [
        [cb0, layout.coreR * 0.80],
        [cb0, layout.coreR * 0.80 + 0.068],
        [cb0 + 0.12, rCombOuterIn + 0.062],
        [cb1 - 0.10, rCombOuterIn + 0.062],
        [cb1, layout.coreR * 0.84 + 0.064],
        [cb1, layout.coreR * 0.84],
        [cb1 - 0.10, rCombOuterIn],
        [cb0 + 0.12, rCombOuterIn],
      ],
      segs,
      true
    )
    .build();

  const linerB = new SolidBuilder();
  if (cfg.combustor_type === 'Canular' || cfg.combustor_type === 'Can-Anular') {
    const cans = layout.isCentrifugal ? 7 : 8;
    const rCanCenter = layout.coreR * 0.72;
    const canR = layout.coreR * 0.18;
    for (let k = 0; k < cans; k++) {
      const ka = (k / cans) * Math.PI * 2;
      const f = alongX(Math.cos(ka) * rCanCenter, Math.sin(ka) * rCanCenter);
      linerB.tube(f, cb0 + 0.06, cb1 - 0.06, canR * 0.76, canR, hi ? 22 : 12);
    }
  } else {
    // True double-wall Annular Combustion Liner (outer flame dome + inner flame liner)
    const rOutL = layout.coreR * 0.90;
    const rInL = layout.coreR * 0.54;
    linerB.tube(alongX(), cb0 + 0.07, cb1 - 0.05, rOutL - 0.024, rOutL, segs);
    linerB.tube(alongX(), cb0 + 0.07, cb1 - 0.05, rInL, rInL + 0.024, segs);
    // Upstream annular dome swirler bulkhead ring with central gap
    linerB.tube(alongX(), cb0 + 0.045, cb0 + 0.07 - GAP, rInL + 0.02, rOutL - 0.02, segs);
    // Dilution air cooling louvers
    for (const dx of [-0.1, 0.08]) {
      linerB.tube(alongX(), cbMid + dx, cbMid + dx + 0.032, rOutL + 0.002, rOutL + 0.016, segs);
    }
  }
  const combInnerLiner = linerB.build();

  // 5. Diverging Hot-Section Turbine Casing + Nozzle Guide Vane (NGV) Stators + Exhaust Tailcone
  const tx0 = layout.turbX0;
  const tx1 = layout.turbX1;
  const rTurb0 = layout.coreR * 0.80;
  const rTurb1 = layout.coreR * 0.99;
  const tWall = 0.052;
  const turbShell = new SolidBuilder()
    .lathe(
      alongX(),
      [
        [tx0, rTurb0],
        [tx0, rTurb0 + tWall + 0.024],
        [tx0 + 0.05, rTurb0 + tWall],
        [(tx0 + tx1) * 0.5, (rTurb0 + rTurb1) * 0.5 + tWall + 0.018],
        [tx1 - 0.05, rTurb1 + tWall],
        [tx1, rTurb1 + tWall + 0.026],
        [tx1, rTurb1],
      ],
      segs,
      true
    )
    .build();

  let turbStatorsMesh: MeshData | null = null;
  if (layout.turbStators.length > 0) {
    const ngvB = new SolidBuilder();
    const chordPts = hi ? 4 : 3;
    for (const st of layout.turbStators) {
      const halfW = st.chord * 0.42;
      ngvB.tube(alongX(), st.x - halfW, st.x + halfW, st.rHub - 0.014, st.rHub - 0.0015, hi ? 36 : 16);
      const vCnt = hi ? st.blades : Math.max(10, Math.round(st.blades * 0.55));
      for (let i = 0; i < vCnt; i++) {
        const az = (i / vCnt) * Math.PI * 2;
        addLoftedSolid(
          ngvB,
          [0, 0.5, 1].map((f) =>
            buildAirfoilStationRing(
              st.x,
              st.rHub + (st.rTip - st.rHub) * f,
              az,
              st.chord,
              0.11,
              st.camber,
              st.rootAngle + (st.tipAngle - st.rootAngle) * f,
              0,
              0,
              chordPts
            )
          )
        );
      }
    }
    turbStatorsMesh = ngvB.build();
  }

  let tailconeMesh: MeshData | null = null;
  if (!layout.isRamjet && !layout.isScramjet) {
    const tcB = new SolidBuilder();
    const x0 = layout.tailconeX0;
    const x1 = layout.tailconeX1;
    const rBase = layout.coreR * 0.42;
    const steps = hi ? 10 : 6;
    const prof: P2[] = [[x0, 0], [x0, rBase]];
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      prof.push([x0 + (x1 - x0) * f, rBase * Math.pow(1 - f, 0.72)]);
    }
    prof.push([x1, 0]);
    tcB.lathe(alongX(), prof, segs, false);

    // 6 aerodynamic rear exhaust frame deswirl struts
    const rStrut0 = rBase + 0.004;
    const rStrut1 = layout.coreR * 0.96;
    for (let s = 0; s < 6; s++) {
      const az = (s / 6) * Math.PI * 2;
      addLoftedSolid(
        tcB,
        [0, 0.5, 1].map((f) =>
          buildAirfoilStationRing(
            x0 + 0.09,
            rStrut0 + (rStrut1 - rStrut0) * f,
            az,
            0.13,
            0.12,
            0,
            0.1,
            0.02 * f,
            0,
            hi ? 4 : 3
          )
        )
      );
    }
    tailconeMesh = tcB.build();
  }

  // 6. Afterburner / Augmenter Corrugated Thermal Screech Liner + Outer Duct + V-Gutter Flameholders
  const ax0 = layout.abX0;
  const ax1 = layout.abX1;
  const rAbIn = layout.coreR * 0.97;
  const abProfile: P2[] = [[ax0, rAbIn], [ax0, rAbIn + 0.056]];
  const corrSteps = layout.hasAbHardware ? 4 : 2;
  for (let i = 1; i < corrSteps; i++) {
    const fx = ax0 + ((ax1 - ax0) * i) / corrSteps;
    abProfile.push([fx - 0.018, rAbIn + 0.046], [fx, rAbIn + 0.06], [fx + 0.018, rAbIn + 0.046]);
  }
  abProfile.push([ax1, rAbIn + 0.056], [ax1, rAbIn]);
  for (let i = corrSteps - 1; i >= 1; i--) {
    const fx = ax0 + ((ax1 - ax0) * i) / corrSteps;
    abProfile.push([fx + 0.015, rAbIn - 0.01], [fx - 0.015, rAbIn + 0.004]);
  }
  const abShell = new SolidBuilder().lathe(alongX(), abProfile, segs, true).build();

  let flameholders: MeshData | null = null;
  if (layout.hasAbHardware) {
    const fhB = new SolidBuilder();
    const fhX = ax0 + 0.14;
    for (const rFrac of [0.46, 0.72]) {
      const rf = layout.coreR * rFrac;
      // V-gutter annular flameholder profile (open downstream trough feel via sculpted V ring)
      fhB.lathe(
        alongX(),
        [
          [fhX - 0.045, rf - 0.01],
          [fhX - 0.045, rf + 0.01],
          [fhX + 0.03, rf + 0.034],
          [fhX + 0.03, rf + 0.018],
          [fhX - 0.018, rf],
          [fhX + 0.03, rf - 0.018],
          [fhX + 0.03, rf - 0.034],
        ],
        hi ? 40 : 18,
        true
      );
    }
    flameholders = fhB.build();
  }

  // 7. Propelling Nozzle (Variable C-D Overlapping Turkey-Feather Petals, Sawtooth Chevrons, or Fixed Convergent)
  const nx0 = layout.nozX0;
  const nx1 = layout.nozExitX;
  const rNoz0 = layout.coreR * 0.97;
  const rNozExit = layout.nozExitR;
  const nozB = new SolidBuilder();

  if (cfg.nozzle_type === 'Convergente-Divergente') {
    const nThroatX = nx0 + (nx1 - nx0) * 0.44;
    const rThroat = layout.coreR * (layout.abOpen ? 0.88 : 0.73);
    // Inner continuous convergent-divergent hot gas seal liner
    nozB.lathe(
      alongX(),
      [
        [nx0, rNoz0],
        [nx0, rNoz0 + 0.028],
        [nThroatX, rThroat + 0.03],
        [nx1, rNozExit + 0.022],
        [nx1, rNozExit],
        [nThroatX, rThroat],
      ],
      segs,
      true
    );
    // 16 sculpted external overlapping turkey-feather nozzle petals
    const petals = hi ? 16 : 10;
    const halfSpan = (Math.PI / petals) * 0.92;
    for (let p = 0; p < petals; p++) {
      const az = (p / petals) * Math.PI * 2;
      const rings: P3[][] = [
        [nx0 + 0.005, rNoz0 + 0.032],
        [nThroatX, rThroat + 0.044],
        [nx1 - 0.004, rNozExit + 0.026],
      ].map(([px, pr], idx) => {
        const thick = idx === 1 ? 0.028 : 0.02;
        const aL = az - halfSpan;
        const aR = az + halfSpan;
        return [
          [px, Math.cos(aL) * pr, Math.sin(aL) * pr],
          [px, Math.cos(aR) * pr, Math.sin(aR) * pr],
          [px, Math.cos(aR) * (pr + thick), Math.sin(aR) * (pr + thick)],
          [px, Math.cos(aL) * (pr + thick), Math.sin(aL) * (pr + thick)],
        ];
      });
      addLoftedSolid(nozB, rings);
    }
  } else if (cfg.nozzle_type === 'Chevron Silenciador') {
    const baseEnd = nx0 + (nx1 - nx0) * 0.62;
    const rMid = rNoz0 + (rNozExit - rNoz0) * 0.62;
    nozB.lathe(
      alongX(),
      [
        [nx0, rNoz0],
        [nx0, rNoz0 + 0.044],
        [baseEnd, rMid + 0.036],
        [baseEnd, rMid],
      ],
      segs,
      true
    );
    // 12 triangular sawtooth acoustic chevrons gently immersed into the shear layer
    const chevrons = 12;
    const halfAng = (Math.PI / chevrons) * 0.94;
    for (let ch = 0; ch < chevrons; ch++) {
      const az = (ch / chevrons) * Math.PI * 2;
      const rings: P3[][] = [0, 0.5, 1].map((f) => {
        const span = halfAng * (1 - 0.82 * f);
        const px = baseEnd + GAP * 0.5 + (nx1 - baseEnd) * f;
        const pr = rMid + (rNozExit - rMid) * f - 0.014 * f * f;
        const thick = 0.034 * (1 - 0.55 * f);
        const aL = az - span;
        const aR = az + span;
        return [
          [px, Math.cos(aL) * pr, Math.sin(aL) * pr],
          [px, Math.cos(aR) * pr, Math.sin(aR) * pr],
          [px, Math.cos(aR) * (pr + thick), Math.sin(aR) * (pr + thick)],
          [px, Math.cos(aL) * (pr + thick), Math.sin(aL) * (pr + thick)],
        ];
      });
      addLoftedSolid(nozB, rings);
    }
  } else {
    nozB.lathe(
      alongX(),
      [
        [nx0, rNoz0],
        [nx0, rNoz0 + 0.046],
        [(nx0 + nx1) * 0.5, (rNoz0 + rNozExit) * 0.5 + 0.04],
        [nx1, rNozExit + 0.028],
        [nx1, rNozExit],
        [(nx0 + nx1) * 0.5, (rNoz0 + rNozExit) * 0.5 + 0.004],
      ],
      segs,
      true
    );
  }

  return {
    intakeShell: intakeB.build(),
    intakeLip: intakeLipMesh,
    bypassShell,
    splitterShell,
    ogvVanes,
    compShell: compB.build(),
    compStators: compStatorsMesh,
    combOuterShell,
    combInnerLiner,
    turbShell,
    turbStators: turbStatorsMesh,
    tailconeMesh,
    abShell,
    flameholders,
    nozzleShell: nozB.build(),
  };
}
