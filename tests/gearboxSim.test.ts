import { describe, expect, it } from 'vitest';
import {
  computeGearShiftRpm,
  computeRoadSpeedKmh,
  formatGearLabel,
  getEvMaxGears,
  getGearLoadMultiplier,
  getGearRatio,
  getIceMaxGears,
  getOutputDriveScale,
} from '../src/physics/gearboxSim';

describe('gearboxSim', () => {
  it('resolves ICE and EV max gears across transmission types', () => {
    expect(getIceMaxGears('Manual', 6)).toBe(6);
    expect(getIceMaxGears('DCT', 12)).toBe(9);
    expect(getIceMaxGears('Manual', 2)).toBe(4);
    expect(getIceMaxGears('E-CVT', 6)).toBe(1);

    expect(getEvMaxGears('Redutor 1V Direto', '1')).toBe(1);
    expect(getEvMaxGears('Caixa EV 2V', '2')).toBe(2);
    expect(getEvMaxGears('Redutor 1V Direto', '2')).toBe(2);
  });

  it('produces strictly decreasing gear ratios from 1st to top gear', () => {
    const r1 = getGearRatio(1, 6, false);
    const r3 = getGearRatio(3, 6, false);
    const r6 = getGearRatio(6, 6, false);
    expect(r1).toBeGreaterThan(r3);
    expect(r3).toBeGreaterThan(r6);
    expect(getGearRatio(0, 6, false)).toBe(0);

    expect(getGearRatio(1, 2, true)).toBeGreaterThan(getGearRatio(2, 2, true));
  });

  it('drops RPM on upshift and blips RPM on downshift', () => {
    const afterUpshift = computeGearShiftRpm({
      currentRpm: 6800,
      idleRpm: 900,
      maxRpm: 7500,
      prevGear: 1,
      nextGear: 2,
      maxGears: 6,
      isEv: false,
    });
    expect(afterUpshift).toBeLessThan(6800);
    expect(afterUpshift).toBeGreaterThan(3500);

    const afterDownshift = computeGearShiftRpm({
      currentRpm: 4200,
      idleRpm: 900,
      maxRpm: 7500,
      prevGear: 3,
      nextGear: 2,
      maxGears: 6,
      isEv: false,
    });
    expect(afterDownshift).toBeGreaterThan(4200);
    expect(afterDownshift).toBeLessThanOrEqual(7500 * 1.03);
  });

  it('scales road speed, drivetrain load, and 3D output speed across gears', () => {
    const s1 = computeRoadSpeedKmh({ currentRpm: 6000, gear: 1, maxGears: 6, finalDrive: 3.73 });
    const s6 = computeRoadSpeedKmh({ currentRpm: 6000, gear: 6, maxGears: 6, finalDrive: 3.73 });
    expect(s6).toBeGreaterThan(s1 * 3);
    expect(computeRoadSpeedKmh({ currentRpm: 4000, gear: 0, maxGears: 6, finalDrive: 3.73 })).toBe(0);

    expect(getGearLoadMultiplier(0, 6)).toBeLessThan(getGearLoadMultiplier(1, 6));
    expect(getGearLoadMultiplier(1, 6)).toBeLessThan(getGearLoadMultiplier(6, 6));
    expect(getOutputDriveScale(6, 6)).toBeGreaterThan(getOutputDriveScale(1, 6));
    expect(formatGearLabel(0, 6)).toBe('N');
    expect(formatGearLabel(3, 6)).toBe('3 / 6');
    expect(formatGearLabel(1, 1, true)).toBe('D');
  });
});
