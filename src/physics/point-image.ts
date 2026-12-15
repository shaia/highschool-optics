/**
 * Lesson 2.2: the image of a point in a plane mirror, found the way a student draws it.
 *
 *  - Rays leave the object point P, meet the mirror at hit points and reflect (mirror.reflectDir).
 *    The backward extensions of any two reflected rays meet at one point, P′ (extensionsMeet); it is
 *    the same point for every pair of rays, and it is mirror.imageOfPoint.
 *  - The proof: the extension of the ray reflected at A crosses the normal through P at a point as far
 *    behind the mirror as P is in front (extensionOnNormal), whatever A is: triangles PNA and P′NA are
 *    congruent (a common side NA, a right angle at N, equal angles at A).
 *  - The image is virtual: no reflected light reaches a point behind the mirror (litByReflection), and
 *    on a screen in front of the mirror the reflected light is a patch that grows with the distance
 *    (reflectedPatch), never a point.
 *
 * Mirrors, coordinates and units as in ./mirror (x right, y up; the reflecting face is left of a → b).
 */

import { hitMirror, imageOfPoint, inFront, reflectDir, sideOf, seesInMirror, seenOnLine, frontNormal, type Mirror } from './mirror';
import { add, dist, dot, norm, scale, sub, type Vec2 } from './vec';

/** Where the line through p1 along d1 meets the line through p2 along d2 (null if parallel). */
export function lineMeet(p1: Vec2, d1: Vec2, p2: Vec2, d2: Vec2): Vec2 | null {
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(den) < 1e-14) return null;
  const w = sub(p2, p1);
  const t = (w[0] * d2[1] - w[1] * d2[0]) / den;
  return add(p1, scale(d1, t));
}

/** The foot N of the perpendicular from p to the mirror's line. */
export function footOfNormal(p: Vec2, m: Mirror): Vec2 {
  return sub(p, scale(frontNormal(m), sideOf(p, m)));
}

/** Object distance d: how far p is in front of the mirror's line (negative if behind). */
export const objectDistance = (p: Vec2, m: Mirror) => sideOf(p, m);

/** Image distance d′: how far the image of p is behind the mirror's line. */
export const imageDistance = (p: Vec2, m: Mirror) => -sideOf(imageOfPoint(p, m), m);

/** The ray from p that hits the mirror's line at `hit`, after reflection: unit direction (null if p is not in front). */
export function reflectedRay(p: Vec2, m: Mirror, hit: Vec2): { hit: Vec2; dir: Vec2 } | null {
  if (!inFront(p, m)) return null;
  return { hit, dir: norm(reflectDir(sub(hit, p), m)) };
}

/** The point on the mirror's line at signed distance s from the foot of the normal through p (s along a → b). */
export function pointAlong(p: Vec2, m: Mirror, s: number): Vec2 {
  return add(footOfNormal(p, m), scale(norm(sub(m.b, m.a)), s));
}

/**
 * The hit point of the ray from p whose angle of incidence is thetaDeg, on the side of the normal toward b
 * (side = +1) or toward a (side = −1): N + d·tanθ along the mirror.
 */
export function hitForAngle(p: Vec2, m: Mirror, thetaDeg: number, side: 1 | -1 = 1): Vec2 {
  const d = sideOf(p, m);
  return pointAlong(p, m, side * d * Math.tan((thetaDeg * Math.PI) / 180));
}

/** Where the backward extensions of the two rays reflected at hitA and hitB meet: the image P′. */
export function extensionsMeet(p: Vec2, m: Mirror, hitA: Vec2, hitB: Vec2): Vec2 | null {
  const a = reflectedRay(p, m, hitA);
  const b = reflectedRay(p, m, hitB);
  if (!a || !b) return null;
  return lineMeet(a.hit, a.dir, b.hit, b.dir);
}

/**
 * The proof of lesson 2.2: the backward extension of the ray reflected at `hit` crosses the normal through p
 * at `point`; `behind` is how far that point is behind the mirror. For every hit point, behind = d.
 */
export function extensionOnNormal(p: Vec2, m: Mirror, hit: Vec2): { point: Vec2; behind: number } | null {
  const r = reflectedRay(p, m, hit);
  if (!r) return null;
  const q = lineMeet(r.hit, r.dir, p, frontNormal(m));
  return q ? { point: q, behind: -sideOf(q, m) } : null;
}

/** Angle of incidence (deg) of the ray from p that hits the mirror's line at `hit`. */
export function incidenceDeg(p: Vec2, m: Mirror, hit: Vec2): number {
  const c = Math.abs(dot(norm(sub(hit, p)), frontNormal(m)));
  return (Math.acos(Math.min(1, c)) * 180) / Math.PI;
}

/**
 * Hit points of a fan of n rays from p spread evenly over the mirror segment (inset by `inset` of its
 * length at each end), each with its reflected direction. Empty if p is not in front.
 */
export function fanRays(p: Vec2, m: Mirror, n: number, inset = 0.04): { hit: Vec2; dir: Vec2 }[] {
  if (!inFront(p, m) || n < 1) return [];
  const out: { hit: Vec2; dir: Vec2 }[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : inset + ((1 - 2 * inset) * i) / (n - 1);
    const hit = add(m.a, scale(sub(m.b, m.a), t));
    out.push(reflectedRay(p, m, hit)!);
  }
  return out;
}

/**
 * Does reflected light from p reach point q? Only when q is in front of the mirror and the line from q to
 * the image of p crosses the mirror: the same test as "an eye at q sees p in the mirror". Never behind it.
 */
export const litByReflection = (p: Vec2, m: Mirror, q: Vec2) => seesInMirror(q, p, m);

/**
 * The stretch of a line (through q along dir, e.g. a screen parallel to the mirror) that the light from
 * p reflected by the whole mirror falls on, with its length. Null if the line is behind the mirror, or
 * if the light misses it. The light leaves the mirror as if from P′, so the patch grows with distance.
 */
export function reflectedPatch(p: Vec2, m: Mirror, q: Vec2, dir: Vec2): { ends: [Vec2, Vec2]; length: number } | null {
  if (!inFront(p, m) || !inFront(q, m)) return null;
  const ends = seenOnLine(p, m, q, dir);
  return ends ? { ends, length: dist(ends[0], ends[1]) } : null;
}

/**
 * The ray from p that reaches the eye after reflection: its hit point, its angle of incidence, and the
 * length of its path p → hit → eye, which equals the straight distance from the image P′ to the eye.
 */
export function rayToEye(p: Vec2, m: Mirror, eye: Vec2): { hit: Vec2; incidenceDeg: number; path: number } | null {
  if (!seesInMirror(eye, p, m)) return null;
  const hit = hitMirror(eye, sub(imageOfPoint(p, m), eye), m)!.point;
  return { hit, incidenceDeg: incidenceDeg(p, m, hit), path: dist(p, hit) + dist(hit, eye) };
}

/**
 * One-dimensional motion along the normal: the image's velocity when the object moves at vObject and the
 * mirror at vMirror (both along the same axis, signed). The image sits at x′ = 2·xMirror − x, so
 * v′ = 2·vMirror − vObject.
 */
export const imageVelocity = (vObject: number, vMirror: number) => 2 * vMirror - vObject;
