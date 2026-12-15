/**
 * Chapter 1 (light and seeing, the 10th-grade entry): the speed of light, astronomical distances, and the
 * straight-line geometry of shadows, the pinhole camera and eclipses.
 *
 * All the geometry here is similar triangles. A cross-section is used throughout: the light travels along
 * x, and y is the height across the beam. A source at x = 0, an opaque object (or a pinhole) at x = a,
 * a screen at x = L. Heights are signed (y up).
 */
import { time } from './kinematics';

/** The speed of light in vacuum: exact SI value, and the rounded value the Bagrut formula sheet uses. */
export const C_EXACT = 299_792_458; // m/s
export const C = 3e8; // m/s

/** Distances the lessons use, in metres, rounded as a textbook gives them. */
export const DIST = {
  moon: 3.84e8, // Earth–Moon, centre to centre
  sun: 1.5e11, // Earth–Sun: one astronomical unit
  mars: 7.8e10, // closest approach, roughly
  proximaCentauri: 4.0e16,
  geoSatellite: 3.6e7, // height of a geostationary satellite
} as const;

/** Diameters in metres. */
export const DIAM = {
  sun: 1.39e9,
  earth: 1.27e7,
  moon: 3.47e6,
} as const;

export const SECONDS_PER_YEAR = 365.25 * 24 * 3600;
/** One light year: the distance light covers in a year (exact c, Julian year). */
export const LIGHT_YEAR = C_EXACT * SECONDS_PER_YEAR;

/** Time for light to cover d (default the rounded c). */
export const lightTime = (d: number, c = C) => time(d, c);
export const metresToLightYears = (d: number) => d / LIGHT_YEAR;
export const lightYearsToMetres = (ly: number) => ly * LIGHT_YEAR;

/**
 * Fizeau's toothed wheel: N teeth, f turns per second, mirror at distance d. The first darkening comes
 * when the wheel turns by half a tooth spacing during the round trip: t = 1/(2Nf), so c = 2d/t = 4dNf.
 */
export const fizeauSpeed = (d: number, N: number, f: number) => 4 * d * N * f;
export const fizeauFrequency = (d: number, N: number, c = C) => c / (4 * d * N);

// ---------------------------------------------------------------------------------------------------
// Rays from a point: brightness falls with distance

/**
 * A point source's light spreads over a sphere, so the light per unit area goes as 1/d².
 * Returns how many times brighter it is at d1 than at d2.
 */
export const brightnessRatio = (d1: number, d2: number) => (d2 / d1) ** 2;

/** The side of the square patch a cone of rays covers at distance d, if it covers side s0 at d0. */
export const patchSide = (s0: number, d0: number, d: number) => (s0 * d) / d0;

// ---------------------------------------------------------------------------------------------------
// Shadows

export type Interval = readonly [number, number];

/** Where the straight line from a source point (0, ys) through (a, y) meets the screen at x = L. */
export const project = (ys: number, y: number, a: number, L: number) => ys + ((y - ys) * L) / a;

/** The shadow of an object [o1, o2] at x = a, from a point source at (0, ys), on a screen at x = L. */
export function pointShadow(ys: number, obj: Interval, a: number, L: number): Interval {
  const p = [project(ys, obj[0], a, L), project(ys, obj[1], a, L)];
  return [Math.min(...p), Math.max(...p)];
}

/** Shadow size from a point source: h' = h·L/a (similar triangles). */
export const shadowSize = (h: number, a: number, L: number) => (h * L) / a;

export interface Shadows {
  /** the full shadow: no point of the source is seen from here (null if there is none) */
  umbra: Interval | null;
  /** the outer edges of the partial shadow: part of the source is seen */
  penumbra: Interval;
}

/**
 * Shadow of an object [o1, o2] at x = a, from an extended source [s1, s2] at x = 0, on a screen at x = L.
 * Umbra edges: rays that cross from the source's edge to the object's edge on the same side.
 * Penumbra edges: rays that cross over (top of the source past the bottom of the object, and the reverse).
 */
export function extendedShadow(src: Interval, obj: Interval, a: number, L: number): Shadows {
  const [s1, s2] = [Math.min(...src), Math.max(...src)];
  const [o1, o2] = [Math.min(...obj), Math.max(...obj)];
  const lo = project(s1, o1, a, L);
  const hi = project(s2, o2, a, L);
  const outerLo = project(s2, o1, a, L);
  const outerHi = project(s1, o2, a, L);
  return { umbra: lo < hi ? [lo, hi] : null, penumbra: [outerLo, outerHi] };
}

