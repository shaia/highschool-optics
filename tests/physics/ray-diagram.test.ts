import { describe, expect, it } from 'vitest';
import { crossing, imagePoint, outAt, specialRays, type ThinLens } from '~/physics/lens';
import { apertureSamples, fan, isOpen, landing, openArea, openSpan, screenHit, spot } from '~/physics/ray-diagram';

const lens: ThinLens = { x: 0, f: 10, half: 8 };

describe('special rays on a grid (lesson 4.2 examples)', () => {
  it('u = 30, h = 2, f = 10: the parallel and centre rays cross at (15, −1)', () => {
    const s = specialRays(lens, [-30, 2]);
    const X = crossing(s.parallel, s.centre)!;
    expect(X[0]).toBeCloseTo(15, 9);
    expect(X[1]).toBeCloseTo(-1, 9);
  });
  it('object inside F: the extensions cross on the object side, upright and enlarged', () => {
    const s = specialRays(lens, [-6, 2]);
    const X = crossing(s.parallel, s.centre)!;
    expect(X[0]).toBeCloseTo(-15, 9);
    expect(X[1]).toBeCloseTo(5, 9);
  });
});

describe('a fan of rays from one object point', () => {
  it('every ray through the lens passes through the image point, not only the special rays', () => {
    const P = [-15, 3] as const;
    const I = imagePoint(lens, P);
    for (const { ray } of fan(lens, P, 9)) expect(outAt(ray, I[0])[1]).toBeCloseTo(I[1], 9);
  });
  it('for a virtual image the backward extensions of every ray meet at it', () => {
    const P = [-6, 2] as const;
    const I = imagePoint(lens, P);
    expect(I[0]).toBeLessThan(0);
    for (const { ray } of fan(lens, P, 7)) expect(outAt(ray, I[0])[1]).toBeCloseTo(I[1], 9);
  });
  it('spreads rim to rim and marks the rays that meet the card', () => {
    const rays = fan(lens, [-20, 1], 5, { side: 'top', depth: 0.5 });
    expect(rays.map((r) => r.ray.hit[1])).toEqual([8, 4, 0, -4, -8]);
    expect(rays.map((r) => r.open)).toEqual([false, false, true, true, true]);
  });
});

describe('covering part of the lens', () => {
  it('open stretch and open area', () => {
    expect(openSpan(lens)).toEqual([-8, 8]);
    expect(openSpan(lens, { side: 'top', depth: 0.5 })).toEqual([-8, 0]);
    expect(openSpan(lens, { side: 'bottom', depth: 0.25 })).toEqual([-4, 8]);
    expect(openSpan(lens, { side: 'top', depth: 1 })).toBeNull();
    expect(openArea()).toBe(1);
    expect(openArea({ side: 'top', depth: 0.5 })).toBeCloseTo(0.5, 12);
    expect(openArea({ side: 'bottom', depth: 1 })).toBe(0);
    // a card over a quarter of the diameter hides a circular segment of 19.6% of the area
    expect(openArea({ side: 'top', depth: 0.25 })).toBeCloseTo(0.8045, 4);
    expect(isOpen(lens, 3, { side: 'top', depth: 0.5 })).toBe(false);
    expect(isOpen(lens, -3, { side: 'top', depth: 0.5 })).toBe(true);
  });
  it('the image stays where it was: with half the lens covered the spot at v is still a point', () => {
    const P = [-15, 3] as const;
    const I = imagePoint(lens, P);
    const s = spot(lens, P, I[0], { side: 'top', depth: 0.5 })!;
    expect(s.width).toBeCloseTo(0, 9);
    expect(s.lo).toBeCloseTo(I[1], 9);
  });
  it('the sample count, and so the brightness, follows the open area', () => {
    const all = apertureSamples(2000, 8).length;
    const half = apertureSamples(2000, 8, { side: 'bottom', depth: 0.5 }).length;
    expect(all).toBe(2000);
    expect(half / all).toBeCloseTo(0.5, 2);
    const q = apertureSamples(2000, 8, { side: 'top', depth: 0.25 }).length / all;
    expect(q).toBeCloseTo(openArea({ side: 'top', depth: 0.25 }), 2);
  });
});

describe('a screen behind the lens', () => {
  const P = [-15, 3] as const; // image at (30, −6)
  it('the spot of one object point is a point at v and grows linearly on either side', () => {
    expect(spot(lens, P, 30)!.width).toBeCloseTo(0, 9);
    const near = spot(lens, P, 20)!.width;
    const far = spot(lens, P, 40)!.width;
    expect(near).toBeCloseTo(far, 9); // 10 cm before or after the image: the same cone
    expect(near).toBeCloseTo((16 * 10) / 30, 9); // aperture × |xs − v| / v
  });
  it('half covered: the spot off the image is half as wide, and still ends at the chief-ray side', () => {
    const full = spot(lens, P, 40)!;
    const half = spot(lens, P, 40, { side: 'top', depth: 0.5 })!;
    expect(half.width).toBeCloseTo(full.width / 2, 9);
    expect(landing(lens, P, 0, 40)).toBeCloseTo(-8, 9); // the ray through the centre lands at −8
  });
  it('for a virtual image no screen catches a point: the spot only grows', () => {
    const V = [-6, 2] as const;
    const w = [5, 15, 30, 60].map((xs) => spot(lens, V, xs)!.width);
    for (let i = 1; i < w.length; i++) expect(w[i]).toBeGreaterThan(w[i - 1]);
  });
  it('in three dimensions every aperture point lands on the image point at v, and only there', () => {
    const I = imagePoint(lens, P);
    for (const a of apertureSamples(40, 8)) {
      const h = screenHit(lens, P, a, I[0]);
      expect(h[0]).toBeCloseTo(0, 9);
      expect(h[1]).toBeCloseTo(I[1], 9);
    }
    const off = apertureSamples(40, 8).map((a) => screenHit(lens, P, a, 40));
    expect(Math.max(...off.map((h) => Math.hypot(h[0], h[1] - -8)))).toBeGreaterThan(2);
  });
  it('a point out of the drawing plane is imaged across the axis too (m = −2)', () => {
    for (const a of apertureSamples(20, 8)) expect(screenHit(lens, P, a, 30, 1)[0]).toBeCloseTo(-2, 9);
  });
});
