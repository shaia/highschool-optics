import { describe, expect, it } from 'vitest';
import { extendedShadow, penumbraWidth, pinholeImageSize, pinholeImageY, pinholeSpot, shadowSize, umbraWidth } from '../../src/physics/light-basics';
import {
  edgeBlur, holeLightRatio, lampHeightFromShadow, objectDistanceForShadow, pinholeBlurRatio, pinholeDepthFor,
  pinholeObjectDistance, screenDistanceForShadow, streetLampShadow, twoHoleImages, twoHoleSeparation,
} from '../../src/physics/pinhole-shadow';

describe('shadow from a point source, solved for a distance', () => {
  it('objectDistanceForShadow and screenDistanceForShadow invert shadowSize', () => {
    const a = objectDistanceForShadow(0.1, 0.5, 2.0);
    expect(a).toBeCloseTo(0.4, 12);
    expect(shadowSize(0.1, a, 2.0)).toBeCloseTo(0.5, 12);
    const L = screenDistanceForShadow(0.1, 0.3, 0.4);
    expect(shadowSize(0.1, 0.4, L)).toBeCloseTo(0.3, 12);
  });
  it('a street lamp: s = h·d/(H − h), and the lamp height comes back from the shadow', () => {
    // H = 6 m, h = 1.8 m, d = 4.2 m: s = 1.8·4.2/4.2 = 1.8 m
    expect(streetLampShadow(6, 1.8, 4.2)).toBeCloseTo(1.8, 12);
    expect(lampHeightFromShadow(1.8, 4.2, 1.8)).toBeCloseTo(6, 12);
    expect(streetLampShadow(2, 2, 3)).toBe(Infinity);
  });
  it('the shadow grows as the person walks away from the lamp, in proportion to d', () => {
    expect(streetLampShadow(5, 1.5, 7) / streetLampShadow(5, 1.5, 3.5)).toBeCloseTo(2, 12);
  });
});

describe('the blurred edge of a shadow', () => {
  it('edgeBlur is half the difference of penumbraWidth and umbraWidth, for any object size', () => {
    for (const w of [2, 5, 20]) {
      expect(edgeBlur(10, 50, 150)).toBeCloseTo((penumbraWidth(10, w, 50, 150) - umbraWidth(10, w, 50, 150)) / 2, 9);
    }
    const s = extendedShadow([-5, 5], [-10, 10], 50, 150);
    expect(s.umbra![0] - s.penumbra[0]).toBeCloseTo(edgeBlur(10, 50, 150), 9);
  });
  it('is zero for a point source and for a screen touching the object', () => {
    expect(edgeBlur(0, 50, 150)).toBe(0);
    expect(edgeBlur(10, 50, 50)).toBe(0);
  });
});

describe('pinhole camera, solved for a distance', () => {
  it('pinholeObjectDistance and pinholeDepthFor invert pinholeImageSize', () => {
    const u = pinholeObjectDistance(6, 0.04, 0.2);
    expect(u).toBeCloseTo(30, 9);
    expect(pinholeImageSize(6, u, 0.2)).toBeCloseTo(0.04, 12);
    expect(pinholeImageSize(6, 30, pinholeDepthFor(6, 0.05, 30))).toBeCloseTo(0.05, 12);
  });
  it('two holes give two inverted images, s·(u + b)/u apart', () => {
    const [i1, i2] = twoHoleImages(0.3, 0, 0.01, 1, 0.25);
    expect(i1).toBeCloseTo(pinholeImageY(0.3, 1, 0.25), 12);
    expect(i2 - i1).toBeCloseTo(twoHoleSeparation(0.01, 1, 0.25), 12);
    expect(twoHoleSeparation(0.01, 1, 0.25)).toBeCloseTo(0.0125, 12);
  });
  it('a hole twice as wide lets in four times the light and doubles the blur', () => {
    expect(holeLightRatio(2, 1)).toBe(4);
    expect(pinholeSpot(0.004, 1, 0.2) / pinholeSpot(0.002, 1, 0.2)).toBeCloseTo(2, 12);
  });
  it('a deeper box makes the image bigger but the blur ratio smaller', () => {
    expect(pinholeBlurRatio(0.002, 0.3, 1, 0.4)).toBeLessThan(pinholeBlurRatio(0.002, 0.3, 1, 0.2));
  });
});
