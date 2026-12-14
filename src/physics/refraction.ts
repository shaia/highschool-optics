/**
 * Refraction physics for chapter 3, pure and unit-tested (tests/physics/refraction.test.ts).
 *
 * Angles are in radians and measured from the normal, as the course measures them. Lengths are in
 * whatever unit the caller uses (metres in the sims). Every number printed in a lesson, a question or a
 * workbook solution of chapter 3 is computed with these functions, not by hand.
 */

import type { Vec2 } from './vec';

/** speed of light in vacuum [m/s], as on the formula sheet */
export const C = 3e8;

export const deg = (rad: number) => (rad * 180) / Math.PI;
export const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Refractive indices the course uses, rounded as in Bagrut papers. */
export const N = {
  vacuum: 1,
  air: 1,
  water: 1.33,
  glycerol: 1.47,
  glass: 1.5,
  perspex: 1.49,
  diamond: 2.42,
} as const;

/* ------------------------------------------------------------------ the law */

/**
 * Snell's law, n₁ sin θ₁ = n₂ sin θ₂. Returns the refraction angle, or null when there is no
 * refracted ray (total internal reflection). θ₁ may be negative: the sign is kept.
 */
export function snell(n1: number, n2: number, theta1: number): number | null {
  const s = (n1 / n2) * Math.sin(theta1);
  if (Math.abs(s) > 1) return null;
  return Math.asin(s);
}

/** The critical angle going from n1 into n2, or null when n1 ≤ n2 (no total reflection is possible). */
export function criticalAngle(n1: number, n2: number): number | null {
  if (n1 <= n2) return null;
  return Math.asin(n2 / n1);
}

/** Speed of light in a medium of index n, v = c/n. */
export const speedIn = (n: number) => C / n;
/** Index from a measured speed, n = c/v. */
export const indexFromSpeed = (v: number) => C / v;

/** Relative index of medium 2 with respect to medium 1 from a measured pair of angles. */
export const relativeIndex = (theta1: number, theta2: number) => Math.sin(theta1) / Math.sin(theta2);

/**
 * Fraction of the power reflected at a smooth interface (Fresnel, unpolarised light). 1 beyond the
 * critical angle. Used by the sims to draw the reflected ray with honest brightness; the Bagrut does
 * not ask for the formula, only for the trend (more reflection at grazing incidence and near θc).
 */
export function reflectance(n1: number, n2: number, theta1: number): number {
  const t = snell(n1, n2, theta1);
  if (t === null) return 1;
  const ci = Math.cos(theta1);
  const ct = Math.cos(t);
  const rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct);
  const rp = (n2 * ci - n1 * ct) / (n2 * ci + n1 * ct);
  return (rs * rs + rp * rp) / 2;
}

/* ------------------------------------------------------------- applications */

/**
 * Apparent depth of an object at real depth h in a medium of index nObj, seen from a medium of index
 * nObs. `theta` is the viewing angle in the observer's medium (0 = straight down). At theta = 0 this is
 * the paraxial result h·nObs/nObj the Bagrut uses; at an angle the image rises further.
 */
export function apparentDepth(h: number, nObj: number, nObs: number, theta = 0): number {
  if (Math.abs(theta) < 1e-9) return (h * nObs) / nObj;
  const inside = snell(nObs, nObj, theta);
  if (inside === null) return NaN;
  // the ray leaves the surface at horizontal distance h·tan(inside); traced back at angle theta it meets
  // the vertical through the object at depth x / tan(theta)
  return (h * Math.tan(inside)) / Math.tan(theta);
}

/**
 * Lateral shift of a ray through a parallel-sided slab of thickness t and index n, in a surrounding
 * medium of index n0, at incidence angle theta: d = t·sin(θ − r)/cos r.
 */
export function slabShift(t: number, n: number, theta: number, n0 = 1): number {
  const r = snell(n0, n, theta);
  if (r === null) return NaN;
  return (t * Math.sin(theta - r)) / Math.cos(r);
}

export interface PrismPath {
  /** incidence and refraction angles at the first face */
  i1: number;
  r1: number;
  /** incidence angle inside the prism at the second face, r2 = A − r1 */
  r2: number;
  /** exit angle at the second face, or null when the ray is totally reflected there */
  i2: number | null;
  /** deviation δ = i1 + i2 − A, or null when the ray does not leave through the second face */
  deviation: number | null;
}

/**
 * A ray through a triangular prism of apex angle A and index n (surroundings n0), entering the first
 * face at incidence i1 measured toward the base (the usual textbook sign). Uses r1 + r2 = A.
 */
export function prism(A: number, n: number, i1: number, n0 = 1): PrismPath {
  const r1 = snell(n0, n, i1)!;
  const r2 = A - r1;
  const i2 = snell(n, n0, r2);
  return { i1, r1, r2, i2, deviation: i2 === null ? null : i1 + i2 - A };
}

