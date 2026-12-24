import { describe, expect, it } from 'vitest';
import { DEFAULT_CHASSIS_CONFIG, START_CHASSIS_CONFIG } from '../src/physics/chassisPhysics';
import { ENGINE_EASTER_EGGS } from '../src/physics/easterEggs';
import { DEFAULT_ICE_SAMPLE } from '../src/physics/trackPresets';
import { computeEvDyno } from '../src/physics/evPhysics';
import { computeIceDyno } from '../src/physics/icePhysics';
import {
  buildTrackGeometry,
  computeZeroTo100Sec,
  createTrackRunState,
  estimateTrackLap,
  F1_2026_CIRCUITS,
  formatLapTime,
  stepTrackSimulation,
  TRACK_CIRCUIT_LIST,
  type TrackVehicleInput,
} from '../src/physics/trackSim';
import {
  getTrackPresetByKey,
  getTrackPresetDynoSummary,
  TRACK_PRESET_ENGINES,
} from '../src/physics/trackPresets';
import { TRACK_OUTLINES } from '../src/physics/trackOutlines';
import type { EvConfig, IceConfig } from '../src/types/powertrain';

function makeIceConfig(overrides: Partial<IceConfig> = {}): IceConfig {
  return {
    bore: 86,
    stroke: 86,
    compression_ratio: 10.6,
    max_rpm: 8200,
    combustivel: 'Gasolina 98',
    ciclo: '4T',
    cilindros: 6,
    admissao: 'Turbo',
    turbo_config: 'Paralelo',
    fuel_system: 'Injeção',
    intake_type: 'ITBs',
    intake_material: 'Fibra de Carbono',
    radiator_type: 'Triple-Pass Racing',
    flywheel: 'Aligeirado Cromoly',
    damper: 'Elastómero OEM',
    damper_weight: 2.8,
    gearbox_type: 'DCT',
    gearbox_speeds: 6,
    clutch_type: 'Carbono Multi-Disco',
    final_drive: 3.73,
    exhaust_type: 'Race Titanium',
    exhaust_tips: 'Dupla',
    exhaust_junction: 'X-Pipe',
    exhaust_diameter: 76,
    formato: 'I',
    v_angle: '60',
    material: 'Alumínio',
    piston_material: 'Forged',
    camshaft: 'DOHC',
    valve_type: 'Freevalve',
    num_valvulas: 4,
    turbo_bar: 1.5,
    sc_bar: 0,
    hybrid_type: 'PHEV P2+P4',
    emotor_arch: 'PMSM Radial',
    emotor_kw: 140,
    emotor_winding: 'Hairpin Cobre',
    emotor_cooling: 'Glicol (Camisa)',
    inverter_type: 'SiC Dual 800V',
    hv_voltage: 400,
    battery_arch: 'Sub-Piso',
    battery_chem: 'NMC 811',
    cell_format: 'Prismática',
    battery_kwh: 18,
    hybrid_mode: 'Equilibrado',
    hybrid_enabled: false,
    ...overrides,
  };
}

function makeEvConfig(overrides: Partial<EvConfig> = {}): EvConfig {
  return {
    topology: 'Dual',
    motor_type: 'PMSM',
    stator_diam: 250,
    stack_len: 165,
    poles: 8,
    winding: 'Hairpin Cobre',
    housing_mat: 'Alumínio Fundido',
    rotor_type: 'Neodímio N52 (V-Shape)',
    cooling: 'Óleo Direto',
    bearing_type: 'Cerâmica Si3N4',
    field_weakening: 'Agressivo',
    regen_mode: 'Forte',
    rotor_mass: 14.5,
    voltage: 800,
    inverter: 'SiC Dual',
    current_limit: 750,
    battery_chem: 'NCA Performance',
    battery_kwh: 90,
    cell_format: 'Cilíndrica 4680',
    pack_arch: 'Skateboard (Piso)',
    drive_mode: 'Sport',
    max_rpm: 18000,
    gearbox_type: 'Caixa EV 2V',
    gearbox_speeds: '2',
    diff_type: 'e-LSD Vetorizado',
    final_drive: 9.73,
    ...overrides,
  };
}

