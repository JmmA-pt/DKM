import { describe, expect, it } from 'vitest';
import {
  evaluateIceStartupStep,
  evaluateJetStartupStep,
  evaluateSteamStartupStep,
} from '../src/physics/engineStartup';

describe('engineStartup curves', () => {
  it('cranks ICE below 320 RPM before catching and flaring above idle', () => {
    const crank0 = evaluateIceStartupStep(40, {
      idleRpm: 950,
      maxRpm: 6500,
      cylinders: 4,
      isDiesel: false,
      isWankel: false,
    });
    expect(crank0.active).toBe(true);
    expect(crank0.phase).toBe('crank');
    expect(crank0.rpm).toBeLessThan(320);

    const flare = evaluateIceStartupStep(560, {
      idleRpm: 950,
      maxRpm: 6500,
      cylinders: 4,
      isDiesel: false,
      isWankel: false,
    });
    expect(flare.active).toBe(true);
    expect(flare.phase).toBe('flare');
    expect(flare.rpm).toBeGreaterThan(950);

    const done = evaluateIceStartupStep(900, {
      idleRpm: 950,
      maxRpm: 6500,
      cylinders: 4,
      isDiesel: false,
      isWankel: false,
    });
    expect(done.active).toBe(false);
    expect(done.phase).toBe('done');
  });

  it('spools jet starter before spiking EGT on combustor light-off', () => {
    const spool = evaluateJetStartupStep(200, {
      idleRpm: 3000,
      maxRpm: 14000,
      idleEgtC: 360,
      spools: 2,
    });
    expect(spool.active).toBe(true);
    expect(spool.phase).toBe('spool');
    expect(spool.targetEgtC).toBeLessThan(100);

    const lightoff = evaluateJetStartupStep(950, {
      idleRpm: 3000,
      maxRpm: 14000,
      idleEgtC: 360,
      spools: 2,
    });
    expect(lightoff.active).toBe(true);
    expect(lightoff.phase).toBe('lightoff');
    expect(lightoff.targetEgtC).toBeGreaterThan(360);
  });

  it('produces an initial steam purge surge and boiler pressure dip before settling', () => {
    const surge = evaluateSteamStartupStep(260, {
      idleRpm: 24,
      maxRpm: 280,
      boilerBar: 15.5,
      inertiaMult: 1.0,
    });
    expect(surge.active).toBe(true);
    expect(surge.targetRpm).toBeGreaterThan(24);
    expect(surge.pressureDipBar).toBeGreaterThan(0);

    const done = evaluateSteamStartupStep(1000, {
      idleRpm: 24,
      maxRpm: 280,
      boilerBar: 15.5,
      inertiaMult: 1.0,
    });
    expect(done.active).toBe(false);
    expect(done.pressureDipBar).toBe(0);
  });
});
