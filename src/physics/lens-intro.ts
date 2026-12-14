/**
 * Lesson 4.1, pure and unit-tested (tests/physics/lens-intro.test.ts): real glass lenses of every common
 * shape, traced ray by ray with traceRay, and the small results the lesson computes around the focus.
 *
 * lens.ts has the ideal thin lens (the chapter's convention: f > 0 converging, f < 0 diverging) and the
 * symmetric shapes biconvexPoly / biconcavePoly. This file adds:
 *
 *  - the six textbook shapes (biconvex, plano-convex, converging meniscus, and their diverging twins) as
 *    polygons, with their thin-lens focal length from the lensmaker formula (in air or in water);
 *  - the lens cut into horizontal slices whose faces are chords: each slice is a small prism, the middle
 *    one a parallel slab, and the apex angle grows with the height of the slice;
 *  - a parallel beam traced through a lens, with each ray's deviation and the point where it (or its
 *    backward extension) crosses the axis;
 *  - the width of a parallel beam after a thin lens, the blur of a screen that is not at the sharp
 *    position, and how far an object must be for its sharp picture to land on the focus.
 *
 * Geometry: the optical axis is y = 0 and light travels toward +x, as in lens.ts. Lengths in any unit
 * (the figures use centimetres); angles in radians.
 */

import { imageDistance, lensmaker } from './lens';
import { traceRay, type RaySegment, type Scene } from './refraction';
import type { Vec2 } from './vec';

export type LensShape = 'biconvex' | 'planoconvex' | 'meniscus-convex' | 'biconcave' | 'planoconcave' | 'meniscus-concave';

export const SHAPES: readonly LensShape[] = ['biconvex', 'planoconvex', 'meniscus-convex', 'biconcave', 'planoconcave', 'meniscus-concave'];

/** True for the shapes that are thicker at the centre than at the rim. */
export const thickerAtCentre = (shape: LensShape) => shape === 'biconvex' || shape === 'planoconvex' || shape === 'meniscus-convex';

/**
 * Signed radii of the two faces (Cartesian, as in lensmaker: R > 0 when the centre of curvature lies to the
 * right of the face; Infinity for a flat face), for a lens whose more curved face has radius R.
 * The plano lenses turn their curved face toward the incoming light; the menisci bulge toward it.
 */
export function shapeRadii(shape: LensShape, R: number): { R1: number; R2: number } {
  switch (shape) {
    case 'biconvex':
      return { R1: R, R2: -R };
    case 'planoconvex':
      return { R1: R, R2: Infinity };
    case 'meniscus-convex':
      return { R1: R, R2: 2 * R };
    case 'biconcave':
      return { R1: -R, R2: R };
    case 'planoconcave':
      return { R1: -R, R2: Infinity };
    case 'meniscus-concave':
      return { R1: 2 * R, R2: R };
  }
}

/** Thin-lens focal length of a shape of index n in a medium of index n0 (lensmaker, a beyond-Bagrut formula). */
export function thinFocal(shape: LensShape, R: number, n: number, n0 = 1): number {
  const { R1, R2 } = shapeRadii(shape, R);
  return lensmaker(n, R1, R2, n0);
}

/** How far a face of signed radius Rs bulges toward +x at height y, measured from its vertex (0 for a flat face). */
export function sag(Rs: number, y: number): number {
  if (!Number.isFinite(Rs)) return 0;
  return Rs - Math.sign(Rs) * Math.sqrt(Rs * Rs - y * y);
}

export interface GlassLensSpec {
  shape: LensShape;
  /** radius of the more curved face */
  R: number;
  /** half-aperture: the lens spans −a ≤ y ≤ a; must be below R */
  a: number;
  /** x of the lens centre (halfway between the two vertices) */
  cx?: number;
  /** thickness at the thinnest place: the rim of a converging lens, the centre of a diverging one */
  tMin?: number;
}

/** Thickness along the axis, chosen so the thinnest place is tMin thick. */
export function centreThickness(s: GlassLensSpec): number {
  const { R1, R2 } = shapeRadii(s.shape, s.R);
  const tMin = s.tMin ?? 0.03 * s.a;
  // thickness at height y is t + sag2(y) − sag1(y); it is smallest at the centre or at the rim
  return tMin + Math.max(0, sag(R1, s.a) - sag(R2, s.a));
}

