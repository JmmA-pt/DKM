import { alongX, alongY, arc, type Frame, type P2, type P3, SolidBuilder } from './solidBuilder';
import type { MeshData } from './webglCore';

/**
 * Pure procedural CAD geometry builders for the Chassis & Driveline 3D viewer.
 * Zero WebGL/DOM dependencies. Every builder returns a closed, outward-facing
 * manifold triangle solid built with SolidBuilder.
 */

const alongZ = (x = 0, y = 0): Frame => ({
  o: [x, y, 0],
  a: [0, 0, 1],
  u: [1, 0, 0],
  v: [0, 1, 0],
});

/** Closed chamfered octagonal (y, z) cross-section centered at (cy, 0). */
function chamferedSection(cy: number, halfH: number, halfW: number, chamfer: number): P2[] {
  const c = Math.min(chamfer, halfH * 0.45, halfW * 0.45);
  return [
    [cy - halfH + c, -halfW],
    [cy - halfH, -halfW + c],
    [cy - halfH, halfW - c],
    [cy - halfH + c, halfW],
    [cy + halfH - c, halfW],
    [cy + halfH, halfW - c],
    [cy + halfH, -halfW + c],
    [cy + halfH - c, -halfW],
  ];
}

/** Smooth bell kick-up arch for clearing front/rear axle suspensions. */
function axleKickup(x: number, axleX: number, halfWidth: number, height: number): number {
  const u = (x - axleX) / Math.max(0.01, halfWidth);
  if (Math.abs(u) >= 1) return 0;
  const s = 0.5 * (1 + Math.cos(Math.PI * u));
  return height * s * s;
}

export interface SweptRailOptions {
  x0: number;
  x1: number;
  frontAxleX: number;
  rearAxleX: number;
  height: number;
  width: number;
  kickupH: number;
  kickupSpan: number;
  stations?: number;
  chamfer?: number;
}

/**
 * Hydroformed chassis frame rail running along X with smooth axle kick-up arches
 * and chamfered box section (closed solid, centered around y=0, z=0).
 */
export function buildSweptFrameRailMesh(opts: SweptRailOptions): MeshData {
  const b = new SolidBuilder();
  const n = Math.max(12, Math.min(48, opts.stations ?? 28));
  const halfH = opts.height * 0.5;
  const halfW = opts.width * 0.5;
  const ch = opts.chamfer ?? Math.min(halfH, halfW) * 0.28;
  const levels = [];
  for (let i = 0; i <= n; i++) {
    const x = opts.x0 + ((opts.x1 - opts.x0) * i) / n;
    const cy =
      axleKickup(x, opts.frontAxleX, opts.kickupSpan, opts.kickupH) +
      axleKickup(x, opts.rearAxleX, opts.kickupSpan * 1.08, opts.kickupH * 1.15);
    // Subtle taper at nose/tail crash zones
    const endFade = Math.min(
      1,
      Math.max(0.72, Math.min((x - opts.x0) / 0.36, (opts.x1 - x) / 0.36) + 0.55)
    );
    levels.push({
      t: x,
      outer: chamferedSection(cy, halfH * endFade, halfW, ch * endFade),
    });
  }
  b.prism(alongX(0, 0), levels);
  return b.build();
}

/**
 * Stamped/CNC conical strut & shock tower dome with lower mounting skirt flange,
 * stepped top camber plate, and open central damper shaft bore.
 */
export function buildShockTowerMesh(rBot = 0.145, rTop = 0.088, height = 0.36, segs = 22): MeshData {
  const b = new SolidBuilder();
  const holeR = rTop * 0.42;
  const wallT = Math.max(0.014, rTop * 0.22);
  const f = alongY(0, 0);
  // Closed CCW revolution profile [y, r] around +Y (outer wall rises, bore descends)
  const profile: P2[] = [
    [0, rBot * 1.18],
    [0.024, rBot * 1.18],
    [0.032, rBot],
    [height * 0.86, rTop * 1.08],
    [height * 0.90, rTop * 1.16],
    [height, rTop * 1.16],
    [height, holeR],
    [height - 0.038, holeR],
    [height - 0.044, rTop - wallT],
    [0.032, rBot - wallT],
    [0, rBot - wallT],
  ];
  b.lathe(f, profile, segs, true);
  return b.build();
}

