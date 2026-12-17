import { describe, expect, it } from 'vitest';
import {
  amplitude, atJoint, displacement, endCoefficient, extent, historyAt, length, mirrored, occupies, overlapTimes,
  particleVelocity, passesPoint, pulse, reflected, reflectionCoefficient, slopeAt, snapshot, superpose,
  transmissionCoefficient, transmitted, trapezoid, triangle, valueAt, withEnd,
} from '~/physics/pulse';

describe('shapes', () => {
  const tri = triangle(2, 1, 3); // up over 1, down over 3
  it('interpolates and is zero outside', () => {
    expect(valueAt(tri, 0.5)).toBeCloseTo(1);
    expect(valueAt(tri, 1)).toBeCloseTo(2);
    expect(valueAt(tri, 2.5)).toBeCloseTo(1);
    expect(valueAt(tri, -0.1)).toBe(0);
    expect(valueAt(tri, 4.1)).toBe(0);
    expect(length(tri)).toBe(4);
    expect(amplitude(trapezoid(-3, 1, 2))).toBe(-3);
  });
  it('slopes per segment', () => {
    expect(slopeAt(tri, 0.5)).toBeCloseTo(2);
    expect(slopeAt(tri, 2)).toBeCloseTo(-2 / 3);
    expect(slopeAt(tri, 5)).toBe(0);
  });
  it('at a corner the slope is the average of both sides', () => {
    expect(slopeAt(tri, 1)).toBeCloseTo((2 - 2 / 3) / 2);
    expect(slopeAt(triangle(1, 1), 1)).toBeCloseTo(0); // a symmetric peak is momentarily at rest
    expect(slopeAt(tri, 0)).toBeCloseTo(1); // the edge: half of the rising slope 2
  });
  it('mirrors left-right', () => {
    const m = mirrored(tri);
    expect(extent(m)).toEqual([-4, -0]);
    expect(valueAt(m, -1)).toBeCloseTo(2);
    expect(valueAt(m, -2.5)).toBeCloseTo(1);
  });
});

describe('a moving pulse', () => {
  // triangle, front side short: rising 1 m at the back? u=0 is the back edge when moving right
  const p = pulse(triangle(0.2, 1, 3), 0, 2, 1); // occupies [0, 4] at t = 0, moves right at 2 m/s
  it('keeps its shape and moves at v', () => {
    expect(occupies(p, 1.5)).toEqual([3, 7]);
    expect(displacement(p, 4, 1.5)).toBeCloseTo(0.2);
    expect(displacement(p, 1, 0)).toBeCloseTo(0.2);
  });
  it('particles on the front slope rise, on the back slope fall, with speed v·|slope|', () => {
    // at t = 0 the front (right) slope is the long falling side: slope −0.2/3, so v_y = +2·0.2/3
    expect(particleVelocity(p, 2.5, 0)).toBeCloseTo((2 * 0.2) / 3);
    // the back slope rises steeply: v_y = −2·0.2
    expect(particleVelocity(p, 0.5, 0)).toBeCloseTo(-0.4);
  });
  it('the time graph of a point is the shape mirrored, scaled by 1/v', () => {
    // at x = 10 the front (u = 4) arrives at t = 3, the peak (u = 1) at 4.5, the back (u = 0) at 5
    expect(historyAt(p, 10)).toEqual([
      [3, 0],
      [4.5, 0.2],
      [5, 0],
    ]);
    expect(passesPoint(p, 10)).toEqual({ arrives: 3, leaves: 5 });
  });
  it('moves left without mirroring its shape', () => {
    const q = pulse(triangle(0.2, 1, 3), 10, 2, -1);
    expect(occupies(q, 1)).toEqual([8, 12]);
    expect(displacement(q, 9, 1)).toBeCloseTo(0.2);
    expect(passesPoint(q, 4)).toEqual({ arrives: 3, leaves: 5 });
    // moving left, the short steep side (left) is now the front: its particles rise at v·slope
    expect(particleVelocity(q, 8.5, 1)).toBeCloseTo(0.4);
  });
});

