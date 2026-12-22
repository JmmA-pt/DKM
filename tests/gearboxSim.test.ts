import { describe, expect, it } from 'vitest';
import {
  areGearRatiosDefault,
  clampGearRatio,
  computeGearShiftRpm,
  evaluateAutoShiftDecision,
  findInvertedGearRatios,
  formatGearLabel,
  getDefaultGearRatios,
  getEvGearboxBehavior,
  getEvMaxGears,
  getGearLoadMultiplier,
  getRevUpLimit,
  getRevUpLoad,
  getGearRatio,
  getIceGearboxBehavior,
  getIceMaxGears,
  getOutputDriveScale,
  resolveClutchForGearbox,
  resolveGearRatios,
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

  it('produces realistic wide-ratio progression in [1.00, 5.00] with larger lower-gear spacing', () => {
    const ratios6 = getDefaultGearRatios(6, false);
    expect(ratios6).toHaveLength(6);
    for (const r of ratios6) {
      expect(r).toBeGreaterThanOrEqual(1.0);
      expect(r).toBeLessThanOrEqual(5.0);
    }
    const [r1, r2, r3, , r5, r6] = ratios6;
    expect(r1).toBeGreaterThan(r2);
    expect(r2).toBeGreaterThan(r3);
    expect(r5).toBeGreaterThan(r6);
    expect(r6).toBe(1.0);
    expect(r2 / r1).toBeLessThan(r6 / r5);
    expect(getGearRatio(0, 6, false)).toBe(0);

    expect(getGearRatio(1, 2, true)).toBeGreaterThan(2.0);
    expect(getGearRatio(2, 2, true)).toBe(1.0);
  });

  it('clamps and applies custom per-gear ratios in [0.40, 5.00]', () => {
    expect(clampGearRatio(0.2)).toBe(0.4);
    expect(clampGearRatio(0.4)).toBe(0.4);
    expect(clampGearRatio(6.5)).toBe(5.0);
    const custom = resolveGearRatios(4, [5.8, 3.1, 0.2, 0.55], false);
    expect(custom).toEqual([5.0, 3.1, 0.4, 0.55]);

    const shortFirstShift = computeGearShiftRpm({
      currentRpm: 7000,
      idleRpm: 900,
      maxRpm: 7500,
      prevGear: 1,
      nextGear: 2,
      maxGears: 4,
      customRatios: [5.0, 2.0, 1.4, 1.0],
    });
    expect(shortFirstShift).toBeCloseTo(2800, 0);

    const shortGearLoad = getGearLoadMultiplier(1, 4, false, undefined, [5.0, 2.5, 1.5, 1.0]);
    const tallGearLoad = getGearLoadMultiplier(1, 4, false, undefined, [1.2, 1.1, 1.05, 1.0]);
    expect(shortGearLoad).toBeLessThan(tallGearLoad);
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

  it('supports Multi-Embraiagem gearbox and Multi-Discos / Multi-Embraiagem clutches (3-6)', () => {
    const manual = getIceGearboxBehavior('Manual', 'Monodisco Orgânica', 3.73);
    const multiDisc = getIceGearboxBehavior('Manual', 'Multi-Discos', 3.73);
    const multiClutch3 = getIceGearboxBehavior('Multi-Embraiagem', 'Multi-Embraiagem', 3.73, 3);
    const multiClutch6 = getIceGearboxBehavior('Multi-Embraiagem', 'Multi-Embraiagem', 3.73, 6);

    expect(multiDisc.shiftCutMs).toBeLessThan(manual.shiftCutMs);
    expect(multiDisc.inertiaScale).toBeLessThan(manual.inertiaScale);
    expect(multiClutch3.shiftCutMs).toBeLessThan(multiDisc.shiftCutMs);
    expect(multiClutch6.shiftCutMs).toBeLessThan(multiClutch3.shiftCutMs);
    expect(multiClutch3.autoShiftMode).toBe('redline');
    expect(multiClutch3.revMatchStrength).toBeGreaterThan(manual.revMatchStrength);
  });

  it('locks clutch pairing for E-CVT/DCT/Automatic and ignores friction clutch mods in E-CVT', () => {
    const ecvtBase = getIceGearboxBehavior('E-CVT', 'Monodisco Orgânica', 3.73);
    const ecvtCarbon = getIceGearboxBehavior('E-CVT', 'Carbono Multi-Disco', 3.73);
    const ecvtMulti = getIceGearboxBehavior('E-CVT', 'Multi-Embraiagem', 3.73, 6);
    expect(ecvtCarbon).toEqual(ecvtBase);
    expect(ecvtMulti).toEqual(ecvtBase);
    expect(ecvtBase.shiftCutMs).toBe(0);
    expect(ecvtBase.isContinuous).toBe(true);

    expect(resolveClutchForGearbox('E-CVT', 'Cerâmica Racing').locked).toBe(true);
    expect(resolveClutchForGearbox('E-CVT', 'Cerâmica Racing').clutchType).toBe(
      'Sem Embraiagem (E-CVT)'
    );
    expect(resolveClutchForGearbox('DCT', 'Monodisco Orgânica')).toMatchObject({
      clutchType: 'Dupla Embraiagem',
      locked: true,
    });
    expect(resolveClutchForGearbox('Automática', 'Cerâmica Racing')).toMatchObject({
      clutchType: 'Conversor de Binário',
      locked: true,
    });
    expect(resolveClutchForGearbox('Multi-Embraiagem', 'Monodisco Orgânica')).toMatchObject({
      clutchType: 'Multi-Embraiagem',
      locked: true,
    });
    expect(resolveClutchForGearbox('Manual', 'Cerâmica Racing')).toMatchObject({
      clutchType: 'Cerâmica Racing',
      locked: false,
    });
    expect(resolveClutchForGearbox('Manual', 'Conversor de Binário')).toMatchObject({
      clutchType: 'Monodisco Orgânica',
      locked: false,
    });
  });

  it('detects inverted gear ratios and default ratio state', () => {
    const def6 = getDefaultGearRatios(6, false);
    expect(areGearRatiosDefault(def6, 6, false)).toBe(true);
    expect(findInvertedGearRatios(def6)).toEqual([]);

    const inverted = [3.8, 2.05, 2.45, 1.4, 1.0];
    expect(areGearRatiosDefault(inverted, 5, false)).toBe(false);
    expect(findInvertedGearRatios(inverted)).toEqual([{ lowerGear: 2, higherGear: 3 }]);
  });

  it('supports AMT as an advanced automated transmission with friction clutches', () => {
    const autoConv = getIceGearboxBehavior('Automática', 'Conversor de Binário', 3.73);
    const amt = getIceGearboxBehavior('AMT', 'Cerâmica Racing', 3.73);

    expect(amt.shiftStyle).toBe('amt');
    expect(amt.autoShiftMode).toBe('full');
    expect(amt.shiftCutMs).toBeLessThan(autoConv.shiftCutMs);
    expect(amt.torqueConverterSlip).toBeLessThan(autoConv.torqueConverterSlip);
    expect(amt.revMatchStrength).toBeGreaterThan(autoConv.revMatchStrength);
    expect(amt.inertiaScale).toBeLessThan(autoConv.inertiaScale);

    expect(resolveClutchForGearbox('AMT', 'Cerâmica Racing')).toMatchObject({
      clutchType: 'Cerâmica Racing',
      locked: false,
    });
    expect(resolveClutchForGearbox('AMT', 'Conversor de Binário')).toMatchObject({
      clutchType: 'Monodisco Orgânica',
      locked: false,
    });

    // AMT should upshift smoothly at partial throttle (50%), not get stuck in 1st gear
    expect(
      evaluateAutoShiftDecision({
        currentRpm: 4300,
        idleRpm: 950,
        maxRpm: 7500,
        currentGear: 1,
        maxGears: 6,
        throttleFrac: 0.5,
        autoShiftMode: amt.autoShiftMode,
        msSinceLastManualShift: 2000,
        msSinceLastAutoShift: 1000,
      })
    ).toBe(1);

    // After upshifting at 85% throttle, RPM stays above downshift threshold (no ping-pong)
    const shifted = computeGearShiftRpm({
      currentRpm: 6000,
      idleRpm: 950,
      maxRpm: 7500,
      prevGear: 1,
      nextGear: 2,
      maxGears: 6,
      revMatchStrength: amt.revMatchStrength,
    });
    expect(
      evaluateAutoShiftDecision({
        currentRpm: shifted,
        idleRpm: 950,
        maxRpm: 7500,
        currentGear: 2,
        maxGears: 6,
        throttleFrac: 0.85,
        autoShiftMode: amt.autoShiftMode,
        msSinceLastManualShift: 2000,
        msSinceLastAutoShift: 800,
      })
    ).toBe(0);
  });

  it('lets the engine rev up much faster in neutral than in first gear', () => {
    const load = (gear: number) => getRevUpLoad(gear, getGearLoadMultiplier(gear, 6));
    expect(load(0)).toBeLessThan(load(1) * 0.2);
    expect(getRevUpLoad(3, 1.2)).toBe(1.2);
    expect(19000 / getRevUpLimit(0, 19000, 22000)).toBeLessThan(0.2); // seconds to the limit
    expect(getRevUpLimit(1, 19000, 22000)).toBe(22000);
  });
});