/**
 * Sculpted carbon/alloy monocoque survival cell tub (hollow upper ring around cockpit)
 * plus chamfered lower skid floor pan. Built along Y with a true cockpit opening.
 */
export function buildMonocoqueTubMesh(
  lenX: number,
  widthZ: number,
  floorH = 0.052,
  wallH = 0.24,
  wallT = 0.085
): MeshData {
  const b = new SolidBuilder();
  const hx = lenX * 0.5;
  const hz = widthZ * 0.5;
  const ch = Math.min(0.08, hx * 0.14, hz * 0.14);

  const rectOct = (rx: number, rz: number, c: number): P2[] => [
    [-rx + c, -rz],
    [rx - c, -rz],
    [rx, -rz + c],
    [rx, rz - c],
    [rx - c, rz],
    [-rx + c, rz],
    [-rx, rz - c],
    [-rx, -rz + c],
  ];

  const outerFloor = rectOct(hx, hz, ch);
  // Solid chamfered lower floor pan
  b.prism(alongY(0, 0), [
    { t: -floorH, outer: rectOct(hx - 0.03, hz - 0.03, ch * 0.8) },
    { t: 0, outer: outerFloor },
  ]);

  // Hollow perimeter tub walls (firewall, sills, rear bulkhead) around cockpit cutout
  const ix = Math.max(0.18, hx - wallT * 1.18);
  const iz = Math.max(0.18, hz - wallT);
  const ic = Math.min(0.06, ix * 0.18, iz * 0.18);
  const innerHole = rectOct(ix, iz, ic).reverse(); // CW hole
  b.prism(alongY(0, 0), [
    { t: 0, outer: outerFloor, holes: [innerHole] },
    { t: wallH, outer: rectOct(hx - 0.025, hz - 0.035, ch * 0.9), holes: [innerHole] },
  ]);
  return b.build();
}

/**
 * Swept front aerodynamic splitter blade with tapered nose curvature and upturned side endplates.
 */
export function buildAeroSplitterMesh(
  chordX = 0.34,
  halfSpanZ = 0.96,
  thickY = 0.032,
  endplateH = 0.11
): MeshData {
  const b = new SolidBuilder();
  // Frame alongY: u = X (nose negative), v = Z
  const pts: P2[] = [];
  const segs = 12;
  for (let i = 0; i <= segs; i++) {
    const f = -1 + (2 * i) / segs;
    const z = f * halfSpanZ;
    const xFront = -chordX * (0.66 + 0.34 * Math.cos(f * Math.PI * 0.44));
    pts.push([xFront, z]);
  }
  pts.push([chordX * 0.25, halfSpanZ * 0.94]);
  pts.push([chordX * 0.25, -halfSpanZ * 0.94]);

  b.prism(alongY(0, 0), [
    { t: -thickY * 0.5, outer: pts },
    { t: thickY * 0.5, outer: pts },
  ]);

  // Upright endplates on both tips
  for (const sgn of [-1, 1]) {
    const z0 = sgn * halfSpanZ - (sgn > 0 ? 0.018 : 0);
    const z1 = z0 + 0.018;
    b.box(-chordX * 0.72, chordX * 0.26, thickY * 0.48, thickY * 0.5 + endplateH, z0, z1, 0.005);
  }
  return b.build();
}

/**
 * Sculpted rising rear Venturi diffuser tray with vertical strake fins.
 */
export function buildRearDiffuserMesh(
  chordX = 0.34,
  halfSpanZ = 0.86,
  riseH = 0.13,
  strakes = 5
): MeshData {
  const b = new SolidBuilder();
  const rampT = 0.024;
  // Ramp extruded along Z (CCW profile in XY: u = X, v = Y)
  const rampProfile: P2[] = [
    [-chordX * 0.5, 0],
    [chordX * 0.5, riseH],
    [chordX * 0.5, riseH + rampT],
    [-chordX * 0.5, rampT],
  ];
  b.prism(alongZ(0, 0), [
    { t: -halfSpanZ, outer: rampProfile },
    { t: halfSpanZ, outer: rampProfile },
  ]);

  // Vertical splitter strakes tucked under the rising ramp
  const count = Math.max(2, strakes);
  for (let i = 0; i < count; i++) {
    const f = count === 1 ? 0 : -1 + (2 * i) / (count - 1);
    const zc = f * (halfSpanZ * 0.88);
    const finH = 0.06 + (1 - Math.abs(f) * 0.25) * 0.04;
    const finProfile: P2[] = [
      [-chordX * 0.48, -0.02],
      [chordX * 0.48, riseH - finH],
      [chordX * 0.48, riseH + rampT * 0.5],
      [-chordX * 0.48, rampT * 0.5],
    ];
    b.prism(alongZ(0, 0), [
      { t: zc - 0.009, outer: finProfile },
      { t: zc + 0.009, outer: finProfile },
    ]);
  }
  return b.build();
}