/**
 * The fraction of the source seen from a screen point y (0 in the umbra, 1 in full light).
 * The object hides the part of the source whose rays to y pass through [o1, o2].
 */
export function visibleFraction(src: Interval, obj: Interval, a: number, L: number, y: number): number {
  const [s1, s2] = [Math.min(...src), Math.max(...src)];
  const [o1, o2] = [Math.min(...obj), Math.max(...obj)];
  const width = s2 - s1;
  if (width <= 0) {
    const hit = s1 + ((y - s1) * a) / L; // where the ray from the point source crosses x = a
    return hit >= o1 && hit <= o2 ? 0 : 1;
  }
  // A source point s is hidden from y when the line from (0, s) to (L, y) crosses x = a inside [o1, o2]:
  // s + (y − s)·a/L ∈ [o1, o2], i.e. s·(1 − a/L) ∈ [o1 − y·a/L, o2 − y·a/L].
  const k = 1 - a / L;
  const h1 = (o1 - (y * a) / L) / k;
  const h2 = (o2 - (y * a) / L) / k;
  const hidden = Math.max(0, Math.min(s2, Math.max(h1, h2)) - Math.max(s1, Math.min(h1, h2)));
  return 1 - hidden / width;
}

/** Umbra width (may be negative: then there is no full shadow), from the formula behind extendedShadow. */
export const umbraWidth = (S: number, w: number, a: number, L: number) => (w * L - S * (L - a)) / a;
export const penumbraWidth = (S: number, w: number, a: number, L: number) => (w * L + S * (L - a)) / a;

/** Screen distance beyond which the full shadow vanishes (w·L = S·(L − a)): L = S·a / (S − w), if S > w. */
export const umbraEnd = (S: number, w: number, a: number) => (S > w ? (S * a) / (S - w) : Infinity);

// ---------------------------------------------------------------------------------------------------
// Pinhole camera (לשכה אפלה)

/** Image of a point at height y, distance u in front of a pinhole, on a screen b behind it: y' = −y·b/u. */
export const pinholeImageY = (y: number, u: number, b: number) => (-y * b) / u;
/** Image size of an object of height h: h' = h·b/u (inverted). */
export const pinholeImageSize = (h: number, u: number, b: number) => (h * b) / u;
/** Blur: a hole of diameter D lets each object point make a spot of size D·(u + b)/u. */
export const pinholeSpot = (D: number, u: number, b: number) => (D * (u + b)) / u;

// ---------------------------------------------------------------------------------------------------
// The Sun, the Earth and the Moon

/** Angular diameter in degrees of a body of diameter D at distance d. */
export const angularDiameterDeg = (D: number, d: number) => (2 * Math.atan(D / (2 * d)) * 180) / Math.PI;

/**
 * Length of the full-shadow cone behind a sphere of diameter Dobj lit by a sphere of diameter Dsrc
 * at distance d (similar triangles; the cone tip is where the two tangent lines meet).
 */
export const umbraConeLength = (Dsrc: number, Dobj: number, d: number) => (d * Dobj) / (Dsrc - Dobj);

/**
 * The lit fraction of the Moon's disc seen from Earth, from the Sun–Earth–Moon angle (elongation, degrees):
 * 0° new moon, 90° first quarter (half lit), 180° full moon.
 */
export const litFraction = (elongationDeg: number) => (1 - Math.cos((elongationDeg * Math.PI) / 180)) / 2;

/** Phase name for an elongation in [0, 360): waxing up to 180°, waning after. */
export function phaseName(elongationDeg: number): string {
  const e = ((elongationDeg % 360) + 360) % 360;
  if (e < 22.5 || e >= 337.5) return 'מולד';
  if (e < 67.5) return 'סהר מתמלא';
  if (e < 112.5) return 'רבע ראשון';
  if (e < 157.5) return 'ירח מתמלא';
  if (e < 202.5) return 'ירח מלא';
  if (e < 247.5) return 'ירח מתמעט';
  if (e < 292.5) return 'רבע אחרון';
  return 'סהר מתמעט';
}
