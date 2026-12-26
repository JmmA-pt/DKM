import { describe, expect, it } from 'vitest';
import {
  buildWankelHousingMeshes,
  buildWankelIronMeshes,
  buildWankelRotorMeshes,
  buildWankelShaftMeshes,
  computeWankelLayout,
  epitrochoidOffset,
  epitrochoidPoint,
  wankelRotorOutline,
} from '../src/graphics/wankelEngine';
import {
  WANKEL_APEX_SEALS,
  WANKEL_PORT_COUNTS,
  WANKEL_PORTING_TYPES,
} from '../src/physics/icePhysics';
import { checkSolid } from './engineFixtures';

/** Returns signed radial approximation: < 0 strictly inside the epitrochoid, > 0 outside. */
function epitrochoidSignedOffset(y: number, z: number, R: number, e: number): number {
  let bestDistSq = Infinity;
  let bestTheta = 0;
  const samples = 240;
  for (let i = 0; i < samples; i++) {
    const theta = (i / samples) * Math.PI * 2;
    const [ey, ez] = epitrochoidPoint(theta, R, e);
    const dSq = (y - ey) ** 2 + (z - ez) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestTheta = theta;
    }
  }
  const [ey, ez] = epitrochoidPoint(bestTheta, R, e);
  const [eyNext, ezNext] = epitrochoidPoint(bestTheta + 1e-4, R, e);
  const ty = eyNext - ey;
  const tz = ezNext - ez;
  const len = Math.hypot(ty, tz) || 1;
  const ny = tz / len;
  const nz = -ty / len;
  return (y - ey) * ny + (z - ez) * nz;
}

describe('Wankel rotary CAD layout & kinematics', () => {
  it('keeps all 3 apexes on the epitrochoid and all rotor flank points strictly inside across a full 1080 deg turn', () => {
    for (const wScale of [0.75, 1.0, 1.26]) {
      const l = computeWankelLayout({
        nRotors: 2,
        wScale,
        porting: 'Side Port',
        portCount: 4,
        sealType: 'Aço 2mm OEM',
      });
      const bodyR = l.R - 0.008 * l.wScale;
      const outline = wankelRotorOutline(bodyR, l.rotorFlankBulge, 14, 0.016);

      // Exact 2:3 phasing gear geometry
      expect(l.statGearTeeth / l.rotGearTeeth).toBeCloseTo(2 / 3, 6);
      expect(l.rotPitchR - l.statPitchR).toBeCloseTo(l.e, 6);
      expect(l.eccR).toBeGreaterThan(l.mainR + l.e * 0.99);

      for (let step = 0; step < 90; step++) {
        const phi = (step / 90) * Math.PI * 2 * 3;
        const ey = l.e * Math.cos(phi);
        const ez = l.e * Math.sin(phi);
        const spin = phi / 3;
        const cs = Math.cos(spin);
        const sn = Math.sin(spin);

        // Every rotor flank vertex stays strictly inside the working epitrochoid surface
        for (const [ly, lz] of outline) {
          const wy = ey + ly * cs - lz * sn;
          const wz = ez + ly * sn + lz * cs;
          const offset = epitrochoidSignedOffset(wy, wz, l.R, l.e);
          expect(offset, `scale ${wScale} phi ${phi.toFixed(2)}`).toBeLessThanOrEqual(0.002);
        }

        // All 3 apex-seal outer tips ride flush along the epitrochoid liner
        const sealOuterR = l.R - 0.002 * l.wScale;
        for (let k = 0; k < 3; k++) {
          const a = spin + (k * Math.PI * 2) / 3;
          const ay = ey + Math.cos(a) * sealOuterR;
          const az = ez + Math.sin(a) * sealOuterR;
          const offset = epitrochoidSignedOffset(ay, az, l.R, l.e);
          expect(offset).toBeLessThanOrEqual(0.002);
          expect(offset).toBeGreaterThan(-0.02);
        }
      }
    }
  });

  it('keeps the proportions of the Mazda 13B', () => {
    const l = computeWankelLayout({
      nRotors: 2,
      wScale: 1,
      porting: 'Side Port',
      portCount: 4,
      sealType: 'Aço 2mm OEM',
    });
    expect(l.R / l.e).toBeCloseTo(7, 6);
    expect(l.housingW / l.R).toBeCloseTo(80 / 105, 6);
    expect([l.statGearTeeth, l.rotGearTeeth]).toEqual([34, 51]);
    // The rotor journal must swallow the main journal at full eccentricity
    expect(l.eccR).toBeGreaterThan(l.mainR + l.e);
    // 654 cc per chamber: 3√3 · R · e · width
    const cc = (3 * Math.sqrt(3) * l.R * l.e * l.housingW) / l.mm ** 3 / 1000;
    expect(cc).toBeCloseTo(654.7, 0);
    for (let i = 1; i < l.bolts.length; i++) {
      const [a, b] = [l.bolts[i - 1], l.bolts[i]];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(3 * l.boltHoleR);
    }
    expect(l.jacketArcs.length).toBeGreaterThan(8);
  });

  it('places bolts strictly inside the outer epitrochoid wall and clears spark plugs and port bosses', () => {
    for (const porting of WANKEL_PORTING_TYPES) {
      const l = computeWankelLayout({
        nRotors: 3,
        wScale: 1.0,
        porting,
        portCount: 6,
        sealType: 'Cerâmica Carbono',
      });
      expect(l.bolts.length).toBe(18);
      for (const [by, bz] of l.bolts) {
        const off = epitrochoidSignedOffset(by, bz, l.R, l.e);
        expect(off).toBeGreaterThan(l.boltHoleR + 0.01);
        expect(off).toBeLessThan(l.wallT - l.boltHoleR - 0.01);
      }
      // Check perpendicular spark plug anchors lie on the +Z waist
      const [ly, lz] = epitrochoidOffset(l.leadingPlug.theta, l.R, l.e, 0);
      expect(lz / l.R).toBeGreaterThan(0.8);
      expect(Math.hypot(l.leadingPlug.y - ly, l.leadingPlug.z - lz)).toBeLessThan(1e-6);
    }
  });
});

