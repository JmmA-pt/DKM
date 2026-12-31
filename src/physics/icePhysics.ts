import type { IceTranslations } from '../i18n/ice';
import type { DamperWeightStats, DynoPoint, IceConfig, V8Sound } from '../types/powertrain';
import { calcPowerKw, calcTorqueNm, smoothstep } from './units';

export const FORMAT_CYL_LIMITS: Record<string, number[]> = {
  I: [3, 4, 5, 6],
  VR: [3, 4, 5, 6],
  V: [4, 6, 8, 10, 12, 16],
  W: [4, 6, 8, 10, 12, 16],
  B: [4, 6, 8, 12],
  WANKEL: [1, 2, 3, 4],
};

export const DEFAULT_BOOST_BY_ADM: Record<string, { turbo: number; sc: number }> = {
  Atmosférico: { turbo: 0.0, sc: 0.0 },
  Turbo: { turbo: 1.5, sc: 0.0 },
  Supercompressor: { turbo: 0.0, sc: 0.8 },
  Biturbo: { turbo: 2.0, sc: 0.0 },
  'Quad Turbo': { turbo: 2.5, sc: 0.0 },
  Twincharge: { turbo: 1.5, sc: 0.8 },
};

export const FORMAT_CYCLE_LIMITS: Record<string, string[]> = {
  I: ['4T', '2T'],
  VR: ['4T', '2T'],
  V: ['4T', '2T'],
  W: ['4T', '2T'],
  B: ['4T', '2T'],
  WANKEL: ['4T'],
};

export const EXHAUST_JUNCTION_FORMATS = ['B', 'VR', 'V', 'W'];
export const EXHAUST_MUFFLERS = [
  'OEM Câmara',
  'Ressonador / Glasspack',
  'Straight-Through',
  'Twin-Chamber Muscle',
  'Valvetronic',
  'Sem Silenciador',
] as const;
export type ExhaustMuffler = (typeof EXHAUST_MUFFLERS)[number];

export interface ExhaustMufflerSpec {
  tq: number;
  hp: number;
  brightMult: number;
  gainMult: number;
  lowHzMult: number;
  lowQ: number;
  peakFreq: number;
  peakQ: number;
  peakGain: number;
  midFreq: number;
  midQ: number;
  midGain: number;
  shelfGain: number;
  pipeFb: number;
  pipeWet: number;
  delayMult: number;
  dampHz: number;
  burbleMult: number;
  popCountDelta: number;
  popScaleMult: number;
  intervalDeltaMs: number;
  hasMuf: boolean;
  valved: boolean;
}

export const EXHAUST_MUFFLER_SPECS: Record<ExhaustMuffler, ExhaustMufflerSpec> = {
  'OEM Câmara': {
    tq: 1.0,
    hp: 1.0,
    brightMult: 0.62,
    gainMult: 0.56,
    lowHzMult: 0.58,
    lowQ: 0.85,
    peakFreq: 112,
    peakQ: 0.9,
    peakGain: 1.5,
    midFreq: 420,
    midQ: 1.3,
    midGain: -4.5,
    shelfGain: -7.0,
    pipeFb: 0.08,
    pipeWet: 0.06,
    delayMult: 1.15,
    dampHz: 950,
    burbleMult: 0.25,
    popCountDelta: -2,
    popScaleMult: 0.28,
    intervalDeltaMs: 220,
    hasMuf: true,
    valved: false,
  },
  'Ressonador / Glasspack': {
    tq: 1.006,
    hp: 1.012,
    brightMult: 0.84,
    gainMult: 0.86,
    lowHzMult: 0.86,
    lowQ: 1.25,
    peakFreq: 150,
    peakQ: 1.6,
    peakGain: 6.0,
    midFreq: 950,
    midQ: 1.4,
    midGain: -3.0,
    shelfGain: -3.5,
    pipeFb: 0.24,
    pipeWet: 0.24,
    delayMult: 1.32,
    dampHz: 1400,
    burbleMult: 0.85,
    popCountDelta: -1,
    popScaleMult: 0.6,
    intervalDeltaMs: 80,
    hasMuf: true,
    valved: false,
  },
  'Straight-Through': {
    tq: 1.003,
    hp: 1.018,
    brightMult: 1.16,
    gainMult: 1.14,
    lowHzMult: 1.26,
    lowQ: 1.75,
    peakFreq: 145,
    peakQ: 1.2,
    peakGain: 3.5,
    midFreq: 580,
    midQ: 1.7,
    midGain: 6.5,
    shelfGain: 2.5,
    pipeFb: 0.4,
    pipeWet: 0.36,
    delayMult: 0.86,
    dampHz: 2800,
    burbleMult: 1.35,
    popCountDelta: 0,
    popScaleMult: 1.1,
    intervalDeltaMs: -40,
    hasMuf: true,
    valved: false,
  },
  'Twin-Chamber Muscle': {
    tq: 1.012,
    hp: 1.004,
    brightMult: 0.88,
    gainMult: 1.12,
    lowHzMult: 0.9,
    lowQ: 1.85,
    peakFreq: 102,
    peakQ: 2.0,
    peakGain: 9.5,
    midFreq: 270,
    midQ: 2.2,
    midGain: 5.5,
    shelfGain: -5.5,
    pipeFb: 0.48,
    pipeWet: 0.46,
    delayMult: 1.55,
    dampHz: 1550,
    burbleMult: 1.55,
    popCountDelta: 0,
    popScaleMult: 0.95,
    intervalDeltaMs: 10,
    hasMuf: true,
    valved: false,
  },
  Valvetronic: {
    tq: 1.015,
    hp: 1.016,
    brightMult: 1.1,
    gainMult: 1.06,
    lowHzMult: 1.12,
    lowQ: 1.5,
    peakFreq: 138,
    peakQ: 1.3,
    peakGain: 3.5,
    midFreq: 520,
    midQ: 1.6,
    midGain: 5.5,
    shelfGain: 2.0,
    pipeFb: 0.38,
    pipeWet: 0.34,
    delayMult: 0.92,
    dampHz: 2600,
    burbleMult: 1.4,
    popCountDelta: 0,
    popScaleMult: 1.12,
    intervalDeltaMs: -35,
    hasMuf: true,
    valved: true,
  },
  'Sem Silenciador': {
    tq: 0.992,
    hp: 1.025,
    brightMult: 1.38,
    gainMult: 1.42,
    lowHzMult: 1.65,
    lowQ: 2.1,
    peakFreq: 162,
    peakQ: 1.4,
    peakGain: 4.5,
    midFreq: 690,
    midQ: 1.55,
    midGain: 8.0,
    shelfGain: 6.0,
    pipeFb: 0.56,
    pipeWet: 0.5,
    delayMult: 0.78,
    dampHz: 4200,
    burbleMult: 2.0,
    popCountDelta: 1,
    popScaleMult: 1.35,
    intervalDeltaMs: -110,
    hasMuf: false,
    valved: false,
  },
};

export function defaultExhaustMufflerForType(exType?: string): ExhaustMuffler {
  if (exType === 'Straight Pipe') return 'Sem Silenciador';
  if (exType === 'Titânio Valvetronic') return 'Valvetronic';
  if (exType === 'Sport Cat-Back' || exType === 'Inconel 4-1') return 'Straight-Through';
  return 'OEM Câmara';
}

export function resolveExhaustMuffler(exType?: string, exMuffler?: string): ExhaustMuffler {
  if (exMuffler && Object.prototype.hasOwnProperty.call(EXHAUST_MUFFLER_SPECS, exMuffler)) {
    return exMuffler as ExhaustMuffler;
  }
  return defaultExhaustMufflerForType(exType);
}
export const FOUR_STROKE_CAMSHAFTS = ['DOHC', 'SOHC', 'OHV', 'Freevalve'];
export const FOUR_STROKE_VALVE_TYPES = [
  'Molas',
  'VVT',
  'VTEC',
  'Desmodrómico',
  'Pneumático',
  'Freevalve',
];

/** Rpm at which a VTEC engine changes to its high-rpm cams: 5850 on the 9000 rpm Honda F20C. Null without VTEC. */
export function vtecSwitchRpm(
  p: Pick<IceConfig, 'formato' | 'ciclo' | 'camshaft' | 'valve_type' | 'max_rpm'>
): number | null {
  const has =
    p.valve_type === 'VTEC' && p.formato !== 'WANKEL' && p.ciclo !== '2T' && p.camshaft !== 'Freevalve';
  return has ? 0.65 * (Number(p.max_rpm) || 6500) : null;
}

/** Whether the VTEC high-cam pin is locked: requires RPM crossover plus throttle load, with hysteresis. */
export function isVtecEngaged(
  rpm: number,
  switchRpm: number | null,
  throttle: number,
  wasOn: boolean
): boolean {
  if (switchRpm === null) return false;
  const rpmOk = rpm > switchRpm - (wasOn ? 200 : 0);
  const loadOk = throttle > (wasOn ? 0.25 : 0.45);
  return rpmOk && loadOk;
}

/** Whether continuous variable valve timing (cam phasing) is active on this engine. */
export function hasVvtPhasing(
  p: Pick<IceConfig, 'formato' | 'ciclo' | 'camshaft' | 'valve_type'>
): boolean {
  return p.valve_type === 'VVT' && p.formato !== 'WANKEL' && p.ciclo !== '2T' && p.camshaft !== 'Freevalve';
}

/**
 * Smooth torque shaping from continuous cam phasing (VVT-i / VANOS / VarioCam):
 * advances intake timing for stronger low/mid torque, then retards smoothly to hold a flatter plateau.
 */
