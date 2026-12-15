/**
 * Lesson 1.2 (light travels in straight lines): rays from a point source, beams through an opening, lines
 * of sight past a wall, holes that must line up, and why a lamp looks dimmer from further away.
 *
 * Everything here is a straight line. A cross-section is used throughout: light goes along +x, y is the
 * height across the beam. An opening (gap) is a hole from `lo` to `hi` in an opaque wall that stands at x.
 * The brightness part reuses brightnessRatio and patchSide from ./light-basics.
 */
import { brightnessRatio, patchSide, project, type Interval } from './light-basics';
import type { Vec2 } from './vec';

/** An opening from y = lo to y = hi in an opaque wall at x. */
export interface Gap {
  x: number;
  lo: number;
  hi: number;
}

/** A small hole of half-height r, centred at (x, y), in a card that stands at x. */
export interface Hole {
  x: number;
  y: number;
  r: number;
}

const sorted = (a: number, b: number): Interval => (a <= b ? [a, b] : [b, a]);

/** y on the straight line through a and b, at x. */
export const lineYAt = (a: Vec2, b: Vec2, x: number) => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);

/** Are three points on one straight line (to within tol in y, measured at the middle point)? */
export const collinear = (a: Vec2, b: Vec2, c: Vec2, tol = 1e-9) => Math.abs(lineYAt(a, c, b[0]) - b[1]) <= tol;

// ---------------------------------------------------------------------------------------------------
// Beams through an opening

/**
 * A point source at s lights a point p if the straight line between them is not stopped by the wall:
 * either both are on the same side of the wall, or the line crosses the wall inside the opening.
 */
export function pointLights(s: Vec2, gap: Gap, p: Vec2): boolean {
  if ((s[0] - gap.x) * (p[0] - gap.x) >= 0) return true;
  const y = lineYAt(s, p, gap.x);
  return y >= gap.lo && y <= gap.hi;
}

/** The patch a point source at s lights through the opening on a wall at x = X (beyond the opening). */
export function litPatch(s: Vec2, gap: Gap, X: number): Interval {
  const a = gap.x - s[0];
  const L = X - s[0];
  return sorted(project(s[1], gap.lo, a, L), project(s[1], gap.hi, a, L));
}

/**
 * A parallel beam (a far source such as the Sun) whose rays rise k metres for every metre along x
 * (k = 0: straight along x). It lights p beyond the opening if the ray through p crossed the wall in it.
 */
export function parallelLights(k: number, gap: Gap, p: Vec2): boolean {
  if (p[0] <= gap.x) return true;
  const y = p[1] - k * (p[0] - gap.x);
  return y >= gap.lo && y <= gap.hi;
}

/** The patch a parallel beam of slope k lights through the opening on a wall at x = X: as wide as the opening. */
export const parallelPatch = (k: number, gap: Gap, X: number): Interval => [gap.lo + k * (X - gap.x), gap.hi + k * (X - gap.x)];

/**
 * A converging beam: every ray that reaches the opening is aimed at the point F beyond it (where a lens
 * or a curved mirror would send it; how is chapter 5). The rays cross at F and spread out again after it.
 * p is lit if the ray through p and F crossed the wall inside the opening.
 */
export function convergingLights(F: Vec2, gap: Gap, p: Vec2): boolean {
  if (p[0] <= gap.x) return true;
  if (Math.abs(p[0] - F[0]) < 1e-12) return Math.abs(p[1] - F[1]) < 1e-9;
  const y = lineYAt(F, p, gap.x);
  return y >= gap.lo && y <= gap.hi;
}

/** The patch a converging beam aimed at F lights on a wall at x = X: it shrinks to a point at F, then grows. */
export function convergingPatch(F: Vec2, gap: Gap, X: number): Interval {
  const t = (X - gap.x) / (F[0] - gap.x);
  return sorted(gap.lo + (F[1] - gap.lo) * t, gap.hi + (F[1] - gap.hi) * t);
}

export type BeamKind = 'parallel' | 'diverging' | 'converging';

