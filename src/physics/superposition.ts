/**
 * Two pulses that meet on one rope (lesson 6.4): the Bagrut grid setting built on ./pulse.
 *
 * The rope runs from x = 0 to x = L (cm, one grid square = 1 cm). Pulse A starts at the left, occupying [2, 6],
 * and moves right; pulse B starts at the right, occupying [L − 6, L − 2], and moves left; both at speed v. Every
 * shape is 4 squares long and is described as it looks on the page, left to right, with height 1, then
 * multiplied by its amplitude (a whole number of squares, negative = inverted).
 *
 * What this file adds to ./pulse:
 *  - the displacement–time graph of a point under BOTH pulses, as exact vertices (`sumHistory`), and the test
 *    for a node: a point whose displacement is zero at every instant (`isNode`);
 *  - the energy of the rope split into its two forms (`energyParts`). For a string under tension T with mass
 *    per length μ, the kinetic energy of a stretch dx is ½·μ·v_y²·dx and the stretching (potential) energy is
 *    ½·T·slope²·dx; with T = μ·v² both are ½·T times ∫(v_y/v)² dx and ∫slope² dx. A single moving pulse has
 *    v_y = ∓v·slope, so the two halves are equal. On a piecewise-linear rope both integrands are constant between
 *    corners, so the sums here are exact. Units are relative (½·T = 1): only ratios are used.
 *  - two light beams crossing (`beamAt`, `crossing`), for the comparison at the end of the lesson.
 */

import { occupies, pulse, shape, snapshot, superpose, superposeVelocity, historyAt, type Pulse, type Shape, type Vertex } from './pulse';

/** the shapes offered in the figure and the problems, as drawn left to right */
export type ShapeKind = 'tri' | 'steep-left' | 'steep-right' | 'box';

/** every shape is this many squares long */
export const SHAPE_LENGTH = 4;

const UNIT: Record<ShapeKind, Vertex[]> = {
  // a symmetric triangle: peak in the middle
  tri: [
    [0, 0],
    [2, 1],
    [4, 0],
  ],
  // steep side on the left: up over 1 square, down over 3
  'steep-left': [
    [0, 0],
    [1, 1],
    [4, 0],
  ],
  // steep side on the right: up over 3, down over 1
  'steep-right': [
    [0, 0],
    [3, 1],
    [4, 0],
  ],
  // a trapezoid: up over 1, flat for 2, down over 1
  box: [
    [0, 0],
    [1, 1],
    [3, 1],
    [4, 0],
  ],
};

/** the shape `kind` with amplitude `amp` squares (negative: inverted) */
export const shapeOf = (kind: ShapeKind, amp: number): Shape => shape(UNIT[kind].map(([u, y]) => [u, amp * y] as const));

/** the left-right mirror of a kind (what a pulse looks like reflected in a vertical line) */
export const mirrorKind = (k: ShapeKind): ShapeKind => (k === 'steep-left' ? 'steep-right' : k === 'steep-right' ? 'steep-left' : k);

export interface PairConfig {
  shapeA: ShapeKind;
  ampA: number;
  shapeB: ShapeKind;
  ampB: number;
  /** speed of both pulses [cm/s] */
  v: number;
  /** length of the rope [cm] */
  L: number;
}

/** pulse A on [2, 6] going right and pulse B on [L − 6, L − 2] going left, at t = 0 */
export function pair(c: PairConfig): [Pulse, Pulse] {
  return [pulse(shapeOf(c.shapeA, c.ampA), 2, c.v, 1), pulse(shapeOf(c.shapeB, c.ampB), c.L - 2 - SHAPE_LENGTH, c.v, -1)];
}

/** the moments of the meeting: first touch, half overlap, full overlap, fully apart */
export function meeting(a: Pulse, b: Pulse) {
  const [, aEnd] = occupies(a, 0);
  const [bStart, bEnd] = occupies(b, 0);
  const [aStart] = occupies(a, 0);
  const closing = a.v + b.v;
  const touch = (bStart - aEnd) / closing;
  const apart = (bEnd - aStart) / closing;
  return { touch, half: touch + (apart - touch) / 4, full: (touch + apart) / 2, apart };
}

/** how much the two pulses overlap at time t, as a fraction of the shorter one (0 = apart, 1 = on top) */
export function overlapFraction(a: Pulse, b: Pulse, t: number): number {
  const [a0, a1] = occupies(a, t);
  const [b0, b1] = occupies(b, t);
  const common = Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  return common / Math.min(a1 - a0, b1 - b0);
}

