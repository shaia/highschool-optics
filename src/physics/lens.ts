/**
 * Thin spherical lenses (chapter 4), in the "real is positive" convention the course uses:
 *
 *     1/u + 1/v = 1/f        m = h'/h = −v/u
 *
 *  - u > 0: a real object, in front of the lens (the side the light comes from);
 *  - v > 0: a real image, behind the lens (it can be caught on a screen); v < 0: a virtual image,
 *    on the object's side (seen only by looking through the lens);
 *  - f > 0: a converging lens; f < 0: a diverging lens;
 *  - m < 0: an inverted image; |m| > 1: enlarged.
 *
 * Geometry: the lens is the plane x = lens.x, the optical axis is y = 0, light travels toward +x.
 * The lens is ideal and thin: a ray that meets it at height y with slope s leaves with slope s − y/f.
 * That one rule gives the three special rays and the focal-plane construction of an arbitrary ray.
 * Units are whatever the caller uses (metres or centimetres), as long as they are consistent.
 */

import type { Vec2 } from './vec';

/** Image distance from the lens equation. An object in the focal plane (u = f) sends the image to infinity. */
export function imageDistance(u: number, f: number): number {
  if (Math.abs(u - f) < 1e-12 * Math.max(1, Math.abs(f))) return Infinity;
  return (u * f) / (u - f);
}

/** Object distance that puts the image at v. */
export function objectDistance(v: number, f: number): number {
  if (Math.abs(v - f) < 1e-12 * Math.max(1, Math.abs(f))) return Infinity;
  return (v * f) / (v - f);
}

/** Focal length from an object and image distance pair. */
export const focalLength = (u: number, v: number) => (u * v) / (u + v);

/** Linear magnification m = −v/u (negative: inverted). */
export const magnification = (u: number, v: number) => -v / u;

/** Optical power in dioptres, for f in metres. */
export const power = (fMetres: number) => 1 / fMetres;

export interface Image {
  /** image distance (signed) */
  v: number;
  /** linear magnification (signed) */
  m: number;
  /** image height h' = m·h (signed: negative is below the axis) */
  h: number;
  real: boolean;
  upright: boolean;
  enlarged: boolean;
  /** the object is in the focal plane: parallel rays leave, no image */
  atInfinity: boolean;
}

/** Everything about the image of an object of height h at distance u from a lens of focal length f. */
export function imageOf(u: number, f: number, h = 1): Image {
  const v = imageDistance(u, f);
  if (!Number.isFinite(v)) return { v, m: Infinity, h: Infinity, real: false, upright: false, enlarged: true, atInfinity: true };
  const m = magnification(u, v);
  return { v, m, h: m * h, real: v > 0, upright: m > 0, enlarged: Math.abs(m) > 1, atInfinity: false };
}

/**
 * Where a real object sits relative to a converging lens, the five cases of the image table:
 * beyond 2f, at 2f, between f and 2f, at f, inside f. Tolerance is relative to f.
 */
export type Zone = 'beyond2f' | 'at2f' | 'between' | 'atF' | 'insideF';
export function zone(u: number, f: number, tol = 1e-6): Zone {
  const r = u / Math.abs(f);
  if (Math.abs(r - 2) < tol) return 'at2f';
  if (Math.abs(r - 1) < tol) return 'atF';
  if (r > 2) return 'beyond2f';
  if (r > 1) return 'between';
  return 'insideF';
}

/**
 * Lensmaker's formula in air (or in a medium of index n0), Cartesian radii: R > 0 when the centre
 * of curvature is behind the surface. A biconvex lens has R1 > 0, R2 < 0; Infinity is a flat face.
 */
export function lensmaker(n: number, R1: number, R2: number, n0 = 1): number {
  const inv = (a: number) => (Number.isFinite(a) ? 1 / a : 0);
  return 1 / ((n / n0 - 1) * (inv(R1) - inv(R2)));
}

/**
 * Fixed object–screen distance D: the lens positions that throw a sharp image on the screen
 * (u values; the two are swapped, u1 = v2). Empty when D < 4f: no sharp image anywhere.
 */
export function lensPositionsForScreen(D: number, f: number): number[] {
  const disc = D * D - 4 * D * f;
  if (disc < 0) return [];
  if (disc === 0) return [D / 2];
  const r = Math.sqrt(disc);
  return [(D - r) / 2, (D + r) / 2];
}

