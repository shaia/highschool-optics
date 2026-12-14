import { describe, expect, it } from 'vitest';
import { crossing, focalPlanePoint, imagePoint, magnifierNear, magnifierRelaxed, outAt, rayToward, seesImage, traceThinLens, type ThinLens } from '~/physics/lens';
import {
  axisCrossing,
  beamFocus,
  construct,
  focalFromRay,
  lightSpan,
  magnifier,
  objectForImageAt,
  seenPart,
  seesWhole,
  slopeByConstruction,
  viewingRegion,
  viewingSpan,
  wholeFrom,
  wholeSpan,
} from '~/physics/viewing';

const conv: ThinLens = { x: 0, f: 12, half: 100 };
const div: ThinLens = { x: 0, f: -15, half: 100 };

describe('the focal-plane construction of an arbitrary ray', () => {
  it('converging lens: the refracted ray passes through Q, where the helper ray meets the back focal plane', () => {
    for (const [y0, s] of [[4, 0.1], [-3, 0.25], [6, -0.2], [0.5, 0.05]]) {
      const c = construct(conv, [-30, y0 - 30 * s], s);
      expect(c.Q[0]).toBeCloseTo(12, 12);
      // the helper ray is parallel to the given ray and passes the centre
      expect(c.helper.slopeIn).toBe(s);
      expect(c.helper.slopeOut).toBeCloseTo(s, 12);
      expect(outAt(c.helper, 12)[1]).toBeCloseTo(c.Q[1], 12);
      // the traced ray goes through Q
      expect(outAt(c.ray, c.Q[0])[1]).toBeCloseTo(c.Q[1], 9);
      expect(slopeByConstruction(conv, c.ray.hit[1], s)).toBeCloseTo(c.ray.slopeOut, 12);
      expect(c.onExtension).toBe(false);
    }
  });
  it('diverging lens: the backward extension of the refracted ray passes through Q in the FRONT focal plane', () => {
    for (const [y0, s] of [[3, -0.1], [-2, 0.2], [5, 0.15]]) {
      const r = traceThinLens(div, [-40, y0 - 40 * s], s);
      const Q = focalPlanePoint(div, s);
      expect(Q[0]).toBeCloseTo(-15, 12); // in front of the lens
      expect(outAt(r, Q[0])[1]).toBeCloseTo(Q[1], 9); // on the backward extension
      expect(construct(div, r.start, s).onExtension).toBe(true);
    }
  });
  it('worked numbers: f = 12 cm, hit at 4 cm rising 0.1: crosses the axis at 17.1 cm, not at F′', () => {
    const r = traceThinLens(conv, [-10, 3], 0.1);
    expect(r.slopeOut).toBeCloseTo(-0.2333, 4);
    expect(axisCrossing(r)).toBeCloseTo(120 / 7, 9);
  });
  it('diverging, f = −15 cm, hit at 3 cm descending 0.1: leaves rising 0.1, as if from Q = (−15, 1.5)', () => {
    const r = traceThinLens(div, [-10, 4], -0.1);
    expect(r.slopeOut).toBeCloseTo(0.1, 12);
    expect(focalPlanePoint(div, -0.1)[1]).toBeCloseTo(1.5, 12);
  });
  it('the reverse construction recovers f from one ray', () => {
    const lens: ThinLens = { x: 0, f: 20, half: 10 };
    const r = traceThinLens(lens, [-20, 2], 0.05);
    expect(r.hit[1]).toBeCloseTo(3, 12);
    expect(axisCrossing(r)).toBeCloseTo(30, 9);
    expect(focalFromRay(3, 0.05, r.slopeOut)).toBeCloseTo(20, 9);
  });
  it('a tilted parallel beam meets at one point of the focal plane', () => {
    const s = -0.15;
    const Q = beamFocus(conv, s);
    for (const y of [-5, -1, 2, 7]) {
      const r = traceThinLens(conv, [-20, y + 20 * s], s);
      expect(outAt(r, 12)[1]).toBeCloseTo(Q[1], 9);
    }
  });
  it('any two rays from a point meet at its image (not only special rays)', () => {
    const P: [number, number] = [-30, 2];
    const I = imagePoint(conv, P);
    const a = rayToward(conv, P, [0, 5]);
    const b = rayToward(conv, P, [0, -4]);
    const X = crossing(a, b)!;
    expect(X[0]).toBeCloseTo(I[0], 9);
    expect(X[1]).toBeCloseTo(I[1], 9);
  });
});

