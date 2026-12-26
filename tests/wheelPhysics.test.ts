import { describe, expect, it } from 'vitest';
import {
  CHASSIS_BODY_TYPE_SPECS,
  computeChassisMetrics,
  computeChassisTrackDynamics,
  DEFAULT_CHASSIS_CONFIG,
  sanitizeChassisConfig,
  START_CHASSIS_CONFIG,
} from '../src/physics/chassisPhysics';
import { computeIceDyno } from '../src/physics/icePhysics';
import { DEFAULT_ICE_SAMPLE } from '../src/physics/trackPresets';
import { computeZeroTo100Sec } from '../src/physics/trackSim';
import {
  computeWheelEffects,
  growWheelsForBrakes,
  isStockWheels,
  minRimIn,
  sanitizeWheels,
  STOCK_WHEELS,
  tireRadiusMm,
} from '../src/physics/wheelPhysics';
import type { ChassisBodyType, ChassisConfig, TireCompound, WheelSetup } from '../src/types/powertrain';

const BODY_TYPES = Object.keys(CHASSIS_BODY_TYPE_SPECS) as ChassisBodyType[];

/** Small discs, which the stock rims of every body type clear, and no wheel fields at all. */
function bare(chassis_type: ChassisBodyType): ChassisConfig {
  const cfg = { ...DEFAULT_CHASSIS_CONFIG, chassis_type, brake_front_size_mm: 260, brake_rear_size_mm: 240 };
  return { ...cfg };
}

/** Numbers of the metrics without the two fields the wheels brought. */
function oldMetrics(cfg: ChassisConfig) {
  const { tireGripMult, componentMassKg, ...rest } = computeChassisMetrics(cfg);
  const { wheels, ...parts } = componentMassKg;
  return { ...rest, componentMassKg: parts };
}

/** A car with far more torque than its tyres can put down. */
function launchTime(chassis: ChassisConfig): number {
  const dyno = computeIceDyno(DEFAULT_ICE_SAMPLE, false);
  const points = dyno.points.map((p) => ({ ...p, torqueNm: p.torqueNm * 5, powerKw: p.powerKw * 5 }));
  return computeZeroTo100Sec({
    mode: 'ice',
    peakPowerKw: dyno.peakPowerKw * 5,
    peakTorqueNm: dyno.peakTorqueNm * 5,
    idleRpm: 880,
    maxRpm: DEFAULT_ICE_SAMPLE.max_rpm,
    dynoPoints: points,
    iceConfig: DEFAULT_ICE_SAMPLE,
    chassisConfig: chassis,
  })!;
}