function vvtTorqueShare(rpm: number, maxRpm: number): number {
  const u = Math.max(0, Math.min(1.15, rpm / Math.max(1500, maxRpm)));
  const lowMidBoost = 0.045 * smoothstep(0.12, 0.36, u) * (1 - 0.65 * smoothstep(0.55, 0.92, u));
  const topHold = 0.025 * smoothstep(0.52, 0.84, u) - 0.02 * smoothstep(0.92, 1.06, u);
  return 0.99 + lowMidBoost + topHold;
}

/** Share of the torque left by the cams of a VTEC engine, after the curve of the Honda F20C. */
function vtecTorqueShare(rpm: number, switchRpm: number): number {
  const r = rpm / switchRpm;
  const lowCam = 0.9 - 0.1 * smoothstep(0.6, 1.0, r);
  const highCam = 0.88 + 0.12 * smoothstep(1.0, 1.28, r) - 0.07 * smoothstep(1.42, 1.54, r);
  return lowCam + (highCam - lowCam) * smoothstep(0.985, 1.03, r);
}
export const FOUR_STROKE_VALVE_COUNTS = [4, 2];
export const WANKEL_PORTING_TYPES = [
  'Side Port',
  'Street Port',
  'Half-Bridge',
  'Full-Bridge',
  'Peripheral Port',
];
export const WANKEL_APEX_SEALS = ['Aço 2mm OEM', 'Aço Nitretado 3mm', 'Cerâmica Carbono'];
export const WANKEL_PORT_COUNTS = [4, 6];

const WANKEL_PORT_MAP: Record<
  string,
  { tq: number; hp: number; lowEnd: number; topEnd: number; choke: number }
> = {
  'Side Port': { tq: 1.01, hp: 1.0, lowEnd: 0.04, topEnd: 0.0, choke: 11800 },
  'Street Port': { tq: 1.04, hp: 1.11, lowEnd: 0.01, topEnd: 0.04, choke: 13800 },
  'Half-Bridge': { tq: 1.02, hp: 1.22, lowEnd: -0.05, topEnd: 0.08, choke: 16200 },
  'Full-Bridge': { tq: 0.98, hp: 1.33, lowEnd: -0.1, topEnd: 0.12, choke: 18600 },
  'Peripheral Port': { tq: 1.0, hp: 1.44, lowEnd: -0.12, topEnd: 0.16, choke: 21500 },
};

const WANKEL_SEAL_MAP: Record<
  string,
  { tq: number; hp: number; tol: number; boostBonus: number; crBonus: number }
> = {
  'Aço 2mm OEM': { tq: 1.0, hp: 1.0, tol: 2.5, boostBonus: 0.0, crBonus: 0.0 },
  'Aço Nitretado 3mm': { tq: 1.02, hp: 0.99, tol: 3.5, boostBonus: 0.8, crBonus: 0.4 },
  'Cerâmica Carbono': { tq: 1.01, hp: 1.05, tol: 6.0, boostBonus: 0.35, crBonus: 0.4 },
};

const MAT_TOL: Record<string, number> = {
  Alumínio: 0.5,
  'Ferro Fundido': -0.5,
  'Alumínio Billet': 3.0,
  Forged: 2.5,
  'Forged Heavy': 1.5,
  Billet: 3.8,
  Magnésio: 1.5,
  Titanium: 4.5,
  'Titanium Billet': 6.0,
  'Titanium Forged': 5.5,
};

const VAL_TOL: Record<string, number> = {
  Molas: 0.0,
  VVT: 0.5,
  VTEC: 0.5,
  Desmodrómico: 2.0,
  Pneumático: 4.0,
  Freevalve: 4.5,
  'Reed Valve': 3.5,
};

const PIS_TOL: Record<string, number> = {
  Alumínio: 0.0,
  Forged: 2.5,
  'Forged Heavy': 1.5,
  Titânio: 5.0,
};

const PIS_CR_TOL: Record<string, number> = {
  Alumínio: 0.0,
  Forged: 1.0,
  'Forged Heavy': 3.0,
  Titânio: 2.0,
};

const FW_TOL: Record<string, number> = {
  'Monomassa Aço': 0.0,
  'Dupla Massa': -0.8,
  'Aligeirado Cromoly': 1.0,
  'Alumínio Billet': 1.5,
  'Carbono Multi-Disco': 2.5,
};

const DMP_TOL: Record<string, number> = {
  'Elastómero OEM': 0.0,
  'Fluido Viscoso': 2.0,
  'ATI Super Damper': 3.5,
  'Polia Sólida': -2.5,
};

export function computeIdealDamperKg(params: Partial<IceConfig>): number {
  const isWankel = params.formato === 'WANKEL';
  const cyl = Math.max(1, parseInt(String(params.cilindros ?? 4), 10) || 4);
  const bore = Math.max(10.0, Math.min(1000.0, Number(params.bore) || 86.0));
  const stroke = Math.max(10.0, Math.min(1000.0, Number(params.stroke) || 86.0));
  const unitCc = (Math.PI / 4.0) * Math.pow(bore / 10.0, 2) * (stroke / 10.0);
  const litros = (unitCc * (isWankel ? 1.308 : 1.0) * cyl) / 1000.0;
  const baseMass = 1.25 + Math.pow(Math.max(0.3, litros), 0.72) * 1.1;

  let fmtMult = 1.0;
  if (isWankel) fmtMult = 0.42;
  else if (params.formato === 'B') fmtMult = 0.82;
  else if (params.formato === 'VR') fmtMult = 0.94;
  else if (params.formato === 'V') fmtMult = cyl >= 10 ? 1.06 : 0.98;
  else if (params.formato === 'W') fmtMult = 1.22;
  else if (params.formato === 'I') fmtMult = cyl >= 5 ? 1.12 : cyl === 3 ? 1.04 : 1.0;

  const comb = params.combustivel || 'Gasolina 95';
  const isDiesel = comb === 'Diesel' || comb === 'Biodiesel';
  let fuelMult = 1.0;
  if (isDiesel) fuelMult = 1.38;
  else if (comb === 'Nitrometano') fuelMult = 1.34;
  else if (['Etanol (E85)', 'Metanol', 'Gasolina 102', 'Gasolina 110'].includes(comb)) {
    fuelMult = 1.06;
  }

  const cycleMult = !isWankel && params.ciclo === '2T' ? 0.9 : 1.0;
  const boostTotal =
    Math.max(0, Math.min(100, Number(params.turbo_bar) || 0)) +
    Math.max(0, Math.min(100, Number(params.sc_bar) || 0));
  const boostMult = 1.0 + Math.min(0.45, boostTotal * 0.08);
  const maxR = Math.max(1500, Number(params.max_rpm) || 6500);
  const rpmMult = Math.max(0.75, Math.min(1.16, 1.06 - (maxR - 6500) * 0.000022));
  const pisIdealMap: Record<string, number> = {
    Alumínio: 1.0,
    Forged: 1.06,
    'Forged Heavy': 1.15,
    Titânio: 0.88,
  };
  const pisMult = isWankel ? 0.92 : pisIdealMap[params.piston_material ?? 'Alumínio'] || 1.0;
  const rawIdeal = baseMass * fmtMult * fuelMult * cycleMult * boostMult * rpmMult * pisMult;
  return Math.round(Math.max(0.5, Math.min(2000.0, rawIdeal)) * 10) / 10;
}

export function computeDamperWeightStats(params: Partial<IceConfig>): DamperWeightStats {
  const idealKg = computeIdealDamperKg(params);
  const rawW = Number(params.damper_weight);
  const damperW =
    Number.isFinite(rawW) && rawW > 0 ? Math.max(0.1, Math.min(2000.0, rawW)) : idealKg;
  const wRatio = damperW / Math.max(0.5, idealKg);
  const wIn =
    damperW >= idealKg
      ? 1.0 + (damperW - idealKg) * 0.045
      : Math.max(0.72, 1.0 - (1.0 - wRatio) * 0.25);
  const wHp =
    wRatio < 0.7
      ? Math.max(0.95, 1.0 - (0.7 - wRatio) * 0.06)
      : damperW > idealKg * 1.4
        ? Math.max(0.72, 1.0 - Math.log1p(Math.max(0.0, damperW - idealKg * 1.4)) * 0.03)
        : 1.0;
  const wTq =
    damperW > idealKg * 2.0
      ? Math.max(0.84, 1.0 - Math.log1p(Math.max(0.0, damperW - idealKg * 2.0)) * 0.018)
      : 1.0;

  let wTol = 0.0;
  let status: 'ok' | 'warn' | 'alert' = 'ok';
  if (wRatio >= 0.75 && wRatio <= 1.35) {
    wTol = 0.4;
    status = 'ok';
  } else if (wRatio < 0.75) {
    wTol = -Math.min(3.0, (0.75 - wRatio) * 5.0);
    status = wRatio < 0.5 ? 'alert' : 'warn';
  } else {
    wTol =
      damperW > idealKg * 1.8
        ? -Math.min(3.5, Math.log1p(Math.max(0.0, damperW - idealKg * 1.8)) * 0.55)
        : 0.0;
    status = wRatio > 2.2 ? 'alert' : 'warn';
  }
  return { idealKg, damperW, wRatio, wIn, wHp, wTq, wTol, status };
}

export interface IceDynoComputation {
  points: DynoPoint[];
  peakPowerKw: number;
  peakPowerRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  icePeakPowerKw: number;
  icePeakTorqueNm: number;
  evPeakPowerKw: number;
  rotInertia: number;
  inertiaFactor: number;
  maxRpm: number;
  idleRpm: number;
  damperIdealKg: number;
}

