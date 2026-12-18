/**
 * Lesson 7.6 (Melde's experiment and strings): the bench of the school lab, what the eye sees on the string,
 * three measured tables with a realistic scatter, and the straight lines a student fits to them.
 *
 * MODEL SPECIFICATION
 * - System: a string of linear density μ runs from an electric vibrator (frequency f) over a pulley at distance
 *   L; a mass m hangs from it, so the tension is F = mg and the wave speed v = √(F/μ) (given, not derived).
 * - The vibrator end moves a little (amplitude a), the pulley end does not. The driven, lightly damped string
 *   then has the envelope  E(s) = a·|sin k(L − s)| / √(sin²kL + δ²),  k = 2πf/v,  s = distance from the
 *   vibrator. When L is a whole number n of half wavelengths (sin kL = 0) the envelope peaks at a/δ: n loops,
 *   steady and large. Elsewhere it stays near a: a small, shapeless shiver. A pattern counts as "steady" while
 *   the envelope is at least half its peak, |sin kL| ≤ √3·δ: |2Lf/v − n| ≤ 0.022, so ±0.022/n relative in f
 *   (±0.28 Hz at 4 loops and 50 Hz) and twice that in m. Judging "steady" by eye within that window, plus reading
 *   the scale, is the scatter of the tables below.
 * - Ignored: the stretch of the string under tension, friction in the pulley, the mass of the string beyond
 *   the pulley, the vibrator end being a node only approximately (its amplitude a is ≪ a/δ).
 * - Tables: the quantity the students set is exact; the one they adjust carries a deterministic scatter from
 *   a seeded generator (mulberry32), the same on every load, so the text, the figure and the questions agree.
 *   One table has a miscounted row (nodes counted as loops), the outlier of lesson 0.4.
 * - Units: SI (m, kg, Hz, N, kg/m). g = 9.8 m/s² (harmonic.ts G).
 *
 * The bench: L = 1.40 m, f = 50 Hz (the mains vibrator), μ = 1.2 g/m, m = 150 g → F = 1.47 N, v = 35 m/s,
 * λ = 0.70 m, n = 4 loops; f_n = 12.5·n Hz; the mass for n loops at 50 Hz is m = 2.4/n² kg.
 */

import { bestLine, outlier, type Fit } from './graph-lab';
import { G, harmonicFrequency, massForLoops, meldeSpeed, meldeStringSpeed } from './harmonic';

export type { Fit } from './graph-lab';

/** The lab bench of the lesson. */
export const BENCH = { L: 1.4, f: 50, m: 0.15, mu: 1.2e-3 } as const;

/** Strings on the bench [kg/m]: thin, the lesson's string, and one four times heavier per metre. */
export const STRINGS = { thin: 0.3e-3, standard: 1.2e-3, thick: 4.8e-3 } as const;
export type StringId = keyof typeof STRINGS;

/** The vibrator end's own amplitude [m] and the damping that limits the peak (peak = a/δ). */
export const DRIVE = { a: 0.002, delta: 0.04 } as const;

/* ------------------------------------------------------------------ the string on the bench */

/** v on the bench for a hanging mass m [kg] and a string μ [kg/m]: √(mg/μ). */
export const benchSpeed = (m: number, mu: number, g = G) => meldeStringSpeed(m, mu, g);

/** How many half wavelengths fit in L: x = 2Lf/v. A steady pattern needs x close to a whole number. */
export const halfWaves = (f: number, L: number, v: number) => (2 * L * f) / v;

/** The envelope's height at the middle of a loop, relative to the vibrator's own amplitude: 1/√(sin²kL + δ²). */
export function gain(f: number, L: number, v: number, delta: number = DRIVE.delta): number {
  const s = Math.sin(Math.PI * halfWaves(f, L, v));
  return 1 / Math.sqrt(s * s + delta * delta);
}

/**
 * The string's displacement amplitude at a distance s from the vibrator, with its sign (the string at the moment
 * the vibrator is at its top). Multiply by cos(2πft) for the motion. Its absolute value is the envelope the eye
 * sees as a blurred band.
 */
export function shapeAt(s: number, f: number, L: number, v: number, a: number = DRIVE.a, delta: number = DRIVE.delta): number {
  const k = (2 * Math.PI * f) / v;
  const skl = Math.sin(k * L);
  const sign = skl < 0 ? -1 : 1;
  return (sign * a * Math.sin(k * (L - s))) / Math.sqrt(skl * skl + delta * delta);
}

/** Is the pattern steady (envelope at least half of its peak)? Returns the number of loops n, or null. */
export function steadyLoops(f: number, L: number, v: number, delta: number = DRIVE.delta): number | null {
  const x = halfWaves(f, L, v);
  const n = Math.round(x);
  if (n < 1) return null;
  return Math.abs(Math.sin(Math.PI * x)) <= Math.sqrt(3) * delta + 1e-12 ? n : null;
}

/** Half-width of the steady window, in units of x = 2Lf/v: |x − n| ≤ this. */
export const steadyHalfWidth = (delta: number = DRIVE.delta) => Math.asin(Math.sqrt(3) * delta) / Math.PI;

/** Where the nodes are, measured from the vibrator, for n loops in L (the vibrator end counted as a node). */
export const nodePositions = (L: number, n: number) => Array.from({ length: n + 1 }, (_, i) => (i * L) / n);

/** Counting nodes instead of loops: n loops have n + 1 nodes, both ends included. */
export const nodesForLoops = (n: number) => n + 1;

/** The length L that gives n loops at frequency f and speed v: L = n·v/(2f) = n·λ/2. */
export const lengthForLoops = (f: number, v: number, n: number) => (n * v) / (2 * f);

