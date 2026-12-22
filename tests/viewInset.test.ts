import { describe, expect, it } from 'vitest';
import { insetFraming } from '../src/graphics/viewInset';

const NONE = { left: 0, right: 0, bottom: 0 };

describe('insetFraming', () => {
  it('changes nothing on a wide canvas that is not covered', () => {
    expect(insetFraming(NONE, 1440, 900)).toEqual({ x: 0, y: 0, distance: 1 });
  });

  it('moves back on an upright screen, where the scene is wider than the canvas', () => {
    expect(insetFraming(NONE, 375, 812).distance).toBeCloseTo((1.35 * 0.75) / (375 / 812));
  });

  it('puts the scene in the centre of the free area', () => {
    const left = insetFraming({ ...NONE, left: 300 }, 1440, 900);
    // centre of 300..1440 is 870 px, in clip units (870 / 1440) * 2 - 1
    expect(left.x).toBeCloseTo((870 / 1440) * 2 - 1);
    expect(left.y).toBe(0);
    expect(insetFraming({ ...NONE, right: 300 }, 1440, 900).x).toBeCloseTo(-left.x);
    expect(insetFraming({ ...NONE, bottom: 200 }, 375, 800).y).toBeCloseTo(0.25);
  });

  it('only moves back when the free area is too small', () => {
    expect(insetFraming({ ...NONE, left: 56 }, 1440, 900).distance).toBe(1);
    expect(insetFraming({ ...NONE, left: 300 }, 1024, 768).distance).toBeGreaterThan(1);
    expect(insetFraming({ ...NONE, bottom: 450 }, 1440, 900).distance).toBeCloseTo(2);
  });

  it('survives a canvas without size and an inset larger than the canvas', () => {
    expect(insetFraming({ ...NONE, left: 300 }, 0, 0)).toEqual({ x: 0, y: 0, distance: 1 });
    const f = insetFraming({ left: 900, right: 0, bottom: 900 }, 375, 800);
    expect(Number.isFinite(f.distance) && f.distance > 0 && f.distance <= 20).toBe(true);
  });
});
