import { EV_I18N } from '../i18n/ev';
import { ICE_I18N } from '../i18n/ice';
import type {
  AppLang,
  ChassisConfig,
  EngineDimensionsMm,
  EvConfig,
  FineTunerAdvisorResult,
  FineTunerGoal,
  FineTunerMetrics,
  FineTunerTip,
  IceConfig,
  VehicleArchetypeId,
} from '../types/powertrain';
import { computeChassisMetrics } from './chassisPhysics';
import { fitChassisToEngine } from './tubularChassis';
import { computeEvDyno, computeIdealRotorKg, evaluateEvLimits, TOPOLOGY_UNIT_COUNTS } from './evPhysics';
import {
  computeIdealDamperKg,
  DEFAULT_BOOST_BY_ADM,
  evaluateIceLimits,
  FORMAT_CYCLE_LIMITS,
  FORMAT_CYL_LIMITS,
  FOUR_STROKE_VALVE_TYPES,
  WANKEL_APEX_SEALS,
  WANKEL_PORTING_TYPES,
} from './icePhysics';

export const MIN_VEHICLE_WEIGHT_T = 1.0;
export const MAX_VEHICLE_WEIGHT_T = 30.0;

export interface VehicleArchetypeSpec {
  id: VehicleArchetypeId;
  labelPt: string;
  labelEn: string;
  defaultWeightT: number;
  minSuggestedT: number;
  maxSuggestedT: number;
  cdA: number;
  crr: number;
  tankLiters: number;
  bayMaxMm: { length: number; width: number; depth: number };
  targetKwPerT: number;
  targetNmPerT: number;
  icePreset: Partial<IceConfig>;
  evPreset: Partial<EvConfig>;
}

export const VEHICLE_ARCHETYPES: Record<VehicleArchetypeId, VehicleArchetypeSpec> = {
  city: {
    id: 'city',
    labelPt: 'Citadino',
    labelEn: 'City Car',
    defaultWeightT: 1.05,
    minSuggestedT: 0.9,
    maxSuggestedT: 1.3,
    cdA: 0.60,
    crr: 0.010,
    tankLiters: 38,
    bayMaxMm: { length: 580, width: 560, depth: 640 },
    targetKwPerT: 65,
    targetNmPerT: 115,
    icePreset: {
      formato: 'I',
      cilindros: 3,
      bore: 74,
      stroke: 80,
      ciclo: '4T',
      combustivel: 'Gasolina 95',
      fuel_system: 'Injeção',
      admissao: 'Turbo',
      turbo_bar: 0.6,
      sc_bar: 0,
      compression_ratio: 11.4,
      max_rpm: 6200,
      material: 'Alumínio',
      piston_material: 'Alumínio',
      valve_type: 'VVT',
      camshaft: 'DOHC',
      num_valvulas: 4,
      intake_type: 'Plenum OEM',
      intake_material: 'Plástico ABS',
      flywheel: 'Dupla Massa',
      gearbox_type: 'Manual',
      gearbox_speeds: 5,
      final_drive: 3.9,
    },
    evPreset: {
      topology: 'Single',
      motor_type: 'PMSM',
      stator_diam: 185,
      stack_len: 115,
      battery_chem: 'LFP (LiFePO4)',
      battery_kwh: 40,
      drive_mode: 'Eco',
      max_rpm: 13000,
    },
  },
  compact_hatch: {
    id: 'compact_hatch',
    labelPt: 'Compacto / Hatchback',
    labelEn: 'Compact Hatchback',
    defaultWeightT: 1.3,
    minSuggestedT: 1.1,
    maxSuggestedT: 1.65,
    cdA: 0.65,
    crr: 0.0105,
    tankLiters: 48,
    bayMaxMm: { length: 680, width: 650, depth: 700 },
    targetKwPerT: 105,
    targetNmPerT: 165,
    icePreset: {
      formato: 'I',
      cilindros: 4,
      bore: 82,
      stroke: 85,
      ciclo: '4T',
      combustivel: 'Gasolina 95',
      fuel_system: 'Injeção',
      admissao: 'Turbo',
      turbo_bar: 1.1,
      sc_bar: 0,
      compression_ratio: 10.8,
      max_rpm: 6800,
      material: 'Alumínio',
      piston_material: 'Alumínio',
      valve_type: 'VVT',
      camshaft: 'DOHC',
      num_valvulas: 4,
      intake_type: 'Plenum OEM',
      intake_material: 'Plástico ABS',
      flywheel: 'Dupla Massa',
      gearbox_type: 'Manual',
      gearbox_speeds: 6,
      final_drive: 3.73,
    },
    evPreset: {
      topology: 'Single',
      motor_type: 'PMSM',
      stator_diam: 210,
      stack_len: 140,
      battery_chem: 'LFP (LiFePO4)',
      battery_kwh: 60,
      drive_mode: 'Normal',
      max_rpm: 14500,
    },
  },
  track: {
    id: 'track',
    labelPt: 'Desportivo / Track Day',
    labelEn: 'Sports Coupe / Track',
    defaultWeightT: 1.4,
    minSuggestedT: 1.0,
    maxSuggestedT: 1.8,
    cdA: 0.68,
    crr: 0.012,
    tankLiters: 58,
    bayMaxMm: { length: 820, width: 760, depth: 740 },
    targetKwPerT: 210,
    targetNmPerT: 245,
    icePreset: {
      formato: 'I',
      cilindros: 6,
      bore: 86,
      stroke: 86,
      ciclo: '4T',
      combustivel: 'Gasolina 98',
      fuel_system: 'Injeção',
      admissao: 'Turbo',
      turbo_bar: 1.6,
      sc_bar: 0,
      compression_ratio: 10.6,
      max_rpm: 8600,
      material: 'Alumínio',
      piston_material: 'Forged',
      valve_type: 'Freevalve',
      camshaft: 'DOHC',
      num_valvulas: 4,
      intake_type: 'ITBs',
      intake_material: 'Fibra de Carbono',
      flywheel: 'Aligeirado Cromoly',
      gearbox_type: 'Sequencial',
      gearbox_speeds: 6,
      final_drive: 4.1,
    },
    evPreset: {
      topology: 'Dual',
      motor_type: 'Axial Flux',
      stator_diam: 250,
      stack_len: 145,
      rotor_type: 'Manga Carbono (Alta RPM)',
      bearing_type: 'Cerâmica Si3N4',
      cooling: 'Óleo Direto',
      field_weakening: 'Agressivo',
      voltage: 900,
      inverter: 'SiC Racing 1200A',
      current_limit: 800,
      battery_chem: 'NCA Performance',
      battery_kwh: 78,
      drive_mode: 'Sport',
      max_rpm: 18500,
    },
  },
  gt: {
    id: 'gt',
    labelPt: 'Berlina GT / Muscle',
    labelEn: 'Grand Tourer / Muscle',
    defaultWeightT: 1.8,
    minSuggestedT: 1.5,
    maxSuggestedT: 2.3,
    cdA: 0.72,
    crr: 0.011,
    tankLiters: 72,
    bayMaxMm: { length: 920, width: 860, depth: 820 },
    targetKwPerT: 220,
    targetNmPerT: 320,
    icePreset: {
      formato: 'V',
      v_angle: '90',
      cilindros: 8,
      bore: 96,
      stroke: 94,
      ciclo: '4T',
      combustivel: 'Gasolina 98',
      fuel_system: 'Injeção',
      admissao: 'Biturbo',
      turbo_config: 'Sequencial',
      turbo_bar: 1.4,
      sc_bar: 0,
      compression_ratio: 10.2,
      max_rpm: 7200,
      material: 'Alumínio',
      piston_material: 'Forged',
      valve_type: 'VVT',
      camshaft: 'DOHC',
      num_valvulas: 4,
      intake_type: 'Dual-Plenum',
      intake_material: 'Alumínio Fundido',
      flywheel: 'Dupla Massa',
      gearbox_type: 'DCT',
      gearbox_speeds: 8,
      final_drive: 3.42,
    },
    evPreset: {
      topology: 'Dual',
      motor_type: 'PMSM',
      stator_diam: 255,
      stack_len: 175,
      cooling: 'Óleo Direto',
      voltage: 800,
      inverter: 'SiC Dual',
      battery_chem: 'NMC 811',
      battery_kwh: 102,
      drive_mode: 'Sport',
      max_rpm: 16500,
    },
  },
  supercar: {
    id: 'supercar',
    labelPt: 'Supercarro',
    labelEn: 'Supercar',
    defaultWeightT: 1.48,
    minSuggestedT: 1.2,
    maxSuggestedT: 1.85,
    cdA: 0.66,
    crr: 0.012,
    tankLiters: 72,
    bayMaxMm: { length: 980, width: 860, depth: 780 },
    targetKwPerT: 360,
    targetNmPerT: 390,
    icePreset: {
      formato: 'V',
      v_angle: '90',
      cilindros: 8,
      bore: 90,
      stroke: 82,
      ciclo: '4T',
      combustivel: 'Gasolina 102',
      fuel_system: 'Injeção',
      admissao: 'Turbo',
      turbo_config: 'Biturbo',
      turbo_bar: 1.7,
      sc_bar: 0,
      compression_ratio: 10.4,
      max_rpm: 8800,
      material: 'Alumínio',
      piston_material: 'Forjado',
      valve_type: 'VVT',
      camshaft: 'DOHC',
      num_valvulas: 4,
      intake_type: 'Dual-Plenum',
      intake_material: 'Fibra de Carbono',
      flywheel: 'Leve',
      gearbox_type: 'DCT',
      gearbox_speeds: 7,
      final_drive: 3.73,
    },
    evPreset: {
      topology: 'Dual AWD',
      motor_type: 'Axial Flux',
      stator_diam: 245,
      stack_len: 155,
      rotor_type: 'Manga Carbono (Alta RPM)',
      bearing_type: 'Cerâmica Si3N4',
      cooling: 'Imersão Dielétrica',
      field_weakening: 'Agressivo',
      voltage: 800,
      inverter: 'SiC Racing 1200A',
      current_limit: 820,
      battery_chem: 'NMC 811',
      battery_kwh: 95,
      drive_mode: 'Ludicrous',
      max_rpm: 18500,
    },
  },
  hypercar: {
    id: 'hypercar',
    labelPt: 'Hypercar',
    labelEn: 'Hypercar',
    defaultWeightT: 1.45,
    minSuggestedT: 1.1,
    maxSuggestedT: 1.9,
    cdA: 0.62,
    crr: 0.0125,
    tankLiters: 75,
    bayMaxMm: { length: 1120, width: 940, depth: 840 },
    targetKwPerT: 520,
    targetNmPerT: 480,
    icePreset: {
      formato: 'V',
      v_angle: '90',
      cilindros: 10,
      bore: 92,
      stroke: 80,
      ciclo: '4T',
      combustivel: 'Gasolina 102',
      fuel_system: 'Injeção',
      admissao: 'Twincharge',
      turbo_config: 'Sequencial',
      turbo_bar: 2.0,
      sc_bar: 0.7,
      compression_ratio: 10.8,
      max_rpm: 9800,
      material: 'Titanium Billet',
      piston_material: 'Titânio',
      valve_type: 'Pneumático',
      camshaft: 'DOHC',
      num_valvulas: 4,
      intake_type: 'Dual-Plenum',
      intake_material: 'Fibra de Carbono',
      flywheel: 'Carbono Multi-Disco',
      gearbox_type: 'DCT',
      gearbox_speeds: 7,
      final_drive: 3.73,
    },
    evPreset: {
      topology: 'Quad',
      motor_type: 'Axial Flux',
      stator_diam: 255,
      stack_len: 165,
      rotor_type: 'Manga Carbono (Alta RPM)',
      bearing_type: 'Cerâmica Si3N4',
      cooling: 'Imersão Dielétrica',
      field_weakening: 'Agressivo',
      voltage: 1200,
      inverter: 'SiC Racing 1200A',
      current_limit: 950,
      battery_chem: 'Estado Sólido',
      battery_kwh: 110,
      drive_mode: 'Ludicrous',
      max_rpm: 21000,
    },
  },
  offroad: {
    id: 'offroad',
    labelPt: 'Pickup / Off-Road 4×4',
    labelEn: 'Pickup / 4×4 Off-Road',
    defaultWeightT: 2.6,
    minSuggestedT: 2.0,
    maxSuggestedT: 4.5,
    cdA: 1.15,
    crr: 0.0155,
    tankLiters: 95,
    bayMaxMm: { length: 1020, width: 920, depth: 920 },
    targetKwPerT: 110,
    targetNmPerT: 255,
    icePreset: {
      formato: 'V',
      v_angle: '60',
      cilindros: 6,
      bore: 92,
      stroke: 102,
      ciclo: '4T',
      combustivel: 'Diesel',
      fuel_system: 'Injeção',
      admissao: 'Turbo',
      turbo_bar: 1.8,
      sc_bar: 0,
      compression_ratio: 17.2,
      max_rpm: 4600,
      material: 'Ferro Fundido',
      piston_material: 'Forged Heavy',
      valve_type: 'VVT',
      camshaft: 'DOHC',
      num_valvulas: 4,
      intake_type: 'Plenum OEM',
      intake_material: 'Alumínio Fundido',
      flywheel: 'Dupla Massa',
      gearbox_type: 'Automática',
      gearbox_speeds: 8,
      final_drive: 4.10,
    },
    evPreset: {
      topology: 'Quad',
      motor_type: 'PMSM',
      stator_diam: 250,
      stack_len: 185,
      cooling: 'Glicol (Camisa Água)',
      voltage: 800,
      battery_chem: 'NMC 811',
      battery_kwh: 135,
      drive_mode: 'Normal',
      max_rpm: 14500,
    },
  },
  truck_light: {
    id: 'truck_light',
    labelPt: 'Camião Médio / Autocarro',
    labelEn: 'Medium Truck / Coach',
    defaultWeightT: 12.0,
    minSuggestedT: 5.0,
    maxSuggestedT: 18.0,
    cdA: 3.4,
    crr: 0.0085,
    tankLiters: 260,
    bayMaxMm: { length: 1380, width: 980, depth: 1180 },
    targetKwPerT: 26,
    targetNmPerT: 105,
    icePreset: {
      formato: 'I',
      cilindros: 6,
      bore: 112,
      stroke: 132,
      ciclo: '4T',
      combustivel: 'Diesel',
      fuel_system: 'Injeção',
      admissao: 'Turbo',
      turbo_bar: 2.2,
      sc_bar: 0,
      compression_ratio: 17.5,
      max_rpm: 2800,
      material: 'Ferro Fundido',
      piston_material: 'Forged Heavy',
      valve_type: 'Molas',
      camshaft: 'OHV',
      num_valvulas: 4,
      intake_type: 'Plenum OEM',
      intake_material: 'Alumínio Fundido',
      flywheel: 'Monomassa Aço',
      gearbox_type: 'Automática',
      gearbox_speeds: 8,
      final_drive: 4.56,
    },
    evPreset: {
      topology: 'Dual',
      motor_type: 'Induction AC',
      rotor_type: 'Gaiola de Cobre',
      stator_diam: 320,
      stack_len: 260,
      cooling: 'Óleo Direto',
      voltage: 800,
      battery_chem: 'LFP (LiFePO4)',
      battery_kwh: 220,
      drive_mode: 'Normal',
      max_rpm: 10500,
    },
  },
  truck_heavy: {
    id: 'truck_heavy',
    labelPt: 'Camião Pesado TIR (até 30T)',
    labelEn: 'Heavy Semi Haulage (up to 30T)',
    defaultWeightT: 28.0,
    minSuggestedT: 18.0,
    maxSuggestedT: 30.0,
    cdA: 5.2,
    crr: 0.0068,
    tankLiters: 600,
    bayMaxMm: { length: 1680, width: 1150, depth: 1350 },
    targetKwPerT: 15,
    targetNmPerT: 90,
    icePreset: {
      formato: 'I',
      cilindros: 6,
      bore: 131,
      stroke: 158,
      ciclo: '4T',
      combustivel: 'Diesel',
      fuel_system: 'Injeção',
      admissao: 'Twincharge',
      turbo_config: 'Compound',
      turbo_bar: 2.6,
      sc_bar: 0.6,
      compression_ratio: 18.0,
      max_rpm: 2200,
      material: 'Ferro Fundido',
      piston_material: 'Forged Heavy',
      valve_type: 'Molas',
      camshaft: 'SOHC',
      num_valvulas: 4,
      intake_type: 'Dual-Plenum',
      intake_material: 'Alumínio Fundido',
      flywheel: 'Monomassa Aço',
      gearbox_type: 'Automática',
      gearbox_speeds: 8,
      final_drive: 4.56,
    },
    evPreset: {
      topology: 'Tri',
      motor_type: 'PMSM',
      stator_diam: 350,
      stack_len: 280,
      cooling: 'Óleo Direto',
      voltage: 900,
      battery_chem: 'LFP (LiFePO4)',
      battery_kwh: 250,
      drive_mode: 'Eco',
      max_rpm: 9000,
    },
  },
};

