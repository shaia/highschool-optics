/**
 * Pulses on a one-dimensional medium (chapter 6): the model every figure, question and problem of the chapter
 * computes with.
 *
 * A pulse is a shape P(u) that is zero outside a finite stretch. Bagrut problems draw pulses on a grid, so the
 * main shape is piecewise linear (a triangle, a trapezoid, a "step"): then every displacement, every sum of two
 * pulses and every particle velocity at a grid time is exact. A smooth bump (`bump`) is there for figures.
 *
 * Moving at speed v in direction dir (+1 to the right, −1 to the left), the pulse keeps its shape in space:
 *   y(x, t) = P(x − x0 − dir·v·t)
 * where x0 is where the shape's origin was at t = 0. The shape is NOT mirrored when the pulse moves left; only
 * which side leads changes. A particle at x moves only up and down, with velocity
 *   v_y(x, t) = ∂y/∂t = −dir·v·P′(u)
 * so on the front slope of the pulse particles go up and on the back slope they come down.
 *
 * At the end of the medium (x = L) or at a joint between two ropes, the reflected pulse is the incident shape
 * mirrored about x = L, moving back, multiplied by r; the transmitted pulse is multiplied by τ and its widths
 * scale by v2/v1 (it takes the same time to pass the joint). For two strings under the same tension T the
 * displacement coefficients follow from the impedance Z = T/v: r = (Z1 − Z2)/(Z1 + Z2) and τ = 2Z1/(Z1 + Z2), so
 *   r = (v2 − v1) / (v1 + v2),   τ = 2·v2 / (v1 + v2),
 * so a fixed end (v2 → 0) gives r = −1 (inverted), a free end (v2 → ∞) gives r = +1 (upright), light → heavy
 * (v2 < v1) inverts the reflection, heavy → light keeps it upright, and the transmitted pulse is always upright.
 * The 5-unit syllabus asks for the signs and the shapes, not for these numbers; the figures use them so the
 * amplitudes they draw are right.
 */

export type Vertex = readonly [number, number];

/** A pulse shape: piecewise linear through the vertices (u ascending), zero outside [u_first, u_last]. */
export interface Shape {
  readonly vertices: readonly Vertex[];
}

/** a shape from its vertices; the first and last should have y = 0 for a pulse that starts and ends at rest */
export function shape(vertices: readonly Vertex[]): Shape {
  for (let i = 1; i < vertices.length; i++) {
    if (!(vertices[i][0] >= vertices[i - 1][0])) throw new Error('shape: vertices must be in ascending u');
  }
  return { vertices };
}

/** a triangle of height A with its rising side `rise` long and its falling side `fall` long, starting at u = 0 */
export const triangle = (A: number, rise: number, fall: number = rise): Shape =>
  shape([
    [0, 0],
    [rise, A],
    [rise + fall, 0],
  ]);

/** a trapezoid: rises over `rise`, flat at A for `top`, falls over `fall`, starting at u = 0 */
export const trapezoid = (A: number, rise: number, top: number, fall: number = rise): Shape =>
  shape([
    [0, 0],
    [rise, A],
    [rise + top, A],
    [rise + top + fall, 0],
  ]);

/** where the shape is not zero: [start, end] in u */
export const extent = (s: Shape): [number, number] => [s.vertices[0][0], s.vertices[s.vertices.length - 1][0]];

/** its length along the medium */
export const length = (s: Shape): number => extent(s)[1] - extent(s)[0];

/** the largest |y| of the shape (its amplitude, with sign) */
export function amplitude(s: Shape): number {
  let best = 0;
  for (const [, y] of s.vertices) if (Math.abs(y) > Math.abs(best)) best = y;
  return best;
}

/** P(u): the shape's displacement at u */
export function valueAt(s: Shape, u: number): number {
  const v = s.vertices;
  if (u < v[0][0] || u > v[v.length - 1][0]) return 0;
  for (let i = 1; i < v.length; i++) {
    const [u0, y0] = v[i - 1];
    const [u1, y1] = v[i];
    if (u <= u1) return u1 === u0 ? y1 : y0 + ((y1 - y0) * (u - u0)) / (u1 - u0);
  }
  return 0;
}

/**
 * P′(u): the slope of the shape at u (0 outside). At a corner (a vertex, including the two edges, where the
 * outside slope is 0) the slope jumps; the value there is the average of the slopes on both sides. With it a
 * node between two mirror-image opposite pulses has velocity 0 at every instant, as it must, and the peak of a
 * symmetric triangle is momentarily at rest.
 */