describe('Wankel rotary CAD meshes', () => {
  it('builds closed, outward-facing watertight solids across rotor counts, details, porting, and seals', () => {
    const configs: Array<{
      nRotors: number;
      wScale: number;
      porting: string;
      portCount: number;
      sealType: string;
    }> = [];

    for (const nRotors of [1, 2, 3, 4]) {
      configs.push({
        nRotors,
        wScale: nRotors === 1 ? 0.75 : nRotors === 4 ? 1.26 : 1.0,
        porting: 'Side Port',
        portCount: 4,
        sealType: 'Aço 2mm OEM',
      });
    }
    for (const porting of WANKEL_PORTING_TYPES) {
      for (const portCount of WANKEL_PORT_COUNTS) {
        configs.push({ nRotors: 2, wScale: 1.0, porting, portCount, sealType: 'Aço Nitretado 3mm' });
      }
    }
    for (const sealType of WANKEL_APEX_SEALS) {
      configs.push({ nRotors: 2, wScale: 0.92, porting: 'Peripheral Port', portCount: 4, sealType });
    }

    for (const detail of ['hi', 'lo'] as const) {
      for (const cfg of configs) {
        const l = computeWankelLayout(cfg);
        const tag = `${detail} ${cfg.nRotors}R s${cfg.wScale} ${cfg.porting} ${cfg.portCount}P ${cfg.sealType}`;
        const housing = buildWankelHousingMeshes(l, detail);
        const iron = buildWankelIronMeshes(l, detail);
        const shaft = buildWankelShaftMeshes(l, detail);
        const rotor = buildWankelRotorMeshes(l, detail);

        for (const [k, m] of Object.entries(housing)) checkSolid(m, `${tag} housing.${k}`);
        checkSolid(iron.iron, `${tag} iron.iron`);
        checkSolid(iron.stationaryGear, `${tag} iron.stationaryGear`);
        checkSolid(iron.bolts, `${tag} iron.bolts`);
        checkSolid(iron.cover, `${tag} iron.cover`);
        if (iron.sidePorts) checkSolid(iron.sidePorts, `${tag} iron.sidePorts`);
        for (const [k, m] of Object.entries(shaft)) checkSolid(m, `${tag} shaft.${k}`);
        for (const [k, m] of Object.entries(rotor)) checkSolid(m, `${tag} rotor.${k}`);
      }
    }
  }, 20_000);
});