export function clampVehicleWeightTonnes(val: number): number {
  if (!Number.isFinite(val)) return 1.5;
  return Math.max(MIN_VEHICLE_WEIGHT_T, Math.min(MAX_VEHICLE_WEIGHT_T, Math.round(val * 10) / 10));
}

export function computeIcePhysicalDimensionsAndWeight(cfg: IceConfig): {
  coreEngineWeightKg: number;
  powertrainWeightKg: number;
  dimensions: EngineDimensionsMm;
} {
  const cyl = Math.max(1, Number(cfg.cilindros) || 4);
  const bore = Math.max(20, Number(cfg.bore) || 86);
  const stroke = Math.max(20, Number(cfg.stroke) || 86);
  const fmt = cfg.formato || 'I';
  const isWankel = fmt === 'WANKEL';
  const isV = fmt === 'V';
  const isW = fmt === 'W';
  const isVR = fmt === 'VR';
  const isBoxer = fmt === 'B';

  const unitCc = (Math.PI / 4.0) * Math.pow(bore / 10.0, 2) * (stroke / 10.0);
  const dispLiters = (unitCc * (isWankel ? 1.308 : 1.0) * cyl) / 1000.0;

  // Physical envelope (mm)
  const bankCols = isV || isBoxer ? Math.ceil(cyl / 2) : isW ? Math.ceil(cyl / 3) : cyl;
  const pitchRatio = isVR ? 0.94 : isW ? 1.05 : 1.18;
  let lengthMm = isWankel
    ? 220 + cyl * (48 + stroke * 0.48)
    : 155 + bankCols * bore * pitchRatio + (cfg.admissao === 'Twincharge' ? 145 : 70);

  let widthMm = 380 + bore * 2.1;
  let depthMm = 260 + stroke * 2.7;

  if (isWankel) {
    widthMm = 260 + bore * 2.05;
    depthMm = 240 + bore * 2.15;
  } else if (isBoxer) {
    widthMm = 340 + stroke * 3.8 + bore * 1.4;
    depthMm = 320 + bore * 2.3;
  } else if (isV || isW) {
    const deg = cfg.v_angle === '90' ? 90 : isW ? 72 : 60;
    const rad = ((deg * 0.5) * Math.PI) / 180;
    const bankReach = stroke * 2.0 + bore * 1.35;
    widthMm = 250 + Math.sin(rad) * bankReach * 2 + (isW ? 95 : 0);
    depthMm = 270 + Math.cos(rad) * bankReach;
  } else if (isVR) {
    widthMm = 340 + bore * 2.4;
    depthMm = 285 + stroke * 2.75;
  }

  if (cfg.camshaft === 'OHV' && !isWankel) depthMm -= 68;
  else if (cfg.camshaft === 'DOHC' && !isWankel) depthMm += 42;

  if (['Turbo', 'Biturbo', 'Quad Turbo', 'Twincharge'].includes(cfg.admissao)) {
    const turboWidthExtra = cfg.admissao === 'Biturbo' || cfg.admissao === 'Quad Turbo' ? 175 : 115;
    widthMm += turboWidthExtra;
  }
  if (['Supercompressor', 'Twincharge'].includes(cfg.admissao)) {
    depthMm += 138;
  }
  if (cfg.hybrid_enabled) {
    lengthMm += cfg.hybrid_type === 'EREV Série' ? 210 : 120;
  }

  // Mass estimation (kg)
  const blockMatMult: Record<string, number> = {
    Alumínio: 1.0,
    'Ferro Fundido': 1.38,
    'Alumínio Billet': 0.94,
    Forged: 0.98,
    'Forged Heavy': 1.18,
    Billet: 0.95,
    Magnésio: 0.80,
    Titanium: 0.88,
    'Titanium Billet': 0.85,
    'Titanium Forged': 0.87,
  };
  const intakeMatWeightDelta: Record<string, number> = {
    'Alumínio Fundido': 0,
    'Plástico ABS': -4.5,
    'Alumínio Billet': -1.0,
    'Fibra de Carbono': -6.2,
    Magnésio: -3.5,
    Titânio: -2.0,
  };
  const flyWeightDelta: Record<string, number> = {
    'Monomassa Aço': 4.5,
    'Dupla Massa': 7.5,
    'Aligeirado Cromoly': -2.0,
    'Alumínio Billet': -3.8,
    'Carbono Multi-Disco': -5.6,
  };
  const admWeight: Record<string, number> = {
    Atmosférico: 0,
    Turbo: 16,
    Supercompressor: 22,
    Biturbo: 28,
    'Quad Turbo': 42,
    Twincharge: 36,
  };

  let fmtWeightFactor = 1.0;
  if (isWankel) fmtWeightFactor = 0.64;
  else if (isV) fmtWeightFactor = 1.12;
  else if (isW) fmtWeightFactor = 1.22;
  else if (isBoxer) fmtWeightFactor = 1.08;

  const baseCoreKg =
    (isWankel ? 42 : 58) +
    Math.pow(Math.max(0.25, dispLiters), 0.78) * 34 * fmtWeightFactor +
    cyl * (isWankel ? 9 : 4.2);

  const coreEngineWeightKg =
    baseCoreKg * (blockMatMult[cfg.material] || 1.0) +
    (admWeight[cfg.admissao] || 0) +
    (intakeMatWeightDelta[cfg.intake_material] ?? 0) +
    (flyWeightDelta[cfg.flywheel] ?? 0) +
    (Number(cfg.damper_weight) || 2.5);

  const gearboxKg =
    28 +
    (Number(cfg.gearbox_speeds) || 6) * 2.8 +
    (cfg.gearbox_type === 'Automática' ? 18 : cfg.gearbox_type === 'AMT' ? 6 : 0);

  let hybridKg = 0;
  if (cfg.hybrid_enabled) {
    const kwhDensityKgPerKwh =
      cfg.battery_chem === 'LFP (LiFePO4)'
        ? 6.4
        : cfg.battery_chem === 'Supercondensador'
          ? 9.2
          : cfg.battery_chem === 'Estado Sólido'
            ? 3.8
            : 4.8;
    hybridKg = 14 + (Number(cfg.emotor_kw) || 60) * 0.28 + (Number(cfg.battery_kwh) || 5) * kwhDensityKgPerKwh;
  }

  return {
    coreEngineWeightKg: Math.max(28, Math.round(coreEngineWeightKg)),
    powertrainWeightKg: Math.max(45, Math.round(coreEngineWeightKg + gearboxKg + hybridKg)),
    dimensions: {
      lengthMm: Math.round(lengthMm),
      widthMm: Math.round(widthMm),
      depthMm: Math.round(depthMm),
      volumeLiters: Math.round((lengthMm * widthMm * depthMm) / 1e6),
    },
  };
}

