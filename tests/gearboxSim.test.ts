import { describe, expect, it } from 'vitest';
import {
  computeGearShiftRpm,
  formatGearLabel,
  getEvGearboxBehavior,
  getEvMaxGears,
  getGearLoadMultiplier,
  getGearRatio,
  getIceGearboxBehavior,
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
    expect(getEvMaxGears('E-CVT Planetária', '2')).toBe(1);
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

  it('differentiates ICE gearbox types, clutches, and final drives', () => {
    const manual = getIceGearboxBehavior('Manual', 'Monodisco Orgânica', 3.73);
    const gated = getIceGearboxBehavior('Gated Manual', 'Cerâmica Racing', 3.73);
    const seqCarbon = getIceGearboxBehavior('Sequencial', 'Carbono Multi-Disco', 4.56);
    const dct = getIceGearboxBehavior('DCT', 'Duplo Disco Aço', 3.73);
    const autoConv = getIceGearboxBehavior('Automática', 'Conversor de Binário', 2.92);
    const ecvt = getIceGearboxBehavior('E-CVT', 'Monodisco Orgânica', 3.73);

    expect(dct.shiftCutMs).toBeLessThan(seqCarbon.shiftCutMs + 10);
    expect(seqCarbon.shiftCutMs).toBeLessThan(manual.shiftCutMs);
    expect(gated.shiftCutMs).toBeGreaterThan(manual.shiftCutMs - 10);
    expect(autoConv.torqueConverterSlip).toBeGreaterThan(manual.torqueConverterSlip);
    expect(seqCarbon.inertiaScale).toBeLessThan(manual.inertiaScale);
    expect(autoConv.finalDriveLoadFactor).toBeGreaterThan(seqCarbon.finalDriveLoadFactor);

    expect(manual.autoShiftMode).toBe('none');
    expect(dct.autoShiftMode).toBe('redline');
    expect(autoConv.autoShiftMode).toBe('full');
    expect(ecvt.autoShiftMode).toBe('cvt');
    expect(ecvt.isContinuous).toBe(true);
  });

  it('differentiates EV reducers, differentials, and final drives', () => {
    const direct = getEvGearboxBehavior('Redutor 1V Direto', 'Diferencial Aberto', 9.73);
    const coaxialEl = getEvGearboxBehavior('Coaxial Direto', 'e-LSD Vetorizado', 13.5);
    const twoSpd = getEvGearboxBehavior('Caixa EV 2V', 'LSD Mecânico', 6.8);
    const ecvtEv = getEvGearboxBehavior('E-CVT Planetária', 'Diferencial Aberto', 9.73);

    expect(coaxialEl.inertiaScale).toBeLessThan(direct.inertiaScale);
    expect(coaxialEl.finalDriveLoadFactor).toBeLessThan(twoSpd.finalDriveLoadFactor);
    expect(twoSpd.autoShiftMode).toBe('redline');
    expect(twoSpd.shiftCutMs).toBeGreaterThan(0);
    expect(ecvtEv.isContinuous).toBe(true);
    expect(ecvtEv.autoShiftMode).toBe('cvt');
  });

  it('drops RPM on upshift, scales downshift rev-match, and scales load by final drive', () => {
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

    const sharpDownshift = computeGearShiftRpm({
      currentRpm: 4200,
      idleRpm: 900,
      maxRpm: 7500,
      prevGear: 3,
      nextGear: 2,
      maxGears: 6,
      isEv: false,
      revMatchStrength: 1.08,
    });
    const softDownshift = computeGearShiftRpm({
      currentRpm: 4200,
      idleRpm: 900,
      maxRpm: 7500,
      prevGear: 3,
      nextGear: 2,
      maxGears: 6,
      isEv: false,
      revMatchStrength: 0.72,
    });
    expect(sharpDownshift).toBeGreaterThan(softDownshift);

    const shortFd = getIceGearboxBehavior('Manual', 'Monodisco Orgânica', 5.0);
    const longFd = getIceGearboxBehavior('Manual', 'Monodisco Orgânica', 2.0);
    expect(shortFd.finalDriveLoadFactor).toBeCloseTo(3.73 / 5.0, 4);
    expect(longFd.finalDriveLoadFactor).toBeCloseTo(3.73 / 2.0, 4);
    expect(getGearLoadMultiplier(3, 6, false, shortFd)).toBeLessThan(
      getGearLoadMultiplier(3, 6, false, longFd)
    );
    expect(getOutputDriveScale(6, 6, false, longFd.finalDriveLoadFactor)).toBeGreaterThan(
      getOutputDriveScale(1, 6, false, shortFd.finalDriveLoadFactor)
    );
    expect(formatGearLabel(0, 6)).toBe('N');
    expect(formatGearLabel(3, 6)).toBe('3 / 6');
    expect(formatGearLabel(1, 1, true)).toBe('D');
  });
});
