import { describe, expect, it } from 'vitest';
import { STEAM_I18N } from '../src/i18n/steam';
import {
  clampSteamConfig,
  computeSteamDyno,
  getDefaultSteamConfig,
  matchesOldDaysPhrase,
  STEAM_ENGINE_TYPE_ORDER,
  STEAM_ENGINE_TYPE_SPECS,
} from '../src/physics/steamPhysics';

describe('steamPhysics', () => {
  it('orders steam engine types chronologically by era start year', () => {
    const years = STEAM_ENGINE_TYPE_ORDER.map((id) => {
      const m = STEAM_ENGINE_TYPE_SPECS[id].era.match(/\d{4}/);
      return m ? parseInt(m[0], 10) : 0;
    });
    for (let i = 1; i < years.length; i++) {
      expect(years[i]).toBeGreaterThanOrEqual(years[i - 1]);
    }
  });
  it('computes valid dyno and P-V indicator loops for all 6 steam engine types', () => {
    for (const typeId of STEAM_ENGINE_TYPE_ORDER) {
      const cfg = getDefaultSteamConfig(typeId);
      const res = computeSteamDyno(cfg);

      expect(res.dynoPoints.length).toBeGreaterThan(10);
      expect(res.peakPowerKw).toBeGreaterThan(0);
      expect(res.peakTorqueNm).toBeGreaterThan(0);
      for (const pt of res.dynoPoints) {
        if (pt.rpm > 0 && pt.powerKw > 0.5) {
          expect(pt.powerKw).toBeCloseTo((pt.torqueNm * pt.rpm) / 9550, 0);
          const quantTol = (9550 * 0.055) / pt.rpm + 0.15;
          expect(Math.abs(pt.torqueNm - (9550 * pt.powerKw) / pt.rpm)).toBeLessThanOrEqual(quantTol);
        }
      }
      expect(res.mepBar).toBeGreaterThan(0);
      expect(res.thermalEffPct).toBeGreaterThan(2);
      expect(res.indicatorLoop.length).toBeGreaterThan(10);
      expect(STEAM_I18N.pt.types[typeId].name.length).toBeGreaterThan(0);
      expect(STEAM_I18N.en.types[typeId].name.length).toBeGreaterThan(0);
    }
  });

  it('increases power with higher boiler pressure and vacuum condenser', () => {
    const base = getDefaultSteamConfig('locomotive');
    const lowP = computeSteamDyno({ ...base, boiler_pressure_bar: 8, condenser: 'Atmosférico' });
    const highP = computeSteamDyno({
      ...base,
      boiler_pressure_bar: 20,
      condenser: 'Superfície (Vácuo)',
    });

    expect(highP.peakPowerKw).toBeGreaterThan(lowP.peakPowerKw);
    expect(highP.mepBar).toBeGreaterThan(lowP.mepBar);
    expect(highP.thermalEffPct).toBeGreaterThan(lowP.thermalEffPct);
  });

  it('doubles theoretical torque for double-acting vs single-acting cylinders', () => {
    const base = getDefaultSteamConfig('corliss');
    const single = computeSteamDyno({ ...base, acting: 'Simples Efeito' });
    const dbl = computeSteamDyno({ ...base, acting: 'Duplo Efeito' });

    expect(dbl.peakTorqueNm).toBeGreaterThan(single.peakTorqueNm * 1.8);
  });

  it('raises overpressure and beam overspeed warnings when limits are exceeded', () => {
    const beam = getDefaultSteamConfig('watt_beam');
    const clamped = clampSteamConfig({
      ...beam,
      boiler_type: 'Cornish',
      boiler_pressure_bar: 25,
      max_rpm: 85,
    });
    const res = computeSteamDyno(clamped);

    expect(res.warningKeys).toContain('warn_boiler_overpressure');
    expect(res.warningKeys).toContain('warn_beam_overspeed');
  });

  it('clamps bore and stroke to 1000 mm and max_rpm to 5000 RPM', () => {
    const clamped = clampSteamConfig({
      engine_type: 'turbine',
      bore_mm: 1600,
      stroke_mm: 1500,
      max_rpm: 8500,
    });
    expect(clamped.bore_mm).toBe(1000);
    expect(clamped.stroke_mm).toBe(1000);
    expect(clamped.max_rpm).toBe(5000);
  });

  it('matches "like the old days" across casing and punctuation', () => {
    expect(matchesOldDaysPhrase('like the old days')).toBe(true);
    expect(matchesOldDaysPhrase('Like The Old Days!')).toBe(true);
    expect(matchesOldDaysPhrase('abc like the old days')).toBe(true);
    expect(matchesOldDaysPhrase('liketheolddays')).toBe(true);
    expect(matchesOldDaysPhrase('freedom v8')).toBe(false);
    expect(matchesOldDaysPhrase('')).toBe(false);
  });
});