const dedupe = (pts: Vertex[], eps = 1e-9): Vertex[] =>
  pts.filter((p, i) => i === 0 || Math.abs(p[0] - pts[i - 1][0]) > eps);

/**
 * The displacement–time graph of the particle at x with all the pulses on the rope: exact vertices (t, y)
 * between t0 and t1. Each pulse alone gives a piecewise-linear history (`historyAt`), so their sum is linear
 * between the union of their corner times.
 */
export function sumHistory(pulses: readonly Pulse[], x: number, t0: number, t1: number): Vertex[] {
  const ts = new Set<number>([t0, t1]);
  for (const p of pulses) for (const [t] of historyAt(p, x)) if (t > t0 && t < t1) ts.add(t);
  return dedupe([...ts].sort((m, n) => m - n).map((t) => [t, superpose(pulses, x, t)] as const));
}

/**
 * A node: a pulse does pass the particle at x between t0 and t1, yet its displacement is zero at every instant.
 * (A point no pulse ever reaches is trivially at rest; it is not called a node.)
 */
export function isNode(pulses: readonly Pulse[], x: number, t0: number, t1: number, eps = 1e-9): boolean {
  const reached = pulses.some((p) => sumHistory([p], x, t0, t1).some(([, y]) => Math.abs(y) > eps));
  return reached && sumHistory(pulses, x, t0, t1).every(([, y]) => Math.abs(y) < eps);
}

/** the largest upward and downward displacement of the rope at time t */
export function extremes(pulses: readonly Pulse[], t: number, xMin: number, xMax: number): { max: number; min: number } {
  const ys = snapshot(pulses, t, xMin, xMax).map(([, y]) => y);
  return { max: Math.max(0, ...ys), min: Math.min(0, ...ys) };
}

/**
 * The two forms of the rope's energy at time t, in relative units (see the header): `kinetic` from the
 * particles' motion, `potential` from the stretching of the sloped parts. All pulses must have the same speed.
 */
export function energyParts(pulses: readonly Pulse[], t: number, xMin: number, xMax: number): { kinetic: number; potential: number } {
  if (pulses.length === 0) return { kinetic: 0, potential: 0 };
  const v = pulses[0].v;
  const pts = snapshot(pulses, t, xMin, xMax);
  let kinetic = 0;
  let potential = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const dx = x1 - x0;
    if (dx <= 0) continue;
    const slope = (y1 - y0) / dx;
    const vy = superposeVelocity(pulses, (x0 + x1) / 2, t);
    potential += slope * slope * dx;
    kinetic += (vy / v) ** 2 * dx;
  }
  return { kinetic, potential };
}

/** the energy of one pulse travelling alone, in the same units: kinetic + potential = 2·∫slope² */
export function pulseEnergy(s: Shape): number {
  const v = s.vertices;
  let e = 0;
  for (let i = 1; i < v.length; i++) {
    const dx = v[i][0] - v[i - 1][0];
    if (dx > 0) e += (2 * (v[i][1] - v[i - 1][1]) ** 2) / dx;
  }
  return e;
}

// ---------------------------------------------------------------------------------------------------------------
// Two light beams crossing (the comparison of objective 3)

/** a narrow beam: from (x0, y0) at an angle (radians, from the +x axis) */
export interface Beam {
  x0: number;
  y0: number;
  angle: number;
}

/** the height of the beam's centre line at x */
export const beamAt = (b: Beam, x: number) => b.y0 + Math.tan(b.angle) * (x - b.x0);

/** where the centre lines of two beams cross, or null if they are parallel */
export function crossing(a: Beam, b: Beam): [number, number] | null {
  const ta = Math.tan(a.angle);
  const tb = Math.tan(b.angle);
  if (Math.abs(ta - tb) < 1e-12) return null;
  const x = (b.y0 - a.y0 + ta * a.x0 - tb * b.x0) / (ta - tb);
  return [x, beamAt(a, x)];
}

/**
 * Two coherent sources in phase giving amplitudes a1 and a2 at a screen (the Young's-slits case of chapter 9, used
 * here only for its energy bookkeeping): with intensity ∝ amplitude² (k = 1), the bright fringes get (a1 + a2)²,
 * the dark ones (a1 − a2)², and since the pattern alternates evenly between them, the mean is their average,
 * which equals a1² + a2²: the sum of what the two sources give alone. Energy is moved, not made.
 */
export function fringeIntensities(a1: number, a2: number): { max: number; min: number; mean: number; alone: number } {
  const max = (a1 + a2) ** 2;
  const min = (a1 - a2) ** 2;
  return { max, min, mean: (max + min) / 2, alone: a1 * a1 + a2 * a2 };
}
