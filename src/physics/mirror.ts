/**
 * Plane mirrors (chapter 2).
 *
 * A mirror is a segment a → b. Its reflecting face is the LEFT side of a → b (the side the normal
 * `frontNormal` points to); `traceMirrors` reflects from either face unless `oneSided` is set, the
 * image and field-of-view functions use the front face only.
 *
 * World coordinates: x to the right, y up (as toScreen in src/sims/core/canvas.ts expects).
 * Angles of incidence and reflection are measured from the normal, in radians unless a name says deg.
 * Units are whatever the caller uses, as long as they are consistent.
 */

import { add, dot, len, norm, scale, sub, type Vec2 } from './vec';

export interface Mirror {
  a: Vec2;
  b: Vec2;
}

const EPS = 1e-9;

/** Unit normal on the reflecting (left-of-a→b) face. */
export function frontNormal(m: Mirror): Vec2 {
  const d = norm(sub(m.b, m.a));
  return [-d[1], d[0]];
}

/** Signed distance of p from the mirror's line: > 0 in front, < 0 behind. */
export const sideOf = (p: Vec2, m: Mirror) => dot(sub(p, m.a), frontNormal(m));

/** True if p is strictly in front of the reflecting face (on the line counts as not in front). */
export const inFront = (p: Vec2, m: Mirror) => sideOf(p, m) > EPS;

/** The image of point p: its reflection across the mirror's line (equal distance, on the same normal). */
export function imageOfPoint(p: Vec2, m: Mirror): Vec2 {
  const n = frontNormal(m);
  return sub(p, scale(n, 2 * dot(sub(p, m.a), n)));
}

/** Direction after reflection: d − 2(d·n)n. Works for either face. */
export function reflectDir(d: Vec2, m: Mirror): Vec2 {
  const n = frontNormal(m);
  return sub(d, scale(n, 2 * dot(d, n)));
}

/** Angle between a direction and the mirror's normal, 0 … π/2 (the angle of incidence of a ray along d). */
export function incidenceAngle(d: Vec2, m: Mirror): number {
  const c = Math.abs(dot(norm(d), frontNormal(m)));
  return Math.acos(Math.min(1, c));
}

/** Where a ray from origin along dir meets the mirror segment, with its parameter t (> 0), or null. */
export function hitMirror(origin: Vec2, dir: Vec2, m: Mirror): { t: number; point: Vec2 } | null {
  const e = sub(m.b, m.a);
  const den = dir[0] * e[1] - dir[1] * e[0];
  if (Math.abs(den) < 1e-14) return null;
  const w = sub(m.a, origin);
  const t = (w[0] * e[1] - w[1] * e[0]) / den;
  const s = (w[0] * dir[1] - w[1] * dir[0]) / den;
  if (t <= EPS || s < -1e-12 || s > 1 + 1e-12) return null;
  return { t, point: add(origin, scale(dir, t)) };
}

export interface MirrorPath {
  /** origin, every reflection point, and the end of the last leg */
  points: Vec2[];
  /** index of the mirror hit at points[i + 1] */
  hits: number[];
  /** direction of the last leg (unit) */
  out: Vec2;
}

/**
 * Follow a ray through a set of mirrors. Stops after maxBounces, or when the ray leaves; the last leg
 * is drawn `length` long. oneSided: a ray that meets a mirror from behind is absorbed there.
 */
