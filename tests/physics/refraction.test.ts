import { describe, expect, it } from 'vitest';
import {
  C,
  CAUCHY,
  N,
  apparentDepth,
  cauchy,
  criticalAngle,
  deg,
  fibreAcceptance,
  fibreMaxAxisAngle,
  halfDisc,
  indexFromMinDeviation,
  minDeviation,
  prism,
  prismPoly,
  rad,
  rect,
  reflectance,
  slabShift,
  snell,
  snellWindowRadius,
  speedIn,
  traceRay,
  type Scene,
} from '~/physics/refraction';

describe("Snell's law", () => {
  it('bends toward the normal into a denser medium', () => {
    expect(deg(snell(1, N.water, rad(40))!)).toBeCloseTo(28.9, 1);
    expect(deg(snell(1, N.glass, rad(30))!)).toBeCloseTo(19.47, 2);
  });
  it('leaves a normal ray undeviated', () => {
    expect(snell(1, 1.5, 0)).toBe(0);
  });
  it('is reversible', () => {
    const t = snell(1, 1.5, rad(50))!;
    expect(deg(snell(1.5, 1, t)!)).toBeCloseTo(50, 9);
  });
  it('returns null beyond the critical angle', () => {
    expect(snell(N.water, 1, rad(60))).toBeNull();
  });
});

describe('critical angle and speed', () => {
  it('matches the textbook values', () => {
    expect(deg(criticalAngle(N.water, 1)!)).toBeCloseTo(48.75, 2);
    expect(deg(criticalAngle(N.glass, 1)!)).toBeCloseTo(41.81, 2);
    expect(deg(criticalAngle(N.diamond, 1)!)).toBeCloseTo(24.41, 2);
    expect(criticalAngle(1, 1.5)).toBeNull();
  });
  it('v = c/n', () => {
    expect(speedIn(1.5)).toBeCloseTo(2e8, -3);
    expect(speedIn(N.water)).toBeCloseTo(C / 1.33, -3);
  });
});

describe('reflectance', () => {
  it('is 4% for glass at normal incidence and 1 beyond the critical angle', () => {
    expect(reflectance(1, 1.5, 0)).toBeCloseTo(0.04, 4);
    expect(reflectance(1.5, 1, rad(45))).toBe(1);
  });
  it('rises toward grazing incidence', () => {
    expect(reflectance(1, 1.5, rad(80))).toBeGreaterThan(reflectance(1, 1.5, rad(30)));
  });
});

describe('apparent depth and the slab', () => {
  it('h·n_obs/n_obj straight down, and rises when looking at an angle', () => {
    expect(apparentDepth(2, N.water, 1)).toBeCloseTo(1.504, 3);
    expect(apparentDepth(2, N.water, 1, rad(1e-4))).toBeCloseTo(1.504, 3);
    expect(apparentDepth(2, N.water, 1, rad(40))).toBeLessThan(1.5);
  });
  it('the slab shift formula agrees with a traced ray, which leaves parallel to the incoming one', () => {
    const t = 0.05;
    const theta = rad(45);
    const scene: Scene = { bodies: [{ poly: rect(-1, -t, 2, t), n: 1.5 }], ambient: 1 };
    const segs = traceRay(scene, [-0.3, 0.3], [Math.sin(theta), -Math.cos(theta)]);
    const out = segs.at(-1)!;
    const dIn = [Math.sin(theta), -Math.cos(theta)];
    const dOut = [out.b[0] - out.a[0], out.b[1] - out.a[1]];
    const len = Math.hypot(dOut[0], dOut[1]);
    expect(dOut[0] / len).toBeCloseTo(dIn[0], 9);
    expect(dOut[1] / len).toBeCloseTo(dIn[1], 9);
    // perpendicular distance between the incoming line and the outgoing line
    const [px, py] = [out.a[0] - -0.3, out.a[1] - 0.3];
    const shift = Math.abs(px * dIn[1] - py * dIn[0]);
    expect(shift).toBeCloseTo(slabShift(t, 1.5, theta), 9);
  });
});

