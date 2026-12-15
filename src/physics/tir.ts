/**
 * Total reflection for lesson 4.4, built on refraction.ts and unit-tested in tests/physics/tir.test.ts.
 *
 * Angles are in radians from the normal, as everywhere in chapter 4. The shapes (a straight or bent
 * light guide, a right-angle prism) are polygons for traceRay, so the figures of the lesson trace
 * their rays with the same code that the tests check.
 */

import { criticalAngle, snell, type RaySegment } from './refraction';
import type { Vec2 } from './vec';

/** True when a ray going from n1 into n2 at incidence theta leaves through the boundary, false when it is totally reflected. */
export const escapes = (n1: number, n2: number, theta: number): boolean => snell(n1, n2, theta) !== null;

/**
 * The smallest index a body needs so that a ray meeting its face at incidence theta is totally
 * reflected into it (surroundings n0): sin θ ≥ n0/n, so n ≥ n0 / sin θ. At 45° this is √2 ≈ 1.41.
 */
export const minIndexForTotalReflection = (theta: number, n0 = 1): number => n0 / Math.sin(theta);

/**
 * The smallest inner radius of a bend that still guides every ray running along the axis of a light
 * guide of width `width`. A ray parallel to the axis at distance r from the centre of the bend meets
 * the outer wall (radius R + width) at sin θ = r/(R + width); the worst ray runs along the inner wall,
 * r = R, so total reflection needs R/(R + width) ≥ nClad/nCore, i.e. R ≥ nClad·width/(nCore − nClad).
 */
export function minBendRadius(width: number, nCore: number, nClad = 1): number {
  return nCore > nClad ? (nClad * width) / (nCore - nClad) : Infinity;
}

/** Incidence angle on the outer wall of a bend of inner radius R for an axial ray at distance r from its centre. */
export const bendIncidence = (r: number, R: number, width: number): number => Math.asin(Math.min(1, r / (R + width)));

/**
 * The angle from the vertical at which light from the sky at elevation `elevation` above the horizon
 * travels in the water after it crosses a flat surface. Elevation 0 (grazing) gives the critical angle.
 */
export const skyAngleInWater = (elevation: number, nWater: number, nAir = 1): number => snell(nAir, nWater, Math.PI / 2 - elevation)!;

/** Distance from the point straight above a diver at depth h to where light from elevation `elevation` crosses the surface on its way to the eye. */
export const windowRadiusOf = (h: number, elevation: number, nWater: number, nAir = 1): number =>
  h * Math.tan(skyAngleInWater(elevation, nWater, nAir));

/** Half the apex angle of the cone in the water through which a diver sees the whole sky: the critical angle. */
export const windowHalfAngle = (nWater: number, nAir = 1): number => criticalAngle(nWater, nAir)!;

/* ------------------------------------------------------------------ shapes */

export interface GuideSpec {
  /** centre of the entry face */
  x0: number;
  y0: number;
  /** length of the straight part, along +x */
  straight: number;
  /** width of the core */
  width: number;
  /** thickness of the cladding on each side; 0 for a bare fibre in air */
  clad: number;
  /** inner radius of the core in the bend */
  bendRadius: number;
  /** angle the bend turns through, clockwise (toward −y); 0 for a straight guide */
  turn: number;
  /** straight length after the bend */
  tail: number;
  /** edges on the arc */
  segments?: number;
}

export interface Guide {
  core: Vec2[];
  /** the two cladding strips (empty for a bare fibre) */
  cladding: Vec2[][];
  /**
   * the outer edges of the cladding, as segments: a real fibre has an opaque coating there that absorbs
   * light which leaked out of the core, so a scene passes these as `stops` (empty for a bare fibre)
   */
  jacket: [Vec2, Vec2][];
  /** the end faces of the core */
  entry: [Vec2, Vec2];
  exit: [Vec2, Vec2];
  /** points along the centre line, for drawing the axis */
  axis: Vec2[];
}

