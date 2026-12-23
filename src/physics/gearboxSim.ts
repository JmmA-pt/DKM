export type GearboxShiftStyle = 'manual' | 'gated' | 'dogbox' | 'dct' | 'auto' | 'amt' | 'cvt' | 'ev2' | 'ev1';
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
  customRatios?: number[];
}

export const MIN_GEAR_RATIO = 0.4;
export const MAX_GEAR_RATIO = 5.0;

export interface GearRatioInversion {
  lowerGear: number;
  higherGear: number;
}

export interface GearboxClutchPairing {
  clutchType: string;
  locked: boolean;
  allowedClutches: string[];
}

export interface AutoShiftInput {
  currentRpm: number;
  idleRpm: number;
  maxRpm: number;
  currentGear: number;
  maxGears: number;
  throttleFrac: number;
  autoShiftMode: AutoShiftMode;
  msSinceLastManualShift: number;
  msSinceLastAutoShift: number;
  customRatios?: number[];
  isEv?: boolean;
  revMatchStrength?: number;
}

/**
 * Clamps a single gear ratio into [0.40, 5.00] rounded to 2 decimals.
 */
export function clampGearRatio(val: number, fallback = 1.0): number {
  const n = Number(val);
  const safe = Number.isFinite(n) && n > 0 ? n : fallback;
  return Math.max(MIN_GEAR_RATIO, Math.min(MAX_GEAR_RATIO, Math.round(safe * 100) / 100));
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
 * Returns default progressive gear ratios in [0.40, 5.00] for the given gear count.
 */
export function getDefaultGearRatios(maxGears: number, isEv = false): number[] {
  const clampedMax = Math.max(1, Math.round(maxGears));
  if (clampedMax === 1) return [1.0];
  if (isEv && clampedMax === 2) return [2.15, 1.0];

  const firstRatio =
    clampedMax >= 8
      ? 4.6
      : clampedMax >= 7
        ? 4.25
        : clampedMax >= 6
          ? 3.9
          : clampedMax >= 5
            ? 3.65
            : 3.4;
  const topRatio = 1.0;
  const out: number[] = [];
  for (let g = 1; g <= clampedMax; g++) {
    const frac = (g - 1) / (clampedMax - 1);
    const progressive = Math.pow(frac, 0.72);
    out.push(clampGearRatio(firstRatio * Math.pow(topRatio / firstRatio, progressive)));
  }
  return out;
}

/**
 * Merges user-supplied gear ratios with defaults and clamps every gear to [0.40, 5.00].
 */
export function resolveGearRatios(
  maxGears: number,
  customRatios?: number[],
  isEv = false
): number[] {
  const defaults = getDefaultGearRatios(maxGears, isEv);
  if (!Array.isArray(customRatios) || customRatios.length === 0) return defaults;
  return defaults.map((defVal, idx) => {
    const raw = customRatios[idx];
    return Number.isFinite(Number(raw)) && Number(raw) > 0 ? clampGearRatio(Number(raw), defVal) : defVal;
  });
}

/**
 * Checks whether an array of gear ratios matches the progressive defaults for `maxGears`.
 */
export function areGearRatiosDefault(
  ratios: number[] | undefined,
  maxGears: number,
  isEv = false
): boolean {
  const defaults = getDefaultGearRatios(maxGears, isEv);
  const resolved = resolveGearRatios(maxGears, ratios, isEv);
  return defaults.every((d, i) => Math.abs(d - resolved[i]) < 0.005);
}

/**
 * Finds adjacent gear pairs where a higher gear has a numerically larger (shorter) ratio than the previous gear.
 */
export function findInvertedGearRatios(ratios: number[]): GearRatioInversion[] {
  const inversions: GearRatioInversion[] = [];
  for (let i = 1; i < ratios.length; i++) {
    if (ratios[i] > ratios[i - 1] + 1e-6) {
      inversions.push({ lowerGear: i, higherGear: i + 1 });
    }
  }
  return inversions;
}

const MANUAL_CLUTCH_TYPES = [
  'Monodisco Orgânica',
  'Cerâmica Racing',
  'Duplo Disco Aço',
  'Carbono Multi-Disco',
  'Multi-Discos',
  'Multi-Embraiagem',
];

/**
 * Resolves valid clutch pairings for an ICE/Hybrid gearbox type and indicates whether clutch selection is locked.
 */
export function resolveClutchForGearbox(
  gearboxType: string,
  clutchType: string
): GearboxClutchPairing {
  if (gearboxType === 'E-CVT') {
    return {
      clutchType: 'Sem Embraiagem (E-CVT)',
      locked: true,
      allowedClutches: ['Sem Embraiagem (E-CVT)'],
    };
  }
  if (gearboxType === 'DCT') {
    return {
      clutchType: 'Dupla Embraiagem',
      locked: true,
      allowedClutches: ['Dupla Embraiagem'],
    };
  }
  if (gearboxType === 'Multi-Embraiagem') {
    return {
      clutchType: 'Multi-Embraiagem',
      locked: true,
      allowedClutches: ['Multi-Embraiagem'],
    };
  }
  if (gearboxType === 'Automática') {
    return {
      clutchType: 'Conversor de Binário',
      locked: true,
      allowedClutches: ['Conversor de Binário'],
    };
  }
  const fallback = gearboxType === 'Sequencial' ? 'Cerâmica Racing' : 'Monodisco Orgânica';
  const validClutch = MANUAL_CLUTCH_TYPES.includes(clutchType) ? clutchType : fallback;
  return {
    clutchType: validClutch,
    locked: false,
    allowedClutches: [...MANUAL_CLUTCH_TYPES],
  };
}

/**
 * Computes distinct mechanical behavior for each ICE/Hybrid gearbox, clutch, and final-drive setup.
 */
export function getIceGearboxBehavior(
  gearboxType: string,
  clutchType: string,
  finalDrive: number,
  clutchCount = 3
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
    'Multi-Embraiagem': {
      shiftStyle: 'dct',
      shiftCutMs: 22,
      revMatch: 1.06,
      autoSlip: 0.01,
      autoMode: 'redline',
      inertiaScale: 0.8,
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
    AMT: {
      shiftStyle: 'amt',
      shiftCutMs: 115,
      revMatch: 0.96,
      autoSlip: 0.04,
      autoMode: 'full',
      inertiaScale: 0.92,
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
    'Dupla Embraiagem': { cutMult: 0.72, revOffset: 0.06, slipAdd: -0.02, inertiaMult: 0.84 },
    'Carbono Multi-Disco': { cutMult: 0.55, revOffset: 0.08, slipAdd: -0.04, inertiaMult: 0.72 },
    'Multi-Discos': { cutMult: 0.62, revOffset: 0.07, slipAdd: -0.03, inertiaMult: 0.78 },
    'Multi-Embraiagem': { cutMult: 0.45, revOffset: 0.09, slipAdd: -0.04, inertiaMult: 0.74 },
    'Conversor de Binário': { cutMult: 1.35, revOffset: -0.1, slipAdd: 0.28, inertiaMult: 1.24 },
    'Sem Embraiagem (E-CVT)': { cutMult: 1.0, revOffset: 0.0, slipAdd: 0.0, inertiaMult: 1.0 },
  };

  const gb = baseByType[gearboxType] || baseByType.Manual;
  const fd = Math.max(2.0, Math.min(5.0, Number(finalDrive) || 3.73));
  const finalDriveLoadFactor = 3.73 / fd;

  if (gb.isContinuous) {
    return {
      shiftStyle: gb.shiftStyle,
      shiftCutMs: 0,
      revMatchStrength: gb.revMatch,
      torqueConverterSlip: gb.autoSlip,
      autoShiftMode: gb.autoMode,
      inertiaScale: gb.inertiaScale,
      finalDriveLoadFactor,
      isContinuous: true,
    };
  }

  const effectiveClutchType =
    gearboxType === 'Automática'
      ? 'Conversor de Binário'
      : gearboxType === 'Multi-Embraiagem'
        ? 'Multi-Embraiagem'
        : gearboxType === 'DCT' &&
            (clutchType === 'Conversor de Binário' || clutchType === 'Sem Embraiagem (E-CVT)')
          ? 'Dupla Embraiagem'
          : clutchType;
  const cl = clutchMods[effectiveClutchType] || clutchMods['Monodisco Orgânica'];
  const isMultiClutch =
    gearboxType === 'Multi-Embraiagem' || effectiveClutchType === 'Multi-Embraiagem';
  const clampedClutches = isMultiClutch
    ? Math.max(3, Math.min(6, Math.round(Number(clutchCount) || 3)))
    : 1;
  const multiCutScale = isMultiClutch ? Math.max(0.7, 1 - (clampedClutches - 3) * 0.08) : 1.0;

  return {
    shiftStyle: gb.shiftStyle,
    shiftCutMs: Math.round(gb.shiftCutMs * cl.cutMult * multiCutScale),
    revMatchStrength: Math.max(0.62, Math.min(1.12, gb.revMatch + cl.revOffset)),
    torqueConverterSlip: Math.max(0, Math.min(0.55, gb.autoSlip + cl.slipAdd)),
    autoShiftMode: gb.autoMode,
    inertiaScale: gb.inertiaScale * cl.inertiaMult,
    finalDriveLoadFactor,
    isContinuous: false,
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
 */
export function getGearRatio(
  gear: number,
  maxGears: number,
  isEv = false,
  customRatios?: number[]
): number {
  if (gear <= 0) return 0;
  const clampedMax = Math.max(1, Math.round(maxGears));
  const g = Math.max(1, Math.min(clampedMax, Math.round(gear)));
  const resolved = resolveGearRatios(clampedMax, customRatios, isEv);
  return resolved[g - 1] ?? 1.0;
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
    customRatios,
  } = p;
  if (prevGear === nextGear) return currentRpm;
  if (nextGear <= 0) return currentRpm;
  if (prevGear <= 0) {
    if (currentRpm > idleRpm + 300) {
      return Math.max(idleRpm, currentRpm * 0.65);
    }
    return currentRpm;
  }
  const prevRatio = getGearRatio(prevGear, maxGears, isEv, customRatios);
  const nextRatio = getGearRatio(nextGear, maxGears, isEv, customRatios);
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
 * Returns an inertia/load multiplier for acceleration and deceleration per gear & custom ratio.
 */
export function getGearLoadMultiplier(
  gear: number,
  maxGears: number,
  isEv = false,
  behavior?: GearboxBehaviorProfile,
  customRatios?: number[]
): number {
  const inertiaScale = behavior ? behavior.inertiaScale : 1.0;
  if (gear <= 0) return 0.48 * inertiaScale;
  const fdLoad = behavior ? behavior.finalDriveLoadFactor : 1.0;
  const clampedMax = Math.max(1, Math.round(maxGears));
  const curRatio = getGearRatio(gear, clampedMax, isEv, customRatios);
  if (curRatio <= 0) return 1.0 * inertiaScale * fdLoad;
  if (clampedMax === 1 && !customRatios?.length) {
    return (behavior?.isContinuous ? 0.92 : 1.0) * inertiaScale * fdLoad;
  }
  const refRatio = isEv ? 2.15 : 3.6;
  const baseLoad = isEv ? 0.72 : 0.62;
  return baseLoad * Math.pow(refRatio / curRatio, 0.92) * inertiaScale * fdLoad;
}

/** Load while the revs climb: in neutral the engine only has to speed itself up. */
export function getRevUpLoad(gear: number, gearLoad: number): number {
  return gear <= 0 ? gearLoad * 0.2 : gearLoad;
}

/** Fastest climb in rpm per second. In neutral any engine may reach its limit in about 0.15 s. */
export function getRevUpLimit(gear: number, maxRpm: number, inGear: number): number {
  return gear <= 0 ? maxRpm * 7 : inGear;
}

/**
 * Computes a relative angular-velocity multiplier for 3D gearbox output shafts & driveshafts.
 */
export function getOutputDriveScale(
  gear: number,
  maxGears: number,
  isEv = false,
  finalDriveLoadFactor = 1.0,
  cvtRpmFrac = 0.0,
  customRatios?: number[]
): number {
  if (gear <= 0) return 0.06;
  const gRatio = getGearRatio(gear, maxGears, isEv, customRatios);
  if (gRatio <= 0) return 0.06;
  const cvtSweep = maxGears === 1 && cvtRpmFrac > 0 ? 0.72 + cvtRpmFrac * 0.95 : 1.0;
  const base = (isEv ? 1.0 / gRatio : 0.82 / gRatio) * finalDriveLoadFactor * cvtSweep;
  return Math.max(0.18, Math.min(3.5, base));
}

/**
 * Evaluates automatic gear selection (-1 downshift, 0 hold, +1 upshift) with anti-hunt hysteresis.
 */
export function evaluateAutoShiftDecision(input: AutoShiftInput): -1 | 0 | 1 {
  const {
    currentRpm,
    idleRpm,
    maxRpm,
    currentGear,
    maxGears,
    throttleFrac,
    autoShiftMode,
    msSinceLastManualShift,
    msSinceLastAutoShift,
    customRatios,
    isEv = false,
    revMatchStrength = 1.0,
  } = input;

  if (currentGear < 1 || maxGears <= 1) return 0;
  if (autoShiftMode !== 'redline' && autoShiftMode !== 'full') return 0;
  if (msSinceLastManualShift < 1250) return 0;
  if (msSinceLastAutoShift < 320) return 0;

  const span = Math.max(400, maxRpm - idleRpm);

  if (autoShiftMode === 'redline') {
    if (throttleFrac >= 0.8 && currentGear < maxGears && currentRpm >= maxRpm * 0.965) {
      return 1;
    }
    if (
      throttleFrac >= 0.45 &&
      currentGear > 1 &&
      msSinceLastAutoShift >= 600 &&
      currentRpm <= idleRpm + span * 0.2
    ) {
      return -1;
    }
    return 0;
  }

  const thrTargetFrac = Math.pow(Math.max(0, Math.min(1, throttleFrac)), 0.85);
  const downFrac = throttleFrac >= 0.85 ? 0.36 : 0.14;
  let upFrac =
    throttleFrac >= 0.92 ? 0.9 : Math.max(0.18, Math.min(0.88, thrTargetFrac * 0.88));

  if (currentGear < maxGears && throttleFrac >= 0.22) {
    const curRatio = getGearRatio(currentGear, maxGears, isEv, customRatios);
    const nextRatio = getGearRatio(currentGear + 1, maxGears, isEv, customRatios);
    if (curRatio > 0 && nextRatio > 0) {
      const minSafeUpRpm = (idleRpm + span * (downFrac + 0.08)) * (curRatio / nextRatio);
      const minSafeUpFrac = (minSafeUpRpm - idleRpm) / span;
      upFrac = Math.min(0.95, Math.max(upFrac, minSafeUpFrac));
    }
    if (currentRpm >= idleRpm + span * upFrac) {
      return 1;
    }
  }

  if (currentGear > 1 && msSinceLastAutoShift >= 650 && currentRpm < idleRpm + span * downFrac) {
    const predictedDown = computeGearShiftRpm({
      currentRpm,
      idleRpm,
      maxRpm,
      prevGear: currentGear,
      nextGear: currentGear - 1,
      maxGears,
      isEv,
      revMatchStrength,
      customRatios,
    });
    if (predictedDown < idleRpm + span * Math.max(upFrac - 0.04, 0.2)) {
      return -1;
    }
  }

  return 0;
}

/**
 * Formats the displayed gear label (e.g. "N", "1 / 6", "D").
 */
export function formatGearLabel(gear: number, maxGears: number, isContinuous = false): string {
  if (gear <= 0) return 'N';
  if (isContinuous && maxGears <= 1) return 'D';
  return `${gear} / ${Math.max(1, maxGears)}`;
}
