/**
 * The laws of reflection (lesson 2.1), on top of the plane-mirror geometry of ./mirror.
 *
 *  - the two angles of one reflection, each measured from the normal, and the angle to the surface;
 *  - the same law in space: the reflected ray, the incident ray and the normal lie in one plane;
 *  - a rough surface as a row of tiny plane mirrors (seeded facets), and a parallel beam scattered by it:
 *    every facet obeys the law, and the spread of the facet normals is what spreads the light.
 *
 * World coordinates as in ./mirror: x right, y up (space: z up). Angles in degrees unless a name says rad.
 */

import { frontNormal, incidenceAngle, reflectDir, traceMirrors, type Mirror, type MirrorPath } from './mirror';
import { add3, dot3, cross3, norm3, scale3, sub3, dot, len, norm, sub, type Vec2, type Vec3 } from './vec';

const DEG = Math.PI / 180;
export const rad = (d: number) => d * DEG;
export const deg = (r: number) => r / DEG;

// ── one reflection in the plane ──────────────────────────────────────────────────────────────

export interface ReflectionAngles {
  /** angle of incidence θ₁, from the normal [deg] */
  incidence: number;
  /** angle of reflection θ₁′, from the normal, measured on the reflected ray itself [deg] */
  reflection: number;
  /** the angle between the incident ray and the mirror's surface: 90° − θ₁ [deg] */
  toSurface: number;
  /** the angle between the incident ray (drawn back toward its source) and the reflected ray: 2θ₁ [deg] */
  between: number;
}

/**
 * The angles of a ray travelling along `d` that reflects in mirror m. The angle of reflection is measured
 * on the reflected direction (from reflectDir), not copied from the angle of incidence: its equality to it
 * is the law, checked by the tests.
 */
export function reflectionAngles(d: Vec2, m: Mirror): ReflectionAngles {
  const r = reflectDir(d, m);
  const incidence = deg(incidenceAngle(d, m));
  const reflection = deg(incidenceAngle(r, m));
  const back: Vec2 = [-d[0], -d[1]];
  const between = deg(Math.acos(Math.max(-1, Math.min(1, dot(norm(back), norm(r))))));
  return { incidence, reflection, toSurface: 90 - incidence, between };
}

/** Do the incident and the reflected ray lie on opposite sides of the normal? (Along the normal: neither side.) */
export function oppositeSides(d: Vec2, m: Mirror): boolean {
  const n = frontNormal(m);
  const t: Vec2 = [n[1], -n[0]]; // along the mirror
  const r = reflectDir(d, m);
  // the incident ray comes FROM −d: compare where it comes from with where the reflected ray goes
  return dot([-d[0], -d[1]], t) * dot(r, t) < 0;
}

/**
 * Where a ray from `from` toward the point `at` on mirror m, after reflecting, meets the line y = yLine
 * (a ceiling, a floor or a wall drawn as a horizontal line in the mirror's frame). Null if it never does.
 */
export function reflectedMeetsY(from: Vec2, at: Vec2, m: Mirror, yLine: number): Vec2 | null {
  const r = reflectDir(sub(at, from), m);
  if (Math.abs(r[1]) < 1e-12) return null;
  const t = (yLine - at[1]) / r[1];
  if (t <= 0) return null;
  return [at[0] + r[0] * t, yLine];
}

/** Same, with the vertical line x = xLine. */
export function reflectedMeetsX(from: Vec2, at: Vec2, m: Mirror, xLine: number): Vec2 | null {
  const r = reflectDir(sub(at, from), m);
  if (Math.abs(r[0]) < 1e-12) return null;
  const t = (xLine - at[0]) / r[0];
  if (t <= 0) return null;
  return [xLine, at[1] + r[1] * t];
}

// ── the law in space ─────────────────────────────────────────────────────────────────────────

/** Reflection of a direction in a plane mirror with unit normal n (space): d − 2(d·n)n. */
export const reflectDir3 = (d: Vec3, n: Vec3): Vec3 => {
  const u = norm3(n);
  return sub3(d, scale3(u, 2 * dot3(d, u)));
};

/**
 * The direction of a ray that comes down onto a horizontal mirror (normal +z) at angle of incidence θ₁
 * from the normal, arriving from the azimuth φ (the source stands in the direction (cos φ, sin φ) seen
 * from the hit point). Unit vector, pointing down.
 */
export function incomingFrom(thetaDeg: number, phiDeg: number): Vec3 {
  const t = rad(thetaDeg);
  const p = rad(phiDeg);
  return [-Math.sin(t) * Math.cos(p), -Math.sin(t) * Math.sin(p), -Math.cos(t)];
}

/** Angle between a direction and a normal, 0 … 90° (space). */
export function angleToNormal3(d: Vec3, n: Vec3): number {
  const c = Math.abs(dot3(norm3(d), norm3(n)));
  return deg(Math.acos(Math.min(1, c)));
}

/**
 * The scalar triple product of three directions, normalised: 0 when they lie in one plane. Used to show
 * that the reflected ray stays in the plane of the incident ray and the normal.
 */
export function coplanarity(a: Vec3, b: Vec3, c: Vec3): number {
  const x = cross3(norm3(a), norm3(b));
  return dot3(x, norm3(c));
}

/** The azimuth (deg, −180 … 180) of a direction's horizontal part, as seen from above. */
export const azimuthDeg = (d: Vec3) => deg(Math.atan2(d[1], d[0]));

