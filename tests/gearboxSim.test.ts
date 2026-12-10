import { describe, expect, it } from 'vitest';
import {
  computeGearShiftRpm,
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

  it('produces realistic wide-ratio progression with larger lower-gear spacing', () => {
    const r1 = getGearRatio(1, 6, false);
    const r2 = getGearRatio(2, 6, false);
    const r3 = getGearRatio(3, 6, false);
    const r5 = getGearRatio(5, 6, false);
    const r6 = getGearRatio(6, 6, false);

    expect(r1).toBeGreaterThan(r2);
    expect(r2).toBeGreaterThan(r3);
    expect(r5).toBeGreaterThan(r6);
    expect(r2 / r1).toBeLessThan(r6 / r5);
    expect(r2 / r1).toBeLessThan(0.62);
    expect(getGearRatio(0, 6, false)).toBe(0);

    expect(getGearRatio(1, 2, true)).toBeGreaterThan(2.0);
    expect(getGearRatio(2, 2, true)).toBe(1.0);
  });

  it('drops RPM noticeably on upshift and blips RPM on downshift', () => {
    const afterUpshift12 = computeGearShiftRpm({
      currentRpm: 7200,
      idleRpm: 900,
      maxRpm: 7500,
      prevGear: 1,
      nextGear: 2,
      maxGears: 6,
      isEv: false,
    });
    expect(afterUpshift12).toBeLessThan(4600);
    expect(afterUpshift12).toBeGreaterThan(3600);

    const afterDownshift = computeGearShiftRpm({
      currentRpm: 4200,
      idleRpm: 900,
      maxRpm: 7500,
      prevGear: 3,
      nextGear: 2,
      maxGears: 6,
      isEv: false,
    });
    expect(afterDownshift).toBeGreaterThan(5600);
    expect(afterDownshift).toBeLessThanOrEqual(7500 * 1.03);
  });

  it('scales drivetrain load and 3D output speed across gears', () => {
    expect(getGearLoadMultiplier(0, 6)).toBeLessThan(getGearLoadMultiplier(1, 6));
    expect(getGearLoadMultiplier(1, 6)).toBeLessThan(getGearLoadMultiplier(6, 6));
    expect(getGearLoadMultiplier(6, 6)).toBeGreaterThan(2.5);
    expect(getOutputDriveScale(6, 6)).toBeGreaterThan(getOutputDriveScale(1, 6));
    expect(formatGearLabel(0, 6)).toBe('N');
    expect(formatGearLabel(3, 6)).toBe('3 / 6');
    expect(formatGearLabel(1, 1, true)).toBe('D');
  });
});
