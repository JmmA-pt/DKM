import { describe, expect, it } from 'vitest';
import { chainPath, chainPins, chainStep } from '../src/graphics/timingChain';

// A square drive around the crank, walked both ways round
const square = [[0, 1, -1], [0, 1, 1], [0, -1, 1], [0, -1, -1], [0, 1, -1]];

describe('timing chain', () => {
  it.each([
    ['one way', square],
    ['the other way', [...square].reverse()],
  ])('turns with the crank when its path is written %s', (_, points) => {
    const path = chainPath(points);
    const [[y0, z0]] = chainPins(path, 16, 0.25);
    const [[y1, z1]] = chainPins(path, 16, 0.35);
    expect(y0 * z1 - y1 * z0).toBeGreaterThan(0); // from +Y towards +Z, like the crank
  });

  it('keeps its links evenly spaced and closes on itself', () => {
    const path = chainPath(square);
    const pins = chainPins(path, 16, 0);
    pins.forEach(([y, z], i) => {
      const [y1, z1] = pins[(i + 1) % 16];
      expect(Math.hypot(y1 - y, z1 - z)).toBeCloseTo(0.5, 6);
    });
    chainPins(path, 16, 8 * 3).forEach((p, i) => p.forEach((v, k) => expect(v).toBeCloseTo(pins[i][k], 6)));
  });

  it('follows the crank exactly when slow and never looks reversed when fast', () => {
    expect(chainStep(0.005, 0.055)).toBe(0.005);
    let last = 0;
    for (let travel = 0; travel < 0.3; travel += 0.01) {
      const step = chainStep(travel, 0.055);
      expect(step).toBeGreaterThanOrEqual(last);
      expect(step).toBeLessThan(0.055 / 2);
      last = step;
    }
  });
});
