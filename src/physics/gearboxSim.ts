export interface GearShiftParams {
  currentRpm: number;
  idleRpm: number;
  maxRpm: number;
  prevGear: number;
  nextGear: number;
  maxGears: number;
  isEv?: boolean;
}

export interface RoadSpeedParams {
  currentRpm: number;
  gear: number;
  maxGears: number;
  finalDrive: number;
  isEv?: boolean;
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
  if (gearboxType === 'Caixa EV 2V' || String(gearboxSpeeds) === '2') return 2;
  return 1;
}

/**
 * Returns the mechanical ratio for a given engaged gear (0 = Neutral).
 */
export function getGearRatio(gear: number, maxGears: number, isEv = false): number {
  if (gear <= 0) return 0;
  const clampedMax = Math.max(1, Math.round(maxGears));
  const g = Math.max(1, Math.min(clampedMax, Math.round(gear)));
  if (clampedMax === 1) return 1.0;
  if (isEv && clampedMax === 2) {
    return g === 1 ? 1.85 : 1.0;
  }
  const firstRatio = clampedMax >= 8 ? 3.85 : clampedMax >= 6 ? 3.4 : 3.05;
  const topRatio = clampedMax >= 8 ? 0.66 : clampedMax >= 6 ? 0.74 : 0.84;
  const frac = (g - 1) / (clampedMax - 1);
  return firstRatio * Math.pow(topRatio / firstRatio, frac);
}

/**
 * Computes the new engine/motor RPM immediately after shifting between gears.
 */
export function computeGearShiftRpm(p: GearShiftParams): number {
  const { currentRpm, idleRpm, maxRpm, prevGear, nextGear, maxGears, isEv = false } = p;
  if (prevGear === nextGear) return currentRpm;
  if (nextGear <= 0) return currentRpm;
  if (prevGear <= 0) {
    if (currentRpm > idleRpm + 300) {
      return Math.max(idleRpm, currentRpm * 0.72);
    }
    return currentRpm;
  }
  const prevRatio = getGearRatio(prevGear, maxGears, isEv);
  const nextRatio = getGearRatio(nextGear, maxGears, isEv);
  if (prevRatio <= 0 || nextRatio <= 0) return currentRpm;
  const ratioScale = nextRatio / prevRatio;
  const shifted = currentRpm * ratioScale;
  return Math.min(maxRpm * 1.03, Math.max(idleRpm, shifted));
}

/**
 * Returns an inertia/load multiplier for acceleration and deceleration per gear.
 */
export function getGearLoadMultiplier(gear: number, maxGears: number, isEv = false): number {
  if (gear <= 0) return 0.58;
  const clampedMax = Math.max(1, Math.round(maxGears));
  if (clampedMax === 1) return 1.0;
  const frac = (Math.max(1, Math.min(clampedMax, gear)) - 1) / (clampedMax - 1);
  return (isEv ? 0.88 : 0.86) + frac * (isEv ? 0.45 : 0.96);
}

/**
 * Computes simulated vehicle road speed in km/h for the engaged gear and RPM.
 */
export function computeRoadSpeedKmh(p: RoadSpeedParams): number {
  const { currentRpm, gear, maxGears, finalDrive, isEv = false } = p;
  if (gear <= 0 || currentRpm < 15) return 0;
  const gRatio = getGearRatio(gear, maxGears, isEv);
  if (gRatio <= 0) return 0;
  const fd = Math.max(1.2, Number(finalDrive) || (isEv ? 9.73 : 3.73));
  const scale = isEv ? 0.155 : 0.105;
  return Math.max(0, (currentRpm / (gRatio * fd)) * scale);
}

/**
 * Computes a relative angular-velocity multiplier for 3D gearbox output shafts & driveshafts.
 */
export function getOutputDriveScale(gear: number, maxGears: number, isEv = false): number {
  if (gear <= 0) return 0.06;
  const gRatio = getGearRatio(gear, maxGears, isEv);
  if (gRatio <= 0) return 0.06;
  const base = isEv ? 1.0 / gRatio : 0.82 / gRatio;
  return Math.max(0.18, Math.min(2.2, base));
}

/**
 * Formats the displayed gear label (e.g. "N", "1 / 6", "D").
 */
export function formatGearLabel(gear: number, maxGears: number, isContinuous = false): string {
  if (gear <= 0) return 'N';
  if (isContinuous && maxGears <= 1) return 'D';
  return `${gear} / ${Math.max(1, maxGears)}`;
}