/**
 * Sweeps a solid circular tube along a 3D polyline with flat closed end caps.
 * Used for helical coilover springs and bent U-shaped anti-roll stabilizer bars.
 */
function addClosedSweptTube(b: SolidBuilder, pts: P3[], radius: number, segs: number): void {
  if (pts.length < 2) return;
  const rings: P3[][] = [];
  const norms: P3[][] = [];

  const sub = (a: P3, c: P3): P3 => [a[0] - c[0], a[1] - c[1], a[2] - c[2]];
  const cross3 = (a: P3, c: P3): P3 => [
    a[1] * c[2] - a[2] * c[1],
    a[2] * c[0] - a[0] * c[2],
    a[0] * c[1] - a[1] * c[0],
  ];
  const norm3 = (v: P3): P3 => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };

  let prevTan: P3 = norm3(sub(pts[1], pts[0]));
  const ref: P3 = Math.abs(prevTan[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0];
  let curN: P3 = norm3(cross3(prevTan, ref));

  for (let i = 0; i < pts.length; i++) {
    const tan =
      i === 0
        ? norm3(sub(pts[1], pts[0]))
        : i === pts.length - 1
          ? norm3(sub(pts[i], pts[i - 1]))
          : norm3(sub(pts[i + 1], pts[i - 1]));

    // Parallel transport frame avoids twisting along helixes & bends
    const dot = Math.max(-1, Math.min(1, curN[0] * tan[0] + curN[1] * tan[1] + curN[2] * tan[2]));
    const proj: P3 = [curN[0] - tan[0] * dot, curN[1] - tan[1] * dot, curN[2] - tan[2] * dot];
    curN = norm3(proj);
    const curB = norm3(cross3(tan, curN));
    prevTan = tan;

    const ring: P3[] = [];
    const rN: P3[] = [];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nx = curN[0] * ca + curB[0] * sa;
      const ny = curN[1] * ca + curB[1] * sa;
      const nz = curN[2] * ca + curB[2] * sa;
      ring.push([pts[i][0] + nx * radius, pts[i][1] + ny * radius, pts[i][2] + nz * radius]);
      rN.push([nx, ny, nz]);
    }
    rings.push(ring);
    norms.push(rN);
  }

  for (let i = 0; i < rings.length - 1; i++) {
    for (let s = 0; s < segs; s++) {
      const t = (s + 1) % segs;
      b.quad(
        [rings[i][s], rings[i + 1][s], rings[i + 1][t], rings[i][t]],
        [norms[i][s], norms[i + 1][s], norms[i + 1][t], norms[i][t]]
      );
    }
  }

  // Flat closed end caps
  const tStart = norm3(sub(pts[0], pts[1]));
  const tEnd = norm3(sub(pts[pts.length - 1], pts[pts.length - 2]));
  for (let s = 0; s < segs; s++) {
    const t = (s + 1) % segs;
    b.tri([pts[0], rings[0][t], rings[0][s]], [tStart, tStart, tStart]);
    b.tri(
      [pts[pts.length - 1], rings[rings.length - 1][s], rings[rings.length - 1][t]],
      [tEnd, tEnd, tEnd]
    );
  }
  void prevTan;
}

