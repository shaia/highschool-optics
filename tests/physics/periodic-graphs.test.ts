import { describe, expect, it } from 'vitest';
import { displacementAt, featuresAt, harmonic, historyOf, motionAt, particleVelocityAt } from '~/physics/harmonic';
import { behind, fromHistory, historyFeaturesAt, leadOf, pictureShift } from '~/physics/periodic-graphs';

// the grid wave of lesson 7.3: A = 2 cm, λ = 8 cm, T = 4 s, v = 2 cm/s; at t = 0 a crest at x = 2 (φ0 = π)
const w = harmonic(2, 8, 4, 1, Math.PI);
const left = harmonic(2, 8, 4, -1, Math.PI);

describe('a later snapshot', () => {
  it('the lesson wave starts with a crest at x = 2 and a trough at x = 6', () => {
    expect(featuresAt(w, 0, 0, 8)).toEqual([
      { x: 0, kind: 'rest-down' },
      { x: 2, kind: 'crest' },
      { x: 4, kind: 'rest-up' },
      { x: 6, kind: 'trough' },
      { x: 8, kind: 'rest-down' },
    ]);
  });
  it('shifts by vΔt, and only the shift modulo λ shows', () => {
    expect(pictureShift(w, 1)).toEqual({ shift: 2, visible: 2, cycles: 0.25 });
    expect(pictureShift(w, 5)).toEqual({ shift: 10, visible: 2, cycles: 1.25 });
    expect(pictureShift(w, 4).visible).toBe(0);
    expect(pictureShift(left, 1).shift).toBe(-2);
    // the picture after 1.25 T is the picture after T/4
    for (const x of [0.5, 3, 7.2]) expect(displacementAt(w, x, 5)).toBeCloseTo(displacementAt(w, x, 1), 12);
  });
  it('after half a period every particle has the opposite displacement', () => {
    for (const x of [0.5, 2, 3.7]) expect(displacementAt(w, x, 2)).toBeCloseTo(-displacementAt(w, x, 0), 12);
  });
});

describe('the history of one point', () => {
  it('a rest point moving up reaches the top a quarter period later', () => {
    expect(historyFeaturesAt(w, 4, 0, 4)).toEqual([
      { t: 0, kind: 'rest-up' },
      { t: 1, kind: 'top' },
      { t: 2, kind: 'rest-down' },
      { t: 3, kind: 'bottom' },
      { t: 4, kind: 'rest-up' },
    ]);
    expect(motionAt(w, 4, 0)).toBe('up');
  });
  it('features found really are those features', () => {
    const wave = harmonic(1.5, 6, 3, -1, 0.4);
    for (const { t, kind } of historyFeaturesAt(wave, 2.3, 0, 7)) {
      if (kind === 'top') expect(displacementAt(wave, 2.3, t)).toBeCloseTo(1.5, 9);
      if (kind === 'bottom') expect(displacementAt(wave, 2.3, t)).toBeCloseTo(-1.5, 9);
      if (kind === 'rest-up') expect(particleVelocityAt(wave, 2.3, t)).toBeGreaterThan(0);
      if (kind === 'rest-down') expect(particleVelocityAt(wave, 2.3, t)).toBeLessThan(0);
    }
  });
  it('the point copies what the point behind it did, d/v earlier', () => {
    expect(behind(w, 4, 2)).toBe(2);
    expect(behind(left, 4, 2)).toBe(6);
    for (const t of [0.3, 1.9, 3.4]) expect(displacementAt(w, 4, t + 1)).toBeCloseTo(displacementAt(w, 2, t), 12);
  });
  it('the rope can be built from the history of one point', () => {
    const yP = (t: number) => displacementAt(w, 8, t);
    for (const [x, t] of [[1, 0], [5.5, 1.3], [11, 3.7]]) expect(fromHistory(yP, 8, 2, 1, x, t)).toBeCloseTo(displacementAt(w, x, t), 12);
    const yL = (t: number) => displacementAt(left, 8, t);
    for (const [x, t] of [[1, 0], [5.5, 1.3]]) expect(fromHistory(yL, 8, 2, -1, x, t)).toBeCloseTo(displacementAt(left, x, t), 12);
    expect(historyOf(w, 8, 0, 4, 4).length).toBe(5);
  });
});

describe('which point leads', () => {
  it('the point the wave reaches first leads by Δx/v', () => {
    expect(leadOf(w, 4, 6)).toEqual({ leader: 'a', dx: 2, lag: 1, cycles: 0.25, reduced: 0.25, phase: Math.PI / 2, relation: 'other' });
    expect(leadOf(left, 4, 6).leader).toBe('b');
    expect(leadOf(w, 1, 5).relation).toBe('opposite');
    expect(leadOf(w, 1, 9).relation).toBe('in-phase');
    expect(leadOf(w, 1, 11)).toMatchObject({ cycles: 1.25, reduced: 0.25, lag: 5 });
    expect(leadOf(w, 3, 3).leader).toBe('none');
  });
});