export function computeEvPhysicalDimensionsAndWeight(cfg: EvConfig): {
  coreEngineWeightKg: number;
  powertrainWeightKg: number;
  dimensions: EngineDimensionsMm;
} {
  const units = TOPOLOGY_UNIT_COUNTS[cfg.topology] || 1;
  const diam = Math.max(120, Number(cfg.stator_diam) || 240);
  const stack = Math.max(50, Number(cfg.stack_len) || 165);
  const isAxial = cfg.motor_type === 'Axial Flux';

  const lengthMm = Math.round((isAxial ? stack * 0.72 : stack) + 190 + (units > 1 ? 85 : 0));
  const widthMm = Math.round(diam + 135 + (units >= 4 ? 240 : 0));
  const depthMm = Math.round(diam + 115);

  const housingMult =
    cfg.housing_mat === 'Fibra de Carbono'
      ? 0.76
      : cfg.housing_mat === 'Magnésio'
        ? 0.84
        : 1.0;
  const motorUnitKg =
    (18 + Math.pow(diam / 240, 2) * (stack / 165) * 32) * (isAxial ? 0.78 : 1.0) * housingMult +
    (Number(cfg.rotor_mass) || 14.5);
  const coreEngineWeightKg = Math.round(motorUnitKg * units);

  const kwhKgMap: Record<string, number> = {
    'LFP (LiFePO4)': 6.1,
    'NMC 811': 4.7,
    'NCA Performance': 4.5,
    'Estado Sólido': 3.3,
    Supercondensador: 8.8,
  };
  const batteryKg = (Number(cfg.battery_kwh) || 85) * (kwhKgMap[cfg.battery_chem] || 4.8) + 32;
  const gbInverterKg = units * 14 + (cfg.gearbox_type === 'Caixa EV 2V' ? 24 : 15);

  return {
    coreEngineWeightKg,
    powertrainWeightKg: Math.round(coreEngineWeightKg + batteryKg + gbInverterKg),
    dimensions: {
      lengthMm,
      widthMm,
      depthMm,
      volumeLiters: Math.round((lengthMm * widthMm * depthMm) / 1e6),
    },
  };
}

export function computeFineTunerMetrics(params: {
  mode: 'ice' | 'hybrid' | 'electric';
  archetypeId: VehicleArchetypeId;
  vehicleWeightTonnes: number;
  peakPowerKw: number;
  peakTorqueNm: number;
  maxRpm: number;
  iceConfig?: IceConfig;
  evConfig?: EvConfig;
  evEffPct?: number;
  chassisConfig?: ChassisConfig;
  lang: AppLang;
}): FineTunerMetrics {
  const arch = VEHICLE_ARCHETYPES[params.archetypeId] || VEHICLE_ARCHETYPES.gt;
  const chassisM = params.chassisConfig
    ? computeChassisMetrics(
        fitChassisToEngine(params.chassisConfig, params.mode === 'electric' ? null : params.iceConfig, params.mode === 'hybrid')
      )
    : null;
  const weightT = clampVehicleWeightTonnes(
    params.vehicleWeightTonnes + (chassisM ? chassisM.totalWeightDeltaKg / 1000 : 0)
  );
  const totalWeightKg = Math.round(weightT * 1000);

  const phys =
    params.mode === 'electric' && params.evConfig
      ? computeEvPhysicalDimensionsAndWeight(params.evConfig)
      : computeIcePhysicalDimensionsAndWeight(
          params.iceConfig || (VEHICLE_ARCHETYPES.gt.icePreset as IceConfig)
        );

  const pwKwPerT = params.peakPowerKw / weightT;
  const pwHpPerT = (params.peakPowerKw * 1.34102209) / weightT;
  const tqNmPerT = params.peakTorqueNm / weightT;

  // Bay fit check against selected car class
  const bay = arch.bayMaxMm;
  const bayFits =
    phys.dimensions.lengthMm <= bay.length &&
    phys.dimensions.widthMm <= bay.width &&
    phys.dimensions.depthMm <= bay.depth;
  const bayFitLabel = bayFits
    ? params.lang === 'en'
      ? 'Fits Bay'
      : 'Cabe no Cofre'
    : params.lang === 'en'
      ? 'Tight / Oversize'
      : 'Excede Cofre';

  // Acceleration, top speed, gradeability physics
  const g = 9.81;
  const rollForce = totalWeightKg * g * arch.crr;
  const peakWheelTorqueApprox =
    params.peakTorqueNm *
    (params.mode === 'electric'
      ? params.evConfig?.final_drive || 9.73
      : (params.iceConfig?.final_drive || 3.7) * 3.1);
  const wheelRadiusM = weightT >= 8 ? 0.50 : 0.33;
  const tractiveForce = Math.min(totalWeightKg * g * 0.92, peakWheelTorqueApprox / wheelRadiusM);
  const netGradeSin = Math.max(0.01, Math.min(0.65, (tractiveForce - rollForce) / (totalWeightKg * g)));
  const maxGradePct = Math.round(Math.tan(Math.asin(netGradeSin)) * 100);

  // 0-100 km/h estimate from power/weight + chassis launch grip + drivetrain eff
  const effPw = Math.max(8, pwKwPerT * (chassisM ? chassisM.drivetrainEfficiency / 0.89 : 1));
  const launchFactor = chassisM ? 1 / Math.pow(Math.max(0.75, chassisM.launchGripMult), 0.52) : 1;
  const zeroTo100Sec = Math.max(
    1.7,
    Math.min(
      68.0,
      Number(((1.45 + 315 / effPw + Math.max(0, weightT - 2.2) * 0.65) * launchFactor).toFixed(1))
    )
  );

  // Top speed from aero + rolling power balance
  const aeroSpeedMs = Math.cbrt((params.peakPowerKw * 920) / Math.max(0.45, arch.cdA));
  const massRollFactor = Math.max(0.55, 1.0 - (weightT - 1.5) * 0.014);
  const topSpeedKmh = Math.round(Math.max(80, Math.min(440, aeroSpeedMs * 3.6 * massRollFactor)));

  // Fuel Consumption & Autonomy (L/100km & MPG)
  let lPer100Km = 8.0;
  let kwhPer100Km: number | null = null;
  let rangeKm = 550;
  let tankOrBatteryLabel = `${arch.tankLiters} L`;

  const lossEffFactor = chassisM ? 0.89 / Math.max(0.72, chassisM.drivetrainEfficiency) : 1;
  if (params.mode === 'electric' && params.evConfig) {
    const eff = Math.max(0.75, Math.min(0.98, (params.evEffPct || 94) / 100));
    const vCruiseMs = weightT >= 10 ? 22.2 : 25.0; // 80 km/h heavy / 90 km/h car
    const cruisePowerKw =
      ((rollForce + 0.5 * 1.225 * arch.cdA * vCruiseMs * vCruiseMs) * vCruiseMs) / (1000 * eff);
    const auxKw = weightT >= 10 ? 4.5 : 1.4;
    const speedKmh = vCruiseMs * 3.6;
    kwhPer100Km = Number((((cruisePowerKw + auxKw) / speedKmh) * 100 * 1.08 * lossEffFactor).toFixed(1));
    // Gasoline energy equivalent (8.9 kWh/L) so user can read L/100km eq & MPGe
    lPer100Km = Number(Math.max(0.6, kwhPer100Km / 8.9).toFixed(1));
    const kwhCap = Math.max(20, Number(params.evConfig.battery_kwh) || 85);
    rangeKm = Math.round((kwhCap * 0.92 / Math.max(5, kwhPer100Km)) * 100);
    tankOrBatteryLabel = `${kwhCap.toFixed(0)} kWh`;
  } else if (params.iceConfig) {
    const cfg = params.iceConfig;
    const isDiesel = cfg.combustivel === 'Diesel' || cfg.combustivel === 'Biodiesel';
    const isCarb = !isDiesel && cfg.fuel_system === 'Carburador';
    const is2T = cfg.ciclo === '2T' && cfg.formato !== 'WANKEL';
    const isWankel = cfg.formato === 'WANKEL';
    const cyl = Math.max(1, Number(cfg.cilindros) || 4);
    const unitCc = (Math.PI / 4.0) * Math.pow((cfg.bore || 86) / 10.0, 2) * ((cfg.stroke || 86) / 10.0);
    const litros = (unitCc * (isWankel ? 1.308 : 1.0) * cyl) / 1000.0;

    const vCruiseMs = weightT >= 10 ? 22.2 : 25.0;
    const speedKmh = vCruiseMs * 3.6;
    const loadPowerKw =
      ((rollForce + 0.5 * 1.225 * arch.cdA * vCruiseMs * vCruiseMs) * vCruiseMs) / 1000.0;

    let thermalEff = isDiesel ? 0.41 : 0.31;
    if (cfg.compression_ratio >= 11 && !isDiesel) thermalEff += 0.025;
    if (isCarb) thermalEff *= 0.87;
    if (is2T) thermalEff *= 0.78;
    if (isWankel) thermalEff *= 0.80;
    if (cfg.admissao === 'Turbo' || cfg.admissao === 'Biturbo') thermalEff *= 1.04;
    if (cfg.admissao === 'Supercompressor') thermalEff *= 0.94;
    if (cfg.combustivel === 'Etanol (E85)') thermalEff *= 0.76; // Lower energy density L/100km
    if (cfg.combustivel === 'Metanol') thermalEff *= 0.56;
    if (cfg.combustivel === 'Nitrometano') thermalEff *= 0.34;

    const hybridGain = cfg.hybrid_enabled
      ? cfg.hybrid_type === 'PHEV P2+P4'
        ? 1.48
        : cfg.hybrid_type === 'MHEV 48V'
          ? 1.12
          : 1.28
      : 1.0;

    const pumpLossL100 = Math.max(0.8, litros * 1.15 * (cfg.admissao === 'Atmosférico' ? 1.0 : 0.92));
    const energyKwhPerL = isDiesel ? 9.9 : 8.9;
    const gearMult = Math.max(0.88, 1.06 - (Number(cfg.gearbox_speeds) || 6) * 0.018);

    const rawL100 =
      ((((loadPowerKw / Math.max(0.18, thermalEff)) / energyKwhPerL / speedKmh) * 100 * gearMult +
        pumpLossL100 * (weightT > 8 ? 0.55 : 1.0)) *
        lossEffFactor) /
      hybridGain;

    lPer100Km = Number(Math.max(1.8, Math.min(180.0, rawL100)).toFixed(1));

    // Scale realistic fuel tank for heavier trucks when user raises vehicle weight up to 30T
    const tankL = Math.max(arch.tankLiters, Math.round(40 + weightT * 18));
    rangeKm = Math.round((tankL / lPer100Km) * 100);
    tankOrBatteryLabel = cfg.hybrid_enabled
      ? `${tankL} L + ${Number(cfg.battery_kwh || 0).toFixed(1)} kWh`
      : `${tankL} L`;
  }

  const mpgUs = Number((235.214583 / Math.max(0.5, lPer100Km)).toFixed(1));
  const mpgUk = Number((282.480936 / Math.max(0.5, lPer100Km)).toFixed(1));
  const rangeMi = Math.round(rangeKm * 0.621371);

  return {
    vehicleWeightTonnes: weightT,
    totalWeightKg,
    engineCoreWeightKg: phys.coreEngineWeightKg,
    powertrainWeightKg: phys.powertrainWeightKg,
    dimensions: phys.dimensions,
    bayFits,
    bayFitLabel,
    powerToWeightKwPerT: Math.round(pwKwPerT),
    powerToWeightHpPerT: Math.round(pwHpPerT),
    torqueToWeightNmPerT: Math.round(tqNmPerT),
    lPer100Km,
    mpgUs,
    mpgUk,
    kwhPer100Km,
    tankOrBatteryLabel,
    rangeKm,
    rangeMi,
    zeroTo100Sec,
    topSpeedKmh,
    maxGradePct,
  };
}

