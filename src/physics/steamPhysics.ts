import type {
  DynoPoint,
  SteamBoilerType,
  SteamCondenserType,
  SteamConfig,
  SteamDynoResult,
  SteamEngineTypeId,
  SteamFlywheelType,
  SteamFuelType,
  SteamGovernorType,
  SteamIndicatorPoint,
  SteamSuperheatLevel,
  SteamValveGearType,
} from '../types/powertrain';
import { calcPowerKw, calcTorqueNm, smoothstep } from './units';

export interface SteamEngineTypeSpec {
  id: SteamEngineTypeId;
  era: string;
  diagramFactor: number;
  mechEfficiency: number;
  baseThermalMult: number;
  minRpm: number;
  maxRpmLimit: number;
  minPressureBar: number;
  maxPressureBar: number;
  defaultConfig: SteamConfig;
}

export const STEAM_ENGINE_TYPE_SPECS: Record<SteamEngineTypeId, SteamEngineTypeSpec> = {
  watt_beam: {
    id: 'watt_beam',
    era: '1776 · Industrial Dawn',
    diagramFactor: 0.72,
    mechEfficiency: 0.78,
    baseThermalMult: 0.78,
    minRpm: 12,
    maxRpmLimit: 70,
    minPressureBar: 0.8,
    maxPressureBar: 6,
    defaultConfig: {
      engine_type: 'watt_beam',
      boiler_type: 'Cornish',
      fuel_type: 'Carvão Antracite',
      boiler_pressure_bar: 2.8,
      superheat: 'Saturado',
      condenser: 'Jato de Água',
      cylinders: 1,
      acting: 'Duplo Efeito',
      bore_mm: 720,
      stroke_mm: 1000,
      valve_gear: 'Corrediça D',
      cutoff_pct: 60,
      flywheel: 'Colossal Beam',
      governor: 'Watt Centrífugo',
      max_rpm: 36,
      reverser: 'forward',
    },
  },
  locomotive: {
    id: 'locomotive',
    era: '1829–1948 · Iron Horse',
    diagramFactor: 0.82,
    mechEfficiency: 0.86,
    baseThermalMult: 0.92,
    minRpm: 40,
    maxRpmLimit: 480,
    minPressureBar: 4,
    maxPressureBar: 25,
    defaultConfig: {
      engine_type: 'locomotive',
      boiler_type: 'Fire-Tube',
      fuel_type: 'Carvão Antracite',
      boiler_pressure_bar: 15.5,
      superheat: 'Moderado (+60°C)',
      condenser: 'Atmosférico',
      cylinders: 2,
      acting: 'Duplo Efeito',
      bore_mm: 480,
      stroke_mm: 660,
      valve_gear: 'Walschaerts',
      cutoff_pct: 45,
      flywheel: 'Leve',
      governor: 'Manual',
      max_rpm: 320,
      reverser: 'forward',
    },
  },
  corliss: {
    id: 'corliss',
    era: '1849 · Mill Precision',
    diagramFactor: 0.88,
    mechEfficiency: 0.89,
    baseThermalMult: 1.05,
    minRpm: 25,
    maxRpmLimit: 180,
    minPressureBar: 3,
    maxPressureBar: 16,
    defaultConfig: {
      engine_type: 'corliss',
      boiler_type: 'Cornish',
      fuel_type: 'Carvão Antracite',
      boiler_pressure_bar: 9.5,
      superheat: 'Moderado (+60°C)',
      condenser: 'Superfície (Vácuo)',
      cylinders: 1,
      acting: 'Duplo Efeito',
      bore_mm: 520,
      stroke_mm: 950,
      valve_gear: 'Corliss Rotativa',
      cutoff_pct: 28,
      flywheel: 'Volante Industrial',
      governor: 'Watt Centrífugo',
      max_rpm: 110,
      reverser: 'forward',
    },
  },
  compound_marine: {
    id: 'compound_marine',
    era: '1885–1930 · Ocean Liner',
    diagramFactor: 0.86,
    mechEfficiency: 0.88,
    baseThermalMult: 1.24,
    minRpm: 30,
    maxRpmLimit: 260,
    minPressureBar: 6,
    maxPressureBar: 28,
    defaultConfig: {
      engine_type: 'compound_marine',
      boiler_type: 'Fire-Tube',
      fuel_type: 'Fuelóleo Pesado',
      boiler_pressure_bar: 16.0,
      superheat: 'Moderado (+60°C)',
      condenser: 'Superfície (Vácuo)',
      cylinders: 3,
      acting: 'Duplo Efeito',
      bore_mm: 540,
      stroke_mm: 920,
      valve_gear: 'Stephenson',
      cutoff_pct: 38,
      flywheel: 'Padrão',
      governor: 'Porter Alta Vel.',
      max_rpm: 150,
      reverser: 'forward',
    },
  },
  uniflow: {
    id: 'uniflow',
    era: '1908 · High-Speed Thermal',
    diagramFactor: 0.91,
    mechEfficiency: 0.91,
    baseThermalMult: 1.32,
    minRpm: 80,
    maxRpmLimit: 750,
    minPressureBar: 5,
    maxPressureBar: 35,
    defaultConfig: {
      engine_type: 'uniflow',
      boiler_type: 'Water-Tube',
      fuel_type: 'Fuelóleo Pesado',
      boiler_pressure_bar: 18.0,
      superheat: 'Alto (+150°C)',
      condenser: 'Superfície (Vácuo)',
      cylinders: 2,
      acting: 'Duplo Efeito',
      bore_mm: 360,
      stroke_mm: 460,
      valve_gear: 'Poppet Uniflow',
      cutoff_pct: 22,
      flywheel: 'Padrão',
      governor: 'Hartnell Mola',
      max_rpm: 460,
      reverser: 'forward',
    },
  },
  turbine: {
    id: 'turbine',
    era: '1884–Present · Parsons Rotor',
    diagramFactor: 0.94,
    mechEfficiency: 0.94,
    baseThermalMult: 1.48,
    minRpm: 600,
    maxRpmLimit: 5000,
    minPressureBar: 8,
    maxPressureBar: 60,
    defaultConfig: {
      engine_type: 'turbine',
      boiler_type: 'Water-Tube',
      fuel_type: 'Fuelóleo Pesado',
      boiler_pressure_bar: 32.0,
      superheat: 'Alto (+150°C)',
      condenser: 'Superfície (Vácuo)',
      cylinders: 4,
      acting: 'Duplo Efeito',
      bore_mm: 420,
      stroke_mm: 340,
      valve_gear: 'Bocal Fixo',
      cutoff_pct: 50,
      flywheel: 'Leve',
      governor: 'Hartnell Mola',
      max_rpm: 3600,
      reverser: 'forward',
    },
  },
};

