import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FPS_CAP,
  DEFAULT_GARAGE_EXPOSURE,
  exposureSliderPreset,
  exposureSliderToGain,
} from '../src/state/appState';

describe('garage exposure & fps cap defaults', () => {
  it('defaults to 60 FPS cap and Moody (25) exposure baseline (gain 1.0)', () => {
    expect(DEFAULT_FPS_CAP).toBe(60);
    expect(DEFAULT_GARAGE_EXPOSURE).toBe(25);
    expect(exposureSliderToGain(25)).toBeCloseTo(1.0, 5);
  });

  it('maps Dark < Moody < Balanced < Light monotonically', () => {
    const dark = exposureSliderToGain(0);
    const moody = exposureSliderToGain(25);
    const balanced = exposureSliderToGain(58);
    const light = exposureSliderToGain(100);
    expect(dark).toBeLessThan(moody);
    expect(moody).toBeLessThan(balanced);
    expect(balanced).toBeLessThan(light);

    expect(exposureSliderPreset(0)).toBe('dark');
    expect(exposureSliderPreset(25)).toBe('moody');
    expect(exposureSliderPreset(58)).toBe('balanced');
    expect(exposureSliderPreset(100)).toBe('light');
  });
});
