import type {
  DynoPoint,
  JetAfterburnerMode,
  JetBladeMaterial,
  JetCombustorType,
  JetConfig,
  JetCycleMode,
  JetDynoResult,
  JetEngineTypeId,
  JetFuelType,
  JetNozzleType,
  JetSpoolConfig,
  JetStationPoint,
} from '../types/powertrain';
import { calcTorqueNm, smoothstep } from './units';

export interface JetEngineTypeSpec {
  id: JetEngineTypeId;
  era: string;
  baseWeightKg: number;
  maxSafeTitC: number;
  minRpm: number;
  maxRpmLimit: number;
  propulsiveEffBonus: number;
  supportsAfterburner: boolean;
  defaultConfig: JetConfig;
}

export const JET_ENGINE_TYPE_SPECS: Record<JetEngineTypeId, JetEngineTypeSpec> = {
  turbojet_centrifugal: {
    id: 'turbojet_centrifugal',
    era: '1939 · Whittle / Heinkel Dawn',
    baseWeightKg: 620,
    maxSafeTitC: 980,
    minRpm: 3000,
    maxRpmLimit: 18000,
    propulsiveEffBonus: 0.78,
    supportsAfterburner: false,
    defaultConfig: {
      engine_type: 'turbojet_centrifugal',
      cycle_mode: 'Turbojato',
      intake_type: 'Subsonic Pitot',
      bpr: 0.0,
      compressor_stages: 2,
      opr: 4.5,
      fan_diam_mm: 780,
      blade_material: 'Liga de Titânio',
      combustor_type: 'Canular',
      fuel_type: 'Jet-A1 (Querosene)',
      tit_c: 880,
      turbine_stages: 1,
      spools: '1 Eixo',
      fuel_flow_pct: 100,
      afterburner: 'Desligado',
      nozzle_type: 'Convergente Fixo',
      max_rpm: 16500,
      reverser: 'closed',
    },
  },
  turbojet_axial: {
    id: 'turbojet_axial',
    era: '1944 · Axial Mach Era',
    baseWeightKg: 1450,
    maxSafeTitC: 1280,
    minRpm: 2800,
    maxRpmLimit: 14000,
    propulsiveEffBonus: 0.90,
    supportsAfterburner: true,
    defaultConfig: {
      engine_type: 'turbojet_axial',
      cycle_mode: 'Turbojato',
      intake_type: 'Supersonic Cone',
      bpr: 0.0,
      compressor_stages: 6,
      opr: 14.0,
      fan_diam_mm: 960,
      blade_material: 'Inconel 718',
      combustor_type: 'Can-Anular',
      fuel_type: 'JP-8 Militar',
      tit_c: 1120,
      turbine_stages: 3,
      spools: '1 Eixo',
      fuel_flow_pct: 100,
      afterburner: 'Pós-Combustor Padrão',
      nozzle_type: 'Convergente-Divergente',
      max_rpm: 11500,
      reverser: 'closed',
    },
  },
  turboprop: {
    id: 'turboprop',
    era: '1953 · Geared Prop-Turbine',
    baseWeightKg: 1080,
    maxSafeTitC: 1320,
    minRpm: 3500,
    maxRpmLimit: 20000,
    propulsiveEffBonus: 1.24,
    supportsAfterburner: false,
    defaultConfig: {
      engine_type: 'turboprop',
      cycle_mode: 'Turboprop',
      intake_type: 'Subsonic Pitot',
      bpr: 2.5,
      compressor_stages: 6,
      opr: 14.0,
      fan_diam_mm: 1750,
      blade_material: 'Compósito Carbono',
      combustor_type: 'Anular',
      fuel_type: 'Jet-A1 (Querosene)',
      tit_c: 1140,
      turbine_stages: 4,
      spools: '2 Eixos',
      fuel_flow_pct: 100,
      afterburner: 'Desligado',
      nozzle_type: 'Convergente Fixo',
      max_rpm: 14500,
      reverser: 'deployed',
    },
  },
  ramjet: {
    id: 'ramjet',
    era: '1958 · Supersonic Athodyd',
    baseWeightKg: 540,
    maxSafeTitC: 1740,
    minRpm: 2500,
    maxRpmLimit: 15000,
    propulsiveEffBonus: 1.12,
    supportsAfterburner: true,
    defaultConfig: {
      engine_type: 'ramjet',
      cycle_mode: 'Ramjet',
      intake_type: 'Supersonic Cone',
      bpr: 0.0,
      compressor_stages: 0,
      opr: 32.0,
      fan_diam_mm: 720,
      blade_material: 'Inconel 718',
      combustor_type: 'Anular',
      fuel_type: 'JP-8 Militar',
      tit_c: 1640,
      turbine_stages: 0,
      spools: '1 Eixo',
      fuel_flow_pct: 125,
      afterburner: 'Pós-Combustor Máx.',
      nozzle_type: 'Convergente-Divergente',
      max_rpm: 14000,
      reverser: 'closed',
    },
  },
  turbofan_low: {
    id: 'turbofan_low',
    era: '1960 · Augmented Fighter',
    baseWeightKg: 1580,
    maxSafeTitC: 1680,
    minRpm: 3000,
    maxRpmLimit: 18000,
    propulsiveEffBonus: 1.04,
    supportsAfterburner: true,
    defaultConfig: {
      engine_type: 'turbofan_low',
      cycle_mode: 'Turbofan',
      intake_type: 'Diverterless DSI',
      bpr: 0.6,
      compressor_stages: 6,
      opr: 28.0,
      fan_diam_mm: 1120,
      blade_material: 'Inconel 718',
      combustor_type: 'Anular',
      fuel_type: 'JP-8 Militar',
      tit_c: 1480,
      turbine_stages: 3,
      spools: '2 Eixos',
      fuel_flow_pct: 105,
      afterburner: 'Pós-Combustor Máx.',
      nozzle_type: 'Convergente-Divergente',
      max_rpm: 14200,
      reverser: 'closed',
    },
  },
  turboramjet: {
    id: 'turboramjet',
    era: '1964 · Mach 3+ Bleed-Bypass',
    baseWeightKg: 2720,
    maxSafeTitC: 1620,
    minRpm: 2600,
    maxRpmLimit: 13000,
    propulsiveEffBonus: 1.18,
    supportsAfterburner: true,
    defaultConfig: {
      engine_type: 'turboramjet',
      cycle_mode: 'Ramjet',
      intake_type: 'Supersonic Cone',
      bpr: 0.3,
      compressor_stages: 6,
      opr: 18.0,
      fan_diam_mm: 1380,
      blade_material: 'Inconel 718',
      combustor_type: 'Anular',
      fuel_type: 'JP-8 Militar',
      tit_c: 1540,
      turbine_stages: 2,
      spools: '1 Eixo',
      fuel_flow_pct: 120,
      afterburner: 'Pós-Combustor Máx.',
      nozzle_type: 'Convergente-Divergente',
      max_rpm: 10500,
      reverser: 'closed',
    },
  },
  turbofan_high: {
    id: 'turbofan_high',
    era: '1969 · Wide-Body Commercial',
    baseWeightKg: 3850,
    maxSafeTitC: 1650,
    minRpm: 2200,
    maxRpmLimit: 14000,
    propulsiveEffBonus: 1.38,
    supportsAfterburner: false,
    defaultConfig: {
      engine_type: 'turbofan_high',
      cycle_mode: 'Turbofan',
      intake_type: 'Subsonic Pitot',
      bpr: 9.6,
      compressor_stages: 6,
      opr: 40.0,
      fan_diam_mm: 1940,
      blade_material: 'Compósito Carbono',
      combustor_type: 'Anular',
      fuel_type: 'SAF Biocombustível',
      tit_c: 1500,
      turbine_stages: 5,
      spools: '3 Eixos',
      fuel_flow_pct: 100,
      afterburner: 'Desligado',
      nozzle_type: 'Chevron Silenciador',
      max_rpm: 10500,
      reverser: 'closed',
    },
  },
  propfan: {
    id: 'propfan',
    era: '1986 · Contra-Rotating Open Rotor',
    baseWeightKg: 1920,
    maxSafeTitC: 1540,
    minRpm: 2400,
    maxRpmLimit: 16000,
    propulsiveEffBonus: 1.34,
    supportsAfterburner: false,
    defaultConfig: {
      engine_type: 'propfan',
      cycle_mode: 'Propfan',
      intake_type: 'Subsonic Pitot',
      bpr: 12.0,
      compressor_stages: 6,
      opr: 36.0,
      fan_diam_mm: 1880,
      blade_material: 'Compósito Carbono',
      combustor_type: 'Anular',
      fuel_type: 'SAF Biocombustível',
      tit_c: 1420,
      turbine_stages: 5,
      spools: '2 Eixos',
      fuel_flow_pct: 100,
      afterburner: 'Desligado',
      nozzle_type: 'Chevron Silenciador',
      max_rpm: 11800,
      reverser: 'closed',
    },
  },
  turbofan_geared: {
    id: 'turbofan_geared',
    era: '2016 · Geared Ultra-High Bypass',
    baseWeightKg: 2850,
    maxSafeTitC: 1720,
    minRpm: 2200,
    maxRpmLimit: 18500,
    propulsiveEffBonus: 1.46,
    supportsAfterburner: false,
    defaultConfig: {
      engine_type: 'turbofan_geared',
      cycle_mode: 'Turbofan',
      intake_type: 'Subsonic Pitot',
      bpr: 12.0,
      compressor_stages: 6,
      opr: 54.0,
      fan_diam_mm: 2000,
      blade_material: 'Compósito Carbono',
      combustor_type: 'Anular',
      fuel_type: 'SAF Biocombustível',
      tit_c: 1520,
      turbine_stages: 6,
      spools: '3 Eixos',
      fuel_flow_pct: 105,
      afterburner: 'Desligado',
      nozzle_type: 'Chevron Silenciador',
      max_rpm: 12800,
      reverser: 'closed',
    },
  },
  scramjet: {
    id: 'scramjet',
    era: '2020 · Hypersonic Mach 6+ Scramjet',
    baseWeightKg: 760,
    maxSafeTitC: 1800,
    minRpm: 4000,
    maxRpmLimit: 24000,
    propulsiveEffBonus: 1.32,
    supportsAfterburner: true,
    defaultConfig: {
      engine_type: 'scramjet',
      cycle_mode: 'Scramjet',
      intake_type: 'Scramjet Wedge',
      bpr: 0.0,
      compressor_stages: 0,
      opr: 140.0,
      fan_diam_mm: 820,
      blade_material: 'Inconel 718',
      combustor_type: 'Anular',
      fuel_type: 'Hidrogénio Líquido',
      tit_c: 1760,
      turbine_stages: 0,
      spools: '1 Eixo',
      fuel_flow_pct: 150,
      afterburner: 'Pós-Combustor Máx.',
      nozzle_type: 'Convergente-Divergente',
      max_rpm: 20000,
      reverser: 'closed',
    },
  },
};

