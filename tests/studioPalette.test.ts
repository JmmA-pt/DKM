import { describe, expect, it } from 'vitest';
import {
  computeGaragePalette,
  DEFAULT_GARAGE_RGB,
  hexToRgbVec3,
} from '../src/state/appState';

describe('studio garage palette & standard grey color', () => {
  it('sets the default garage color to a balanced neutral grey', () => {
    const rgb = hexToRgbVec3(DEFAULT_GARAGE_RGB);
    expect(rgb).not.toBeNull();
    const [r, g, b] = rgb!;
    // Neutral grey means channels stay closely balanced (not navy blue #1e293b)
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.06);
    expect(r).toBeGreaterThan(0.38);
    expect(r).toBeLessThan(0.60);
  });

  it('produces visible neutral grey wall tiles by default and matches picking DEFAULT_GARAGE_RGB', () => {
    const std = computeGaragePalette(null, [0.95, 0.42, 0.16, 1.0]);
    const fromDefaultHex = computeGaragePalette(hexToRgbVec3(DEFAULT_GARAGE_RGB));

    // Standard uncustomized walls are distinctly grey (~0.18..0.24) and neutral across R/G/B
    for (const tile of [std.tileA, std.tileB, std.tileC]) {
      expect(tile[0]).toBeGreaterThan(0.16);
      expect(Math.max(tile[0], tile[1], tile[2]) - Math.min(tile[0], tile[1], tile[2])).toBeLessThan(
        0.025
      );
    }

    // Explicit default grey hex matches standard grey closely for seamless transitions
    expect(fromDefaultHex.tileA[0]).toBeCloseTo(std.tileA[0], 2);
    expect(fromDefaultHex.tileB[1]).toBeCloseTo(std.tileB[1], 2);
    expect(fromDefaultHex.tileC[2]).toBeCloseTo(std.tileC[2], 2);
  });

  it('clearly shifts wall, strip, grout, and floor tints when custom colors are chosen', () => {
    const red = computeGaragePalette(hexToRgbVec3('#dc2626'));
    const blue = computeGaragePalette(hexToRgbVec3('#2563eb'));

    expect(red.tileB[0]).toBeGreaterThan(red.tileB[2] + 0.22);
    expect(blue.tileB[2]).toBeGreaterThan(blue.tileB[0] + 0.22);
    expect(red.wallStrip[0]).toBeGreaterThan(red.wallStrip[2] + 0.4);
    expect(blue.accent[2]).toBeGreaterThan(0.85);
    expect(red.floor[0]).toBeGreaterThan(blue.floor[0]);
  });
});