/** True watertight helical coilover spring centered at origin along +Y. */
export function buildHelicalSpringMesh(
  coilR = 0.068,
  height = 0.34,
  wireR = 0.012,
  turns = 6.5,
  segsPerTurn = 14,
  wireSegs = 8
): MeshData {
  const b = new SolidBuilder();
  const total = Math.max(24, Math.round(turns * segsPerTurn));
  const pts: P3[] = [];
  for (let i = 0; i <= total; i++) {
    const u = i / total;
    const ang = u * turns * Math.PI * 2;
    // Slight dead-coil flattening at top/bottom perches like real Eibach/KW springs
    const ease = u < 0.08 ? u * 0.4 : u > 0.92 ? 0.968 + (u - 0.92) * 0.4 : 0.032 + (u - 0.08) * (0.936 / 0.84);
    pts.push([Math.cos(ang) * coilR, -height * 0.5 + ease * height, Math.sin(ang) * coilR]);
  }
  addClosedSweptTube(b, pts, wireR, wireSegs);
  return b.build();
}

/** Bent U-shaped anti-roll stabilizer bar with filleted corner elbows along Z with arms pointing along armDirX. */
export function buildSwayBarMesh(
  halfSpanZ: number,
  armLenX = 0.24,
  radius = 0.024,
  armDirX = 1
): MeshData {
  const b = new SolidBuilder();
  const bendR = Math.min(0.11, halfSpanZ * 0.22, Math.abs(armLenX) * 0.45);
  const pts: P3[] = [];
  pts.push([armDirX * armLenX, 0, -halfSpanZ]);
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI * 0.5);
    pts.push([armDirX * (bendR - bendR * Math.sin(a)), 0, -halfSpanZ + bendR - bendR * Math.cos(a)]);
  }
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI * 0.5);
    pts.push([armDirX * (bendR - bendR * Math.cos(a)), 0, halfSpanZ - bendR + bendR * Math.sin(a)]);
  }
  pts.push([armDirX * armLenX, 0, halfSpanZ]);
  addClosedSweptTube(b, pts, radius, 10);

  // Flattened eyelet tabs at each arm tip
  for (const sgn of [-1, 1]) {
    b.tube(
      alongY(armDirX * armLenX, sgn * halfSpanZ),
      -radius * 0.9,
      radius * 0.9,
      radius * 0.45,
      radius * 1.45,
      10
    );
  }
  return b.build();
}

/**
 * Forged automotive A-arm / wishbone control arm in local coordinates:
 * inner bushing pivot line at z = 0 (`±halfBaseX`), outer ball-joint boss at (0, 0, reachZ).
 */
export function buildWishboneArmMesh(
  halfBaseX = 0.17,
  reachZ = 0.58,
  armThickY = 0.032,
  armWidth = 0.044
): MeshData {
  const b = new SolidBuilder();
  const sgn = reachZ >= 0 ? 1 : -1;
  const bushR = Math.max(0.028, armThickY * 0.95);

  // Helper builds one chamfered tapered strut from (x0, z0) to (x1, z1) extruded in Y
  const addFlatArm = (x0: number, z0: number, x1: number, z1: number, w0: number, w1: number) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 1;
    const px = -dz / len;
    const pz = dx / len;
    const poly: P2[] = [
      [x0 - px * w0, z0 - pz * w0],
      [x0 + px * w0, z0 + pz * w0],
      [x1 + px * w1, z1 + pz * w1],
      [x1 - px * w1, z1 - pz * w1],
    ];
    b.prism(alongY(0, 0), [
      { t: -armThickY * 0.5, outer: poly },
      { t: armThickY * 0.5, outer: poly },
    ]);
  };

  addFlatArm(-halfBaseX, 0, 0, reachZ, armWidth * 0.56, armWidth * 0.44);
  addFlatArm(halfBaseX, 0, 0, reachZ, armWidth * 0.56, armWidth * 0.44);
  // Central stiffening cross-web brace halfway across the A-arm
  addFlatArm(-halfBaseX * 0.56, reachZ * 0.44, halfBaseX * 0.56, reachZ * 0.44, armWidth * 0.34, armWidth * 0.34);

  // Twin inner rubber/spherical bushing barrels along X
  for (const sx of [-halfBaseX, halfBaseX]) {
    b.tube(alongX(0, 0), sx - 0.042, sx + 0.042, bushR * 0.48, bushR, 14);
  }
  // Outer machined ball-joint housing ring (slightly offset to avoid coplanar overlap with arm tips)
  b.tube(alongY(0, reachZ + sgn * 0.004), -armThickY * 0.85, armThickY * 0.85, bushR * 0.42, bushR * 0.96, 14);
  return b.build();
}