export const JET_ENGINE_TYPE_ORDER: JetEngineTypeId[] = [
  'turbojet_centrifugal', // 1939
  'turbojet_axial',       // 1944
  'turboprop',            // 1953
  'ramjet',               // 1958
  'turbofan_low',         // 1960
  'turboramjet',          // 1964
  'turbofan_high',        // 1969
  'propfan',              // 1986
  'turbofan_geared',      // 2016
  'scramjet',             // 2020
];

const FUEL_ENERGY_MULT: Record<JetFuelType, { thrust: number; tsfc: number; tempDelta: number }> = {
  'Jet-A1 (Querosene)': { thrust: 1.0, tsfc: 1.0, tempDelta: 0 },
  'JP-8 Militar': { thrust: 1.03, tsfc: 1.01, tempDelta: 25 },
  'SAF Biocombustível': { thrust: 0.98, tsfc: 0.97, tempDelta: -18 },
  'Hidrogénio Líquido': { thrust: 1.16, tsfc: 0.42, tempDelta: 65 },
};

const COMBUSTOR_EFF: Record<JetCombustorType, number> = {
  Canular: 0.94,
  'Can-Anular': 0.97,
  Anular: 1.02,
};

const NOZZLE_EFF: Record<JetNozzleType, number> = {
  'Convergente Fixo': 0.96,
  'Convergente-Divergente': 1.04,
  'Chevron Silenciador': 0.99,
};