/** A light guide: a straight part along +x, then (optionally) a circular bend and a straight tail. */
export function lightGuide(g: GuideSpec): Guide {
  const P: Vec2[] = [];
  const Nrm: Vec2[] = [];
  P.push([g.x0, g.y0]);
  Nrm.push([0, 1]);
  P.push([g.x0 + g.straight, g.y0]);
  Nrm.push([0, 1]);
  let end: Vec2 = [g.x0 + g.straight, g.y0];
  let n: Vec2 = [0, 1];
  if (g.turn > 0) {
    const Rc = g.bendRadius + g.width / 2;
    const cx = g.x0 + g.straight;
    const cy = g.y0 - Rc;
    const k = Math.max(2, Math.ceil(((g.segments ?? 96) * g.turn) / (Math.PI / 2)));
    for (let i = 1; i <= k; i++) {
      const f = (g.turn * i) / k;
      P.push([cx + Rc * Math.sin(f), cy + Rc * Math.cos(f)]);
      Nrm.push([Math.sin(f), Math.cos(f)]);
    }
    end = P[P.length - 1];
    n = Nrm[Nrm.length - 1];
  }
  if (g.tail > 0) {
    // the tangent is the normal turned clockwise by 90°
    const t: Vec2 = [n[1], -n[0]];
    P.push([end[0] + g.tail * t[0], end[1] + g.tail * t[1]]);
    Nrm.push(n);
  }
  const off = (i: number, o: number): Vec2 => [P[i][0] + o * Nrm[i][0], P[i][1] + o * Nrm[i][1]];
  const band = (o1: number, o2: number): Vec2[] => {
    const out: Vec2[] = [];
    for (let i = 0; i < P.length; i++) out.push(off(i, o1));
    for (let i = P.length - 1; i >= 0; i--) out.push(off(i, o2));
    return out;
  };
  const h = g.width / 2;
  const last = P.length - 1;
  const jacket: [Vec2, Vec2][] = [];
  if (g.clad > 0) {
    // a hair inside the outer edge, so that traceRay meets the opaque coating before the cladding's own edge
    const o = h + g.clad * 0.999;
    for (const s of [o, -o]) for (let i = 0; i < last; i++) jacket.push([off(i, s), off(i + 1, s)]);
  }
  return {
    core: band(-h, h),
    cladding: g.clad > 0 ? [band(h, h + g.clad), band(-h - g.clad, -h)] : [],
    jacket,
    entry: [off(0, -h), off(0, h)],
    exit: [off(last, -h), off(last, h)],
    axis: P,
  };
}

/**
 * A right-angle prism: the right angle at `corner`, both legs of length `leg`, the first leg along the
 * direction `rot` (radians from +x, counter-clockwise) and the second 90° further.
 */
export function rightPrism(corner: Vec2, leg: number, rot: number): Vec2[] {
  const a: Vec2 = [corner[0] + leg * Math.cos(rot), corner[1] + leg * Math.sin(rot)];
  const b: Vec2 = [corner[0] + leg * Math.cos(rot + Math.PI / 2), corner[1] + leg * Math.sin(rot + Math.PI / 2)];
  return [corner, a, b];
}

/* ---------------------------------------------------------------- measuring */

function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const L2 = ex * ex + ey * ey;
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / L2));
  return Math.hypot(p[0] - a[0] - t * ex, p[1] - a[1] - t * ey);
}

/**
 * The share of the source power that leaves a traced scene through the face a–b into the medium of
 * index `outside`: the power of every segment that starts on the face and travels outside.
 */
export function powerThrough(segs: RaySegment[], face: readonly [Vec2, Vec2], outside: number, eps = 1e-6): number {
  let sum = 0;
  for (const s of segs) {
    if (s.kind === 'incident') continue;
    if (Math.abs(s.n - outside) > 1e-9) continue;
    if (distToSegment(s.a, face[0], face[1]) < eps) sum += s.power;
  }
  return sum;
}