/**
 * CNC aluminum steering knuckle / upright centered at wheel axis (0, 0, 0),
 * with genuine central bearing bore, upper/lower ball-joint ears, and caliper mounting lugs.
 */
export function buildKnuckleUprightMesh(
  heightY = 0.42,
  depthX = 0.19,
  thickZ = 0.09,
  boreR = 0.056
): MeshData {
  const b = new SolidBuilder();
  const hy = heightY * 0.5;
  const hx = depthX * 0.5;
  const outer: P2[] = [
    [-hx * 0.55, -hy],
    [hx * 0.55, -hy],
    [hx, -hy * 0.45],
    [hx * 1.15, hy * 0.14], // caliper ear A
    [hx * 0.95, hy * 0.52], // caliper ear B
    [hx * 0.45, hy],
    [-hx * 0.45, hy],
    [-hx * 0.95, hy * 0.40],
    [-hx * 0.90, -hy * 0.40],
  ];
  const hole = arc(0, 0, boreR, Math.PI * 2, 0, 16).slice(0, -1); // CW
  b.prism(alongZ(0, 0), [
    { t: -thickZ * 0.5, outer, holes: [hole] },
    { t: thickZ * 0.5, outer, holes: [hole] },
  ]);
  // Raised wheel-bearing collar boss on outer face
  b.tube(alongZ(0, 0), thickZ * 0.5, thickZ * 0.5 + 0.024, boreR, boreR * 1.38, 16);
  return b.build();
}

/**
 * Ventilated multi-part CAD brake rotor centered at wheel hub (0, 0, 0) around +Z:
 * twin chamfered friction faces separated by radial cooling vane fins + stepped offset bell hat.
 */
export function buildBrakeRotorMesh(
  radius: number,
  brakeType: string,
  segs = 32
): MeshData {
  const b = new SolidBuilder();
  const f = alongZ(0, 0);
  const innerR = radius * 0.54;
  const faceT = brakeType === 'solid_disc' ? 0.032 : 0.014;
  const gap = brakeType === 'solid_disc' ? 0 : 0.018;

  if (brakeType === 'solid_disc') {
    b.tube(f, -faceT * 0.5, faceT * 0.5, innerR, radius, segs);
  } else {
    // Inner & outer friction rings with genuine ventilation air gap
    b.tube(f, -gap * 0.5 - faceT, -gap * 0.5, innerR, radius, segs);
    b.tube(f, gap * 0.5, gap * 0.5 + faceT, innerR, radius, segs);
    // Radial internal cooling vanes bridging the gap
    const vaneCount = brakeType === 'vented_disc' ? 12 : 18;
    const vaneLen = radius - innerR - 0.016;
    const vaneMidR = innerR + (radius - innerR) * 0.5;
    for (let i = 0; i < vaneCount; i++) {
      const a = (i / vaneCount) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const tx = -sa * 0.008;
      const ty = ca * 0.008;
      const x0 = ca * (vaneMidR - vaneLen * 0.5);
      const y0 = sa * (vaneMidR - vaneLen * 0.5);
      const x1 = ca * (vaneMidR + vaneLen * 0.5);
      const y1 = sa * (vaneMidR + vaneLen * 0.5);
      const poly: P2[] = [
        [x0 - tx, y0 - ty],
        [x1 - tx, y1 - ty],
        [x1 + tx, y1 + ty],
        [x0 + tx, y0 + ty],
      ];
      b.prism(f, [
        { t: -gap * 0.5, outer: poly },
        { t: gap * 0.5, outer: poly },
      ]);
    }
  }
  return b.build();
}

/** Stepped offset billet rotor hat/bell + center hub bore centered around +Z. */
export function buildBrakeHatMesh(radius: number, segs = 28): MeshData {
  const b = new SolidBuilder();
  const bellR = radius * 0.54;
  const boreR = radius * 0.21;
  const prof: P2[] = [
    [-0.016, bellR],
    [0.018, bellR],
    [0.024, bellR * 0.88],
    [0.044, bellR * 0.86],
    [0.048, bellR * 0.72],
    [0.048, boreR],
    [0.028, boreR],
    [0.028, bellR * 0.74],
    [-0.016, bellR * 0.78],
  ];
  b.lathe(alongZ(0, 0), prof, segs, true);
  return b.build();
}

