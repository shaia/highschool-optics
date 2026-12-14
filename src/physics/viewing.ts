/**
 * Lesson 4.5: an arbitrary ray through a thin lens, the region from which an eye sees an image, and
 * the magnifying glass. Built on the ideal thin lens of ./lens ("real is positive", light toward +x,
 * the lens is the plane x = lens.x, the optical axis is y = 0).
 *
 *  - The focal-plane construction: the helper ray through the centre, parallel to the given ray, meets
 *    the focal plane x = lens.x + f at Q = focalPlanePoint(lens, slope). The refracted ray passes
 *    through Q (converging lens: Q is behind the lens), or its backward extension does (diverging
 *    lens: f < 0 puts Q in front of the lens).
 *  - The viewing region of an image point I: the eye, to the right of the lens, sees I when the line
 *    from the eye back toward I crosses the lens inside its aperture, and, for a real image, when the
 *    eye is beyond I (lens.seesImage). Its edges are the lines from I through the two rims.
 *  - The magnifying glass: an object inside f gives a virtual, upright, enlarged image; an eye at the
 *    lens sees it under the angle h/u. The angular magnification against the naked eye at the near
 *    point D is D/u (beyond the Bagrut; lens.magnifierNear / magnifierRelaxed are its two limits).
 */

import {
  focalPlanePoint,
  imageDistance,
  imagePoint,
  seesImage,
  traceThinLens,
  type LensRay,
  type ThinLens,
} from './lens';
import type { Vec2 } from './vec';

/** The helper ray of the construction: through the centre of the lens, with the given slope. */
export function helperRay(lens: ThinLens, slope: number, xStart: number): LensRay {
  const wide = { ...lens, half: Infinity };
  return traceThinLens(wide, [xStart, slope * (xStart - lens.x)], slope);
}

export interface Construction {
  /** the given ray, traced through the lens (the aperture is ignored: a construction, not a beam) */
  ray: LensRay;
  /** the helper ray through the centre, parallel to the given ray */
  helper: LensRay;
  /** where the helper ray meets the focal plane; the refracted ray (or its extension) passes here */
  Q: Vec2;
  /** true for a diverging lens: Q lies in front of the lens, on the backward extension of the refracted ray */
  onExtension: boolean;
}

/** The focal-plane construction of the ray from `start` with slope dy/dx. */
export function construct(lens: ThinLens, start: Vec2, slope: number): Construction {
  const wide = { ...lens, half: Infinity };
  const ray = traceThinLens(wide, start, slope);
  return { ray, helper: helperRay(lens, slope, start[0]), Q: focalPlanePoint(lens, slope), onExtension: lens.f < 0 };
}

/** The slope of the refracted ray found by the construction alone: the line from the hit point through Q. */
export function slopeByConstruction(lens: ThinLens, yHit: number, slopeIn: number): number {
  const Q = focalPlanePoint(lens, slopeIn);
  return (Q[1] - yHit) / (Q[0] - lens.x);
}

/** Where the refracted ray (or its backward extension) crosses the optical axis; Infinity when it leaves parallel. */
export function axisCrossing(r: LensRay): number {
  if (Math.abs(r.slopeOut) < 1e-12) return Infinity;
  return r.hit[0] - r.hit[1] / r.slopeOut;
}

/**
 * The reverse construction: given an incoming ray (height at the lens, slope) and the outgoing slope,
 * the helper ray through the centre meets the outgoing ray in the focal plane, so f follows.
 */
export function focalFromRay(yHit: number, slopeIn: number, slopeOut: number): number {
  // helper: y = slopeIn·x; outgoing: y = yHit + slopeOut·x (x from the lens); they meet at x = f
  return yHit / (slopeIn - slopeOut);
}

/** A tilted parallel beam (all rays with one slope) is brought to one point: Q in the focal plane. */
export const beamFocus = focalPlanePoint;

// ---------------------------------------------------------------- the viewing region

/** The line through two points, evaluated at x. */
const lineAt = (a: Vec2, b: Vec2, x: number) => a[1] + ((b[1] - a[1]) / (b[0] - a[0])) * (x - a[0]);

/**
 * The region (a polygon, to the right of the lens, cut at x = xMax) from which an eye sees the image
 * point I. Real image: the wedge beyond I between the lines from the rims through I. Virtual image: the
 * strip from the lens outward between the lines from I through the rims. Empty when I is at infinity.
 */
export function viewingRegion(lens: ThinLens, I: Vec2, xMax: number): Vec2[] {
  if (!Number.isFinite(I[0]) || !Number.isFinite(I[1])) return [];
  const top: Vec2 = [lens.x, lens.half];
  const bot: Vec2 = [lens.x, -lens.half];
  if (I[0] > lens.x) {
    if (xMax <= I[0]) return [];
    // the ray through the top rim passes I and goes on below; the edges swap at I
    return [I, [xMax, lineAt(top, I, xMax)], [xMax, lineAt(bot, I, xMax)]];
  }
  return [top, [xMax, lineAt(I, top, xMax)], [xMax, lineAt(I, bot, xMax)], bot];
}