export function slopeAt(s: Shape, u: number): number {
  const v = s.vertices;
  const seg = (i: number) => {
    if (i < 1 || i >= v.length) return 0;
    const [u0, y0] = v[i - 1];
    const [u1, y1] = v[i];
    return u1 === u0 ? 0 : (y1 - y0) / (u1 - u0);
  };
  const eps = 1e-12 * Math.max(1, Math.abs(u));
  for (let i = 0; i < v.length; i++) {
    if (Math.abs(u - v[i][0]) <= eps) return (seg(i) + seg(i + 1)) / 2;
  }
  if (u < v[0][0] || u > v[v.length - 1][0]) return 0;
  for (let i = 1; i < v.length; i++) if (u < v[i][0]) return seg(i);
  return 0;
}

/** the same shape multiplied by k (k < 0 inverts it) */
export const scaled = (s: Shape, k: number): Shape => ({ vertices: s.vertices.map(([u, y]) => [u, k * y] as const) });

/** the shape mirrored left–right about u = 0 (what a reflection does to it) */
export const mirrored = (s: Shape): Shape => ({ vertices: [...s.vertices].reverse().map(([u, y]) => [-u, y] as const) });

/** the shape stretched along u by k (what a change of speed at a joint does to it) */
export const stretched = (s: Shape, k: number): Shape => ({ vertices: s.vertices.map(([u, y]) => [k * u, y] as const) });

/** A smooth bump for figures: A·exp(−(u/w)²), centred on u = 0. */
export const bumpAt = (u: number, A: number, w: number) => A * Math.exp(-((u / w) ** 2));

// ---------------------------------------------------------------------------------------------------------------
// A pulse moving along the medium

export interface Pulse {
  readonly shape: Shape;
  /** where the shape's u = 0 is at t = 0 */
  readonly x0: number;
  /** speed (> 0) */
  readonly v: number;
  /** +1 moves to larger x, −1 to smaller x */
  readonly dir: 1 | -1;
}

export const pulse = (s: Shape, x0: number, v: number, dir: 1 | -1 = 1): Pulse => ({ shape: s, x0, v, dir });

/** u at which point x sees the shape at time t */
const uOf = (p: Pulse, x: number, t: number) => x - p.x0 - p.dir * p.v * t;

/** y(x, t) of one pulse */
export const displacement = (p: Pulse, x: number, t: number) => valueAt(p.shape, uOf(p, x, t));

/** the vertical velocity of the particle at x at time t: −dir·v·P′ */
export const particleVelocity = (p: Pulse, x: number, t: number) => -p.dir * p.v * slopeAt(p.shape, uOf(p, x, t));

/** where the pulse occupies the medium at time t: [left, right] */
export function occupies(p: Pulse, t: number): [number, number] {
  const [a, b] = extent(p.shape);
  const shift = p.x0 + p.dir * p.v * t;
  return [a + shift, b + shift];
}

/** the time at which the front edge reaches x, and the time at which the back edge leaves it */
export function passesPoint(p: Pulse, x: number): { arrives: number; leaves: number } {
  const [a, b] = extent(p.shape);
  // the front is the edge on the side the pulse moves to
  const front = p.dir === 1 ? b : a;
  const back = p.dir === 1 ? a : b;
  return { arrives: (x - p.x0 - front) / (p.dir * p.v), leaves: (x - p.x0 - back) / (p.dir * p.v) };
}

/**
 * The displacement–time graph of the particle at x: the vertices (t, y) of the piecewise-linear history.
 * It is the spatial shape mirrored and scaled by 1/v: what arrives first is the front of the pulse.
 */
export function historyAt(p: Pulse, x: number): Vertex[] {
  return p.shape.vertices
    .map(([u, y]) => [(x - p.x0 - u) / (p.dir * p.v), y] as const)
    .sort((m, n) => m[0] - n[0]);
}

/** the medium at time t, sampled as vertices (x, y) between xMin and xMax, exact at every corner */
export function snapshot(pulses: readonly Pulse[], t: number, xMin: number, xMax: number): Vertex[] {
  const xs = new Set<number>([xMin, xMax]);
  for (const p of pulses) {
    const shift = p.x0 + p.dir * p.v * t;
    for (const [u] of p.shape.vertices) {
      const x = u + shift;
      if (x > xMin && x < xMax) xs.add(x);
    }
  }
  return [...xs].sort((a, b) => a - b).map((x) => [x, superpose(pulses, x, t)] as const);
}

