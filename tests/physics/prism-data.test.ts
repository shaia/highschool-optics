import { describe, expect, it } from 'vitest';
import {
  defaultHitFrac,
  faceOf,
  limitIncidence,
  lineMeet,
  maxApex,
  minDeviationIncidence,
  prismBench,
} from '~/physics/prism-data';
import { criticalAngle, deg, minDeviation, prism, rad } from '~/physics/refraction';

describe('the limit of emergence at the second face', () => {
  it('glass, A = 60°: the ray leaves only above i1 ≈ 27.9°', () => {
    const lim = limitIncidence(rad(60), 1.5)!;
    expect(deg(lim)).toBeCloseTo(27.92, 2);
    expect(prism(rad(60), 1.5, lim + 1e-6).i2).not.toBeNull();
    expect(prism(rad(60), 1.5, lim - 1e-6).i2).toBeNull();
    // at the limit the exit is grazing
    expect(deg(prism(rad(60), 1.5, lim + 1e-9).i2!)).toBeCloseTo(90, 2);
  });
  it('every incidence works for a thin prism, none above A = 2θc', () => {
    expect(limitIncidence(rad(30), 1.5)!).toBeLessThan(0);
    expect(deg(maxApex(1.5)!)).toBeCloseTo(83.62, 2);
    expect(limitIncidence(rad(84), 1.5)).toBeNull();
    expect(limitIncidence(rad(83), 1.5)).not.toBeNull();
  });
  it('a prism no denser than its surroundings lets every ray out', () => {
    expect(limitIncidence(rad(60), 1.0, 1.33)).toBe(-Math.PI / 2);
    expect(maxApex(1.0, 1.33)).toBeNull();
  });
});

describe('minimum deviation', () => {
  it('the symmetric incidence gives δmin and r1 = r2 = A/2', () => {
    const A = rad(60);
    const i = minDeviationIncidence(A, 1.5);
    expect(deg(i)).toBeCloseTo(48.59, 2);
    const p = prism(A, 1.5, i);
    expect(p.r1).toBeCloseTo(A / 2, 9);
    expect(p.deviation!).toBeCloseTo(minDeviation(A, 1.5), 9);
  });
});

describe('the bench the figure draws', () => {
  it('meets lines', () => {
    expect(lineMeet([0, 0], [1, 0], [2, -1], [0, 1])).toEqual([2, 0]);
    expect(lineMeet([0, 0], [1, 0], [0, 1], [2, 0])).toBeNull();
  });
  it('the traced ray reaches the second face for every incidence and apex angle the figure allows', () => {
    for (let A = 20; A <= 80; A += 2) {
      for (const n of [1.2, 1.5, 2.0]) {
        for (let i = 0; i <= 85; i += 5) expect(prismBench(rad(A), n, rad(i)).face2, `${A}° ${n} ${i}°`).toBe('second');
      }
    }
    expect(defaultHitFrac(rad(60))).toBeCloseTo(0.6, 12);
  });
  it('the traced angles are those of prism(): r1, r2 = A − r1, i2 and the deviation', () => {
    for (const [A, n, i] of [
      [60, 1.5, 40],
      [60, 1.5, 70],
      [45, 1.6, 30],
      [30, 1.33, 10],
    ]) {
      const b = prismBench(rad(A), n, rad(i));
      const p = prism(rad(A), n, rad(i));
      const [s0, s1] = b.segments;
      expect(s0.theta1!).toBeCloseTo(rad(i), 9);
      expect(s0.theta2!).toBeCloseTo(p.r1, 9);
      expect(s1.theta1!).toBeCloseTo(p.r2, 9);
      expect(s1.theta2!).toBeCloseTo(p.i2!, 9);
      expect(b.emerges).toBe(true);
      // the emerging ray is turned from the incident ray by δ, clockwise: toward the base
      const turn = Math.atan2(b.dir[1], b.dir[0]) - Math.atan2(b.outDir![1], b.outDir![0]);
      expect(turn).toBeCloseTo(p.deviation!, 9);
    }
  });
  it('a ray totally reflected at the second face does not emerge there', () => {
    const b = prismBench(rad(60), 1.5, rad(20));
    expect(b.face2).toBe('second');
    expect(b.emerges).toBe(false);
    expect(b.segments[1].theta2).toBeNull();
    expect(deg(b.segments[1].theta1!)).toBeGreaterThan(deg(criticalAngle(1.5, 1)!));
  });
  it('the two normals meet at 180° − A, so r1 + r2 = A in the triangle they make with the ray', () => {
    const A = rad(60);
    const b = prismBench(A, 1.5, rad(45));
    const inward1: [number, number] = [-b.normal1[0], -b.normal1[1]];
    const inward2: [number, number] = [-b.normal2[0], -b.normal2[1]];
    const N = lineMeet(b.hit1, inward1, b.hit2!, inward2)!;
    const v1 = [b.hit1[0] - N[0], b.hit1[1] - N[1]];
    const v2 = [b.hit2![0] - N[0], b.hit2![1] - N[1]];
    const angN = Math.acos((v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1])));
    expect(deg(angN)).toBeCloseTo(120, 9);
    const p = prism(A, 1.5, rad(45));
    expect(p.r1 + p.r2).toBeCloseTo(A, 12);
  });
  it('names the faces', () => {
    const b = prismBench(rad(60), 1.5, rad(40));
    expect(faceOf(b.poly, b.hit1)).toBe('first');
    expect(faceOf(b.poly, [0, b.poly[0][1]])).toBe('base');
  });
});