/**
 * Curved monoblock racing brake caliper wrapping tightly around rotor perimeter (`rotorR`).
 * Centered around wheel axis (0, 0, 0) at angle 0 (+X side); caller rotates into position.
 */
export function buildBrakeCaliperMesh(
  rotorR: number,
  pistons = 4
): MeshData {
  const b = new SolidBuilder();
  const clampedP = Math.max(2, Math.min(10, Math.round(pistons)));
  const arcRad = 0.58 + clampedP * 0.085;
  const rIn = rotorR * 0.70;
  const rOut = rotorR * 1.13;
  const halfZ = 0.068 + Math.min(6, clampedP) * 0.004;
  const steps = 12;

  const outerArc = arc(0, 0, rOut, -arcRad * 0.5, arcRad * 0.5, steps);
  const innerArc = arc(0, 0, rIn, -arcRad * 0.5, arcRad * 0.5, steps);
  const bodyPoly: P2[] = [...outerArc, ...innerArc.reverse()];

  // Outer & inner opposed caliper piston banks separated over rotor slot
  b.prism(alongZ(0, 0), [
    { t: -halfZ, outer: bodyPoly },
    { t: -0.026, outer: bodyPoly },
  ]);
  b.prism(alongZ(0, 0), [
    { t: 0.026, outer: bodyPoly },
    { t: halfZ, outer: bodyPoly },
  ]);

  // Curved bridge ribs arching over the rotor outer edge uniting both caliper halves
  const rBridgeIn = rotorR * 1.02;
  const rBridgeOut = rOut + 0.006;
  const bridges = clampedP >= 6 ? 3 : 2;
  for (let i = 0; i < bridges; i++) {
    const aMid = -arcRad * 0.36 + (i * arcRad * 0.72) / (bridges - 1);
    const aW = 0.085;
    const bridgePoly: P2[] = [
      ...arc(0, 0, rBridgeOut, aMid - aW, aMid + aW, 3),
      ...arc(0, 0, rBridgeIn, aMid - aW, aMid + aW, 3).reverse(),
    ];
    b.prism(alongZ(0, 0), [
      { t: -0.026, outer: bridgePoly },
      { t: 0.026, outer: bridgePoly },
    ]);
  }

  // Opposing machined cylindrical piston boss caps protruding subtly on both faces
  const perSide = Math.max(1, Math.min(5, Math.round(clampedP / 2)));
  const rMid = (rIn + rOut) * 0.5;
  for (let pi = 0; pi < perSide; pi++) {
    const a = perSide === 1 ? 0 : -arcRad * 0.34 + (pi * arcRad * 0.68) / (perSide - 1);
    const px = Math.cos(a) * rMid;
    const py = Math.sin(a) * rMid;
    b.cylinder(alongZ(px, py), halfZ, halfZ + 0.016, 0.026, 12);
    b.cylinder(alongZ(px, py), -halfZ - 0.016, -halfZ, 0.026, 12);
  }

  return b.build();
}

/**
 * Cast ribbed differential pumpkin housing with axle output bearing collars and
 * forward pinion snout nose extending along -X (`snoutDirX = -1` front-facing, `+1` rear-facing).
 */
export function buildDiffHousingMesh(snoutDirX = -1): MeshData {
  const b = new SolidBuilder();
  const f = alongZ(0, 0);
  // Central barrel + stepped output collars along Z
  const profile: P2[] = [
    [-0.29, 0.075],
    [-0.29, 0.135],
    [-0.21, 0.145],
    [-0.17, 0.235],
    [0.0, 0.265],
    [0.17, 0.235],
    [0.21, 0.145],
    [0.29, 0.135],
    [0.29, 0.075],
  ];
  b.lathe(f, profile, 22, true);

  // Pinion nose snout pointing toward the driveshaft flange
  const snoutF: Frame = {
    o: [0, 0, 0],
    a: [snoutDirX, 0, 0],
    u: [0, 1, 0],
    v: [0, 0, 1],
  };
  b.lathe(
    snoutF,
    [
      [0.16, 0.055],
      [0.16, 0.118],
      [0.32, 0.082],
      [0.36, 0.105],
      [0.39, 0.105],
      [0.39, 0.055],
    ],
    16,
    true
  );
  return b.build();
}

