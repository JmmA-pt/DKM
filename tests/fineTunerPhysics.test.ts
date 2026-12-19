import { describe, expect, it } from 'vitest';
import { EV_I18N } from '../src/i18n/ev';
import { ICE_I18N } from '../src/i18n/ice';
import { matchEngineEasterEgg } from '../src/physics/easterEggs';
import { computeEvDyno, evaluateEvLimits, TOPOLOGY_UNIT_COUNTS } from '../src/physics/evPhysics';
import {
  clampVehicleWeightTonnes,
  computeFineTunerMetrics,
  computeIcePhysicalDimensionsAndWeight,
  evaluateFineTunerAi,
  MAX_VEHICLE_WEIGHT_T,
  MIN_VEHICLE_WEIGHT_T,
  VEHICLE_ARCHETYPES,
} from '../src/physics/fineTunerPhysics';
import {
  evaluateIceLimits,
  FORMAT_CYL_LIMITS,
  WANKEL_APEX_SEALS,
  WANKEL_PORTING_TYPES,
} from '../src/physics/icePhysics';
import type { EvConfig, FineTunerGoal, IceConfig, VehicleArchetypeId } from '../src/types/powertrain';

function makeIce(overrides: Partial<IceConfig> = {}): IceConfig {
  return {
    bore: 86,
    stroke: 86,
    compression_ratio: 10.5,
    max_rpm: 7500,
    combustivel: 'Gasolina 95',
    ciclo: '4T',
    cilindros: 4,
    admissao: 'Atmosférico',
    turbo_config: 'Paralelo',
    fuel_system: 'Injeção',
    intake_type: 'Plenum OEM',
    intake_material: 'Alumínio Fundido',
    radiator_type: 'OEM Alumínio',
    flywheel: 'Monomassa Aço',
    damper: 'Elastómero OEM',
    damper_weight: 3.2,
    gearbox_type: 'Manual',
    gearbox_speeds: 6,
    clutch_type: 'Monodisco Orgânica',
    final_drive: 3.73,
    exhaust_type: 'OEM Catalisador',
    exhaust_tips: 'Dupla',
    exhaust_junction: 'X-Pipe',
    exhaust_diameter: 63,
    formato: 'I',
    v_angle: '60',
    material: 'Alumínio',
    piston_material: 'Alumínio',
    camshaft: 'DOHC',
    valve_type: 'Molas',
    num_valvulas: 4,
    turbo_bar: 0,
    sc_bar: 0,
    hybrid_type: 'PHEV P2+P4',
    emotor_arch: 'PMSM Radial',
    emotor_kw: 165,
    emotor_winding: 'Hairpin Cobre',
    emotor_cooling: 'Glicol (Camisa)',
    inverter_type: 'SiC Dual 800V',
    hv_voltage: 400,
    battery_arch: 'Sub-Piso',
    battery_chem: 'NMC 811',
    cell_format: 'Prismática',
    battery_kwh: 18.5,
    hybrid_mode: 'Equilibrado',
    hybrid_enabled: false,
    ...overrides,
  };
}