/** Bessel's method: f from the object–screen distance D and the distance d between the two lens positions. */
export const besselFocal = (D: number, d: number) => (D * D - d * d) / (4 * D);

/** Angular magnification of a magnifying glass with the image at the near point (default 25 cm, in cm). */
export const magnifierNear = (f: number, near = 25) => 1 + near / f;
/** Angular magnification of a magnifying glass with the image at infinity (relaxed eye). */
export const magnifierRelaxed = (f: number, near = 25) => near / f;

// ---------------------------------------------------------------- rays through an ideal thin lens

export interface ThinLens {
  /** position of the lens plane */
  x: number;
  /** signed focal length */
  f: number;
  /** half the aperture: rays that meet the plane farther than this from the axis are blocked */
  half: number;
}

export interface LensRay {
  start: Vec2;
  /** where the ray meets the lens plane */
  hit: Vec2;
  slopeIn: number;
  slopeOut: number;
  /** the ray misses the lens (|hit.y| > half) and goes on with slopeIn */
  blocked: boolean;
}

/** Slope after an ideal thin lens: s − y/f. */
export const slopeAfter = (lens: ThinLens, y: number, s: number) => s - y / lens.f;

/** Trace a ray from `start` with slope dy/dx (moving toward +x) through the lens. start.x must be < lens.x. */
export function traceThinLens(lens: ThinLens, start: Vec2, slope: number): LensRay {
  const y = start[1] + slope * (lens.x - start[0]);
  const blocked = Math.abs(y) > lens.half;
  return { start, hit: [lens.x, y], slopeIn: slope, slopeOut: blocked ? slope : slopeAfter(lens, y, slope), blocked };
}

/** The ray from `start` aimed at point `through` (any x ≠ start.x). */
export function rayToward(lens: ThinLens, start: Vec2, through: Vec2): LensRay {
  return traceThinLens(lens, start, (through[1] - start[1]) / (through[0] - start[0]));
}

/**
 * A point on the outgoing ray (x > lens.x) or on its backward extension (x < lens.x), the dotted
 * construction line of a virtual image.
 */
export const outAt = (r: LensRay, x: number): Vec2 => [x, r.hit[1] + r.slopeOut * (x - r.hit[0])];

/** A point on the incoming ray (or its forward extension past the lens, the path without the lens). */
export const inAt = (r: LensRay, x: number): Vec2 => [x, r.start[1] + r.slopeIn * (x - r.start[0])];

/**
 * Focal points, named by place as the whole chapter names them: F on the object's (incoming) side,
 * F′ (`F2`) beyond the lens, for converging and diverging lenses alike. A converging lens focuses a
 * parallel beam at F′; a diverging lens spreads it as if from F.
 */
export const focalPoints = (lens: ThinLens): { F: Vec2; F2: Vec2 } => {
  const a = Math.abs(lens.f);
  return { F: [lens.x - a, 0], F2: [lens.x + a, 0] };
};

export interface SpecialRays {
  /** parallel to the axis in; out through F′ (converging) or as if from F (diverging) */
  parallel: LensRay;
  /** through the centre, undeviated */
  centre: LensRay;
  /** toward F in (for a diverging lens, toward F′ beyond the lens); parallel out. Null when the object is in the focal plane. */
  focal: LensRay | null;
}

/** The three special rays from object point P (P.x < lens.x). They ignore the aperture: a construction, not a beam. */
export function specialRays(lens: ThinLens, P: Vec2): SpecialRays {
  const wide = { ...lens, half: Infinity };
  const parallel = traceThinLens(wide, P, 0);
  const centre = rayToward(wide, P, [lens.x, 0]);
  const aim: Vec2 = [lens.x - lens.f, 0];
  const focal = Math.abs(aim[0] - P[0]) < 1e-12 ? null : rayToward(wide, P, aim);
  return { parallel, centre, focal };
}

/** Where two outgoing rays (or their extensions) cross: the image point. Null for parallel rays. */
export function crossing(a: LensRay, b: LensRay): Vec2 | null {
  const ds = a.slopeOut - b.slopeOut;
  if (Math.abs(ds) < 1e-12) return null;
  // a.hit.y + a.s (x − X) = b.hit.y + b.s (x − X), with both hits on the same plane X
  const x = a.hit[0] + (b.hit[1] - a.hit[1]) / ds;
  return outAt(a, x);
}