describe('prism', () => {
  it('δ = i1 + i2 − A, and the symmetric path is the minimum', () => {
    const A = rad(60);
    const dmin = minDeviation(A, 1.5);
    expect(deg(dmin)).toBeCloseTo(37.18, 2);
    for (const i of [35, 40, 45, 55, 65]) expect(prism(A, 1.5, rad(i)).deviation!).toBeGreaterThanOrEqual(dmin - 1e-12);
    expect(indexFromMinDeviation(A, dmin)).toBeCloseTo(1.5, 12);
  });
  it('totally reflects at the second face at small incidence', () => {
    const p = prism(rad(60), 1.5, rad(20));
    expect(p.i2).toBeNull();
    expect(p.deviation).toBeNull();
  });
  it('the analytic deviation matches the traced ray', () => {
    const A = rad(60);
    const poly = prismPoly(0, 0, 0.1, A);
    const scene: Scene = { bodies: [{ poly, n: 1.5 }], ambient: 1 };
    // aim at the middle of the left face, 50° from its normal on the base side: the inward normal points
    // at −A/2, and turning it by +i toward the apex side puts the laser below the normal
    const [a, c] = [poly[0], poly[2]];
    const mid: [number, number] = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    const i = rad(50);
    const dir: [number, number] = [Math.cos(i - A / 2), Math.sin(i - A / 2)];
    const start: [number, number] = [mid[0] - dir[0] * 0.2, mid[1] - dir[1] * 0.2];
    const segs = traceRay(scene, start, dir);
    const out = segs.find((s) => s.depth === 2 && s.kind === 'refracted')!;
    // it must leave through the second (right) face, not the base
    expect(out.a[0]).toBeGreaterThan(0);
    expect(out.a[1]).toBeGreaterThan(poly[0][1] + 1e-9);
    const angIn = Math.atan2(dir[1], dir[0]);
    const angOut = Math.atan2(out.b[1] - out.a[1], out.b[0] - out.a[0]);
    expect(Math.abs(deg(angIn - angOut))).toBeCloseTo(deg(prism(A, 1.5, i).deviation!), 6);
  });
});

describe('fibre, Snell window, dispersion', () => {
  it('fibre angles', () => {
    expect(deg(fibreMaxAxisAngle(1.5, 1.4))).toBeCloseTo(21.04, 2);
    expect(deg(fibreAcceptance(1.5, 1.4))).toBeCloseTo(32.58, 2);
    expect(fibreAcceptance(1.5, 1)).toBeCloseTo(Math.PI / 2, 12);
  });
  it('a diver 2 m deep sees the sky through a circle of radius 2.28 m', () => {
    expect(snellWindowRadius(2, N.water)).toBeCloseTo(2.28, 2);
  });
  it('violet bends more than red', () => {
    const red = cauchy(CAUCHY.glass, 700);
    const violet = cauchy(CAUCHY.glass, 400);
    expect(red).toBeCloseTo(1.513, 3);
    expect(violet).toBeCloseTo(1.531, 3);
    expect(snell(1, violet, rad(45))!).toBeLessThan(snell(1, red, rad(45))!);
  });
});

describe('traceRay', () => {
  it('is trapped by total reflection in a glass strip', () => {
    const scene: Scene = { bodies: [{ poly: rect(0, 0, 1, 0.02), n: 1.5 }], ambient: 1 };
    // starts inside the strip at 30° to its axis, so 60° from the normal of the walls
    const segs = traceRay(scene, [0.001, 0.01], [Math.cos(rad(30)), Math.sin(rad(30))], { maxDepth: 200 });
    const walls = segs.filter((s) => s.hit && s.theta2 === null);
    expect(walls.length).toBeGreaterThan(20);
    expect(segs.at(-1)!.a[0]).toBeGreaterThan(0.98);
  });
  it('a ray at the centre of a half-disc meets the curved face along the normal', () => {
    const scene: Scene = { bodies: [{ poly: halfDisc(0, 0, 0.1), n: 1.5 }], ambient: 1 };
    const segs = traceRay(scene, [-0.2, 0.2], [1, -1], { reach: 0.3 });
    const curved = segs.find((s) => s.hit && s.depth === 1)!;
    expect(deg(curved.theta1!)).toBeLessThan(1);
  });
  it('splits the power with partial reflection', () => {
    const scene: Scene = { bodies: [{ poly: rect(-1, -1, 2, 1), n: 1.5 }], ambient: 1 };
    const segs = traceRay(scene, [0, 0.5], [0, -1], { partial: true, maxDepth: 1 });
    const refl = segs.find((s) => s.kind === 'reflected')!;
    const trans = segs.find((s) => s.kind === 'refracted')!;
    expect(refl.power).toBeCloseTo(0.04, 4);
    expect(trans.power).toBeCloseTo(0.96, 4);
  });
});
