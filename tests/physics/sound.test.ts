import { describe, expect, it } from 'vitest';
import {
  arrivals, clapShift, densityRatio, humShift, lightningApproxError, lightningDistance, lightningDistanceApprox,
  secondsPerKm, soundSpeedIn, thunderArrivals, thunderRuleError, thunderRuleKm,
} from '../../src/physics/sound';
import { SOUND } from '../../src/physics/wave-basics';
import { C } from '../../src/physics/light-basics';

describe('media', () => {
  it('sound is faster in solids than in air, and absent in a vacuum', () => {
    expect(soundSpeedIn('air')).toBe(340);
    expect(soundSpeedIn('steel')! / soundSpeedIn('air')!).toBeCloseTo(14.7, 1);
    expect(soundSpeedIn('vacuum')).toBeNull();
  });
});

describe('two signals', () => {
  it('a hammer on a 1020 m rail: 0.204 s through steel, 3 s through air', () => {
    const a = arrivals(1020, SOUND.air, SOUND.steel);
    expect(a.fast).toBeCloseTo(0.204, 6);
    expect(a.slow).toBeCloseTo(3, 9);
    expect(a.gap).toBeCloseTo(2.796, 6);
  });
  it('the light of a lightning 1 km away arrives in 3.3 microseconds, the thunder in 2.94 s', () => {
    const a = thunderArrivals(1000);
    expect(a.fast).toBeCloseTo(1000 / C, 12);
    expect(a.slow).toBeCloseTo(2.941, 3);
  });
  it('the gap gives back the distance, and neglecting light falls short by v/c', () => {
    const gap = thunderArrivals(2040).gap;
    expect(lightningDistance(gap)).toBeCloseTo(2040, 6);
    expect(1 - lightningDistanceApprox(gap) / lightningDistance(gap)).toBeCloseTo(lightningApproxError(), 12);
    expect(lightningApproxError()).toBeCloseTo(1.13e-6, 8);
  });
  it('the 3-seconds rule underestimates by about 2%', () => {
    expect(thunderRuleKm(6)).toBe(2);
    expect(secondsPerKm()).toBeCloseTo(2.94, 2);
    expect(thunderRuleError()).toBeCloseTo(-0.0196, 4);
  });
});

describe('the layers', () => {
  it('a clap moves out at v and leaves every layer where it was', () => {
    const v = 340;
    const w = 0.2;
    // the peak of the bump is at x = v t − 2w
    expect(clapShift(v * 0.005 - 2 * w, 0.005, v, 0.05, w)).toBeCloseTo(0.05, 12);
    expect(clapShift(0.5, 0.1, v, 0.05, w)).toBeLessThan(1e-12);
  });
  it('a clap is a compression in front and a rarefaction behind', () => {
    const f = (x: number) => clapShift(x, 0.005, 340, 0.05, 0.2);
    const peak = 340 * 0.005 - 0.4;
    expect(densityRatio(f, peak + 0.14)).toBeGreaterThan(1);
    expect(densityRatio(f, peak - 0.14)).toBeLessThan(1);
    expect(densityRatio(f, peak)).toBeCloseTo(1, 6);
  });
  it('a hum has not reached the layers ahead of its front', () => {
    expect(humShift(2, 0.005, 340, 0.05, 0.002)).toBe(0);
    expect(humShift(1, 0.005, 340, 0.05, 0.002)).not.toBe(0);
    // the layer at the speaker face repeats every period
    expect(humShift(0, 0.0105, 340, 0.05, 0.002)).toBeCloseTo(humShift(0, 0.0125, 340, 0.05, 0.002), 9);
  });
});
