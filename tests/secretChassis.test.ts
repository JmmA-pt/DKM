import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeChassisMetrics,
  sanitizeChassisConfig,
  START_CHASSIS_CONFIG,
} from '../src/physics/chassisPhysics';
import { ENGINE_EASTER_EGGS } from '../src/physics/easterEggs';
import { computeIcePhysicalDimensionsAndWeight } from '../src/physics/fineTunerPhysics';
import { computeIceDyno } from '../src/physics/icePhysics';
import { SECRET_CHASSIS } from '../src/physics/secretChassis';
import { DEFAULT_ICE_SAMPLE } from '../src/physics/trackPresets';
import { buildTrackGeometry, estimateTrackLap } from '../src/physics/trackSim';
import { appState } from '../src/state/appState';
import type { IceConfig } from '../src/types/powertrain';

describe('chassis of the secret cars', () => {
  it('gives every secret engine a valid chassis with the weight of the real car', () => {
    expect(Object.keys(SECRET_CHASSIS).sort()).toEqual(ENGINE_EASTER_EGGS.map((e) => e.id).sort());
    for (const egg of ENGINE_EASTER_EGGS) {
      const chassis = SECRET_CHASSIS[egg.id];
      expect(sanitizeChassisConfig(chassis), egg.id).toEqual(chassis);
      const cfg = { ...DEFAULT_ICE_SAMPLE, ...egg.config } as IceConfig;
      const kg =
        computeChassisMetrics(chassis).chassisTotalMassKg +
        computeIcePhysicalDimensionsAndWeight(cfg).powertrainWeightKg;
      expect(Math.abs(kg - egg.weightT * 1000), egg.id).toBeLessThan(100);
    }
  });

  it('laps a secret car in the same time whatever is on the chassis page', () => {
    const egg = ENGINE_EASTER_EGGS.find((e) => e.id === 'freedom_v8')!;
    const cfg = { ...DEFAULT_ICE_SAMPLE, ...egg.config } as IceConfig;
    const dyno = computeIceDyno(cfg, false);
    const lap = () =>
      estimateTrackLap(buildTrackGeometry('monza'), {
        mode: 'ice',
        archetypeId: egg.archetypeId,
        vehicleWeightTonnes: egg.weightT,
        peakPowerKw: dyno.peakPowerKw,
        peakTorqueNm: dyno.peakTorqueNm,
        idleRpm: 880,
        maxRpm: cfg.max_rpm,
        dynoPoints: dyno.points,
        iceConfig: cfg,
      }).estLapTimeSec;
    appState.setChassisConfig(START_CHASSIS_CONFIG);
    const onHatch = lap();
    appState.setChassisConfig(SECRET_CHASSIS.f1_v10_screaming);
    expect(lap()).toBe(onHatch);
    appState.resetChassisConfig();
  });
});

describe('chassis when the app opens', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('starts on the default hatch, not on the chassis of the last visit', async () => {
    const store = new Map([['dkm_chassis_config', JSON.stringify(SECRET_CHASSIS.freedom_v8)]]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    vi.resetModules();
    const fresh = (await import('../src/state/appState')).appState;
    expect(sanitizeChassisConfig(START_CHASSIS_CONFIG)).toEqual(START_CHASSIS_CONFIG);
    expect(fresh.getChassisConfig()).toEqual(START_CHASSIS_CONFIG);
  });
});
