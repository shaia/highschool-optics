/**
 * Lesson 2.2 (the speed of a wave): the media the figures use, stopwatch readings with a little scatter,
 * two pulses sent toward each other, earthquake P and S waves, and water waves in shallow water.
 *
 * Every calculation is uniform motion (./kinematics); the medium sets the speed (./wave-basics stringSpeed,
 * which the lesson uses only to rank ropes, never as a formula the student must know).
 */
import { distanceFromDelay, meetTime, positionAt } from './kinematics';
import { stringSpeed } from './wave-basics';

/** Mass per metre of the two ropes in the figures [kg/m]: a light spring and a rope four times heavier. */
export const ROPE = { light: 0.25, heavy: 1.0 } as const;

/**
 * Speed of a pulse on the figures' rope [m/s] for a tension F [N]. With these masses the round tensions
 * 4, 9 and 16 N give 4, 6 and 8 m/s on the light rope and 2, 3 and 4 m/s on the heavy one.
 */
export const ropeSpeed = (tension: number, heavy: boolean) => stringSpeed(tension, heavy ? ROPE.heavy : ROPE.light);

/**
 * A deterministic scatter in [−1, 1] for reading k of run `seed`: the "reaction time" of a student who
 * starts and stops a stopwatch by hand. Deterministic, so a figure and a lesson table agree.
 */
export function scatter(k: number, seed: number): number {
  const s = Math.sin((k + 1) * 12.9898 + seed * 78.233) * 43758.5453;
  return 2 * (s - Math.floor(s)) - 1;
}

/**
 * Stopwatch readings of a pulse that leaves x0 at t = 0 with speed v: for each marker x, the time the pulse
 * passed it, plus a human scatter of at most `spread` seconds, rounded to the hundredths a stopwatch shows.
 * Returns [t, x] pairs, ready for speedFromReadings.
 */
export function stopwatchReadings(markers: readonly number[], v: number, opts: { x0?: number; spread?: number; seed?: number } = {}): [number, number][] {
  const x0 = opts.x0 ?? 0;
  const spread = opts.spread ?? 0.04;
  const seed = opts.seed ?? 1;
  return markers.map((x, k) => {
    const t = (x - x0) / v + spread * scatter(k, seed);
    return [Math.round(t * 100) / 100, x];
  });
}

/** Where the peak of a pulse is at time t when it left x0 at t = 0 (kept for symmetry with positionAt). */
export const peakAt = (x0: number, v: number, t: number) => positionAt(x0, v, t);

export interface Meeting {
  /** time after the first pulse was sent [s] */
  t: number;
  /** position measured from the end that sent the first pulse [m] */
  x: number;
}

/**
 * Two pulses sent toward each other on a rope of length L: the first from x = 0 at t = 0 with speed v1, the
 * second from x = L at t = delay with speed v2. Null when the first pulse reaches the far end before the
 * second one leaves.
 */
export function headOnMeet(L: number, v1: number, v2: number, delay = 0): Meeting | null {
  // the second pulse: x = L − v2 (t − delay) = (L + v2·delay) − v2·t
  const t = meetTime(0, v1, L + v2 * delay, -v2);
  if (t === null || t < delay) return null;
  return { t, x: positionAt(0, v1, t) };
}

/**
 * Typical speeds of earthquake waves in the Earth's crust [m/s]: the P wave (longitudinal, first to arrive)
 * about 6 km/s, the S wave (transverse, second) about 3.5 km/s.
 */
export const QUAKE = { p: 6000, s: 3500 } as const;

/** Distance to an earthquake from the gap between the P and S arrivals: two signals, one place, one start. */
export const quakeDistance = (gap: number) => distanceFromDelay(gap, QUAKE.s, QUAKE.p);

/** The gap between the P and S arrivals at a distance d. */
export const quakeGap = (d: number) => d / QUAKE.s - d / QUAKE.p;

/** g [m/s²], as the course rounds it. */
export const G = 9.8;

/**
 * Speed of a water wave in water shallower than its wavelength: v = √(g·h). The lesson states only the fact
 * (deeper water, faster wave) and quotes numbers from here: about 1 m/s in a 10-cm tray, about 200 m/s for a
 * tsunami over a 4-km-deep ocean.
 */
export const shallowWaterSpeed = (depth: number) => Math.sqrt(G * depth);
