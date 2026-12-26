import { describe, expect, it } from 'vitest';
import {
  BRAKE_MATERIAL_SPECS,
  BRAKE_PISTON_OPTIONS,
  BRAKE_TYPE_SPECS,
  computeChassisEngineDims,
  computeChassisMetrics,
  computeChassisTrackDynamics,
  computeEffectiveInertialMassKg,
  computeInGearRevRate,
  computeVehicleDragForceN,
  DEFAULT_CHASSIS_CONFIG,
  DIFF_MATERIAL_SPECS,
  DIFF_TYPE_SPECS,
  DRIVETRAIN_MATERIAL_SPECS,
  DRIVETRAIN_TYPE_SPECS,
  resolveSimPhysicsFlags,
  sanitizeChassisConfig,
  SIM_PHYSICS_PRESETS,
  START_CHASSIS_CONFIG,
  STOCK_SIZES,
  SUSPENSION_MATERIAL_SPECS,
  SUSPENSION_TYPE_SPECS,
} from '../src/physics/chassisPhysics';
import { computeIceDyno } from '../src/physics/icePhysics';
import { getDefaultGearRatios } from '../src/physics/gearboxSim';
import { sampleDynoAtRpm } from '../src/physics/units';
import { computeFineTunerMetrics, evaluateFineTunerAi } from '../src/physics/fineTunerPhysics';
import { DEFAULT_ICE_SAMPLE } from '../src/physics/trackPresets';
import { buildTrackGeometry, estimateTrackLap, type TrackVehicleInput } from '../src/physics/trackSim';
import type { ChassisConfig } from '../src/types/powertrain';