/** The image of point P through the lens, from the lens equation (equal to crossing of any two rays). */
export function imagePoint(lens: ThinLens, P: Vec2): Vec2 {
  const u = lens.x - P[0];
  const v = imageDistance(u, lens.f);
  return [lens.x + v, magnification(u, v) * P[1]];
}

/**
 * Construction of an arbitrary ray (lesson 4.5): the helper ray through the centre parallel to it
 * meets the back focal plane at this point, and the refracted ray passes through it too.
 */
export const focalPlanePoint = (lens: ThinLens, slope: number): Vec2 => [lens.x + lens.f, slope * lens.f];

/**
 * The region from which an eye (to the right of the lens) sees the image I: bounded by the two lines
 * from I through the rims of the lens. For a real image the eye must also be beyond the image, where
 * the rays already diverge from it.
 */
export function viewingEdges(lens: ThinLens, I: Vec2): { top: [Vec2, Vec2]; bottom: [Vec2, Vec2] } {
  return { top: [I, [lens.x, lens.half]], bottom: [I, [lens.x, -lens.half]] };
}

export function seesImage(lens: ThinLens, I: Vec2, eye: Vec2): boolean {
  if (eye[0] <= lens.x || !Number.isFinite(I[0])) return false;
  if (I[0] > lens.x && eye[0] <= I[0]) return false; // real image: rays still converge toward it
  // the line from the eye back toward the image crosses the lens plane within the aperture
  const t = (lens.x - eye[0]) / (I[0] - eye[0]);
  const y = eye[1] + t * (I[1] - eye[1]);
  return Math.abs(y) <= lens.half;
}

// ---------------------------------------------------------------- measured data (lesson 4.3)

export interface Fit {
  slope: number;
  intercept: number;
}

/** Least-squares straight line y = slope·x + intercept. */
export function fitLine(pts: readonly (readonly [number, number])[]): Fit {
  const n = pts.length;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (const [x, y] of pts) {
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
  }
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  return { slope, intercept: (sy - slope * sx) / n };
}

/**
 * The 1/v against 1/u graph of a converging lens is the line 1/v = −1/u + 1/f. Both intercepts are 1/f;
 * this returns the fit and the focal length from the mean of the two intercepts.
 */
export function focalFromReciprocals(pairs: readonly (readonly [number, number])[]): Fit & { f: number } {
  const fit = fitLine(pairs.map(([u, v]) => [1 / u, 1 / v] as const));
  const yInt = fit.intercept;
  const xInt = -fit.intercept / fit.slope;
  return { ...fit, f: 2 / (yInt + xInt) };
}

// ---------------------------------------------------------------- real glass shapes (lesson 4.1)

/**
 * A symmetric biconvex lens as a polygon for traceRay: centre (cx, 0), surface radius R, centre
 * thickness t, half-aperture a (a ≤ R, and the edge thickness t − 2(R − √(R² − a²)) must be ≥ 0).
 */
export function biconvexPoly(cx: number, R: number, t: number, a: number, segments = 90): Vec2[] {
  const cL = cx - t / 2 + R; // centre of the left surface's circle
  const cR = cx + t / 2 - R;
  const pts: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const y = a - (2 * a * i) / segments; // top to bottom along the left face
    pts.push([cL - Math.sqrt(R * R - y * y), y]);
  }
  for (let i = 0; i <= segments; i++) {
    const y = -a + (2 * a * i) / segments; // bottom to top along the right face
    pts.push([cR + Math.sqrt(R * R - y * y), y]);
  }
  return pts;
}

/** A symmetric biconcave lens: centre (cx, 0), surface radius R, centre thickness t, half-aperture a. */
export function biconcavePoly(cx: number, R: number, t: number, a: number, segments = 90): Vec2[] {
  const cL = cx - t / 2 - R;
  const cR = cx + t / 2 + R;
  const pts: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const y = a - (2 * a * i) / segments;
    pts.push([cL + Math.sqrt(R * R - y * y), y]);
  }
  for (let i = 0; i <= segments; i++) {
    const y = -a + (2 * a * i) / segments;
    pts.push([cR - Math.sqrt(R * R - y * y), y]);
  }
  return pts;
}
