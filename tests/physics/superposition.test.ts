import { describe, expect, it } from 'vitest';
import { snapshot, superpose, superposeVelocity } from '~/physics/pulse';
import {
  beamAt, crossing, energyParts, fringeIntensities, extremes, isNode, meeting, mirrorKind, overlapFraction, pair, pulseEnergy, shapeOf, sumHistory,
} from '~/physics/superposition';

const L = 20;

describe('the meeting on a 20-square rope', () => {
  const [a, b] = pair({ shapeA: 'tri', ampA: 2, shapeB: 'tri', ampB: 2, v: 1, L });
  it('touches at 4 s, half-overlaps at 5 s, is on top at 6 s and apart at 8 s', () => {
    expect(meeting(a, b)).toEqual({ touch: 4, half: 5, full: 6, apart: 8 });
    expect(overlapFraction(a, b, 5)).toBeCloseTo(0.5);
    expect(overlapFraction(a, b, 6)).toBeCloseTo(1);
    expect(overlapFraction(a, b, 9)).toBe(0);
  });
  it('equal upright pulses add to twice the height at full overlap', () => {
    expect(extremes([a, b], 6, 0, L).max).toBeCloseTo(4);
    // half overlap: a flat top at 2 squares between x = 9 and x = 11
    expect(snapshot([a, b], 5, 0, L)).toEqual([
      [0, 0],
      [7, 0],
      [9, 2],
      [11, 2],
      [13, 0],
      [20, 0],
    ]);
  });
  it('emerge unchanged', () => {
    expect(superpose([a, b], 4, 10)).toBeCloseTo(0);
    expect(superpose([a, b], 14, 10)).toBeCloseTo(2);
    expect(superpose([a, b], 6, 10)).toBeCloseTo(2);
  });
});

describe('equal and opposite pulses: the flat rope', () => {
  const [a, b] = pair({ shapeA: 'tri', ampA: 2, shapeB: 'tri', ampB: -2, v: 1, L });
  it('is flat at 6 s, yet the particles move', () => {
    for (const x of [8, 9, 10, 11, 12]) expect(superpose([a, b], x, 6)).toBeCloseTo(0);
    expect(superposeVelocity([a, b], 9, 6)).toBeCloseTo(-2);
    expect(superposeVelocity([a, b], 11, 6)).toBeCloseTo(2);
  });
  it('then all the energy is kinetic; before, half and half; the total is conserved', () => {
    const e1 = pulseEnergy(shapeOf('tri', 2));
    const before = energyParts([a, b], 2, 0, L);
    expect(before.kinetic).toBeCloseTo(before.potential);
    expect(before.kinetic + before.potential).toBeCloseTo(2 * e1);
    const flat = energyParts([a, b], 6, 0, L);
    expect(flat.potential).toBeCloseTo(0);
    expect(flat.kinetic).toBeCloseTo(2 * e1);
    const mid = energyParts([a, b], 5, 0, L);
    expect(mid.kinetic + mid.potential).toBeCloseTo(2 * e1);
  });
  it('equal upright pulses at full overlap: all potential', () => {
    const [c, d] = pair({ shapeA: 'tri', ampA: 2, shapeB: 'tri', ampB: 2, v: 1, L });
    const e = energyParts([c, d], 6, 0, L);
    expect(e.kinetic).toBeCloseTo(0);
    expect(e.potential).toBeCloseTo(2 * pulseEnergy(shapeOf('tri', 2)));
  });
});

describe('a node', () => {
  it('lies in the middle of two mirror-image opposite pulses, at rest at every instant', () => {
    const [a, b] = pair({ shapeA: 'steep-left', ampA: 2, shapeB: mirrorKind('steep-left'), ampB: -2, v: 1, L });
    expect(isNode([a, b], 10, 0, 12)).toBe(true);
    expect(isNode([a, b], 9, 0, 12)).toBe(false);
    // a point no pulse reaches before 12 s is at rest, but it is not a node
    expect(isNode([a, b], 1, 0, 12)).toBe(false);
    const nodes = Array.from({ length: 41 }, (_, i) => i / 2).filter((x) => isNode([a, b], x, 0, 12));
    expect(nodes).toEqual([10]);
    for (const t of [4, 4.5, 5, 6, 7, 7.5]) expect(superposeVelocity([a, b], 10, t)).toBeCloseTo(0);
  });
  it('not if the opposite pulses are not mirror images', () => {
    const [a, b] = pair({ shapeA: 'steep-left', ampA: 2, shapeB: 'steep-left', ampB: -2, v: 1, L });
    expect(isNode([a, b], 10, 0, 12)).toBe(false);
  });
  it('the history of a point under both pulses is exact', () => {
    const [a, b] = pair({ shapeA: 'tri', ampA: 2, shapeB: 'tri', ampB: 2, v: 1, L });
    // x = 10: A's front arrives at 4, peak at 6, leaves at 8; B the same: the sum peaks at 4 squares
    expect(sumHistory([a, b], 10, 0, 12)).toEqual([
      [0, 0],
      [4, 0],
      [6, 4],
      [8, 0],
      [12, 0],
    ]);
  });
});

describe('crossing beams', () => {
  it('cross where the centre lines meet, and each goes on along its own line', () => {
    const up = { x0: 0, y0: -3, angle: Math.atan(0.5) };
    const down = { x0: 0, y0: 3, angle: -Math.atan(0.5) };
    const [x, y] = crossing(up, down)!;
    expect(x).toBeCloseTo(6);
    expect(y).toBeCloseTo(0);
    expect(beamAt(up, 12)).toBeCloseTo(3);
  });
});

describe('fringe intensities', () => {
  it('equal slits: 4I at the bright fringes, 0 at the dark, mean 2I', () => {
    expect(fringeIntensities(1, 1)).toEqual({ max: 4, min: 0, mean: 2, alone: 2 });
    expect(fringeIntensities(1, 3)).toEqual({ max: 16, min: 4, mean: 10, alone: 10 });
  });
});
