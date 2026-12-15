import { describe, expect, it } from 'vitest';
import {
  arrivalTime, disturbedTime, drivenAt, drivenWithFreeEnd, frontParticleSpeed, localSpacing, pulseLength, pulseVelocityAt,
  rippleAt, seatsIn, shakeHistory, sourceAt, standingBand, type Sample,
} from '../../src/physics/wave-intro';
import { pulseAt } from '../../src/physics/wave-basics';

describe('a rope driven at its end', () => {
  const hist: Sample[] = [
    [0, 0],
    [0.1, 0.2],
    [0.2, 0],
  ];
  it('interpolates the hand and keeps it at rest outside the record', () => {
    expect(sourceAt(hist, 0.05)).toBeCloseTo(0.1, 12);
    expect(sourceAt(hist, -1)).toBe(0);
    expect(sourceAt(hist, 5)).toBe(0);
    expect(sourceAt([], 0.1)).toBe(0);
  });
  it('each point repeats the hand x/v later, whatever the size of the shake', () => {
    const v = 2;
    expect(drivenAt(hist, 3, 1.5 + 0.1, v)).toBeCloseTo(0.2, 12);
    const big = hist.map(([t, h]) => [t, 3 * h] as Sample);
    // three times higher, same moment of arrival
    expect(drivenAt(big, 3, 1.6, v)).toBeCloseTo(0.6, 12);
    expect(drivenAt(big, 3, 1.49, v)).toBe(0);
  });
  it('a point is back at rest once the pulse has passed', () => {
    const v = 2;
    expect(drivenAt(hist, 1, 0.5 + 0.25, v)).toBe(0);
  });
  it('a free end sends the pulse back the same way up, and nothing crosses the gap', () => {
    const v = 2;
    const L = 2;
    // the peak leaves the hand at 0.1 s, reaches the end at 1.1 s, and is back at x = 1 at 1.6 s
    expect(drivenWithFreeEnd(hist, 1, 1.6, v, L)).toBeCloseTo(0.2, 12);
    expect(drivenWithFreeEnd(hist, L, 1.1, v, L)).toBeCloseTo(0.4, 12);
    expect(drivenWithFreeEnd(hist, 3, 2, v, L)).toBe(0);
  });
  it('a smooth shake makes the same bump as pulseAt', () => {
    const A = 0.3;
    const sigma = 0.15;
    const v = 2;
    const h = shakeHistory(A, sigma);
    const tc = 3 * sigma;
    // the peak leaves the hand at tc; pulseAt with x0 = −v·tc and w = v·σ
    for (const x of [0.5, 1, 1.3]) {
      expect(drivenAt(h, x, 1, v)).toBeCloseTo(pulseAt(x, 1, A, v * sigma, -v * tc, v), 3);
    }
  });
});

describe('times and lengths', () => {
  it('arrival and how long a point moves', () => {
    expect(arrivalTime(5, 4)).toBeCloseTo(1.25, 12);
    expect(disturbedTime(0.8, 4)).toBeCloseTo(0.2, 12);
    expect(pulseLength(4, 0.2)).toBeCloseTo(0.8, 12);
  });
  it('the stadium wave', () => {
    expect(standingBand(12, 0.75)).toBeCloseTo(9, 12);
    expect(seatsIn(9, 0.5)).toBeCloseTo(18, 12);
  });
});

describe('how the parts of the medium move', () => {
  it('in front of the peak a point rises, behind it it falls', () => {
    const [A, w, x0, v] = [0.1, 0.3, 0, 2];
    expect(pulseVelocityAt(0.2, 0, A, w, x0, v)).toBeGreaterThan(0);
    expect(pulseVelocityAt(-0.2, 0, A, w, x0, v)).toBeLessThan(0);
    expect(pulseVelocityAt(0, 0, A, w, x0, v)).toBe(0);
    // agrees with a numerical time derivative of pulseAt
    const dt = 1e-6;
    const num = (pulseAt(0.2, dt, A, w, x0, v) - pulseAt(0.2, -dt, A, w, x0, v)) / (2 * dt);
    expect(pulseVelocityAt(0.2, 0, A, w, x0, v)).toBeCloseTo(num, 6);
  });
  it('the bead in the front edge of a triangle pulse', () => {
    expect(frontParticleSpeed(0.05, 0.2, 4)).toBeCloseTo(1, 12);
  });
  it('a slinky is compressed where the displacement falls with x', () => {
    const u = (x: number) => 0.1 * Math.exp(-((x / 0.3) ** 2));
    expect(localSpacing(u, 0.2)).toBeLessThan(1);
    expect(localSpacing(u, -0.2)).toBeGreaterThan(1);
    expect(localSpacing(u, 0)).toBeCloseTo(1, 6);
  });
  it('a cork goes round a small loop and ends where it started', () => {
    const [A, lambda, v, x0] = [0.1, 0.5, 0.8, 0];
    const xc = 3;
    const before = rippleAt(xc, 0, A, lambda, v, x0);
    const after = rippleAt(xc, 10, A, lambda, v, x0);
    expect(Math.abs(before.up) + Math.abs(before.along)).toBeLessThan(1e-6);
    expect(Math.abs(after.up) + Math.abs(after.along)).toBeLessThan(1e-6);
    const mid = rippleAt(xc, xc / v, A, lambda, v, x0);
    expect(mid.up).toBeCloseTo(A, 12);
    // it never moves further than A from its place
    for (let t = 0; t < 10; t += 0.05) {
      const r = rippleAt(xc, t, A, lambda, v, x0);
      expect(Math.hypot(r.up, r.along)).toBeLessThanOrEqual(A + 1e-12);
    }
  });
});
