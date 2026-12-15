import { describe, expect, it } from 'vitest';
import { DIAM, DIST, angularDiameterDeg, extendedShadow, litFraction, phaseName } from '../../src/physics/light-basics';
import {
  MOON_APOGEE, MOON_PERIGEE, R_EARTH, aboveHorizon, chordOffset, coverDistance, coverSize, dayOfMonth, earthShadowAtMoon,
  elongationAt, equatorSpeed, horizonDistance, isDaytime, isLitPoint, isWaxing, lunarEclipseKind, moonDailyDelayMin,
  moonRiseHour, moonSetHour, moonSpeedRelShadow, observerAngleDeg, orbitOffset, orbitSpeed, radiusFromTwoSunsets,
  radiusRatioFromDip, raySpreadDeg, solarEclipse, terminatorX, totalEclipseMaxDistance, totalityTime,
} from '../../src/physics/sun-earth-moon';

describe('day and night', () => {
  it('puts the observer at noon facing the Sun and at 18:00 on the evening edge', () => {
    expect(observerAngleDeg(12)).toBe(0);
    expect(observerAngleDeg(18)).toBe(90);
    expect(observerAngleDeg(0)).toBe(180);
    expect(observerAngleDeg(6)).toBe(270);
  });
  it('is day between 06:00 and 18:00', () => {
    expect(isDaytime(9)).toBe(true);
    expect(isDaytime(15)).toBe(true);
    expect(isDaytime(21)).toBe(false);
    expect(isDaytime(3)).toBe(false);
  });
  it('turns a point on the equator at about 460 m/s', () => {
    expect(equatorSpeed()).toBeCloseTo(462, 0);
  });
  it('makes the Sun’s rays to the Earth parallel within 0.005°', () => {
    expect(raySpreadDeg(DIAM.earth, DIST.sun)).toBeLessThan(0.005);
  });
});

describe('the phases of the Moon', () => {
  it('maps days to elongation and back', () => {
    expect(elongationAt(0)).toBe(0);
    expect(elongationAt(29.5 / 2)).toBeCloseTo(180, 9);
    expect(dayOfMonth(90)).toBeCloseTo(7.375, 9);
    expect(isWaxing(90)).toBe(true);
    expect(isWaxing(270)).toBe(false);
  });
  it('lights the right half at first quarter and the left half at last quarter', () => {
    expect(terminatorX(90, 0, 1)).toBeCloseTo(0, 9);
    expect(isLitPoint(90, 0.5, 0, 1)).toBe(true);
    expect(isLitPoint(90, -0.5, 0, 1)).toBe(false);
    expect(isLitPoint(270, -0.5, 0, 1)).toBe(true);
    expect(isLitPoint(270, 0.5, 0, 1)).toBe(false);
    expect(isLitPoint(0, 0.9, 0, 1)).toBe(false);
    expect(isLitPoint(180, -0.9, 0, 1)).toBe(true);
  });
  it('agrees with litFraction: the lit area of the disc is (1 − cos e)/2', () => {
    for (const e of [30, 90, 135, 200, 300]) {
      let lit = 0;
      let all = 0;
      const n = 200;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const x = -1 + (2 * (i + 0.5)) / n;
          const y = -1 + (2 * (j + 0.5)) / n;
          if (x * x + y * y > 1) continue;
          all++;
          if (isLitPoint(e, x, y, 1)) lit++;
        }
      }
      expect(lit / all).toBeCloseTo(litFraction(e), 2);
    }
  });
  it('raises the full moon at sunset and the first quarter at noon', () => {
    expect(moonRiseHour(0)).toBe(6);
    expect(moonRiseHour(90)).toBe(12);
    expect(moonRiseHour(180)).toBe(18);
    expect(moonRiseHour(270)).toBe(0);
    expect(moonSetHour(180)).toBe(6);
    expect(aboveHorizon(180, 0)).toBe(true);
    expect(aboveHorizon(180, 12)).toBe(false);
    expect(aboveHorizon(90, 15)).toBe(true);
    expect(phaseName(90)).toBe('רבע ראשון');
  });
  it('rises about 50 minutes later every day', () => {
    expect(moonDailyDelayMin()).toBeCloseTo(50.5, 1);
  });
});

