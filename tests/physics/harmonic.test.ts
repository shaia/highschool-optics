import { describe, expect, it } from 'vitest';
import {
  allowedFrequencies, antiPhase, antinodesIn, cyclesApart, displacementAt, featuresAt, fundamental, harmonic, harmonicFrequency,
  harmonicWavelength, historyOf, inPhase, interferenceKind, massForLoops, maxParticleSpeed, meldeLoops, meldeSpeed, meldeStringSpeed,
  modeOf, motionAt, muFromMelde, nodesIn, openEndFrequency, particleVelocityAt, phaseDiff, reducedPhase, resultantAmplitude, shiftIn,
  snapshotAt, speedOf, standingAmplitudeAt, standingAt, standingParts, sumAt, tensionFromMass, wavelengthInNewMedium,
} from '~/physics/harmonic';

// the grid wave of the chapter: A = 2 cm, λ = 8 cm, T = 4 s → v = 2 cm/s
const w = harmonic(2, 8, 4);

describe('one harmonic wave', () => {
  it('moves at λ/T', () => {
    expect(speedOf(w)).toBe(2);
  });
  it('repeats in space every λ and in time every T', () => {
    for (const [x, t] of [[1, 0.3], [2.5, 1.7], [6, 3.1]]) {
      expect(displacementAt(w, x + 8, t)).toBeCloseTo(displacementAt(w, x, t), 12);
      expect(displacementAt(w, x, t + 4)).toBeCloseTo(displacementAt(w, x, t), 12);
    }
  });
  it('a snapshot at t + Δt is the one at t shifted by vΔt in the direction of travel', () => {
    const left = harmonic(2, 8, 4, -1, 0.7);
    for (const wave of [w, left]) {
      const s = shiftIn(wave, 1.5);
      for (const x of [0, 1.3, 5, 7.9]) expect(displacementAt(wave, x + s, 2.5)).toBeCloseTo(displacementAt(wave, x, 1), 12);
    }
    expect(shiftIn(left, 1.5)).toBe(-3);
  });
  it('at t = 0 a right-moving wave has a trough at x = 2, rest moving down at x = 0... on an 8-cm grid', () => {
    // y(x,0) = 2·sin(−2πx/8): x = 2 → −2 (trough), x = 6 → +2 (crest), x = 0 and 4 at rest
    expect(featuresAt(w, 0, 0, 8)).toEqual([
      { x: 0, kind: 'rest-up' },
      { x: 2, kind: 'trough' },
      { x: 4, kind: 'rest-down' },
      { x: 6, kind: 'crest' },
      { x: 8, kind: 'rest-up' },
    ]);
    expect(displacementAt(w, 6, 0)).toBeCloseTo(2, 12);
  });
  it('each feature found really is that feature', () => {
    const wave = harmonic(1.5, 6, 3, -1, 1.1);
    for (const { x, kind } of featuresAt(wave, 0.8, -3, 14)) {
      const y = displacementAt(wave, x, 0.8);
      if (kind === 'crest') expect(y).toBeCloseTo(1.5, 9);
      if (kind === 'trough') expect(y).toBeCloseTo(-1.5, 9);
      if (kind === 'rest-up') expect(particleVelocityAt(wave, x, 0.8)).toBeGreaterThan(0);
      if (kind === 'rest-down') expect(particleVelocityAt(wave, x, 0.8)).toBeLessThan(0);
    }
  });
  it('a particle just ahead of a crest is moving up for a right-moving wave (the crest is coming)', () => {
    // crest at x = 6 at t = 0; the point x = 7 is ahead of it (the wave moves right)
    expect(motionAt(w, 7, 0)).toBe('up');
    expect(motionAt(w, 5, 0)).toBe('down');
    expect(motionAt(w, 6, 0)).toBe('rest');
    // the same picture moving left: the directions swap
    const mirror = harmonic(2, 8, 4, -1, Math.PI);
    for (const x of [1, 2.5, 6, 7]) expect(displacementAt(mirror, x, 0)).toBeCloseTo(displacementAt(w, x, 0), 12);
    expect(motionAt(mirror, 7, 0)).toBe('down');
    expect(motionAt(mirror, 5, 0)).toBe('up');
  });
  it('a particle oscillates with the period of the source and covers 4A per period', () => {
    const h = historyOf(w, 3, 0, 4, 400);
    expect(Math.max(...h.map(([, y]) => y))).toBeCloseTo(2, 3);
    expect(h[0][1]).toBeCloseTo(h[h.length - 1][1], 12);
    expect(maxParticleSpeed(w)).toBeCloseTo(Math.PI, 12);
  });
  it('snapshot samples the curve', () => {
    const s = snapshotAt(w, 1, 0, 8, 8);
    expect(s).toHaveLength(9);
    expect(s[3][1]).toBeCloseTo(displacementAt(w, 3, 1), 12);
  });
});

describe('phase between two points', () => {
  it('2π·Δx/λ, in cycles Δx/λ', () => {
    expect(phaseDiff(2, 8)).toBeCloseTo(Math.PI / 2, 12);
    expect(cyclesApart(12, 8)).toBe(1.5);
    expect(reducedPhase(phaseDiff(20, 8))).toBeCloseTo(Math.PI, 9);
  });
  it('in phase at whole wavelengths, opposite at odd half wavelengths', () => {
    expect(inPhase(16, 8)).toBe(true);
    expect(inPhase(12, 8)).toBe(false);
    expect(antiPhase(12, 8)).toBe(true);
    expect(antiPhase(4, 8)).toBe(true);
    expect(antiPhase(8, 8)).toBe(false);
    // and the physics agrees: x = 1 and x = 13 always opposite
    for (const t of [0.2, 1.1, 3.3]) expect(displacementAt(w, 13, t)).toBeCloseTo(-displacementAt(w, 1, t), 12);
  });
});