export function traceMirrors(
  origin: Vec2,
  dir: Vec2,
  mirrors: Mirror[],
  o: { maxBounces?: number; length?: number; oneSided?: boolean } = {},
): MirrorPath {
  const maxB = o.maxBounces ?? 50;
  const L = o.length ?? 1000;
  let p = origin;
  let d = norm(dir);
  const points: Vec2[] = [p];
  const hits: number[] = [];
  let last = -1;
  for (let k = 0; k < maxB; k++) {
    let best: { t: number; point: Vec2 } | null = null;
    let bi = -1;
    mirrors.forEach((m, i) => {
      if (i === last) return;
      const h = hitMirror(p, d, m);
      if (h && (!best || h.t < best.t)) {
        best = h;
        bi = i;
      }
    });
    if (!best) break;
    const hit = best as { t: number; point: Vec2 };
    points.push(hit.point);
    if (o.oneSided && dot(d, frontNormal(mirrors[bi])) > 0) return { points, hits: [...hits, bi], out: d };
    hits.push(bi);
    d = reflectDir(d, mirrors[bi]);
    p = hit.point;
    last = bi;
  }
  points.push(add(p, scale(d, L)));
  return { points, hits, out: d };
}

/** Angle (deg, 0 … 180) by which a ray turned between direction a and direction b. */
export function deviationDeg(a: Vec2, b: Vec2): number {
  const c = dot(norm(a), norm(b));
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

/** Signed rotation (deg, −180 … 180, counter-clockwise positive) from direction a to direction b. */
export function rotationDeg(a: Vec2, b: Vec2): number {
  const r = Math.atan2(a[0] * b[1] - a[1] * b[0], dot(a, b));
  return (r * 180) / Math.PI;
}

/** A copy of the mirror turned by angle (rad, counter-clockwise) about point c. */
export function rotateMirror(m: Mirror, angle: number, c: Vec2 = scale(add(m.a, m.b), 0.5)): Mirror {
  const cs = Math.cos(angle);
  const sn = Math.sin(angle);
  const r = (p: Vec2): Vec2 => {
    const q = sub(p, c);
    return [c[0] + q[0] * cs - q[1] * sn, c[1] + q[0] * sn + q[1] * cs];
  };
  return { a: r(m.a), b: r(m.b) };
}

/**
 * Deviation of a ray reflected by two mirrors meeting at angle θ (deg), the ray hitting both:
 * 360° − 2θ, whatever the angle of incidence (θ = 90°: the ray comes straight back).
 */
export const twoMirrorDeviationDeg = (thetaDeg: number) => 360 - 2 * thetaDeg;

// ── what an eye sees in the mirror ────────────────────────────────────────────────────────────

/**
 * Can an eye see point p in the mirror? Yes when both are in front of the reflecting face and the line
 * from the eye to p's image crosses the mirror segment.
 */
export function seesInMirror(eye: Vec2, p: Vec2, m: Mirror): boolean {
  if (!inFront(eye, m) || !inFront(p, m)) return false;
  const h = hitMirror(eye, sub(imageOfPoint(p, m), eye), m);
  return h !== null && h.t <= 1 + 1e-12;
}

/** The point on the mirror where the ray from p reflects into the eye, or null if the eye cannot see p. */
export function reflectionPoint(eye: Vec2, p: Vec2, m: Mirror): Vec2 | null {
  if (!seesInMirror(eye, p, m)) return null;
  return hitMirror(eye, sub(imageOfPoint(p, m), eye), m)!.point;
}

export interface FieldOfView {
  /** the eye's image E′ behind the mirror: the apex of the field */
  apex: Vec2;
  /** the field's edges: from mirror end a along edgeA, from mirror end b along edgeB (unit) */
  edgeA: Vec2;
  edgeB: Vec2;
}

/**
 * The field of view of an eye in the mirror: the region in front of the mirror between the two rays
 * that start at the eye's image E′ and pass through the mirror's ends.
 */
export function fieldOfView(eye: Vec2, m: Mirror): FieldOfView {
  const apex = imageOfPoint(eye, m);
  return { apex, edgeA: norm(sub(m.a, apex)), edgeB: norm(sub(m.b, apex)) };
}

/**
 * Where the two field edges meet the line through q along dir (e.g. a wall parallel to the mirror):
 * the stretch of that line the eye sees. Returns [onEdgeA, onEdgeB], or null if an edge misses it.
 */
export function seenOnLine(eye: Vec2, m: Mirror, q: Vec2, dir: Vec2): [Vec2, Vec2] | null {
  const f = fieldOfView(eye, m);
  const meet = (o: Vec2, d: Vec2): Vec2 | null => {
    const den = d[0] * dir[1] - d[1] * dir[0];
    if (Math.abs(den) < 1e-14) return null;
    const w = sub(q, o);
    const t = (w[0] * dir[1] - w[1] * dir[0]) / den;
    return t >= -1e-12 ? add(o, scale(d, t)) : null;
  };
  const A = meet(m.a, f.edgeA);
  const B = meet(m.b, f.edgeB);
  return A && B ? [A, B] : null;
}

/**
 * Width seen on a wall parallel to a mirror of width w, the eye at distance d in front of the mirror
 * and the wall at distance D in front of it too (same side): w·(d + D)/d. Independent of the eye's
 * sideways position while the eye still sees the wall through the whole mirror.
 */
export const widthSeen = (w: number, d: number, D: number) => (w * (d + D)) / d;

/**
 * The shortest vertical wall mirror in which a person of height H, eyes at height e, sees all of
 * themselves: half their height, bottom edge at e/2 above the floor, top at (e + H)/2.
 * Independent of the distance to the mirror.
 */
export function fullLengthMirror(H: number, e: number): { length: number; bottom: number; top: number } {
  return { length: H / 2, bottom: e / 2, top: (e + H) / 2 };
}

// ── two mirrors ──────────────────────────────────────────────────────────────────────────────

export interface MirrorImage {
  point: Vec2;
  /** the mirrors (indices) in the order the light meets them on its way to the eye, first to last */
  order: number[];
}

/**
 * Images of point p in two mirrors facing each other (their front faces toward p), found by reflecting
 * again and again: an image counts only if the previous one is in front of the mirror that reflects
 * it. Mirrors are taken as long as given, so pass long segments for "infinite" mirrors.
 * Duplicates (within tol) are merged; parallel mirrors are cut at maxOrder reflections.
 */
export function imagesInTwoMirrors(p: Vec2, m: [Mirror, Mirror], maxOrder = 12, tol = 1e-6): MirrorImage[] {
  const out: MirrorImage[] = [];
  const isNew = (q: Vec2) => out.every((o) => len(sub(o.point, q)) > tol) && len(sub(p, q)) > tol;
  for (const first of [0, 1]) {
    let cur = p;
    const order: number[] = [];
    for (let k = 0; k < maxOrder; k++) {
      const j = (first + k) % 2;
      if (!inFront(cur, m[j])) break;
      cur = imageOfPoint(cur, m[j]);
      order.push(j);
      if (isNew(cur)) out.push({ point: cur, order: [...order] });
    }
  }
  return out;
}

/**
 * Number of images in two mirrors at angle θ (deg) when 360/θ is a whole number n: n − 1 when n is
 * even (90° → 3, 60° → 5); when n is odd, n − 1 only for an object on the bisector, n otherwise
 * (72° → 5, or 4 on the bisector). Other angles depend on where the object stands: null, use
 * imagesInTwoMirrors.
 */
export function imageCount(thetaDeg: number, onBisector = false): number | null {
  const n = 360 / thetaDeg;
  if (Math.abs(n - Math.round(n)) > 1e-9) return null;
  const k = Math.round(n);
  return k % 2 === 0 || onBisector ? k - 1 : k;
}

/** Distances (from the first mirror, signed along its normal) of the images of an object between two parallel mirrors. */
export function parallelImageDistances(a: number, L: number, order: number): number[] {
  // object at distance a from mirror 1 (x = 0), mirror 2 at x = L; returns image positions x
  const xs: number[] = [];
  for (const first of [0, 1]) {
    let x = a;
    for (let k = 0; k < order; k++) {
      x = (first + k) % 2 === 0 ? -x : 2 * L - x;
      xs.push(x);
    }
  }
  return xs;
}