export function computeIceDyno(
  params: IceConfig,
  hybridFallback = false
): IceDynoComputation {
  const fatoresComb: Record<string, { tq: number; hp: number }> = {
    'Gasolina 91': { tq: 0.96, hp: 0.95 },
    'Gasolina 95': { tq: 1.0, hp: 1.0 },
    Gasolina: { tq: 1.0, hp: 1.0 },
    'Gasolina 98': { tq: 1.03, hp: 1.04 },
    'Gasolina 102': { tq: 1.06, hp: 1.08 },
    'Gasolina 110': { tq: 1.09, hp: 1.12 },
    'Etanol (E85)': { tq: 1.1, hp: 1.11 },
    Metanol: { tq: 1.14, hp: 1.15 },
    Nitrometano: { tq: 1.45, hp: 1.52 },
    Diesel: { tq: 1.14, hp: 0.78 },
    Biodiesel: { tq: 1.1, hp: 0.75 },
  };
  const intTypeMap: Record<string, { tq: number; hp: number; lowEnd: number; topEnd: number }> = {
    'Plenum OEM': { tq: 1.0, hp: 1.0, lowEnd: 0.0, topEnd: 0.0 },
    ITBs: { tq: 0.985, hp: 1.055, lowEnd: -0.05, topEnd: 0.09 },
    'Dual-Plenum': { tq: 1.04, hp: 1.02, lowEnd: 0.06, topEnd: 0.02 },
    'Velocity Stacks': { tq: 0.96, hp: 1.075, lowEnd: -0.08, topEnd: 0.12 },
    'Cold Air Intake': { tq: 1.015, hp: 1.03, lowEnd: 0.02, topEnd: 0.04 },
  };
  const intMatMap: Record<string, { tq: number; hp: number }> = {
    'Alumínio Fundido': { tq: 1.0, hp: 1.0 },
    'Plástico ABS': { tq: 1.008, hp: 1.005 },
    'Alumínio Billet': { tq: 1.005, hp: 1.02 },
    'Fibra de Carbono': { tq: 1.02, hp: 1.035 },
    Magnésio: { tq: 1.01, hp: 1.025 },
    Titânio: { tq: 1.005, hp: 1.03 },
  };

  const admKey = [
    'Atmosférico',
    'Turbo',
    'Supercompressor',
    'Biturbo',
    'Quad Turbo',
    'Twincharge',
  ].includes(params.admissao)
    ? params.admissao
    : 'Atmosférico';
  const turboBar = Math.max(0, Math.min(100, Number(params.turbo_bar) || 0));
  const scBar = Math.max(0, Math.min(100, Number(params.sc_bar) || 0));
  const hasMultiTurbo = admKey === 'Biturbo' || admKey === 'Quad Turbo';
  const isTwincharge = admKey === 'Twincharge';
  const hasBoostLayout = hasMultiTurbo || isTwincharge;
  const turboCfg =
    isTwincharge && params.turbo_config === 'Compound'
      ? 'Compound'
      : hasBoostLayout && params.turbo_config === 'Sequencial'
        ? 'Sequencial'
        : 'Paralelo';
  const tcfgTq = hasMultiTurbo && turboCfg === 'Sequencial' ? 1.025 : 1.0;
  const tcfgHp = hasMultiTurbo && turboCfg === 'Sequencial' ? 0.985 : 1.0;
  const boostDensity = (b: number) => b / (1.0 + 0.042 * b);
  let admMb = 1.0;
  let admMp = 1.0;
  if (admKey === 'Turbo') {
    const bd = boostDensity(turboBar);
    admMb = 1.0 + bd * 0.415;
    admMp = 1.0 + bd * 0.39;
  } else if (admKey === 'Supercompressor') {
    const bd = boostDensity(scBar);
    admMb = 1.0 + bd * 0.56;
    admMp = 1.0 + bd * 0.45;
  } else if (admKey === 'Biturbo') {
    const bd = boostDensity(turboBar);
    admMb = 1.0 + bd * 0.435;
    admMp = 1.0 + bd * 0.42;
  } else if (admKey === 'Quad Turbo') {
    const bd = boostDensity(turboBar);
    admMb = 1.0 + bd * 0.45;
    admMp = 1.0 + bd * 0.445;
  } else if (admKey === 'Twincharge') {
    if (turboCfg === 'Compound') {
      const compB = boostDensity(turboBar + scBar + 0.35 * turboBar * scBar);
      admMb = 1.0 + compB * 0.5;
      admMp = 1.0 + compB * 0.485;
    } else if (turboCfg === 'Sequencial') {
      const effB = boostDensity(turboBar) + 0.72 * boostDensity(scBar);
      admMb = 1.0 + effB * 0.455;
      admMp = 1.0 + effB * 0.475;
    } else {
      const effB = boostDensity(turboBar) + 0.7 * boostDensity(scBar);
      admMb = 1.0 + effB * 0.47;
      admMp = 1.0 + effB * 0.455;
    }
  }

  const perfilComb = fatoresComb[params.combustivel] || fatoresComb['Gasolina 95'];
  const pInt = intTypeMap[params.intake_type] || intTypeMap['Plenum OEM'];
  const pIMat = intMatMap[params.intake_material] || intMatMap['Plástico ABS'];
  const isDiesel = params.combustivel === 'Diesel' || params.combustivel === 'Biodiesel';
  const isCarburetor = !isDiesel && params.fuel_system === 'Carburador';
  const isBoostedAdm = admKey !== 'Atmosférico';
  const pFuelSys = isCarburetor
    ? {
        tq: isBoostedAdm ? 0.94 : 0.965,
        hp: isBoostedAdm ? 0.95 : 0.975,
        lowEnd: -0.025,
        topEnd: -0.015,
      }
    : { tq: 1.0, hp: 1.0, lowEnd: 0.0, topEnd: 0.0 };
  const isWankel = params.formato === 'WANKEL';
  const effCiclo = isWankel ? '4T' : params.ciclo === '2T' ? '2T' : '4T';
  const is2T = !isWankel && effCiclo === '2T';
  const effValveType = is2T ? 'Reed Valve' : params.valve_type;
  const isFreevalve =
    !isWankel && !is2T && (params.camshaft === 'Freevalve' || effValveType === 'Freevalve');

  const effBore = Math.max(10.0, Math.min(1000.0, Number(params.bore) || 86.0));
  const effStroke = Math.max(10.0, Math.min(1000.0, Number(params.stroke) || 86.0));
  const effCr = Math.max(2.0, Math.min(200.0, Number(params.compression_ratio) || 10.0));
  const unitCc = (Math.PI / 4.0) * Math.pow(effBore / 10.0, 2) * (effStroke / 10.0);
  const litros = isWankel
    ? (unitCc * 1.308 * params.cilindros) / 1000.0
    : (unitCc * params.cilindros) / 1000.0;

  const camMap: Record<string, { tq: number; hp: number }> = {
    DOHC: { tq: 1.0, hp: 1.0 },
    SOHC: { tq: 1.01, hp: 0.96 },
    OHV: { tq: 1.04, hp: 0.91 },
    Freevalve: { tq: 1.06, hp: 1.1 },
  };
  const valMap: Record<string, { tq: number; hp: number }> = {
    Molas: { tq: 1.0, hp: 1.0 },
    VVT: { tq: 1.03, hp: 1.03 },
    VTEC: { tq: 1.03, hp: 1.03 },
    Desmodrómico: { tq: 1.01, hp: 1.05 },
    Pneumático: { tq: 1.0, hp: 1.08 },
    Freevalve: { tq: 1.0, hp: 1.0 },
    'Reed Valve': { tq: 1.0, hp: 1.0 },
  };
  const matHpMap: Record<string, number> = {
    Alumínio: 1.0,
    'Ferro Fundido': 1.0,
    'Alumínio Billet': 1.02,
    Forged: 1.01,
    'Forged Heavy': 0.99,
    Billet: 1.03,
    Magnésio: 1.01,
    Titanium: 1.02,
    'Titanium Billet': 1.04,
    'Titanium Forged': 1.03,
  };
  const pisMap: Record<string, { tq: number; hp: number }> = {
    Alumínio: { tq: 1.0, hp: 1.0 },
    Forged: { tq: 1.01, hp: 1.02 },
    'Forged Heavy': { tq: 1.03, hp: 0.98 },
    Titânio: { tq: 1.0, hp: 1.05 },
  };
  const fwMap: Record<string, { tq: number; hp: number; in: number }> = {
    'Monomassa Aço': { tq: 1.0, hp: 1.0, in: 1.0 },
    'Dupla Massa': { tq: 1.015, hp: 0.985, in: 1.38 },
    'Aligeirado Cromoly': { tq: 1.0, hp: 1.015, in: 0.7 },
    'Alumínio Billet': { tq: 0.995, hp: 1.022, in: 0.58 },
    'Carbono Multi-Disco': { tq: 0.99, hp: 1.032, in: 0.42 },
  };
  const dmpMap: Record<string, { tq: number; hp: number; in: number }> = {
    'Elastómero OEM': { tq: 1.0, hp: 1.0, in: 1.0 },
    'Fluido Viscoso': { tq: 1.005, hp: 1.01, in: 1.04 },
    'ATI Super Damper': { tq: 1.005, hp: 1.02, in: 0.85 },
    'Polia Sólida': { tq: 1.0, hp: 1.006, in: 0.8 },
  };
  const gbMap: Record<string, { tq: number; hp: number; in: number }> = {
    Manual: { tq: 1.0, hp: 1.0, in: 1.0 },
    'Gated Manual': { tq: 1.005, hp: 1.012, in: 0.9 },
    'Manual 6V': { tq: 1.0, hp: 1.0, in: 1.0 },
    'Manual 5V': { tq: 1.005, hp: 1.005, in: 0.98 },
    Sequencial: { tq: 1.01, hp: 1.025, in: 0.78 },
    'Sequencial 6V': { tq: 1.01, hp: 1.025, in: 0.78 },
    DCT: { tq: 0.995, hp: 1.015, in: 0.88 },
    'DCT 7V': { tq: 0.995, hp: 1.015, in: 0.88 },
    'Multi-Embraiagem': { tq: 1.012, hp: 1.028, in: 0.82 },
    Automática: { tq: 1.015, hp: 0.975, in: 1.15 },
    'Automática 8V': { tq: 1.015, hp: 0.975, in: 1.15 },
    AMT: { tq: 1.01, hp: 1.018, in: 0.88 },
    'E-CVT': { tq: 1.045, hp: 1.035, in: 0.72 },
  };
  const clutchMap: Record<string, { tq: number; hp: number; in: number }> = {
    'Monodisco Orgânica': { tq: 1.0, hp: 1.0, in: 1.0 },
    'Cerâmica Racing': { tq: 1.012, hp: 1.012, in: 0.84 },
    'Duplo Disco Aço': { tq: 1.01, hp: 1.018, in: 0.76 },
    'Dupla Embraiagem': { tq: 1.01, hp: 1.018, in: 0.76 },
    'Carbono Multi-Disco': { tq: 1.0, hp: 1.028, in: 0.56 },
    'Multi-Discos': { tq: 1.008, hp: 1.022, in: 0.68 },
    'Multi-Embraiagem': { tq: 1.01, hp: 1.026, in: 0.64 },
    'Conversor de Binário': { tq: 1.02, hp: 0.978, in: 1.3 },
    'Sem Embraiagem (E-CVT)': { tq: 1.0, hp: 1.0, in: 1.0 },
  };
  const exhMap: Record<string, { tq: number; hp: number }> = {
    'OEM Catalisador': { tq: 1.0, hp: 1.0 },
    'Sport Cat-Back': { tq: 1.01, hp: 1.025 },
    'Inconel 4-1': { tq: 1.015, hp: 1.045 },
    'Titânio Valvetronic': { tq: 1.02, hp: 1.038 },
    'Straight Pipe': { tq: 0.99, hp: 1.055 },
  };
  const juncMap: Record<string, { tq: number; hp: number }> = {
    'Sem União': { tq: 1.0, hp: 1.0 },
    'X-Pipe': { tq: 1.005, hp: 1.022 },
    'H-Pipe': { tq: 1.018, hp: 1.005 },
    'Y-Pipe': { tq: 1.012, hp: 1.01 },
    'Coletor Merge': { tq: 1.008, hp: 1.018 },
  };
  const hasRadiator = ['Turbo', 'Biturbo', 'Quad Turbo', 'Twincharge'].includes(admKey);
  const radMap: Record<string, { tq: number; hp: number }> = {
    'OEM Alumínio': { tq: 1.0, hp: 1.0 },
    'Duplo Núcleo': { tq: 1.02, hp: 1.03 },
    'Triple-Pass Racing': { tq: 1.03, hp: 1.055 },
    'Cobre / Latão': { tq: 1.015, hp: 1.022 },
    'Água-Ar (Charge Cooler)': { tq: 1.04, hp: 1.045 },
  };

  const pRad = hasRadiator
    ? radMap[params.radiator_type] || radMap['OEM Alumínio']
    : { tq: 1.0, hp: 1.0 };
  const boostCtrl = params.boost_control || 'blow_off';
  const hasAnyTurbo = ['Turbo', 'Biturbo', 'Quad Turbo', 'Twincharge'].includes(admKey);
  const hasAnySc = admKey === 'Supercompressor' || admKey === 'Twincharge';
  const boostCtrlNoLag = boostCtrl === 'e_turbo' && hasAnyTurbo;
  const pBoostCtrl =
    boostCtrl === 'e_turbo' && hasAnyTurbo
      ? { tq: 1.015, hp: 1.015, topEnd: 0.01 }
      : boostCtrl === 'bypass_sc' && hasAnySc
        ? { tq: 1.015, hp: 1.025, topEnd: 0.01 }
        : boostCtrl === 'diverter' && (hasAnyTurbo || hasAnySc)
          ? { tq: 1.01, hp: 1.005, topEnd: 0.0 }
          : boostCtrl === 'no_bov' && (hasAnyTurbo || hasAnySc)
            ? { tq: 0.995, hp: 1.0, topEnd: 0.0 }
            : boostCtrl === 'wastegate' && hasAnyTurbo
            ? { tq: 1.0, hp: 1.022, topEnd: 0.025 }
            : { tq: 1.0, hp: 1.0, topEnd: 0.0 };
  const wPortSpec = isWankel
    ? WANKEL_PORT_MAP[params.camshaft] || WANKEL_PORT_MAP['Side Port']
    : null;
  const wSealSpec = isWankel
    ? WANKEL_SEAL_MAP[params.valve_type] || WANKEL_SEAL_MAP['Aço 2mm OEM']
    : null;
  const pCam = isWankel
    ? { tq: wPortSpec!.tq, hp: wPortSpec!.hp }
    : is2T
      ? { tq: 1.0, hp: 1.0 }
      : isFreevalve
        ? camMap.Freevalve
        : camMap[params.camshaft] || camMap.DOHC;
  const pVal = isWankel
    ? { tq: wSealSpec!.tq, hp: wSealSpec!.hp }
    : isFreevalve
      ? valMap.Freevalve
      : valMap[effValveType] || valMap.Molas;
  const pMatHp = matHpMap[params.material] || 1.0;
  const pPis = pisMap[params.piston_material] || pisMap.Alumínio;
  const pFw = fwMap[params.flywheel] || fwMap['Monomassa Aço'];
  const pDmp = dmpMap[params.damper] || dmpMap['Elastómero OEM'];
  const pGb = gbMap[params.gearbox_type] || gbMap.Manual;
  const gbSpds = Math.max(4, Math.min(9, parseInt(String(params.gearbox_speeds), 10) || 6));
  const gbSpdHp = params.gearbox_type === 'E-CVT' ? 1.0 : 1.0 + (gbSpds - 6) * 0.004;
  const pCl = clutchMap[params.clutch_type] || clutchMap['Monodisco Orgânica'];
  const pExh = exhMap[params.exhaust_type] || exhMap['OEM Catalisador'];
  const effMuffler = resolveExhaustMuffler(params.exhaust_type, params.exhaust_muffler);
  const pMuf = EXHAUST_MUFFLER_SPECS[effMuffler];
  const supportsExhJunc = EXHAUST_JUNCTION_FORMATS.includes(params.formato);
  const pJunc = supportsExhJunc
    ? juncMap[params.exhaust_junction] || juncMap['X-Pipe']
    : juncMap['Sem União'];
  const exhD = Math.max(35, Math.min(140, Number(params.exhaust_diameter) || 63));
  const dDelta = (exhD - 63.0) / 63.0;
  const pEDiam = {
    tq: Math.max(0.96, Math.min(1.03, 1.0 - 0.024 * dDelta)),
    hp: Math.max(0.92, Math.min(1.06, 1.0 + 0.055 * (1.0 - Math.exp(-dDelta * 1.4)))),
  };
  const dmpStats = computeDamperWeightStats(params);
  const inertiaFactor = pFw.in * pDmp.in * pGb.in * pCl.in * dmpStats.wIn;

  const nVal = isWankel
    ? parseInt(String(params.num_valvulas), 10) === 6
      ? 6
      : 4
    : parseInt(String(params.num_valvulas), 10) === 2
      ? 2
      : 4;
  const valTq = isWankel ? (nVal === 6 ? 0.99 : 1.0) : is2T ? 1.0 : nVal === 2 ? 1.02 : 1.0;
  const valHp = isWankel ? (nVal === 6 ? 1.07 : 1.0) : is2T ? 1.0 : nVal === 2 ? 0.93 : 1.0;

  const hybMap: Record<
    string,
    {
      eff: number;
      evShare: number;
      tqMult: number;
      baseRpmFrac: number;
      genCap: boolean;
      noLag: boolean;
    }
  > = {
    'MHEV 48V': { eff: 0.88, evShare: 0.8, tqMult: 0.9, baseRpmFrac: 0.34, genCap: false, noLag: false },
    'HEV Power-Split': { eff: 0.94, evShare: 0.92, tqMult: 1.02, baseRpmFrac: 0.38, genCap: false, noLag: false },
    'HEV Paralelo P2': { eff: 0.95, evShare: 0.96, tqMult: 1.05, baseRpmFrac: 0.4, genCap: false, noLag: false },
    'PHEV P2+P4': { eff: 0.96, evShare: 1.0, tqMult: 1.12, baseRpmFrac: 0.42, genCap: false, noLag: false },
    'EREV Série': { eff: 0.92, evShare: 1.0, tqMult: 1.1, baseRpmFrac: 0.42, genCap: true, noLag: false },
    'Hypercar MGU-K+H': { eff: 0.97, evShare: 1.05, tqMult: 1.16, baseRpmFrac: 0.44, genCap: false, noLag: true },
  };
  const emArchMap: Record<string, { tq: number; hp: number }> = {
    'PMSM Radial': { tq: 1.0, hp: 1.0 },
    'Axial Flux': { tq: 1.1, hp: 1.06 },
    'EESM Bobinado': { tq: 0.96, hp: 1.02 },
    'Motor Indução': { tq: 0.93, hp: 0.98 },
    'In-Wheel Hub': { tq: 1.12, hp: 0.97 },
  };
  const windMap: Record<string, number> = {
    'Hairpin Cobre': 1.02,
    'Litz Alta Freq.': 1.03,
    Concentrado: 0.99,
    'Alumínio Leve': 0.97,
  };
  const coolMap: Record<string, number> = {
    'Ar (Aletas)': 0.94,
    'Glicol (Camisa)': 1.0,
    'Óleo Direto': 1.03,
    'Imersão Dielétrica': 1.05,
  };
  const invMap: Record<string, number> = {
    'MOSFET 48V': 0.95,
    'IGBT Silício': 0.97,
    'SiC Dual 800V': 1.03,
    'GaN Alta Freq.': 1.04,
  };
  const vMap: Record<string, number> = { '48': 0.93, '400': 1.0, '800': 1.04 };
  const batArchMap: Record<string, number> = {
    'Sub-Piso': 1.0,
    'T-Pack Central': 1.01,
    'Traseira Compacta': 0.98,
    'Estrutural 800V': 1.03,
  };
  const batChemMap: Record<string, { c: number; m: number }> = {
    'NMC 811': { c: 9.0, m: 1.0 },
    'LFP (LiFePO4)': { c: 6.0, m: 0.94 },
    'NCA Performance': { c: 12.0, m: 1.04 },
    'NiMH Clássica': { c: 14.0, m: 0.9 },
    Supercondensador: { c: 110.0, m: 1.08 },
  };
  const hybModeMap: Record<string, number> = {
    Equilibrado: 0.95,
    'E-Boost Máximo': 1.06,
    'Carga / Eco': 0.78,
  };

  const useHybrid =
    params.hybrid_enabled !== undefined ? Boolean(params.hybrid_enabled) : hybridFallback;
  const pHyb = hybMap[params.hybrid_type] || hybMap['PHEV P2+P4'];
  const pEm = emArchMap[params.emotor_arch] || emArchMap['PMSM Radial'];
  const pWind = windMap[params.emotor_winding] || 1.02;
  const pCool = coolMap[params.emotor_cooling] || 1.0;
  const pInv = invMap[params.inverter_type] || 1.03;
  const hvVStr = String(parseInt(String(params.hv_voltage), 10) || 400);
  const pV = vMap[hvVStr] || 1.0;
  const pBa = batArchMap[params.battery_arch] || 1.0;
  const pBc = batChemMap[params.battery_chem] || batChemMap['NMC 811'];
  const pHm = hybModeMap[params.hybrid_mode] || 0.95;
  const mguHBoost =
    useHybrid &&
    pHyb.noLag &&
    ['Turbo', 'Biturbo', 'Quad Turbo', 'Twincharge'].includes(admKey)
      ? 1.03
      : 1.0;

  const mTolVal = MAT_TOL[params.material] !== undefined ? MAT_TOL[params.material] : 0.5;
  const vTolVal = isWankel
    ? wSealSpec!.tol
    : isFreevalve
      ? 4.5
      : VAL_TOL[effValveType] || 0.0;
  const pTolVal = PIS_TOL[params.piston_material] || 0.0;
  const fwTolVal = FW_TOL[params.flywheel] !== undefined ? FW_TOL[params.flywheel] : 0.0;
  const dTolVal = DMP_TOL[params.damper] !== undefined ? DMP_TOL[params.damper] : 0.0;
  const limiteVmDyno = Math.min(
    30.0,
    25.0 + mTolVal + vTolVal + pTolVal + fwTolVal + dTolVal + dmpStats.wTol
  );

  const etaCr = 1.0 - Math.pow(effCr, -0.28);
  const etaRef = 1.0 - Math.pow(10.5, -0.28);
  const fatorCr = Math.pow(Math.max(0.25, etaCr / etaRef), 0.88);
  const fatorCicloTq = isWankel ? 1.42 : effCiclo === '2T' ? 1.25 : 1.0;
  const iceBaseTorqueNm =
    litros *
    105.0 *
    fatorCr *
    perfilComb.tq *
    fatorCicloTq *
    admMb *
    tcfgTq *
    pCam.tq *
    pVal.tq *
    valTq *
    pPis.tq *
    pFw.tq *
    pDmp.tq *
    dmpStats.wTq *
    pInt.tq *
    pIMat.tq *
    pFuelSys.tq *
    pGb.tq *
    pCl.tq *
    pExh.tq *
    pMuf.tq *
    pJunc.tq *
    pEDiam.tq *
    pRad.tq *
    pBoostCtrl.tq *
    mguHBoost;

  const hiFlowRatio =
    (admMp / admMb) *
    (tcfgHp / tcfgTq) *
    (perfilComb.hp / perfilComb.tq) *
    (pCam.hp / pCam.tq) *
    (pVal.hp / pVal.tq) *
    (valHp / valTq) *
    pMatHp *
    (pPis.hp / pPis.tq) *
    (pFw.hp / pFw.tq) *
    (pDmp.hp / pDmp.tq) *
    (dmpStats.wHp / dmpStats.wTq) *
    (pInt.hp / pInt.tq) *
    (pIMat.hp / pIMat.tq) *
    (pFuelSys.hp / pFuelSys.tq) *
    (pGb.hp / pGb.tq) *
    gbSpdHp *
    (pCl.hp / pCl.tq) *
    (pExh.hp / pExh.tq) *
    (pMuf.hp / pMuf.tq) *
    (pJunc.hp / pJunc.tq) *
    (pEDiam.hp / pEDiam.tq) *
    (pRad.hp / pRad.tq) *
    (pBoostCtrl.hp / pBoostCtrl.tq);

  const emKwClamped = Math.max(5.0, Math.min(600.0, Number(params.emotor_kw) || 165.0));
  const batKwhClamped = Math.max(0.5, Math.min(60.0, Number(params.battery_kwh) || 18.5));
  let effEvKw = 0.0;
  if (useHybrid) {
    const rawEvKw =
      emKwClamped *
      pHyb.eff *
      pHyb.evShare *
      pEm.hp *
      pWind *
      pCool *
      pInv *
      pV *
      pBa *
      pBc.m *
      pHm;
    const batBurstKw = Math.max(22.0, batKwhClamped * pBc.c) * pV;
    const batScale = Math.min(
      1.06,
      0.68 + 0.32 * Math.min(1.25, batBurstKw / Math.max(15.0, rawEvKw))
    );
    effEvKw = rawEvKw * batScale;
  }

  const maxRpm = Math.max(1000, Math.min(100000, Math.round(Number(params.max_rpm) || 6500)));
  const maxRpmDyno = Math.max(1500, maxRpm);
  const startRpm = Math.min(1000, Math.round(maxRpmDyno * 0.15));
  const steps = 48;
  const strokeRatio = Math.max(0.75, Math.min(1.25, effStroke / Math.max(1, effBore)));
  const lowEndBias =
    (strokeRatio - 1.0) * 0.14 +
    (isDiesel ? 0.12 : 0.0) +
    (isWankel ? wPortSpec!.lowEnd + (nVal === 6 ? -0.03 : 0.02) : 0.0) +
    (!isWankel && !is2T && params.camshaft === 'OHV' ? 0.04 : 0.0) +
    (!isWankel && !is2T && (effValveType === 'VVT' || effValveType === 'VTEC') ? 0.05 : 0.0) +
    (isFreevalve ? 0.06 : 0.0) +
    (!isWankel && !is2T && nVal === 2 ? 0.04 : 0.0) +
    pInt.lowEnd +
    pFuelSys.lowEnd;
  const topFallScale = Math.max(
    0.52,
    1.0 -
      (pInt.topEnd +
        pFuelSys.topEnd +
        pBoostCtrl.topEnd +
        (isWankel ? wPortSpec!.topEnd + (nVal === 6 ? 0.04 : 0.0) : 0.0)) *
        2.5
  );

  let rpmChoke = 12000.0;
  if (isWankel) rpmChoke = wPortSpec!.choke;
  else if (is2T) rpmChoke = 15500.0;
  else if (isDiesel) rpmChoke = 5600.0;
  else if (isFreevalve) rpmChoke = 26000.0;
  else if (effValveType === 'Pneumático') rpmChoke = 23000.0;
  else if (effValveType === 'Desmodrómico') rpmChoke = 16500.0;
  else if (params.camshaft === 'OHV') rpmChoke = 7400.0;
  else if (params.camshaft === 'SOHC') rpmChoke = 9200.0;
  else if (effValveType === 'VVT' || effValveType === 'VTEC') rpmChoke = 12500.0;
  const vpChoke = limiteVmDyno * 1.15;

  const raw: { rpm: number; u: number; tShape: number }[] = [];
  let maxRawT = 1e-6;
  for (let i = 0; i <= steps; i++) {
    const rpm = startRpm + (maxRpmDyno - startRpm) * (i / steps);
    const u = rpm / maxRpmDyno;
    let tShape = 1.0;

    if (admKey === 'Atmosférico') {
      const rise = Math.sin(Math.min(1, u / (isDiesel ? 0.48 : 0.7)) * (Math.PI * 0.5));
      const drop =
        Math.max(0, u - (isDiesel ? 0.58 : isWankel ? 0.78 : 0.72)) *
        (isDiesel ? 0.76 : isWankel ? 0.42 : 0.56) *
        topFallScale;
      tShape = 0.7 + lowEndBias + 0.3 * rise - drop;
    } else if (admKey === 'Turbo') {
      const spoolRpm = Math.min(
        maxRpmDyno * (isDiesel ? 0.34 : 0.44),
        (isDiesel ? 2000 : 2700) + turboBar * 240
      );
      const spool =
        pHyb.noLag || boostCtrlNoLag ? 0.90 : smoothstep(spoolRpm * 0.42, spoolRpm * 1.05, rpm);
      tShape =
        ((isDiesel ? 0.56 : 0.46) + (isDiesel ? 0.44 : 0.54) * spool) *
        (1.0 -
          Math.max(0, u - (isDiesel ? 0.62 : 0.78)) *
            (isDiesel ? 0.78 : 0.54) *
            topFallScale);
    } else if (admKey === 'Biturbo') {
      const spoolRpm = Math.min(
        maxRpmDyno * (isDiesel ? 0.3 : 0.4),
        (isDiesel ? 1850 : 2500) + turboBar * 180
      );
      if (turboCfg === 'Sequencial' || pHyb.noLag || boostCtrlNoLag) {
        const s1 =
          pHyb.noLag || boostCtrlNoLag ? 0.91 : smoothstep(spoolRpm * 0.18, spoolRpm * 0.62, rpm);
        const s2 = smoothstep(spoolRpm * 0.68, spoolRpm * 1.0, rpm);
        tShape =
          ((isDiesel ? 0.68 : 0.6) +
            (isDiesel ? 0.24 : 0.3) * s1 +
            (isDiesel ? 0.08 : 0.1) * s2) *
          (1.0 -
            Math.max(0, u - (isDiesel ? 0.68 : 0.8)) *
              (isDiesel ? 0.68 : 0.48) *
              topFallScale);
      } else {
        const spool = smoothstep(spoolRpm * 0.4, spoolRpm * 1.02, rpm);
        tShape =
          ((isDiesel ? 0.6 : 0.5) + (isDiesel ? 0.4 : 0.5) * spool) *
          (1.0 -
            Math.max(0, u - (isDiesel ? 0.68 : 0.82)) *
              (isDiesel ? 0.62 : 0.42) *
              topFallScale);
      }
    } else if (admKey === 'Quad Turbo') {
      const spoolRpm = Math.min(
        maxRpmDyno * (isDiesel ? 0.28 : 0.38),
        (isDiesel ? 1750 : 2400) + turboBar * 160
      );
      if (turboCfg === 'Sequencial' || pHyb.noLag) {
        const s1 = pHyb.noLag ? 0.92 : smoothstep(spoolRpm * 0.16, spoolRpm * 0.56, rpm);
        const s2 = smoothstep(spoolRpm * 0.64, spoolRpm * 0.96, rpm);
        tShape =
          ((isDiesel ? 0.7 : 0.62) +
            (isDiesel ? 0.22 : 0.28) * s1 +
            (isDiesel ? 0.08 : 0.1) * s2) *
          (1.0 -
            Math.max(0, u - (isDiesel ? 0.7 : 0.82)) *
              (isDiesel ? 0.6 : 0.4) *
              topFallScale);
      } else {
        const spool = smoothstep(spoolRpm * 0.36, spoolRpm * 0.98, rpm);
        tShape =
          ((isDiesel ? 0.62 : 0.52) + (isDiesel ? 0.38 : 0.48) * spool) *
          (1.0 -
            Math.max(0, u - (isDiesel ? 0.72 : 0.86)) *
              (isDiesel ? 0.54 : 0.32) *
              topFallScale);
      }
    } else if (admKey === 'Supercompressor') {
      const rise = Math.sin(Math.min(1, u / 0.62) * (Math.PI * 0.5));
      tShape =
        0.83 +
        lowEndBias * 0.5 +
        0.17 * rise -
        Math.max(0, u - (isDiesel ? 0.6 : 0.72)) * (isDiesel ? 0.72 : 0.5) * topFallScale;
    } else {
      if (turboCfg === 'Compound') {
        tShape =
          (pHyb.noLag ? 0.94 : 0.89) +
          (pHyb.noLag ? 0.06 : 0.14) * smoothstep(0.22, 0.62, u) -
          Math.max(0, u - (isDiesel ? 0.68 : 0.82)) * (isDiesel ? 0.64 : 0.42) * topFallScale;
      } else if (turboCfg === 'Sequencial') {
        const handoff = smoothstep(0.24, 0.54, u);
        tShape =
          (pHyb.noLag ? 0.95 : 0.9) +
          (pHyb.noLag ? 0.05 : 0.1) * handoff -
          Math.max(0, u - (isDiesel ? 0.72 : 0.86)) * (isDiesel ? 0.56 : 0.33) * topFallScale;
      } else {
        tShape =
          (pHyb.noLag ? 0.94 : 0.86) +
          (pHyb.noLag ? 0.06 : 0.14) * smoothstep(0.16, 0.54, u) -
          Math.max(0, u - (isDiesel ? 0.7 : 0.84)) * (isDiesel ? 0.6 : 0.38) * topFallScale;
      }
    }

    tShape = Math.max(0.25, tShape);
    if (tShape > maxRawT) maxRawT = tShape;
    raw.push({ rpm, u, tShape });
  }

  const switchRpm = vtecSwitchRpm(params);
  const useVvt = hasVvtPhasing(params);
  let bestIceTq = 0.0;
  let bestIceKw = 0.0;
  const ptsIce = raw.map((item) => {
    const vpI = isWankel
      ? (2.0 * (effStroke / 1000.0) * (item.rpm / 3.0) * 1.55) / 60.0
      : (2.0 * (effStroke / 1000.0) * item.rpm) / 60.0;
    const exVp = Math.max(0.0, (vpI - vpChoke) / Math.max(8.0, vpChoke));
    const exRpm = Math.max(0.0, (item.rpm - rpmChoke) / Math.max(2000.0, rpmChoke * 0.75));
    const mechEff = 1.0 / (1.0 + 0.58 * Math.pow(exVp, 1.65) + 0.42 * Math.pow(exRpm, 1.7));
    const veMod = Math.max(0.25, 1.0 + (hiFlowRatio - 1.0) * smoothstep(0.22, 0.9, item.u));
    const cams = switchRpm
      ? vtecTorqueShare(item.rpm, switchRpm)
      : useVvt
        ? vvtTorqueShare(item.rpm, maxRpmDyno)
        : 1.0;
    const iceTq = Math.max(1.0, iceBaseTorqueNm * (item.tShape / maxRawT) * veMod * mechEff * cams);
    const iceKw = calcPowerKw(iceTq, item.rpm);
    if (iceTq > bestIceTq) bestIceTq = iceTq;
    if (iceKw > bestIceKw) bestIceKw = iceKw;
    return { rpm: item.rpm, iceTq, iceKw };
  });

  const icePeakTorqueNm = Math.round(bestIceTq);
  const icePeakPowerKw = Math.round(bestIceKw);

  const evBaseRpm = Math.max(650.0, Math.min(5200.0, maxRpmDyno * pHyb.baseRpmFrac));
  const evTqBase = useHybrid
    ? calcTorqueNm(effEvKw, evBaseRpm) * pEm.tq * pHyb.tqMult
    : 0.0;

  let bestP = { val: 0, rpm: maxRpmDyno };
  let bestT = { val: 0, rpm: startRpm };
  const points: DynoPoint[] = ptsIce.map((p) => {
    const iceKw = p.iceKw;
    const iceTq = p.iceTq;
    let evKw = 0.0;
    let evTq = 0.0;
    if (useHybrid) {
      if (p.rpm <= evBaseRpm) {
        evTq = evTqBase * (0.94 + 0.06 * smoothstep(0.0, evBaseRpm, p.rpm));
        evKw = calcPowerKw(evTq, p.rpm);
      } else {
        const hiFrac = Math.max(0.0, (p.rpm - evBaseRpm) / Math.max(1.0, maxRpmDyno - evBaseRpm));
        evKw = effEvKw * (1.0 - 0.14 * Math.pow(hiFrac, 1.4));
        evTq = calcTorqueNm(evKw, Math.max(1.0, p.rpm));
      }
    }
    const powerKw = !useHybrid
      ? iceKw
      : pHyb.genCap
        ? evKw + iceKw * 0.35
        : iceKw + evKw;
    const torqueNm = !useHybrid
      ? iceTq
      : pHyb.genCap
        ? evTq + iceTq * 0.35
        : iceTq + evTq;
    if (powerKw >= bestP.val) bestP = { val: powerKw, rpm: p.rpm };
    if (torqueNm >= bestT.val) bestT = { val: torqueNm, rpm: p.rpm };
    return { rpm: p.rpm, torqueNm, powerKw, iceTorqueNm: iceTq, icePowerKw: iceKw };
  });

  const pisInMap: Record<string, number> = {
    Alumínio: 1.0,
    Forged: 1.08,
    'Forged Heavy': 1.24,
    Titânio: 0.82,
  };
  const pisInertia = isWankel ? 0.92 : pisInMap[params.piston_material] || 1.0;
  const rotInertia = Math.max(
    0.055,
    (0.088 + Math.max(0.4, litros) * 0.032) *
      pisInertia *
      Math.max(0.32, Math.min(14.0, inertiaFactor || 1.0))
  );

  return {
    points,
    peakPowerKw: Math.round(bestP.val),
    peakPowerRpm: Math.round(bestP.rpm),
    peakTorqueNm: Math.round(bestT.val),
    peakTorqueRpm: Math.round(bestT.rpm),
    icePeakPowerKw,
    icePeakTorqueNm,
    evPeakPowerKw: Math.round(effEvKw),
    rotInertia,
    inertiaFactor,
    maxRpm,
    idleRpm: Math.min(1150, Math.max(750, Math.round(maxRpm * 0.13))),
    damperIdealKg: dmpStats.idealKg,
  };
}