describe('superposition', () => {
  const a = pulse(triangle(1, 1), 0, 1, 1); // [0, 2] going right
  const b = pulse(triangle(-1, 1), 6, 1, -1); // [6, 8] going left, inverted
  it('adds displacements; equal and opposite pulses cancel at full overlap, yet the medium moves', () => {
    expect(overlapTimes(a, b)).toEqual({ touch: 2, apart: 4 });
    for (const x of [3, 3.5, 4, 4.5, 5]) expect(superpose([a, b], x, 3)).toBeCloseTo(0);
    expect(particleVelocity(a, 3.5, 3) + particleVelocity(b, 3.5, 3)).not.toBeCloseTo(0);
  });
  it('the node between mirror-image opposite pulses never moves, even at the corners', () => {
    for (const t of [2, 2.5, 3, 3.5, 4, 5, 6]) {
      expect(superpose([a, b], 4, t)).toBeCloseTo(0);
      expect(particleVelocity(a, 4, t) + particleVelocity(b, 4, t)).toBeCloseTo(0);
    }
  });
  it('the snapshot is exact at every corner', () => {
    const c = pulse(triangle(1, 1), 6, 1, -1);
    const pts = snapshot([a, c], 2.5, 0, 10);
    // half-overlap: a's peak is at 3.5 and c's at 4.5; between the corners the sum is linear, so 4 gives 0.5 + 0.5
    expect(pts.map(([x]) => x)).toEqual([0, 2.5, 3.5, 4.5, 5.5, 10]);
    expect(pts.find(([x]) => x === 3.5)![1]).toBeCloseTo(1);
    expect(superpose([a, c], 4, 2.5)).toBeCloseTo(1);
    expect(Math.max(...snapshot([a, c], 3, 0, 10).map(([, y]) => y))).toBeCloseTo(2);
  });
});

describe('reflection and transmission', () => {
  it('coefficients: fixed −1, free +1, light→heavy inverted, τ always positive, 1 + r = τ', () => {
    expect(endCoefficient('fixed')).toBe(-1);
    expect(endCoefficient('free')).toBe(1);
    expect(reflectionCoefficient(4, 2)).toBeCloseTo(-1 / 3);
    expect(reflectionCoefficient(2, 4)).toBeCloseTo(1 / 3);
    expect(reflectionCoefficient(2, 1e-9)).toBeCloseTo(-1);
    expect(reflectionCoefficient(2, 1e9)).toBeCloseTo(1);
    for (const [v1, v2] of [[4, 2], [2, 4], [3, 3]]) {
      expect(1 + reflectionCoefficient(v1, v2)).toBeCloseTo(transmissionCoefficient(v1, v2));
    }
  });
  it('a fixed end returns the pulse inverted and mirrored; the end itself never moves', () => {
    const p = pulse(triangle(1, 1, 3), 0, 1, 1); // [0, 4], steep side at the back
    const L = 10;
    for (const t of [6, 7, 8, 9, 10]) expect(withEnd(p, L, 'fixed', L, t)).toBeCloseTo(0);
    const r = reflected(p, L, -1);
    // at t = 14 the incident pulse would be at [14, 18]; the reflection is at [2, 6], inverted
    expect(occupies(r, 14)).toEqual([2, 6]);
    // mirrored: the steep side now at the back of a leftward pulse, i.e. on the right; peak at x = 5
    expect(displacement(r, 5, 14)).toBeCloseTo(-1);
    expect(withEnd(p, L, 'fixed', 5, 14)).toBeCloseTo(-1);
  });
  it('a free end doubles the displacement at the end at the peak moment', () => {
    const p = pulse(triangle(1, 2), 0, 1, 1); // peak at u = 2
    expect(withEnd(p, 10, 'free', 10, 8)).toBeCloseTo(2);
  });
  it('the transmitted pulse is upright, shortened into a slower rope, and continuous at the joint', () => {
    const p = pulse(triangle(1, 1), 0, 4, 1); // [0, 2], v1 = 4
    const L = 10, v2 = 2;
    const tr = transmitted(p, L, v2, transmissionCoefficient(4, v2));
    expect(length(tr.shape)).toBeCloseTo(1);
    expect(amplitude(tr.shape)).toBeCloseTo(2 / 3);
    for (const t of [2.1, 2.3, 2.5, 2.7]) {
      expect(atJoint(p, L, v2, L - 1e-9, t)).toBeCloseTo(atJoint(p, L, v2, L + 1e-9, t), 6);
    }
    // the front crosses at t = 2, the back at t = 2.5; at t = 3.5 they are 1.5 s and 1 s past the joint at v2
    expect(occupies(tr, 3.5)).toEqual([12, 13].map((x) => expect.closeTo(x, 9)));
  });
});
