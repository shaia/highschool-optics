/**
 * The geometry toolbox of lesson 0.2: angles at a surface, the right triangle, similar triangles and the
 * small-angle approximation, all in the settings of ray diagrams. Every number the lesson, its questions,
 * its workbook and its figures (`AngleRays`, `SmallAngle`) show comes from here.
 *
 * MODEL SPECIFICATION
 * - System: straight rays and flat surfaces in one plane. (a) Angle bookkeeping: complementary angles
 *   (with the surface ↔ with the normal), supplementary angles on a straight line, alternate angles between
 *   parallel lines, the angle sum of a triangle. (b) A right triangle given by its hypotenuse and an acute
 *   angle, or by two sides. (c) Similar triangles: two triangles with the same angles, sides in one ratio.
 *   (d) sin θ, tan θ and θ (in radians) for a small angle, and how far apart they are.
 * - Dynamics: none. This is geometry: no law of reflection or refraction is applied here (chapters 3–4 own
 *   them); a "ray between two mirrors" only adds up the angles of the triangle the ray draws.
 * - Boundary: none.
 * - Ignored: nothing physical; rays are ideal straight lines.
 * - Valid when: angles of a right triangle are strictly between 0° and 90°; triangle angles are positive.
 * - Failure modes: an angle sum that leaves no positive third angle returns NaN (no such triangle). A leg
 *   longer than the hypotenuse returns NaN. The small-angle approximation is exact only at θ = 0; its
 *   relative error grows like θ²/6 (sin) and θ²/3 (tan).
 * Angles are in degrees at the interface (a calculator in DEG mode); radians are explicit (`toRad`).
 */

import { deg, rad } from './refraction';

export const toRad = rad;
export const toDeg = deg;

/* ------------------------------------------------------------------ angles */

/** The complement: 90° − a. The angle with the normal from the angle with the surface, and back. */
export const complement = (a: number) => 90 - a;

/** The supplement: 180° − a. Two angles side by side on a straight line. */
export const supplement = (a: number) => 180 - a;

/** The third angle of a triangle from the other two (NaN if they leave nothing). */
export function thirdAngle(a: number, b: number): number {
  const c = 180 - a - b;
  return c > 0 ? c : NaN;
}

/**
 * A ray inside a corner of two flat surfaces (two mirrors, or two faces of a prism) that meet at angle `corner`.
 * The ray leaves surface 1 making angle `withSurface1` with it and reaches surface 2. The triangle formed by the
 * corner and the two points on the surfaces gives the angle the ray makes with surface 2, and with its normal.
 */
export function cornerRay(corner: number, withSurface1: number): { withSurface2: number; withNormal2: number } {
  const withSurface2 = thirdAngle(corner, withSurface1);
  return { withSurface2, withNormal2: complement(withSurface2) };
}

/* ------------------------------------------------------------ right triangle */

/** sin, cos and tan of an angle in degrees, as a calculator in DEG mode gives them. */
export const sinDeg = (d: number) => Math.sin(rad(d));
export const cosDeg = (d: number) => Math.cos(rad(d));
export const tanDeg = (d: number) => Math.tan(rad(d));
/** The inverse keys: the angle (degrees) whose sin, cos or tan is x. */
export const asinDeg = (x: number) => deg(Math.asin(x));
export const acosDeg = (x: number) => deg(Math.acos(x));
export const atanDeg = (x: number) => deg(Math.atan(x));

/** The two legs of a right triangle from its hypotenuse and the acute angle θ (degrees). */
export function legs(hyp: number, angleDeg: number): { opposite: number; adjacent: number } {
  return { opposite: hyp * sinDeg(angleDeg), adjacent: hyp * cosDeg(angleDeg) };
}

/** Pythagoras: the hypotenuse from the two legs. */
export const hypotenuse = (a: number, b: number) => Math.hypot(a, b);

/** Pythagoras: the other leg from the hypotenuse and one leg (NaN if the leg is not shorter). */
export const otherLeg = (hyp: number, leg: number) => (leg < hyp ? Math.sqrt(hyp * hyp - leg * leg) : NaN);