const MAT_BOOST_CAP: Record<string, number> = {
  Alumínio: 1.8,
  Magnésio: 1.4,
  'Ferro Fundido': 3.2,
  'Alumínio Billet': 3.6,
  Forged: 3.4,
  'Forged Heavy': 4.4,
  Billet: 4.2,
  Titanium: 4.0,
  'Titanium Billet': 5.2,
  'Titanium Forged': 5.0,
};

const PIS_BOOST_TOL: Record<string, number> = {
  Alumínio: 0.0,
  Forged: 0.7,
  'Forged Heavy': 1.5,
  Titânio: 0.9,
};

const INT_BOOST_CAP: Record<string, number> = {
  'Plástico ABS': 2.4,
  Magnésio: 3.2,
  'Alumínio Fundido': 4.0,
  'Fibra de Carbono': 4.8,
  'Alumínio Billet': 7.0,
  Titânio: 6.5,
};

export function evaluateIceLimits(
  payload: IceConfig,
  t: Pick<IceTranslations, 'warnPiston' | 'warnCr'> &
    Partial<Pick<IceTranslations, 'warnCrBoost' | 'warnBoost'>>
): {
  alerta: boolean;
  motivos: string[];
  overSpeed: boolean;
  overCr: boolean;
  overBoost: boolean;
  overTurboBoost: boolean;
  overScBoost: boolean;
  velMediaPistao: number;
  limiteVm: number;
  limiteCr: number;
  limiteBoostBar: number;
  limiteTurboBar: number;
  limiteScBar: number;
  effBoostBar: number;
  peakCylBar: number;
} {
  const isWankel = payload.formato === 'WANKEL';
  const is2T = !isWankel && payload.ciclo === '2T';
  const effValveType = is2T ? 'Reed Valve' : payload.valve_type;
  const isFreevalve =
    !isWankel && !is2T && (payload.camshaft === 'Freevalve' || effValveType === 'Freevalve');

  const velMediaPistao = isWankel
    ? (2.0 * (payload.stroke / 1000.0) * (payload.max_rpm / 3.0) * 1.55) / 60.0
    : (2.0 * (payload.stroke / 1000.0) * payload.max_rpm) / 60.0;

  const wSealLim = isWankel
    ? WANKEL_SEAL_MAP[payload.valve_type] || WANKEL_SEAL_MAP['Aço 2mm OEM']
    : null;
  const matTVal = MAT_TOL[payload.material] !== undefined ? MAT_TOL[payload.material] : 0.5;
  const valTVal = isWankel
    ? wSealLim!.tol
    : isFreevalve
      ? 4.5
      : VAL_TOL[effValveType] || 0.0;
  const pisTVal = PIS_TOL[payload.piston_material] || 0.0;
  const fwTVal = FW_TOL[payload.flywheel] !== undefined ? FW_TOL[payload.flywheel] : 0.0;
  const dmpTVal = DMP_TOL[payload.damper] !== undefined ? DMP_TOL[payload.damper] : 0.0;
  const dmpWStats = computeDamperWeightStats(payload);
  const limiteVm = Math.min(
    30.0,
    25.0 + matTVal + valTVal + pisTVal + fwTVal + dmpTVal + dmpWStats.wTol
  );

  const motivos: string[] = [];
  const overSpeed = velMediaPistao > limiteVm;
  if (overSpeed) {
    motivos.push(t.warnPiston(velMediaPistao.toFixed(1), limiteVm.toFixed(1)));
  }

  const hasTurbo = ['Turbo', 'Biturbo', 'Quad Turbo', 'Twincharge'].includes(payload.admissao);
  const hasSc = payload.admissao === 'Supercompressor' || payload.admissao === 'Twincharge';
  const turboBar = hasTurbo ? Math.max(0, Number(payload.turbo_bar) || 0) : 0;
  const scBar = hasSc ? Math.max(0, Number(payload.sc_bar) || 0) : 0;
  const isTwinCompound =
    payload.admissao === 'Twincharge' && payload.turbo_config === 'Compound';

  const effBoostBar = isTwinCompound
    ? turboBar + scBar + turboBar * scBar
    : payload.admissao === 'Twincharge'
      ? Math.max(turboBar, scBar) + 0.35 * Math.min(turboBar, scBar)
      : turboBar + scBar;

  const isDiesel = payload.combustivel === 'Diesel' || payload.combustivel === 'Biodiesel';
  const isHighOctaneRaceFuel = [
    'Gasolina 102',
    'Gasolina 110',
    'Etanol (E85)',
    'Metanol',
    'Nitrometano',
  ].includes(payload.combustivel);
  const heavyBlowerSpec =
    ['Forged Heavy', 'Billet', 'Titanium', 'Titanium Billet', 'Titanium Forged'].includes(
      payload.material
    ) || payload.piston_material === 'Forged Heavy';
  const scMax = heavyBlowerSpec && isHighOctaneRaceFuel ? 3.5 : 2.8;
  const admMaxMap: Record<string, number> = {
    Atmosférico: 0,
    Turbo: 4.2,
    Biturbo: 5.2,
    'Quad Turbo': 6.2,
    Supercompressor: scMax,
    Twincharge: 5.4,
  };
  const admBoostMax = admMaxMap[payload.admissao] ?? 4.2;
  const matBoostCap =
    MAT_BOOST_CAP[payload.material] !== undefined ? MAT_BOOST_CAP[payload.material] : 2.2;
  const pisBoostTol = PIS_BOOST_TOL[payload.piston_material] || 0.0;
  const intBoostCap =
    INT_BOOST_CAP[payload.intake_material] !== undefined
      ? INT_BOOST_CAP[payload.intake_material]
      : 4.0;
  const cycleBoostMult = isWankel ? 0.68 : is2T ? 0.65 : 1.0;
  const dieselBoostBonus = isDiesel ? 0.5 : 0.0;
  const wankelSealBoostBonus = isWankel ? wSealLim!.boostBonus : 0.0;

  const structBoostCap =
    payload.admissao === 'Atmosférico'
      ? 0
      : Math.min(
          admBoostMax,
          (matBoostCap + pisBoostTol + dieselBoostBonus + wankelSealBoostBonus) * cycleBoostMult,
          intBoostCap
        );
  const limiteBoostBar = Number(Math.max(0, structBoostCap).toFixed(1));
  const limiteTurboBar = hasTurbo ? limiteBoostBar : 0;
  const limiteScBar = hasSc ? Number(Math.min(limiteBoostBar, scMax).toFixed(1)) : 0;

  const crSafe = Math.max(2.0, Number(payload.compression_ratio) || 10.0);
  const manAbsBar = 1.013 + effBoostBar;
  const pressureRatio = manAbsBar / 1.013;
  const compCylBar = manAbsBar * Math.pow(crSafe, 1.3);
  const burnMult = isDiesel ? 1.55 : payload.combustivel === 'Nitrometano' ? 3.2 : 2.55;
  const peakCylBar = compCylBar * burnMult;

  const overTurboBoost = hasTurbo && turboBar > limiteTurboBar;
  const overScBoost = hasSc && scBar > limiteScBar;
  const overEffBoost = (hasTurbo || hasSc) && effBoostBar > limiteBoostBar;
  const overBoost = overEffBoost || overTurboBoost || overScBoost;

  if (overBoost) {
    const worstActual = Math.max(
      effBoostBar,
      overTurboBoost ? turboBar : 0,
      overScBoost ? scBar : 0
    );
    const worstLimit =
      overScBoost && !overTurboBoost && scBar > effBoostBar * 0.99
        ? limiteScBar
        : limiteBoostBar;
    const msg = t.warnBoost
      ? t.warnBoost(worstActual.toFixed(1), worstLimit.toFixed(1), Math.round(peakCylBar))
      : `Boost pressure too high (${worstActual.toFixed(1)} bar > ${worstLimit.toFixed(1)} bar)`;
    motivos.push(msg);
  }

  const crLimMap: Record<string, number> = {
    'Gasolina 91': 11.0,
    'Gasolina 95': 12.5,
    Gasolina: 12.5,
    'Gasolina 98': 14.0,
    'Gasolina 102': 15.5,
    'Gasolina 110': 17.5,
    'Etanol (E85)': 16.5,
    Metanol: 18.0,
    Nitrometano: 14.5,
    Diesel: 22.0,
    Biodiesel: 21.5,
  };
  const radCrTolMap: Record<string, number> = {
    'OEM Alumínio': 0.0,
    'Duplo Núcleo': 0.5,
    'Triple-Pass Racing': 1.0,
    'Cobre / Latão': 0.4,
    'Água-Ar (Charge Cooler)': 1.2,
  };
  const radCoolRecMap: Record<string, number> = {
    'OEM Alumínio': 0.62,
    'Cobre / Latão': 0.68,
    'Duplo Núcleo': 0.76,
    'Triple-Pass Racing': 0.84,
    'Água-Ar (Charge Cooler)': 0.9,
  };
  const isCarb = !isDiesel && payload.fuel_system === 'Carburador';
  const carbCrPenalty = isCarb ? 0.5 : 0.0;
  const compoundCrPenalty = isTwinCompound ? 0.5 : 0.0;
  const hasRad = ['Turbo', 'Biturbo', 'Quad Turbo', 'Twincharge'].includes(payload.admissao);
  const radCrTol = hasRad ? radCrTolMap[payload.radiator_type] || 0.0 : 0.0;
  const baseCrLim =
    crLimMap[payload.combustivel] !== undefined ? crLimMap[payload.combustivel] : 12.5;
  const wankelSealCrBonus = isWankel ? wSealLim!.crBonus : 0.0;
  const limiteCrBase =
    baseCrLim +
    (PIS_CR_TOL[payload.piston_material] || 0.0) +
    radCrTol +
    wankelSealCrBonus -
    carbCrPenalty -
    compoundCrPenalty;

  let limiteCr = limiteCrBase;
  if (effBoostBar > 0.01) {
    const latentCoolBonus = ['Etanol (E85)', 'Metanol', 'Nitrometano'].includes(
      payload.combustivel
    )
      ? 0.08
      : 0.0;
    const radRec = hasRad
      ? radCoolRecMap[payload.radiator_type] ?? 0.62
      : 0.35;
    const coolRec = Math.min(0.96, Math.max(0.25, radRec + latentCoolBonus - (isTwinCompound ? 0.08 : 0)));
    if (isDiesel) {
      const prExcess = Math.max(1.0, pressureRatio / 1.8);
      limiteCr = Math.max(10.0, limiteCrBase / Math.pow(prExcess, 0.18));
    } else {
      const alpha = 0.34 - 0.10 * coolRec;
      limiteCr = Math.max(4.0, limiteCrBase / Math.pow(pressureRatio, alpha));
    }
  }
  const limiteCrRounded = Number(limiteCr.toFixed(1));
  const overCr = payload.compression_ratio > limiteCrRounded;
  if (overCr) {
    if (effBoostBar > 0.01 && t.warnCrBoost) {
      motivos.push(
        t.warnCrBoost(
          payload.compression_ratio.toFixed(1),
          effBoostBar.toFixed(1),
          limiteCrRounded
        )
      );
    } else {
      motivos.push(t.warnCr(limiteCrRounded));
    }
  }

  return {
    alerta: motivos.length > 0,
    motivos,
    overSpeed,
    overCr,
    overBoost,
    overTurboBoost,
    overScBoost,
    velMediaPistao,
    limiteVm,
    limiteCr: limiteCrRounded,
    limiteBoostBar,
    limiteTurboBar,
    limiteScBar,
    effBoostBar,
    peakCylBar,
  };
}

