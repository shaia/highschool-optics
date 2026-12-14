import { describe, expect, it } from 'vitest';
import {
  apparentRise,
  imageOfPoint,
  layeredApparentDepth,
  sightLine,
  slabPath,
  slabShift,
  slabShiftSmall,
} from '~/physics/depth';
import { apparentDepth, N, rad, rect, snell, traceRay, type Scene } from '~/physics/refraction';

describe('apparent depth through layers', () => {
  it('one layer agrees with apparentDepth at every angle', () => {
    for (const th of [0, 5, 20, 40, 60]) {
      expect(layeredApparentDepth([{ t: 2, n: N.water }], 1, rad(th))).toBeCloseTo(apparentDepth(2, N.water, 1, rad(th)), 12);
    }
  });
  it('near-normal viewing gives h·nObs/nObj, and the image rises as the angle grows', () => {
    expect(layeredApparentDepth([{ t: 2, n: 1.33 }], 1)).toBeCloseTo(1.5038, 4);
    let last = Infinity;
    for (const th of [0, 10, 30, 50, 70]) {
      const d = layeredApparentDepth([{ t: 2, n: 1.33 }], 1, rad(th));
      expect(d).toBeLessThan(last + 1e-12);
      last = d;
    }
  });
  it('seen from under water, an object in air looks farther away', () => {
    expect(layeredApparentDepth([{ t: 1, n: 1 }], 1.33)).toBeCloseTo(1.33, 12);
  });
  it('layers add: oil on water, and glass + water + oil (BPhO 2018)', () => {
    expect(layeredApparentDepth([{ t: 0.8, n: 1.1 }, { t: 1.2, n: 1.3 }, { t: 1.8, n: 1.5 }], 1)).toBeCloseTo(0.8 / 1.1 + 1.2 / 1.3 + 1.2, 12);
    expect(apparentRise([{ t: 0.8, n: 1.1 }, { t: 1.2, n: 1.3 }, { t: 1.8, n: 1.5 }])).toBeCloseTo(0.95, 2);
    // a slab of glass raises what lies under it by t(1 − 1/n)
    expect(apparentRise([{ t: 6, n: 1.5 }])).toBeCloseTo(2, 12);
  });
});

describe('the sight line to an eye', () => {
  it('reaches the eye and obeys Snell at every surface', () => {
    const layers = [
      { t: 0.3, n: 1.47 },
      { t: 1.2, n: 1.33 },
    ];
    const eye: [number, number] = [1.4, 0.8];
    const s = sightLine(layers, 1, eye)!;
    const top = s.path.at(-1)!;
    expect(top[1]).toBeCloseTo(0, 12);
    // from the top point, the air ray at angle θ reaches the eye
    expect(top[0] + eye[1] * Math.tan(s.theta)).toBeCloseTo(eye[0], 9);
    // inside each layer the slope matches the Snell angle
    const [p0, p1, p2] = s.path;
    expect(Math.atan2(p1[0] - p0[0], p1[1] - p0[1])).toBeCloseTo(snell(1, 1.33, s.theta)!, 9);
    expect(Math.atan2(p2[0] - p1[0], p2[1] - p1[1])).toBeCloseTo(snell(1, 1.47, s.theta)!, 9);
    expect(s.imageDepth).toBeCloseTo(layeredApparentDepth(layers, 1, s.theta), 12);
  });
  it('is mirror-symmetric and straight up for an eye right above', () => {
    const a = sightLine([{ t: 1, n: 1.33 }], 1, [0.5, 1])!;
    const b = sightLine([{ t: 1, n: 1.33 }], 1, [-0.5, 1])!;
    expect(b.theta).toBeCloseTo(-a.theta, 12);
    expect(b.xs).toBeCloseTo(-a.xs, 12);
    const c = sightLine([{ t: 1, n: 1.33 }], 1, [0, 1])!;
    expect(c.theta).toBeCloseTo(0, 6);
    expect(c.imageDepth).toBeCloseTo(1 / 1.33, 6);
  });
  it('the image of a point lies on its vertical, at the apparent depth for its viewing angle', () => {
    const [x, y] = imageOfPoint(0.4, 1, 1.33, 1, [0.4, 1]);
    expect(x).toBe(0.4);
    expect(y).toBeCloseTo(-1 / 1.33, 6);
    const [, y2] = imageOfPoint(0, 1, 1.33, 1, [2, 0.5]);
    expect(-y2).toBeLessThan(1 / 1.33);
  });
});

describe('the parallel-sided slab', () => {
  it('the ray leaves parallel to the incident ray, and the shift matches slabShift', () => {
    for (const th of [10, 30, 45, 70]) {
      const p = slabPath([{ t: 5, n: 1.5 }], rad(th))!;
      expect(p.exit).toBeCloseTo(rad(th), 12);
      expect(p.shift).toBeCloseTo(slabShift(5, 1.5, rad(th)), 12);
    }
  });
  it('agrees with a ray traced through a rectangle', () => {
    const t = 0.05;
    const theta = rad(40);
    const scene: Scene = { bodies: [{ poly: rect(-1, -t, 2, t), n: 1.5 }], ambient: 1 };
    const segs = traceRay(scene, [-0.3, 0.3], [Math.sin(theta), -Math.cos(theta)]);
    const exitPt = segs[1].b;
    const p = slabPath([{ t, n: 1.5 }], theta)!;
    expect(exitPt[0] - segs[0].b[0]).toBeCloseTo(p.points[1][0], 9);
  });
  it('stacked slabs still give a parallel exit, and no slab or no angle gives no shift', () => {
    const p = slabPath(
      [
        { t: 2, n: 1.5 },
        { t: 2, n: 1.33 },
      ],
      rad(35),
    )!;
    expect(p.exit).toBeCloseTo(rad(35), 12);
    expect(p.shift).toBeGreaterThan(0);
    expect(slabShift(5, 1.5, 0)).toBe(0);
    expect(slabShift(5, 1, rad(40))).toBeCloseTo(0, 12);
  });
  it('the small-angle form is close for small angles, and the shift tends to t at grazing incidence', () => {
    expect(slabShiftSmall(5, 1.5, rad(5))).toBeCloseTo(slabShift(5, 1.5, rad(5)), 3);
    expect(slabShift(5, 1.5, rad(89.9))).toBeGreaterThan(4.9);
    expect(slabShift(5, 1.5, rad(89.9))).toBeLessThan(5);
  });
});