const AFTERBURNER_MULT: Record<JetAfterburnerMode, { thrustBoost: number; fuelMult: number; egtAddC: number }> = {
  Desligado: { thrustBoost: 1.0, fuelMult: 1.0, egtAddC: 0 },
  'Pós-Combustor Padrão': { thrustBoost: 1.38, fuelMult: 1.92, egtAddC: 480 },
  'Pós-Combustor Máx.': { thrustBoost: 1.64, fuelMult: 2.48, egtAddC: 720 },
};

const BLADE_TEMP_LIMIT: Record<JetBladeMaterial, number> = {
  'Compósito Carbono': 1560,
  'Liga de Titânio': 1420,
  'Inconel 718': 1800,
};

const SPOOL_RESPONSE: Record<JetSpoolConfig, number> = {
  '1 Eixo': 0.85,
  '2 Eixos': 1.05,
  '3 Eixos': 1.22,
};

const CYCLE_PROP_MULT: Record<JetCycleMode, number> = {
  Turbojato: 0.96,
  Turbofan: 1.14,
  Turboprop: 1.24,
  Propfan: 1.32,
  Ramjet: 1.18,
  Scramjet: 1.36,
};

const VALID_CYCLES: JetCycleMode[] = ['Turbojato', 'Turbofan', 'Turboprop', 'Propfan', 'Ramjet', 'Scramjet'];
const VALID_NOZZLES: JetNozzleType[] = ['Convergente Fixo', 'Convergente-Divergente', 'Chevron Silenciador'];

