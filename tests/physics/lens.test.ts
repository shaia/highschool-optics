import { describe, expect, it } from 'vitest';
import {
  besselFocal,
  biconcavePoly,
  biconvexPoly,
  crossing,
  focalFromReciprocals,
  focalLength,
  focalPlanePoint,
  imageDistance,
  imageOf,
  imagePoint,
  lensPositionsForScreen,
  lensmaker,
  magnification,
  magnifierNear,
  objectDistance,
  outAt,
  rayToward,
  seesImage,
  specialRays,
  traceThinLens,
  zone,
  type ThinLens,
} from '~/physics/lens';
import { traceRay } from '~/physics/refraction';

describe('lens equation, real is positive', () => {
  it('object at 30 cm, f = 20 cm: real inverted image at 60 cm, twice as large', () => {
    expect(imageDistance(30, 20)).toBeCloseTo(60, 9);
    const im = imageOf(30, 20, 4);
    expect(im.m).toBeCloseTo(-2, 9);
    expect(im.h).toBeCloseTo(-8, 9);
    expect(im).toMatchObject({ real: true, upright: false, enlarged: true, atInfinity: false });
  });
  it('object at 2f: image at 2f, same size', () => {
    const im = imageOf(40, 20);
    expect(im.v).toBeCloseTo(40, 9);
    expect(im.m).toBeCloseTo(-1, 9);
  });
  it('object inside f: virtual upright enlarged image (magnifying glass)', () => {
    const im = imageOf(10, 20);
    expect(im.v).toBeCloseTo(-20, 9);
    expect(im.m).toBeCloseTo(2, 9);
    expect(im).toMatchObject({ real: false, upright: true, enlarged: true });
  });
  it('object at f: no image', () => {
    expect(imageOf(20, 20).atInfinity).toBe(true);
    expect(imageDistance(20, 20)).toBe(Infinity);
  });
  it('a diverging lens always gives a virtual, upright, reduced image of a real object', () => {
    for (const u of [1, 5, 10, 20, 50, 400]) {
      const im = imageOf(u, -15);
      expect(im.real).toBe(false);
      expect(im.upright).toBe(true);
      expect(Math.abs(im.m)).toBeLessThan(1);
      expect(Math.abs(im.v)).toBeLessThan(15);
    }
  });
  it('inverts: object distance and focal length from the other two', () => {
    expect(objectDistance(60, 20)).toBeCloseTo(30, 9);
    expect(focalLength(30, 60)).toBeCloseTo(20, 9);
    expect(focalLength(10, -20)).toBeCloseTo(20, 9);
    expect(magnification(30, 60)).toBeCloseTo(-2, 9);
  });
  it('classifies the zones of a converging lens', () => {
    expect(zone(50, 20)).toBe('beyond2f');
    expect(zone(40, 20)).toBe('at2f');
    expect(zone(30, 20)).toBe('between');
    expect(zone(20, 20)).toBe('atF');
    expect(zone(5, 20)).toBe('insideF');
  });
});

describe('lensmaker, screen positions, magnifier', () => {
  it('biconvex glass n = 1.5, R = 20 cm: f = 20 cm; plano-convex: 40 cm; biconcave: −20 cm', () => {
    expect(lensmaker(1.5, 20, -20)).toBeCloseTo(20, 9);
    expect(lensmaker(1.5, 20, Infinity)).toBeCloseTo(40, 9);
    expect(lensmaker(1.5, -20, 20)).toBeCloseTo(-20, 9);
  });
  it('a glass lens in water is weaker', () => {
    expect(lensmaker(1.5, 20, -20, 1.33)).toBeCloseTo(78.24, 1);
  });
  it('object–screen distance D: two positions when D > 4f, one at 4f, none below', () => {
    const [a, b] = lensPositionsForScreen(100, 16);
    expect(a).toBeCloseTo(20, 9);
    expect(b).toBeCloseTo(80, 9);
    expect(imageDistance(a, 16)).toBeCloseTo(80, 9);
    expect(lensPositionsForScreen(80, 20)).toEqual([40]);
    expect(lensPositionsForScreen(70, 20)).toEqual([]);
    expect(besselFocal(100, 60)).toBeCloseTo(16, 9);
  });
  it('magnifier at the near point, f = 5 cm: ×6', () => {
    expect(magnifierNear(5)).toBeCloseTo(6, 9);
  });
});

