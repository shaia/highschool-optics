/**
 * Chapter 2 (waves around us, the 10th-grade entry): wave speed, sound, echo, and a first look at
 * v = fλ. Calculations are uniform motion (./kinematics); this file adds the wave quantities and the
 * speeds the lessons use.
 */
import { fitLine } from './lens';

/**
 * Speeds of sound in m/s, rounded as a textbook gives them. Air at about 20 °C; the Bagrut usually
 * gives 340 m/s. Water about 1500, steel about 5000 (longitudinal, in a long rod).
 */
export const SOUND = {
  air: 340,
  water: 1500,
  wood: 3500,
  steel: 5000,
} as const;

/** The speed of sound in air rises about 0.6 m/s per degree: v ≈ 331 + 0.6·T (T in °C). */
export const soundInAir = (T: number) => 331 + 0.6 * T;

/** Range of human hearing, Hz. */
export const HEARING = { min: 20, max: 20_000 } as const;

// ---------------------------------------------------------------------------------------------------
// Periodic waves

export const frequency = (T: number) => 1 / T;
export const period = (f: number) => 1 / f;
/** n full oscillations counted in a time t: f = n/t. */
export const frequencyFromCount = (n: number, t: number) => n / t;

/** In one period the wave moves one wavelength: v = λ/T = f·λ. */
export const waveSpeed = (f: number, lambda: number) => f * lambda;
export const wavelength = (v: number, f: number) => v / f;
export const frequencyOf = (v: number, lambda: number) => v / lambda;

/** n wavelengths fit in a length ℓ (crest-to-crest counted on a photo): λ = ℓ/n. */
export const wavelengthFromCount = (length: number, n: number) => length / n;

/**
 * Wave speed on a stretched string or spring, v = √(F/μ): the medium sets the speed. Used only
 * qualitatively in chapter 2 (pull harder → faster; heavier rope → slower).
 */
export const stringSpeed = (tension: number, massPerLength: number) => Math.sqrt(tension / massPerLength);

// ---------------------------------------------------------------------------------------------------
// Measuring a speed from data

export interface SpeedFit {
  /** speed: slope of position against time */
  v: number;
  /** position at t = 0 */
  x0: number;
}

/** Best straight line through (t, x) readings of a moving pulse: its slope is the speed. */
export function speedFromReadings(pts: readonly (readonly [number, number])[]): SpeedFit {
  const f = fitLine(pts);
  return { v: f.slope, x0: f.intercept };
}

// ---------------------------------------------------------------------------------------------------
// Shapes the figures draw (displacement y across the medium at position x, time t)

/** A single bump moving at speed v: y = A·exp(−((x − x0 − v·t)/w)²). Its shape never changes. */
export const pulseAt = (x: number, t: number, A: number, w: number, x0: number, v: number) =>
  A * Math.exp(-(((x - x0 - v * t) / w) ** 2));

/**
 * A periodic wave moving in +x: y = A·sin(2π(x/λ − f·t)). Every point repeats each period T = 1/f;
 * the pattern repeats every λ; in one period it moves one λ.
 */
export const sineAt = (x: number, t: number, A: number, lambda: number, f: number) =>
  A * Math.sin(2 * Math.PI * (x / lambda - f * t));