describe('changing medium', () => {
  it('keeps f, so λ scales with v', () => {
    expect(wavelengthInNewMedium(0.4, 2, 5)).toBeCloseTo(1, 12);
  });
});

describe('superposition', () => {
  it('two equal-frequency waves add to √(A1² + A2² + 2A1A2 cosΔφ)', () => {
    expect(resultantAmplitude(2, 2, 0)).toBe(4);
    expect(resultantAmplitude(2, 2, Math.PI)).toBe(0);
    expect(resultantAmplitude(3, 4, Math.PI / 2)).toBeCloseTo(5, 12);
    expect(resultantAmplitude(3, 1, Math.PI)).toBeCloseTo(2, 12);
    // check against the sum of two waves in the same direction
    const a = harmonic(3, 8, 4, 1, 0);
    const b = harmonic(4, 8, 4, 1, Math.PI / 2);
    let peak = 0;
    for (let i = 0; i <= 800; i++) peak = Math.max(peak, sumAt([a, b], 1.7, (4 * i) / 800));
    expect(peak).toBeCloseTo(5, 3);
  });
  it('names the kind of interference', () => {
    expect(interferenceKind(0)).toBe('constructive');
    expect(interferenceKind(4 * Math.PI)).toBe('constructive');
    expect(interferenceKind(3 * Math.PI)).toBe('destructive');
    expect(interferenceKind(1)).toBe('partial');
  });
});

describe('standing waves', () => {
  it('is the sum of two equal waves moving opposite ways', () => {
    for (const xNode of [0, 1.5]) {
      const [a, b] = standingParts(2, 8, 4, xNode);
      for (const [x, t] of [[0.7, 0.3], [3, 1.9], [5.5, 2.6]]) expect(sumAt([a, b], x, t)).toBeCloseTo(standingAt(2, 8, 4, x, t, xNode), 12);
    }
  });
  it('nodes every λ/2, antinodes halfway between, antinode amplitude 2A', () => {
    expect(nodesIn(8, 0, 16)).toEqual([0, 4, 8, 12, 16]);
    expect(antinodesIn(8, 0, 16)).toEqual([2, 6, 10, 14]);
    expect(nodesIn(8, 0, 10, 1)).toEqual([1, 5, 9]);
    expect(standingAmplitudeAt(2, 8, 2)).toBe(4);
    expect(standingAmplitudeAt(2, 8, 4)).toBe(0);
    for (const t of [0.1, 1.3, 2.9]) expect(standingAt(2, 8, 4, 12, t)).toBeCloseTo(0, 12);
  });
  it('the whole rope is flat twice per period', () => {
    for (const x of [1, 2, 3.3]) expect(standingAt(2, 8, 4, x, 1)).toBeCloseTo(0, 12);
  });
});

describe('a string tied at both ends', () => {
  it('fits whole half wavelengths: λn = 2L/n, fn = n·v/2L', () => {
    expect(harmonicWavelength(1.2, 3)).toBeCloseTo(0.8, 12);
    expect(fundamental(0.65, 286)).toBeCloseTo(220, 9);
    expect(harmonicFrequency(0.65, 2, 286)).toBeCloseTo(440, 9);
    expect(allowedFrequencies(0.65, 286, 700).map((f) => Math.round(f))).toEqual([220, 440, 660]);
    expect(modeOf(660, 0.65, 286)).toBe(3);
    expect(modeOf(500, 0.65, 286)).toBeNull();
  });
  it('the allowed wave has nodes at both ends', () => {
    const L = 1.2;
    const lam = harmonicWavelength(L, 3);
    expect(nodesIn(lam, 0, L)).toEqual([0, 0.4, 0.8, 1.2]);
  });
  it('one free end (beyond the Bagrut): odd quarter wavelengths', () => {
    expect(openEndFrequency(1, 1, 400)).toBe(100);
    expect(openEndFrequency(1, 2, 400)).toBe(300);
  });
});

describe("Melde's experiment", () => {
  // vibrator 50 Hz, 1.20 m to the pulley, string 1.0 g/m
  const f = 50;
  const L = 1.2;
  const mu = 1e-3;
  it('v from the loops: 2Lf/n', () => {
    expect(meldeSpeed(f, L, 3)).toBeCloseTo(40, 12);
  });
  it('the mass for n loops gives exactly n loops back', () => {
    for (const n of [1, 2, 3, 4, 6]) {
      const m = massForLoops(f, L, n, mu);
      expect(meldeLoops(f, L, m, mu)).toBeCloseTo(n, 9);
      expect(meldeStringSpeed(m, mu)).toBeCloseTo(meldeSpeed(f, L, n), 9);
    }
    // 3 loops: v = 40 m/s → F = μv² = 1.6 N → m = 1.6/9.8 kg
    expect(massForLoops(f, L, 3, mu)).toBeCloseTo(1.6 / 9.8, 12);
    expect(tensionFromMass(1.6 / 9.8)).toBeCloseTo(1.6, 12);
  });
  it('μ from one reading', () => {
    expect(muFromMelde(f, L, 3, 1.6 / 9.8)).toBeCloseTo(mu, 12);
  });
  it('quadrupling the mass halves the number of loops', () => {
    const m = massForLoops(f, L, 4, mu);
    expect(meldeLoops(f, L, 4 * m, mu)).toBeCloseTo(2, 12);
  });
});
