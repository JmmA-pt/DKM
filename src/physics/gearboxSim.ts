export type GearboxShiftStyle = 'manual' | 'gated' | 'dogbox' | 'dct' | 'auto' | 'cvt' | 'ev2' | 'ev1';
export type AutoShiftMode = 'none' | 'redline' | 'full' | 'cvt';

export interface GearboxBehaviorProfile {
  shiftStyle: GearboxShiftStyle;
  shiftCutMs: number;
  revMatchStrength: number;
  torqueConverterSlip: number;
  autoShiftMode: AutoShiftMode;
  inertiaScale: number;
  finalDriveLoadFactor: number;
  isContinuous: boolean;
}

export interface GearShiftParams {
  currentRpm: number;
  idleRpm: number;
  maxRpm: number;
  prevGear: number;
  nextGear: number;
  maxGears: number;
  isEv?: boolean;
  revMatchStrength?: number;
}

/**
 * Resolves the effective number of forward gears for ICE/Hybrid transmissions.
 */
export function getIceMaxGears(gearboxType: string, gearboxSpeeds: number): number {
  if (gearboxType === 'E-CVT') return 1;
  return Math.max(4, Math.min(9, Math.round(Number(gearboxSpeeds) || 6)));
}

/**
 * Resolves the effective number of forward gears for EV drivetrains.
 */
export function getEvMaxGears(gearboxType: string, gearboxSpeeds: string | number): number {
  if (gearboxType === 'E-CVT Planetária') return 1;
  if (gearboxType === 'Caixa EV 2V' || String(gearboxSpeeds) === '2') return 2;
  return 1;
}

/**
 * Computes distinct mechanical behavior for each ICE/Hybrid gearbox, clutch, and final-drive setup.
 */
export function getIceGearboxBehavior(
  gearboxType: string,
  clutchType: string,
  finalDrive: number
): GearboxBehaviorProfile {
  const baseByType: Record<
    string,
    {
      shiftStyle: GearboxShiftStyle;
      shiftCutMs: number;
      revMatch: number;
      autoSlip: number;
      autoMode: AutoShiftMode;
      inertiaScale: number;
      isContinuous: boolean;
    }
  > = {
    Manual: {
      shiftStyle: 'manual',
      shiftCutMs: 155,
      revMatch: 0.86,
      autoSlip: 0.04,
      autoMode: 'none',
      inertiaScale: 1.0,
      isContinuous: false,
    },
    'Gated Manual': {
      shiftStyle: 'gated',
      shiftCutMs: 215,
      revMatch: 0.82,
      autoSlip: 0.02,
      autoMode: 'none',
      inertiaScale: 0.94,
      isContinuous: false,
    },
    Sequencial: {
      shiftStyle: 'dogbox',
      shiftCutMs: 55,
      revMatch: 1.05,
      autoSlip: 0.0,
      autoMode: 'none',
      inertiaScale: 0.84,
      isContinuous: false,
    },
    DCT: {
      shiftStyle: 'dct',
      shiftCutMs: 32,
      revMatch: 1.0,
      autoSlip: 0.02,
      autoMode: 'redline',
      inertiaScale: 0.9,
      isContinuous: false,
    },
    Automática: {
      shiftStyle: 'auto',
      shiftCutMs: 220,
      revMatch: 0.72,
      autoSlip: 0.34,
      autoMode: 'full',
      inertiaScale: 1.12,
      isContinuous: false,
    },
    'E-CVT': {
      shiftStyle: 'cvt',
      shiftCutMs: 0,
      revMatch: 1.0,
      autoSlip: 0.24,
      autoMode: 'cvt',
      inertiaScale: 0.96,
      isContinuous: true,
    },
  };

  const clutchMods: Record<
    string,
    { cutMult: number; revOffset: number; slipAdd: number; inertiaMult: number }
  > = {
    'Monodisco Orgânica': { cutMult: 1.0, revOffset: 0.0, slipAdd: 0.06, inertiaMult: 1.0 },
    'Cerâmica Racing': { cutMult: 0.78, revOffset: 0.05, slipAdd: -0.02, inertiaMult: 0.88 },
    'Duplo Disco Aço': { cutMult: 0.72, revOffset: 0.06, slipAdd: -0.02, inertiaMult: 0.84 },
    'Carbono Multi-Disco': { cutMult: 0.55, revOffset: 0.08, slipAdd: -0.04, inertiaMult: 0.72 },
    'Conversor de Binário': { cutMult: 1.35, revOffset: -0.1, slipAdd: 0.28, inertiaMult: 1.24 },
  };

  const gb = baseByType[gearboxType] || baseByType.Manual;
  const cl = clutchMods[clutchType] || clutchMods['Monodisco Orgânica'];
  const fd = Math.max(2.2, Math.min(5.5, Number(finalDrive) || 3.73));
  const finalDriveLoadFactor = 3.73 / fd;

  return {
    shiftStyle: gb.shiftStyle,
    shiftCutMs: gb.isContinuous ? 0 : Math.round(gb.shiftCutMs * cl.cutMult),
    revMatchStrength: Math.max(0.62, Math.min(1.12, gb.revMatch + cl.revOffset)),
    torqueConverterSlip: Math.max(0, Math.min(0.55, gb.autoSlip + cl.slipAdd)),
    autoShiftMode: gb.autoMode,
    inertiaScale: gb.inertiaScale * cl.inertiaMult,
    finalDriveLoadFactor,
    isContinuous: gb.isContinuous,
  };
}