export const STEAM_ENGINE_TYPE_ORDER: SteamEngineTypeId[] = [
  'watt_beam',       // 1776
  'locomotive',      // 1829
  'corliss',         // 1849
  'turbine',         // 1884
  'compound_marine', // 1885
  'uniflow',         // 1908
];

const BOILER_MAX_BAR: Record<SteamBoilerType, number> = {
  Cornish: 12,
  'Fire-Tube': 24,
  'Water-Tube': 60,
  'Flash Steam': 55,
};

const BOILER_EFF_MULT: Record<SteamBoilerType, number> = {
  Cornish: 0.72,
  'Fire-Tube': 0.80,
  'Water-Tube': 0.87,
  'Flash Steam': 0.84,
};

const FUEL_ENERGY_MJ_KG: Record<SteamFuelType, number> = {
  'Carvão Antracite': 31.5,
  'Lenha / Biomassa': 16.5,
  'Fuelóleo Pesado': 41.2,
  'Coque / Turfa': 24.8,
};

const CONDENSER_BACKPRESSURE_BAR: Record<SteamCondenserType, number> = {
  Atmosférico: 1.05,
  'Jato de Água': 0.28,
  'Superfície (Vácuo)': 0.12,
};

const SUPERHEAT_MULT: Record<SteamSuperheatLevel, { power: number; eff: number; steamDensity: number }> = {
  Saturado: { power: 1.0, eff: 1.0, steamDensity: 1.0 },
  'Moderado (+60°C)': { power: 1.09, eff: 1.12, steamDensity: 0.88 },
  'Alto (+150°C)': { power: 1.18, eff: 1.24, steamDensity: 0.78 },
};

const VALVE_GEAR_FACTOR: Record<SteamValveGearType, { flow: number; eff: number }> = {
  'Corrediça D': { flow: 0.84, eff: 0.91 },
  Stephenson: { flow: 0.92, eff: 0.95 },
  Walschaerts: { flow: 0.98, eff: 0.98 },
  'Corliss Rotativa': { flow: 0.96, eff: 1.06 },
  'Poppet Uniflow': { flow: 1.05, eff: 1.09 },
  'Bocal Fixo': { flow: 1.12, eff: 1.10 },
};