describe('stock wheels change nothing', () => {
  it('keeps the numbers from before the wheels existed', () => {
    expect([oldMetrics(DEFAULT_CHASSIS_CONFIG), computeChassisTrackDynamics(DEFAULT_CHASSIS_CONFIG)]).toEqual(
      [{"chassisBodyMassKg": 980, "chassisTotalMassKg": 1143, "totalWeightDeltaKg": 0, "unsprungWeightDeltaKg": 0, "drivetrainLossPct": 11, "drivetrainEfficiency": 0.89, "launchGripMult": 1.034, "lateralGripMult": 1.039, "brakeDecelG": 1.04, "brakeDistance100To0M": 42, "thermalFadeResistancePct": 57, "rideHeightDeltaMm": -15, "chassisScore": 56, "componentMassKg": {"bodyFrame": 980, "drivetrain": 42, "brakes": 48, "diff": 29, "suspension": 44}}, {"archetypeHint": "gt", "cdA": 0.656, "crr": 0.0115, "downforceClA": 0.292, "muBase": 1.2, "brakeBaseG": 1.08, "wheelRadiusM": 0.325, "tankLiters": 58, "refWidthMm": 1880}]
    );
    expect([oldMetrics(START_CHASSIS_CONFIG), computeChassisTrackDynamics(START_CHASSIS_CONFIG)]).toEqual(
      [{"chassisBodyMassKg": 767.7, "chassisTotalMassKg": 902, "totalWeightDeltaKg": -241, "unsprungWeightDeltaKg": -11.5, "drivetrainLossPct": 9, "drivetrainEfficiency": 0.91, "launchGripMult": 0.882, "lateralGripMult": 0.868, "brakeDecelG": 0.86, "brakeDistance100To0M": 49.9, "thermalFadeResistancePct": 47, "rideHeightDeltaMm": 0, "chassisScore": 32, "componentMassKg": {"bodyFrame": 767.7, "drivetrain": 26, "brakes": 34.3, "diff": 26, "suspension": 48}}, {"archetypeHint": "compact_hatch", "cdA": 0.711, "crr": 0.0115, "downforceClA": 0.08, "muBase": 1.08, "brakeBaseG": 1, "wheelRadiusM": 0.305, "tankLiters": 48, "refWidthMm": 1790}]
    );
  });

  it('is exactly neutral on every body type, with the stock set or no wheel fields', () => {
    for (const type of BODY_TYPES) {
      const missing = bare(type);
      const stock = { ...missing, ...STOCK_WHEELS[type] };
      expect(computeChassisMetrics(stock), type).toEqual(computeChassisMetrics(missing));
      expect(computeChassisTrackDynamics(stock), type).toEqual(computeChassisTrackDynamics(missing));
      expect(computeWheelEffects(missing), type).toMatchObject({
        radiusRatio: 1,
        lateral: 1,
        launch: 1,
        brake: 1,
        crr: 1,
        drag: 1,
        fadeBonusPct: 0,
        massDeltaKg: 0,
      });
      expect(isStockWheels(missing), type).toBe(true);
      expect(isStockWheels({ ...stock, wheel_finish: 'gold' }), type).toBe(false);
    }
  });
});

describe('wheel sizes', () => {
  it('measures a tyre and the smallest rim over a disc', () => {
    expect(tireRadiusMm(17, 225, 45)).toBeCloseTo(317.15, 6);
    expect([300, 325, 355, 380, 420].map((d) => minRimIn(d, 'unibody_coupe'))).toEqual([16, 17, 18, 19, 20]);
    expect(minRimIn(280, 'open_wheel_buggy')).toBe(13);
  });

  it('grows a missing rim to clear the discs and keeps the radius', () => {
    const s = sanitizeWheels({}, 'hatch_compact', 355, 325);
    expect([s.wheel_front_in, s.wheel_rear_in]).toEqual([18, 17]);
    const radius = tireRadiusMm(18, s.tire_front_width_mm, s.tire_front_aspect);
    expect(Math.abs(radius / tireRadiusMm(15, 185, 65) - 1)).toBeLessThan(0.02);
    // A rim that was asked for is only raised
    expect(sanitizeWheels({ wheel_front_in: 15 }, 'hatch_compact', 355, 260).tire_front_aspect).toBe(65);
  });

  it('is idempotent and in range for extreme and broken input', () => {
    const values = [undefined, NaN, -999, 0, 13, 17.4, 22, 999, 'x'];
    for (const type of BODY_TYPES) {
      for (const v of values) {
        for (const w of values) {
          const raw = {
            wheel_design: v,
            tire_compound: w,
            wheel_front_in: v,
            wheel_rear_in: w,
            tire_front_width_mm: w,
            tire_rear_width_mm: v,
            tire_front_aspect: v,
            tire_rear_aspect: w,
          } as unknown as Partial<WheelSetup>;
          const s = sanitizeWheels(raw, type, 440, 240);
          expect(sanitizeWheels(s, type, 440, 240)).toEqual(s);
          for (const [rim, width, aspect, disc] of [
            [s.wheel_front_in, s.tire_front_width_mm, s.tire_front_aspect, 440],
            [s.wheel_rear_in, s.tire_rear_width_mm, s.tire_rear_aspect, 240],
          ]) {
            expect(rim).toBeGreaterThanOrEqual(minRimIn(disc, type));
            expect(rim).toBeLessThanOrEqual(22);
            expect((width - 155) % 10).toBe(0);
            expect(width).toBeLessThanOrEqual(355);
            expect(aspect % 5).toBe(0);
            expect(aspect).toBeGreaterThanOrEqual(25);
            expect(aspect).toBeLessThanOrEqual(80);
            expect(tireRadiusMm(rim, width, aspect)).toBeGreaterThanOrEqual(265);
            expect(tireRadiusMm(rim, width, aspect)).toBeLessThanOrEqual(445);
          }
        }
      }
    }
  });

  it('patches the rims when bigger discs no longer fit', () => {
    const cfg = sanitizeChassisConfig(START_CHASSIS_CONFIG);
    expect(growWheelsForBrakes(cfg)).toEqual({});
    const braked = { ...cfg, brake_front_size_mm: 330, brake_rear_size_mm: 300 };
    const patch = growWheelsForBrakes(braked);
    expect([patch.wheel_front_in, patch.wheel_rear_in]).toEqual([17, 16]);
    const after = { ...braked, ...patch } as Required<ChassisConfig>;
    expect(sanitizeChassisConfig(after)).toEqual(after);
    for (const [rim, aspect] of [
      [after.wheel_front_in, after.tire_front_aspect],
      [after.wheel_rear_in, after.tire_rear_aspect],
    ]) {
      expect(Math.abs(tireRadiusMm(rim, 185, aspect) / tireRadiusMm(15, 185, 65) - 1)).toBeLessThan(0.02);
    }
  });
});

