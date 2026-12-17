import { describe, expect, it } from 'vitest';
import {
  computeFiringSchedule,
  computeIceAcousticTuning,
} from '../src/audio/firingSchedule';

describe('audio firing schedule & acoustic tuning', () => {
  it('computes 4-stroke inline-4 firing schedule on bank 0 over 2 crank revolutions', () => {
    const res = computeFiringSchedule({
      formato: 'I',
      cilindros: 4,
      ciclo: '4T',
    });
    expect(res.cycleRevs).toBe(2);
    expect(res.firingPhases).toEqual([0, 0.25, 0.5, 0.75]);
    expect(res.bankIds).toEqual([0, 0, 0, 0]);
  });

  it('produces uneven crossplane dual-bank intervals for 90-degree V8', () => {
    const xPipe = computeFiringSchedule({
      formato: 'V',
      cilindros: 8,
      ciclo: '4T',
      v_angle: '90°',
      exhaust_junction: 'X-Pipe',
    });
    const dual = computeFiringSchedule({
      formato: 'V',
      cilindros: 8,
      ciclo: '4T',
      v_angle: '90°',
      exhaust_junction: 'Duplo Independente',
    });

    expect(xPipe.firingPhases.length).toBe(8);
    expect(new Set(xPipe.bankIds)).toEqual(new Set([0, 1]));
    expect(dual.crankUnevenness).toBeGreaterThan(0.1);
    expect(dual.bankDelayMs).toBeGreaterThan(xPipe.bankDelayMs);
  });

  it('models 10-cylinder V10 firing schedule and unequal-length Boxer offset', () => {
    const v10 = computeFiringSchedule({
      formato: 'V',
      cilindros: 10,
      ciclo: '4T',
      v_angle: '72°',
    });
    const boxer = computeFiringSchedule({
      formato: 'B',
      cilindros: 4,
      ciclo: '4T',
    });
    const wankel = computeFiringSchedule({
      formato: 'WANKEL',
      cilindros: 2,
      ciclo: '4T',
    });

    expect(v10.firingPhases.length).toBe(10);
    expect(boxer.bankDelayMs).toBeGreaterThan(3.0);
    expect(wankel.cycleRevs).toBe(1);
    expect(wankel.firingPhases.length).toBe(2);
  });

  it('scales intake, valvetrain, gear whine, and exhaust pipe tuning from IceConfig fields', () => {
    const stock = computeIceAcousticTuning({
      cilindros: 4,
      bore: 86,
      stroke: 86,
      exhaust_type: 'OEM Catalisador',
      intake_type: 'Plenum OEM',
      gearbox_type: 'Manual',
      camshaft: 'Street OEM',
    });
    const trackBuild = computeIceAcousticTuning({
      cilindros: 10,
      bore: 98,
      stroke: 52,
      exhaust_type: 'Inconel 4-1',
      intake_type: 'ITB Cornetas',
      intake_material: 'Fibra de Carbono',
      valve_type: 'Desmodrómico',
      gearbox_type: 'Dogbox',
      clutch_type: 'Multi-Disco Carbono',
      camshaft: 'Race Alta Rotação',
    });

    expect(trackBuild.intakeGainMult).toBeGreaterThan(stock.intakeGainMult);
    expect(trackBuild.valvetrainGain).toBeGreaterThan(stock.valvetrainGain);
    expect(trackBuild.gearWhineGain).toBeGreaterThan(0.05);
    expect(trackBuild.clutchChatterGain).toBeGreaterThan(0);
    expect(trackBuild.strokeToneScale).toBeGreaterThan(stock.strokeToneScale);
    expect(trackBuild.pipeFeedback).toBeGreaterThan(stock.pipeFeedback);
    expect(trackBuild.lopeIntensity).toBeGreaterThan(stock.lopeIntensity);
  });
});