export type CylinderStrokePhase = 'exp' | 'exh' | 'int' | 'comp';

export interface CylinderStrokeState {
  phase: CylinderStrokePhase;
  progress: number;
  cycAng: number;
  intensity: number;
}

/**
 * Evaluates the instantaneous stroke phase and visual intensity for a reciprocating cylinder.
 * Assumes `cycAng === 0` aligns with TDC at the start of the power/expansion stroke.
 */
export function evaluateCylinderStrokePhase(
  crankAngle: number,
  cylPhase: number,
  cylAngle: number,
  fireShift: number,
  isTwoStroke: boolean
): CylinderStrokeState {
  const cycleLen = isTwoStroke ? Math.PI * 2 : Math.PI * 4;
  const rawLocal = crankAngle + cylPhase - cylAngle + (isTwoStroke ? 0 : fireShift);
  const cycAng = ((rawLocal % cycleLen) + cycleLen) % cycleLen;

  if (isTwoStroke) {
    const expEnd = Math.PI * 0.72;
    const exhEnd = Math.PI;
    const intEnd = Math.PI * 1.32;
    if (cycAng < expEnd) {
      const progress = cycAng / expEnd;
      return {
        phase: 'exp',
        progress,
        cycAng,
        intensity: Math.max(0.22, 1.0 - 0.62 * Math.pow(progress, 1.25)),
      };
    }
    if (cycAng < exhEnd) {
      const progress = (cycAng - expEnd) / (exhEnd - expEnd);
      return {
        phase: 'exh',
        progress,
        cycAng,
        intensity: 0.85 - 0.35 * progress,
      };
    }
    if (cycAng < intEnd) {
      const progress = (cycAng - exhEnd) / (intEnd - exhEnd);
      return {
        phase: 'int',
        progress,
        cycAng,
        intensity: 0.62 + 0.38 * Math.sin(progress * Math.PI),
      };
    }
    const progress = (cycAng - intEnd) / (cycleLen - intEnd);
    return {
      phase: 'comp',
      progress,
      cycAng,
      intensity: 0.28 + 0.72 * Math.pow(progress, 1.35),
    };
  }

  if (cycAng < Math.PI) {
    const progress = cycAng / Math.PI;
    return {
      phase: 'exp',
      progress,
      cycAng,
      intensity: Math.max(0.24, 1.0 - 0.64 * Math.pow(progress, 1.25)),
    };
  }
  if (cycAng < Math.PI * 2) {
    const progress = (cycAng - Math.PI) / Math.PI;
    return {
      phase: 'exh',
      progress,
      cycAng,
      intensity: 0.88 - 0.38 * progress,
    };
  }
  if (cycAng < Math.PI * 3) {
    const progress = (cycAng - Math.PI * 2) / Math.PI;
    return {
      phase: 'int',
      progress,
      cycAng,
      intensity: 0.52 + 0.48 * Math.sin(progress * Math.PI),
    };
  }
  const progress = (cycAng - Math.PI * 3) / Math.PI;
  return {
    phase: 'comp',
    progress,
    cycAng,
    intensity: 0.24 + 0.76 * Math.pow(progress, 1.35),
  };
}

