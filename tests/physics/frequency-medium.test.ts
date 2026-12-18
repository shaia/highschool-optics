import { describe, expect, it } from 'vitest';
import {
  LABS, crestTimes, crestsPassed, cyclesMade, frontAt, heardFrequency, jointArrival, jointAt, jointFeatures, jointFront, jointParts,
  jointWave, jointWavelengths, lambdaLine, lambdaSlopeThroughOrigin, lightWavelengthIn, oscillationsAt, periodSegment, products, startedAt,
  startedFeatures, transmittedAmplitude, wavelengthAhead, wavelengthBehind,
} from '~/physics/frequency-medium';
import { displacementAt, harmonic } from '~/physics/harmonic';

// the chapter's grid wave: A = 2 cm, λ = 8 cm, T = 4 s → v = 2 cm/s
const w = harmonic(2, 8, 4);

describe('a source that starts at t = 0', () => {
  it('in one period makes one wavelength, and the front moves one wavelength', () => {
    for (const n of [1, 2, 3, 4]) {
      expect(frontAt(w, 4 * n)).toBe(8 * n);
      expect(cyclesMade(w, 4 * n)).toBe(n);
    }
    expect(frontAt(w, 10)).toBe(20);
  });
  it('the stretch made in the first period is always the one at the front', () => {
    expect(periodSegment(w, 1, 4)).toEqual([0, 8]);
    expect(periodSegment(w, 1, 8)).toEqual([8, 16]);
    expect(periodSegment(w, 2, 8)).toEqual([0, 8]);
    expect(periodSegment(w, 3, 8)).toBeNull();
  });
  it('the rope is still beyond the front, and the wave is continuous at it', () => {
    expect(startedAt(w, 21, 10)).toBe(0);
    expect(startedAt(w, 19.999, 10)).toBeCloseTo(0, 2);
    expect(startedAt(w, 18, 10)).toBeCloseTo(2, 12);
  });
  it('a point sees one crest per period, starting after the front arrives', () => {
    expect(crestTimes(w, 12, 0, 16)).toEqual([7, 11, 15]);
    // two periods after the front reached P: two crests, a length 2λ = vΔt of wave
    expect(crestsPassed(w, 12, 6, 14)).toBe(2);
  });
  it('the features of the started wave stop at the front', () => {
    const f = startedFeatures(w, 10, 0, 32);
    expect(f.at(-1)).toEqual({ x: 18, kind: 'crest' });
    expect(f.filter((p) => p.kind === 'crest').map((p) => p.x)).toEqual([2, 10, 18]);
  });
});

describe('a joint between two ropes', () => {
  const j = jointWave(2, 4, 2, 1, 12);
  it('keeps the period and scales the wavelength with the speed', () => {
    expect(jointWavelengths(j)).toEqual([8, 4]);
    expect(jointArrival(j, 12)).toBe(6);
    expect(jointFront(j, 20)).toBe(26);
  });
  it('is continuous at the joint, and the two sides oscillate with the same period', () => {
    for (const t of [7, 9.3, 15]) expect(jointAt(j, 12 + 1e-9, t)).toBeCloseTo(jointAt(j, 12, t), 6);
    // once the wave is there, every point repeats every T = 4 s, on both ropes
    for (const x of [8, 20]) expect(jointAt(j, x, 18 + 4)).toBeCloseTo(jointAt(j, x, 18), 9);
    expect(oscillationsAt(j, 8, 20)).toBe(4);
    expect(oscillationsAt(j, 20, 20)).toBe(1.5);
  });
  it('crests are λ2 apart on the second rope', () => {
    const crests = jointFeatures(j, 20, 0, 30).filter((p) => p.kind === 'crest');
    expect(crests.filter((p) => p.rope === 2).map((p) => p.x)).toEqual([13, 17, 21, 25]);
    expect(crests.filter((p) => p.rope === 1).map((p) => p.x)).toEqual([6]);
  });
  it('the true transmitted amplitude is τA (beyond the Bagrut)', () => {
    expect(transmittedAmplitude(j)).toBeCloseTo(4 / 3, 12);
    const [, w2] = jointParts(j, true);
    expect(w2.A).toBeCloseTo(4 / 3, 12);
  });
  it('from heavy to light the wavelength grows', () => {
    const r = jointWave(2, 4, 1, 2, 12);
    expect(jointWavelengths(r)).toEqual([4, 8]);
    expect(jointFront(r, 20)).toBe(28);
  });
});

describe('light, a moving source and the lab tables', () => {
  it('light keeps f and λ shrinks by n', () => {
    expect(lightWavelengthIn(600, 1.5)).toBeCloseTo(400, 12);
  });
  it('a moving source stretches the wavelength behind it and squeezes it ahead', () => {
    expect(wavelengthBehind(330, 2, 500)).toBeCloseTo(0.664, 12);
    expect(wavelengthAhead(330, 2, 500)).toBeCloseTo(0.656, 12);
    expect(heardFrequency(330, 0.664)).toBeCloseTo(496.99, 2);
  });
  it('λ against 1/f is a line through about the origin whose slope is v', () => {
    for (const t of Object.values(LABS)) {
      const l = lambdaLine(t);
      expect(Math.abs(l.slope - t.v) / t.v).toBeLessThan(0.05);
      expect(Math.abs(lambdaSlopeThroughOrigin(t) - t.v) / t.v).toBeLessThan(0.03);
      for (const p of products(t)) expect(Math.abs(p - t.v) / t.v).toBeLessThan(0.04);
    }
    expect(LABS.ultrasound.lambda).toEqual([0.0741, 0.0607, 0.0501, 0.0378, 0.0299, 0.0252]);
  });
  it('displacementAt agrees with the started wave behind the front', () => {
    expect(startedAt(w, 3, 9)).toBeCloseTo(displacementAt(w, 3, 9), 12);
  });
});