describe('wheel and tyre effects', () => {
  const coupe = bare('unibody_coupe');
  const on = (tire_compound: TireCompound) => computeChassisMetrics({ ...coupe, tire_compound });

  it('ranks the compounds in cornering and braking', () => {
    expect(on('slick').lateralGripMult).toBeGreaterThan(on('sport').lateralGripMult);
    expect(on('sport').lateralGripMult).toBeGreaterThan(on('eco').lateralGripMult);
    expect(on('slick').brakeDecelG).toBeGreaterThan(on('sport').brakeDecelG);
    expect(on('sport').brakeDecelG).toBeGreaterThan(on('eco').brakeDecelG);
  });

  it('raises the rolling radius with a bigger driven tyre', () => {
    const radius = (patch: Partial<WheelSetup>) => computeChassisTrackDynamics({ ...coupe, ...patch }).wheelRadiusM;
    expect(radius({ tire_rear_aspect: 60 })).toBeGreaterThan(radius({}));
    expect(radius({ tire_front_aspect: 60 })).toBe(radius({})); // rear drive
  });

  it('saves mass and unsprung mass with carbon rims', () => {
    const steel = computeChassisMetrics({ ...coupe, wheel_material: 'steel' });
    const carbon = computeChassisMetrics({ ...coupe, wheel_material: 'carbon' });
    expect(carbon.chassisTotalMassKg).toBeLessThan(steel.chassisTotalMassKg);
    expect(carbon.unsprungWeightDeltaKg).toBeLessThan(steel.unsprungWeightDeltaKg);
    expect(carbon.componentMassKg.wheels).toBeLessThan(steel.componentMassKg.wheels);
  });

  it('launches a strong rear-drive car quicker on drag tyres than on eco', () => {
    expect(launchTime({ ...coupe, tire_compound: 'drag' })).toBeLessThan(
      launchTime({ ...coupe, tire_compound: 'eco' })
    );
  });

  it('counts the tyre once in the traction limit of the track simulation', () => {
    const hatch = bare('hatch_compact');
    const gain = launchTime(hatch) / launchTime({ ...hatch, tire_compound: 'slick' });
    // The slick launches 27% harder; counting its cornering grip again would make it about 65%
    expect(gain).toBeGreaterThan(1.1);
    expect(gain).toBeLessThan(1.4);
  });
});
