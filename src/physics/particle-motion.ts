/**
 * Lesson 6.3: the speed of a pulse and the motion of the particles of the medium, on top of ./pulse.
 *
 *  - The speed of a pulse from two snapshots: the same feature (an edge, a corner, the peak) moved Δx in Δt,
 *    v = Δx/Δt. In a uniform medium every feature moves the same Δx, so the shape is kept.
 *  - The direction of motion of a particle at a given moment, by the "ghost" method: draw the pulse a little
 *    later, shifted a short distance s in its direction of travel, and see whether the rope at the particle's x
 *    is higher or lower there. For a straight part of the pulse the average velocity over that short time is
 *    exactly v_y as long as no corner of the pulse crosses the particle on the way.
 *  - The particle velocity on a straight part: |v_y| = v·|m|, with m the slope of the pulse there
 *    (./pulse `particleVelocity` = −dir·v·slope). At a corner the velocity jumps; `velocitySides` gives the value
 *    just before and just after the moment.
 *
 * Units are whatever the caller uses (cm and s in the lesson): every function is a ratio or a product.
 */

import { displacement, particleVelocity, type Pulse, type Shape } from './pulse';

/** the speed of a pulse from one feature seen at xA at time tA and at xB at time tB */
export const speedFromShift = (xA: number, tA: number, xB: number, tB: number) => Math.abs(xB - xA) / (tB - tA);

/** the direction of travel from the same shift: +1 toward larger x, −1 toward smaller x */
export const directionFromShift = (xA: number, xB: number): 1 | -1 => (xB >= xA ? 1 : -1);

/** where a feature at x0 at time 0 is at time t: x0 + dir·v·t */
export const featureAt = (x0: number, v: number, dir: 1 | -1, t: number) => x0 + dir * v * t;

/** when a feature now at x0 reaches x: (x − x0)/(dir·v); negative if it passed x already */
export const timeToReach = (x0: number, x: number, v: number, dir: 1 | -1) => (x - x0) / (dir * v);

export type Motion = 'up' | 'down' | 'rest';

/** the direction of a vertical velocity, with a small dead band for rounding */
export const motionOf = (vy: number, eps = 1e-9): Motion => (vy > eps ? 'up' : vy < -eps ? 'down' : 'rest');

/**
 * The particle velocity at x just before and just after time t. They differ only when a corner of the pulse is
 * at x at that moment (the velocity jumps there); on a straight part both equal `particleVelocity`.
 */
export function velocitySides(p: Pulse, x: number, t: number, eps = 1e-7): { before: number; after: number; corner: boolean } {
  const before = particleVelocity(p, x, t - eps);
  const after = particleVelocity(p, x, t + eps);
  return { before, after, corner: Math.abs(before - after) > 1e-9 };
}

/**
 * The ghost method: the pulse shifted a distance `shift` in its direction of travel is the rope a time
 * shift/v later. At x the rope goes from y0 to y1; dy/dt is the average vertical velocity over that time.
 */
export function ghostStep(p: Pulse, x: number, t: number, shift: number) {
  const dt = shift / p.v;
  const y0 = displacement(p, x, t);
  const y1 = displacement(p, x, t + dt);
  return { dt, y0, y1, dy: y1 - y0, vAvg: dt > 0 ? (y1 - y0) / dt : 0 };
}

/** |v_y| on a straight part of slope m of a pulse moving at v */
export const particleSpeed = (v: number, m: number) => v * Math.abs(m);

export interface Segment {
  /** where the straight part starts and ends along the shape */
  u0: number;
  u1: number;
  /** its slope m = Δy/Δu */
  slope: number;
  /** the velocity of the particles on it, + up, for a pulse moving at v in dir */
  vy: number;
  /** how long one particle spends on it: (u1 − u0)/v */
  duration: number;
  /** the displacement at its two ends */
  y0: number;
  y1: number;
}

/** the straight parts of a shape, with the velocity of their particles and the time each particle spends on them */
export function segments(s: Shape, v: number, dir: 1 | -1): Segment[] {
  const out: Segment[] = [];
  const vs = s.vertices;
  for (let i = 1; i < vs.length; i++) {
    const [u0, y0] = vs[i - 1];
    const [u1, y1] = vs[i];
    if (u1 === u0) continue;
    const slope = (y1 - y0) / (u1 - u0);
    out.push({ u0, u1, slope, vy: -dir * v * slope, duration: (u1 - u0) / v, y0, y1 });
  }
  return out;
}

/** the largest particle speed anywhere in the pulse */
export const maxParticleSpeed = (s: Shape, v: number) => Math.max(0, ...segments(s, v, 1).map((g) => Math.abs(g.vy)));

/**
 * Does the particle at x move away from the rest line (it is on the part the pulse brings, the "front" side of the
 * nearest tip) or back to it? +1 away, −1 back, 0 at rest. For an upright pulse away is up; for an inverted one,
 * down.
 */
export function awayFromRest(p: Pulse, x: number, t: number, eps = 1e-6): 1 | -1 | 0 {
  const now = Math.abs(displacement(p, x, t));
  const later = Math.abs(displacement(p, x, t + eps));
  if (Math.abs(later - now) < 1e-12) return 0;
  return later > now ? 1 : -1;
}

/**
 * The ghost method for any shape y = shapeAt(x) drawn in a snapshot (a smooth one too): the average vertical
 * velocity of the particle at x while the shape moves a short distance `shift` in direction dir at speed v.
 * As the shift shrinks this tends to −dir·v·(slope at x).
 */
export function ghostVelocity(shapeAt: (x: number) => number, x: number, v: number, dir: 1 | -1, shift: number): number {
  return (shapeAt(x - dir * shift) - shapeAt(x)) / (shift / v);
}