describe('rays through an ideal thin lens', () => {
  const conv: ThinLens = { x: 0, f: 20, half: 10 };
  const div: ThinLens = { x: 0, f: -20, half: 10 };
  it('the three special rays of a converging lens meet at the image from the lens equation', () => {
    const P = [-30, 4] as const;
    const s = specialRays(conv, P);
    const I = imagePoint(conv, P);
    expect(I[0]).toBeCloseTo(60, 9);
    expect(I[1]).toBeCloseTo(-8, 9);
    for (const [a, b] of [
      [s.parallel, s.centre],
      [s.centre, s.focal!],
      [s.parallel, s.focal!],
    ]) {
      const X = crossing(a, b)!;
      expect(X[0]).toBeCloseTo(I[0], 9);
      expect(X[1]).toBeCloseTo(I[1], 9);
    }
    // the parallel ray leaves through F′, the focal ray leaves parallel, the centre ray is straight
    expect(outAt(s.parallel, 20)[1]).toBeCloseTo(0, 9);
    expect(s.focal!.slopeOut).toBeCloseTo(0, 12);
    expect(s.centre.slopeOut).toBeCloseTo(s.centre.slopeIn, 12);
  });
  it('a diverging lens: the extensions of the special rays meet at the virtual image', () => {
    const P = [-30, 4] as const;
    const s = specialRays(div, P);
    const I = imagePoint(div, P);
    expect(I[0]).toBeCloseTo(-12, 9);
    expect(I[1]).toBeCloseTo(1.6, 9);
    const X = crossing(s.parallel, s.focal!)!;
    expect(X[0]).toBeCloseTo(-12, 9);
    expect(X[1]).toBeCloseTo(1.6, 9);
    // the parallel ray leaves as if from F (at x = −20 on the incoming side)
    expect(outAt(s.parallel, -20)[1]).toBeCloseTo(0, 9);
  });
  it('object in the focal plane: no focal ray, the outgoing rays are parallel', () => {
    const s = specialRays(conv, [-20, 3]);
    expect(s.focal).toBeNull();
    expect(crossing(s.parallel, s.centre)).toBeNull();
  });
  it('any ray passes through the point where the parallel centre ray meets the focal plane', () => {
    const r = traceThinLens(conv, [-50, 6], -0.05);
    const Q = focalPlanePoint(conv, -0.05);
    expect(outAt(r, Q[0])[1]).toBeCloseTo(Q[1], 9);
  });
  it('a ray outside the aperture is blocked and goes straight', () => {
    const r = rayToward(conv, [-30, 4], [0, 12]);
    expect(r.blocked).toBe(true);
    expect(r.slopeOut).toBe(r.slopeIn);
  });
  it('covering half the lens leaves the image in place: every unblocked ray still meets there', () => {
    const half: ThinLens = { ...conv, half: 10 };
    const P = [-30, 4] as const;
    const I = imagePoint(conv, P);
    for (const y of [-9, -5, -1]) {
      const r = rayToward(half, P, [0, y]);
      expect(outAt(r, I[0])[1]).toBeCloseTo(I[1], 9);
    }
  });
  it('viewing region: beyond a real image within the cone through the rims, never before it', () => {
    const I = imagePoint(conv, [-30, 4]); // (60, −8)
    expect(seesImage(conv, I, [120, -26])).toBe(true); // on the line from I through the axis region
    expect(seesImage(conv, I, [40, -8])).toBe(false); // between lens and image
    expect(seesImage(conv, I, [120, 60])).toBe(false); // outside the cone
    const V = imagePoint(conv, [-10, 2]); // virtual (−20, 4)
    expect(seesImage(conv, V, [30, 3])).toBe(true);
    expect(seesImage(conv, V, [30, 40])).toBe(false);
  });
});

describe('measured data', () => {
  it('fits f from (u, v) pairs on the 1/v against 1/u line', () => {
    const pairs = [25, 30, 40, 60, 80].map((u) => [u, imageDistance(u, 20)] as const);
    const fit = focalFromReciprocals(pairs);
    expect(fit.slope).toBeCloseTo(-1, 9);
    expect(fit.f).toBeCloseTo(20, 9);
  });
});

describe('real glass lenses agree with the thin-lens model near the axis', () => {
  it('a biconvex n = 1.5, R = 0.20 m lens focuses paraxial rays near f = 0.20 m', () => {
    const poly = biconvexPoly(0, 0.2, 0.01, 0.04, 800);
    const scene = { bodies: [{ poly, n: 1.5 }], ambient: 1 };
    const seg = traceRay(scene, [-0.3, 0.005], [1, 0], { reach: 1 });
    const out = seg.filter((s) => s.kind === 'refracted').at(-1)!;
    const slope = (out.b[1] - out.a[1]) / (out.b[0] - out.a[0]);
    const xAxis = out.a[0] - out.a[1] / slope;
    // thin-lens 0.200 m; the thick-lens back focus is 0.203 m from the centre (fine facets, so near it)
    expect(xAxis).toBeGreaterThan(0.19);
    expect(xAxis).toBeLessThan(0.205);
  });
  it('a biconcave lens spreads a parallel beam as if from a point near −f', () => {
    const poly = biconcavePoly(0, 0.2, 0.004, 0.04, 800);
    const scene = { bodies: [{ poly, n: 1.5 }], ambient: 1 };
    const seg = traceRay(scene, [-0.3, 0.005], [1, 0], { reach: 1 });
    const out = seg.filter((s) => s.kind === 'refracted').at(-1)!;
    const slope = (out.b[1] - out.a[1]) / (out.b[0] - out.a[0]);
    expect(slope).toBeGreaterThan(0);
    const xAxis = out.a[0] - out.a[1] / slope;
    expect(xAxis).toBeGreaterThan(-0.205);
    expect(xAxis).toBeLessThan(-0.19);
  });
});
