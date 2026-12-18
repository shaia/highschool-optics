import { describe, expect, it } from 'vitest';
import { displacementAt, harmonic } from '~/physics/harmonic';
import {
  arrivalAt, cycleStarts, frontAt, hasOppositePhase, historyAtPoint, humpWithPause, motionOf, pauseOf, phaseMates, ropeAt,
  movingSourceWavelengths, ropeSnapshot, sourceAt, sourceSpeedFromRatio, sourceCorners, sourceMotion, steadyAt, wavelengthOf, wavesOut,
} from '~/physics/periodic-source';

// the grid wave of the lesson: A = 2 cm, T = 4 s, on a rope where v = 2 cm/s → λ = 8 cm
const sine = sourceMotion('sine', 2, 4);
const zig = sourceMotion('zigzag', 2, 4);
const v = 2;

describe('the source', () => {
  it('starts at rest position and moves first the way it is told', () => {
    expect(sourceAt(sine, 0)).toBe(0);
    expect(sourceAt(sine, 1)).toBeCloseTo(2, 12);
    expect(sourceAt(sourceMotion('sine', 2, 4, -1), 1)).toBeCloseTo(-2, 12);
    expect(sourceAt(sine, -0.5)).toBe(0);
  });
  it('zigzag has exact corners at T/4 and 3T/4', () => {
    expect(sourceCorners(zig)).toEqual([[0, 0], [1, 2], [3, -2], [4, 0]]);
    expect(sourceAt(zig, 0.5)).toBe(1);
    expect(sourceAt(zig, 2)).toBe(0);
    expect(sourceAt(zig, 5)).toBe(2);
  });
  it('a hump with a pause: the period is the hump plus the pause', () => {
    const h = humpWithPause(2, 2, 2);
    expect(h.T).toBe(4);
    expect(pauseOf(h)).toBe(2);
    expect(sourceAt(h, 1)).toBe(2);
    expect(sourceAt(h, 3)).toBe(0);
    expect(sourceAt(h, 5)).toBe(2);
    expect(sourceCorners(h)).toEqual([[0, 0], [1, 2], [2, 0], [4, 0]]);
    expect(sourceCorners(humpWithPause(2, 2, 0))).toEqual([[0, 0], [1, 2], [2, 0]]);
  });
  it('stops after the given number of cycles', () => {
    expect(sourceAt(zig, 1, 1)).toBe(2);
    expect(sourceAt(zig, 5, 1)).toBe(0);
    expect(sourceAt(zig, 5, 2)).toBe(2);
  });
});

describe('the rope copies the source, x/v later', () => {
  it('λ = vT, the front at vt, t/T wavelengths out', () => {
    expect(wavelengthOf(sine, v)).toBe(8);
    expect(frontAt(v, 6)).toBe(12);
    expect(arrivalAt(v, 12)).toBe(6);
    expect(wavesOut(sine, 6)).toBe(1.5);
  });
  it('ahead of the front the rope is at rest', () => {
    expect(ropeAt(sine, v, 13, 6)).toBe(0);
    expect(ropeAt(sine, v, 11, 6)).toBeCloseTo(sourceAt(sine, 0.5), 12);
  });
  it('behind the front a sine source makes the harmonic wave of ./harmonic', () => {
    const w = harmonic(2, 8, 4);
    for (const [x, t] of [[1, 3], [5.5, 7.2], [10, 9.9]]) expect(ropeAt(sine, v, x, t)).toBeCloseTo(displacementAt(w, x, t), 9);
    for (const [x, t] of [[1, 0.3], [20, 1.1]]) expect(steadyAt(sine, v, x, t)).toBeCloseTo(displacementAt(w, x, t), 9);
  });
  it('the particle at the front moves the way the source first moved', () => {
    expect(motionOf(sine, v, 12, 6.01)).toBe('up');
    expect(motionOf(sourceMotion('sine', 2, 4, -1), v, 12, 6.01)).toBe('down');
    expect(motionOf(zig, v, 12, 5)).toBe('rest');
  });
  it('the snapshot is the source graph read backwards: zigzag corners on the grid', () => {
    // t = 6 s: the front at 12 cm; the first corner (τ = 1 s, y = +2) at 12 − 2 = 10 cm, then (−2) at 6, rest at 4, (+2) at 2
    const s = ropeSnapshot(zig, v, 6, 0, 24);
    const at = (x: number) => s.find(([xx]) => Math.abs(xx - x) < 1e-9)?.[1];
    expect(at(12)).toBe(0);
    expect(at(10)).toBe(2);
    expect(at(6)).toBe(-2);
    expect(at(4)).toBe(0);
    expect(at(2)).toBe(2);
    expect(at(16)).toBe(0);
  });
  it('one pulse only: the source stopped after one period', () => {
    const s = ropeSnapshot(zig, v, 6, 0, 24, { cycles: 1 });
    expect(s.filter(([x]) => x < 4).every(([, y]) => y === 0)).toBe(true);
    expect(s.find(([x]) => x === 10)?.[1]).toBe(2);
  });
  it('the history of a point is the source graph shifted by x/v', () => {
    const h = historyAtPoint(zig, v, 6, 0, 12);
    for (const [t, y] of h) expect(y).toBeCloseTo(sourceAt(zig, t - 3), 12);
    expect(h.some(([t]) => t === 4)).toBe(true); // corner at 3 + 1
  });
});

describe('phase', () => {
  it('same phase a whole λ away, opposite an odd λ/2 away', () => {
    expect(phaseMates(8, 3, 0, 24)).toEqual({ same: [11, 19], opposite: [7, 15, 23] });
    expect(phaseMates(8, 10, 0, 24)).toEqual({ same: [2, 18], opposite: [6, 14, 22] });
    for (const t of [0.3, 2.2, 3.7]) {
      expect(steadyAt(sine, v, 11, t)).toBeCloseTo(steadyAt(sine, v, 3, t), 12);
      expect(steadyAt(sine, v, 7, t)).toBeCloseTo(-steadyAt(sine, v, 3, t), 12);
      expect(steadyAt(zig, v, 15, t)).toBeCloseTo(-steadyAt(zig, v, 3, t), 12);
    }
    expect(hasOppositePhase(zig)).toBe(true);
    expect(hasOppositePhase(humpWithPause(2, 2, 2))).toBe(false);
  });
  it('a particle starts a new cycle every T', () => {
    expect(cycleStarts(sine, v, 6, 0, 12)).toEqual([3, 7, 11]);
  });
});

describe('a moving source (beyond the Bagrut)', () => {
  it('crests bunch up ahead and spread out behind', () => {
    expect(movingSourceWavelengths(340, 68, 0.01)).toEqual({ ahead: 2.72, behind: 4.08 });
    expect(sourceSpeedFromRatio(1.5, 340)).toBeCloseTo(68, 12);
    const { ahead, behind } = movingSourceWavelengths(5, 1, 2);
    expect(sourceSpeedFromRatio(behind / ahead, 5)).toBeCloseTo(1, 12);
  });
});