/** Thickness of the lens at height y. */
export function thicknessAt(s: GlassLensSpec, y: number): number {
  const { R1, R2 } = shapeRadii(s.shape, s.R);
  return centreThickness(s) + sag(R2, y) - sag(R1, y);
}

/** x of the left (front) and right (back) face at height y. */
export function faces(s: GlassLensSpec, y: number): { left: number; right: number } {
  const { R1, R2 } = shapeRadii(s.shape, s.R);
  const t = centreThickness(s);
  const cx = s.cx ?? 0;
  return { left: cx - t / 2 + sag(R1, y), right: cx + t / 2 + sag(R2, y) };
}

/**
 * The lens as one polygon for traceRay: down the left face, up the right face. With few segments the faces
 * are chords, and the lens is a stack of `segments` small prisms (see slices).
 */
export function lensPoly(s: GlassLensSpec, segments = 120): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const y = s.a - (2 * s.a * i) / segments;
    pts.push([faces(s, y).left, y]);
  }
  for (let i = 0; i <= segments; i++) {
    const y = -s.a + (2 * s.a * i) / segments;
    pts.push([faces(s, y).right, y]);
  }
  return pts;
}

export interface Slice {
  /** top and bottom height of the slice */
  y0: number;
  y1: number;
  /** the four corners: left-top, left-bottom, right-bottom, right-top */
  poly: Vec2[];
  /** the angle between its two faces (the prism's apex angle), ≥ 0 */
  apex: number;
  /**
   * where the two faces, continued, meet: +1 above the slice, −1 below it, 0 for a parallel slab.
   * A prism turns light toward its base, away from the apex.
   */
  apexSide: 1 | -1 | 0;
}

/** The lens cut into `n` horizontal slices with chord faces: the prisms the lens is made of. */
export function slices(s: GlassLensSpec, n: number): Slice[] {
  const out: Slice[] = [];
  for (let i = 0; i < n; i++) {
    const y0 = s.a - (2 * s.a * i) / n;
    const y1 = s.a - (2 * s.a * (i + 1)) / n;
    const f0 = faces(s, y0);
    const f1 = faces(s, y1);
    // face directions, top to bottom
    const aL = Math.atan2(f1.left - f0.left, y0 - y1);
    const aR = Math.atan2(f1.right - f0.right, y0 - y1);
    const apex = Math.abs(aL - aR);
    // the faces converge upward when the slice is thinner at its top
    const topT = f0.right - f0.left;
    const botT = f1.right - f1.left;
    const apexSide: 1 | -1 | 0 = Math.abs(topT - botT) < 1e-12 ? 0 : topT < botT ? 1 : -1;
    out.push({ y0, y1, poly: [[f0.left, y0], [f1.left, y1], [f1.right, y1], [f0.right, y0]], apex, apexSide });
  }
  return out;
}

export interface BeamRay {
  /** the height at which the ray arrives, parallel to the axis */
  h: number;
  segs: RaySegment[];
  /** slope dy/dx of the ray that leaves the lens */
  slopeOut: number;
  /** the angle the ray is turned through: negative toward −y (down), positive up */
  deviation: number;
  /** where the outgoing ray, or its backward extension, crosses the axis; null if it leaves parallel */
  crossX: number | null;
  /** the point where it leaves the lens */
  exit: Vec2;
}

/** A parallel beam from x0, at the given heights, through a scene; each ray keeps only its transmitted path. */
export function traceBeam(scene: Scene, heights: readonly number[], x0: number, reach = 200): BeamRay[] {
  return heights.map((h) => {
    const segs = traceRay(scene, [x0, h], [1, 0], { reach });
    const last = segs[segs.length - 1];
    const dx = last.b[0] - last.a[0];
    const dy = last.b[1] - last.a[1];
    const slopeOut = dx === 0 ? Infinity : dy / dx;
    const crossX = Math.abs(slopeOut) < 1e-12 ? null : last.a[0] - last.a[1] / slopeOut;
    return { h, segs, slopeOut, deviation: Math.atan2(dy, dx), crossX, exit: last.a };
  });
}

/** Scene of one glass lens of index n in a medium of index n0. */
export const lensScene = (s: GlassLensSpec, n: number, n0 = 1, segments = 120): Scene => ({
  bodies: [{ poly: lensPoly(s, segments), n }],
  ambient: n0,
});