function normalizePromptText(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export interface PromptIntent {
  archId: VehicleArchetypeId;
  matchedArch: boolean;
  goal: FineTunerGoal;
  matchedGoal: boolean;
  suggestedWeightT: number;
  matchedWeight: boolean;
  requestedFormato?: string;
  requestedCilindros?: number;
  requestedAdmissao?: string;
  requestedTurboCfg?: string;
  requestedFuel?: string;
  requestedFuelSystem?: string;
  requestedEvTopology?: string;
  requestedEvMotorType?: string;
  hasCustomIntent: boolean;
}

export function inferIntentFromPrompt(
  prompt: string,
  currentArch: VehicleArchetypeId,
  currentGoal: FineTunerGoal,
  currentWeightT: number
): PromptIntent {
  const q = normalizePromptText(prompt);
  let archId = currentArch;
  let matchedArch = false;
  let goal = currentGoal;
  let matchedGoal = false;
  let suggestedWeightT = currentWeightT;
  let matchedWeight = false;

  if (!q) {
    return {
      archId,
      matchedArch,
      goal,
      matchedGoal,
      suggestedWeightT,
      matchedWeight,
      hasCustomIntent: false,
    };
  }

  // Extract explicit tonnage ("24t", "2.2 t", "15 toneladas") or kilograms ("1500 kg")
  const tonMatch = q.match(/(\d+(?:[.,]\d+)?)\s*(?:t\b|ton(?:elada)?s?\b)/);
  const kgMatch = q.match(/(\d+(?:[.,]\d+)?)\s*kg\b/);
  if (tonMatch) {
    const parsedT = parseFloat(tonMatch[1].replace(',', '.'));
    if (Number.isFinite(parsedT)) {
      suggestedWeightT = clampVehicleWeightTonnes(parsedT);
      matchedWeight = true;
    }
  } else if (kgMatch) {
    const parsedKg = parseFloat(kgMatch[1].replace(',', '.'));
    if (Number.isFinite(parsedKg) && parsedKg >= 300) {
      suggestedWeightT = clampVehicleWeightTonnes(parsedKg / 1000);
      matchedWeight = true;
    }
  }

  // Car archetype detection (Portuguese + English, accent-insensitive)
  if (/(semi|tir|pesad|heavy truck|haul|camiao pesado|carga pesada|articulad)/.test(q)) {
    archId = 'truck_heavy';
    if (!matchedWeight) suggestedWeightT = 28.0;
    goal = 'towing';
    matchedArch = true;
  } else if (/(camiao|camioneta|furgao|truck|van\b|autocarro|\bbus\b|reboque|tow)/.test(q)) {
    archId = 'truck_light';
    if (!matchedWeight) suggestedWeightT = 12.0;
    goal = 'towing';
    matchedArch = true;
  } else if (/(offroad|off-road|off road|pickup|pick-up|4x4|\bsuv\b|jipe|jeep|\btt\b|todo.?terreno|lama|trail|duna)/.test(q)) {
    archId = 'offroad';
    if (!matchedWeight) suggestedWeightT = 2.5;
    matchedArch = true;
  } else if (/(hyper|hiper|hypercar|hipercarro|\bf1\b|formula|le mans|\blmp\b|top speed|velocidade maxima|380|400|450)/.test(q)) {
    archId = 'hypercar';
    if (!matchedWeight) suggestedWeightT = 1.45;
    goal = 'performance';
    matchedArch = true;
  } else if (/(supercar|supercarro|superdesportivo|super\s*car|320|350)/.test(q)) {
    archId = 'supercar';
    if (!matchedWeight) suggestedWeightT = 1.48;
    goal = 'performance';
    matchedArch = true;
  } else if (/(track|pista|drift|time attack|\brace\b|racing|corrida|rally|rali|desportiv|sport|coupe|drag|arrancada|circuito|competicao)/.test(q)) {
    archId = 'track';
    if (!matchedWeight) suggestedWeightT = 1.3;
    goal = 'performance';
    matchedArch = true;
  } else if (/(gt|sedan|berlina|muscle|cruise|estrada|touring|carrinha|familiar|viagem)/.test(q)) {
    archId = 'gt';
    if (!matchedWeight) suggestedWeightT = 1.8;
    matchedArch = true;
  } else if (/(compacto|compact|hatchback|hatch|hot\s*hatch)/.test(q)) {
    archId = 'compact_hatch';
    if (!matchedWeight) suggestedWeightT = 1.3;
    matchedArch = true;
  } else if (/(city|citadino|urbano|cidade|utilitario|pequeno|kei|daily|dia a dia|barato)/.test(q)) {
    archId = 'city';
    if (!matchedWeight) suggestedWeightT = 1.05;
    goal = 'economy';
    matchedArch = true;
  } else if (matchedWeight) {
    // Infer sensible vehicle class from weight alone if user only wrote e.g. "26t" or "1100 kg"
    if (suggestedWeightT >= 18.0) {
      archId = 'truck_heavy';
      goal = 'towing';
      matchedArch = true;
    } else if (suggestedWeightT >= 5.0) {
      archId = 'truck_light';
      goal = 'towing';
      matchedArch = true;
    } else if (suggestedWeightT >= 2.2) {
      archId = 'offroad';
      matchedArch = true;
    }
  }

  // Goal detection
  if (/(econ|autonom|poupa|consumo|l\/100|mpg|range|alcance|ecologic)/.test(q)) {
    goal = 'economy';
    matchedGoal = true;
  } else if (/(potencia|rapido|veloz|fast|power|drift|track|pista|drag|arrancada|corrida|race|agressiv)/.test(q)) {
    goal = 'performance';
    matchedGoal = true;
  } else if (/(binario|torque|reboque|tow|subida|carga|forca)/.test(q)) {
    goal = 'towing';
    matchedGoal = true;
  }

  // Specific engine layout / cylinder count detection
  let requestedFormato: string | undefined;
  let requestedCilindros: number | undefined;
  if (/\bw\s*16\b/.test(q)) {
    requestedFormato = 'W';
    requestedCilindros = 16;
  } else if (/\bw\s*12\b/.test(q)) {
    requestedFormato = 'W';
    requestedCilindros = 12;
  } else if (/\bv\s*16\b/.test(q)) {
    requestedFormato = 'V';
    requestedCilindros = 16;
  } else if (/\bv\s*12\b/.test(q)) {
    requestedFormato = 'V';
    requestedCilindros = 12;
  } else if (/\bv\s*10\b/.test(q)) {
    requestedFormato = 'V';
    requestedCilindros = 10;
  } else if (/\bv\s*8\b/.test(q)) {
    requestedFormato = 'V';
    requestedCilindros = 8;
  } else if (/\bvr\s*6\b/.test(q)) {
    requestedFormato = 'VR';
    requestedCilindros = 6;
  } else if (/\bvr\s*5\b/.test(q)) {
    requestedFormato = 'VR';
    requestedCilindros = 5;
  } else if (/\bv\s*6\b/.test(q)) {
    requestedFormato = 'V';
    requestedCilindros = 6;
  } else if (/\bv\s*4\b/.test(q)) {
    requestedFormato = 'V';
    requestedCilindros = 4;
  } else if (/(boxer|flat)/.test(q)) {
    requestedFormato = 'B';
    requestedCilindros = /(\b6\b|6\s*cil)/.test(q) ? 6 : /(\b8\b|8\s*cil)/.test(q) ? 8 : 4;
  } else if (/(wankel|rotat|rx7|rx-7|rx8)/.test(q)) {
    requestedFormato = 'WANKEL';
    requestedCilindros = /(\b4\b)/.test(q) ? 4 : /(\b3\b)/.test(q) ? 3 : 2;
  } else if (/(\bi\s*6\b|6\s*em\s*linha|inline\s*6|6\s*cil)/.test(q)) {
    requestedFormato = 'I';
    requestedCilindros = 6;
  } else if (/(\bi\s*5\b|5\s*em\s*linha|inline\s*5|5\s*cil)/.test(q)) {
    requestedFormato = 'I';
    requestedCilindros = 5;
  } else if (/(\bi\s*4\b|4\s*em\s*linha|inline\s*4|4\s*cil)/.test(q)) {
    requestedFormato = 'I';
    requestedCilindros = 4;
  } else if (/(\bi\s*3\b|3\s*em\s*linha|inline\s*3|3\s*cil)/.test(q)) {
    requestedFormato = 'I';
    requestedCilindros = 3;
  }

  // Specific induction detection
  let requestedAdmissao: string | undefined;
  let requestedTurboCfg: string | undefined;
  if (/(twincharge|compound)/.test(q)) {
    requestedAdmissao = 'Twincharge';
    if (/compound/.test(q)) requestedTurboCfg = 'Compound';
    else if (/sequencial|sequential/.test(q)) requestedTurboCfg = 'Sequencial';
    else if (/paralelo|parallel/.test(q)) requestedTurboCfg = 'Paralelo';
  } else if (/(quad\s*turbo|quadturbo)/.test(q)) {
    requestedAdmissao = 'Quad Turbo';
  } else if (/(biturbo|bi-turbo|twin\s*turbo|twinturbo)/.test(q)) {
    requestedAdmissao = 'Biturbo';
  } else if (/(supercompressor|supercharger|kompressor|blower)/.test(q)) {
    requestedAdmissao = 'Supercompressor';
  } else if (/\bturbo\b/.test(q)) {
    requestedAdmissao = 'Turbo';
  } else if (/(aspirado|atmosferico|naturally\s*aspirated|\bna\b)/.test(q)) {
    requestedAdmissao = 'Atmosférico';
  }

  // Specific fuel / fuel delivery detection
  let requestedFuel: string | undefined;
  let requestedFuelSystem: string | undefined;
  if (/biodiesel/.test(q)) {
    requestedFuel = 'Biodiesel';
    requestedFuelSystem = 'Injeção';
  } else if (/(diesel|gasoleo)/.test(q)) {
    requestedFuel = 'Diesel';
    requestedFuelSystem = 'Injeção';
  } else if (/(nitrometano|\bnitro\b)/.test(q)) {
    requestedFuel = 'Nitrometano';
  } else if (/metanol/.test(q)) {
    requestedFuel = 'Metanol';
  } else if (/(e85|etanol)/.test(q)) {
    requestedFuel = 'Etanol (E85)';
  } else if (/(gasolina|petrol|gas\b)/.test(q)) {
    requestedFuel = goal === 'performance' ? 'Gasolina 102' : 'Gasolina 95';
  }

  if (/(carburador|carburetor|\bcarb\b)/.test(q) && requestedFuel !== 'Diesel' && requestedFuel !== 'Biodiesel') {
    requestedFuelSystem = 'Carburador';
  } else if (/(injecao|injection|\befi\b)/.test(q)) {
    requestedFuelSystem = 'Injeção';
  }

  // Specific EV topology / motor type hints
  let requestedEvTopology: string | undefined;
  let requestedEvMotorType: string | undefined;
  if (/(quad|4\s*motor)/.test(q)) requestedEvTopology = 'Quad';
  else if (/(tri|3\s*motor)/.test(q)) requestedEvTopology = 'Tri';
  else if (/(dual|awd|2\s*motor)/.test(q)) requestedEvTopology = 'Dual';
  else if (/(in-wheel|hub|roda)/.test(q)) requestedEvTopology = 'In-Wheel';
  else if (/(single|1\s*motor|traseira|fwd|rwd)/.test(q)) requestedEvTopology = 'Single';

  if (/axial/.test(q)) requestedEvMotorType = 'Axial Flux';
  else if (/(inducao|induction)/.test(q)) requestedEvMotorType = 'Induction AC';
  else if (/(synrm|relutancia)/.test(q)) requestedEvMotorType = 'SynRM';
  else if (/pmsm/.test(q)) requestedEvMotorType = 'PMSM';

  const hasCustomIntent = Boolean(
    matchedArch ||
      matchedGoal ||
      matchedWeight ||
      requestedFormato ||
      requestedAdmissao ||
      requestedFuel ||
      requestedFuelSystem ||
      requestedEvTopology ||
      requestedEvMotorType
  );

  return {
    archId,
    matchedArch,
    goal,
    matchedGoal,
    suggestedWeightT,
    matchedWeight,
    requestedFormato,
    requestedCilindros,
    requestedAdmissao,
    requestedTurboCfg,
    requestedFuel,
    requestedFuelSystem,
    requestedEvTopology,
    requestedEvMotorType,
    hasCustomIntent,
  };
}

const BASE_ICE_FALLBACK: IceConfig = {
  bore: 86,
  stroke: 86,
  compression_ratio: 10,
  max_rpm: 6500,
  combustivel: 'Gasolina 95',
  ciclo: '4T',
  cilindros: 4,
  admissao: 'Atmosférico',
  turbo_config: 'Paralelo',
  fuel_system: 'Injeção',
  intake_type: 'Plenum OEM',
  intake_material: 'Plástico ABS',
  radiator_type: 'OEM Alumínio',
  flywheel: 'Monomassa Aço',
  damper: 'Elastómero OEM',
  damper_weight: 3.2,
  gearbox_type: 'Manual',
  gearbox_speeds: 6,
  clutch_type: 'Monodisco Orgânica',
  final_drive: 3.73,
  exhaust_type: 'OEM Catalisador',
  exhaust_tips: 'Simples',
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
};

const BASE_EV_FALLBACK: EvConfig = {
  topology: 'Single',
  motor_type: 'PMSM',
  stator_diam: 240,
  stack_len: 165,
  poles: 8,
  winding: 'Hairpin Cobre',
  housing_mat: 'Alumínio Fundido',
  rotor_type: 'Neodímio N52 (V-Shape)',
  cooling: 'Glicol (Camisa Água)',
  bearing_type: 'Aço Padrão',
  field_weakening: 'Equilibrado',
  regen_mode: 'One-Pedal Alta (180 kW)',
  rotor_mass: 14.5,
  voltage: 800,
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

/**
 * Enforces all physical, geometric, mechanical, and thermodynamic constraints on an ICE suggestion
 * so that every AI recommendation operates safely within real engine limits.
 */
export function enforceIcePhysicsLimits(
  baseConfig: IceConfig | undefined,
  patch: Partial<IceConfig>
): Partial<IceConfig> {
  const cfg: IceConfig = { ...BASE_ICE_FALLBACK, ...(baseConfig || {}), ...patch };

  // 1. Valid layout & cylinder count
  const validFmt = FORMAT_CYL_LIMITS[cfg.formato] ? cfg.formato : 'I';
  cfg.formato = validFmt;
  const allowedCyls = FORMAT_CYL_LIMITS[validFmt];
  if (!allowedCyls.includes(cfg.cilindros)) {
    cfg.cilindros = allowedCyls.reduce((best, cur) =>
      Math.abs(cur - cfg.cilindros) < Math.abs(best - cfg.cilindros) ? cur : best
    );
  }

  // 2. Valid cycle & valvetrain
  const allowedCycles = FORMAT_CYCLE_LIMITS[validFmt] || ['4T'];
  if (!allowedCycles.includes(cfg.ciclo)) {
    cfg.ciclo = allowedCycles[0];
  }
  const isWankel = validFmt === 'WANKEL';
  if (isWankel) {
    if (!WANKEL_PORTING_TYPES.includes(cfg.camshaft)) {
      cfg.camshaft = cfg.max_rpm >= 9500 ? 'Peripheral Port' : cfg.max_rpm >= 8200 ? 'Street Port' : 'Side Port';
    }
    if (!WANKEL_APEX_SEALS.includes(cfg.valve_type)) {
      cfg.valve_type =
        cfg.admissao !== 'Atmosférico'
          ? 'Aço Nitretado 3mm'
          : cfg.max_rpm >= 9000
            ? 'Cerâmica Carbono'
            : 'Aço 2mm OEM';
    }
    cfg.num_valvulas = Number(cfg.num_valvulas) === 6 ? 6 : 4;
  } else if (cfg.ciclo === '2T') {
    cfg.valve_type = 'Reed Valve';
    cfg.camshaft = 'Sem Cames (2T)';
  } else {
    if (!FOUR_STROKE_VALVE_TYPES.includes(cfg.valve_type)) {
      cfg.valve_type = 'Molas';
    }
    if (!['OHV', 'SOHC', 'DOHC', 'Freevalve'].includes(cfg.camshaft)) {
      cfg.camshaft = 'DOHC';
    }
    if (cfg.valve_type === 'Freevalve') cfg.camshaft = 'Freevalve';
  }

  // 3. Bore / Stroke / Diesel fuel & CR constraints
  cfg.bore = Math.max(40, Math.min(200, Number(cfg.bore) || 86));
  cfg.stroke = Math.max(40, Math.min(200, Number(cfg.stroke) || 86));
  const isDiesel = cfg.combustivel === 'Diesel' || cfg.combustivel === 'Biodiesel';
  if (isDiesel) {
    cfg.fuel_system = 'Injeção';
    cfg.max_rpm = Math.min(4800, Math.max(1500, Number(cfg.max_rpm) || 2800));
    if (cfg.compression_ratio < 15.0) cfg.compression_ratio = 17.2;
  }

  // 4. Induction, boost & turbo configuration consistency
  const defBoost = DEFAULT_BOOST_BY_ADM[cfg.admissao] || DEFAULT_BOOST_BY_ADM.Atmosférico;
  if (cfg.admissao === 'Atmosférico') {
    cfg.turbo_bar = 0;
    cfg.sc_bar = 0;
    cfg.turbo_config = 'Paralelo';
  } else if (cfg.admissao === 'Turbo') {
    cfg.sc_bar = 0;
    cfg.turbo_bar = Math.max(0.4, Math.min(3.2, Number(cfg.turbo_bar) || defBoost.turbo));
    cfg.turbo_config = 'Paralelo';
  } else if (cfg.admissao === 'Supercompressor') {
    cfg.turbo_bar = 0;
    cfg.sc_bar = Math.max(0.3, Math.min(1.5, Number(cfg.sc_bar) || defBoost.sc));
    cfg.turbo_config = 'Paralelo';
  } else if (cfg.admissao === 'Biturbo' || cfg.admissao === 'Quad Turbo') {
    cfg.sc_bar = 0;
    cfg.turbo_bar = Math.max(0.5, Math.min(3.4, Number(cfg.turbo_bar) || defBoost.turbo));
    if (cfg.turbo_config !== 'Sequencial') cfg.turbo_config = 'Paralelo';
  } else if (cfg.admissao === 'Twincharge') {
    cfg.turbo_bar = Math.max(0.5, Math.min(3.2, Number(cfg.turbo_bar) || defBoost.turbo));
    cfg.sc_bar = Math.max(0.3, Math.min(1.4, Number(cfg.sc_bar) || defBoost.sc));
    if (!['Paralelo', 'Sequencial', 'Compound'].includes(cfg.turbo_config)) {
      cfg.turbo_config = 'Sequencial';
    }
  }

  // 5. Valid gearbox, speeds & final drive enums
  const validGearboxes = [
    'Manual',
    'Gated Manual',
    'Sequencial',
    'DCT',
    'Multi-Embraiagem',
    'Automática',
    'AMT',
    'E-CVT',
  ];
  if (!validGearboxes.includes(cfg.gearbox_type)) {
    cfg.gearbox_type = 'Manual';
  }
  cfg.gearbox_speeds = Math.max(4, Math.min(9, Math.round(Number(cfg.gearbox_speeds) || 6)));
  const rawFd = Number(cfg.final_drive);
  cfg.final_drive = Math.max(
    2.0,
    Math.min(5.0, Math.round((Number.isFinite(rawFd) && rawFd > 0 ? rawFd : 3.73) * 100) / 100)
  );

  // 6. Match harmonic damper weight to this engine before evaluating stress limits
  cfg.damper_weight = computeIdealDamperKg(cfg);

  // 7. Iterative boost, compression ratio & piston speed ceiling enforcement
  for (let pass = 0; pass < 3; pass++) {
    let lim = evaluateIceLimits(cfg, ICE_I18N.en);
    if (lim.overBoost) {
      if (lim.limiteTurboBar > 0 && cfg.turbo_bar > lim.limiteTurboBar) {
        cfg.turbo_bar = Math.max(0.1, Math.floor((lim.limiteTurboBar - 0.1) * 10) / 10);
      }
      if (lim.limiteScBar > 0 && cfg.sc_bar > lim.limiteScBar) {
        cfg.sc_bar = Math.max(0.1, Math.floor((lim.limiteScBar - 0.1) * 10) / 10);
      }
      lim = evaluateIceLimits(cfg, ICE_I18N.en);
      if (lim.overBoost && cfg.admissao === 'Twincharge') {
        cfg.turbo_bar = Math.min(cfg.turbo_bar, Math.max(0.4, Number((lim.limiteBoostBar * 0.45).toFixed(1))));
        cfg.sc_bar = Math.min(cfg.sc_bar, Math.max(0.3, Number((lim.limiteBoostBar * 0.35).toFixed(1))));
        lim = evaluateIceLimits(cfg, ICE_I18N.en);
      }
    }
    if (cfg.compression_ratio > lim.limiteCr - 0.1) {
      cfg.compression_ratio = Math.max(
        isDiesel ? 14.0 : 7.0,
        Math.floor((lim.limiteCr - 0.2) * 10) / 10
      );
    }
    if (lim.velMediaPistao > lim.limiteVm * 0.95) {
      const targetVm = lim.limiteVm * 0.93;
      const strokeM = cfg.stroke / 1000.0;
      const safeRpm = isWankel
        ? Math.floor((((targetVm * 60) / (2 * strokeM * 1.55)) * 3) / 100) * 100
        : Math.floor((targetVm * 60) / (2 * strokeM) / 100) * 100;
      cfg.max_rpm = Math.max(1500, Math.min(cfg.max_rpm, safeRpm));
      cfg.damper_weight = computeIdealDamperKg(cfg);
    } else {
      break;
    }
  }

  return {
    formato: cfg.formato,
    v_angle: cfg.v_angle === '90' ? '90' : '60',
    cilindros: cfg.cilindros,
    bore: cfg.bore,
    stroke: cfg.stroke,
    ciclo: cfg.ciclo,
    combustivel: cfg.combustivel,
    fuel_system: cfg.fuel_system,
    admissao: cfg.admissao,
    turbo_config: cfg.turbo_config,
    turbo_bar: Number(cfg.turbo_bar.toFixed(1)),
    sc_bar: Number(cfg.sc_bar.toFixed(1)),
    compression_ratio: Number(cfg.compression_ratio.toFixed(1)),
    max_rpm: cfg.max_rpm,
    material: cfg.material,
    piston_material: cfg.piston_material,
    valve_type: cfg.valve_type,
    camshaft: cfg.camshaft,
    num_valvulas: cfg.num_valvulas,
    intake_type: cfg.intake_type,
    intake_material: cfg.intake_material,
    flywheel: cfg.flywheel,
    damper_weight: cfg.damper_weight,
    gearbox_type: cfg.gearbox_type,
    gearbox_speeds: cfg.gearbox_speeds,
    final_drive: cfg.final_drive,
  };
}

/**
 * Enforces tip-speed, Back-EMF voltage ceiling, thermal cooling capacity, and valid UI enums on an EV suggestion.
 */
export function enforceEvPhysicsLimits(
  baseConfig: EvConfig | undefined,
  patch: Partial<EvConfig>
): Partial<EvConfig> {
  const cfg: EvConfig = { ...BASE_EV_FALLBACK, ...(baseConfig || {}), ...patch };

  if (!TOPOLOGY_UNIT_COUNTS[cfg.topology]) cfg.topology = 'Single';
  if (!['PMSM', 'Induction AC', 'Axial Flux', 'SynRM'].includes(cfg.motor_type)) {
    cfg.motor_type = 'PMSM';
  }
  if (cfg.motor_type === 'Induction AC') {
    cfg.rotor_type = 'Gaiola de Cobre';
  } else if (
    ![
      'Neodímio N52 (V-Shape)',
      'Halbach Array',
      'Gaiola de Cobre',
      'Rotor Bobinado (EESM)',
      'Manga Carbono (Alta RPM)',
    ].includes(cfg.rotor_type)
  ) {
    cfg.rotor_type = 'Neodímio N52 (V-Shape)';
  }

  cfg.stator_diam = Math.max(120, Math.min(500, Number(cfg.stator_diam) || 240));
  cfg.stack_len = Math.max(50, Math.min(500, Number(cfg.stack_len) || 165));
  cfg.max_rpm = Math.max(3000, Math.min(30000, Number(cfg.max_rpm) || 16000));
  cfg.rotor_mass = computeIdealRotorKg(cfg);

  const coolingTier = [
    'Ar (Aletas)',
    'Glicol (Camisa Água)',
    'Óleo Direto',
    'Imersão Dielétrica',
  ];
  const voltageTier = [400, 800, 900, 1200];

  for (let pass = 0; pass < 4; pass++) {
    const dyno = computeEvDyno(cfg);
    const lim = evaluateEvLimits(cfg, dyno.peakPowerKw, EV_I18N.en);
    if (!lim.alerta) break;

    if (lim.unitKw > lim.coolingCapKw) {
      const idx = coolingTier.indexOf(cfg.cooling);
      if (idx >= 0 && idx < coolingTier.length - 1) {
        cfg.cooling = coolingTier[idx + 1];
      } else {
        cfg.current_limit = Math.max(200, Math.floor((cfg.current_limit * 0.82) / 25) * 25);
      }
    }

    if (cfg.max_rpm > lim.backEmfRpm) {
      const vIdx = voltageTier.findIndex((v) => v > cfg.voltage);
      if (vIdx !== -1 && cfg.max_rpm > 16500) {
        cfg.voltage = voltageTier[vIdx];
      } else {
        cfg.max_rpm = Math.max(3000, Math.floor((lim.backEmfRpm * 0.94) / 250) * 250);
      }
    }

    if (lim.tipSpeedMs > lim.tipLimitMs) {
      if (cfg.motor_type !== 'Induction AC' && cfg.rotor_type !== 'Manga Carbono (Alta RPM)') {
        cfg.rotor_type = 'Manga Carbono (Alta RPM)';
      } else {
        const scale = (lim.tipLimitMs * 0.93) / Math.max(1, lim.tipSpeedMs);
        cfg.max_rpm = Math.max(3000, Math.floor((cfg.max_rpm * scale) / 250) * 250);
      }
    }
    cfg.rotor_mass = computeIdealRotorKg(cfg);
  }

  return {
    topology: cfg.topology,
    motor_type: cfg.motor_type,
    rotor_type: cfg.rotor_type,
    stator_diam: cfg.stator_diam,
    stack_len: cfg.stack_len,
    bearing_type: cfg.bearing_type,
    cooling: cfg.cooling,
    field_weakening: cfg.field_weakening,
    rotor_mass: cfg.rotor_mass,
    voltage: cfg.voltage,
    inverter: cfg.inverter,
    current_limit: cfg.current_limit,
    battery_chem: cfg.battery_chem,
    battery_kwh: cfg.battery_kwh,
    drive_mode: cfg.drive_mode,
    max_rpm: cfg.max_rpm,
  };
}

export function evaluateFineTunerAi(params: {
  mode: 'ice' | 'hybrid' | 'electric';
  archetypeId: VehicleArchetypeId;
  goal: FineTunerGoal;
  customPrompt: string;
  metrics: FineTunerMetrics;
  iceConfig?: IceConfig;
  evConfig?: EvConfig;
  chassisConfig?: ChassisConfig;
  chassisFocus?: boolean;
  hasRedlineAlert?: boolean;
  lang: AppLang;
}): FineTunerAdvisorResult {
  const en = params.lang === 'en';
  const intent = inferIntentFromPrompt(
    params.customPrompt,
    params.archetypeId,
    params.goal,
    params.metrics.vehicleWeightTonnes
  );
  const arch = VEHICLE_ARCHETYPES[intent.archId];
  const m = params.metrics;
  const tips: FineTunerTip[] = [];
  let score = 92;

  const isHeavy = m.vehicleWeightTonnes >= 5.0;

  // 1. Power-to-weight & Torque-to-weight evaluation
  if (m.powerToWeightKwPerT < arch.targetKwPerT * 0.65) {
    score -= 18;
    tips.push({
      severity: 'warn',
      text: en
        ? `Low power-to-weight (${m.powerToWeightKwPerT} kW/T vs ~${arch.targetKwPerT} kW/T target). Increase displacement, boost pressure or RPM.`
        : `Relação potência/peso baixa (${m.powerToWeightKwPerT} kW/T vs ~${arch.targetKwPerT} kW/T). Sobe cilindrada, boost ou rotação.`,
    });
  } else if (m.powerToWeightKwPerT > arch.targetKwPerT * 1.1) {
    tips.push({
      severity: 'good',
      text: en
        ? `Strong power-to-weight (${m.powerToWeightKwPerT} kW/T · ${m.zeroTo100Sec}s 0–100 km/h) for a ${m.vehicleWeightTonnes.toFixed(1)}T setup.`
        : `Excelente potência/peso (${m.powerToWeightKwPerT} kW/T · ${m.zeroTo100Sec}s nos 0–100 km/h) para ${m.vehicleWeightTonnes.toFixed(1)}T.`,
    });
  }

  if (isHeavy && m.torqueToWeightNmPerT < 70) {
    score -= 16;
    tips.push({
      severity: 'warn',
      text: en
        ? `Heavy load (${m.vehicleWeightTonnes.toFixed(1)}T) needs more low-end torque (${m.torqueToWeightNmPerT} Nm/T). Switch to long-stroke Diesel Turbo/Compound (<3000 RPM).`
        : `Carga pesada (${m.vehicleWeightTonnes.toFixed(1)}T) pede mais binário em baixa (${m.torqueToWeightNmPerT} Nm/T). Usa Diesel curso longo + Turbo/Compound.`,
    });
  }

  // 2. Fuel delivery & Autonomy tips (ICE/Hybrid vs EV)
  if (params.mode !== 'electric' && params.iceConfig) {
    const cfg = params.iceConfig;
    const isDiesel = cfg.combustivel === 'Diesel' || cfg.combustivel === 'Biodiesel';
    if (cfg.fuel_system === 'Carburador' && !isDiesel && intent.goal === 'economy') {
      score -= 10;
      tips.push({
        severity: 'tip',
        text: en
          ? `Carburetor increases fuel use (~${m.lPer100Km} L/100km · ${m.mpgUs} MPG). Switch to Fuel Injection to boost Autonomy.`
          : `Carburador aumenta consumo (~${m.lPer100Km} L/100km · ${m.mpgUs} MPG). Muda para Injeção para ganhar autonomia.`,
      });
    }
    if (isHeavy && !isDiesel) {
      score -= 14;
      tips.push({
        severity: 'warn',
        text: en
          ? `Gasoline/Alcohol on ${m.vehicleWeightTonnes.toFixed(1)}T yields heavy fuel burn (${m.lPer100Km} L/100km). Diesel improves torque & range drastically.`
          : `Gasolina/Álcool em ${m.vehicleWeightTonnes.toFixed(1)}T dispara o consumo (${m.lPer100Km} L/100km). Diesel melhora binário e autonomia.`,
      });
    }
    if (cfg.admissao === 'Atmosférico' && intent.goal === 'performance' && m.vehicleWeightTonnes <= 2.2) {
      tips.push({
        severity: 'tip',
        text: en
          ? `Adding Sequential Biturbo or Twincharge gives quicker spool and higher kW/T without a huge block size.`
          : `Biturbo Sequencial ou Twincharge dão resposta rápida e mais kW/T sem aumentar demasiado o tamanho do motor.`,
      });
    }
  } else if (params.mode === 'electric' && params.evConfig) {
    if (m.rangeKm < 260 && intent.goal === 'economy') {
      score -= 10;
      tips.push({
        severity: 'tip',
        text: en
          ? `Estimated range is ${m.rangeKm} km. Raise battery capacity or switch Drive Mode to Eco/Normal.`
          : `Autonomia estimada de ${m.rangeKm} km. Aumenta a bateria (kWh) ou muda o modo para Eco/Normal.`,
      });
    }
  }

  // 3. Engine weight & physical size check
  if (!m.bayFits) {
    score -= 12;
    tips.push({
      severity: 'warn',
      text: en
        ? `Engine envelope (${m.dimensions.lengthMm}×${m.dimensions.widthMm}×${m.dimensions.depthMm} mm) exceeds standard ${arch.labelEn} bay (${arch.bayMaxMm.length}×${arch.bayMaxMm.width}×${arch.bayMaxMm.depth} mm).`
        : `Tamanho (${m.dimensions.lengthMm}×${m.dimensions.widthMm}×${m.dimensions.depthMm} mm) excede o cofre típico de ${arch.labelPt} (${arch.bayMaxMm.length}×${arch.bayMaxMm.width}×${arch.bayMaxMm.depth} mm).`,
    });
  } else {
    tips.push({
      severity: 'good',
      text: en
        ? `Compact fit (${m.dimensions.lengthMm}×${m.dimensions.widthMm}×${m.dimensions.depthMm} mm) · ${m.engineCoreWeightKg} kg engine fits cleanly inside the bay.`
        : `Encaixe limpo (${m.dimensions.lengthMm}×${m.dimensions.widthMm}×${m.dimensions.depthMm} mm) · ${m.engineCoreWeightKg} kg de motor cabem bem no cofre.`,
    });
  }

  if (m.engineCoreWeightKg > m.totalWeightKg * 0.22 && m.vehicleWeightTonnes <= 2.0) {
    score -= 8;
    tips.push({
      severity: 'tip',
      text: en
        ? `Engine (${m.engineCoreWeightKg} kg) is heavy for a ${m.vehicleWeightTonnes.toFixed(1)}T chassis; Aluminium/Magnesium block & Carbon intake trim front weight.`
        : `Motor (${m.engineCoreWeightKg} kg) pesado para ${m.vehicleWeightTonnes.toFixed(1)}T; bloco Alumínio/Magnésio e intake em Carbono aliviam a frente.`,
    });
  }

  if (params.hasRedlineAlert) {
    score -= 18;
    tips.push({
      severity: 'warn',
      text: en
        ? `Mechanical stress alert active — lower boost pressure, compression ratio, or RPM (or upgrade pistons/block/intercooler).`
        : `Alerta de esforço mecânico ativo — reduz boost, compressão ou RPM (ou reforça pistões/bloco/intercooler).`,
    });
  }

  // Build tuned recommendation patch matching goal + car type + user description, strictly bounded by physics limits
  const rawIcePatch: Partial<IceConfig> = { ...arch.icePreset };
  const rawEvPatch: Partial<EvConfig> = { ...arch.evPreset };
  const effectiveWeightT = intent.matchedWeight || intent.matchedArch ? intent.suggestedWeightT : m.vehicleWeightTonnes;

  if (intent.goal === 'economy') {
    rawIcePatch.fuel_system = 'Injeção';
    if (effectiveWeightT >= 2.2) {
      rawIcePatch.combustivel = 'Diesel';
      rawIcePatch.compression_ratio = 17.5;
      rawIcePatch.max_rpm = Math.min(rawIcePatch.max_rpm || 3200, 3200);
    } else {
      rawIcePatch.combustivel = 'Gasolina 95';
      rawIcePatch.compression_ratio = 11.2;
      rawIcePatch.max_rpm = Math.min(rawIcePatch.max_rpm || 6800, 6800);
    }
    rawIcePatch.intake_material = 'Plástico ABS';
    rawIcePatch.gearbox_speeds = 8;
    rawEvPatch.drive_mode = 'Eco';
  } else if (intent.goal === 'performance') {
    rawIcePatch.intake_material = 'Fibra de Carbono';
    rawIcePatch.flywheel = 'Aligeirado Cromoly';
    rawIcePatch.piston_material = 'Forged';
    rawEvPatch.drive_mode = 'Ludicrous';
  } else if (intent.goal === 'towing' && !intent.requestedFuel) {
    rawIcePatch.combustivel = 'Diesel';
    rawIcePatch.fuel_system = 'Injeção';
    rawIcePatch.compression_ratio = 17.5;
    rawIcePatch.max_rpm = Math.min(rawIcePatch.max_rpm || 3600, 3600);
  }

  if (intent.requestedFormato) {
    rawIcePatch.formato = intent.requestedFormato;
    if (intent.requestedFormato === 'WANKEL') {
      rawIcePatch.ciclo = '4T';
      rawIcePatch.bore = 82;
      rawIcePatch.stroke = 80;
      rawIcePatch.max_rpm = Math.max(rawIcePatch.max_rpm || 8500, 8800);
      rawIcePatch.camshaft = intent.goal === 'performance' ? 'Peripheral Port' : 'Street Port';
      rawIcePatch.valve_type = intent.goal === 'performance' ? 'Cerâmica Carbono' : 'Aço Nitretado 3mm';
      rawIcePatch.num_valvulas = 6;
    } else if (intent.requestedFormato === 'V' || intent.requestedFormato === 'W') {
      rawIcePatch.v_angle = intent.requestedCilindros === 6 ? '60' : '90';
    }
  }
  if (intent.requestedCilindros !== undefined) {
    rawIcePatch.cilindros = intent.requestedCilindros;
  }
  if (intent.requestedAdmissao) {
    rawIcePatch.admissao = intent.requestedAdmissao;
    if (intent.requestedAdmissao === 'Atmosférico') {
      rawIcePatch.turbo_bar = 0;
      rawIcePatch.sc_bar = 0;
    } else if (intent.requestedAdmissao === 'Supercompressor') {
      rawIcePatch.turbo_bar = 0;
      rawIcePatch.sc_bar = effectiveWeightT >= 5 ? 0.9 : 0.8;
    } else if (intent.requestedAdmissao === 'Twincharge') {
      rawIcePatch.turbo_config = intent.requestedTurboCfg || (effectiveWeightT >= 5 ? 'Compound' : 'Sequencial');
      rawIcePatch.turbo_bar = effectiveWeightT >= 5 ? 2.4 : 1.7;
      rawIcePatch.sc_bar = 0.7;
    } else {
      rawIcePatch.sc_bar = 0;
      rawIcePatch.turbo_bar = effectiveWeightT >= 5 ? 2.2 : 1.6;
      if (intent.requestedAdmissao === 'Biturbo' || intent.requestedAdmissao === 'Quad Turbo') {
        rawIcePatch.turbo_config = intent.goal === 'performance' ? 'Sequencial' : 'Paralelo';
      }
    }
  }
  if (intent.requestedFuel) {
    rawIcePatch.combustivel = intent.requestedFuel;
  }
  if (intent.requestedFuelSystem) {
    rawIcePatch.fuel_system = intent.requestedFuelSystem;
  }
  if (intent.requestedEvTopology) {
    rawEvPatch.topology = intent.requestedEvTopology;
  }
  if (intent.requestedEvMotorType) {
    rawEvPatch.motor_type = intent.requestedEvMotorType;
  }

  const icePatch =
    params.mode === 'electric' ? undefined : enforceIcePhysicsLimits(params.iceConfig, rawIcePatch);
  const evPatch =
    params.mode === 'electric' ? enforceEvPhysicsLimits(params.evConfig, rawEvPatch) : undefined;

  const archName = en ? arch.labelEn : arch.labelPt;
  const weightTag = `${effectiveWeightT.toFixed(1)}T`;
  const diffs: string[] = [];
  if (params.mode === 'electric' && evPatch) {
    const cur = params.evConfig;
    if (cur && evPatch.topology && evPatch.topology !== cur.topology) {
      diffs.push(`${en ? 'Topology' : 'Topologia'}: ${cur.topology} → ${evPatch.topology}`);
    }
    if (cur && evPatch.motor_type && evPatch.motor_type !== cur.motor_type) {
      diffs.push(`${en ? 'Motor' : 'Motor'}: ${cur.motor_type} → ${evPatch.motor_type}`);
    }
    if (cur && evPatch.battery_kwh && Math.abs(evPatch.battery_kwh - cur.battery_kwh) >= 5) {
      diffs.push(`${en ? 'Battery' : 'Bateria'}: ${cur.battery_kwh} → ${evPatch.battery_kwh} kWh (${evPatch.battery_chem})`);
    }
    if (cur && evPatch.voltage && evPatch.voltage !== cur.voltage) {
      diffs.push(`${en ? 'Voltage' : 'Tensão'}: ${cur.voltage}V → ${evPatch.voltage}V`);
    }
    if (cur && evPatch.cooling && evPatch.cooling !== cur.cooling) {
      diffs.push(`${en ? 'Cooling' : 'Arref.'}: ${cur.cooling} → ${evPatch.cooling}`);
    }
    if (cur && evPatch.max_rpm && Math.abs(evPatch.max_rpm - cur.max_rpm) >= 500) {
      diffs.push(`RPM: ${cur.max_rpm} → ${evPatch.max_rpm}`);
    }
    if (cur && evPatch.drive_mode && evPatch.drive_mode !== cur.drive_mode) {
      diffs.push(`${en ? 'Mode' : 'Modo'}: ${cur.drive_mode} → ${evPatch.drive_mode}`);
    }
  } else if (icePatch) {
    const cur = params.iceConfig;
    const curFmt = cur ? `${cur.formato}${cur.cilindros}` : '';
    const tgtFmt = `${icePatch.formato}${icePatch.cilindros}`;
    if (cur && curFmt !== tgtFmt) {
      diffs.push(`${en ? 'Layout' : 'Formato'}: ${curFmt} → ${tgtFmt}`);
    }
    if (cur && icePatch.bore && icePatch.stroke && (cur.bore !== icePatch.bore || cur.stroke !== icePatch.stroke)) {
      diffs.push(`${en ? 'Bore×Stroke' : 'Diâm.×Curso'}: ${cur.bore}×${cur.stroke} → ${icePatch.bore}×${icePatch.stroke} mm`);
    }
    if (cur && icePatch.admissao && icePatch.admissao !== cur.admissao) {
      const boostTxt =
        icePatch.admissao === 'Atmosférico'
          ? ''
          : icePatch.admissao === 'Supercompressor'
            ? ` (${icePatch.sc_bar} bar)`
            : ` (${icePatch.turbo_bar} bar)`;
      diffs.push(`${en ? 'Intake' : 'Admissão'}: ${cur.admissao} → ${icePatch.admissao}${boostTxt}`);
    }
    if (cur && icePatch.combustivel && icePatch.combustivel !== cur.combustivel) {
      diffs.push(`${en ? 'Fuel' : 'Combustível'}: ${cur.combustivel} → ${icePatch.combustivel}`);
    }
    if (cur && icePatch.fuel_system && icePatch.fuel_system !== cur.fuel_system) {
      diffs.push(`${en ? 'Fuel System' : 'Alimentação'}: ${cur.fuel_system} → ${icePatch.fuel_system}`);
    }
    if (cur && icePatch.max_rpm && Math.abs(icePatch.max_rpm - cur.max_rpm) >= 300) {
      diffs.push(`RPM: ${cur.max_rpm} → ${icePatch.max_rpm}`);
    }
    if (cur && icePatch.compression_ratio && Math.abs(icePatch.compression_ratio - cur.compression_ratio) >= 0.4) {
      diffs.push(`CR: ${cur.compression_ratio}:1 → ${icePatch.compression_ratio}:1`);
    }
  }

  const baseTargetSummary =
    params.mode === 'electric' && evPatch
      ? `${evPatch.topology || 'Single'} · ${evPatch.motor_type || 'PMSM'} · ${evPatch.battery_kwh || 85} kWh (${evPatch.battery_chem || 'NMC 811'}) · ${evPatch.max_rpm || 16000} RPM · ${evPatch.drive_mode || 'Normal'}`
      : `${icePatch?.formato || 'I'}${icePatch?.cilindros || 4} ${icePatch?.bore || 86}×${icePatch?.stroke || 86} mm · ${icePatch?.admissao || 'Turbo'} · ${icePatch?.combustivel || 'Gasolina 98'} · ${icePatch?.max_rpm || 6500} RPM`;

  // Chassis-specific evaluation & recommendations when running inside Chassis Garage
  const chassisDiffs: string[] = [];
  const builtChassis =
    params.chassisConfig &&
    fitChassisToEngine(params.chassisConfig, params.mode === 'electric' ? null : params.iceConfig, params.mode === 'hybrid');
  if (builtChassis) {
    const cc = builtChassis;
    const cm = computeChassisMetrics(cc);
    const highPower = m.powerToWeightKwPerT >= 220 || intent.archId === 'track' || intent.archId === 'supercar' || intent.archId === 'hypercar';
    const isOffroad = intent.archId === 'offroad';

    if ((highPower || isHeavy) && (cc.brake_front_size_mm < 350 || cc.brake_front_pistons < 6 || cc.brake_rear_pistons < 4)) {
      if (params.chassisFocus) score -= 14;
      tips.unshift({
        severity: 'warn',
        text: en
          ? `Brakes (${cc.brake_front_pistons}/${cc.brake_rear_pistons}P · ${cc.brake_front_size_mm}/${cc.brake_rear_size_mm} mm, ${cm.brakeDistance100To0M}m) are undersized for ${m.vehicleWeightTonnes.toFixed(1)}T / ${m.powerToWeightKwPerT} kW/T.`
          : `Travões (${cc.brake_front_pistons}/${cc.brake_rear_pistons}P · ${cc.brake_front_size_mm}/${cc.brake_rear_size_mm} mm, ${cm.brakeDistance100To0M} m) curtos para ${m.vehicleWeightTonnes.toFixed(1)}T / ${m.powerToWeightKwPerT} kW/T.`,
      });
      chassisDiffs.push(
        en
          ? `Brakes: ${isHeavy ? 'Floating 2-Piece' : 'CCM-R Ceramic'} (6-8P · 380/355mm)`
          : `Travões: ${isHeavy ? 'Flutuante Endurance' : 'Carbocerâmicos'} (6-8P · 380/355 mm)`
      );
    }

    if (cc.drivetrain_type === 'FWD' && (m.torqueToWeightNmPerT > 210 || highPower)) {
      if (params.chassisFocus) score -= 12;
      tips.unshift({
        severity: 'warn',
        text: en
          ? `FWD struggles to put down ${m.torqueToWeightNmPerT} Nm/T cleanly — consider AWD or RWD + LSD.`
          : `Tração FWD patina com ${m.torqueToWeightNmPerT} Nm/T — recomenda-se AWD ou RWD + LSD.`,
      });
      chassisDiffs.push(en ? 'Drivetrain: AWD + e-Diff' : 'Tração: AWD + e-Diff');
    } else if (cc.diff_type === 'open' && (intent.goal === 'performance' || highPower)) {
      if (params.chassisFocus) score -= 10;
      tips.unshift({
        severity: 'tip',
        text: en
          ? `Open differential bleeds corner-exit traction; upgrade to Torsen or e-Diff.`
          : `Diferencial aberto perde tração à saída de curva; troca para Torsen ou e-Diff.`,
      });
      chassisDiffs.push(en ? 'Diff: Torsen / e-Diff' : 'Dif.: Torsen / e-Diff');
    }

    if (isOffroad && (cc.ride_height_mm < 10 || cc.drivetrain_type !== '4WD')) {
      if (params.chassisFocus) score -= 12;
      tips.unshift({
        severity: 'warn',
        text: en
          ? `Off-road requires 4WD transfer case and higher clearance (+20 to +45 mm).`
          : `Todo-o-Terreno pede tração 4WD e maior altura ao solo (+20 a +45 mm).`,
      });
      chassisDiffs.push(en ? '4WD · Height +30 mm' : '4WD · Altura +30 mm');
    } else if (highPower && (cc.ride_height_mm > 5 || cc.suspension_type === 'oem_comfort')) {
      if (params.chassisFocus) score -= 12;
      tips.unshift({
        severity: 'tip',
        text: en
          ? `High center of gravity (${cc.ride_height_mm} mm) limits cornering; switch to Coilovers/Pushrod (-25 to -38 mm).`
          : `Centro de gravidade alto (${cc.ride_height_mm} mm) limita em curva; usa Coilovers/Pushrod (-25 a -38 mm).`,
      });
      chassisDiffs.push(en ? 'Susp: Coilover/Pushrod (-30 mm)' : 'Susp.: Coilovers/Pushrod (-30 mm)');
    }

    if (params.chassisFocus && chassisDiffs.length === 0) {
      tips.unshift({
        severity: 'good',
        text: en
          ? `Balanced chassis: ${cc.drivetrain_type} (${cc.weight_balance_front_pct}% F) · ${cm.brakeDistance100To0M}m 100–0 · ×${cm.lateralGripMult.toFixed(2)}G lateral.`
          : `Chassis equilibrado: ${cc.drivetrain_type} (${cc.weight_balance_front_pct}% F) · ${cm.brakeDistance100To0M} m 100–0 · ×${cm.lateralGripMult.toFixed(2)}G curva.`,
      });
    }
  }

  const recommendedSummary =
    params.chassisFocus && chassisDiffs.length > 0
      ? chassisDiffs.slice(0, 4).join(' · ')
      : diffs.length > 0
        ? (params.chassisFocus && chassisDiffs.length > 0
            ? [...chassisDiffs, ...diffs]
            : diffs
          )
            .slice(0, 5)
            .join(' · ')
        : params.chassisFocus && builtChassis
          ? en
            ? `Chassis calibrated: ${builtChassis.drivetrain_type} · ${builtChassis.wheelbase_mm}×${builtChassis.track_width_mm} mm · ${builtChassis.brake_front_pistons}/${builtChassis.brake_rear_pistons}P (${builtChassis.brake_front_size_mm}/${builtChassis.brake_rear_size_mm} mm)`
            : `Chassis calibrado: ${builtChassis.drivetrain_type} · ${builtChassis.wheelbase_mm}×${builtChassis.track_width_mm} mm · ${builtChassis.brake_front_pistons}/${builtChassis.brake_rear_pistons}P (${builtChassis.brake_front_size_mm}/${builtChassis.brake_rear_size_mm} mm)`
          : en
            ? `No major changes needed (${baseTargetSummary})`
            : `Sem ajustes necessários (${baseTargetSummary})`;

  const clampedScore = Math.max(15, Math.min(100, Math.round(score)));
  const headline = intent.hasCustomIntent
    ? en
      ? `AI Target: ${archName} (${weightTag})`
      : `Alvo IA: ${archName} (${weightTag})`
    : clampedScore >= 85
      ? en
        ? `Well-tuned match for ${archName}`
        : `Afinação sólida para ${archName}`
      : clampedScore >= 65
        ? en
          ? `Good base — check AI adjustments for ${archName}`
          : `Boa base — vê os ajustes recomendados para ${archName}`
        : en
          ? `Mismatch detected for ${archName} (${m.vehicleWeightTonnes.toFixed(1)}T)`
          : `Desajuste detetado para ${archName} (${m.vehicleWeightTonnes.toFixed(1)}T)`;

  return {
    score: clampedScore,
    detectedIntentLabel: archName,
    headline,
    tips: tips.slice(0, 4),
    recommendedSummary,
    recommendedIcePatch: icePatch,
    recommendedEvPatch: evPatch,
    suggestedWeightTonnes: intent.suggestedWeightT,
  };
}
