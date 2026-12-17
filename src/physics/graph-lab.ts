/**
 * Lesson 0.4 (graphs and linearisation): the graphing toolbox every lab question of the course uses,
 * with measured tables from optics and waves.
 *
 * MODEL SPECIFICATION
 * - System: n readings of a law. The quantity the students set (the independent variable) is exact;
 *   the one they read (the dependent variable) carries a small deterministic scatter, the same on every
 *   load (wave-speed.ts `scatter`), so the table in the text and the points in the figure agree.
 * - The "best line" is the least-squares line of y on x (lens.ts `fitLine`), which is what a student's
 *   ruler line approximates; a law through the origin can also be fitted through it (snell-data.ts).
 * - Ignored: uncertainty in the set quantity; systematic errors other than the ones a dataset names
 *   (the fixed delay of the fibre set-up, the one careless echo reading).
 * - Failure modes: fewer than two distinct x values leaves the slope undefined (NaN); 1/x of x = 0 is ∞.
 *
 * Units are the ones the tables use: ns and m for the fibre, ms and m for the echo, m and Hz for the
 * wavelength, lx and m for the light meter, cm for the shadow.
 */

import { echoTime } from './kinematics';
import { fitLine, type Fit } from './lens';
import { shadowSize } from './light-basics';
import { fitThroughOrigin as fitOriginPts } from './snell-data';
import { SOUND, wavelength } from './wave-basics';
import { scatter } from './wave-speed';

export type { Fit } from './lens';
export type Pt = readonly [number, number];

/* ------------------------------------------------------------------ lines */

/** Least-squares line y = slope·x + intercept through the points (x[i], y[i]). */
export const bestLine = (xs: readonly number[], ys: readonly number[]): Fit => fitLine(xs.map((x, i) => [x, ys[i]] as const));

/** Least-squares slope of a line forced through the origin, y = slope·x. */
export const bestLineThroughOrigin = (xs: readonly number[], ys: readonly number[]): number => fitOriginPts(xs.map((x, i) => [x, ys[i]] as const));

/** The line through two points, as a student draws it with a ruler and reads it. */
export function lineThrough(a: Pt, b: Pt): Fit {
  const slope = (b[1] - a[1]) / (b[0] - a[0]);
  return { slope, intercept: a[1] - slope * a[0] };
}

/** The height of a line at x. */
export const lineAt = (l: Fit, x: number) => l.intercept + l.slope * x;

/** Where a line crosses the horizontal axis (y = 0). */
export const xIntercept = (l: Fit) => -l.intercept / l.slope;

/** The vertical gap of each point from a line, measured − line (positive above the line). */
export const residuals = (l: Fit, xs: readonly number[], ys: readonly number[]) => xs.map((x, i) => ys[i] - lineAt(l, x));

/** Sum of squared vertical gaps: the quantity the least-squares line makes as small as possible. */
export const sumSquares = (l: Fit, xs: readonly number[], ys: readonly number[]) => residuals(l, xs, ys).reduce((s, r) => s + r * r, 0);

/** Keep only the entries whose index is not in `drop`. */
export const without = <T>(arr: readonly T[], drop: readonly number[]) => arr.filter((_, i) => !drop.includes(i));

/**
 * The suspicious point: the one farthest from the best line through all the others, together with that
 * distance and the typical scatter of the others about their own line (root mean square). A point is an
 * outlier when its gap is many times the scatter of the rest, not when its value is the largest.
 */
export function outlier(xs: readonly number[], ys: readonly number[]): { index: number; gap: number; scatter: number; ratio: number } {
  let best = { index: -1, gap: 0, scatter: 0, ratio: -1 };
  for (let k = 0; k < xs.length; k++) {
    const ox = without(xs, [k]);
    const oy = without(ys, [k]);
    const l = bestLine(ox, oy);
    const gap = Math.abs(ys[k] - lineAt(l, xs[k]));
    const rms = Math.sqrt(sumSquares(l, ox, oy) / ox.length);
    if (gap / rms > best.ratio) best = { index: k, gap, scatter: rms, ratio: gap / rms };
  }
  return best;
}

/* -------------------------------------------------------- linearisation */

/** What goes on the horizontal axis: the set quantity itself, or a function of it. */
export type Transform = 'x' | 'x2' | 'sqrt' | 'inv' | 'inv2';
export const TRANSFORMS: Record<Transform, (x: number) => number> = {
  x: (x) => x,
  x2: (x) => x * x,
  sqrt: (x) => Math.sqrt(x),
  inv: (x) => 1 / x,
  inv2: (x) => 1 / (x * x),
};

