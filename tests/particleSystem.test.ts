import { describe, expect, it } from 'vitest';
import {
  explodeTips,
  type ExhaustSimInput,
  ExhaustParticleSystem,
  PARTICLE_FLOATS,
  PARTICLE_KIND_FLAME,
  PARTICLE_KIND_SMOKE,
} from '../src/graphics/particleSystem';

describe('ExhaustParticleSystem', () => {
  const tip = { x: 1.5, y: 0.2, z: 0.0, dx: 1, dy: 0, dz: 0, r: 0.06, hot: true };

  it('emits continuous smoke particles that drift, rise, and age out', () => {
    const sys = new ExhaustParticleSystem(128);
    for (let i = 0; i < 20; i++) {
      sys.updateExhaust({
        dt: 0.03,
        isOn: true,
        rpmRatio: 0.55,
        throttle01: 0.6,
        fuel: 'Diesel',
        tips: [tip],
      });
    }
    const packed = sys.pack();
    expect(packed.smokeCount).toBeGreaterThan(4);
    expect(packed.additiveCount).toBe(0);
    // Smoke kind = 0 and drifted forward along +X
    expect(packed.smokeData[9]).toBe(PARTICLE_KIND_SMOKE);
    expect(packed.smokeData[0]).toBeGreaterThan(tip.x);

    // Turning engine off lets all particles dissipate to 0
    for (let i = 0; i < 120; i++) {
      sys.updateExhaust({
        dt: 0.04,
        isOn: false,
        rpmRatio: 0,
        throttle01: 0,
        fuel: 'Diesel',
        tips: [tip],
      });
    }
    expect(sys.getActiveCount()).toBe(0);
  });

  it('triggers backfire flames and sparks on sharp throttle lift-off at high RPM', () => {
    const sys = new ExhaustParticleSystem(128);
    // Build load at high throttle
    sys.updateExhaust({
      dt: 0.02,
      isOn: true,
      rpmRatio: 0.78,
      throttle01: 0.9,
      gear: 2,
      fuel: 'Gasolina 98',
      muffler: 'Sem Silenciador',
      tips: [tip],
    });
    // Sharp lift-off -> backfire pop!
    sys.updateExhaust({
      dt: 0.02,
      isOn: true,
      rpmRatio: 0.76,
      throttle01: 0.0,
      gear: 2,
      fuel: 'Gasolina 98',
      muffler: 'Sem Silenciador',
      tips: [tip],
    });
    expect(sys.isBackfiring()).toBe(true);
    const packed = sys.pack();
    expect(packed.additiveCount).toBeGreaterThan(3);
    expect(packed.smokeCount).toBeGreaterThan(0);
    expect(packed.additiveData[9]).toBe(PARTICLE_KIND_FLAME);
    expect(packed.additiveData.length).toBeGreaterThanOrEqual(packed.additiveCount * PARTICLE_FLOATS);
  });

  // Flames and sparks of a gear change at high rpm
  const shift = (input: Partial<ExhaustSimInput>) => {
    const sys = new ExhaustParticleSystem(128);
    const run = { dt: 0.02, isOn: true, rpmRatio: 0.7, throttle01: 1, fuel: 'Gasolina 98', tips: [tip], ...input };
    sys.updateExhaust({ ...run, gear: 1 });
    // The revs drop with the shift
    sys.updateExhaust({ ...run, gear: 2, rpmRatio: 0.38 });
    sys.updateExhaust({ ...run, gear: 2, rpmRatio: 0.38 }); // flames fade in
    return sys.pack().additiveCount;
  };

  it('backfires on a gear change, harder through a freer muffler', () => {
    const oem = shift({ muffler: 'OEM Câmara' });
    expect(oem).toBeGreaterThan(0);
    expect(shift({ muffler: 'Sem Silenciador' })).toBeGreaterThan(oem);
    expect(shift({ muffler: 'Sem Silenciador', fuel: 'Diesel' })).toBe(0);
  });

  it('smokes white on E85, as the garage names it', () => {
    const red = (fuel: string) => {
      const sys = new ExhaustParticleSystem(64);
      for (let i = 0; i < 15; i++) {
        sys.updateExhaust({ dt: 0.03, isOn: true, rpmRatio: 0.4, throttle01: 0.2, fuel, tips: [tip] });
      }
      return sys.pack().smokeData[4];
    };
    expect(red('Etanol (E85)')).toBeGreaterThan(red('Gasolina 98'));
  });

  it('moves the tips along with the exploded exhaust', () => {
    const apart = { ...tip, explode: [0, 1, -2] };
    expect(explodeTips([apart], 0)[0]).toBe(apart);
    expect(explodeTips([apart], 0.5)[0]).toMatchObject({ x: 1.5, y: 0.7, z: -1 });
  });

  it('emits buoyant white steam clouds in updateSteam', () => {
    const sys = new ExhaustParticleSystem(96);
    for (let i = 0; i < 15; i++) {
      sys.updateSteam({
        dt: 0.03,
        isOn: true,
        rpmRatio: 0.5,
        throttle01: 0.5,
        pressureBar: 30,
        condenserScale: 1.0,
        origin: [0, 1.0, 0],
      });
    }
    const packed = sys.pack();
    expect(packed.smokeCount).toBeGreaterThan(2);
    // Steam rises above origin Y=1.0
    expect(packed.smokeData[1]).toBeGreaterThan(1.0);
  });
});