const FLYWHEEL_INERTIA_MULT: Record<SteamFlywheelType, number> = {
  Leve: 0.75,
  Padrão: 1.0,
  'Volante Industrial': 1.45,
  'Colossal Beam': 2.1,
};

const GOVERNOR_DROOP: Record<SteamGovernorType, number> = {
  Manual: 1.0,
  'Watt Centrífugo': 0.97,
  'Porter Alta Vel.': 0.985,
  'Hartnell Mola': 0.995,
};

export function getSteamFlywheelInertia(fw: SteamFlywheelType): number {
  return FLYWHEEL_INERTIA_MULT[fw] ?? 1.0;
}

export function getDefaultSteamConfig(typeId: SteamEngineTypeId = 'locomotive'): SteamConfig {
  const spec = STEAM_ENGINE_TYPE_SPECS[typeId] ?? STEAM_ENGINE_TYPE_SPECS.locomotive;
  return { ...spec.defaultConfig };
}

export function clampSteamConfig(raw: Partial<SteamConfig>): SteamConfig {
  const typeId: SteamEngineTypeId =
    raw.engine_type && raw.engine_type in STEAM_ENGINE_TYPE_SPECS
      ? raw.engine_type
      : 'locomotive';
  const base = getDefaultSteamConfig(typeId);
  const spec = STEAM_ENGINE_TYPE_SPECS[typeId];

  const merged: SteamConfig = { ...base, ...raw, engine_type: typeId };
  merged.boiler_pressure_bar = Math.max(
    0.5,
    Math.min(60, Math.round((Number(merged.boiler_pressure_bar) || base.boiler_pressure_bar) * 10) / 10)
  );
  merged.cylinders = Math.max(1, Math.min(6, Math.round(Number(merged.cylinders) || base.cylinders)));
  merged.bore_mm = Math.max(60, Math.min(1000, Math.round(Number(merged.bore_mm) || base.bore_mm)));
  merged.stroke_mm = Math.max(80, Math.min(1000, Math.round(Number(merged.stroke_mm) || base.stroke_mm)));
  merged.cutoff_pct = Math.max(12, Math.min(85, Math.round(Number(merged.cutoff_pct) || base.cutoff_pct)));
  merged.max_rpm = Math.max(
    spec.minRpm,
    Math.min(5000, Math.round(Number(merged.max_rpm) || base.max_rpm))
  );
  merged.reverser = merged.reverser === 'reverse' ? 'reverse' : 'forward';
  return merged;
}

/**
 * Computes thermodynamic Mean Effective Pressure (MEP), P-V indicator loop,
 * power/torque curves, steam/fuel flow, and mechanical safety warnings.
 */
