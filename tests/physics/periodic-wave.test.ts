import { describe, expect, it } from 'vitest';
import {
  compressionsAt, compressionsPassed, crestLeaves, crestX, crestsOn, nextCrestAt, oscillationsIn, pressureAt, ropeAt, wavesBetween, type Layer,
} from '../../src/physics/periodic-wave';
import { SOUND, period, waveSpeed, wavelength } from '../../src/physics/wave-basics';

describe('the rope driven by a hand', () => {
  const [A, lam, f] = [0.2, 1.2, 2];
  const v = waveSpeed(f, lam);
  it('the hand moves as A·sin(2πft) and the rope ahead of the front is still', () => {
    expect(ropeAt(0, period(f) / 4, A, lam, f)).toBeCloseTo(A, 12);
    expect(ropeAt(0, 0, A, lam, f)).toBe(0);
    expect(ropeAt(2, 0.5, A, lam, f)).toBe(0); // the front is at vt = 1.2 m
  });
  it('every point repeats its motion each period', () => {
    expect(ropeAt(0.7, 3 + period(f), A, lam, f)).toBeCloseTo(ropeAt(0.7, 3, A, lam, f), 12);
  });
  it('crests are one wavelength apart and sit at the top', () => {
    const cs = crestsOn(4, 3, f, lam);
    expect(cs.length).toBeGreaterThan(2);
    expect(cs[1].x - cs[0].x).toBeCloseTo(lam, 12);
    for (const c of cs) expect(ropeAt(c.x, 3, A, lam, f)).toBeCloseTo(A, 12);
  });
  it('in one period a crest moves one wavelength', () => {
    const t = 2.3;
    expect(crestX(1, t + period(f), f, lam)! - crestX(1, t, f, lam)!).toBeCloseTo(lam, 12);
    expect(crestX(3, crestLeaves(3, f) - 0.01, f, lam)).toBeNull();
  });
  it('finds the next crest to reach a point, and after one period the following crest is there', () => {
    const { k, time } = nextCrestAt(1.5, 2.0, f, lam);
    expect(time).toBeGreaterThanOrEqual(2.0);
    expect(time - 2.0).toBeLessThan(period(f));
    expect(crestX(k, time, f, lam)).toBeCloseTo(1.5, 12);
    expect(crestX(k + 1, time + period(f), f, lam)).toBeCloseTo(1.5, 12);
    expect(crestX(k, time + period(f), f, lam)).toBeCloseTo(1.5 + lam, 12);
    expect(v).toBeCloseTo(2.4, 12);
  });
  it('counts oscillations: n = fΔt', () => {
    expect(oscillationsIn(10, 2.5)).toBe(25);
  });
});

describe('a sound crossing from air into water', () => {
  const f = 1000;
  const layers: Layer[] = [
    { from: 0, to: 1.5, v: SOUND.air },
    { from: 1.5, to: 6, v: SOUND.water },
  ];
  it('counts wavelengths layer by layer', () => {
    expect(wavesBetween(0.68, layers, f)).toBeCloseTo(2, 12);
    expect(wavesBetween(3, layers, f)).toBeCloseTo(1.5 / 0.34 + 1, 12);
  });
  it('compressions are λ_air apart in air and λ_water apart in water', () => {
    const xs = compressionsAt(0.0123, f, layers);
    const air = xs.filter((x) => x < 1.5);
    const water = xs.filter((x) => x > 1.5);
    expect(air[1] - air[0]).toBeCloseTo(wavelength(SOUND.air, f), 9);
    expect(water[1] - water[0]).toBeCloseTo(wavelength(SOUND.water, f), 9);
    for (const x of xs) expect(pressureAt(x, 0.0123, f, layers)).toBeCloseTo(1, 9);
  });
  it('every point on both sides repeats each period: the frequency does not change at the boundary', () => {
    for (const x of [0.4, 2.7]) expect(pressureAt(x, 0.002 + period(f), f, layers)).toBeCloseTo(pressureAt(x, 0.002, f, layers), 9);
  });
});

describe('counting compressions', () => {
  it('in the same time the same number of compressions passes a point in air and a point in water', () => {
    const layers: Layer[] = [
      { from: 0, to: 1.5, v: SOUND.air },
      { from: 1.5, to: 6, v: SOUND.water },
    ];
    const f = 700;
    const t = 10 / f;
    expect(compressionsPassed(0.5, 0, t, f, layers)).toBe(10);
    expect(compressionsPassed(4.2, 0, t, f, layers)).toBe(10);
  });
});