/**
 * Evaluates the active ignition-pocket phase for a Wankel rotor.
 */
export function evaluateWankelStrokeState(
  crankAngle: number,
  rotorPhase: number
): CylinderStrokeState {
  const twoPi = Math.PI * 2;
  const cycAng = (((crankAngle + rotorPhase - Math.PI * 0.42) % twoPi) + twoPi) % twoPi;
  if (cycAng < Math.PI * 0.68) {
    const progress = cycAng / (Math.PI * 0.68);
    return {
      phase: 'exp',
      progress,
      cycAng,
      intensity: Math.max(0.25, 1.0 - 0.62 * Math.pow(progress, 1.25)),
    };
  }
  if (cycAng < Math.PI * 1.12) {
    const progress = (cycAng - Math.PI * 0.68) / (Math.PI * 0.44);
    return {
      phase: 'exh',
      progress,
      cycAng,
      intensity: 0.85 - 0.35 * progress,
    };
  }
  if (cycAng < Math.PI * 1.54) {
    const progress = (cycAng - Math.PI * 1.12) / (Math.PI * 0.42);
    return {
      phase: 'int',
      progress,
      cycAng,
      intensity: 0.60 + 0.40 * Math.sin(progress * Math.PI),
    };
  }
  const progress = (cycAng - Math.PI * 1.54) / (twoPi - Math.PI * 1.54);
  return {
    phase: 'comp',
    progress,
    cycAng,
    intensity: 0.30 + 0.70 * Math.pow(progress, 1.3),
  };
}

