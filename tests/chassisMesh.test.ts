import { describe, it } from 'vitest';
import {
  buildAeroSplitterMesh,
  buildBrakeCaliperMesh,
  buildBrakeHatMesh,
  buildBrakeRotorMesh,
  buildCvBootMesh,
  buildDiffCoverMesh,
  buildDiffHousingMesh,
  buildHelicalSpringMesh,
  buildHypoidRingGearMesh,
  buildInboardRockerMesh,
  buildKnuckleUprightMesh,
  buildMonocoqueTubMesh,
  buildRearDiffuserMesh,
  buildShockTowerMesh,
  buildSwayBarMesh,
  buildSweptFrameRailMesh,
  buildWishboneArmMesh,
} from '../src/graphics/chassisMesh';
import { checkSolid } from './engineFixtures';

describe('chassis procedural CAD solids (chassisMesh)', () => {
  it('builds closed, outward-facing manifold solids for frame, tub, towers, and aero parts', () => {
    checkSolid(
      buildSweptFrameRailMesh({
        x0: -2.0,
        x1: 2.0,
        frontAxleX: -1.55,
        rearAxleX: 1.55,
        height: 0.12,
        width: 0.105,
        kickupH: 0.14,
        kickupSpan: 0.44,
      }),
      'swept frame rail'
    );
    checkSolid(buildShockTowerMesh(0.138, 0.084, 0.34, 20), 'shock tower');
    checkSolid(buildMonocoqueTubMesh(1.4, 1.35, 0.052, 0.26, 0.095), 'monocoque tub');
    checkSolid(buildAeroSplitterMesh(0.34, 0.92, 0.034, 0.11), 'aero splitter');
    checkSolid(buildRearDiffuserMesh(0.32, 0.84, 0.13, 5), 'rear diffuser');
  });

  it('builds closed, outward-facing manifold solids for suspension, knuckles, and sway bars', () => {
    checkSolid(buildWishboneArmMesh(0.18, 0.58, 0.032, 0.044), 'lower wishbone +Z');
    checkSolid(buildWishboneArmMesh(0.14, -0.58, 0.026, 0.036), 'upper wishbone -Z');
    checkSolid(buildKnuckleUprightMesh(0.42, 0.19, 0.088, 0.056), 'steering knuckle');
    checkSolid(buildHelicalSpringMesh(0.068, 0.36, 0.013, 6.5, 14, 8), 'helical coilover spring');
    checkSolid(buildSwayBarMesh(0.76, 0.26, 0.024, 1), 'front sway bar');
    checkSolid(buildSwayBarMesh(0.76, 0.26, 0.024, -1), 'rear sway bar');
    checkSolid(buildInboardRockerMesh(1.0), 'inboard bellcrank rocker');
  });

  it('builds closed, outward-facing manifold solids for brakes, differential, and CV boots', () => {
    for (const brakeType of ['solid_disc', 'vented_disc', 'slotted_track', 'floating_6pot', 'carbon_ceramic']) {
      checkSolid(buildBrakeRotorMesh(0.28, brakeType, 28), `brake rotor (${brakeType})`);
    }
    checkSolid(buildBrakeHatMesh(0.28, 24), 'brake hat');
    for (const pistons of [2, 4, 6, 8, 10]) {
      checkSolid(buildBrakeCaliperMesh(0.28, pistons), `brake caliper (${pistons}P)`);
    }
    checkSolid(buildDiffHousingMesh(1), 'front diff housing');
    checkSolid(buildDiffHousingMesh(-1), 'rear diff housing');
    checkSolid(buildDiffCoverMesh(-1), 'front diff cover');
    checkSolid(buildDiffCoverMesh(1), 'rear diff cover');
    checkSolid(buildHypoidRingGearMesh(0.20, 24), 'hypoid ring gear');
    checkSolid(buildCvBootMesh(0.115, 0.036, 0.068, 4), 'cv bellows boot');
  });
});