/** Name a beam by how its width changes along the way: the same, growing, or shrinking. */
export function beamKind(widthNear: number, widthFar: number, tol = 1e-9): BeamKind {
  if (Math.abs(widthFar - widthNear) <= tol) return 'parallel';
  return widthFar > widthNear ? 'diverging' : 'converging';
}

// ---------------------------------------------------------------------------------------------------
// Cards with holes

/**
 * The rays from a point source at s that pass every hole, as an interval of slopes (rise per unit x),
 * or null if no ray passes all of them. A ray of slope k passes hole i if |s_y + k·(x_i − s_x) − y_i| ≤ r_i.
 */
export function slopesThroughHoles(s: Vec2, holes: readonly Hole[]): Interval | null {
  let lo = -Infinity;
  let hi = Infinity;
  for (const h of holes) {
    const dx = h.x - s[0];
    lo = Math.max(lo, (h.y - h.r - s[1]) / dx);
    hi = Math.min(hi, (h.y + h.r - s[1]) / dx);
  }
  return lo <= hi ? [lo, hi] : null;
}

/** The index of the first card that stops the straight line from s to e, or −1 if the line passes them all. */
export function firstBlocking(s: Vec2, e: Vec2, holes: readonly Hole[]): number {
  const order = holes.map((h, i) => [h, i] as const).sort((a, b) => Math.abs(a[0].x - s[0]) - Math.abs(b[0].x - s[0]));
  for (const [h, i] of order) if (Math.abs(lineYAt(s, e, h.x) - h.y) > h.r) return i;
  return -1;
}

/** Does light from s reach an eye at e whose pupil is `pupil` high either side of e, through every hole? */
export function reachesEye(s: Vec2, holes: readonly Hole[], e: Vec2, pupil = 0): boolean {
  const k = slopesThroughHoles(s, [...holes, { x: e[0], y: e[1], r: pupil }]);
  return k !== null;
}

// ---------------------------------------------------------------------------------------------------
// Lines of sight past walls

/** Do the segments ab and cd cross (touching counts)? */
export function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const cross = (o: Vec2, p: Vec2, q: Vec2) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return d1 * d2 <= 0 && d3 * d4 <= 0;
}

/** Can a see b (and so b see a)? Yes if the straight segment between them crosses none of the walls. */
export const canSee = (a: Vec2, b: Vec2, walls: readonly (readonly [Vec2, Vec2])[]) => walls.every(([c, d]) => !segmentsCross(a, b, c, d));

// ---------------------------------------------------------------------------------------------------
// Brightness and distance

/** How much light falls on each unit of area at distance d, compared with distance d0 (1 at d0). */
export const lightPerArea = (d: number, d0: number) => brightnessRatio(d, d0);

/** The area of the square patch a cone of rays covers at d, if it covers a square of side s0 at d0. */
export const patchArea = (s0: number, d0: number, d: number) => patchSide(s0, d0, d) ** 2;

/** How many squares of the size it covers at d0 the same cone covers at d: (d/d0)². */
export const squaresCovered = (d: number, d0: number) => (d / d0) ** 2;

/** How far to move so the light per unit area becomes `fraction` of what it is at d0: d = d0/√fraction. */
export const distanceForFraction = (d0: number, fraction: number) => d0 / Math.sqrt(fraction);

// ---------------------------------------------------------------------------------------------------
// Measuring with straight lines (the challenge problems)

/**
 * A coin of size c held at distance a from the eye just covers a far body: the two lines of sight past the
 * coin's edges touch the body's edges, so (similar triangles) size/distance is the same for both.
 */
export const distanceFromCover = (bodySize: number, coin: number, a: number) => (bodySize * a) / coin;
export const sizeFromCover = (bodyDistance: number, coin: number, a: number) => (coin * bodyDistance) / a;

/**
 * Eratosthenes: parallel sunrays meet two places an arc s apart at angles that differ by θ (degrees), so the
 * arc is θ/360 of the whole circle.
 */
export const circumferenceFromArc = (arc: number, angleDeg: number) => (arc * 360) / angleDeg;
