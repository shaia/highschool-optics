import { describe, expect, it } from 'vitest';
import {
  awayFromRest, directionFromShift, featureAt, ghostStep, ghostVelocity, maxParticleSpeed, motionOf, particleSpeed, segments,
  speedFromShift, timeToReach, velocitySides,
} from '~/physics/particle-motion';
import { displacement, occupies, particleVelocity, pulse, scaled, trapezoid, triangle } from '~/physics/pulse';

// the lesson's pulse: back side 4 cm, flat top 2 cm, front side 1 cm, height 2 cm, moving right at 2 cm/s
const trap = trapezoid(2, 4, 2, 1);
const p = pulse(trap, 1, 2, 1);

describe('speed from two snapshots', () => {
  it('every feature shifts the same Δx, so the speed is the same from any of them', () => {
    for (const u of [0, 4, 6, 7]) {
      const xA = featureAt(1 + u, 2, 1, 0);
      const xB = featureAt(1 + u, 2, 1, 1.5);
      expect(xB - xA).toBeCloseTo(3);
      expect(speedFromShift(xA, 0, xB, 1.5)).toBeCloseTo(2);
    }
    expect(occupies(p, 1.5)).toEqual([4, 11]);
    expect(directionFromShift(8, 5)).toBe(-1);
  });
  it('time to reach a point', () => {
    expect(timeToReach(8, 20, 2, 1)).toBeCloseTo(6);
    expect(timeToReach(8, 2, 3, -1)).toBeCloseTo(2);
  });
});

describe('direction of motion of a particle', () => {
  it('front rises, back falls, flat top and outside at rest (upright pulse moving right)', () => {
    expect(motionOf(particleVelocity(p, 7.5, 0))).toBe('up');
    expect(motionOf(particleVelocity(p, 3, 0))).toBe('down');
    expect(motionOf(particleVelocity(p, 6, 0))).toBe('rest');
    expect(motionOf(particleVelocity(p, 12, 0))).toBe('rest');
  });
  it('the same snapshot moving left: every direction reverses', () => {
    const q = pulse(trap, 1, 2, -1);
    expect(motionOf(particleVelocity(q, 7.5, 0))).toBe('down');
    expect(motionOf(particleVelocity(q, 3, 0))).toBe('up');
  });
  it('an inverted pulse: the front goes down, away from the rest line', () => {
    const d = pulse(scaled(triangle(2, 3, 1), -1), 0, 2, 1); // [0, 4], tip at u = 3
    expect(motionOf(particleVelocity(d, 3.5, 0))).toBe('down');
    expect(awayFromRest(d, 3.5, 0)).toBe(1);
    expect(awayFromRest(d, 1, 0)).toBe(-1);
    expect(awayFromRest(p, 7.5, 0)).toBe(1);
    expect(awayFromRest(p, 6, 0)).toBe(0);
  });
  it('the ghost shifted a little gives the direction and, on a straight part, v_y exactly', () => {
    const g = ghostStep(p, 7.5, 0, 0.25);
    expect(g.dt).toBeCloseTo(0.125);
    expect(g.dy).toBeCloseTo(0.5);
    expect(g.vAvg).toBeCloseTo(4);
    // a long shift lets the corner pass the particle: the average is no longer v_y
    expect(ghostStep(p, 7.5, 0, 2).vAvg).toBeCloseTo(1);
  });
});

describe('particle velocity', () => {
  it('|v_y| = v·|m|: twice v on the steep front, half of v on the long back', () => {
    expect(particleVelocity(p, 7.5, 0)).toBeCloseTo(4);
    expect(particleVelocity(p, 3, 0)).toBeCloseTo(-1);
    expect(particleSpeed(2, 2)).toBe(4);
    expect(maxParticleSpeed(trap, 2)).toBeCloseTo(4);
  });
  it('segments: velocity and time on each straight part; the particle rises 2 cm in 0.5 s and falls in 2 s', () => {
    const segs = segments(trap, 2, 1);
    expect(segs.map((g) => g.vy)).toEqual([-1, -0, 4].map((x) => expect.closeTo(x, 9)));
    expect(segs.map((g) => g.duration)).toEqual([2, 1, 0.5]);
  });
  it('at a corner the velocity jumps: before and after differ', () => {
    // at t = 0 the corner between the flat top and the front is at x = 7
    const s = velocitySides(p, 7, 0);
    expect(s.corner).toBe(true);
    expect(s.before).toBeCloseTo(4);
    expect(s.after).toBeCloseTo(0);
    expect(velocitySides(p, 7.5, 0).corner).toBe(false);
    expect(displacement(p, 7, 0)).toBeCloseTo(2);
  });
});

describe('the ghost method on a smooth snapshot', () => {
  it('a sine moving right: on the falling side just past a crest the particle rises, at v·(2πA/λ)·cos', () => {
    const A = 10, lam = 50, v = 10; // cm, cm, cm/s
    const y = (x: number) => A * Math.sin((2 * Math.PI * x) / lam);
    const x = (5 / 12) * lam; // y = A/2 on the falling side
    expect(y(x)).toBeCloseTo(5);
    const exact = v * ((2 * Math.PI * A) / lam) * Math.cos(Math.PI / 6);
    expect(ghostVelocity(y, x, v, 1, 1e-4)).toBeCloseTo(exact, 3);
    expect(exact / 100).toBeCloseTo((Math.sqrt(3) * Math.PI) / 50, 9);
  });
});