/** The minimum deviation of a prism: the symmetric path, r1 = r2 = A/2. */
export function minDeviation(A: number, n: number, n0 = 1): number {
  const i = snell(n0, n, A / 2) === null ? NaN : Math.asin((n / n0) * Math.sin(A / 2));
  return 2 * i - A;
}

/** Index from the minimum deviation of a prism, n = sin((A + δmin)/2) / sin(A/2). */
export const indexFromMinDeviation = (A: number, dmin: number, n0 = 1) => (n0 * Math.sin((A + dmin) / 2)) / Math.sin(A / 2);

/** Largest angle to the fibre axis inside the core that still meets the cladding beyond its critical angle. */
export function fibreMaxAxisAngle(nCore: number, nClad: number): number {
  const c = criticalAngle(nCore, nClad);
  return c === null ? 0 : Math.PI / 2 - c;
}

/** Largest entry angle in air (the acceptance half-angle) for a fibre: sin θmax = √(n_core² − n_clad²)/n0. */
export function fibreAcceptance(nCore: number, nClad: number, n0 = 1): number {
  const s = Math.sqrt(Math.max(0, nCore * nCore - nClad * nClad)) / n0;
  return s >= 1 ? Math.PI / 2 : Math.asin(s);
}

/** Radius of the bright circle through which a diver at depth h sees everything above the water. */
export const snellWindowRadius = (h: number, nWater: number, nAir = 1) => h * Math.tan(criticalAngle(nWater, nAir)!);

/* --------------------------------------------------------------- dispersion */

export interface Colour {
  id: 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'violet';
  he: string;
  /** vacuum wavelength [nm] */
  nm: number;
  /** a display colour for the sims */
  css: string;
}

export const COLOURS: Colour[] = [
  { id: 'red', he: 'אדום', nm: 700, css: '#e03131' },
  { id: 'orange', he: 'כתום', nm: 610, css: '#f76707' },
  { id: 'yellow', he: 'צהוב', nm: 580, css: '#f0b400' },
  { id: 'green', he: 'ירוק', nm: 530, css: '#2f9e44' },
  { id: 'blue', he: 'כחול', nm: 470, css: '#1c7ed6' },
  { id: 'violet', he: 'סגול', nm: 400, css: '#7048e8' },
];

/** Cauchy coefficients (n = a + b/λ², λ in nm) for the materials the sims disperse. */
export const CAUCHY = {
  /** crown glass: n ≈ 1.513 red … 1.531 violet */
  glass: { a: 1.5046, b: 4200 },
  /** water: n ≈ 1.331 red … 1.343 violet */
  water: { a: 1.3242, b: 3060 },
} as const;

export const cauchy = (m: { a: number; b: number }, nm: number) => m.a + m.b / (nm * nm);

/* -------------------------------------------------------------- ray tracing */

/**
 * A transparent body: a simple polygon (counter-clockwise or not) with an index of refraction that
 * may depend on the wavelength. Bodies must not overlap; outside every body the index is `ambient`.
 */
export interface Body {
  poly: Vec2[];
  n: number | ((nm: number) => number);
}

export interface Scene {
  bodies: Body[];
  ambient: number;
  /** opaque edges that stop a ray (screens, the walls of a tank), as segments */
  stops?: [Vec2, Vec2][];
}

export type RayKind = 'incident' | 'reflected' | 'refracted';

export interface RaySegment {
  a: Vec2;
  b: Vec2;
  /** fraction of the source power carried along this segment */
  power: number;
  kind: RayKind;
  /** number of interfaces met before this segment */
  depth: number;
  /** index of the medium the segment travels in */
  n: number;
  /** true when the segment ends on an interface (b is a hit point), false when it runs to `reach` */
  hit: boolean;
  /** at a hit: incidence angle, and the refraction angle or null for total internal reflection */
  theta1?: number;
  theta2?: number | null;
}

export interface TraceOptions {
  /** vacuum wavelength [nm] for dispersive bodies */
  nm?: number;
  /** stop splitting below this power */
  minPower?: number;
  maxDepth?: number;
  /** length of the last, free segment */
  reach?: number;
  /** follow the partial reflection at every interface, not only total reflection */
  partial?: boolean;
}

const indexOf = (b: Body, nm: number) => (typeof b.n === 'number' ? b.n : b.n(nm));

