/**
 * Lesson 2.1 (what a wave is): a disturbance that moves along a medium while each part of the medium
 * only moves a little and comes back. The figures and the numbers of the lesson come from here.
 *
 * A rope (or a spring) driven at its end x = 0 repeats the end's motion further along, later: the point
 * at x does at time t what the hand did at t − x/v. That one rule gives both kinds of wave: the same
 * number is a sideways displacement on a rope (transverse) or a displacement along a slinky
 * (longitudinal). The speed v belongs to the medium (lesson 2.2); nothing here lets the size of the
 * shake change it.
 */
import { distance, time } from './kinematics';
import { pulseAt } from './wave-basics';

/** One reading of the hand that drives the rope: [time s, displacement m]. Samples are in time order. */
export type Sample = readonly [number, number];

/** The hand's displacement at time τ, interpolated; the hand is at rest (0) before and after the record. */
export function sourceAt(history: readonly Sample[], tau: number): number {
  const n = history.length;
  if (n === 0 || tau <= history[0][0] || tau >= history[n - 1][0]) return 0;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (history[mid][0] <= tau) lo = mid;
    else hi = mid;
  }
  const [t0, h0] = history[lo];
  const [t1, h1] = history[hi];
  return t1 === t0 ? h1 : h0 + ((h1 - h0) * (tau - t0)) / (t1 - t0);
}

/** A rope driven at x = 0: the point at x repeats the hand's motion a time x/v later. */
export const drivenAt = (history: readonly Sample[], x: number, t: number, v: number) => sourceAt(history, t - time(x, v));

/**
 * A rope that ends freely at x = L (cut, or a loose ring): the pulse reaches the end and comes back
 * the same way up. Beyond the end there is no rope, and nothing moves there.
 */
export function drivenWithFreeEnd(history: readonly Sample[], x: number, t: number, v: number, L: number): number {
  if (x > L) return 0;
  return drivenAt(history, x, t, v) + drivenAt(history, 2 * L - x, t, v);
}

/**
 * The hand's record of one smooth shake: a bump of height A that lasts about 2·3σ, starting at t0.
 * On the rope it is a pulse of half-width w = v·σ (the same shape as pulseAt).
 */
export function shakeHistory(A: number, sigma: number, t0 = 0, dt = 0.005): Sample[] {
  const tc = 3 * sigma;
  const out: Sample[] = [];
  for (let tau = 0; tau <= 2 * tc + 1e-9; tau += dt) out.push([t0 + tau, A * Math.exp(-(((tau - tc) / sigma) ** 2))]);
  return out;
}

/** Time for the front of a disturbance to reach a point a distance x away. */
export const arrivalTime = (x: number, v: number) => time(x, v);

/** How long one point of the medium moves while a pulse of length ℓ passes it. */
export const disturbedTime = (pulseLength: number, v: number) => time(pulseLength, v);

/** The length of medium that is disturbed at one moment, when each point moves for a time τ. */
export const pulseLength = (v: number, tau: number) => distance(v, tau);

/**
 * The up-and-down velocity of one point of the rope as a smooth pulse (pulseAt) passes it: positive
 * (up) in front of the peak, negative (down) behind it. It has nothing to do with the speed v of the pulse.
 */
export const pulseVelocityAt = (x: number, t: number, A: number, w: number, x0: number, v: number) =>
  (pulseAt(x, t, A, w, x0, v) * 2 * (x - x0 - v * t) * v) / (w * w);

/**
 * A triangular pulse of height H whose front edge is a long: a point in the front edge rises H while the
 * edge (length a) passes it, which takes a/v. Its speed is H·v/a, across the rope.
 */
export const frontParticleSpeed = (H: number, a: number, v: number) => (H * v) / a;

/** The local spacing of a slinky's coils, relative to rest: 1 + du/dx (below 1 compressed, above 1 stretched). */
export function localSpacing(u: (x: number) => number, x: number, dx = 1e-3): number {
  return 1 + (u(x + dx) - u(x - dx)) / (2 * dx);
}

export interface Ripple {
  /** height of the water surface at x [m] */
  up: number;
  /** displacement along the pond of the water (and a cork) that rests at x [m] */
  along: number;
}

/**
 * A short ripple on a pond, seen as a cross-section: a few crests that move at v from the point x0
 * where a stone fell. On deep water each bit of the surface goes round a small circle (up at a crest,
 * forward on top, down, back) and ends where it started: up = A·e·cos θ, along = −A·e·sin θ, where
 * θ = 2π(x − x0 − vt)/λ and e is the envelope of the group of crests.
 */
export function rippleAt(x: number, t: number, A: number, lambda: number, v: number, x0: number, cycles = 3): Ripple {
  const s = x - x0 - v * t;
  const half = (cycles * lambda) / 2;
  const env = Math.exp(-((s / (half * 0.6)) ** 2));
  const th = (2 * Math.PI * s) / lambda;
  return { up: A * env * Math.cos(th), along: -A * env * Math.sin(th) };
}

/** A stadium "wave": each fan stands for tStand while the wave moves at v; the standing band is v·tStand long. */
export const standingBand = (v: number, tStand: number) => distance(v, tStand);

/** How many seats of width s fit in a band of length b. */
export const seatsIn = (band: number, seat: number) => band / seat;