export function getJetSpoolInertia(spools: JetSpoolConfig): number {
  return spools === '1 Eixo' ? 1.35 : spools === '2 Eixos' ? 1.0 : 0.82;
}

export function canJetEngineUseAfterburner(
  cfg: Pick<JetConfig, 'engine_type' | 'cycle_mode'>
): boolean {
  if (cfg.cycle_mode === 'Turboprop' || cfg.cycle_mode === 'Propfan') return false;
  const spec = JET_ENGINE_TYPE_SPECS[cfg.engine_type];
  return Boolean(spec?.supportsAfterburner);
}

export function getDefaultJetConfig(typeId: JetEngineTypeId = 'turbofan_low'): JetConfig {
  const spec = JET_ENGINE_TYPE_SPECS[typeId] ?? JET_ENGINE_TYPE_SPECS.turbofan_low;
  return { ...spec.defaultConfig };
}

export function clampJetConfig(raw: Partial<JetConfig>): JetConfig {
  const typeId: JetEngineTypeId =
    raw.engine_type && raw.engine_type in JET_ENGINE_TYPE_SPECS
      ? raw.engine_type
      : 'turbofan_low';
  const base = getDefaultJetConfig(typeId);
  const spec = JET_ENGINE_TYPE_SPECS[typeId];

  const merged: JetConfig = { ...base, ...raw, engine_type: typeId };
  merged.cycle_mode = VALID_CYCLES.includes(merged.cycle_mode) ? merged.cycle_mode : base.cycle_mode;
  merged.nozzle_type = VALID_NOZZLES.includes(merged.nozzle_type) ? merged.nozzle_type : base.nozzle_type;
  merged.bpr = Math.max(0, Math.min(12, Math.round((Number(merged.bpr) ?? base.bpr) * 10) / 10));

  const rawComp = Number(merged.compressor_stages);
  merged.compressor_stages = Math.max(0, Math.min(6, Number.isFinite(rawComp) ? Math.round(rawComp) : base.compressor_stages));

  merged.opr = Math.max(3, Math.min(1000, Math.round((Number(merged.opr) || base.opr) * 10) / 10));
  merged.fan_diam_mm = Math.max(250, Math.min(2000, Math.round(Number(merged.fan_diam_mm) || base.fan_diam_mm)));
  merged.tit_c = Math.max(750, Math.min(1800, Math.round(Number(merged.tit_c) || base.tit_c)));

  const rawTurb = Number(merged.turbine_stages);
  merged.turbine_stages = Math.max(0, Math.min(6, Number.isFinite(rawTurb) ? Math.round(rawTurb) : base.turbine_stages));

  merged.fuel_flow_pct = Math.max(50, Math.min(150, Math.round(Number(merged.fuel_flow_pct) || base.fuel_flow_pct)));
  merged.max_rpm = Math.max(spec.minRpm, Math.min(25000, Math.round(Number(merged.max_rpm) || base.max_rpm)));
  merged.reverser = merged.reverser === 'deployed' ? 'deployed' : 'closed';
  return merged;
}