export function computeSteamDyno(rawCfg: SteamConfig): SteamDynoResult {
  const cfg = clampSteamConfig(rawCfg);
  const spec = STEAM_ENGINE_TYPE_SPECS[cfg.engine_type];
  const isTurbine = cfg.engine_type === 'turbine';

  const pAbsInBar = cfg.boiler_pressure_bar + 1.013; // gauge -> absolute bar
  const pBackBar = CONDENSER_BACKPRESSURE_BAR[cfg.condenser] ?? 1.05;
  const cutoff = cfg.cutoff_pct / 100;
  const expRatio = Math.max(1.15, 1 / cutoff);
  const sup = SUPERHEAT_MULT[cfg.superheat] ?? SUPERHEAT_MULT.Saturado;
  const valveMeta = VALVE_GEAR_FACTOR[cfg.valve_gear] ?? VALVE_GEAR_FACTOR['Corrediça D'];
  const govFactor = GOVERNOR_DROOP[cfg.governor] ?? 1.0;

  // Classic steam engine theoretical MEP: pm = P1 * (1 + ln(r)) / r - Pback
  const idealMepBar = Math.max(
    0.15,
    pAbsInBar * ((1 + Math.log(expRatio)) / expRatio) - pBackBar
  );
  const mepBar = Math.max(
    0.12,
    idealMepBar * spec.diagramFactor * sup.power * (isTurbine ? 1.08 : 1.0)
  );

  // Swept volume per stroke (single cylinder) in m^3
  const boreM = cfg.bore_mm / 1000;
  const strokeM = cfg.stroke_mm / 1000;
  const areaM2 = (Math.PI * boreM * boreM) / 4;
  const singleCylSweptM3 = areaM2 * strokeM;
  const actingMult = isTurbine ? 1.35 : cfg.acting === 'Duplo Efeito' ? 2 : 1;
  const displacementL = singleCylSweptM3 * cfg.cylinders * 1000;

  // Build dyno curve from 0 to max_rpm
  const steps = 28;
  const maxRpm = cfg.max_rpm;
  const dynoPoints: DynoPoint[] = [];

  // Reference speed where port wire-drawing starts to choke reciprocating flow
  const chokeRpm = isTurbine
    ? maxRpm * 0.72
    : Math.max(30, (spec.maxRpmLimit * valveMeta.flow * 0.85) / Math.pow(strokeM / 0.6, 0.35));

  let peakPowerKw = 0;
  let peakPowerRpm = 0;
  let peakTorqueNm = 0;
  let peakTorqueRpm = 0;

  for (let i = 0; i <= steps; i++) {
    const rpm = Math.round((maxRpm * i) / steps);
    let torqueNm = 0;

    if (isTurbine) {
      // Steam turbine: high stall torque at low speed (~1.8x rated), linear droop across speed range
      const peakEffRpm = maxRpm * 0.64;
      const baseSteamPowerKw =
        mepBar *
        100 *
        (singleCylSweptM3 * cfg.cylinders * actingMult) *
        (peakEffRpm / 60) *
        0.58 *
        valveMeta.flow;
      const ratedTorqueNm = calcTorqueNm(baseSteamPowerKw, Math.max(100, peakEffRpm));
      const speedNorm = rpm / Math.max(1, maxRpm);
      const stallFactor = 1.65 - 1.12 * speedNorm;
      const envelope = Math.max(0.08, stallFactor) * (1 - 0.14 * Math.pow(Math.max(0, speedNorm - 0.72) / 0.28, 2));
      torqueNm = ratedTorqueNm * envelope * spec.mechEfficiency * govFactor;
    } else {
      // Reciprocating: torque = P * A * L * n * acting / (2*pi)
      // At zero/low RPM, steam admission fills nearly full stroke; at high RPM, wire-drawing & backpressure drop MEP
      const baseTorqueNm =
        (mepBar * 1e5 * singleCylSweptM3 * cfg.cylinders * actingMult) / (2 * Math.PI);
      const wireDraw = 1 - 0.52 * smoothstep(chokeRpm * 0.45, chokeRpm * 1.45, rpm);
      const lowEndBoost = 1 + 0.14 * (1 - smoothstep(0, maxRpm * 0.25, rpm));
      const frictionLoss = 1 - 0.10 * (rpm / Math.max(1, maxRpm));
      torqueNm = Math.max(
        0,
        baseTorqueNm * wireDraw * lowEndBoost * frictionLoss * spec.mechEfficiency * govFactor
      );
    }

    const powerKw = calcPowerKw(torqueNm, rpm);
    const roundedT = Math.round(torqueNm * 10) / 10;
    const roundedP = Math.round(powerKw * 10) / 10;

    dynoPoints.push({
      rpm,
      torqueNm: roundedT,
      powerKw: roundedP,
    });

    if (roundedP > peakPowerKw) {
      peakPowerKw = roundedP;
      peakPowerRpm = rpm;
    }
    if (roundedT > peakTorqueNm) {
      peakTorqueNm = roundedT;
      peakTorqueRpm = rpm;
    }
  }

  const indicatedPowerKw = Math.round((peakPowerKw / Math.max(0.5, spec.mechEfficiency)) * 10) / 10;

  // Thermal efficiency (Rankine realistic approximation for vintage-to-modern steam)
  const pressureRatioFactor = Math.min(1.45, Math.pow(pAbsInBar / Math.max(0.1, pBackBar), 0.19) * 0.72);
  const cutoffEffBonus = 1 + (0.55 - cutoff) * 0.28;
  const boilerEff = BOILER_EFF_MULT[cfg.boiler_type] ?? 0.8;
  const thermalEffPct = Math.max(
    2.5,
    Math.min(
      38.5,
      Math.round(
        5.8 *
          spec.baseThermalMult *
          pressureRatioFactor *
          cutoffEffBonus *
          sup.eff *
          valveMeta.eff *
          boilerEff *
          10
      ) / 10
    )
  );

  // Steam consumption based on swept admission volume + clearance & condensation losses
  const admVolPerRevM3 = singleCylSweptM3 * cfg.cylinders * actingMult * cutoff;
  const steamDensityKgM3 = Math.max(0.8, 0.54 * pAbsInBar * sup.steamDensity);
  const rpmForFlow = Math.max(spec.minRpm, peakPowerRpm || maxRpm * 0.65);
  const condensationLossMult =
    cfg.engine_type === 'watt_beam' ? 1.48 : cfg.engine_type === 'uniflow' ? 1.06 : 1.18;
  const steamFlowKgH = Math.max(
    18,
    Math.round(admVolPerRevM3 * rpmForFlow * 60 * steamDensityKgM3 * condensationLossMult)
  );
  const waterLPerH = steamFlowKgH; // 1 kg steam ~ 1 L feedwater
  const specificSteamKgKwh =
    peakPowerKw > 0.5 ? Math.round((steamFlowKgH / peakPowerKw) * 10) / 10 : 0;

  // Fuel consumption from enthalpy rise (~2.55 MJ/kg steam) / (boilerEff * fuelEnergy)
  const enthalpyMJPerKg = cfg.superheat === 'Alto (+150°C)' ? 2.95 : cfg.superheat === 'Moderado (+60°C)' ? 2.75 : 2.55;
  const fuelEnergy = FUEL_ENERGY_MJ_KG[cfg.fuel_type] ?? 30;
  const fuelKgH = Math.max(
    2,
    Math.round(((steamFlowKgH * enthalpyMJPerKg) / (boilerEff * fuelEnergy)) * 10) / 10
  );

  const pistonSpeedMs = isTurbine
    ? Math.round(((Math.PI * boreM * maxRpm) / 60) * 10) / 10
    : Math.round(((2 * strokeM * maxRpm) / 60) * 10) / 10;

  // P-V Indicator Loop (24 points around the cycle)
  const indicatorLoop: SteamIndicatorPoint[] = [];
  const clearance = 0.06;
  const nExpand = 1.12;
  // Admission (0 -> cutoff)
  for (let i = 0; i <= 5; i++) {
    const vNorm = (cutoff * i) / 5;
    const pBar = Math.max(0.1, pAbsInBar * (1 - 0.04 * (i / 5)));
    indicatorLoop.push({ vNorm, pBar });
  }
  // Expansion (cutoff -> 1.0)
  for (let i = 1; i <= 8; i++) {
    const vNorm = cutoff + ((1 - cutoff) * i) / 8;
    const pBar = Math.max(
      pBackBar,
      pAbsInBar * 0.96 * Math.pow((cutoff + clearance) / (vNorm + clearance), nExpand)
    );
    indicatorLoop.push({ vNorm, pBar });
  }
  // Exhaust return (1.0 -> 0.08)
  for (let i = 1; i <= 6; i++) {
    const vNorm = 1 - (0.92 * i) / 6;
    const drop = i === 1 ? 0.25 : 0;
    const pBar = pBackBar + drop;
    indicatorLoop.push({ vNorm, pBar });
  }
  // Compression cushion (0.08 -> 0)
  indicatorLoop.push({ vNorm: 0.02, pBar: Math.min(pAbsInBar * 0.72, pBackBar + pAbsInBar * 0.35) });
  indicatorLoop.push({ vNorm: 0, pBar: pAbsInBar });

  // Engineering warnings
  const warningKeys: string[] = [];
  const boilerMax = BOILER_MAX_BAR[cfg.boiler_type] ?? 24;
  if (cfg.boiler_pressure_bar > boilerMax) {
    warningKeys.push('warn_boiler_overpressure');
  }
  if (!isTurbine && pistonSpeedMs > 9.5) {
    warningKeys.push('warn_piston_speed');
  }
  if (cfg.engine_type === 'watt_beam' && cfg.max_rpm > 65) {
    warningKeys.push('warn_beam_overspeed');
  }
  if (cfg.boiler_pressure_bar > spec.maxPressureBar * 1.25) {
    warningKeys.push('warn_engine_overpressure');
  }

  return {
    dynoPoints,
    peakPowerKw: Math.round(peakPowerKw * 10) / 10,
    peakPowerRpm,
    peakTorqueNm: Math.round(peakTorqueNm * 10) / 10,
    peakTorqueRpm,
    mepBar: Math.round(mepBar * 100) / 100,
    indicatedPowerKw,
    thermalEffPct,
    steamFlowKgH,
    waterLPerH,
    fuelKgH,
    specificSteamKgKwh,
    pistonSpeedMs,
    displacementL: Math.round(displacementL * 10) / 10,
    indicatorLoop,
    warningKeys,
  };
}

/**
 * Matches the secret phrase "like the old days" (case- and whitespace-insensitive).
 */
export function matchesOldDaysPhrase(rawText: string): boolean {
  const norm = rawText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return false;
  if (norm === 'like the old days' || norm.endsWith('like the old days') || norm.includes('like the old days')) {
    return true;
  }
  const compact = norm.replace(/\s+/g, '');
  return compact.endsWith('liketheolddays') || compact.includes('liketheolddays');
}
