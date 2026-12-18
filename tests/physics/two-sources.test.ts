import { describe, expect, it } from 'vitest';
import { displacementAt, harmonic, historyOf, resultantAmplitude, sumAt } from '~/physics/harmonic';
import {
  amplitudeFromPaths, arrivingAt, beyondBoth, constructiveFrequencies, destructiveFrequencies, distance, pathCycles, pathDifference,
  pathKind,
} from '~/physics/two-sources';

describe('path difference', () => {
  it('d2 − d1, signed', () => {
    expect(distance([0, 0], [3, 4])).toBe(5);
    expect(pathDifference([0, 1.5], [0, -1.5], [4, 1.5])).toBe(1);
    expect(pathDifference([0, -1.5], [0, 1.5], [4, 1.5])).toBe(-1);
  });
  it('a whole number of wavelengths is constructive, an odd number of half wavelengths destructive', () => {
    expect(pathKind(1, 0.5)).toEqual({ kind: 'constructive', n: 2 });
    expect(pathKind(0, 0.5)).toEqual({ kind: 'constructive', n: 0 });
    expect(pathKind(1.25, 0.5)).toEqual({ kind: 'destructive', n: 2 });
    expect(pathKind(-0.25, 0.5)).toEqual({ kind: 'destructive', n: 0 });
    expect(pathKind(0.3, 0.5).kind).toBe('partial');
    expect(pathCycles(1.25, 0.5)).toBe(2.5);
  });
});

describe('two oscillations arriving at one point', () => {
  it('the farther source lags by d/v', () => {
    const w = arrivingAt(2, 8, 4, 2); // 2 cm away on a 2 cm/s rope: 1 s late
    for (const t of [0.3, 1.7, 3.2]) expect(displacementAt(w, 0, t + 1)).toBeCloseTo(2 * Math.sin((2 * Math.PI * t) / 4), 12);
  });
  it('the sum at the point has the amplitude √(A1² + A2² + 2A1A2 cos Δφ)', () => {
    for (const [d1, d2] of [[4, 4], [4, 8], [4, 6], [3, 10]]) {
      const waves = [arrivingAt(2, 8, 4, d1), arrivingAt(1, 8, 4, d2)];
      const ys = historyOf(harmonic(1, 8, 4), 0, 0, 4, 800).map(([t]) => sumAt(waves, 0, t));
      expect(Math.max(...ys)).toBeCloseTo(amplitudeFromPaths(2, 1, d1, d2, 8), 4);
    }
    expect(amplitudeFromPaths(2, 2, 4, 8, 8)).toBe(0);
    expect(amplitudeFromPaths(2, 1, 4, 12, 8)).toBe(3);
    expect(amplitudeFromPaths(2, 2, 0, 2, 8)).toBeCloseTo(resultantAmplitude(2, 2, Math.PI / 2), 12);
  });
  it('beyond two sources on one rope the verdict is the same everywhere', () => {
    expect(beyondBoth(4, 8).kind).toBe('destructive');
    expect(beyondBoth(16, 8).kind).toBe('constructive');
  });
  it('lists the frequencies that make a given path difference constructive or destructive', () => {
    expect(constructiveFrequencies(1.25, 340, 900)).toEqual([272, 544, 816]);
    expect(destructiveFrequencies(1.25, 340, 900)).toEqual([136, 408, 680]);
  });
});
