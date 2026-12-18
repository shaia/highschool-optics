import { describe, expect, it } from 'vitest';
import { harmonicFrequency, harmonicWavelength, openEndFrequency, standingAt, standingParts, particleVelocityAt } from '~/physics/harmonic';
import {
  compositeAntinodeModes, compositeNodeModes, endMismatch, extremeMoments, flatMoments, fromSuccessive, halfWavelengthsIn, incidentPartAt,
  loopOf, modeFor, netPowerRight, reflectedFront, reflectedPartAt, standingRelation, standingVelocityAt, startedAt, startedWave, stringAntinodes,
  stringNodes, wallRopeAt,
} from '~/physics/standing-string';

// the lesson's grid wave: each travelling wave A = 1 cm, λ = 8 cm, T = 4 s (v = 2 cm/s)
const A = 1;
const LAM = 8;
const T = 4;

describe('the standing wave', () => {
  it('the particle velocity is the sum of the two travelling waves’ particle velocities', () => {
    const [a, b] = standingParts(A, LAM, T, 0);
    for (const [x, t] of [[1, 0.5], [2, 1], [5.3, 2.7], [7, 3.1]]) {
      expect(standingVelocityAt(A, LAM, T, x, t)).toBeCloseTo(particleVelocityAt(a, x, t) + particleVelocityAt(b, x, t), 12);
    }
  });
  it('particles of one loop move together, neighbouring loops opposite, a node not at all', () => {
    expect(loopOf(LAM, 1)).toBe(0);
    expect(loopOf(LAM, 5)).toBe(1);
    expect(loopOf(LAM, 4)).toBeNull();
    expect(standingRelation(LAM, 1, 3)).toBe('same');
    expect(standingRelation(LAM, 2, 6)).toBe('opposite');
    expect(standingRelation(LAM, 2, 10)).toBe('same');
    expect(standingRelation(LAM, 2, 8)).toBe('node');
    // and so do their velocities: same sign in one loop, opposite in the next
    const t = 1.3;
    expect(Math.sign(standingVelocityAt(A, LAM, T, 1, t))).toBe(Math.sign(standingVelocityAt(A, LAM, T, 3, t)));
    expect(Math.sign(standingVelocityAt(A, LAM, T, 2, t))).toBe(-Math.sign(standingVelocityAt(A, LAM, T, 6, t)));
  });
  it('the rope is flat twice per period, and at rest at its largest shape twice per period', () => {
    expect(flatMoments(T, 0, 8)).toEqual([1, 3, 5, 7]);
    expect(extremeMoments(T, 0, 4)).toEqual([0, 2, 4]);
    for (const t of flatMoments(T, 0, 4)) for (const x of [1, 2, 5]) expect(standingAt(A, LAM, T, x, t)).toBeCloseTo(0, 12);
    for (const t of extremeMoments(T, 0, 4)) for (const x of [1, 2, 5]) expect(standingVelocityAt(A, LAM, T, x, t)).toBeCloseTo(0, 12);
  });
  it('two equal waves carry no net energy', () => {
    expect(netPowerRight(1, 1)).toBe(0);
    expect(netPowerRight(2, 1)).toBe(3);
  });
});

describe('a standing wave forms from a wave and its reflection at a fixed end', () => {
  const w = startedWave(A, LAM, T, 0);
  const wall = 24;
  it('the source starts at rest and the rope beyond the front is still', () => {
    expect(startedAt(w, 0, 0, 0)).toBeCloseTo(0, 12);
    expect(startedAt(w, 0, 0, 1)).toBeCloseTo(1, 12); // a quarter period later the source is at its top
    expect(startedAt(w, 0, 10, 4)).toBe(0); // front at 8 cm
  });
  it('the wall never moves, and the reflected front comes back at v', () => {
    for (const t of [3, 12.5, 14, 17.3, 23]) expect(wallRopeAt(w, 0, wall, wall, t)).toBeCloseTo(0, 12);
    expect(reflectedFront(w, 0, wall, 10)).toBeNull();
    expect(reflectedFront(w, 0, wall, 14)).toBe(20);
    expect(reflectedFront(w, 0, wall, 24)).toBe(0);
  });
  it('where both waves are, the rope is the standing wave with nodes every λ/2 from the wall', () => {
    for (const t of [24.3, 25, 26.7]) {
      for (const x of [0.5, 2, 4, 9, 13, 20, 22]) expect(wallRopeAt(w, 0, wall, x, t)).toBeCloseTo(-standingAt(A, LAM, T, x, t), 9);
      for (const x of [0, 4, 8, 12, 16, 20, 24]) expect(wallRopeAt(w, 0, wall, x, t)).toBeCloseTo(0, 9);
    }
    // before the reflection arrives the rope is the incident wave alone
    expect(wallRopeAt(w, 0, wall, 10, 14)).toBeCloseTo(incidentPartAt(w, 0, wall, 10, 14), 12);
    expect(reflectedPartAt(w, 0, wall, 10, 14)).toBe(0);
  });
});

describe('a string tied at both ends', () => {
  it('a wave fits only when the far end is a node: L = n·λ/2', () => {
    // L = 24 cm, v = 48 cm/s: f1 = 1 Hz, λn = 48/n cm
    expect(endMismatch(24, 48 / 3)).toBe(0);
    expect(halfWavelengthsIn(24, 16)).toBe(3);
    expect(endMismatch(24, 48 / 2.5)).toBe(1); // 2.5 Hz puts an antinode at the wall
    expect(modeFor(3, 24, 48)).toBe(3);
    expect(modeFor(2.5, 24, 48)).toBeNull();
    expect(harmonicWavelength(24, 3)).toBe(16);
  });
  it('beyond the Bagrut, a free far end needs an antinode: f = (2n − 1)·v/(4L)', () => {
    expect(endMismatch(24, 48 / 2.5, 'free')).toBe(0);
    expect(modeFor(2.5, 24, 48, 'free')).toBe(3);
    expect(modeFor(2, 24, 48, 'free')).toBeNull();
    expect(openEndFrequency(24, 3, 48)).toBe(2.5);
  });
  it('two successive frequencies give f1 and n', () => {
    expect(fromSuccessive(240, 320)).toEqual({ f1: 80, n: 3 });
    expect(harmonicFrequency(0.75, 3, 120)).toBeCloseTo(240, 9);
  });
  it('nodes and antinodes of mode n', () => {
    expect(stringNodes(60, 3)).toEqual([0, 20, 40, 60]);
    expect(stringAntinodes(60, 3)).toEqual([10, 30, 50]);
  });
});

describe('beyond the Bagrut: a composite string (JEE Advanced 2024, Paper 1, Q6)', () => {
  // pieces L and 2L, the second 4 times heavier: v2 = v1/2. With L = 1 and v1 = 2: ν0 = v1/(2L) = 1
  it('with a node at the joint the lowest frequency is ν0, with 1 loop and 4 loops: 6 nodes in all', () => {
    const modes = compositeNodeModes(1, 2, 2, 1, 5);
    expect(modes[0]).toEqual({ f: 1, n1: 1, n2: 4 });
    expect(modes[0].n1 + modes[0].n2 + 1).toBe(6);
  });
  it('no mode has an antinode at the joint', () => {
    expect(compositeAntinodeModes(1, 2, 2, 1, 100)).toEqual([]);
  });
});
