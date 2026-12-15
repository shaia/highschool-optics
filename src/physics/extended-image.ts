/**
 * Lesson 2.3: the image of an extended object in a plane mirror, a moving mirror, and the full-length mirror.
 *
 *  - An extended object is many points; its image is the image of each point (mirror.imageOfPoint), so the
 *    image of a shape is the shape of the images (imageOfShape). Every length is kept (imageSize), and the
 *    turning sense of the outline is reversed (handedness): the mirror swaps front and back, which we read
 *    as "left and right swapped".
 *  - Moving the mirror by s along its normal moves every image by 2s (shiftMirror, imageShift); an object
 *    moving at v_O in front of a mirror moving at v_M has an image moving at v_O − 2((v_O − v_M)·n)n
 *    (imageVelocity). The object–image distance is 2d (objectImageDistance).
 *  - A person of height H, eyes at height e, in front of a vertical wall mirror whose edges are at heights
 *    `bottom` and `top`: the ray from a body point at height y reaches the eye from the mirror at height
 *    (e + y)/2 (mirrorPointFor), whatever the distance, so the part of the body seen (bodySeen) does not
 *    depend on the distance. Seeing all of it needs a mirror H/2 long, from e/2 to (e + H)/2
 *    (mirror.fullLengthMirror).
 *
 * Mirrors, coordinates and units as in ./mirror (x right, y up; the reflecting face is left of a → b).
 */

import { frontNormal, imageOfPoint, type Mirror } from './mirror';
import { add, dist, dot, scale, sub, type Vec2 } from './vec';

/** The image of a shape given as a list of points: the image of each point, in the same order. */
export const imageOfShape = (pts: readonly Vec2[], m: Mirror): Vec2[] => pts.map((p) => imageOfPoint(p, m));

/** Signed area of a closed polygon (shoelace): positive when its points run counter-clockwise. */
export function signedArea(pts: readonly Vec2[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

/** +1 if the outline turns counter-clockwise, −1 if clockwise, 0 if it has no area. A mirror image flips it. */
export function handedness(pts: readonly Vec2[]): -1 | 0 | 1 {
  const a = signedArea(pts);
  return Math.abs(a) < 1e-12 ? 0 : a > 0 ? 1 : -1;
}

/** Length of the image of the segment a–b: always equal to |ab| (a plane mirror neither enlarges nor shrinks). */
export const imageSize = (a: Vec2, b: Vec2, m: Mirror) => dist(imageOfPoint(a, m), imageOfPoint(b, m));

/** Distance between an object point d in front of the mirror and its image (d behind it): 2d. */
export const objectImageDistance = (d: number) => 2 * d;

/** The mirror moved by s along its front normal (s > 0 toward the object side, s < 0 away from it). */
export function shiftMirror(m: Mirror, s: number): Mirror {
  const n = scale(frontNormal(m), s);
  return { a: add(m.a, n), b: add(m.b, n) };
}

/** How far the image of p moves when the mirror is moved by s along its normal: a vector of length 2|s|, along the normal. */
export const imageShift = (p: Vec2, m: Mirror, s: number): Vec2 => sub(imageOfPoint(p, shiftMirror(m, s)), imageOfPoint(p, m));

/**
 * Velocity of the image of a point that moves at vObj, in front of a mirror translating at vMirror (no rotation):
 * the component along the mirror is kept, the component along the normal becomes 2·v_M,n − v_O,n.
 */
export function imageVelocity(vObj: Vec2, vMirror: Vec2, m: Mirror): Vec2 {
  const n = frontNormal(m);
  return sub(vObj, scale(n, 2 * dot(sub(vObj, vMirror), n)));
}

/** The height on a vertical wall mirror at which light from a body point at height y reflects into an eye at height e. */
export const mirrorPointFor = (e: number, y: number) => (e + y) / 2;

/**
 * The stretch of the body [from, to] (heights above the floor) that a person of height H, eyes at height e, sees in a
 * vertical wall mirror whose edges are at heights `bottom` < `top`; null if nothing of the body is seen.
 * It does not depend on the distance to the mirror.
 */
export function bodySeen(H: number, e: number, bottom: number, top: number): [number, number] | null {
  const from = Math.max(0, 2 * bottom - e);
  const to = Math.min(H, 2 * top - e);
  return to > from + 1e-12 ? [from, to] : null;
}

/**
 * A clock without digits seen in a plane mirror that is parallel to its face: every hand at angle θ from 12 (clockwise)
 * appears at −θ, so a time t (minutes after 12:00, 0 ≤ t < 720) appears as 720 − t. The map is its own inverse:
 * it also gives the real time from the time read in the mirror.
 */
export const clockInMirror = (t: number) => (720 - (((t % 720) + 720) % 720)) % 720;