const INLINE_FIRING_ORDERS: Record<number, number[]> = {
  1: [1],
  2: [1, 2],
  3: [1, 2, 3],
  4: [1, 3, 4, 2],
  5: [1, 2, 4, 5, 3],
  6: [1, 5, 3, 6, 2, 4],
};

const V_FIRING_ORDERS: Record<number, number[]> = {
  4: [1, 3, 2, 4],
  6: [1, 4, 2, 5, 3, 6],
  8: [1, 5, 3, 7, 4, 8, 2, 6], // European, flat-plane crank: the banks always alternate
  10: [1, 6, 5, 10, 2, 7, 3, 8, 4, 9],
  12: [1, 12, 5, 8, 3, 10, 6, 7, 2, 11, 4, 9],
  16: [1, 16, 5, 12, 4, 13, 8, 9, 6, 11, 3, 14, 7, 10, 2, 15],
};

/** American, cross-plane crank: each bank fires twice in a row and then pauses. */
const V8_CROSS_PLANE_ORDER = [1, 5, 4, 8, 6, 3, 7, 2];

const BOXER_FIRING_ORDERS: Record<number, number[]> = {
  4: [1, 4, 3, 2],
  6: [1, 6, 2, 4, 3, 5],
  8: [1, 6, 3, 8, 5, 2, 7, 4],
  12: [1, 12, 5, 8, 3, 10, 6, 7, 2, 11, 4, 9],
};

