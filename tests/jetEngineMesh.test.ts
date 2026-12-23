import { describe, expect, it } from 'vitest';
import {
  buildAxialRotorMesh,
  buildCentrifugalImpellerMesh,
  buildJetStaticMeshes,
  buildPropellerRotorMesh,
  buildSpinnerConeMesh,
  buildStatorRingMesh,
  computeJetLayout,
} from '../src/graphics/jetEngineMesh';
import { JET_ENGINE_TYPE_SPECS } from '../src/physics/jetPhysics';
import type { JetConfig, JetEngineTypeId } from '../src/types/powertrain';
import { checkSolid } from './engineFixtures';

const ALL_JET_TYPES = Object.keys(JET_ENGINE_TYPE_SPECS) as JetEngineTypeId[];

describe('Jet procedural CAD solids (jetEngineMesh)', () => {
  it.each(ALL_JET_TYPES)('builds ordered axial stations and watertight static solids for %s', (typeId) => {
    const cfg: JetConfig = { ...JET_ENGINE_TYPE_SPECS[typeId].defaultConfig };
    const layout = computeJetLayout(cfg);

    expect(layout.intakeX0).toBeLessThan(layout.intakeX1);
    expect(layout.compX0).toBeLessThan(layout.compX1);
    expect(layout.compX1).toBeLessThan(layout.combX0);
    expect(layout.combX0).toBeLessThan(layout.combX1);
    expect(layout.combX1).toBeLessThan(layout.turbX0);
    expect(layout.turbX0).toBeLessThan(layout.turbX1);
    expect(layout.turbX1).toBeLessThan(layout.abX0);
    expect(layout.abX0).toBeLessThan(layout.abX1);
    expect(layout.abX1).toBeLessThan(layout.nozX0);
    expect(layout.nozX0).toBeLessThan(layout.nozExitX);

    for (const st of [...layout.compStages, ...layout.compStators, ...layout.turbStages, ...layout.turbStators]) {
      expect(st.rHub).toBeGreaterThan(0.04);
      expect(st.rTip).toBeGreaterThan(st.rHub);
      expect(st.rTip).toBeLessThanOrEqual(layout.coreR * 1.02);
    }

    const meshes = buildJetStaticMeshes(layout, cfg, 'hi');
    checkSolid(meshes.intakeShell, `${typeId} intakeShell`);
    if (meshes.intakeLip) checkSolid(meshes.intakeLip, `${typeId} intakeLip`);
    if (meshes.bypassShell) checkSolid(meshes.bypassShell, `${typeId} bypassShell`);
    if (meshes.splitterShell) checkSolid(meshes.splitterShell, `${typeId} splitterShell`);
    if (meshes.ogvVanes) checkSolid(meshes.ogvVanes, `${typeId} ogvVanes`);
    checkSolid(meshes.compShell, `${typeId} compShell`);
    if (meshes.compStators) checkSolid(meshes.compStators, `${typeId} compStators`);
    checkSolid(meshes.combOuterShell, `${typeId} combOuterShell`);
    checkSolid(meshes.combInnerLiner, `${typeId} combInnerLiner`);
    checkSolid(meshes.turbShell, `${typeId} turbShell`);
    if (meshes.turbStators) checkSolid(meshes.turbStators, `${typeId} turbStators`);
    if (meshes.tailconeMesh) checkSolid(meshes.tailconeMesh, `${typeId} tailconeMesh`);
    checkSolid(meshes.abShell, `${typeId} abShell`);
    if (meshes.flameholders) checkSolid(meshes.flameholders, `${typeId} flameholders`);
    checkSolid(meshes.nozzleShell, `${typeId} nozzleShell`);
  });

  it('builds closed manifold solids for all rotor, impeller, spinner, stator, and nozzle variants in hi and lo detail', () => {
    for (const detail of ['hi', 'lo'] as const) {
      checkSolid(buildSpinnerConeMesh(0.24, 0.36, false, detail), `ogive spinner (${detail})`);
      checkSolid(buildSpinnerConeMesh(0.28, 0.68, true, detail), `supersonic spike (${detail})`);

      checkSolid(
        buildAxialRotorMesh(
          {
            rHub: 0.22,
            rTip: 0.72,
            chord: 0.21,
            blades: 22,
            rootAngle: 0.42,
            tipAngle: 0.98,
            camber: 0.09,
            sweptFan: true,
          },
          detail
        ),
        `wide-chord swept fan blisk (${detail})`
      );

      checkSolid(
        buildAxialRotorMesh(
          {
            rHub: 0.14,
            rTip: 0.31,
            chord: 0.08,
            blades: 28,
            rootAngle: 0.48,
            tipAngle: 0.86,
            camber: 0.11,
          },
          detail
        ),
        `axial turbine stage blisk (${detail})`
      );

      checkSolid(
        buildStatorRingMesh(
          {
            x: -0.45,
            rHub: 0.15,
            rTip: 0.3,
            chord: 0.07,
            blades: 26,
            rootAngle: -0.46,
            tipAngle: -0.68,
            camber: -0.08,
            spool: 1,
          },
          detail
        ),
        `stator ring (${detail})`
      );

      checkSolid(
        buildCentrifugalImpellerMesh(0.14, 0.38, 0.36, detail),
        `centrifugal impeller (${detail})`
      );

      checkSolid(
        buildPropellerRotorMesh(0.16, 0.98, 6, 1, false, detail),
        `turboprop rotor (${detail})`
      );
      checkSolid(
        buildPropellerRotorMesh(0.16, 0.94, 8, -1, true, detail),
        `contra scimitar propfan rotor (${detail})`
      );
    }

    // Explicitly exercise Chevron Silenciador nozzle solid
    const chevronCfg: JetConfig = {
      ...JET_ENGINE_TYPE_SPECS.turbofan_high.defaultConfig,
      nozzle_type: 'Chevron Silenciador',
    };
    const chevronLayout = computeJetLayout(chevronCfg);
    const chevronMeshes = buildJetStaticMeshes(chevronLayout, chevronCfg, 'hi');
    checkSolid(chevronMeshes.nozzleShell, 'chevron nozzleShell');
  });
});
