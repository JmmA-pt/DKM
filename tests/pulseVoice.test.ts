import { describe, expect, it } from 'vitest';
import { buildPulseLoop, pulseRecipe, vtecRecipe } from '../src/audio/pulseVoice';

const SR = 12000;

function level(x: Float32Array, hz: number): number {
  let re = 0;
  let im = 0;
  x.forEach((v, i) => {
    re += v * Math.cos((2 * Math.PI * hz * i) / SR);
    im += v * Math.sin((2 * Math.PI * hz * i) / SR);
  });
  return Math.hypot(re, im);
}

describe('buildPulseLoop', () => {
  it.each([10, 12])('fires a V%i at the right pitch, with a quieter half order', (cylinders) => {
    const loop = buildPulseLoop(pulseRecipe('V', cylinders, false)!, SR);
    const firing = (3000 * cylinders) / 120;
    expect(loop.length / SR).toBeCloseTo(96 * 0.04);
    expect(loop.every(Number.isFinite)).toBe(true);
    const half = level(loop, firing / 2) / level(loop, firing);
    expect(half).toBeGreaterThan(0.2);
    expect(half).toBeLessThan(0.9);
    expect(level(loop, firing)).toBeGreaterThan(20 * level(loop, firing * 0.77));
  });

  it('gives the American V8 a much stronger burble than the European one', () => {
    const burble = (sound: 'Europeu' | 'Americano') => {
      const loop = buildPulseLoop(pulseRecipe('V', 8, false, sound)!, SR);
      return level(loop, 75) / level(loop, 200); // orders 1.5 and 4 at 3000 rpm
    };
    expect(burble('Americano')).toBeGreaterThan(3 * burble('Europeu'));
  });
});

describe('four-rotor sound', () => {
  it('fires four times a turn, with the uneven beat of each turn and nothing slower', () => {
    const loop = buildPulseLoop(pulseRecipe('WANKEL', 4, false)!, SR);
    const firing = level(loop, 200); // 3000 rpm
    expect(loop.every(Number.isFinite)).toBe(true);
    expect(level(loop, 50) / firing).toBeGreaterThan(0.05);
    expect(level(loop, 50) / firing).toBeLessThan(0.5);
    expect(level(loop, 25) / firing).toBeLessThan(0.02); // half orders are for 4-stroke engines
  });

  it('gives four-rotor a distinct recipe from two-rotor', () => {
    expect(pulseRecipe('WANKEL', 2, false)).not.toBeNull();
    expect(pulseRecipe('WANKEL', 2, false)).not.toBe(pulseRecipe('WANKEL', 4, false));
  });
});

describe('brap of a ported rotary', () => {
  it('beats once every three turns on two rotors, only in the brap loop', () => {
    const recipe = pulseRecipe('WANKEL', 2, false);
    const beat = (brap: boolean) => {
      const loop = buildPulseLoop(recipe, SR, brap);
      return level(loop.map((v) => v * v), 50 / 3) / level(loop.map((v) => v * v), 0); // 3000 rpm
    };
    expect(beat(true)).toBeGreaterThan(0.3);
    expect(beat(false)).toBeLessThan(0.05);
  });

  it('only exists for the two and four-rotor engines', () => {
    expect(pulseRecipe('WANKEL', 4, false).brap).toBeDefined();
    expect(pulseRecipe('WANKEL', 3, false).brap).toBeUndefined();
    expect(pulseRecipe('I', 4, false).brap).toBeUndefined();
  });
});

describe('VTEC sound', () => {
  it('keeps the engine as it was on the low cams and is rougher on the high ones', () => {
    const plain = pulseRecipe('I', 4, false);
    const vtec = vtecRecipe(plain);
    expect(vtecRecipe(plain)).toBe(vtec);
    expect(plain.highCam).toBeUndefined();
    expect(buildPulseLoop(vtec, SR)).toEqual(buildPulseLoop(plain, SR));
    const rough = (loop: Float32Array) => level(loop, 50) / level(loop, 100); // once per turn / firing
    const high = buildPulseLoop({ ...vtec, ...vtec.highCam!.loop }, SR);
    expect(rough(high)).toBeGreaterThan(3 * rough(buildPulseLoop(vtec, SR)));
  });
});

describe('pulseRecipe', () => {
  it('covers all engine types and keeps the same object for the same engine', () => {
    expect(pulseRecipe('V', 12, false)).toBe(pulseRecipe('V', 12, false));
    expect(pulseRecipe('V', 8, false)).toBe(pulseRecipe('V', 8, false, 'Europeu'));
    expect(pulseRecipe('V', 8, true)).not.toBeNull();
    expect(pulseRecipe('V', 6, false)).toBe(pulseRecipe('V', 6, false));
    expect(pulseRecipe('I', 4, false)).toBe(pulseRecipe('I', 4, false));
    expect(pulseRecipe('I', 5, false)).not.toBe(pulseRecipe('I', 4, false));
    expect(pulseRecipe('VR', 6, false)).not.toBe(pulseRecipe('I', 6, false));
    expect(pulseRecipe('BOXER', 4, false)).toBe(pulseRecipe('BOXER', 4, false));
    expect(pulseRecipe('B', 4, false)).toBe(pulseRecipe('BOXER', 4, false));
    expect(pulseRecipe('W', 12, false)).not.toBe(pulseRecipe('V', 12, false));
  });
});