/* ------------------------------------------------------------------ from a fitted slope back to physics */

/** f against n: slope = v/(2L), so v = 2L·slope. */
export const speedFromFreqSlope = (slope: number, L: number) => 2 * L * slope;
/** L against n: slope = λ/2 = v/(2f), so v = 2f·slope. */
export const speedFromLengthSlope = (slope: number, f: number) => 2 * f * slope;
/** 1/n against √m: 1/n = √(g/μ)·√m/(2Lf), so μ = g/(2Lf·slope)². */
export const muFromInvNSlope = (slope: number, L: number, f: number, g = G) => g / (2 * L * f * slope) ** 2;
/** μ from v and the tension: F/v². */
export const muFromSpeed = (m: number, v: number, g = G) => (m * g) / (v * v);

/* ------------------------------------------------------------------ seeded scatter */

/** mulberry32: a small seeded generator, uniform in [0, 1). Deterministic, so every page load shows the same table. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** n numbers in [−1, 1] from the seed. */
export const spread = (seed: number, n: number) => {
  const r = seeded(seed);
  return Array.from({ length: n }, () => 2 * r() - 1);
};

const round = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(6));

/* ------------------------------------------------------------------ three tables */

export interface MeldeTable {
  /** what the students set, and what they read */
  x: number[];
  y: number[];
  /** index of a miscounted row, if there is one */
  outlier?: number;
}

/**
 * Run 1, a signal generator drives the vibrator: L = 1.40 m and m = 150 g fixed, f raised until n loops are
 * steady, n = 1 … 6; f read to 0.1 Hz, within ±1.2 %. In row 5 the team counted the five
 * nodes of a four-loop pattern and wrote n = 5 at the four-loop frequency.
 */
export const FREQ_MISCOUNT = 4;
function freqRun(): MeldeTable {
  const v = benchSpeed(BENCH.m, BENCH.mu);
  const n = [1, 2, 3, 4, 5, 6];
  const u = spread(7, n.length);
  const f = n.map((k, i) => {
    // the row labelled 5 is really 4 loops: nodesForLoops(4) = 5 nodes were counted
    const loops = i === FREQ_MISCOUNT ? k - 1 : k;
    return round(harmonicFrequency(BENCH.L, loops, v) * (1 + 0.012 * u[i]), 0.1);
  });
  return { x: n, y: f, outlier: FREQ_MISCOUNT };
}

/** Run 2, the 50-Hz vibrator, L = 1.40 m: the mass that gives a steady n = 2 … 7; m read to the gram, ±2 %. */
function massRun(): MeldeTable {
  const n = [2, 3, 4, 5, 6, 7];
  const u = spread(11, n.length);
  const m = n.map((k, i) => round(massForLoops(BENCH.f, BENCH.L, k, BENCH.mu) * (1 + 0.02 * u[i]), 0.001));
  return { x: n, y: m };
}

/** Run 3, the 50-Hz vibrator and m = 150 g: the pulley moved until n = 1 … 5 loops are steady; L read to the cm. */
function lengthRun(): MeldeTable {
  const v = benchSpeed(BENCH.m, BENCH.mu);
  const n = [1, 2, 3, 4, 5];
  const u = spread(5, n.length);
  const L = n.map((k, i) => round(lengthForLoops(BENCH.f, v, k) + 0.012 * u[i], 0.01));
  return { x: n, y: L };
}

/**
 * Any frequency run, for practice tables: string μ over L with mass m, f raised until n loops are steady, read to
 * 0.1 Hz within ±rel. Returns the rows and the best line of f against n.
 */
export function makeFreqRun(L: number, m: number, mu: number, ns: readonly number[], seed: number, rel = 0.015): MeldeTable & { fit: Fit } {
  const v = benchSpeed(m, mu);
  const u = spread(seed, ns.length);
  const y = ns.map((k, i) => round(harmonicFrequency(L, k, v) * (1 + rel * u[i]), 0.1));
  return { x: [...ns], y, fit: bestLine([...ns], y) };
}

export type RunId = 'freq' | 'mass' | 'length';
export const RUNS: Record<RunId, MeldeTable> = { freq: freqRun(), mass: massRun(), length: lengthRun() };

/** The points as they are graphed: f–n, (1/n)–√m, L–n. */
export function graphPoints(run: RunId): { X: number[]; Y: number[] } {
  const t = RUNS[run];
  if (run === 'mass') return { X: t.y.map((m) => Math.sqrt(m)), Y: t.x.map((n) => 1 / n) };
  return { X: t.x, Y: t.y };
}

/** The best line through a run, without the indices in `drop`. */
export function runFit(run: RunId, drop: readonly number[] = []): Fit {
  const { X, Y } = graphPoints(run);
  const keep = X.map((_, i) => i).filter((i) => !drop.includes(i));
  return bestLine(
    keep.map((i) => X[i]),
    keep.map((i) => Y[i]),
  );
}

/** The suspicious row of a run (lesson 0.4 `outlier`). */
export const runOutlier = (run: RunId) => {
  const { X, Y } = graphPoints(run);
  return outlier(X, Y);
};

/** The physical result of each run's best line: v [m/s] for freq and length, μ [kg/m] for mass. */
export function runResult(run: RunId, drop: readonly number[] = []): number {
  const fit = runFit(run, drop);
  if (run === 'freq') return speedFromFreqSlope(fit.slope, BENCH.L);
  if (run === 'length') return speedFromLengthSlope(fit.slope, BENCH.f);
  return muFromInvNSlope(fit.slope, BENCH.L, BENCH.f);
}

/** v from one row of the frequency run, as a student computes it: 2Lf/n. */
export const rowSpeed = (n: number, f: number, L: number = BENCH.L) => meldeSpeed(f, L, n);