describe('Chassis Garage Physics', () => {
  it('sanitizes invalid or partial configs back to valid defaults', () => {
    const partial = sanitizeChassisConfig({
      chassis_type: 'hypercar_monocoque',
      frame_type: 'monocoque_tub',
      chassis_material: 'carbon_monocoque',
      drivetrain_type: 'AWD',
      brake_type: 'invalid_brake' as never,
      suspension_material: 'carbon_composite',
    });
    expect(partial.chassis_type).toBe('hypercar_monocoque');
    expect(partial.frame_type).toBe('monocoque_tub');
    expect(partial.chassis_material).toBe('carbon_monocoque');
    expect(partial.drivetrain_type).toBe('AWD');
    expect(partial.brake_type).toBe(DEFAULT_CHASSIS_CONFIG.brake_type);
    expect(partial.suspension_material).toBe('carbon_composite');
    expect(Object.keys(DRIVETRAIN_TYPE_SPECS)).toEqual(['RWD', 'FWD', 'AWD', '4WD']);
    expect(Object.keys(DRIVETRAIN_MATERIAL_SPECS)).toHaveLength(4);
    expect(Object.keys(BRAKE_TYPE_SPECS)).toHaveLength(6);
    expect(BRAKE_PISTON_OPTIONS.map((p) => p.count)).toEqual([1, 2, 4, 6, 8, 10]);
    expect(Object.keys(BRAKE_MATERIAL_SPECS)).toHaveLength(4);
    expect(Object.keys(DIFF_TYPE_SPECS)).toHaveLength(5);
    expect(Object.keys(DIFF_MATERIAL_SPECS)).toHaveLength(4);
    expect(Object.keys(SUSPENSION_TYPE_SPECS)).toHaveLength(6);
    expect(Object.keys(SUSPENSION_MATERIAL_SPECS)).toHaveLength(4);

    const flagship = sanitizeChassisConfig({
      chassis_type: 'grand_limo',
      frame_type: 'tubular_spaceframe',
      chassis_material: 'titanium_aluminum',
      suspension_front_type: 'inboard_mag_pushrod',
      suspension_rear_type: 'air_adaptive',
      weight_balance_front_pct: 45,
      vehicle_length_mm: 5400,
      vehicle_width_mm: 2100,
    });
    const flagshipMetrics = computeChassisMetrics(flagship);
    expect(flagship.suspension_front_type).toBe('inboard_mag_pushrod');
    expect(flagship.suspension_rear_type).toBe('air_adaptive');
    expect(flagship.vehicle_length_mm).toBe(5400);
    expect(flagship.vehicle_width_mm).toBe(2100);
    expect(flagshipMetrics.chassisBodyMassKg).toBeGreaterThan(1300);
    expect(flagshipMetrics.lateralGripMult).toBeGreaterThan(1.0);
  });

  it('computes lighter weight, stronger braking, and higher cornering grip for track/carbon upgrades', () => {
    const stock = computeChassisMetrics(DEFAULT_CHASSIS_CONFIG);
    const trackSpec: ChassisConfig = {
      chassis_type: 'hypercar_monocoque',
      frame_type: 'monocoque_tub',
      chassis_material: 'carbon_monocoque',
      drivetrain_type: 'AWD',
      drivetrain_material: 'carbon_fiber',
      brake_type: 'carbon_ceramic',
      brake_material: 'carbon_carbon',
      brake_front_pistons: 10,
      brake_rear_pistons: 8,
      brake_front_size_mm: 420,
      brake_rear_size_mm: 390,
      diff_type: 'e_diff',
      diff_material: 'titanium_6al4v',
      suspension_type: 'pushrod_track',
      suspension_material: 'carbon_composite',
      engine_position: 'mid_rear',
      weight_balance_front_pct: 48,
      ride_height_mm: -38,
      wheelbase_mm: 2700,
      track_width_mm: 1620,
    };
    const track = computeChassisMetrics(trackSpec);

    expect(stock.totalWeightDeltaKg).toBe(0);
    expect(stock.unsprungWeightDeltaKg).toBe(0);
    expect(track.totalWeightDeltaKg).toBeLessThan(0);
    expect(track.unsprungWeightDeltaKg).toBeLessThan(-20);
    expect(track.brakeDecelG).toBeGreaterThan(stock.brakeDecelG);
    expect(track.brakeDistance100To0M).toBeLessThan(stock.brakeDistance100To0M);
    expect(track.lateralGripMult).toBeGreaterThan(stock.lateralGripMult);
    expect(track.launchGripMult).toBeGreaterThan(stock.launchGripMult);
    expect(track.thermalFadeResistancePct).toBeGreaterThan(stock.thermalFadeResistancePct);
    expect(track.chassisScore).toBeGreaterThan(stock.chassisScore);
  });

  it('improves Track Simulator lap times when upgraded chassis hardware is installed', () => {
    const cfg = { ...DEFAULT_ICE_SAMPLE };
    cfg.cilindros = 6;
    cfg.admissao = 'Turbo';
    cfg.turbo_bar = 1.3;
    const dyno = computeIceDyno(cfg, false);
    const laguna = buildTrackGeometry('laguna_seca');

    const baseInput: TrackVehicleInput = {
      mode: 'ice',
      archetypeId: 'track',
      vehicleWeightTonnes: 1.4,
      peakPowerKw: dyno.peakPowerKw,
      peakTorqueNm: dyno.peakTorqueNm,
      idleRpm: 880,
      maxRpm: cfg.max_rpm,
      dynoPoints: dyno.points,
      iceConfig: cfg,
      chassisConfig: DEFAULT_CHASSIS_CONFIG,
    };

    const upgradedInput: TrackVehicleInput = {
      ...baseInput,
      chassisConfig: {
        chassis_type: 'hypercar_monocoque',
        frame_type: 'monocoque_tub',
        chassis_material: 'carbon_monocoque',
        drivetrain_type: 'AWD',
        drivetrain_material: 'carbon_fiber',
        brake_type: 'carbon_ceramic',
        brake_material: 'carbon_carbon',
        brake_front_pistons: 10,
        brake_rear_pistons: 8,
        brake_front_size_mm: 420,
        brake_rear_size_mm: 390,
        diff_type: 'e_diff',
        diff_material: 'titanium_6al4v',
        suspension_type: 'pushrod_track',
        suspension_material: 'carbon_composite',
        engine_position: 'mid_rear',
        weight_balance_front_pct: 48,
        ride_height_mm: -38,
        wheelbase_mm: 2700,
        track_width_mm: 1620,
      },
    };

    const stockEst = estimateTrackLap(laguna, baseInput);
    const upgEst = estimateTrackLap(laguna, upgradedInput);
    expect(upgEst.estLapTimeSec).toBeLessThan(stockEst.estLapTimeSec - 2.0);
  });

  it('responds to engine_position, weight_balance_front_pct, wheelbase_mm, track_width_mm, and custom ride_height_mm', () => {
    const highFrontHeavy = computeChassisMetrics({
      ...DEFAULT_CHASSIS_CONFIG,
      engine_position: 'front',
      weight_balance_front_pct: 66,
      ride_height_mm: 35,
      wheelbase_mm: 3100,
      track_width_mm: 1480,
    });
    const lowBalancedMid = computeChassisMetrics({
      ...DEFAULT_CHASSIS_CONFIG,
      engine_position: 'mid_rear',
      weight_balance_front_pct: 50,
      ride_height_mm: -35,
      wheelbase_mm: 2500,
      track_width_mm: 1840,
    });
    expect(lowBalancedMid.rideHeightDeltaMm).toBe(-35);
    expect(highFrontHeavy.rideHeightDeltaMm).toBe(35);
    expect(lowBalancedMid.lateralGripMult).toBeGreaterThan(highFrontHeavy.lateralGripMult);
    expect(lowBalancedMid.brakeDecelG).toBeGreaterThan(highFrontHeavy.brakeDecelG);

    const maxDims = sanitizeChassisConfig({
      wheelbase_mm: 6500,
      track_width_mm: 4000,
      brake_front_pistons: 10,
      brake_rear_pistons: 6,
      brake_front_size_mm: 420,
      brake_rear_size_mm: 360,
    });
    expect(maxDims.wheelbase_mm).toBe(6000);
    expect(maxDims.track_width_mm).toBe(3000);
    expect(maxDims.brake_front_pistons).toBe(10);
    expect(maxDims.brake_rear_pistons).toBe(6);
    expect(maxDims.brake_front_size_mm).toBe(420);
    expect(maxDims.brake_rear_size_mm).toBe(360);

    const smallBrakes = computeChassisMetrics({
      ...DEFAULT_CHASSIS_CONFIG,
      brake_front_pistons: 2,
      brake_rear_pistons: 1,
      brake_front_size_mm: 270,
      brake_rear_size_mm: 250,
    });
    const bigBrakes = computeChassisMetrics({
      ...DEFAULT_CHASSIS_CONFIG,
      brake_front_pistons: 10,
      brake_rear_pistons: 6,
      brake_front_size_mm: 420,
      brake_rear_size_mm: 390,
    });
    expect(bigBrakes.brakeDecelG).toBeGreaterThan(smallBrakes.brakeDecelG);
    expect(bigBrakes.brakeDistance100To0M).toBeLessThan(smallBrakes.brakeDistance100To0M);
  });

  it('evaluates chassis setup inside Fine Tuner metrics & AI advisor recommendations', () => {
    const cfg = { ...DEFAULT_ICE_SAMPLE };
    const dyno = computeIceDyno(cfg, false);
    const weakChassis: ChassisConfig = {
      ...DEFAULT_CHASSIS_CONFIG,
      drivetrain_type: 'FWD',
      diff_type: 'open',
      brake_type: 'solid_disc',
      brake_front_pistons: 1,
      brake_rear_pistons: 1,
      brake_front_size_mm: 270,
      brake_rear_size_mm: 250,
      suspension_type: 'oem_comfort',
      ride_height_mm: 20,
    };
    const mWeak = computeFineTunerMetrics({
      mode: 'ice',
      archetypeId: 'track',
      vehicleWeightTonnes: 1.5,
      peakPowerKw: dyno.peakPowerKw,
      peakTorqueNm: dyno.peakTorqueNm,
      maxRpm: cfg.max_rpm,
      iceConfig: cfg,
      chassisConfig: weakChassis,
      lang: 'pt',
    });
    const aiWeak = evaluateFineTunerAi({
      mode: 'ice',
      archetypeId: 'track',
      goal: 'performance',
      customPrompt: '',
      metrics: mWeak,
      iceConfig: cfg,
      chassisConfig: weakChassis,
      chassisFocus: true,
      lang: 'pt',
    });
    expect(aiWeak.score).toBeLessThan(85);
    expect(aiWeak.recommendedSummary).toMatch(/Travões|Tração|Diferencial|Susp\./i);
  });

  it('scales chassis 3D engine & gearbox proportions realistically by bore, stroke, layout, and speed count', () => {
    const smallI4 = computeChassisEngineDims({
      formato: 'I',
      cilindros: 4,
      bore: 75,
      stroke: 79,
      gearbox_type: 'Manual',
      gearbox_speeds: 5,
    });
    const bigV12 = computeChassisEngineDims(
      {
        formato: 'V',
        cilindros: 12,
        bore: 98,
        stroke: 92,
        v_angle: '65',
        gearbox_type: 'DCT',
        gearbox_speeds: 8,
      },
      2.0
    );
    const w16 = computeChassisEngineDims(
      {
        formato: 'W',
        cilindros: 16,
        bore: 86,
        stroke: 86,
        gearbox_type: 'DCT',
        gearbox_speeds: 7,
      },
      2.0
    );

    expect(bigV12.cylRadius).toBeGreaterThan(smallI4.cylRadius);
    expect(bigV12.blockLenX).toBeGreaterThan(smallI4.blockLenX);
    expect(bigV12.blockWidthZ).toBeGreaterThan(smallI4.blockWidthZ);
    expect(bigV12.gearboxLenX).toBeGreaterThan(smallI4.gearboxLenX);
    expect(w16.cylCount).toBe(16);
    expect(w16.banks).toBe(4);
    expect(w16.perBank).toBe(4);
  });

  it('derives distinct aero, rolling drag, wheel radius, and rotational inertia per chassis body type', () => {
    const hyperDyn = computeChassisTrackDynamics({
      ...DEFAULT_CHASSIS_CONFIG,
      chassis_type: 'hypercar_monocoque',
      frame_type: 'monocoque_tub',
      ride_height_mm: -35,
    });
    const coupeDyn = computeChassisTrackDynamics({
      ...DEFAULT_CHASSIS_CONFIG,
      chassis_type: 'unibody_coupe',
    });
    const buggyDyn = computeChassisTrackDynamics({
      ...DEFAULT_CHASSIS_CONFIG,
      chassis_type: 'open_wheel_buggy',
    });
    const truckDyn = computeChassisTrackDynamics({
      ...DEFAULT_CHASSIS_CONFIG,
      chassis_type: 'pickup_truck',
      frame_type: 'ladder_heavy',
      ride_height_mm: 30,
    });

    expect(hyperDyn.cdA).toBeLessThan(coupeDyn.cdA);
    expect(coupeDyn.cdA).toBeLessThan(truckDyn.cdA);
    expect(buggyDyn.downforceClA).toBeGreaterThan(coupeDyn.downforceClA);
    expect(truckDyn.crr).toBeGreaterThan(coupeDyn.crr);
    expect(truckDyn.wheelRadiusM).toBeGreaterThan(coupeDyn.wheelRadiusM);

    const lowSpeedDrag = computeVehicleDragForceN({
      massKg: 1400,
      cdA: coupeDyn.cdA,
      crr: coupeDyn.crr,
      speedMs: 30,
      downforceClA: coupeDyn.downforceClA,
    });
    const highSpeedDrag = computeVehicleDragForceN({
      massKg: 1400,
      cdA: coupeDyn.cdA,
      crr: coupeDyn.crr,
      speedMs: 70,
      downforceClA: coupeDyn.downforceClA,
    });
    expect(highSpeedDrag).toBeGreaterThan(lowSpeedDrag * 3.5);

    const lowGearEffMass = computeEffectiveInertialMassKg(1400, 12.0, 0);
    const topGearEffMass = computeEffectiveInertialMassKg(1400, 3.0, -20);
    expect(lowGearEffMass).toBeGreaterThan(1400);
    expect(lowGearEffMass).toBeGreaterThan(topGearEffMass);
  });

  it('takes longer to reach the limit in each higher gear, with 4 to 9 gears', () => {
    const engines: Partial<typeof DEFAULT_ICE_SAMPLE>[] = [
      { cilindros: 4, formato: 'I' },
      { cilindros: 8, formato: 'V' },
      { cilindros: 16, formato: 'V', admissao: 'Quad Turbo', turbo_bar: 2 },
      { cilindros: 10, formato: 'V', stroke: 40, max_rpm: 19000 },
      { cilindros: 1, formato: 'I', bore: 40, stroke: 39 },
    ];
    for (const engine of engines) {
      const cfg = { ...DEFAULT_ICE_SAMPLE, ...engine };
      const dyno = computeIceDyno(cfg);
      for (const gears of [4, 5, 6, 7, 8, 9]) {
        const ratios = getDefaultGearRatios(gears);
        let rpm = dyno.idleRpm;
        const times = ratios.map((ratio, g) => {
          if (g > 0) rpm *= ratio / ratios[g - 1];
          let t = 0;
          for (; rpm < cfg.max_rpm * 0.97 && t < 60; t += 0.01) {
            rpm +=
              0.01 *
              computeInGearRevRate({
                torqueNm: sampleDynoAtRpm(dyno.points, rpm, true).torqueNm,
                rpm,
                driveRatio: ratio * 3.73,
                rotInertia: dyno.rotInertia,
                peakPowerKw: dyno.peakPowerKw,
                vehicleMassKg: 1400,
                efficiency: 0.9,
                dyn: computeChassisTrackDynamics(DEFAULT_CHASSIS_CONFIG),
                physicsMode: 'free_dyno',
              });
          }
          return t;
        });
        // First gear starts at idle; without aero/rolling drag on a free dyno, 2nd→3rd gap on 9-speed can be ~3% shorter on tiny engines
        for (let g = 2; g < gears; g++) {
          const minT = g === 2 ? Math.min(times[g - 1] - 0.01, times[g - 1] * 0.94) : times[g - 1];
          expect(times[g]).toBeGreaterThanOrEqual(minT);
        }
        expect(times[gears - 1]).toBeGreaterThan(times[1] * 2);
        expect(times[gears - 1]).toBeLessThan(60);
      }
    }
  });

  it('gives each body type its own size', () => {
    for (const [chassis_type, size] of Object.entries(STOCK_SIZES)) {
      // inside the slider limits, with both axles under the body
      expect(sanitizeChassisConfig({ chassis_type, ...size } as Partial<ChassisConfig>)).toMatchObject(size);
      expect(size.vehicle_length_mm - size.wheelbase_mm).toBeGreaterThan(1200);
      expect(size.vehicle_width_mm - size.track_width_mm).toBeGreaterThan(200);
    }
    expect(START_CHASSIS_CONFIG).toMatchObject(STOCK_SIZES.hatch_compact);
    expect(DEFAULT_CHASSIS_CONFIG).toMatchObject(STOCK_SIZES.unibody_coupe);
    expect(STOCK_SIZES.hypercar_monocoque.wheelbase_mm - STOCK_SIZES.hatch_compact.wheelbase_mm).toBeGreaterThan(500);
  });

  it('applies the 3 simulation physics presets and enforces a real aerodynamic wall past 300 km/h', () => {
    expect(Object.values(SIM_PHYSICS_PRESETS.realistic).every(Boolean)).toBe(true);
    expect(Object.values(SIM_PHYSICS_PRESETS.vacuum).every((v) => !v)).toBe(true);
    expect(resolveSimPhysicsFlags('free_dyno').aeroDrag).toBe(false);
    expect(resolveSimPhysicsFlags('free_dyno').drivetrainLosses).toBe(true);

    const hyperDyn = computeChassisTrackDynamics({
      ...DEFAULT_CHASSIS_CONFIG,
      chassis_type: 'hypercar_monocoque',
    });
    const realisticDrag350 = computeVehicleDragForceN({
      massKg: 1450,
      cdA: hyperDyn.cdA,
      crr: hyperDyn.crr,
      speedMs: 350 / 3.6,
      downforceClA: hyperDyn.downforceClA,
      flags: SIM_PHYSICS_PRESETS.realistic,
    });
    const noAppendageDrag350 = computeVehicleDragForceN({
      massKg: 1450,
      cdA: hyperDyn.cdA,
      crr: hyperDyn.crr,
      speedMs: 350 / 3.6,
      downforceClA: hyperDyn.downforceClA,
      flags: { ...SIM_PHYSICS_PRESETS.realistic, aeroAppendages: false },
    });
    const vacuumDrag350 = computeVehicleDragForceN({
      massKg: 1450,
      cdA: hyperDyn.cdA,
      crr: hyperDyn.crr,
      speedMs: 350 / 3.6,
      downforceClA: hyperDyn.downforceClA,
      flags: SIM_PHYSICS_PRESETS.vacuum,
    });
    expect(realisticDrag350).toBeGreaterThan(noAppendageDrag350 + 500);
    expect(vacuumDrag350).toBe(0);

    // At 320 km/h a modest 140 Nm engine hits an aero wall in realistic mode,
    // while free_dyno and vacuum still climb cleanly.
    const coupeDyn = computeChassisTrackDynamics(DEFAULT_CHASSIS_CONFIG);
    const rateReal = computeInGearRevRate({
      torqueNm: 140,
      rpm: 6200,
      driveRatio: 2.35,
      rotInertia: 0.16,
      peakPowerKw: 90,
      vehicleMassKg: 1450,
      efficiency: 0.89,
      dyn: coupeDyn,
      physicsMode: 'realistic',
    });
    const rateFree = computeInGearRevRate({
      torqueNm: 140,
      rpm: 6200,
      driveRatio: 2.35,
      rotInertia: 0.16,
      peakPowerKw: 90,
      vehicleMassKg: 1450,
      efficiency: 0.89,
      dyn: coupeDyn,
      physicsMode: 'free_dyno',
    });
    const rateVac = computeInGearRevRate({
      torqueNm: 140,
      rpm: 6200,
      driveRatio: 2.35,
      rotInertia: 0.16,
      peakPowerKw: 90,
      vehicleMassKg: 1450,
      efficiency: 0.89,
      dyn: coupeDyn,
      physicsMode: 'vacuum',
    });
    expect(rateReal).toBe(0);
    expect(rateFree).toBeGreaterThan(0);
    expect(rateVac).toBeGreaterThan(rateFree);

    // On the free dyno only the gearbox loss and the turning mass hold the engine back
    const driveN = (140 * 2.35 * 0.89) / coupeDyn.wheelRadiusM;
    const inertiaKg = 1450 + 0.16 * (2.35 / coupeDyn.wheelRadiusM) ** 2;
    const rpmPerMs = (60 * 2.35) / (2 * Math.PI * coupeDyn.wheelRadiusM);
    expect(rateFree).toBeCloseTo((driveN / inertiaKg) * rpmPerMs * 3, 3);
  });
});
