import { describe, expect, it } from 'vitest';
import { JET_I18N } from '../src/i18n/jet';
import {
  canJetEngineUseAfterburner,
  clampJetConfig,
  computeJetDyno,
  getDefaultJetConfig,
  JET_ENGINE_TYPE_ORDER,
  JET_ENGINE_TYPE_SPECS,
  matchesAfterBurnPhrase,
} from '../src/physics/jetPhysics';

describe('jetPhysics', () => {
  it('orders jet engine types chronologically from 1939 to 2020', () => {
    const years = JET_ENGINE_TYPE_ORDER.map((id) => {
      const m = JET_ENGINE_TYPE_SPECS[id].era.match(/\d{4}/);
      return m ? parseInt(m[0], 10) : 0;
    });
    expect(years[0]).toBe(1939);
    expect(years[years.length - 1]).toBe(2020);
    for (let i = 1; i < years.length; i++) {
      expect(years[i]).toBeGreaterThanOrEqual(years[i - 1]);
    }
  });

  it('computes valid thrust curves and station S0->S9 profiles for all 10 jet types (1939-2020)', () => {
    expect(JET_ENGINE_TYPE_ORDER.length).toBe(10);
    for (const typeId of JET_ENGINE_TYPE_ORDER) {
      const cfg = getDefaultJetConfig(typeId);
      expect(cfg.fan_diam_mm).toBeLessThanOrEqual(2000);
      expect(cfg.compressor_stages).toBeLessThanOrEqual(6);
      expect(cfg.turbine_stages).toBeLessThanOrEqual(6);
      expect(cfg.opr).toBeLessThanOrEqual(1000);
      expect(cfg.fuel_flow_pct).toBeLessThanOrEqual(150);

      const res = computeJetDyno(cfg);
      expect(res.warningKeys).toEqual([]);
      expect(res.dynoPoints.length).toBeGreaterThan(10);
      expect(res.peakPowerKw).toBeGreaterThan(0);
      expect(res.peakTorqueNm).toBeGreaterThan(0);
      for (const pt of res.dynoPoints) {
        if (pt.rpm > 80) {
          const quantTolT = (9550 * 0.55) / pt.rpm + 0.6;
          const quantTolP = (pt.rpm * 0.55) / 9550 + 0.6;
          expect(Math.abs(pt.torqueNm - (9550 * pt.powerKw) / pt.rpm)).toBeLessThanOrEqual(quantTolT);
          expect(Math.abs(pt.powerKw - (pt.torqueNm * pt.rpm) / 9550)).toBeLessThanOrEqual(quantTolP);
        }
      }
      expect(res.dryThrustKn).toBeGreaterThan(0);
      expect(res.wetThrustKn).toBeGreaterThanOrEqual(res.dryThrustKn);
      expect(res.tsfcGkns).toBeGreaterThan(0);
      expect(res.egtC).toBeGreaterThan(300);
      expect(res.stations.length).toBe(7);
      expect(JET_I18N.pt.types[typeId].name.length).toBeGreaterThan(0);
      expect(JET_I18N.en.types[typeId].name.length).toBeGreaterThan(0);
    }
  });

  it('increases wet thrust, EGT, and TSFC when afterburner is engaged', () => {
    const base = getDefaultJetConfig('turbofan_low');
    const dry = computeJetDyno({ ...base, afterburner: 'Desligado' });
    const wet = computeJetDyno({ ...base, afterburner: 'Pós-Combustor Máx.' });

    expect(wet.wetThrustKn).toBeGreaterThan(dry.dryThrustKn * 1.4);
    expect(wet.egtC).toBeGreaterThan(dry.egtC);
    expect(wet.tsfcGkns).toBeGreaterThan(dry.tsfcGkns);
  });

  it('lowers TSFC with higher bypass ratio (BPR) and OPR', () => {
    const base = getDefaultJetConfig('turbofan_geared');
    const lowEff = computeJetDyno({
      ...base,
      bpr: 0.4,
      opr: 12,
      afterburner: 'Desligado',
    });
    const highEff = computeJetDyno({
      ...base,
      bpr: 10.0,
      opr: 200,
      afterburner: 'Desligado',
    });

    expect(highEff.tsfcGkns).toBeLessThan(lowEff.tsfcGkns);
  });

  it('supports Ramjet, Propfan, Turboprop, and Scramjet cycles with distinct velocities', () => {
    const tp = computeJetDyno(getDefaultJetConfig('turboprop'));
    const ram = computeJetDyno(getDefaultJetConfig('ramjet'));
    const scram = computeJetDyno(getDefaultJetConfig('scramjet'));

    expect(tp.exhaustVelMs).toBeLessThan(ram.exhaustVelMs);
    expect(scram.exhaustVelMs).toBeGreaterThan(ram.exhaustVelMs);
    expect(scram.exhaustMach).toBeGreaterThan(2.5);
  });

  it('raises overtemp, surge, and prop-afterburner warnings when limits are exceeded', () => {
    const tp = getDefaultJetConfig('turboprop');
    const res = computeJetDyno({
      ...tp,
      blade_material: 'Liga de Titânio',
      tit_c: 1700,
      compressor_stages: 2,
      opr: 400,
      afterburner: 'Pós-Combustor Padrão',
    });

    expect(res.warningKeys).toContain('warn_blade_overtemp');
    expect(res.warningKeys).toContain('warn_compressor_surge');
    expect(res.warningKeys).toContain('warn_turboprop_ab');
  });

  it('allows afterburner only on supported engines and blocks wet thrust on others', () => {
    expect(canJetEngineUseAfterburner(getDefaultJetConfig('turbofan_low'))).toBe(true);
    expect(canJetEngineUseAfterburner(getDefaultJetConfig('turbojet_axial'))).toBe(true);
    expect(canJetEngineUseAfterburner(getDefaultJetConfig('turboramjet'))).toBe(true);

    expect(canJetEngineUseAfterburner(getDefaultJetConfig('turbojet_centrifugal'))).toBe(false);
    expect(canJetEngineUseAfterburner(getDefaultJetConfig('turboprop'))).toBe(false);
    expect(canJetEngineUseAfterburner(getDefaultJetConfig('turbofan_high'))).toBe(false);
    expect(canJetEngineUseAfterburner(getDefaultJetConfig('propfan'))).toBe(false);
    expect(canJetEngineUseAfterburner(getDefaultJetConfig('turbofan_geared'))).toBe(false);

    const highBypass = getDefaultJetConfig('turbofan_high');
    const forcedAb = computeJetDyno({ ...highBypass, afterburner: 'Pós-Combustor Máx.' });
    expect(forcedAb.wetThrustKn).toBe(forcedAb.dryThrustKn);
    expect(forcedAb.warningKeys).toContain('warn_ab_unsupported');
  });

  it('clamps physical limits to max 2000mm diam, 1000 OPR, 150% fuel flow, 6 stages', () => {
    const clamped = clampJetConfig({
      engine_type: 'turbofan_geared',
      opr: 2500,
      fan_diam_mm: 3500,
      compressor_stages: 14,
      turbine_stages: 12,
      fuel_flow_pct: 250,
      max_rpm: 90000,
    });

    expect(clamped.opr).toBe(1000);
    expect(clamped.fan_diam_mm).toBe(2000);
    expect(clamped.compressor_stages).toBe(6);
    expect(clamped.turbine_stages).toBe(6);
    expect(clamped.fuel_flow_pct).toBe(150);
    expect(clamped.max_rpm).toBe(25000);
  });

  it('matches "after the burn" across casing and punctuation', () => {
    expect(matchesAfterBurnPhrase('after the burn')).toBe(true);
    expect(matchesAfterBurnPhrase('After The Burn!')).toBe(true);
    expect(matchesAfterBurnPhrase('jet engine after the burn mode')).toBe(true);
    expect(matchesAfterBurnPhrase('aftertheburn')).toBe(true);
    expect(matchesAfterBurnPhrase('like the old days')).toBe(false);
    expect(matchesAfterBurnPhrase('')).toBe(false);
  });
});