describe('eclipses', () => {
  it('Sun and Moon look the same size: 400 times wider, 390 times farther', () => {
    expect(DIAM.sun / DIAM.moon).toBeCloseTo(400.6, 1);
    expect(DIST.sun / DIST.moon).toBeCloseTo(390.6, 1);
    expect(angularDiameterDeg(DIAM.sun, DIST.sun)).toBeCloseTo(0.531, 3);
    expect(angularDiameterDeg(DIAM.moon, DIST.moon)).toBeCloseTo(0.518, 3);
  });
  it('the Moon’s full shadow reaches the Earth when the Moon is near, and stops short when it is far', () => {
    const near = solarEclipse(MOON_PERIGEE);
    const far = solarEclipse(MOON_APOGEE);
    expect(near.kind).toBe('total');
    expect(far.kind).toBe('annular');
    expect(near.cone / 1e8).toBeCloseTo(3.745, 3);
    expect(near.centralWidth / 1e3).toBeCloseTo(165, 0);
    expect(near.penumbra / 1e6).toBeCloseTo(6.79, 2);
    const dMax = totalEclipseMaxDistance();
    expect(dMax / 1e8).toBeCloseTo(3.808, 3);
    expect(solarEclipse(dMax - 1e3).kind).toBe('total');
    expect(solarEclipse(dMax + 1e3).kind).toBe('annular');
    expect(solarEclipse(dMax).centralWidth).toBeLessThan(50);
  });
  it('the Earth’s full shadow at the Moon is 2.6 Moon diameters wide', () => {
    const s = earthShadowAtMoon();
    expect(s.umbra / 1e6).toBeCloseTo(9.17, 2);
    expect(s.umbra / DIAM.moon).toBeCloseTo(2.64, 2);
    expect(s.cone / DIST.moon).toBeCloseTo(3.6, 1);
    // the same numbers from extendedShadow
    const sh = extendedShadow([-DIAM.sun / 2, DIAM.sun / 2], [-R_EARTH, R_EARTH], DIST.sun, DIST.sun + DIST.moon);
    expect(sh.umbra![1] - sh.umbra![0]).toBeCloseTo(s.umbra, 0);
    expect(sh.penumbra[1] - sh.penumbra[0]).toBeCloseTo(s.penumbra, 0);
  });
  it('classifies a lunar eclipse by where the disc lies', () => {
    const u: [number, number] = [-4.6, 4.6];
    const p: [number, number] = [-8.1, 8.1];
    expect(lunarEclipseKind(0, 1.7, u, p)).toBe('total');
    expect(lunarEclipseKind(4, 1.7, u, p)).toBe('partial');
    expect(lunarEclipseKind(7, 1.7, u, p)).toBe('penumbral');
    expect(lunarEclipseKind(12, 1.7, u, p)).toBe('none');
  });
  it('totality lasts about 1.7 hours, and the tilt lifts the Moon 34 000 km off the shadow line', () => {
    expect(moonSpeedRelShadow()).toBeCloseTo(947, 0);
    expect(totalityTime(earthShadowAtMoon().umbra) / 3600).toBeCloseTo(1.67, 2);
    expect(orbitOffset() / 1e7).toBeCloseTo(3.41, 2);
  });
});

describe('similar triangles and transits', () => {
  it('a 1.8 cm coin covers the Moon from 2 m', () => {
    expect(coverDistance(0.018, DIAM.moon, DIST.moon)).toBeCloseTo(1.99, 2);
    expect(coverSize(0.6, DIAM.moon, DIST.moon) * 1000).toBeCloseTo(5.4, 1);
  });
  it('transit: a 1.6 % dip means a planet 0.126 of the star’s radius', () => {
    expect(radiusRatioFromDip(0.016)).toBeCloseTo(0.1265, 4);
    expect(orbitSpeed(1, 2 * Math.PI)).toBe(1);
    expect(chordOffset(5, 0, 8)).toBeCloseTo(3, 9);
  });
  it('the sunset seen twice gives the Earth’s radius', () => {
    const R = radiusFromTwoSunsets(1.7, 11.1);
    expect(R / 1e6).toBeCloseTo(5.22, 2);
    // the horizon distance equals the distance the Earth carries you in t
    expect(horizonDistance(1.7, R)).toBeCloseTo((2 * Math.PI * R * 11.1) / 86400, 6);
  });
});