/**
 * Where a narrow beam (a ray at a tenth of the aperture) crosses the axis after the lens, measured from its
 * centre. The faces are fine chords: a chord has the slope of the curve at its middle, so they must be much
 * shorter than the ray's height.
 */
export function paraxialFocus(s: GlassLensSpec, n: number, n0 = 1): number | null {
  const r = traceBeam(lensScene(s, n, n0, 2000), [0.1 * s.a + 1e-4 * s.a], (s.cx ?? 0) - 5 * s.a)[0];
  return r.crossX === null ? null : r.crossX - (s.cx ?? 0);
}

/* ------------------------------------------------------------------ around the focus */

/**
 * Width of a parallel beam of width D a distance x behind a thin lens of focal length f (either sign):
 * by similar triangles from the focus, D·|1 − x/f|. Zero at the focus of a converging lens, D again at 2f;
 * for a diverging lens D(1 + x/|f|).
 */
export const beamWidth = (D: number, f: number, x: number) => D * Math.abs(1 - x / f);

/** The distance behind the lens at which a parallel beam of width D has width w (converging lens: two answers). */
export function whereWidth(D: number, f: number, w: number): number[] {
  const r = w / D;
  const xs = [f * (1 - r), f * (1 + r)].filter((x) => x >= 0);
  return [...new Set(xs.map((x) => Math.round(x * 1e9) / 1e9))].sort((p, q) => p - q);
}

/**
 * Diameter of the blurred spot on a screen at distance s behind a lens of aperture D, when the light
 * from one point converges to a sharp point at distance v > 0.
 */
export const blurDiameter = (D: number, v: number, s: number) => (D * Math.abs(s - v)) / v;

/** How much farther than f the sharp picture of an object at distance u lies: v − f = f²/(u − f). */
export const farError = (u: number, f: number) => imageDistance(u, f) - f;

/** The object distance beyond which the sharp picture is within a fraction tol of f: u = f(1 + 1/tol). */
export const farEnough = (f: number, tol: number) => f * (1 + 1 / tol);

/** Angular diameter of the Sun seen from the Earth, 0.53°. */
export const SUN_ANGLE = (0.53 * Math.PI) / 180;

/** Diameter of the Sun's bright spot at the focus: the rays from opposite edges of the Sun differ by α. */
export const sunSpot = (f: number, alpha = SUN_ANGLE) => 2 * f * Math.tan(alpha / 2);

/** How many times the light is concentrated when a lens of diameter D squeezes it into a spot of diameter d. */
export const concentration = (D: number, d: number) => (D / d) ** 2;

/**
 * Two lenses that share a focus: a parallel beam leaves parallel. Separation f1 + f2 (f2 may be negative,
 * a Galilean expander), and the beam width grows by |f2/f1|.
 */
export const expanderSeparation = (f1: number, f2: number) => f1 + f2;
export const expanderRatio = (f1: number, f2: number) => Math.abs(f2 / f1);

/* --------------------------------------------------------- the two challenge problems */

/**
 * A flat disc of thickness d whose index falls with the distance r from the axis, n = n0(1 − k r²):
 * a light path through it at r is shorter in time by n0 k r² d, which a converging lens provides with
 * f = 1/(2 n0 k d) (BPhO Round 1, Nov 2017, Section 2, Q4(d)). In air the turn of a ray at height r is
 * 2 n0 k d r, proportional to r, which is why all the rays meet at one point.
 */
export const gradientDiscFocal = (n0: number, k: number, d: number) => 1 / (2 * n0 * k * d);
export const gradientDiscTurn = (n0: number, k: number, d: number, r: number) => 2 * n0 * k * d * r;

/**
 * A liquid drop resting on a flat surface: a spherical cap of volume V with contact angle θ (USAPhO 2008
 * semifinal, OSA bonus question). Returns the radius of curvature, the height of the cap and the focal
 * length of the plano-convex lens it makes, f = R/(n − n0).
 */
export function dropletLens(V: number, theta: number, n: number, n0 = 1): { R: number; t: number; f: number } {
  const c = Math.cos(theta);
  const R = Math.cbrt((3 * V) / (Math.PI * (1 - c) ** 2 * (2 + c)));
  const t = R * (1 - c);
  return { R, t, f: R / (n - n0) };
}

/** Volume of a spherical cap of height t on a sphere of radius R. */
export const capVolume = (R: number, t: number) => (Math.PI * t * t * (3 * R - t)) / 3;
