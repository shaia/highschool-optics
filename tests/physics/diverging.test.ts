import { describe, expect, it } from 'vitest';
import {
  divergingImage,
  farPointLens,
  focalFromSpot,
  focalFromTwoSpots,
  imageFromMagnification,
  objectFromMagnification,
  objectImageGap,
  spotWidth,
} from '~/physics/diverging';
import { crossing, imageDistance, specialRays, type ThinLens } from '~/physics/lens';

describe('diverging lens: always virtual, upright, reduced', () => {
  it('f = −15 cm, object at 30 cm: image 10 cm in front, a third of the size', () => {
    const im = divergingImage(30, -15, 4);
    expect(im.v).toBeCloseTo(-10, 9);
    expect(im.m).toBeCloseTo(1 / 3, 9);
    expect(im.h).toBeCloseTo(4 / 3, 9);
    expect(im.real).toBe(false);
    expect(im.upright).toBe(true);
    expect(im.enlarged).toBe(false);
  });

  it('for every real object the image lies between F and the lens, 0 < m < 1', () => {
    const f = -10;
    for (const u of [0.01, 1, 5, 10, 20, 50, 1e3, 1e6]) {
      const im = divergingImage(u, f);
      expect(im.v).toBeLessThan(0);
      expect(im.v).toBeGreaterThan(f);
      expect(im.m).toBeGreaterThan(0);
      expect(im.m).toBeLessThan(1);
    }
  });

  it('object at |f|: image at f/2, half size', () => {
    const im = divergingImage(10, -10);
    expect(im.v).toBeCloseTo(-5, 9);
    expect(im.m).toBeCloseTo(0.5, 9);
  });

  it('rejects a positive focal length', () => {
    expect(() => divergingImage(10, 10)).toThrow();
  });

  it('v = f(1 − m) and u = f(1 − 1/m) agree with the lens equation', () => {
    const f = -16;
    const u = objectFromMagnification(0.25, f);
    expect(u).toBeCloseTo(48, 9);
    expect(imageFromMagnification(0.25, f)).toBeCloseTo(-12, 9);
    expect(imageDistance(u, f)).toBeCloseTo(-12, 9);
    expect(objectImageGap(48, -12)).toBeCloseTo(36, 9);
  });

  it('the special rays of a diverging lens cross (extended backward) at the image', () => {
    const lens: ThinLens = { x: 0, f: -10, half: 5 };
    const P: [number, number] = [-30, 3];
    const r = specialRays(lens, P);
    const a = crossing(r.parallel, r.centre)!;
    const b = crossing(r.parallel, r.focal!)!;
    expect(a[0]).toBeCloseTo(-7.5, 9);
    expect(a[1]).toBeCloseTo(0.75, 9);
    expect(b[0]).toBeCloseTo(-7.5, 9);
    // the focal ray is aimed at the far focal point, +10, and leaves parallel
    expect(r.focal!.slopeOut).toBeCloseTo(0, 12);
  });
});

describe('measuring a diverging lens', () => {
  it('beam spread: D0 = 2 cm, |f| = 10 cm, screen at 30 cm gives an 8 cm spot', () => {
    expect(spotWidth(2, 30, -10)).toBeCloseTo(8, 9);
    expect(focalFromSpot(2, 30, 8)).toBeCloseTo(-10, 9);
  });

  it('two screen positions give f without the beam width', () => {
    const f = -12.5;
    const D1 = spotWidth(0.4, 20, f);
    const D2 = spotWidth(0.4, 60, f);
    expect(focalFromTwoSpots(20, D1, 60, D2)).toBeCloseTo(f, 9);
  });

  it('spectacles for a far point of 50 cm: f = −50 cm', () => {
    expect(farPointLens(50)).toBe(-50);
    expect(imageDistance(1e12, -50)).toBeCloseTo(-50, 6);
  });
});
