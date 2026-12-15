/**
 * Apparent depth and the parallel-sided slab (lesson 4.3), pure and unit-tested (tests/physics/depth.test.ts).
 *
 * Builds on refraction.ts (snell, apparentDepth, slabShift). Angles are in radians from the normal;
 * lengths are in whatever unit the caller uses. The water surface (or the top face of a slab) is the
 * line y = 0 and depth is measured downward from it.
 */

import { apparentDepth, slabShift, snell } from './refraction';
import type { Vec2 } from './vec';

/** One flat transparent layer: thickness t and index n. Layers are listed from the top down. */
export interface Layer {
  t: number;
  n: number;
}

/**
 * The angle inside each layer of a ray that makes angle `theta` with the vertical in the observer's medium
 * (index nObs). n sin θ is the same in every flat layer, so each angle follows from the observer's one.
 * null where the ray cannot exist in that layer (it would need sin > 1).
 */
export function anglesIn(layers: Layer[], nObs: number, theta: number): (number | null)[] {
  return layers.map((l) => snell(nObs, l.n, theta));
}

/**
 * Apparent depth of a point at the bottom of a stack of flat layers, seen from a medium of index nObs at
 * viewing angle theta. The ray leaves the top at a horizontal distance x = Σ tᵢ·tan φᵢ from the vertical
 * through the point; traced back at angle theta it meets that vertical at depth x / tan θ.
 * At theta = 0 this is the paraxial sum nObs·Σ tᵢ/nᵢ.
 */
export function layeredApparentDepth(layers: Layer[], nObs: number, theta = 0): number {
  if (Math.abs(theta) < 1e-9) return nObs * layers.reduce((s, l) => s + l.t / l.n, 0);
  const phis = anglesIn(layers, nObs, theta);
  if (phis.some((p) => p === null)) return NaN;
  const x = layers.reduce((s, l, i) => s + l.t * Math.tan(phis[i]!), 0);
  return x / Math.tan(theta);
}

/** How far a point under a stack of layers appears raised, near-normal viewing: real depth − apparent depth. */
export function apparentRise(layers: Layer[], nObs = 1): number {
  return layers.reduce((s, l) => s + l.t, 0) - layeredApparentDepth(layers, nObs, 0);
}

export interface SightLine {
  /** viewing angle in the observer's medium, from the vertical */
  theta: number;
  /** where the ray crosses the top surface, measured from the vertical through the object (same sign as the eye) */
  xs: number;
  /** the corners of the real ray from the object up to the top surface, top last */
  path: Vec2[];
  /** depth (positive) at which the ray, extended back, crosses the vertical through the object */
  imageDepth: number;
}

/**
 * The ray from a point at the bottom of `layers` (directly below x = 0) that reaches an eye at `eye`
 * (eye[1] > 0, above the top surface) in a medium of index nObs. Found by bisection on the viewing angle:
 * the horizontal reach Σ tᵢ tan φᵢ + eye_y·tan θ grows monotonically with θ.
 */
export function sightLine(layers: Layer[], nObs: number, eye: Vec2): SightLine | null {
  const [ex, ey] = eye;
  if (ey <= 0) return null;
  const sign = ex < 0 ? -1 : 1;
  const target = Math.abs(ex);
  const reach = (th: number): number => {
    const phis = anglesIn(layers, nObs, th);
    if (phis.some((p) => p === null)) return Infinity;
    return layers.reduce((s, l, i) => s + l.t * Math.tan(phis[i]!), 0) + ey * Math.tan(th);
  };
  let lo = 0;
  let hi = Math.PI / 2 - 1e-9;
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2;
    if (reach(mid) < target) lo = mid;
    else hi = mid;
  }
  const theta = (lo + hi) / 2;
  const phis = anglesIn(layers, nObs, theta);
  if (phis.some((p) => p === null)) return null;
  const total = layers.reduce((s, l) => s + l.t, 0);
  const path: Vec2[] = [[0, -total]];
  let x = 0;
  let y = -total;
  for (let i = layers.length - 1; i >= 0; i--) {
    x += layers[i].t * Math.tan(phis[i]!);
    y += layers[i].t;
    path.push([sign * x, y]);
  }
  return { theta: sign * theta, xs: sign * x, path, imageDepth: layeredApparentDepth(layers, nObs, theta) };
}

/**
 * Where a point at depth d (below x = xp) appears to an eye at `eye`, through one flat surface: on the
 * vertical through the point, at the apparent depth for the angle at which the eye sees it.
 */
export function imageOfPoint(xp: number, d: number, nObj: number, nObs: number, eye: Vec2): Vec2 {
  const s = sightLine([{ t: d, n: nObj }], nObs, [eye[0] - xp, eye[1]]);
  if (!s) return [xp, NaN];
  return [xp, -apparentDepth(d, nObj, nObs, Math.abs(s.theta))];
}

/** Small-angle form of the slab shift, d ≈ t·θ·(1 − n0/n), θ in radians. */
export const slabShiftSmall = (t: number, n: number, theta: number, n0 = 1) => t * theta * (1 - n0 / n);

export interface SlabPath {
  /** the angle inside each layer */
  inside: number[];
  /** corners of the ray: entry (0, 0) on the top face, then one point on each lower face */
  points: Vec2[];
  /** exit angle in the surrounding medium below the stack (equals theta: the ray leaves parallel) */
  exit: number;
  /** perpendicular distance between the emerging ray and the incident ray extended */
  shift: number;
  /** length of the path inside the stack */
  length: number;
}

/**
 * A ray through a stack of parallel-sided layers in a surrounding medium of index n0, entering the top face
 * at (0, 0) with incidence theta (moving toward +x and down). null when it cannot enter a layer.
 */
export function slabPath(layers: Layer[], theta: number, n0 = 1): SlabPath | null {
  const inside: number[] = [];
  const points: Vec2[] = [[0, 0]];
  let x = 0;
  let y = 0;
  let length = 0;
  for (const l of layers) {
    const r = snell(n0, l.n, theta);
    if (r === null) return null;
    inside.push(r);
    x += l.t * Math.tan(r);
    y -= l.t;
    length += l.t / Math.cos(r);
    points.push([x, y]);
  }
  const exit = snell(layers.at(-1)!.n, n0, inside.at(-1)!);
  if (exit === null) return null;
  // the incident ray extended reaches the bottom face at x = T·tan θ; the gap along the face, times cos θ,
  // is the perpendicular distance between the two parallel lines
  const T = -y;
  const shift = (T * Math.tan(theta) - x) * Math.cos(theta);
  return { inside, points, exit, shift, length };
}

/** For one slab: the closed form of slabShift, re-exported so callers need only this module. */
export { slabShift };
