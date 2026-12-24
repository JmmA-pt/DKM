import { describe, expect, it } from 'vitest';
import { besidePanelInset, insetFraming } from '../src/graphics/viewInset';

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

describe('besidePanelInset', () => {
  it('goes to the left of a tall narrow panel and above a low wide one', () => {
    expect(besidePanelInset({ left: 360, bottom: 655 }, 117, 323, 1916, 911)).toEqual({ left: 360, right: 323, bottom: 117 });
    expect(besidePanelInset({ left: 360, bottom: 242 }, 117, 834, 1916, 911)).toEqual({ left: 360, right: 0, bottom: 242 });
  });

  it('keeps clear of the dock when no panel is open, and of nothing in clear view', () => {
    expect(besidePanelInset({ left: 56, bottom: 0 }, 117, 0, 1916, 911)).toEqual({ left: 56, right: 0, bottom: 117 });
    expect(besidePanelInset({ left: 0, bottom: 0 }, 117, 0, 1916, 911)).toEqual({ left: 0, right: 0, bottom: 0 });
  });
});
