/**
 * Lesson 2.4: the field of view of an eye in a plane mirror, built on ./mirror.
 *
 * The eye E sees a point P in the mirror when the line from E to P's image P′ crosses the mirror
 * (mirror.seesInMirror). Reflecting the whole picture across the mirror turns that into the same test
 * for the line from E′ (the eye's image) to P: so the eye sees exactly the points of the region in front
 * of the mirror between the two rays that start at E′ and pass through the mirror's ends
 * (mirror.fieldOfView). This file adds what lesson 2.4 measures on that region:
 *
 *  - fieldRegion: the region as a polygon, for drawing;
 *  - fieldAngleDeg: its opening angle at E′ (equal to the angle the mirror subtends at the eye);
 *  - seenSpan: the stretch of a wall parallel to the mirror that the eye sees, with its width
 *    (mirror.widthSeen: w(d + D)/d while the eye sees the wall through the whole mirror);
 *  - seenShift: how far that stretch moves when the eye steps sideways (the opposite way, sD/d);
 *  - mirrorWidthFor / maxDistanceFor: the inverse questions (how wide a mirror, how far back);
 *  - seeEachOther: two people see each other in the mirror, or neither does (reversibility).
 *
 * World coordinates as in ./mirror: x right, y up; lengths in any one unit.
 */

import { fieldOfView, frontNormal, seenOnLine, seesInMirror, type Mirror } from './mirror';
import { add, dot, norm, scale, sub, type Vec2 } from './vec';

/**
 * The field of view as a quadrilateral: the mirror's ends a and b, and the points `far` units along
 * each edge from them. Clip it to the room when drawing.
 */
export function fieldRegion(eye: Vec2, m: Mirror, far: number): Vec2[] {
  const f = fieldOfView(eye, m);
  return [m.a, m.b, add(m.b, scale(f.edgeB, far)), add(m.a, scale(f.edgeA, far))];
}

/** The opening angle of the field at the eye's image E′, in degrees (0 … 180). */
export function fieldAngleDeg(eye: Vec2, m: Mirror): number {
  const f = fieldOfView(eye, m);
  const c = Math.max(-1, Math.min(1, dot(f.edgeA, f.edgeB)));
  return (Math.acos(c) * 180) / Math.PI;
}

/** Distance of the eye in front of the mirror's line (negative behind it). */
export const eyeDistance = (eye: Vec2, m: Mirror) => dot(sub(eye, m.a), frontNormal(m));

export interface SeenSpan {
  /** where the two field edges meet the wall: from mirror end a's edge, from mirror end b's edge */
  ends: [Vec2, Vec2];
  /** coordinates of the ends along the mirror's direction a → b, measured from the mirror's centre */
  from: number;
  to: number;
  width: number;
}

/**
 * The stretch of a wall parallel to the mirror, at distance D in front of it, that the eye sees in the
 * mirror. null when an edge of the field does not reach the wall (the eye is level with the mirror's line).
 */
export function seenSpan(eye: Vec2, m: Mirror, D: number): SeenSpan | null {
  const n = frontNormal(m);
  const u = norm(sub(m.b, m.a));
  const c = scale(add(m.a, m.b), 0.5);
  const seg = seenOnLine(eye, m, add(c, scale(n, D)), u);
  if (!seg) return null;
  const s0 = dot(sub(seg[0], c), u);
  const s1 = dot(sub(seg[1], c), u);
  return { ends: seg, from: Math.min(s0, s1), to: Math.max(s0, s1), width: Math.abs(s1 - s0) };
}

/**
 * The eye, at distance d from the mirror, steps sideways by s (along the mirror): the stretch it sees on
 * a wall at distance D in front of the mirror moves by −s·D/d, the opposite way and farther when the
 * wall is farther than the eye. Its width does not change.
 */
export const seenShift = (s: number, d: number, D: number) => (-s * D) / d;

/** The narrowest mirror in which an eye at distance d sees a stretch W of a wall at distance D: W·d/(d + D). */
export const mirrorWidthFor = (W: number, d: number, D: number) => (W * d) / (d + D);

/**
 * The largest distance from a mirror of width w at which the eye still sees a stretch W of a wall at
 * distance D (W > w): w·D/(W − w). Closer than that, it sees more. Infinity when W ≤ w.
 */
export const maxDistanceFor = (W: number, w: number, D: number) => (W <= w ? Infinity : (w * D) / (W - w));

/**
 * Two people at a and b: does each see the other in the mirror? Light from b to a's eye and from a to
 * b's eye follow the same path in opposite directions, so the answer is the same both ways.
 */
export function seeEachOther(a: Vec2, b: Vec2, m: Mirror): boolean {
  return seesInMirror(a, b, m) && seesInMirror(b, a, m);
}