/**
 * Computes distinct mechanical behavior for each EV reducer, differential, and final-drive setup.
 */
export function getEvGearboxBehavior(
  gearboxType: string,
  diffType: string,
  finalDrive: number
): GearboxBehaviorProfile {
  const baseByType: Record<
    string,
    {
      shiftStyle: GearboxShiftStyle;
      shiftCutMs: number;
      autoMode: AutoShiftMode;
      inertiaScale: number;
      isContinuous: boolean;
    }
  > = {
    'Redutor 1V Direto': {
      shiftStyle: 'ev1',
      shiftCutMs: 0,
      autoMode: 'none',
      inertiaScale: 1.0,
      isContinuous: false,
    },
    'Caixa EV 2V': {
      shiftStyle: 'ev2',
      shiftCutMs: 85,
      autoMode: 'redline',
      inertiaScale: 1.08,
      isContinuous: false,
    },
    'E-CVT Planetária': {
      shiftStyle: 'cvt',
      shiftCutMs: 0,
      autoMode: 'cvt',
      inertiaScale: 0.96,
      isContinuous: true,
    },
    'Coaxial Direto': {
      shiftStyle: 'ev1',
      shiftCutMs: 0,
      autoMode: 'none',
      inertiaScale: 0.88,
      isContinuous: false,
    },
  };

  const diffInertia: Record<string, number> = {
    'Diferencial Aberto': 1.0,
    'LSD Mecânico': 1.05,
    'e-LSD Vetorizado': 0.94,
    'Spool Direto': 0.96,
  };

  const gb = baseByType[gearboxType] || baseByType['Redutor 1V Direto'];
  const diffScale = diffInertia[diffType] || 1.0;
  const fd = Math.max(4.5, Math.min(16.0, Number(finalDrive) || 9.73));
  const finalDriveLoadFactor = 9.73 / fd;

  return {
    shiftStyle: gb.shiftStyle,
    shiftCutMs: gb.shiftCutMs,
    revMatchStrength: 1.0,
    torqueConverterSlip: gb.isContinuous ? 0.14 : 0.0,
    autoShiftMode: gb.autoMode,
    inertiaScale: gb.inertiaScale * diffScale,
    finalDriveLoadFactor,
    isContinuous: gb.isContinuous,
  };
}

/**
 * Returns the mechanical ratio for a given engaged gear (0 = Neutral).
 * Uses a progressive wide-ratio curve so lower shifts (1->2, 2->3) have a larger, more realistic gap.
 */
