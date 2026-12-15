import { describe, expect, it } from 'vitest';
import {
  C, DIAM, DIST, LIGHT_YEAR, angularDiameterDeg, brightnessRatio, extendedShadow, fizeauFrequency, fizeauSpeed,
  lightTime, litFraction, metresToLightYears, phaseName, pinholeImageSize, pinholeImageY, pinholeSpot, pointShadow,
  shadowSize, umbraConeLength, umbraEnd, umbraWidth, penumbraWidth, visibleFraction,
} from '../../src/physics/light-basics';
import { delayApproxError, distanceFromDelay, distanceFromDelayApprox, echoDistance, echoTime, meetTime } from '../../src/physics/kinematics';

describe('speed of light', () => {
  it('takes about 1.28 s from the Moon and 500 s (8 min 20 s) from the Sun', () => {
    expect(lightTime(DIST.moon)).toBeCloseTo(1.28, 2);
    expect(lightTime(DIST.sun)).toBeCloseTo(500, 6);
  });
  it('makes a light year about 9.46·10^15 m', () => {
    expect(LIGHT_YEAR / 1e15).toBeCloseTo(9.461, 3);
    expect(metresToLightYears(DIST.proximaCentauri)).toBeCloseTo(4.23, 2);
  });
  it('Fizeau: c = 4dNf round-trips', () => {
    // Fizeau 1849: d ≈ 8633 m, 720 teeth, about 12.6 turns per second
    expect(fizeauSpeed(8633, 720, 12.6) / 1e8).toBeCloseTo(3.13, 2);
    expect(fizeauSpeed(8633, 720, fizeauFrequency(8633, 720))).toBeCloseTo(C, 3);
  });
});

describe('uniform motion helpers', () => {
  it('echo: 2d = vt both ways', () => {
    expect(echoDistance(340, 2)).toBe(340);
    expect(echoTime(170, 340)).toBe(1);
  });
  it('lightning 3 s before thunder is about 1 km, and ignoring light is wrong by one part in a million', () => {
    expect(distanceFromDelayApprox(3, 340)).toBe(1020);
    expect(distanceFromDelay(3, 340, C)).toBeCloseTo(1020.0012, 3);
    expect(delayApproxError(340, C)).toBeCloseTo(1.13e-6, 8);
  });
  it('meetTime of two movers, and null when they never meet', () => {
    expect(meetTime(0, 2, 10, -3)).toBe(2);
    expect(meetTime(0, 2, 10, 2)).toBeNull();
    expect(meetTime(0, 1, 10, 2)).toBeNull();
  });
});

describe('brightness and shadows from a point source', () => {
  it('twice as far is four times dimmer', () => {
    expect(brightnessRatio(1, 2)).toBe(4);
  });
  it('shadow size is h·L/a and pointShadow agrees for a source on the axis', () => {
    expect(shadowSize(10, 50, 200)).toBe(40);
    expect(pointShadow(0, [-5, 5], 50, 200)).toEqual([-20, 20]);
  });
  it('a source off the axis shifts the shadow the other way', () => {
    const [lo, hi] = pointShadow(10, [0, 4], 20, 60);
    expect(lo).toBeCloseTo(-20, 9);
    expect(hi).toBeCloseTo(-8, 9);
  });
});

describe('shadows from an extended source', () => {
  const src = [-5, 5] as const;
  const obj = [-10, 10] as const;
  it('umbra and penumbra edges match the width formulas', () => {
    const s = extendedShadow(src, obj, 50, 150);
    expect(s.umbra).not.toBeNull();
    expect(s.umbra![1] - s.umbra![0]).toBeCloseTo(umbraWidth(10, 20, 50, 150), 9);
    expect(s.penumbra[1] - s.penumbra[0]).toBeCloseTo(penumbraWidth(10, 20, 50, 150), 9);
    expect(umbraWidth(10, 20, 50, 150)).toBeCloseTo(40, 9);
    expect(penumbraWidth(10, 20, 50, 150)).toBeCloseTo(80, 9);
  });
  it('the umbra vanishes past L = S·a/(S − w) when the source is bigger than the object', () => {
    const L = umbraEnd(30, 10, 20); // 30·20/20 = 30
    expect(L).toBe(30);
    expect(umbraWidth(30, 10, 20, L)).toBeCloseTo(0, 9);
    expect(extendedShadow([-15, 15], [-5, 5], 20, 40).umbra).toBeNull();
  });
  it('visibleFraction is 0 in the umbra, 1 outside the penumbra, and in between in the penumbra', () => {
    const a = 50, L = 150;
    const s = extendedShadow(src, obj, a, L);
    expect(visibleFraction(src, obj, a, L, 0)).toBe(0);
    expect(visibleFraction(src, obj, a, L, s.penumbra[1] + 1)).toBe(1);
    const mid = (s.umbra![1] + s.penumbra[1]) / 2;
    expect(visibleFraction(src, obj, a, L, mid)).toBeCloseTo(0.5, 9);
    // continuous at the umbra edge
    expect(visibleFraction(src, obj, a, L, s.umbra![1] + 1e-6)).toBeCloseTo(0, 4);
  });
  it('a point source gives a sharp shadow', () => {
    // from (0, 2) the object [−1, 1] at x = 10 throws a shadow [−7, −1] on the screen at x = 30
    expect(pointShadow(2, [-1, 1], 10, 30)).toEqual([-7, -1]);
    expect(visibleFraction([2, 2], [-1, 1], 10, 30, -4)).toBe(0);
    expect(visibleFraction([2, 2], [-1, 1], 10, 30, 0)).toBe(1);
  });
});

describe('pinhole camera', () => {
  it('inverts and scales by b/u', () => {
    expect(pinholeImageY(2, 10, 0.2)).toBeCloseTo(-0.04, 12);
    expect(pinholeImageSize(1.8, 6, 0.3)).toBeCloseTo(0.09, 12);
  });
  it('a bigger hole blurs: spot D(u + b)/u', () => {
    expect(pinholeSpot(0.002, 2, 0.2)).toBeCloseTo(0.0022, 12);
  });
});

describe('Sun, Earth and Moon', () => {
  it('the Sun and the Moon look almost the same size (about half a degree)', () => {
    const sun = angularDiameterDeg(DIAM.sun, DIST.sun);
    const moon = angularDiameterDeg(DIAM.moon, DIST.moon);
    expect(sun).toBeCloseTo(0.531, 2);
    expect(moon).toBeCloseTo(0.518, 2);
    // both ratios are about 400: that is the whole coincidence
    expect(DIAM.sun / DIAM.moon / (DIST.sun / DIST.moon)).toBeCloseTo(1.03, 2);
  });
  it("the Moon's full-shadow cone is about as long as the Earth–Moon distance", () => {
    const L = umbraConeLength(DIAM.sun, DIAM.moon, DIST.sun);
    expect(L / 1e8).toBeCloseTo(3.75, 1);
  });
  it('lit fraction and phase names', () => {
    expect(litFraction(0)).toBe(0);
    expect(litFraction(90)).toBeCloseTo(0.5, 12);
    expect(litFraction(180)).toBe(1);
    expect(phaseName(0)).toBe('מולד');
    expect(phaseName(90)).toBe('רבע ראשון');
    expect(phaseName(180)).toBe('ירח מלא');
    expect(phaseName(270)).toBe('רבע אחרון');
    expect(phaseName(-90)).toBe('רבע אחרון');
  });
});