describe('fineTunerPhysics', () => {
  it('clamps vehicle weight strictly between 1T and 30T', () => {
    expect(MIN_VEHICLE_WEIGHT_T).toBe(1.0);
    expect(MAX_VEHICLE_WEIGHT_T).toBe(30.0);
    expect(clampVehicleWeightTonnes(0.2)).toBe(1.0);
    expect(clampVehicleWeightTonnes(45)).toBe(30.0);
    expect(clampVehicleWeightTonnes(14.34)).toBe(14.3);
  });

  it('computes length, width, depth and weight scaling with layout and block material', () => {
    const alumI4 = computeIcePhysicalDimensionsAndWeight(makeIce());
    const ironV8 = computeIcePhysicalDimensionsAndWeight(
      makeIce({
        formato: 'V',
        v_angle: '90',
        cilindros: 8,
        bore: 98,
        stroke: 94,
        material: 'Ferro Fundido',
        admissao: 'Biturbo',
      })
    );
    expect(ironV8.coreEngineWeightKg).toBeGreaterThan(alumI4.coreEngineWeightKg);
    expect(ironV8.dimensions.widthMm).toBeGreaterThan(alumI4.dimensions.widthMm);
    expect(ironV8.dimensions.depthMm).toBeGreaterThan(0);
    expect(ironV8.dimensions.lengthMm).toBeGreaterThan(0);
  });

  it('computes autonomy L/100km, MPG and heavy-truck AI suggestions at 28T', () => {
    const cfg = makeIce();
    const metrics = computeFineTunerMetrics({
      mode: 'ice',
      archetypeId: 'truck_heavy',
      vehicleWeightTonnes: 28.0,
      peakPowerKw: 140,
      peakTorqueNm: 205,
      maxRpm: 7500,
      iceConfig: cfg,
      lang: 'en',
    });
    expect(metrics.lPer100Km).toBeGreaterThan(0);
    expect(metrics.mpgUs).toBeCloseTo(235.214583 / metrics.lPer100Km, 1);

    const ai = evaluateFineTunerAi({
      mode: 'ice',
      archetypeId: 'truck_heavy',
      goal: 'towing',
      customPrompt: 'semi 30t diesel',
      metrics,
      iceConfig: cfg,
      lang: 'en',
    });
    expect(ai.recommendedIcePatch?.combustivel).toBe('Diesel');
    expect(ai.tips.length).toBeGreaterThan(0);
    expect(ai.suggestedWeightTonnes).toBe(30.0);
  });

  it('guarantees every ICE AI recommendation passes evaluateIceLimits and valid layout constraints', () => {
    const archetypes = Object.keys(VEHICLE_ARCHETYPES) as VehicleArchetypeId[];
    const goals: FineTunerGoal[] = ['balanced', 'performance', 'economy', 'towing'];
    const harshStartingBases: IceConfig[] = [
      makeIce(),
      makeIce({
        formato: 'V',
        cilindros: 12,
        stroke: 110,
        max_rpm: 11000,
        damper: 'Polia Sólida',
        combustivel: 'Gasolina 91',
      }),
      makeIce({ formato: 'WANKEL', cilindros: 2, ciclo: '4T', max_rpm: 10500 }),
    ];

    for (const base of harshStartingBases) {
      for (const archId of archetypes) {
        const arch = VEHICLE_ARCHETYPES[archId];
        for (const goal of goals) {
          const metrics = computeFineTunerMetrics({
            mode: 'ice',
            archetypeId: archId,
            vehicleWeightTonnes: arch.defaultWeightT,
            peakPowerKw: 180,
            peakTorqueNm: 320,
            maxRpm: base.max_rpm,
            iceConfig: base,
            lang: 'en',
          });
          const ai = evaluateFineTunerAi({
            mode: 'ice',
            archetypeId: archId,
            goal,
            customPrompt: '',
            metrics,
            iceConfig: base,
            lang: 'en',
          });
          const merged: IceConfig = { ...base, ...(ai.recommendedIcePatch || {}) };
          expect(FORMAT_CYL_LIMITS[merged.formato]).toContain(merged.cilindros);
          const limits = evaluateIceLimits(merged, ICE_I18N.en);
          expect(limits.alerta).toBe(false);
        }
      }
    }
  });

  it('guarantees every EV AI recommendation passes evaluateEvLimits and valid UI enums', () => {
    const baseEv: EvConfig = {
      topology: 'Single',
      motor_type: 'PMSM',
      stator_diam: 240,
      stack_len: 165,
      poles: 8,
      winding: 'Hairpin Cobre',
      housing_mat: 'Alumínio Fundido',
      rotor_type: 'Neodímio N52 (V-Shape)',
      cooling: 'Ar (Aletas)',
      bearing_type: 'Aço Padrão',
      field_weakening: 'Conservador',
      regen_mode: 'One-Pedal Alta (180 kW)',
      rotor_mass: 14.5,
      voltage: 400,
      inverter: 'SiC Dual',
      current_limit: 650,
      battery_chem: 'NMC 811',
      battery_kwh: 85,
      cell_format: 'Prismática',
      pack_arch: 'Skateboard (Piso)',
      drive_mode: 'Normal',
      max_rpm: 16000,
      gearbox_type: 'Redutor 1V Direto',
      gearbox_speeds: '1',
      diff_type: 'Diferencial Aberto',
      final_drive: 9.73,
    };

    const archetypes = Object.keys(VEHICLE_ARCHETYPES) as VehicleArchetypeId[];
    const goals: FineTunerGoal[] = ['balanced', 'performance', 'economy', 'towing'];
    for (const archId of archetypes) {
      const arch = VEHICLE_ARCHETYPES[archId];
      for (const goal of goals) {
        const metrics = computeFineTunerMetrics({
          mode: 'electric',
          archetypeId: archId,
          vehicleWeightTonnes: arch.defaultWeightT,
          peakPowerKw: 350,
          peakTorqueNm: 500,
          maxRpm: 16000,
          evConfig: baseEv,
          lang: 'en',
        });
        const ai = evaluateFineTunerAi({
          mode: 'electric',
          archetypeId: archId,
          goal,
          customPrompt: '',
          metrics,
          evConfig: baseEv,
          lang: 'en',
        });
        const merged: EvConfig = { ...baseEv, ...(ai.recommendedEvPatch || {}) };
        expect(Object.keys(TOPOLOGY_UNIT_COUNTS)).toContain(merged.topology);
        const dyno = computeEvDyno(merged);
        const limits = evaluateEvLimits(merged, dyno.peakPowerKw, EV_I18N.en);
        expect(limits.alerta).toBe(false);
      }
    }
  });

  it('adapts AI suggestions dynamically to Portuguese/English car descriptions', () => {
    const base = makeIce();
    const baseMetrics = computeFineTunerMetrics({
      mode: 'ice',
      archetypeId: 'gt',
      vehicleWeightTonnes: 1.8,
      peakPowerKw: 140,
      peakTorqueNm: 205,
      maxRpm: 7500,
      iceConfig: base,
      lang: 'pt',
    });

    const suvRes = evaluateFineTunerAi({
      mode: 'ice',
      archetypeId: 'gt',
      goal: 'balanced',
      customPrompt: 'SUV económico diesel 2.5t',
      metrics: baseMetrics,
      iceConfig: base,
      lang: 'pt',
    });
    expect(suvRes.recommendedIcePatch?.combustivel).toBe('Diesel');
    expect(suvRes.suggestedWeightTonnes).toBe(2.5);

    const driftV8 = evaluateFineTunerAi({
      mode: 'ice',
      archetypeId: 'city',
      goal: 'economy',
      customPrompt: 'desportivo v8 biturbo de corrida',
      metrics: baseMetrics,
      iceConfig: base,
      lang: 'pt',
    });
    expect(driftV8.recommendedIcePatch?.formato).toBe('V');
    expect(driftV8.recommendedIcePatch?.cilindros).toBe(8);
    expect(driftV8.recommendedIcePatch?.admissao).toBe('Biturbo');

    const wankelRes = evaluateFineTunerAi({
      mode: 'ice',
      archetypeId: 'gt',
      goal: 'balanced',
      customPrompt: 'carro de pista wankel rotativo',
      metrics: baseMetrics,
      iceConfig: base,
      lang: 'pt',
    });
    expect(wankelRes.recommendedIcePatch?.formato).toBe('WANKEL');
    expect(WANKEL_PORTING_TYPES).toContain(wankelRes.recommendedIcePatch?.camshaft);
    expect(WANKEL_APEX_SEALS).toContain(wankelRes.recommendedIcePatch?.valve_type);
    expect([4, 6]).toContain(wankelRes.recommendedIcePatch?.num_valvulas);
    expect(wankelRes.recommendedSummary).toContain('WANKEL');
  });

  it('matches "Screaming engine" easter egg to the 19,000 RPM F1 V10 configuration', () => {
    const egg = matchEngineEasterEgg('Screaming engine');
    expect(egg).not.toBeNull();
    expect(egg?.id).toBe('f1_v10_screaming');
    expect(egg?.config.formato).toBe('V');
    expect(egg?.config.cilindros).toBe(10);
    expect(egg?.config.max_rpm).toBe(19000);
    expect(egg?.config.valve_type).toBe('Pneumático');
    expect(egg?.config.gearbox_type).toBe('Sequencial');
    expect(egg?.config.gear_ratios).toEqual([2.85, 2.26, 1.84, 1.54, 1.31, 1.14, 1]);
  });

  it('matches "1.9 Nokia Squid" easter egg to the indestructible 1.9 TDI diesel', () => {
    const egg = matchEngineEasterEgg('1.9 Nokia Squid');
    expect(egg).not.toBeNull();
    expect(egg?.id).toBe('vw_19_tdi_squid');
    expect(egg?.config.formato).toBe('I');
    expect(egg?.config.cilindros).toBe(4);
    expect(egg?.config.bore).toBe(79.5);
    expect(egg?.config.stroke).toBe(95.5);
    expect(egg?.config.combustivel).toBe('Diesel');
    expect(egg?.config.material).toBe('Ferro Fundido');
    expect(egg?.config.camshaft).toBe('SOHC');
  });
});