export function getGearRatio(gear: number, maxGears: number, isEv = false): number {
  if (gear <= 0) return 0;
  const clampedMax = Math.max(1, Math.round(maxGears));
  const g = Math.max(1, Math.min(clampedMax, Math.round(gear)));
  if (clampedMax === 1) return 1.0;
  if (isEv && clampedMax === 2) {
    return g === 1 ? 2.15 : 1.0;
  }
  const firstRatio =
    clampedMax >= 8 ? 4.55 : clampedMax >= 7 ? 4.15 : clampedMax >= 6 ? 3.9 : clampedMax >= 5 ? 3.65 : 3.4;
  const topRatio =
    clampedMax >= 8 ? 0.54 : clampedMax >= 7 ? 0.58 : clampedMax >= 6 ? 0.62 : clampedMax >= 5 ? 0.68 : 0.74;
  const frac = (g - 1) / (clampedMax - 1);
  const progressive = Math.pow(frac, 0.75);
  return firstRatio * Math.pow(topRatio / firstRatio, progressive);
}

/**
 * Computes the new engine/motor RPM immediately after shifting between gears.
 */
export function computeGearShiftRpm(p: GearShiftParams): number {
  const {
    currentRpm,
    idleRpm,
    maxRpm,
    prevGear,
    nextGear,
    maxGears,
    isEv = false,
    revMatchStrength = 1.0,
  } = p;
  if (prevGear === nextGear) return currentRpm;
  if (nextGear <= 0) return currentRpm;
  if (prevGear <= 0) {
    if (currentRpm > idleRpm + 300) {
      return Math.max(idleRpm, currentRpm * 0.65);
    }
    return currentRpm;
  }
  const prevRatio = getGearRatio(prevGear, maxGears, isEv);
  const nextRatio = getGearRatio(nextGear, maxGears, isEv);
  if (prevRatio <= 0 || nextRatio <= 0) return currentRpm;
  const ratioScale = nextRatio / prevRatio;
  const isDownshift = nextGear < prevGear;
  const effScale = isDownshift
    ? 1.0 + (ratioScale - 1.0) * Math.max(0.5, Math.min(1.15, revMatchStrength))
    : ratioScale;
  const shifted = currentRpm * effScale;
  return Math.min(maxRpm * 1.03, Math.max(idleRpm, shifted));
}

/**
 * Returns an inertia/load multiplier for acceleration and deceleration per gear & gearbox setup.
 */
export function getGearLoadMultiplier(
  gear: number,
  maxGears: number,
  isEv = false,
  behavior?: GearboxBehaviorProfile
): number {
  const inertiaScale = behavior ? behavior.inertiaScale : 1.0;
  if (gear <= 0) return 0.48 * inertiaScale;
  const fdLoad = behavior ? behavior.finalDriveLoadFactor : 1.0;
  const clampedMax = Math.max(1, Math.round(maxGears));
  if (clampedMax === 1) {
    return (behavior?.isContinuous ? 0.92 : 1.0) * inertiaScale * fdLoad;
  }
  const firstRatio = getGearRatio(1, clampedMax, isEv);
  const curRatio = getGearRatio(gear, clampedMax, isEv);
  if (firstRatio <= 0 || curRatio <= 0) return 1.0 * inertiaScale * fdLoad;
  const baseLoad = isEv ? 0.72 : 0.62;
  return baseLoad * Math.pow(firstRatio / curRatio, 0.92) * inertiaScale * fdLoad;
}

/**
 * Computes a relative angular-velocity multiplier for 3D gearbox output shafts & driveshafts.
 */
export function getOutputDriveScale(
  gear: number,
  maxGears: number,
  isEv = false,
  finalDriveLoadFactor = 1.0,
  cvtRpmFrac = 0.0
): number {
  if (gear <= 0) return 0.06;
  const gRatio = getGearRatio(gear, maxGears, isEv);
  if (gRatio <= 0) return 0.06;
  const cvtSweep = maxGears === 1 && cvtRpmFrac > 0 ? 0.72 + cvtRpmFrac * 0.95 : 1.0;
  const base = (isEv ? 1.0 / gRatio : 0.82 / gRatio) * finalDriveLoadFactor * cvtSweep;
  return Math.max(0.18, Math.min(2.6, base));
}

/**
 * Formats the displayed gear label (e.g. "N", "1 / 6", "D").
 */
export function formatGearLabel(gear: number, maxGears: number, isContinuous = false): string {
  if (gear <= 0) return 'N';
  if (isContinuous && maxGears <= 1) return 'D';
  return `${gear} / ${Math.max(1, maxGears)}`;
}