describe('the viewing region', () => {
  const lens: ThinLens = { x: 0, f: 20, half: 3 };
  const tip = imagePoint(lens, [-30, 2]); // (60, −4)
  const base = imagePoint(lens, [-30, 0]); // (60, 0)
  it('the image of a 2 cm object at 30 cm is at 60 cm, 4 cm below the axis', () => {
    expect(tip[0]).toBeCloseTo(60, 9);
    expect(tip[1]).toBeCloseTo(-4, 9);
  });
  it('the span at 100 cm agrees with seesImage', () => {
    const [lo, hi] = viewingSpan(lens, tip, 100)!;
    expect(lo).toBeCloseTo(-26 / 3, 9);
    expect(hi).toBeCloseTo(-14 / 3, 9);
    for (const y of [-8.5, -6, -4.8]) expect(seesImage(lens, tip, [100, y])).toBe(true);
    for (const y of [-9, -4.5, 0]) expect(seesImage(lens, tip, [100, y])).toBe(false);
    expect(viewingSpan(lens, tip, 40)).toBeNull(); // between the lens and the real image
    expect(viewingSpan(lens, base, 100)).toEqual([-2, 2]);
  });
  it('no eye at 100 cm sees the whole image; from 180 cm on it can', () => {
    expect(wholeSpan(lens, base, tip, 100)).toBeNull();
    expect(wholeFrom(lens, 30, 2)).toBeCloseTo(180, 9);
    const w = wholeSpan(lens, base, tip, 200)!;
    expect(w[0]).toBeLessThan(w[1]);
    expect(seesWhole(lens, base, tip, [200, (w[0] + w[1]) / 2])).toBe(true);
    expect(wholeSpan(lens, base, tip, 179)).toBeNull();
  });
  it('the region polygon of a real image is the wedge beyond it; of a virtual image it starts at the lens', () => {
    const R = viewingRegion(lens, tip, 100);
    expect(R).toHaveLength(3);
    expect(R[0]).toEqual(tip);
    const V = imagePoint(lens, [-10, 1]); // virtual: (−20, 2)
    expect(V[0]).toBeCloseTo(-20, 9);
    const RV = viewingRegion(lens, V, 30);
    expect(RV).toHaveLength(4);
    expect(RV[0]).toEqual([0, 3]);
    expect(seesImage(lens, V, [5, 0])).toBe(true);
    expect(viewingRegion(lens, [Infinity, 0], 30)).toEqual([]);
  });
  it('a screen catches a sharp point only on the image plane; elsewhere a patch', () => {
    const [lo, hi] = lightSpan(lens, tip, 60)!;
    expect(hi - lo).toBeCloseTo(0, 9);
    const near = lightSpan(lens, tip, 30)!;
    const far = lightSpan(lens, tip, 90)!;
    expect(near[1] - near[0]).toBeCloseTo(3, 9); // halfway to the image: half the aperture
    expect(far[1] - far[0]).toBeCloseTo(3, 9);
  });
  it('an eye on the axis at 100 cm sees the base of the image but not its tip: part of it', () => {
    const part = seenPart(lens, base, tip, [100, 0]);
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(1);
    expect(seenPart(lens, base, tip, [40, 0])).toBe(0);
    expect(seenPart(lens, base, tip, [250, -8])).toBe(1);
  });
  it('a bigger aperture widens the region but leaves the image where it was, the same size', () => {
    const big: ThinLens = { ...lens, half: 6 };
    expect(imagePoint(big, [-30, 2])).toEqual(tip);
    const a = viewingSpan(lens, tip, 100)!;
    const b = viewingSpan(big, tip, 100)!;
    expect(b[1] - b[0]).toBeGreaterThan(a[1] - a[0]);
  });
});

describe('the magnifying glass', () => {
  it('f = 5 cm, object 4 cm away: virtual image 20 cm in front, upright, ×5', () => {
    const g = magnifier(5, 4, 0.2);
    expect(g.v).toBeCloseTo(-20, 9);
    expect(g.m).toBeCloseTo(5, 9);
  });
  it('image at the near point: u = Df/(D + f), and the angular magnification is 1 + D/f, equal to m', () => {
    const u = objectForImageAt(5, 25);
    expect(u).toBeCloseTo(25 / 6, 9);
    const g = magnifier(5, u, 0.2);
    expect(g.v).toBeCloseTo(-25, 9);
    expect(g.M).toBeCloseTo(magnifierNear(5), 9);
    expect(g.m).toBeCloseTo(magnifierNear(5), 9);
  });
  it('object at the focal point: image at infinity, angular magnification D/f', () => {
    const g = magnifier(5, 5, 0.2);
    expect(Number.isFinite(g.v)).toBe(false);
    expect(g.M).toBeCloseTo(magnifierRelaxed(5), 9);
  });
});