/**
 * How far the points are from a straight line: the rms gap from their best line, as a fraction of the
 * spread of y. Near 0 for a straight graph, clearly larger for a curve.
 */
export function curvature(xs: readonly number[], ys: readonly number[]): number {
  const l = bestLine(xs, ys);
  const rms = Math.sqrt(sumSquares(l, xs, ys) / xs.length);
  return rms / (Math.max(...ys) - Math.min(...ys));
}

/* ------------------------------------------------------------------ laws */

/** Light in a fibre: a speed of 2·10⁸ m/s is 5 ns per metre. */
export const FIBRE_NS_PER_M = 1e9 / 2e8;
/** The fixed delay of the cables and the detector of the fibre set-up [ns]. */
export const FIBRE_DELAY_NS = 50;
/** Arrival time of a light pulse after a fibre of length L [m], in ns. */
export const fibreTime = (L: number) => FIBRE_DELAY_NS + FIBRE_NS_PER_M * L;

/** Echo time from a wall at distance d [m] in air, in ms (there and back: t = 2d/v). */
export const echoMs = (d: number) => echoTime(d, SOUND.air) * 1000;

/** Wavelength of a sound of frequency f [Hz] in air [m]: λ = v/f. */
export const soundWavelength = (f: number) => wavelength(SOUND.air, f);

/** Reading of a light meter at distance d [m] from a small lamp that gives 90 lx at 1 m: b = 90/d² [lx]. */
export const LAMP_LX_AT_1M = 90;
export const meterReading = (d: number) => LAMP_LX_AT_1M / (d * d);

/** Shadow of a disc of diameter 4 cm at distance a [cm] from a point source, on a screen 100 cm away. */
export const SHADOW = { h: 4, L: 100 } as const;
export const discShadow = (a: number) => shadowSize(SHADOW.h, a, SHADOW.L);

/* -------------------------------------------------------------- datasets */

export interface Dataset {
  /** the quantity the students set: the horizontal axis */
  x: number[];
  /** the quantity they read: the vertical axis */
  y: number[];
  /** the transform of x that makes the law a straight line */
  linear: Transform;
  /** slope and intercept of the true law, after that transform */
  law: Fit;
  /** index of a careless reading, if the table has one */
  outlier?: number;
}

const round = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(6));

/** A fibre spool of each length; an oscilloscope reads the arrival time to the nanosecond. */
function fibre(): Dataset {
  const L = [20, 40, 60, 80, 100, 120];
  const t = L.map((l, k) => round(fibreTime(l) + 3 * scatter(k, 3), 1));
  return { x: L, y: t, linear: 'x', law: { slope: FIBRE_NS_PER_M, intercept: FIBRE_DELAY_NS } };
}

/** Clap at a wall from six distances; a microphone and a computer read the echo time to the millisecond. */
const ECHO_OUTLIER = 3;
const ECHO_LATE_MS = 60;
function echo(): Dataset {
  const d = [20, 40, 60, 80, 100, 120];
  const t = d.map((x, k) => round(echoMs(x) + 3 * scatter(k, 5) + (k === ECHO_OUTLIER ? ECHO_LATE_MS : 0), 1));
  return { x: d, y: t, linear: 'x', law: { slope: echoMs(1), intercept: 0 }, outlier: ECHO_OUTLIER };
}

/** A loudspeaker at six frequencies; the wavelength is read with two microphones, to the centimetre. */
function sound(): Dataset {
  const f = [200, 300, 400, 500, 600, 800];
  const lam = f.map((x, k) => round(soundWavelength(x) * (1 + 0.02 * scatter(k, 18)), 0.01));
  return { x: f, y: lam, linear: 'inv', law: { slope: SOUND.air, intercept: 0 } };
}

/** A light meter at six distances from a small lamp in a dark room, read to 1 lx. */
function light(): Dataset {
  const d = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const b = d.map((x, k) => round(meterReading(x) * (1 + 0.03 * scatter(k, 18)), 1));
  return { x: d, y: b, linear: 'inv2', law: { slope: LAMP_LX_AT_1M, intercept: 0 } };
}

export type DatasetId = 'fibre' | 'echo' | 'sound' | 'light';
export const DATASETS: Record<DatasetId, Dataset> = {
  fibre: fibre(),
  echo: echo(),
  sound: sound(),
  light: light(),
};
