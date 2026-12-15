import { describe, expect, it } from 'vitest';
import { meetTime } from '../../src/physics/kinematics';
import { speedFromReadings, stringSpeed } from '../../src/physics/wave-basics';
import {
  QUAKE, ROPE, headOnMeet, peakAt, quakeDistance, quakeGap, ropeSpeed, scatter, shallowWaterSpeed, stopwatchReadings,
} from '../../src/physics/wave-speed';

describe('the ropes of the figures', () => {
  it('round tensions give round speeds', () => {
    expect(ropeSpeed(4, false)).toBeCloseTo(4, 12);
    expect(ropeSpeed(9, false)).toBeCloseTo(6, 12);
    expect(ropeSpeed(16, false)).toBeCloseTo(8, 12);
    expect(ropeSpeed(4, true)).toBeCloseTo(2, 12);
    expect(ropeSpeed(16, true)).toBeCloseTo(4, 12);
  });
  it('pulling harder is faster, a heavier rope is slower', () => {
    expect(ropeSpeed(10, false)).toBeGreaterThan(ropeSpeed(5, false));
    expect(ropeSpeed(10, true)).toBeLessThan(ropeSpeed(10, false));
    expect(ROPE.heavy / ROPE.light).toBe(4);
    expect(ropeSpeed(16, true)).toBeCloseTo(stringSpeed(4, ROPE.light), 12);
  });
});

describe('stopwatch readings', () => {
  it('scatter stays in [−1, 1] and is deterministic', () => {
    for (let k = 0; k < 50; k++) {
      const s = scatter(k, 3);
      expect(Math.abs(s)).toBeLessThanOrEqual(1);
      expect(scatter(k, 3)).toBe(s);
    }
  });
  it('the readings scatter by at most the spread and the fitted slope is close to the speed', () => {
    const v = 4;
    const pts = stopwatchReadings([1, 2, 3, 4, 5], v, { spread: 0.04, seed: 2 });
    pts.forEach(([t, x]) => expect(Math.abs(t - x / v)).toBeLessThanOrEqual(0.04 + 0.005));
    expect(speedFromReadings(pts).v).toBeCloseTo(v, 0);
  });
  it('no scatter gives the exact speed', () => {
    const pts = stopwatchReadings([1, 2, 3], 3, { spread: 0, x0: 0.5 });
    expect(speedFromReadings(pts).v).toBeCloseTo(3, 1);
  });
  it('the peak moves uniformly', () => {
    expect(peakAt(1, 2, 1.5)).toBe(4);
  });
});

describe('two pulses sent toward each other', () => {
  it('sent together on one rope they meet in the middle', () => {
    const m = headOnMeet(6, 3, 3)!;
    expect(m.t).toBeCloseTo(1, 12);
    expect(m.x).toBeCloseTo(3, 12);
  });
  it('a later second pulse moves the meeting toward its own end', () => {
    const m = headOnMeet(6, 3, 3, 0.4)!;
    expect(m.t).toBeCloseTo(1.2, 12);
    expect(m.x).toBeCloseTo(3.6, 12);
  });
  it('different speeds: the faster pulse covers more', () => {
    const m = headOnMeet(12, 4, 2)!;
    expect(m.t).toBeCloseTo(2, 12);
    expect(m.x).toBeCloseTo(8, 12);
    expect(m.t).toBeCloseTo(meetTime(0, 4, 12, -2)!, 12);
  });
  it('no meeting if the first pulse arrives before the second leaves', () => {
    expect(headOnMeet(6, 3, 3, 2.5)).toBeNull();
  });
});

describe('earthquake waves', () => {
  it('each second of gap is 8.4 km', () => {
    expect(quakeDistance(1)).toBeCloseTo(8400, 6);
    expect(quakeDistance(10)).toBeCloseTo(84_000, 6);
  });
  it('gap and distance are inverses', () => {
    expect(quakeGap(quakeDistance(17))).toBeCloseTo(17, 9);
    expect(QUAKE.p).toBeGreaterThan(QUAKE.s);
  });
});

describe('water waves', () => {
  it('deeper water, faster wave', () => {
    expect(shallowWaterSpeed(0.1)).toBeCloseTo(0.99, 2);
    expect(shallowWaterSpeed(4000)).toBeCloseTo(198, 0);
    expect(shallowWaterSpeed(2)).toBeGreaterThan(shallowWaterSpeed(1));
  });
});