/** The acute angle (degrees) opposite `opposite` and next to `adjacent`: tan θ = opposite/adjacent. */
export const angleFromLegs = (opposite: number, adjacent: number) => deg(Math.atan2(opposite, adjacent));

/**
 * A ray that goes down through a layer of depth h at angle θ to the vertical (the normal of a flat surface):
 * how far sideways it moves, x = h·tan θ, and how long its path is, L = h/cos θ.
 */
export function rayAcrossLayer(h: number, thetaDeg: number): { sideways: number; path: number } {
  return { sideways: h * tanDeg(thetaDeg), path: h / cosDeg(thetaDeg) };
}

/** The shadow of an upright stick of height h when the light comes at elevation α above the ground: h / tan α. */
export const shadowLength = (h: number, elevationDeg: number) => h / tanDeg(elevationDeg);

/** The elevation of the light (degrees) from a stick of height h and its shadow s. */
export const elevationFromShadow = (h: number, s: number) => angleFromLegs(h, s);

/** The perpendicular distance between a ray of length L and its first direction, after a turn of θ: L·sin θ. */
export const offsetAfter = (L: number, thetaDeg: number) => L * sinDeg(thetaDeg);

/* ---------------------------------------------------------- similar triangles */

/**
 * Similar triangles: a side `small` in one triangle matches `big` in the other, so every side is scaled by
 * big/small. Returns the side that matches `other`.
 */
export const similarSide = (small: number, big: number, other: number) => (other * big) / small;

/**
 * The two triangles of a straight line through a point (a pinhole, the centre of a lens): an object of height h
 * at distance u on one side, a screen at distance v on the other. The image height is h·v/u.
 */
export const throughPointImage = (h: number, u: number, v: number) => (h * v) / u;

/* --------------------------------------------------------------- small angles */

/** The arc a radius r sweeps through angle θ (radians): s = r·θ. One radian is the angle whose arc equals r. */
export const arc = (r: number, thetaRad: number) => r * thetaRad;

/** One row of the small-angle table: θ in radians, sin θ and tan θ, and the relative errors of θ ≈ sin θ, θ ≈ tan θ. */
export interface SmallAngleRow {
  deg: number;
  rad: number;
  sin: number;
  tan: number;
  cos: number;
  /** (θ − sin θ)/sin θ: how much θ overshoots sin θ, as a fraction */
  errSin: number;
  /** (tan θ − θ)/tan θ: how much θ falls short of tan θ, as a fraction */
  errTan: number;
  /** (tan θ − sin θ)/sin θ */
  errTanSin: number;
}

export function smallAngle(thetaDeg: number): SmallAngleRow {
  const r = rad(thetaDeg);
  const s = Math.sin(r);
  const t = Math.tan(r);
  return {
    deg: thetaDeg,
    rad: r,
    sin: s,
    tan: t,
    cos: Math.cos(r),
    errSin: (r - s) / s,
    errTan: (t - r) / t,
    errTanSin: (t - s) / s,
  };
}

/**
 * The error of putting θ (radians) in place of sin θ or tan θ at an angle: the larger of the two, which is always
 * the tan error (about θ²/3, twice the sin error).
 */
export const smallAngleError = (thetaDeg: number) => {
  const row = smallAngle(thetaDeg);
  return Math.max(row.errSin, row.errTan);
};

/** The largest angle (degrees) at which θ stands for sin θ and for tan θ within `tolerance` (a fraction): bisection. */
export function maxSmallAngle(tolerance: number): number {
  let lo = 1e-6;
  let hi = 89;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (smallAngleError(mid) <= tolerance) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * An object of size h seen from far away at distance D subtends a small angle θ ≈ h/D (radians). Exact: the
 * angle at the eye of the isosceles triangle, 2·atan(h/2D).
 */
export const subtendedExact = (h: number, D: number) => 2 * Math.atan(h / (2 * D));
export const subtendedSmall = (h: number, D: number) => h / D;

/** The "radians slip": the value a calculator in RAD mode returns for sin of a number meant in degrees. */
export const sinInRadMode = (x: number) => Math.sin(x);
