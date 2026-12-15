/**
 * The triangular prism of lesson 4.5, pure and unit-tested (tests/physics/prism-data.test.ts).
 *
 * refraction.ts has the analytic path (prism, minDeviation, indexFromMinDeviation) and the ray tracer
 * (traceRay, prismPoly). This file adds what the lesson needs on top of them: the limit of emergence at the
 * second face, and the geometry of the bench the PrismLab figure draws, so that the figure only draws.
 *
 * Angles are in radians. Incidence at the first face is measured from the normal toward the base: the
 * usual textbook picture, where the incident ray comes up from the base side of the normal.
 */

import { criticalAngle, minDeviation, prismPoly, traceRay, type RaySegment, type Scene } from './refraction';
import type { Vec2 } from './vec';

/**
 * The smallest incidence at the first face for which the ray still leaves through the second face.
 * Below it r₂ = A − r₁ exceeds the critical angle and the ray is totally reflected there.
 * Returns null when no incidence at all lets the ray out (A > 2θc), and −π/2 when every incidence does
 * (for instance a prism that is not denser than its surroundings).
 */
export function limitIncidence(A: number, n: number, n0 = 1): number | null {
  const c = criticalAngle(n, n0);
  if (c === null) return -Math.PI / 2;
  // at the limit the exit is grazing: r₂ = θc, so r₁ = A − θc
  const s = (n / n0) * Math.sin(A - c);
  if (s > 1) return null;
  if (s < -1) return -Math.PI / 2;
  return Math.asin(s);
}

/** The largest apex angle for which some ray still leaves through the second face: A = 2θc. */
export function maxApex(n: number, n0 = 1): number | null {
  const c = criticalAngle(n, n0);
  return c === null ? null : 2 * c;
}

/** The incidence of the symmetric path (minimum deviation): i = (A + δmin)/2. */
export const minDeviationIncidence = (A: number, n: number, n0 = 1) => (A + minDeviation(A, n, n0)) / 2;

/** Where two lines p + s·u and q + t·v meet, or null when they are parallel. */
export function lineMeet(p: Vec2, u: Vec2, q: Vec2, v: Vec2): Vec2 | null {
  const den = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(den) < 1e-12) return null;
  const s = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / den;
  return [p[0] + s * u[0], p[1] + s * u[1]];
}

export interface BenchOptions {
  /** height of the prism, base to apex */
  height?: number;
  /** y of the base; the base is centred on x = 0 */
  baseY?: number;
  /** where the ray hits the first face: 0 at the base corner, 1 at the apex (default: defaultHitFrac) */
  hitFrac?: number;
  /** distance from the laser to the hit point */
  sourceDist?: number;
  /** length of the free last segment of the trace */
  reach?: number;
  n0?: number;
}

/**
 * Where the bench aims at the first face. A wide prism needs the hit point nearer the apex, or a ray that
 * enters at small incidence runs down into the base before it reaches the second face. With this choice
 * every ray with 0 ≤ i1 ≤ 85° reaches the second face for 20° ≤ A ≤ 82° (tested).
 */
export const defaultHitFrac = (A: number) => 0.6 + 0.3 * Math.max(0, (A - Math.PI / 3) / ((25 * Math.PI) / 180));

export type Face = 'first' | 'second' | 'base';

export interface PrismBench {
  /** the triangle: [base-left, base-right, apex] (prismPoly) */
  poly: Vec2[];
  apex: Vec2;
  scene: Scene;
  /** hit point on the first face, its outward unit normal, the incident unit direction and the laser */
  hit1: Vec2;
  normal1: Vec2;
  dir: Vec2;
  source: Vec2;
  /** outward unit normal of the second face */
  normal2: Vec2;
  /** the traced ray (refraction.ts traceRay) */
  segments: RaySegment[];
  /** where the ray inside first meets the prism, and which face that is */
  hit2: Vec2 | null;
  face2: Face | null;
  /** true when the ray leaves through the second face */
  emerges: boolean;
  /** the direction of the emerging ray, when it emerges through the second face */
  outDir: Vec2 | null;
}

/**
 * A ray through an isosceles prism of apex angle A (apex up), entering the left face at incidence i1
 * (toward the base). Everything the figure draws, in world units: the prism, the laser, the traced ray,
 * the two hit points and the normals there.
 */
export function prismBench(A: number, n: number, i1: number, o: BenchOptions = {}): PrismBench {
  const height = o.height ?? 1;
  const baseY = o.baseY ?? -height / 2;
  const f = o.hitFrac ?? defaultHitFrac(A);
  const poly = prismPoly(0, baseY, height, A);
  const [bl, , apex] = poly;
  const hit1: Vec2 = [bl[0] + f * (apex[0] - bl[0]), bl[1] + f * (apex[1] - bl[1])];
  const normal1: Vec2 = [-Math.cos(A / 2), Math.sin(A / 2)];
  const normal2: Vec2 = [Math.cos(A / 2), Math.sin(A / 2)];
  // the inward normal points at angle −A/2; the incident ray is turned from it by i1 toward the apex side,
  // which puts the laser below the normal, on the base side
  const dir: Vec2 = [Math.cos(i1 - A / 2), Math.sin(i1 - A / 2)];
  const sd = o.sourceDist ?? 0.75;
  const source: Vec2 = [hit1[0] - sd * dir[0], hit1[1] - sd * dir[1]];
  const scene: Scene = { bodies: [{ poly, n }], ambient: o.n0 ?? 1 };
  const segments = traceRay(scene, source, dir, { reach: o.reach ?? 1.2 });
  const inside = segments.find((s) => s.depth === 1);
  const hit2 = inside && inside.hit ? inside.b : null;
  const face2 = hit2 ? faceOf(poly, hit2) : null;
  const out = segments.find((s) => s.depth === 2 && s.kind === 'refracted');
  const emerges = face2 === 'second' && !!out;
  const outDir: Vec2 | null = emerges && out ? unit([out.b[0] - out.a[0], out.b[1] - out.a[1]]) : null;
  return { poly, apex, scene, hit1, normal1, dir, source, normal2, segments, hit2, face2, emerges, outDir };
}

const unit = (v: Vec2): Vec2 => {
  const l = Math.hypot(v[0], v[1]);
  return [v[0] / l, v[1] / l];
};

/** Which face of a prismPoly triangle a point on its edge lies on. */
export function faceOf(poly: Vec2[], p: Vec2): Face {
  const d = (a: Vec2, b: Vec2) => {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    return Math.abs(ex * (p[1] - a[1]) - ey * (p[0] - a[0])) / Math.hypot(ex, ey);
  };
  const [bl, br, apex] = poly;
  const k: [Face, number][] = [
    ['first', d(bl, apex)],
    ['second', d(br, apex)],
    ['base', d(bl, br)],
  ];
  k.sort((a, b) => a[1] - b[1]);
  return k[0][0];
}