/** the principle of superposition: the medium's displacement is the sum of the pulses' displacements */
export const superpose = (pulses: readonly Pulse[], x: number, t: number) =>
  pulses.reduce((sum, p) => sum + displacement(p, x, t), 0);

/** the sum of the particle velocities (superposition holds for velocities too) */
export const superposeVelocity = (pulses: readonly Pulse[], x: number, t: number) =>
  pulses.reduce((sum, p) => sum + particleVelocity(p, x, t), 0);

/** the time two pulses moving towards each other first touch, and the time they are fully past each other */
export function overlapTimes(a: Pulse, b: Pulse): { touch: number; apart: number } | null {
  if (a.dir === b.dir) return null;
  const [r, l] = a.dir === 1 ? [a, b] : [b, a];
  const [ra, rb] = extent(r.shape);
  const [la, lb] = extent(l.shape);
  const closing = r.v + l.v;
  // front of r (x0r + rb + vr t) meets front of l (x0l + la − vl t)
  const touch = (l.x0 + la - (r.x0 + rb)) / closing;
  // back of r (x0r + ra + vr t) passes back of l (x0l + lb − vl t)
  const apart = (l.x0 + lb - (r.x0 + ra)) / closing;
  return { touch, apart };
}

// ---------------------------------------------------------------------------------------------------------------
// Reflection and transmission

/** the end of a medium: fixed (tied to a wall) or free (a ring on a smooth pole) */
export type End = 'fixed' | 'free';

/** displacement reflection coefficient at a joint from a medium of speed v1 into one of speed v2 (same tension) */
export const reflectionCoefficient = (v1: number, v2: number) => (v2 - v1) / (v1 + v2);

/** displacement transmission coefficient at the same joint */
export const transmissionCoefficient = (v1: number, v2: number) => (2 * v2) / (v1 + v2);

/** r for an end: −1 fixed, +1 free */
export const endCoefficient = (end: End) => (end === 'fixed' ? -1 : 1);

/**
 * The reflected pulse of an incident pulse p at a boundary at x = L, with coefficient r: the shape mirrored about
 * L, multiplied by r, moving the other way at the same speed. As a pulse on the whole line ("image" method): its
 * displacement is only physical on the incident side of L.
 */
export function reflected(p: Pulse, L: number, r: number): Pulse {
  // the image starts as far behind the boundary as the incident pulse was in front of it
  return { shape: scaled(mirrored(p.shape), r), x0: 2 * L - p.x0, v: p.v, dir: (p.dir === 1 ? -1 : 1) as 1 | -1 };
}

/**
 * The transmitted pulse beyond a joint at x = L into a medium of speed v2: amplitude ×τ, lengths ×v2/v1, same
 * direction. Valid on the far side of L.
 */
export function transmitted(p: Pulse, L: number, v2: number, tau: number): Pulse {
  const k = v2 / p.v;
  // at time t the incident pulse would be at x0 + dir·v1·t; beyond L the transmitted one is at L + k·(that − L)
  return { shape: scaled(stretched(p.shape, k), tau), x0: L + k * (p.x0 - L), v: v2, dir: p.dir };
}

/** the medium with a fixed or free end at x = L (incident side only): incident + reflected */
export function withEnd(p: Pulse, L: number, end: End, x: number, t: number): number {
  const onSide = p.dir === 1 ? x <= L : x >= L;
  if (!onSide) return 0;
  return displacement(p, x, t) + displacement(reflected(p, L, endCoefficient(end)), x, t);
}

/** a joint at x = L between a rope of speed v1 (where p starts) and a rope of speed v2 */
export function atJoint(p: Pulse, L: number, v2: number, x: number, t: number): number {
  const r = reflectionCoefficient(p.v, v2);
  const tau = transmissionCoefficient(p.v, v2);
  const incidentSide = p.dir === 1 ? x <= L : x >= L;
  if (incidentSide) return displacement(p, x, t) + displacement(reflected(p, L, r), x, t);
  return displacement(transmitted(p, L, v2, tau), x, t);
}

/** the time the front of p reaches x = L */
export const reachesAt = (p: Pulse, L: number) => passesPoint(p, L).arrives;
