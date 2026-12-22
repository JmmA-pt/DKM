import { describe, expect, it } from 'vitest';
import { fillPercent } from '../src/ui/enginePanel';

describe('fillPercent', () => {
  it('gives the share of the maximum', () => {
    expect(fillPercent(0, 200)).toBe(0);
    expect(fillPercent(50, 200)).toBe(25);
    expect(fillPercent(200, 200)).toBe(100);
  });

  it('stays between 0 and 100', () => {
    expect(fillPercent(250, 200)).toBe(100);
    expect(fillPercent(-10, 200)).toBe(0);
  });

  it('is 0 for bad input', () => {
    expect(fillPercent(10, 0)).toBe(0);
    expect(fillPercent(10, -5)).toBe(0);
    expect(fillPercent(Number.NaN, 200)).toBe(0);
    expect(fillPercent(10, Number.NaN)).toBe(0);
    expect(fillPercent(Number.POSITIVE_INFINITY, 200)).toBe(0);
  });
});