const WANKEL_FIRING_ORDERS: Record<number, number[]> = {
  1: [1],
  2: [1, 2],
  3: [1, 2, 3],
  4: [1, 3, 2, 4],
};

/**
 * Returns the canonical 1-based firing order for the given engine layout and unit count.
 */
export function getEngineFiringOrder(fmt: string, count: number, v8Sound?: V8Sound): number[] {
  const n = Math.max(1, Math.round(count));
  if (fmt === 'WANKEL') {
    return WANKEL_FIRING_ORDERS[n] ?? Array.from({ length: n }, (_, i) => i + 1);
  }
  if (fmt === 'B') {
    return BOXER_FIRING_ORDERS[n] ?? Array.from({ length: n }, (_, i) => i + 1);
  }
  if (fmt === 'V' && n === 8 && v8Sound === 'Americano') return V8_CROSS_PLANE_ORDER;
  if (fmt === 'V' || fmt === 'W') {
    return V_FIRING_ORDERS[n] ?? Array.from({ length: n }, (_, i) => i + 1);
  }
  return INLINE_FIRING_ORDERS[n] ?? Array.from({ length: n }, (_, i) => i + 1);
}

/**
 * Computes the crank angle [0, cycleLen) at which each 0-based unit (C1..Cn or R1..Rn) fires.
 */
export function computeUnitFireAngles(
  fmt: string,
  count: number,
  isTwoStroke = false,
  v8Sound?: V8Sound
): number[] {
  const order = getEngineFiringOrder(fmt, count, v8Sound);
  const effective2T = fmt === 'WANKEL' ? true : isTwoStroke;
  const cycleLen = effective2T ? Math.PI * 2 : Math.PI * 4;
  const fireAngles = new Array<number>(order.length).fill(0);
  for (let stepIdx = 0; stepIdx < order.length; stepIdx++) {
    const unitIdx = order[stepIdx] - 1;
    if (unitIdx >= 0 && unitIdx < order.length) {
      fireAngles[unitIdx] = (stepIdx / order.length) * cycleLen;
    }
  }
  return fireAngles;
}
