import { describe, expect, it } from 'vitest';
import { massForLoops, meldeLoops } from '~/physics/harmonic';
import {
  BENCH, DRIVE, FREQ_MISCOUNT, RUNS, STRINGS, benchSpeed, gain, graphPoints, halfWaves, lengthForLoops, muFromInvNSlope, muFromSpeed,
  nodePositions, nodesForLoops, rowSpeed, runFit, runOutlier, runResult, seeded, shapeAt, speedFromFreqSlope, speedFromLengthSlope,
  spread, steadyHalfWidth, steadyLoops,
} from '~/physics/melde-lab';

describe('the bench', () => {
  it('150 g on 1.2 g/m gives 35 m/s and four loops at 50 Hz over 1.40 m', () => {
    const v = benchSpeed(BENCH.m, BENCH.mu);
    expect(v).toBeCloseTo(35, 9);
    expect(halfWaves(BENCH.f, BENCH.L, v)).toBeCloseTo(4, 9);
    expect(steadyLoops(BENCH.f, BENCH.L, v)).toBe(4);
    expect(meldeLoops(BENCH.f, BENCH.L, BENCH.m, BENCH.mu)).toBeCloseTo(4, 9);
  });
  it('a string four times heavier per metre halves v and doubles the loops', () => {
    expect(benchSpeed(BENCH.m, STRINGS.thick)).toBeCloseTo(17.5, 9);
    expect(benchSpeed(BENCH.m, STRINGS.thin)).toBeCloseTo(70, 9);
    expect(halfWaves(50, 1.4, benchSpeed(BENCH.m, STRINGS.thick))).toBeCloseTo(8, 9);
  });
  it('at resonance the envelope peaks at a/δ in the middle of each loop, with nodes at the pulley and every L/n', () => {
    const v = 35;
    expect(gain(50, 1.4, v)).toBeCloseTo(1 / DRIVE.delta, 9);
    expect(Math.abs(shapeAt(0.175, 50, 1.4, v))).toBeCloseTo(DRIVE.a / DRIVE.delta, 9);
    for (const s of nodePositions(1.4, 4).slice(1)) expect(Math.abs(shapeAt(s, 50, 1.4, v))).toBeLessThan(1e-12);
  });
  it('the vibrator end moves only by its own amplitude, never more', () => {
    for (const f of [20, 37.5, 44, 50, 61]) expect(Math.abs(shapeAt(0, f, 1.4, 35))).toBeLessThanOrEqual(DRIVE.a + 1e-12);
  });
  it('off resonance the pattern is not steady; the window is about ±2 % of the loop count', () => {
    expect(steadyLoops(44, 1.4, 35)).toBeNull();
    const w = steadyHalfWidth();
    expect(w).toBeGreaterThan(0.015);
    expect(w).toBeLessThan(0.03);
    expect(steadyLoops(50 * (1 + (0.9 * w) / 4), 1.4, 35)).toBe(4);
    expect(steadyLoops(50 * (1 + (1.1 * w) / 4), 1.4, 35)).toBeNull();
  });
  it('n loops have n + 1 nodes; L for n loops is n half wavelengths', () => {
    expect(nodesForLoops(4)).toBe(5);
    expect(nodePositions(1.4, 4)).toHaveLength(5);
    expect(lengthForLoops(50, 35, 3)).toBeCloseTo(1.05, 12);
  });
});

describe('slopes back to physics', () => {
  it('inverts each linear law exactly', () => {
    expect(speedFromFreqSlope(12.5, 1.4)).toBeCloseTo(35, 12);
    expect(speedFromLengthSlope(0.35, 50)).toBeCloseTo(35, 12);
    // 1/n = √m·√(g/μ)/(2Lf): from m = 2.4/n² kg, slope = 1/√2.4
    expect(muFromInvNSlope(1 / Math.sqrt(2.4), 1.4, 50)).toBeCloseTo(1.2e-3, 12);
    expect(muFromSpeed(0.15, 35)).toBeCloseTo(1.2e-3, 12);
    expect(massForLoops(50, 1.4, 4, 1.2e-3)).toBeCloseTo(0.15, 12);
  });
});

describe('the seeded tables', () => {
  it('the generator is deterministic and uniform-looking', () => {
    const a = seeded(3);
    const b = seeded(3);
    for (let i = 0; i < 5; i++) expect(a()).toBe(b());
    const u = spread(9, 200);
    expect(Math.min(...u)).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...u)).toBeLessThanOrEqual(1);
    expect(Math.abs(u.reduce((s, x) => s + x, 0) / u.length)).toBeLessThan(0.15);
  });
  it('the frequency run: the miscounted row is the outlier, and without it the slope gives v ≈ 35 m/s', () => {
    expect(runOutlier('freq').index).toBe(FREQ_MISCOUNT);
    expect(runOutlier('freq').ratio).toBeGreaterThan(10);
    expect(runResult('freq', [FREQ_MISCOUNT])).toBeCloseTo(35, 0);
    expect(Math.abs(runResult('freq') - 35)).toBeGreaterThan(2);
    // the miscounted row was really four loops: its f is within the window of 50 Hz
    expect(Math.abs(RUNS.freq.y[FREQ_MISCOUNT] - 50)).toBeLessThan(1);
    expect(runFit('freq', [FREQ_MISCOUNT]).intercept).toBeCloseTo(0, 0);
  });
  it('the mass run lies on a line through the origin in 1/n against √m and gives μ ≈ 1.2 g/m', () => {
    const { X, Y } = graphPoints('mass');
    expect(X).toHaveLength(Y.length);
    expect(Math.abs(runFit('mass').intercept)).toBeLessThan(0.01);
    expect(runResult('mass') / 1.2e-3).toBeCloseTo(1, 1);
  });
  it('the length run gives λ/2 ≈ 0.35 m and v ≈ 35 m/s', () => {
    expect(runFit('length').slope).toBeCloseTo(0.35, 2);
    expect(runResult('length')).toBeCloseTo(35, 0);
  });
  it('each row of the frequency run gives v = 2Lf/n near 35 m/s, except the miscounted one', () => {
    RUNS.freq.x.forEach((n, i) => {
      const v = rowSpeed(n, RUNS.freq.y[i]);
      if (i === FREQ_MISCOUNT) expect(v).toBeLessThan(30);
      else expect(Math.abs(v - 35)).toBeLessThan(1);
    });
  });
});
