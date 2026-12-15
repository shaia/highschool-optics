/**
 * Two mirrors and a turning mirror (lesson 2.5), built on mirror.ts.
 *
 *  - `wedge` and `parallelPair` build the two standard pairs: mirrors meeting at a hinge at angle θ, and
 *    two mirrors facing each other a distance L apart. Mirror 0 is "mirror 1" in the text, mirror 1 is "mirror 2".
 *  - An image in a pair is named by its chain: the mirrors in the order the light meets them on its way
 *    from the object to the eye ([0, 1] is the image "12": mirror 1 first, then mirror 2). `lightChains`
 *    finds the chains that build a given image, `sightPath` the actual ray from the object to an eye.
 *  - `leverShift` / `leverAngle`: the optical lever, a mirror turned by α sends its spot D·tan 2α along a scale.
 *  - `secondIncidenceDeg`, `raysAngleDeg`: a ray reflected by two mirrors at angle θ.
 *
 * World coordinates: x right, y up. Angles in degrees where the name says Deg.
 */

import { hitMirror, imageOfPoint, inFront, type Mirror, type MirrorImage } from './mirror';
import { dist, sub, type Vec2 } from './vec';

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/**
 * Two mirrors of length `length` hinged at `hinge`: mirror 0 along angle `turnDeg` (0: along +x), mirror 1
 * at θ further counter-clockwise. Both reflecting faces look into the wedge between them.
 */
export function wedge(thetaDeg: number, length: number, hinge: Vec2 = [0, 0], turnDeg = 0): [Mirror, Mirror] {
  const u0: Vec2 = [Math.cos(rad(turnDeg)), Math.sin(rad(turnDeg))];
  const u1: Vec2 = [Math.cos(rad(turnDeg + thetaDeg)), Math.sin(rad(turnDeg + thetaDeg))];
  const end = (u: Vec2): Vec2 => [hinge[0] + u[0] * length, hinge[1] + u[1] * length];
  // the front face is left of a → b: hinge → end for mirror 0, end → hinge for mirror 1
  return [
    { a: hinge, b: end(u0) },
    { a: end(u1), b: hinge },
  ];
}

/** Two vertical mirrors facing each other: mirror 0 on x = 0, mirror 1 on x = gap, each from y = −half to half. */
export function parallelPair(gap: number, half: number): [Mirror, Mirror] {
  return [
    { a: [0, half], b: [0, -half] },
    { a: [gap, -half], b: [gap, half] },
  ];
}

/** The image built by reflecting p in the mirrors of `chain`, first mirror first (the light's order). */
export function chainImage(p: Vec2, chain: number[], m: Mirror[]): Vec2 {
  return chain.reduce<Vec2>((q, j) => imageOfPoint(q, m[j]), p);
}

/**
 * Is the chain a real sequence of reflections? Every intermediate image (and the object itself) must be
 * in front of the next mirror; an image behind a mirror's plane has no image in it.
 */
export function chainExists(p: Vec2, chain: number[], m: Mirror[]): boolean {
  let q = p;
  for (const j of chain) {
    if (!inFront(q, m[j])) return false;
    q = imageOfPoint(q, m[j]);
  }
  return true;
}

/**
 * The light orders (chains) that produce the image `img` of p: one, or two when two different orders land on
 * the same point (the image "12" = "21" of perpendicular mirrors). A chain alternates between the mirrors
 * (a second reflection in the same plane mirror undoes the first), so the two alternating chains of the
 * image's length are tried, and kept if they exist and rebuild the point. This does not depend on the
 * direction in which img.order lists the mirrors.
 */
export function lightChains(p: Vec2, img: MirrorImage, m: Mirror[], tol = 1e-6): number[][] {
  const out: number[][] = [];
  for (const first of [0, 1]) {
    const c = Array.from({ length: img.order.length }, (_, k) => (first + k) % 2);
    if (chainExists(p, c, m) && dist(chainImage(p, c, m), img.point) < tol) out.push(c);
  }
  return out;
}

/** True if the open segment from → to crosses any mirror (ends excluded). */
function blocked(from: Vec2, to: Vec2, m: Mirror[]): boolean {
  return m.some((mi) => {
    const h = hitMirror(from, sub(to, from), mi);
    return h !== null && h.t < 1 - 1e-9;
  });
}

/**
 * The ray by which an eye sees the image of p built by `chain`: [p, first reflection point, …, eye], or null
 * if the eye cannot see that image from where it is (a reflection point misses its mirror, a leg is blocked
 * by the other mirror, or the eye is behind the last mirror).
 *
 * Built backwards: the eye looks toward the last image; where that line crosses the last mirror is the last
 * reflection point; from there the light came from the previous image, and so on down to the object.
 */
export function sightPath(p: Vec2, chain: number[], m: Mirror[], eye: Vec2): Vec2[] | null {
  if (!chainExists(p, chain, m)) return null;
  const imgs: Vec2[] = [p];
  for (const j of chain) imgs.push(imageOfPoint(imgs[imgs.length - 1], m[j]));
  const pts: Vec2[] = [eye];
  let cur = eye;
  for (let k = chain.length; k >= 1; k--) {
    const mirror = m[chain[k - 1]];
    if (!inFront(cur, mirror)) return null;
    const h = hitMirror(cur, sub(imgs[k], cur), mirror);
    if (!h || h.t >= 1) return null;
    if (blocked(cur, h.point, m)) return null;
    pts.push(h.point);
    cur = h.point;
  }
  if (blocked(cur, p, m)) return null;
  pts.push(p);
  return pts.reverse();
}

/** The name of a chain as printed in the lesson: mirror numbers from 1, in the light's order ("12"). */
export const chainName = (chain: number[]) => chain.map((j) => j + 1).join('');

// ── the turning mirror ──────────────────────────────────────────────────────────────────────

/**
 * Optical lever: a mirror turned by α (deg) turns the reflected beam by 2α, so the spot moves D·tan 2α along
 * a scale perpendicular to the original beam at distance D from the mirror.
 */
export const leverShift = (D: number, alphaDeg: number) => D * Math.tan(rad(2 * alphaDeg));

/** The mirror's turn α (deg) that moves the spot by x on a scale at distance D: α = ½·atan(x/D). */
export const leverAngle = (D: number, x: number) => deg(Math.atan2(x, D)) / 2;

// ── two reflections ─────────────────────────────────────────────────────────────────────────

/**
 * Angle of incidence (deg) at the second mirror for a ray that meets the first at θ₁, the mirrors at angle θ:
 * γ = θ − θ₁ (the triangle hinge–first hit–second hit). The ray reaches the second mirror only if 0 < γ < 90°.
 */
export const secondIncidenceDeg = (thetaDeg: number, i1Deg: number) => thetaDeg - i1Deg;

/**
 * The angle (deg, 0 … 180) between the incoming and the outgoing direction after both reflections: the ray
 * turns through 360° − 2θ, which is the same as turning 2θ the other way, so the smaller of the two.
 */
export const raysAngleDeg = (thetaDeg: number) => Math.min(2 * thetaDeg, 360 - 2 * thetaDeg);