/** The heights between which an eye at distance x (x > lens.x) sees I: [low, high], or null when it cannot. */
export function viewingSpan(lens: ThinLens, I: Vec2, x: number): [number, number] | null {
  if (x <= lens.x || !Number.isFinite(I[0])) return null;
  if (I[0] > lens.x && x <= I[0]) return null;
  const a = lineAt(I, [lens.x, lens.half], x);
  const b = lineAt(I, [lens.x, -lens.half], x);
  return [Math.min(a, b), Math.max(a, b)];
}

/**
 * The light from image point I on a screen at x (x > lens.x): the patch between the two lines from the
 * rims through I. It shrinks to the point I on the image plane, and widens on both sides of it.
 */
export function lightSpan(lens: ThinLens, I: Vec2, x: number): [number, number] | null {
  if (x <= lens.x || !Number.isFinite(I[0])) return null;
  const a = lineAt([lens.x, lens.half], I, x);
  const b = lineAt([lens.x, -lens.half], I, x);
  return [Math.min(a, b), Math.max(a, b)];
}

/** The share (0–1) of the image, from base to tip, that an eye at `eye` sees, sampled at n points. */
export function seenPart(lens: ThinLens, base: Vec2, tip: Vec2, eye: Vec2, n = 41): number {
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    if (seesImage(lens, [base[0] + (tip[0] - base[0]) * t, base[1] + (tip[1] - base[1]) * t], eye)) k++;
  }
  return k / n;
}

/** The eye sees the whole image (from base on the axis to tip) when it sees both its ends. */
export function seesWhole(lens: ThinLens, base: Vec2, tip: Vec2, eye: Vec2): boolean {
  return seesImage(lens, base, eye) && seesImage(lens, tip, eye);
}

/** The heights at distance x from which the eye sees both ends of the image, or null. */
export function wholeSpan(lens: ThinLens, base: Vec2, tip: Vec2, x: number): [number, number] | null {
  const a = viewingSpan(lens, base, x);
  const b = viewingSpan(lens, tip, x);
  if (!a || !b) return null;
  const lo = Math.max(a[0], b[0]);
  const hi = Math.min(a[1], b[1]);
  return lo <= hi ? [lo, hi] : null;
}

/**
 * The nearest distance (x, from the lens plane) from which an eye on some line sees the whole image of
 * an object of height h at distance u: where the two viewing wedges (of the image's base and tip) first
 * overlap. For a real image the wedges open beyond it; null for a virtual image (they overlap at the lens).
 */
export function wholeFrom(lens: ThinLens, u: number, h: number): number | null {
  const base = imagePoint(lens, [lens.x - u, 0]);
  const tip = imagePoint(lens, [lens.x - u, h]);
  if (base[0] <= lens.x) return null;
  // the wedges meet where the edge of the tip's wedge nearer the axis meets the base's edge on the same side
  const sgn = Math.sign(tip[1]) || 1;
  // tip edge nearer the axis: the line through the rim on the far side of the axis from the tip, mirrored past I
  const tipEdge = (x: number) => lineAt(tip, [lens.x, sgn * lens.half], x);
  const baseEdge = (x: number) => lineAt(base, [lens.x, -sgn * lens.half], x);
  // both are straight lines in x beyond the image: solve tipEdge = baseEdge
  const x1 = base[0] + 1;
  const d0 = tipEdge(base[0]) - baseEdge(base[0]);
  const d1 = tipEdge(x1) - baseEdge(x1);
  if (Math.abs(d1 - d0) < 1e-12) return null;
  return base[0] - d0 / (d1 - d0) - lens.x;
}

// ---------------------------------------------------------------- the magnifying glass

export interface Magnifier {
  /** image distance (negative: virtual, on the object's side) */
  v: number;
  /** linear magnification */
  m: number;
  /** angle under which an eye at the lens sees the object's image [rad], h/u for small angles */
  angleWith: number;
  /** angle under which the naked eye sees the object at the near point D [rad] */
  angleNaked: number;
  /** angular magnification angleWith / angleNaked (beyond the Bagrut) */
  M: number;
}

/**
 * A magnifying glass of focal length f, object of height h at u (u < f), near point D. The eye is `e`
 * behind the lens (0: at the lens, the textbook case, where the image subtends exactly the angle h/u).
 */
export function magnifier(f: number, u: number, h: number, D = 25, e = 0): Magnifier {
  const v = imageDistance(u, f);
  const m = Number.isFinite(v) ? -v / u : Infinity;
  const tanWith = Number.isFinite(v) && v < 0 ? Math.abs(m * h) / (-v + e) : h / u;
  const tanNaked = h / D;
  return { v, m, angleWith: Math.atan(tanWith), angleNaked: Math.atan(tanNaked), M: tanWith / tanNaked };
}

/** The object distance that puts the virtual image of a magnifying glass at distance d in front of it. */
export const objectForImageAt = (f: number, d: number) => (d * f) / (d + f);