describe('trackSim', () => {
  it('provides at least 5 well-known circuits with valid closed geometry', () => {
    expect(TRACK_CIRCUIT_LIST.length).toBeGreaterThanOrEqual(12);
    for (const c of TRACK_CIRCUIT_LIST) {
      const geom = buildTrackGeometry(c.id);
      expect(geom.samples.length).toBeGreaterThan(150);
      expect(Math.abs(geom.totalLengthMeters - c.lengthMeters)).toBeLessThan(1);
      expect(c.corners.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('draws the 23 Formula 1 circuits of 2026 from real outlines, without distortion', () => {
    expect(new Set(F1_2026_CIRCUITS).size).toBe(23);
    for (const id of F1_2026_CIRCUITS) {
      expect(TRACK_OUTLINES[id].length, id).toBeGreaterThan(100);
      const { samples } = buildTrackGeometry(id);
      const steps = samples.map((s, i) => {
        const next = samples[(i + 1) % samples.length];
        return Math.hypot(next.rx - s.rx, next.ry - s.ry);
      });
      // Even steps all the way round, closing on the start line: one scale for x and y, no jumps
      const longest = Math.max(...steps);
      expect(steps.filter((d) => d < longest * 0.6).length, id).toBeLessThan(samples.length * 0.02);
    }
    // Monza and Spa lie on their side, as usually shown: first corner at the left end
    for (const id of ['monza', 'spa'] as const) {
      const geom = buildTrackGeometry(id);
      expect(geom.width / geom.height, id).toBeGreaterThan(1.4);
      expect(geom.samples[Math.round(geom.samples.length * 0.034)].rx, id).toBeLessThan(geom.samples[0].rx);
    }
  });

  it('takes longer in each higher gear on track, and a heavy flywheel costs most in 1st', () => {
    const strip = buildTrackGeometry('drag_strip');
    const gearTimes = (gears: number, rotInertia: number) => {
      const cfg = makeIceConfig({ cilindros: 4, admissao: 'Atmosférico', turbo_bar: 0, gearbox_speeds: gears });
      const dyno = computeIceDyno(cfg, false);
      const input: TrackVehicleInput = {
        mode: 'ice',
        peakPowerKw: dyno.peakPowerKw,
        peakTorqueNm: dyno.peakTorqueNm,
        idleRpm: 900,
        maxRpm: cfg.max_rpm,
        dynoPoints: dyno.points,
        iceConfig: cfg,
        rotInertia,
        chassisConfig: DEFAULT_CHASSIS_CONFIG,
      };
      const est = estimateTrackLap(strip, input);
      const run = createTrackRunState(strip, est, input, 1, 1);
      run.running = true;
      const times: number[] = [];
      let since = 0;
      for (let i = 0; i < 20000 && !run.lapFinished; i++) {
        const gear = run.gear;
        stepTrackSimulation(run, strip, est, input, 0.02);
        if (run.gear > gear) {
          times.push(run.elapsedSec - since);
          since = run.elapsedSec;
        }
      }
      return times;
    };
    for (const gears of [6, 9]) {
      const times = gearTimes(gears, 0.15);
      expect(times.length).toBeGreaterThanOrEqual(4);
      // 1st also holds the launch, so the climb is checked from 2nd on
      for (let i = 2; i < times.length; i++) expect(times[i]).toBeGreaterThan(times[i - 1]);
      const heavy = gearTimes(gears, 0.6);
      const last = times.length - 2;
      expect(heavy[0] / times[0]).toBeGreaterThan(heavy[last] / times[last]);
    }
  });

  it('gives a tiny engine something light to pull', () => {
    const cfg = makeIceConfig({ cilindros: 1, bore: 40, stroke: 39, admissao: 'Atmosférico', turbo_bar: 0 });
    const dyno = computeIceDyno(cfg, false);
    const est = estimateTrackLap(buildTrackGeometry('monza'), {
      mode: 'ice',
      peakPowerKw: dyno.peakPowerKw,
      peakTorqueNm: dyno.peakTorqueNm,
      idleRpm: 900,
      maxRpm: cfg.max_rpm,
      dynoPoints: dyno.points,
      iceConfig: cfg,
    });
    expect(est.resolvedMassKg).toBeLessThan(400);
    expect(est.estLapTimeSec).toBeLessThan(420);
  });

  it('estimates faster Monza lap for a high-power track build than a city build', () => {
    const monza = buildTrackGeometry('monza');

    const trackCfg = makeIceConfig();
    const trackDyno = computeIceDyno(trackCfg, false);
    const fastInput: TrackVehicleInput = {
      mode: 'ice',
      archetypeId: 'track',
      vehicleWeightTonnes: 1.35,
      peakPowerKw: trackDyno.peakPowerKw,
      peakTorqueNm: trackDyno.peakTorqueNm,
      idleRpm: 900,
      maxRpm: trackCfg.max_rpm,
      dynoPoints: trackDyno.points,
      iceConfig: trackCfg,
    };

    const cityCfg = makeIceConfig({
      cilindros: 3,
      bore: 74,
      stroke: 80,
      admissao: 'Atmosférico',
      turbo_bar: 0,
      max_rpm: 6200,
    });
    const cityDyno = computeIceDyno(cityCfg, false);
    const slowInput: TrackVehicleInput = {
      mode: 'ice',
      archetypeId: 'city',
      vehicleWeightTonnes: 1.2,
      peakPowerKw: cityDyno.peakPowerKw,
      peakTorqueNm: cityDyno.peakTorqueNm,
      idleRpm: 800,
      maxRpm: cityCfg.max_rpm,
      dynoPoints: cityDyno.points,
      iceConfig: cityCfg,
    };

    const fastEst = estimateTrackLap(monza, fastInput);
    const slowEst = estimateTrackLap(monza, slowInput);

    expect(fastEst.estTopSpeedKmh).toBeGreaterThan(slowEst.estTopSpeedKmh);
    expect(fastEst.estLapTimeSec).toBeLessThan(slowEst.estLapTimeSec);
    expect(fastEst.estSectorTimesSec.reduce((a, b) => a + b, 0)).toBeCloseTo(
      fastEst.estLapTimeSec,
      1
    );
  });

  it('completes a simulated EV lap at Laguna Seca with all 3 sectors and performance stats', () => {
    const laguna = buildTrackGeometry('laguna_seca');
    const evCfg = makeEvConfig();
    const evDyno = computeEvDyno(evCfg);
    const input: TrackVehicleInput = {
      mode: 'electric',
      archetypeId: 'supercar',
      vehicleWeightTonnes: 1.85,
      peakPowerKw: evDyno.peakPowerKw,
      peakTorqueNm: evDyno.peakTorqueNm,
      idleRpm: 0,
      maxRpm: evCfg.max_rpm,
      dynoPoints: evDyno.points,
      evConfig: evCfg,
      evEffPct: evDyno.effPct,
    };

    const profile = estimateTrackLap(laguna, input);
    const run = createTrackRunState(laguna, profile, input, 10);
    expect(run.speedMs).toBe(0);
    expect(run.speedKmh).toBe(0);
    expect(run.gear).toBe(1);
    run.running = true;

    let steps = 0;
    while (!run.lapFinished && steps < 600) {
      stepTrackSimulation(run, laguna, profile, input, 0.05);
      steps++;
    }

    expect(run.lapFinished).toBe(true);
    expect(run.progress).toBe(1);
    expect(run.elapsedSec).toBeGreaterThan(40);
    expect(run.elapsedSec).toBeLessThan(200);
    expect(run.sectorTimesSec[0]).not.toBeNull();
    expect(run.sectorTimesSec[1]).not.toBeNull();
    expect(run.sectorTimesSec[2]).not.toBeNull();
    expect(run.peakSpeedKmh).toBeGreaterThan(150);
    expect(run.peakLatG).toBeGreaterThan(0.5);
    expect(run.fuelOrEnergyUsed).toBeGreaterThan(0.1);
    expect(formatLapTime(run.elapsedSec)).toMatch(/^\d+:\d{2}\.\d{2}$/);
  });

  it('derives vehicle mass automatically from engine config when archetype/weight are omitted', () => {
    const spa = buildTrackGeometry('spa');
    const cfg = makeIceConfig();
    const dyno = computeIceDyno(cfg, false);
    const input: TrackVehicleInput = {
      mode: 'ice',
      peakPowerKw: dyno.peakPowerKw,
      peakTorqueNm: dyno.peakTorqueNm,
      idleRpm: 880,
      maxRpm: cfg.max_rpm,
      dynoPoints: dyno.points,
      iceConfig: cfg,
    };

    const est = estimateTrackLap(spa, input);
    expect(est.estLapTimeSec).toBeGreaterThan(70);
    expect(est.estTopSpeedKmh).toBeGreaterThan(180);
    expect(est.powerToWeightKwPerT).toBeGreaterThan(50);
  });

  it('simulates a 3 km standing-start drag strip with overdrive gear support', () => {
    const drag = buildTrackGeometry('drag_strip');
    expect(drag.totalLengthMeters).toBe(3000);
    expect(drag.spec.isDragStrip).toBe(true);
    expect(drag.samples.every((s) => s.kappa === 0)).toBe(true);

    const highPowerCfg = makeIceConfig({
      cilindros: 8,
      turbo_bar: 2.2,
      max_rpm: 8500,
      final_drive: 3.1,
    });
    const dyno = computeIceDyno(highPowerCfg, false);
    const shortInput: TrackVehicleInput = {
      mode: 'ice',
      archetypeId: 'hypercar',
      vehicleWeightTonnes: 1.45,
      peakPowerKw: dyno.peakPowerKw,
      peakTorqueNm: dyno.peakTorqueNm,
      idleRpm: 900,
      maxRpm: highPowerCfg.max_rpm,
      dynoPoints: dyno.points,
      iceConfig: highPowerCfg,
      customGearRatios: [3.6, 2.5, 1.85, 1.4, 1.15, 1.0],
    };
    const overdriveInput: TrackVehicleInput = {
      ...shortInput,
      customGearRatios: [3.6, 2.5, 1.85, 1.25, 0.85, 0.55],
    };

    const shortEst = estimateTrackLap(drag, shortInput);
    const odEst = estimateTrackLap(drag, overdriveInput);
    expect(odEst.estTopSpeedKmh).toBeGreaterThan(shortEst.estTopSpeedKmh);

    const run = createTrackRunState(drag, odEst, overdriveInput, 10);
    expect(run.speedMs).toBe(0);
    expect(run.speedKmh).toBe(0);
    expect(run.gear).toBe(1);
    run.running = true;

    let steps = 0;
    while (!run.lapFinished && steps < 400) {
      stepTrackSimulation(run, drag, odEst, overdriveInput, 0.05);
      steps++;
    }
    expect(run.lapFinished).toBe(true);
    expect(run.progress).toBe(1);
    expect(run.elapsedSec).toBeGreaterThan(15);
    expect(run.elapsedSec).toBeLessThan(80);
    expect(run.peakSpeedKmh).toBeGreaterThan(260);
    expect(run.peakLatG).toBe(0);
    expect(run.sectorTimesSec[0]).not.toBeNull();
    expect(run.sectorTimesSec[1]).not.toBeNull();
    expect(run.sectorTimesSec[2]).not.toBeNull();
  });

  it('provides three predefined Track Sim engines (ICE, Hybrid, Electric) that simulate cleanly', () => {
    expect(TRACK_PRESET_ENGINES.map((p) => p.mode)).toEqual(['ice', 'hybrid', 'electric']);
    expect(getTrackPresetByKey('preset:ice')?.mode).toBe('ice');
    expect(getTrackPresetByKey('preset:hybrid')?.mode).toBe('hybrid');
    expect(getTrackPresetByKey('preset:electric')?.mode).toBe('electric');
    expect(getTrackPresetByKey('saved:1')).toBeNull();

    const monza = buildTrackGeometry('monza');

    for (const preset of TRACK_PRESET_ENGINES) {
      const summary = getTrackPresetDynoSummary(preset);
      expect(summary.peakPowerKw).toBeGreaterThan(100);
      expect(summary.peakTorqueNm).toBeGreaterThan(150);

      let input: TrackVehicleInput;
      if (preset.mode === 'electric') {
        const cfg = preset.config as EvConfig;
        const dyno = computeEvDyno(cfg);
        input = {
          mode: 'electric',
          peakPowerKw: dyno.peakPowerKw,
          peakTorqueNm: dyno.peakTorqueNm,
          idleRpm: 0,
          maxRpm: cfg.max_rpm,
          dynoPoints: dyno.points,
          evConfig: cfg,
          evEffPct: dyno.effPct,
        };
      } else {
        const cfg = preset.config as IceConfig;
        const dyno = computeIceDyno(cfg, preset.mode === 'hybrid');
        input = {
          mode: preset.mode,
          peakPowerKw: dyno.peakPowerKw,
          peakTorqueNm: dyno.peakTorqueNm,
          idleRpm: 880,
          maxRpm: cfg.max_rpm,
          dynoPoints: dyno.points,
          iceConfig: cfg,
        };
      }

      const est = estimateTrackLap(monza, input);
      expect(est.estLapTimeSec).toBeGreaterThan(60);
      expect(est.estTopSpeedKmh).toBeGreaterThan(180);

      const run = createTrackRunState(monza, est, input, 10);
      expect(run.speedMs).toBe(0);
      expect(run.speedKmh).toBe(0);
      expect(run.gear).toBe(1);
      run.running = true;
      let guard = 0;
      while (!run.lapFinished && guard < 800) {
        stepTrackSimulation(run, monza, est, input, 0.05);
        guard++;
      }
      expect(run.lapFinished).toBe(true);
      expect(run.elapsedSec).toBeGreaterThan(50);
    }
  });

  it('simulates multi-lap stints (2 and 5 laps) with flying-start Lap 2+ and standing-start multi-run drag strip', () => {
    const laguna = buildTrackGeometry('laguna_seca');
    const cfg = makeIceConfig();
    const dyno = computeIceDyno(cfg, false);
    const input: TrackVehicleInput = {
      mode: 'ice',
      archetypeId: 'track',
      vehicleWeightTonnes: 1.35,
      peakPowerKw: dyno.peakPowerKw,
      peakTorqueNm: dyno.peakTorqueNm,
      idleRpm: 900,
      maxRpm: cfg.max_rpm,
      dynoPoints: dyno.points,
      iceConfig: cfg,
    };
    const est = estimateTrackLap(laguna, input);

    const run2 = createTrackRunState(laguna, est, input, 10, 2);
    expect(run2.totalLaps).toBe(2);
    expect(run2.currentLap).toBe(1);
    run2.running = true;
    let guard = 0;
    while (!run2.lapFinished && guard < 2000) {
      stepTrackSimulation(run2, laguna, est, input, 0.05);
      guard++;
    }
    expect(run2.lapFinished).toBe(true);
    expect(run2.currentLap).toBe(2);
    expect(run2.lapTimesSec).toHaveLength(2);
    // Flying-start lap 2 should be faster than standing-start lap 1
    expect(run2.lapTimesSec[1]).toBeLessThan(run2.lapTimesSec[0]);
    expect(run2.bestLapTimeSec).toBeCloseTo(run2.lapTimesSec[1], 4);
    expect(run2.elapsedSec).toBeCloseTo(run2.lapTimesSec[0] + run2.lapTimesSec[1], 4);

    // 5-lap run completes all 5 laps cleanly
    const run5 = createTrackRunState(laguna, est, input, 10, 5);
    run5.running = true;
    guard = 0;
    while (!run5.lapFinished && guard < 5000) {
      stepTrackSimulation(run5, laguna, est, input, 0.05);
      guard++;
    }
    expect(run5.lapFinished).toBe(true);
    expect(run5.lapTimesSec).toHaveLength(5);

    // Drag strip ignores multi-lap selection and always completes in 1 standing-start run
    const drag = buildTrackGeometry('drag_strip');
    const dragEst = estimateTrackLap(drag, input);
    const dragRun = createTrackRunState(drag, dragEst, input, 10, 5);
    expect(dragRun.totalLaps).toBe(1);
    dragRun.running = true;
    guard = 0;
    while (!dragRun.lapFinished && guard < 1000) {
      stepTrackSimulation(dragRun, drag, dragEst, input, 0.05);
      guard++;
    }
    expect(dragRun.lapFinished).toBe(true);
    expect(dragRun.currentLap).toBe(1);
    expect(dragRun.lapTimesSec).toHaveLength(1);
  });

  it('estimates valid track laps for every discoverable Easter Egg secret engine', () => {
    const monza = buildTrackGeometry('monza');
    expect(ENGINE_EASTER_EGGS.length).toBeGreaterThan(0);
    for (const egg of ENGINE_EASTER_EGGS) {
      const iceCfg: IceConfig = {
        ...DEFAULT_ICE_SAMPLE,
        ...egg.config,
        ciclo: '4T',
        hybrid_enabled: Boolean(egg.config.hybrid_enabled),
      };
      const dyno = computeIceDyno(iceCfg, Boolean(iceCfg.hybrid_enabled));
      const est = estimateTrackLap(monza, {
        mode: iceCfg.hybrid_enabled ? 'hybrid' : 'ice',
        archetypeId: egg.archetypeId,
        vehicleWeightTonnes: egg.weightT,
        peakPowerKw: dyno.peakPowerKw,
        peakTorqueNm: dyno.peakTorqueNm,
        idleRpm: iceCfg.combustivel?.includes('Diesel') ? 700 : 880,
        maxRpm: iceCfg.max_rpm || 6500,
        dynoPoints: dyno.points,
        iceConfig: iceCfg,
        customGearRatios: iceCfg.gear_ratios,
      });
      expect(est.estLapTimeSec).toBeGreaterThan(45);
      expect(est.estTopSpeedKmh).toBeGreaterThan(150);
    }
  });

  it('uses every gear of the Formula 1 V10 at Spa, and leaves road car gearing alone', () => {
    const spa = buildTrackGeometry('spa');
    const topGearShare = (id: string) => {
      const egg = ENGINE_EASTER_EGGS.find((e) => e.id === id)!;
      const cfg = { ...DEFAULT_ICE_SAMPLE, ...egg.config } as IceConfig;
      const dyno = computeIceDyno(cfg, false);
      const input: TrackVehicleInput = {
        mode: 'ice',
        archetypeId: egg.archetypeId,
        vehicleWeightTonnes: egg.weightT,
        carSpec: egg.carSpec,
        peakPowerKw: dyno.peakPowerKw,
        peakTorqueNm: dyno.peakTorqueNm,
        idleRpm: 880,
        maxRpm: cfg.max_rpm,
        dynoPoints: dyno.points,
        iceConfig: cfg,
        customGearRatios: cfg.gear_ratios,
      };
      const est = estimateTrackLap(spa, input);
      const run = createTrackRunState(spa, est, input, 1, 1);
      run.running = true;
      const used = new Set<number>();
      let rpmIn3rd = 0;
      for (let i = 0; i < 20000 && !run.lapFinished; i++) {
        stepTrackSimulation(run, spa, est, input, 0.02);
        used.add(run.gear);
        if (run.gear === 3 && !rpmIn3rd && run.speedKmh >= 130) rpmIn3rd = run.rpm / run.speedKmh;
      }
      return { used: used.size, maxGears: run.maxGears, rpmIn3rd, cfg };
    };
    const v10 = topGearShare('f1_v10_screaming');
    expect(v10.used).toBe(v10.maxGears);
    // Rpm per km/h of a road car is still gear ratio times its own final drive (0.33 m wheel)
    const gtr = topGearShare('nissan_r35_godzilla');
    const own = (gtr.cfg.gear_ratios![2] * gtr.cfg.final_drive) / 3.6 / (2 * Math.PI * 0.33) * 60;
    expect(gtr.rpmIn3rd / own).toBeCloseTo(1, 1);
  });

  it('laps the Formula 1 V10 close to the real lap records', () => {
    const egg = ENGINE_EASTER_EGGS.find((e) => e.id === 'f1_v10_screaming')!;
    const cfg = { ...DEFAULT_ICE_SAMPLE, ...egg.config } as IceConfig;
    const dyno = computeIceDyno(cfg, false);
    const lap = (id: 'monaco' | 'monza') =>
      estimateTrackLap(buildTrackGeometry(id), {
        mode: 'ice',
        archetypeId: egg.archetypeId,
        vehicleWeightTonnes: egg.weightT,
        carSpec: egg.carSpec,
        peakPowerKw: dyno.peakPowerKw,
        peakTorqueNm: dyno.peakTorqueNm,
        idleRpm: 880,
        maxRpm: cfg.max_rpm,
        dynoPoints: dyno.points,
        iceConfig: cfg,
        customGearRatios: cfg.gear_ratios,
      }).estLapTimeSec;
    // 2004 race laps: Monaco 1:14.4, Monza 1:21.0. These start from a standstill
    expect(Math.abs(lap('monaco') - 74.4)).toBeLessThan(5);
    expect(Math.abs(lap('monza') - 81)).toBeLessThan(5);
  });

  it('uses configured chassis_type aero, weight, grip, and wheel size in Track Sim instead of generic track defaults', () => {
    const monza = buildTrackGeometry('monza');
    const drag = buildTrackGeometry('drag_strip');
    const cfg = makeIceConfig({
      cilindros: 8,
      admissao: 'Turbo',
      turbo_bar: 1.5,
      max_rpm: 8200,
      final_drive: 3.05,
    });
    const dyno = computeIceDyno(cfg, false);
    const baseEngineInput = {
      mode: 'ice' as const,
      peakPowerKw: dyno.peakPowerKw,
      peakTorqueNm: dyno.peakTorqueNm,
      idleRpm: 880,
      maxRpm: cfg.max_rpm,
      dynoPoints: dyno.points,
      iceConfig: cfg,
    };

    const hyperEst = estimateTrackLap(monza, {
      ...baseEngineInput,
      chassisConfig: {
        ...DEFAULT_CHASSIS_CONFIG,
        chassis_type: 'hypercar_monocoque',
        frame_type: 'monocoque_tub',
        chassis_material: 'carbon_monocoque',
        drivetrain_type: 'AWD',
        brake_type: 'carbon_ceramic',
        suspension_type: 'pushrod_track',
        ride_height_mm: -35,
      },
    });
    const coupeEst = estimateTrackLap(monza, {
      ...baseEngineInput,
      chassisConfig: DEFAULT_CHASSIS_CONFIG,
    });
    const truckEst = estimateTrackLap(monza, {
      ...baseEngineInput,
      chassisConfig: {
        ...DEFAULT_CHASSIS_CONFIG,
        chassis_type: 'pickup_truck',
        frame_type: 'ladder_heavy',
        chassis_material: 'mild_steel',
        drivetrain_type: '4WD',
        ride_height_mm: 30,
      },
    });

    expect(hyperEst.resolvedChassisType).toBe('hypercar_monocoque');
    expect(coupeEst.resolvedChassisType).toBe('unibody_coupe');
    expect(truckEst.resolvedChassisType).toBe('pickup_truck');

    expect(hyperEst.resolvedCdA).toBeLessThan(coupeEst.resolvedCdA);
    expect(coupeEst.resolvedCdA).toBeLessThan(truckEst.resolvedCdA);
    expect(hyperEst.estTopSpeedKmh).toBeGreaterThan(coupeEst.estTopSpeedKmh);
    expect(coupeEst.estTopSpeedKmh).toBeGreaterThan(truckEst.estTopSpeedKmh);
    expect(hyperEst.estLapTimeSec).toBeLessThan(coupeEst.estLapTimeSec);
    expect(coupeEst.estLapTimeSec).toBeLessThan(truckEst.estLapTimeSec);

    // Live simulation also reflects chassis aero & reaches equilibrium top speed cleanly
    const coupeInput = { ...baseEngineInput, chassisConfig: DEFAULT_CHASSIS_CONFIG };
    const dragEst = estimateTrackLap(drag, coupeInput);
    const dragRun = createTrackRunState(drag, dragEst, coupeInput, 10);
    dragRun.running = true;
    let steps = 0;
    while (!dragRun.lapFinished && steps < 600) {
      stepTrackSimulation(dragRun, drag, dragEst, coupeInput, 0.05);
      steps++;
    }
    expect(dragRun.lapFinished).toBe(true);
    expect(dragRun.peakSpeedKmh).toBeGreaterThan(260);
    expect(dragRun.peakSpeedKmh).toBeLessThanOrEqual(Math.round(dragEst.estTopSpeedKmh * 1.02));
  });
});

describe('computeZeroTo100Sec', () => {
  const at = (ballast: number, power = 1) => {
    const dyno = computeIceDyno(DEFAULT_ICE_SAMPLE, false);
    return computeZeroTo100Sec({
      mode: 'ice',
      peakPowerKw: dyno.peakPowerKw * power,
      peakTorqueNm: dyno.peakTorqueNm * power,
      idleRpm: 880,
      maxRpm: DEFAULT_ICE_SAMPLE.max_rpm,
      dynoPoints: dyno.points.map((p) => ({ ...p, torqueNm: p.torqueNm * power, powerKw: p.powerKw * power })),
      iceConfig: DEFAULT_ICE_SAMPLE,
      chassisConfig: { ...START_CHASSIS_CONFIG, curb_ballast_kg: ballast },
    });
  };

  it('grows with weight and says when the car never gets there', () => {
    expect(at(80)).toBeGreaterThan(2);
    expect(at(800)!).toBeGreaterThan(at(80)!);
    expect(at(80, 0.01)).toBeNull();
  });
});