/**
 * Computes Brayton-cycle gas turbine thrust, equivalent shaft power, TSFC,
 * exhaust velocity/Mach, and station pressure/temperature profile.
 */
export function computeJetDyno(rawCfg: JetConfig): JetDynoResult {
  const cfg = clampJetConfig(rawCfg);
  const spec = JET_ENGINE_TYPE_SPECS[cfg.engine_type];
  const fuelMeta = FUEL_ENERGY_MULT[cfg.fuel_type] ?? FUEL_ENERGY_MULT['Jet-A1 (Querosene)'];
  const combEff = COMBUSTOR_EFF[cfg.combustor_type] ?? 1.0;
  const nozEff = NOZZLE_EFF[cfg.nozzle_type] ?? 1.0;
  const abMeta = AFTERBURNER_MULT[cfg.afterburner] ?? AFTERBURNER_MULT.Desligado;
  const spoolMult = SPOOL_RESPONSE[cfg.spools] ?? 1.0;
  const cycleMult = CYCLE_PROP_MULT[cfg.cycle_mode] ?? 1.0;

  const isPropCycle = cfg.cycle_mode === 'Turboprop' || cfg.cycle_mode === 'Propfan';
  const abSupported = canJetEngineUseAfterburner(cfg);
  const abActive = abSupported && cfg.afterburner !== 'Desligado';
  const isHypersonic = cfg.cycle_mode === 'Scramjet' || cfg.engine_type === 'scramjet';
  const isRamCycle = cfg.cycle_mode === 'Ramjet' || isHypersonic;

  // Mass airflow scales with intake area (fan_diam_mm^2) & OPR compression density (up to OPR 1000)
  const areaM2 = Math.PI * Math.pow(cfg.fan_diam_mm / 2000, 2);
  const oprDensityFactor = Math.pow(cfg.opr / 12, 0.24);
  const intakeMult =
    cfg.intake_type === 'Scramjet Wedge'
      ? 1.12
      : cfg.intake_type === 'Supersonic Cone'
        ? 1.06
        : cfg.intake_type === 'Diverterless DSI'
          ? 1.02
          : 1.0;
  const massFlowKgS = Math.max(
    6,
    Math.round(areaM2 * 148 * oprDensityFactor * intakeMult * (1 + cfg.bpr * 0.045) * 10) / 10
  );

  // Core vs bypass jet velocity & specific thrust
  const titNorm = (cfg.tit_c + fuelMeta.tempDelta) / 1350;
  const coreVelocityMs = Math.min(
    2450,
    (360 + Math.sqrt(cfg.opr) * 52) *
      Math.sqrt(Math.max(0.5, titNorm)) *
      combEff *
      nozEff *
      (isHypersonic ? 1.48 : isRamCycle ? 1.18 : 1.0)
  );
  const effectiveVelMs = isPropCycle
    ? 250 + (cfg.tit_c / 1200) * 90 + (cfg.cycle_mode === 'Propfan' ? 45 : 0)
    : coreVelocityMs / Math.pow(1 + cfg.bpr * 0.55, 0.42);

  const fuelInjectScale = cfg.fuel_flow_pct / 100;
  const dryThrustN =
    massFlowKgS *
    effectiveVelMs *
    0.42 *
    ((spec.propulsiveEffBonus + cycleMult) * 0.5) *
    fuelMeta.thrust *
    Math.pow(fuelInjectScale, 0.65);

  const dryThrustKn = Math.max(2.5, Math.round((dryThrustN / 1000) * 10) / 10);
  const abEffective = abActive ? abMeta.thrustBoost : 1.0;
  const wetThrustKn = Math.round(dryThrustKn * abEffective * 10) / 10;

  // Equivalent shaft power & torque curve vs N1 RPM
  const steps = 26;
  const maxRpm = cfg.max_rpm;
  const dynoPoints: DynoPoint[] = [];
  let peakPowerKw = 0;
  let peakPowerRpm = 0;
  let peakTorqueNm = 0;
  let peakTorqueRpm = 0;

  const refAirspeedMs = isHypersonic
    ? 1450
    : isRamCycle
      ? 480
      : isPropCycle
        ? 175
        : 255;

  for (let i = 0; i <= steps; i++) {
    const rpm = Math.round((maxRpm * i) / steps);
    const u = rpm / Math.max(1, maxRpm);
    const spoolCurve = 0.04 + 0.96 * Math.pow(smoothstep(0.08, 1.0, u), 1.85);
    const revFactor = cfg.reverser === 'deployed' ? 0.55 : 1.0;
    const thrustAtRpmKn = wetThrustKn * spoolCurve * revFactor;
    const powerKw = thrustAtRpmKn * refAirspeedMs * (0.65 + 0.35 * u);
    const torqueNm = rpm > 80 ? calcTorqueNm(powerKw, rpm) : powerKw * 12;

    const pRound = Math.round(powerKw);
    const tRound = Math.round(torqueNm);
    dynoPoints.push({ rpm, powerKw: pRound, torqueNm: tRound });

    if (pRound > peakPowerKw) {
      peakPowerKw = pRound;
      peakPowerRpm = rpm;
    }
    if (tRound > peakTorqueNm) {
      peakTorqueNm = tRound;
      peakTorqueRpm = rpm;
    }
  }

  // TSFC (g/kN·s) — lower for high-bypass/geared turbofans, propfans & higher OPR
  const baseTsfc =
    (29.5 / Math.pow(Math.max(1, cfg.opr) / 10, 0.22)) /
    (1 + cfg.bpr * 0.14) /
    (spoolMult * 0.15 + 0.85) /
    (cfg.cycle_mode === 'Propfan' || cfg.engine_type === 'turbofan_geared' ? 1.12 : 1.0);
  const tsfcGkns =
    Math.round(
      Math.max(5.5, baseTsfc * fuelMeta.tsfc * (!abActive ? 1.0 : abMeta.fuelMult / abEffective) * fuelInjectScale) *
        10
    ) / 10;

  // Exhaust Gas Temperature (EGT) & Velocity
  const egtC = Math.round(
    Math.max(
      380,
      cfg.tit_c * (1 - 0.11 * Math.min(4, cfg.turbine_stages) * 0.72) +
        (!abActive ? 0 : abMeta.egtAddC) * 0.85 +
        fuelMeta.tempDelta
    )
  );
  const exhaustVelMs = Math.round(effectiveVelMs * (!abActive ? 1.0 : Math.sqrt(abEffective)));
  const exhaustMach = Math.round((exhaustVelMs / 540) * 100) / 100;

  const engineWeightKg = Math.round(
    spec.baseWeightKg *
      Math.pow(cfg.fan_diam_mm / Math.max(400, spec.defaultConfig.fan_diam_mm), 1.35) *
      (0.85 + cfg.compressor_stages * 0.025 + cfg.turbine_stages * 0.025)
  );
  const thrustToWeight = Math.round(((wetThrustKn * 1000) / Math.max(100, engineWeightKg * 9.81)) * 100) / 100;

  // Station Profile (0: Inlet, 2: Fan, 3: HPC Exit, 4: Combustor, 5: Turbine Exit, 7: Afterburner, 9: Nozzle)
  const p2 = Math.round((1.01 + Math.min(1.4, cfg.bpr * 0.06 + (isRamCycle ? 0.85 : 0.35))) * 100) / 100;
  const p3 = Math.round(cfg.opr * 10) / 10;
  const p4 = Math.round(p3 * 0.96 * 10) / 10;
  const p5 = Math.round(Math.max(1.3, p4 * (cfg.turbine_stages === 0 ? 0.78 : 0.24)) * 10) / 10;
  const compExitTempC = Math.round(180 + Math.pow(cfg.opr, 0.56) * 32);
  const stations: JetStationPoint[] = [
    { station: 'S0', pBar: 1.01, tC: 15 },
    { station: 'S2', pBar: p2, tC: Math.round(45 + cfg.bpr * 2 + (isHypersonic ? 240 : 0)) },
    { station: 'S3', pBar: p3, tC: compExitTempC },
    { station: 'S4', pBar: p4, tC: cfg.tit_c },
    { station: 'S5', pBar: p5, tC: Math.round(cfg.tit_c * (cfg.turbine_stages === 0 ? 0.88 : 0.62)) },
    { station: 'S7', pBar: Math.round(p5 * 0.95 * 10) / 10, tC: egtC },
    { station: 'S9', pBar: 1.05, tC: Math.round(egtC * 0.88) },
  ];

  const warningKeys: string[] = [];
  const matLimit = BLADE_TEMP_LIMIT[cfg.blade_material] ?? 1560;
  if (cfg.tit_c > matLimit) {
    warningKeys.push('warn_blade_overtemp');
  }
  if (!isRamCycle && cfg.compressor_stages > 0 && cfg.opr > cfg.compressor_stages * 120) {
    warningKeys.push('warn_compressor_surge');
  }
  if (!abSupported && cfg.afterburner !== 'Desligado') {
    warningKeys.push(isPropCycle ? 'warn_turboprop_ab' : 'warn_ab_unsupported');
  }

  return {
    dynoPoints,
    peakPowerKw,
    peakPowerRpm,
    peakTorqueNm,
    peakTorqueRpm,
    dryThrustKn,
    wetThrustKn,
    tsfcGkns,
    egtC,
    exhaustVelMs,
    exhaustMach,
    thrustToWeight,
    massFlowKgS,
    engineWeightKg,
    stations,
    warningKeys,
  };
}

/**
 * Matches the secret phrase "after the burn" (case- and whitespace-insensitive).
 */
export function matchesAfterBurnPhrase(rawText: string): boolean {
  const norm = rawText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return false;
  if (norm === 'after the burn' || norm.includes('after the burn')) {
    return true;
  }
  const compact = norm.replace(/\s+/g, '');
  return compact.includes('aftertheburn');
}
