import { describe, expect, it } from 'vitest';
import {
  SOUND, frequency, pulseAt, sineAt, frequencyFromCount, frequencyOf, period, soundInAir, speedFromReadings, stringSpeed, waveSpeed,
  wavelength, wavelengthFromCount,
} from '../../src/physics/wave-basics';
import { C } from '../../src/physics/light-basics';

describe('periodic waves', () => {
  it('f = 1/T and n/t', () => {
    expect(frequency(0.02)).toBeCloseTo(50, 12);
    expect(period(440)).toBeCloseTo(1 / 440, 15);
    expect(frequencyFromCount(30, 10)).toBe(3);
  });
  it('v = fλ, and its two inverses', () => {
    expect(waveSpeed(2, 1.5)).toBe(3);
    expect(wavelength(SOUND.air, 440)).toBeCloseTo(0.773, 3);
    expect(frequencyOf(SOUND.air, 17)).toBe(20);
    expect(wavelength(SOUND.air, 20_000)).toBeCloseTo(0.017, 4);
  });
  it('FM radio at 100 MHz has λ = 3 m', () => {
    expect(wavelength(C, 100e6)).toBeCloseTo(3, 12);
  });
  it('a sound keeps its frequency when it enters water and its wavelength grows with the speed', () => {
    const f = 1000;
    expect(wavelength(SOUND.water, f) / wavelength(SOUND.air, f)).toBeCloseTo(SOUND.water / SOUND.air, 12);
  });
  it('counts wavelengths on a photo', () => {
    expect(wavelengthFromCount(1.2, 4)).toBeCloseTo(0.3, 12);
  });
});

describe('speeds', () => {
  it('sound in air at 20 °C is about 343 m/s', () => {
    expect(soundInAir(20)).toBe(343);
    expect(soundInAir(0)).toBe(331);
  });
  it('pulling a string four times harder doubles the wave speed', () => {
    expect(stringSpeed(40, 0.1) / stringSpeed(10, 0.1)).toBeCloseTo(2, 12);
  });
  it('the slope of position against time is the speed', () => {
    const pts = [0, 0.1, 0.2, 0.3, 0.4].map((t) => [t, 0.5 + 2.4 * t] as const);
    const f = speedFromReadings(pts);
    expect(f.v).toBeCloseTo(2.4, 12);
    expect(f.x0).toBeCloseTo(0.5, 12);
  });
});

describe('wave shapes', () => {
  it('a pulse keeps its shape and moves vt', () => {
    expect(pulseAt(3, 2, 1, 0.5, 1, 1)).toBeCloseTo(pulseAt(1, 0, 1, 0.5, 1, 1), 12);
    expect(pulseAt(1, 0, 0.2, 0.5, 1, 1)).toBe(0.2);
  });
  it('a periodic wave moves one wavelength each period', () => {
    const [A, l, f] = [1, 2, 5];
    expect(sineAt(0.3 + l, 0.04 + 1 / f, A, l, f)).toBeCloseTo(sineAt(0.3, 0.04, A, l, f), 12);
    expect(sineAt(0.3 + l / 2, 0.04 + 1 / (2 * f), A, l, f)).toBeCloseTo(sineAt(0.3, 0.04, A, l, f), 12);
  });
});
