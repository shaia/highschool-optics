/**
 * Lesson 6.5 (reflection and transmission): a pulse at the end of a rope and at a joint between two ropes,
 * built on ./pulse. Everything here is exact on piecewise-linear shapes, so a figure, a worked example and a
 * workbook answer drawn on a grid agree corner by corner.
 *
 *  - At an end at x = L the rope is the incident pulse plus its "image": the shape mirrored about L, multiplied
 *    by −1 (fixed end) or +1 (free end), coming back at the same speed (`reflected` in ./pulse). Only the
 *    incident side of L is rope.
 *  - At a joint between a rope of speed v1 and a rope of speed v2 (same tension) the near side is incident +
 *    r·image and the far side is the transmitted pulse: amplitude ×τ, lengths ×v2/v1, same duration at a point.
 *  - Two ropes of the same tension and different mass per metre: v_heavy = v_light/√(mass ratio)
 *    (./wave-basics stringSpeed).
 *  - A short wavetrain (a few whole oscillations of a sine) for the comparison with light: at the joint its
 *    wavelength scales with the speed and the number of oscillations, and so the frequency, does not change.
 */

import {
  type End,
  type Pulse,
  type Shape,
  type Vertex,
  endCoefficient,
  extent,
  passesPoint,
  reflected,
  reflectionCoefficient,
  shape,
  snapshot,
  superpose,
  superposeVelocity,
  transmissionCoefficient,
  transmitted,
} from './pulse';
import { stringSpeed } from './wave-basics';

/** the pulses that make up the rope next to an end at x = L: the incident pulse and its image */
export const endPulses = (p: Pulse, L: number, end: End): [Pulse, Pulse] => [p, reflected(p, L, endCoefficient(end))];

/** the rope on the incident side of an end at x = L at time t, as exact vertices from x = from to x = L */
export function endSnapshot(p: Pulse, L: number, end: End, t: number, from: number): Vertex[] {
  const [a, b] = p.dir === 1 ? [from, L] : [L, from];
  return snapshot(endPulses(p, L, end), t, a, b);
}

/** the displacement of the rope at x (incident side) at time t, next to an end at L */
export const endDisplacement = (p: Pulse, L: number, end: End, x: number, t: number) => superpose(endPulses(p, L, end), x, t);

/** the vertical velocity of the rope at x (incident side) at time t, next to an end at L */
export const endVelocity = (p: Pulse, L: number, end: End, x: number, t: number) => superposeVelocity(endPulses(p, L, end), x, t);

/** the time the front of p reaches the end, and the time its back leaves it (the reflection takes place between) */
export const reflectionWindow = (p: Pulse, L: number) => passesPoint(p, L);

export interface JointParts {
  /** the reflected pulse, as an image on the whole line (physical on the incident side only) */
  reflected: Pulse;
  /** the transmitted pulse (physical on the far side only) */
  transmitted: Pulse;
  /** displacement reflection and transmission coefficients */
  r: number;
  tau: number;
}

/** the reflected and transmitted pulses at a joint at x = J into a rope of speed v2 */
export function jointParts(p: Pulse, J: number, v2: number): JointParts {
  const r = reflectionCoefficient(p.v, v2);
  const tau = transmissionCoefficient(p.v, v2);
  return { reflected: reflected(p, J, r), transmitted: transmitted(p, J, v2, tau), r, tau };
}

/**
 * The two ropes at time t, as exact vertices: `near` from xMin to the joint (incident + reflected) and `far`
 * from the joint to xMax (transmitted). The pulse p must start on the near side (x < J moving right).
 */
export function jointSnapshot(p: Pulse, J: number, v2: number, t: number, xMin: number, xMax: number): { near: Vertex[]; far: Vertex[] } {
  const parts = jointParts(p, J, v2);
  return { near: snapshot([p, parts.reflected], t, xMin, J), far: snapshot([parts.transmitted], t, J, xMax) };
}

/** the displacement at x and t on either side of a joint at J (p starts at x < J moving right) */
export function jointDisplacement(p: Pulse, J: number, v2: number, x: number, t: number): number {
  const parts = jointParts(p, J, v2);
  return x <= J ? superpose([p, parts.reflected], x, t) : superpose([parts.transmitted], x, t);
}

/** the vertical velocity at x and t on either side of a joint at J */
export function jointVelocity(p: Pulse, J: number, v2: number, x: number, t: number): number {
  const parts = jointParts(p, J, v2);
  return x <= J ? superposeVelocity([p, parts.reflected], x, t) : superposeVelocity([parts.transmitted], x, t);
}

/** the pulse's length in the second rope: the same duration at a point, so ℓ2 = ℓ1·v2/v1 */
export const transmittedLength = (l1: number, v1: number, v2: number) => (l1 * v2) / v1;

/** how long a pulse of length ℓ takes to pass one point: Δt = ℓ/v */
export const duration = (l: number, v: number) => l / v;

/**
 * The speed on a rope `massRatio` times heavier per metre than a rope of speed vLight, under the same tension:
 * v = √(T/μ) with T/μ_light = vLight².
 */
export const heavierSpeed = (vLight: number, massRatio: number) => stringSpeed(vLight * vLight, massRatio);

/** where the shape's extreme (its peak, or trough) is along u: the first vertex with the largest |y| */
export function peakU(s: Shape): number {
  let best = s.vertices[0];
  for (const v of s.vertices) if (Math.abs(v[1]) > Math.abs(best[1])) best = v;
  return best[0];
}

/** the time the peak of p reaches x = L */
export const peakArrives = (p: Pulse, L: number) => (L - p.x0 - peakU(p.shape)) / (p.dir * p.v);

/** where p's front and back edges are at time t: front is the edge on the side it moves to */
export function edgesAt(p: Pulse, t: number): { front: number; back: number } {
  const [a, b] = extent(p.shape);
  const shift = p.x0 + p.dir * p.v * t;
  return p.dir === 1 ? { front: b + shift, back: a + shift } : { front: a + shift, back: b + shift };
}

/**
 * A short wavetrain: `cycles` whole oscillations of A·sin(2πu/λ), starting at u = 0, sampled `per` times per
 * wavelength (piecewise linear, so ./pulse handles it like any pulse; it starts and ends at rest).
 */
export function wavetrain(A: number, lambda: number, cycles: number, per = 24): Shape {
  const n = Math.round(cycles * per);
  const pts: Vertex[] = [];
  for (let i = 0; i <= n; i++) {
    const u = (i * lambda) / per;
    pts.push([u, i === n ? 0 : A * Math.sin((2 * Math.PI * i) / per)]);
  }
  return shape(pts);
}