/** A point along a direction: p + s·d (space). */
export const along3 = (p: Vec3, d: Vec3, s: number): Vec3 => add3(p, scale3(d, s));

// ── a rough surface: many tiny mirrors ───────────────────────────────────────────────────────

/** A small seeded random generator (mulberry32): the same seed always gives the same surface. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RoughOptions {
  /** the surface runs from x0 to x1 along y = 0 */
  x0: number;
  x1: number;
  /** number of facets (rounded up to an even number) */
  facets: number;
  /** the largest tilt of a facet from the average surface [deg]; 0 gives a smooth (flat) surface */
  maxTiltDeg: number;
  seed: number;
}

/**
 * A rough surface: a row of plane-mirror facets, each a Mirror with its reflecting face up (+y). Facets
 * come in pairs tilted +t and −t (t random in 0 … maxTilt), so the surface keeps returning to y = 0 and
 * its average is flat. maxTiltDeg = 0 gives a flat mirror cut into pieces: a smooth surface.
 */
export function roughSurface(o: RoughOptions): Mirror[] {
  const n = Math.max(2, Math.ceil(o.facets / 2) * 2);
  const rnd = seeded(o.seed);
  const dx = (o.x1 - o.x0) / n;
  const out: Mirror[] = [];
  let x = o.x0;
  let y = 0;
  for (let k = 0; k < n / 2; k++) {
    const t = rad(o.maxTiltDeg) * rnd() * (rnd() < 0.5 ? -1 : 1);
    for (const sgn of [1, -1]) {
      const a: Vec2 = [x, y];
      x += dx;
      y += sgn * dx * Math.tan(t);
      if (Math.abs(y) < 1e-12) y = 0;
      out.push({ a, b: [x, y] });
    }
  }
  return out;
}

/** The tilt of a facet from the average surface (deg, signed: + when its normal leans toward −x). */
export function facetTiltDeg(m: Mirror): number {
  const d = sub(m.b, m.a);
  return deg(Math.atan2(d[1], d[0]));
}

/**
 * A parallel beam of `count` rays that arrives at angle of incidence θ (deg, from the average normal +y),
 * coming from the upper left and travelling down and to the right. The rays are spread evenly across a
 * stretch `width` of the surface centred on x = cx; each starts `reach` back along the beam.
 */
export function parallelBeam(thetaDeg: number, count: number, width: number, cx: number, reach: number): { origins: Vec2[]; dir: Vec2 } {
  const t = rad(thetaDeg);
  const dir: Vec2 = [Math.sin(t), -Math.cos(t)];
  const origins: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? cx : cx - width / 2 + (width * i) / (count - 1);
    origins.push([x - dir[0] * reach, -dir[1] * reach]);
  }
  return { origins, dir };
}

/** Each ray of the beam traced through the surface (oneSided: a facet seen from behind absorbs it). */
export function scatter(surface: Mirror[], origins: Vec2[], dir: Vec2, length = 10, maxBounces = 6): MirrorPath[] {
  return origins.map((o) => traceMirrors(o, dir, surface, { oneSided: true, length, maxBounces }));
}

/** The direction of a reflected ray, in degrees from the average normal (+y): negative leans left, positive right. */
export const fromNormalDeg = (d: Vec2) => deg(Math.atan2(d[0], d[1]));

/**
 * The rays of a scattered beam that enter an eye at `eye`: a ray counts if, after its last reflection,
 * it passes within `pupil` of the eye, going toward it. (A real pupil is a few millimetres wide; a
 * figure uses a wider one so that a handful of rays can stand for the light.)
 */
export function raysIntoEye(paths: MirrorPath[], eye: Vec2, pupil: number): number {
  let k = 0;
  for (const p of paths) {
    if (p.hits.length === 0) continue;
    const from = p.points[p.points.length - 2];
    const w = sub(eye, from);
    const s = dot(w, p.out);
    if (s <= 0) continue;
    const off = len(sub(w, [p.out[0] * s, p.out[1] * s]));
    if (off <= pupil) k++;
  }
  return k;
}

/**
 * The spread of the directions in which a surface sends a parallel beam: [smallest, largest] angle from
 * the average normal (deg), over the rays that leave it. Smooth surface: one direction (min = max).
 */
export function spreadDeg(paths: MirrorPath[]): [number, number] | null {
  const a = paths.filter((p) => p.hits.length > 0 && p.out[1] > 0).map((p) => fromNormalDeg(p.out));
  if (!a.length) return null;
  return [Math.min(...a), Math.max(...a)];
}

/**
 * One facet tilted by β (deg; + when it rises to the right, so its normal leans back toward a beam that
 * comes from the upper left) under a beam at incidence θ (deg, from the average normal). Returns the
 * direction of the reflected ray, from the average normal (+ to the right): θ − 2β. Derived from the law
 * on the facet itself: the incidence on the facet is θ − β, and the reflected ray is as far again past
 * the facet's own normal.
 */
export function facetOutDeg(thetaDeg: number, betaDeg: number): number {
  const m: Mirror = { a: [0, 0], b: [Math.cos(rad(betaDeg)), Math.sin(rad(betaDeg))] };
  const d: Vec2 = [Math.sin(rad(thetaDeg)), -Math.cos(rad(thetaDeg))];
  return fromNormalDeg(reflectDir(d, m));
}