export function pointInPoly(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Index of the medium at a point. */
export function mediumAt(scene: Scene, p: Vec2, nm = 550): number {
  for (const b of scene.bodies) if (pointInPoly(p, b.poly)) return indexOf(b, nm);
  return scene.ambient;
}

/** Ray–segment intersection: distance along the unit ray, or null. */
function hitSegment(o: Vec2, d: Vec2, a: Vec2, b: Vec2): number | null {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const den = d[0] * ey - d[1] * ex;
  if (Math.abs(den) < 1e-12) return null;
  const ax = a[0] - o[0];
  const ay = a[1] - o[1];
  const t = (ax * ey - ay * ex) / den;
  const u = (ax * d[1] - ay * d[0]) / den;
  if (t <= 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return t;
}

/** Edges of all bodies plus the stops, each with a flag saying whether it is opaque. */
function edges(scene: Scene): { a: Vec2; b: Vec2; stop: boolean }[] {
  const out: { a: Vec2; b: Vec2; stop: boolean }[] = [];
  for (const body of scene.bodies) {
    for (let i = 0; i < body.poly.length; i++) out.push({ a: body.poly[i], b: body.poly[(i + 1) % body.poly.length], stop: false });
  }
  for (const [a, b] of scene.stops ?? []) out.push({ a, b, stop: true });
  return out;
}

/**
 * Trace a ray from `origin` along `dir` (need not be unit) through the scene. Returns every segment of
 * the ray tree: the incident ray, then at each interface the refracted ray and (always under total
 * reflection, and with `partial` also otherwise) the reflected ray, each carrying its share of the power.
 */
export function traceRay(scene: Scene, origin: Vec2, dir: Vec2, o: TraceOptions = {}): RaySegment[] {
  const nm = o.nm ?? 550;
  const minPower = o.minPower ?? 0.02;
  const maxDepth = o.maxDepth ?? 12;
  const reach = o.reach ?? 10;
  const all = edges(scene);
  const out: RaySegment[] = [];

  const go = (p: Vec2, d0: Vec2, power: number, kind: RayKind, depth: number) => {
    const len = Math.hypot(d0[0], d0[1]);
    const d: Vec2 = [d0[0] / len, d0[1] / len];
    const n1 = mediumAt(scene, [p[0] + d[0] * 1e-7, p[1] + d[1] * 1e-7], nm);
    let best = Infinity;
    let edge: (typeof all)[number] | null = null;
    for (const e of all) {
      const t = hitSegment(p, d, e.a, e.b);
      if (t !== null && t < best) {
        best = t;
        edge = e;
      }
    }
    if (!edge || depth >= maxDepth) {
      out.push({ a: p, b: [p[0] + d[0] * reach, p[1] + d[1] * reach], power, kind, depth, n: n1, hit: false });
      return;
    }
    const q: Vec2 = [p[0] + d[0] * best, p[1] + d[1] * best];
    if (edge.stop) {
      out.push({ a: p, b: q, power, kind, depth, n: n1, hit: false });
      return;
    }
    // unit normal of the edge, turned to face the incoming ray
    let nx = -(edge.b[1] - edge.a[1]);
    let ny = edge.b[0] - edge.a[0];
    const nl = Math.hypot(nx, ny);
    nx /= nl;
    ny /= nl;
    if (nx * d[0] + ny * d[1] > 0) {
      nx = -nx;
      ny = -ny;
    }
    const cosI = -(nx * d[0] + ny * d[1]);
    const theta1 = Math.acos(Math.min(1, cosI));
    const n2 = mediumAt(scene, [q[0] + d[0] * 1e-7, q[1] + d[1] * 1e-7], nm);
    const theta2 = snell(n1, n2, theta1);
    out.push({ a: p, b: q, power, kind, depth, n: n1, hit: true, theta1, theta2 });

    const R = reflectance(n1, n2, theta1);
    const refl: Vec2 = [d[0] + 2 * cosI * nx, d[1] + 2 * cosI * ny];
    if (theta2 === null) {
      go(q, refl, power, 'reflected', depth + 1);
      return;
    }
    const eta = n1 / n2;
    const cosT = Math.cos(theta2);
    const trans: Vec2 = [eta * d[0] + (eta * cosI - cosT) * nx, eta * d[1] + (eta * cosI - cosT) * ny];
    if (power * (1 - R) >= minPower) go(q, trans, power * (1 - R), 'refracted', depth + 1);
    if (o.partial && power * R >= minPower) go(q, refl, power * R, 'reflected', depth + 1);
  };

  go(origin, dir, 1, 'incident', 0);
  return out;
}

/* ---------------------------------------------------------------- shapes */

export const rect = (x: number, y: number, w: number, h: number): Vec2[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

/** An isosceles triangular prism with apex angle A at the top, base centred at (cx, baseY). */
export function prismPoly(cx: number, baseY: number, height: number, A: number): Vec2[] {
  const half = height * Math.tan(A / 2);
  return [
    [cx - half, baseY],
    [cx + half, baseY],
    [cx, baseY + height],
  ];
}

/** A half-disc of radius r with its flat face on the line y = cy, round side down; `segments` edges on the arc. */
export function halfDisc(cx: number, cy: number, r: number, segments = 180): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = Math.PI + (Math.PI * i) / segments;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}
