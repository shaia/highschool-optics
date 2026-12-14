import { describe, expect, it } from 'vitest';
import { focalFromReciprocals, imageDistance, magnification } from '~/physics/lens';
import {
  blurDiameter,
  distancesForMagnification,
  focalFromProductSum,
  intercepts,
  magnificationAt,
  minScreenDistance,
  productSumPoints,
  READING_ERRORS,
  reciprocalPoints,
  sampleRun,
} from '~/physics/lens-data';

describe('magnification through f', () => {
  it('equals −v/u from the lens equation, for real and virtual images', () => {
    for (const u of [8, 18, 24, 36, 100]) {
      expect(magnificationAt(u, 12)).toBeCloseTo(magnification(u, imageDistance(u, 12)), 12);
    }
  });
  it('object at 2f: m = −1; inside f: upright and enlarged; at F: infinite', () => {
    expect(magnificationAt(24, 12)).toBeCloseTo(-1, 12);
    expect(magnificationAt(8, 12)).toBeCloseTo(3, 12);
    expect(magnificationAt(12, 12)).toBe(Infinity);
  });
  it('distances for a given magnification invert it', () => {
    const { u, v } = distancesForMagnification(-25, 10);
    expect(u).toBeCloseTo(10.4, 12);
    expect(v).toBeCloseTo(260, 12);
    expect(imageDistance(u, 10)).toBeCloseTo(v, 9);
    // a magnifier: m = +5 puts the object inside f and the image on its side
    const g = distancesForMagnification(5, 5);
    expect(g.u).toBeCloseTo(4, 12);
    expect(g.v).toBeCloseTo(-20, 12);
  });
});

describe('the blur on the screen', () => {
  it('vanishes when the screen is at the image, and grows on both sides', () => {
    expect(blurDiameter(30, 15, 30, 4)).toBeCloseTo(0, 12);
    expect(blurDiameter(30, 15, 33, 4)).toBeCloseTo(0.4, 12);
    expect(blurDiameter(30, 15, 27, 4)).toBeCloseTo(0.4, 12);
  });
  it('object at F: the light leaves parallel and the spot is as wide as the lens', () => {
    expect(blurDiameter(15, 15, 40, 4)).toBe(4);
  });
  it('virtual image: the spot is always wider than the lens', () => {
    expect(blurDiameter(10, 15, 20, 4)).toBeGreaterThan(4);
  });
});

describe('the sample run and its straight lines', () => {
  const run = sampleRun(15, [20, 25, 30, 40, 50, 60]);
  it('reads each image distance within the fixed error, to the millimetre', () => {
    expect(run).toHaveLength(6);
    run.forEach(([u, v], k) => {
      expect(v - imageDistance(u, 15)).toBeCloseTo(READING_ERRORS[k], 1);
      expect(Math.round(v * 10)).toBeCloseTo(v * 10, 9);
    });
    expect(run[0]).toEqual([20, 60.4]);
  });
  it('skips objects inside f, where there is no image to catch', () => {
    expect(sampleRun(15, [10, 30])).toHaveLength(1);
  });
  it('1/v against 1/u: slope near −1, both intercepts near 1/f, f within 1%', () => {
    const fit = focalFromReciprocals(run);
    expect(fit.slope).toBeCloseTo(-1, 1);
    const ic = intercepts(fit);
    expect(1 / ic.x).toBeCloseTo(15, 0);
    expect(1 / ic.y).toBeCloseTo(15, 0);
    expect(Math.abs(fit.f - 15)).toBeLessThan(0.15);
    expect(reciprocalPoints(run)[0][0]).toBeCloseTo(0.05, 12);
  });
  it('uv against u + v: slope f, through the origin for exact data', () => {
    const exact = [20, 30, 60].map((u) => [u, imageDistance(u, 15)] as const);
    const fit = focalFromProductSum(exact);
    expect(fit.f).toBeCloseTo(15, 9);
    expect(fit.intercept).toBeCloseTo(0, 6);
    expect(productSumPoints([[30, 30]])[0]).toEqual([60, 900]);
    expect(Math.abs(focalFromProductSum(run).f - 15)).toBeLessThan(0.2);
  });
  it('the shortest object–screen distance is 4f', () => {
    expect(minScreenDistance(15)).toBe(60);
  });
});