/**
 * Separate finned differential rear inspection cover plate (explodes outward from housing
 * to expose the spinning hypoid ring gear inside).
 */
export function buildDiffCoverMesh(sideSignX = 1): MeshData {
  const b = new SolidBuilder();
  const baseF: Frame = {
    o: [sideSignX * 0.22, 0, 0],
    a: [sideSignX, 0, 0],
    u: [0, 1, 0],
    v: [0, 0, 1],
  };
  const outer = arc(0, 0, 0.21, 0, Math.PI * 2, 18).slice(0, -1);
  b.prism(baseF, [
    { t: -0.025, outer },
    { t: 0.025, outer: arc(0, 0, 0.19, 0, Math.PI * 2, 18).slice(0, -1) },
  ]);
  // Cooling fins across rear diff cover
  for (let fi = -2; fi <= 2; fi++) {
    const fy = fi * 0.06;
    const hw = Math.sqrt(Math.max(0.01, 0.165 * 0.165 - fy * fy));
    const x0 = sideSignX > 0 ? 0.245 : -0.285;
    const x1 = sideSignX > 0 ? 0.285 : -0.245;
    b.box(x0, x1, fy - 0.010, fy + 0.010, -hw, hw, 0.003);
  }
  return b.build();
}

/**
 * Toothed hypoid differential ring gear with carrier center hub spinning around +Z.
 */
export function buildHypoidRingGearMesh(outerR = 0.205, teeth = 24): MeshData {
  const b = new SolidBuilder();
  const rootR = outerR * 0.87;
  const innerR = outerR * 0.56;
  const pts: P2[] = [];
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const step = (Math.PI * 2) / teeth;
    pts.push(
      [Math.cos(a0) * rootR, Math.sin(a0) * rootR],
      [Math.cos(a0 + step * 0.2) * outerR, Math.sin(a0 + step * 0.2) * outerR],
      [Math.cos(a0 + step * 0.45) * outerR, Math.sin(a0 + step * 0.45) * outerR],
      [Math.cos(a0 + step * 0.65) * rootR, Math.sin(a0 + step * 0.65) * rootR]
    );
  }
  const hole = arc(0, 0, innerR, Math.PI * 2, 0, 18).slice(0, -1); // CW
  b.prism(alongZ(0, 0), [
    { t: -0.026, outer: pts, holes: [hole] },
    { t: 0.026, outer: pts, holes: [hole] },
  ]);
  return b.build();
}

/** Ribbed accordion rubber CV joint bellows boot centered along +Z. */
export function buildCvBootMesh(len = 0.125, rSmall = 0.036, rLarge = 0.068, ribs = 4): MeshData {
  const b = new SolidBuilder();
  const prof: P2[] = [];
  const samples = ribs * 2;
  prof.push([-len * 0.5, rSmall * 0.72]);
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const t = -len * 0.5 + u * len;
    const baseR = rSmall + (rLarge - rSmall) * u;
    const ridge = i % 2 === 1 ? 0.009 : -0.003;
    prof.push([t, Math.max(rSmall * 0.78, baseR + ridge)]);
  }
  prof.push([len * 0.5, rSmall * 0.72]);
  b.lathe(alongZ(0, 0), prof, 16, true);
  return b.build();
}

/** CNC pushrod bellcrank rocker arm with 3 machined pivot bushing barrels. */
export function buildInboardRockerMesh(scale = 1): MeshData {
  const b = new SolidBuilder();
  const s = scale;
  const poly: P2[] = [
    [-0.08 * s, -0.035 * s],
    [0.08 * s, -0.035 * s],
    [0.01 * s, 0.11 * s],
  ];
  b.prism(alongZ(0, 0), [
    { t: -0.016 * s, outer: poly },
    { t: 0.016 * s, outer: poly },
  ]);
  for (const [px, py] of [
    [-0.065 * s, -0.02 * s],
    [0.065 * s, -0.02 * s],
    [0.008 * s, 0.095 * s],
  ]) {
    b.tube(alongZ(px, py), -0.024 * s, 0.024 * s, 0.010 * s, 0.022 * s, 12);
  }
  return b.build();
}
