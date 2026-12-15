/**
 * Lesson 1.5: day and night, the phases of the Moon and eclipses, on top of light-basics (the shadow
 * geometry, angularDiameterDeg, umbraConeLength, litFraction, phaseName).
 *
 * The model is the one the lesson draws: seen from above the north pole, the Sun's light comes from the
 * +x direction (angle 0) in parallel rays, the Earth turns counter-clockwise once a day, and the Moon goes
 * round counter-clockwise once a synodic month. Directions are angles in degrees from the Sun direction.
 * The elongation e is the Sun–Earth–Moon angle: 0 new moon, 90 first quarter, 180 full moon.
 * The simplified sky: equinox, an observer on the equator, sunrise at 06:00 and sunset at 18:00.
 */
import { time } from './kinematics';
import { DIAM, DIST, penumbraWidth, umbraConeLength, umbraWidth, type Interval } from './light-basics';

/** One day [s], and the month of phases (new moon to new moon) [days]. */
export const DAY_S = 86_400;
export const SYNODIC_MONTH_DAYS = 29.5;
/** The Earth–Moon distance (centre to centre) changes along the month: nearest and farthest, rounded [m]. */
export const MOON_PERIGEE = 3.63e8;
export const MOON_APOGEE = 4.06e8;
/** The tilt of the Moon's orbit to the Earth's orbit [deg]. */
export const MOON_TILT_DEG = 5.1;
export const R_EARTH = DIAM.earth / 2;

const rad = (d: number) => (d * Math.PI) / 180;
const wrap360 = (d: number) => ((d % 360) + 360) % 360;

// ---------------------------------------------------------------------------------------------------
// Day and night

/** Where an observer on the equator stands at a given hour, as an angle from the Sun direction: noon 0°, 18:00 90°. */
export const observerAngleDeg = (hour: number) => wrap360((hour - 12) * 15);

/** Whether a body in direction dirDeg (seen from the Earth's centre) is above the observer's horizon. */
export const aboveHorizon = (dirDeg: number, hour: number) => Math.cos(rad(dirDeg - observerAngleDeg(hour))) > 1e-9;

/** Daytime for the observer: the Sun (direction 0) is above the horizon. */
export const isDaytime = (hour: number) => aboveHorizon(0, hour);

/** The speed of a point on the equator, carried round once a day: v = πD / (24 h). */
export const equatorSpeed = (D = DIAM.earth, day = DAY_S) => (Math.PI * D) / day;

/**
 * The angle [deg] between the Sun's rays that reach opposite edges of a body of diameter D at distance d:
 * for the Earth about 0.005°, so the rays are parallel to any accuracy a drawing can show.
 */
export const raySpreadDeg = (D: number, d: number) => (Math.atan(D / d) * 180) / Math.PI;

// ---------------------------------------------------------------------------------------------------
// The phases of the Moon

/** The elongation after a number of days from new moon. */
export const elongationAt = (day: number, month = SYNODIC_MONTH_DAYS) => wrap360((360 * day) / month);
/** Days since new moon for an elongation. */
export const dayOfMonth = (e: number, month = SYNODIC_MONTH_DAYS) => (wrap360(e) / 360) * month;
/** Waxing (lit on the right, seen from the northern hemisphere) up to full moon, waning after. */
export const isWaxing = (e: number) => wrap360(e) < 180;

/**
 * The terminator on the Moon's disc as seen from the Earth, for a disc of radius r centred at 0: at height y
 * the boundary between light and dark is at x = ±cos(e)·√(r² − y²). Waxing: lit where x ≥ cos(e)·√(r² − y²);
 * waning: lit where x ≤ −cos(e)·√(r² − y²). The lit area is then (1 − cos e)/2 of the disc, litFraction.
 */
export function terminatorX(e: number, y: number, r: number): number {
  const half = Math.sqrt(Math.max(0, r * r - y * y));
  return isWaxing(e) ? Math.cos(rad(e)) * half : -Math.cos(rad(e)) * half;
}

/** Whether the point (x, y) of the disc is lit (see terminatorX). */
export function isLitPoint(e: number, x: number, y: number, r: number): boolean {
  if (x * x + y * y > r * r) return false;
  const t = terminatorX(e, y, r);
  return isWaxing(e) ? x >= t : x <= t;
}

/** The hour the Moon rises in the simplified sky: it rises e/15° hours after the Sun (06:00). */
export const moonRiseHour = (e: number) => wrap360(6 * 15 + wrap360(e)) / 15;
export const moonSetHour = (e: number) => (moonRiseHour(e) + 12) % 24;

/**
 * How much later the Moon rises each day [min]: it returns to the same place relative to the Sun after one
 * synodic month, so it laps the sky once less than the Sun: a lunar day is 24 h · M/(M − 1).
 */
export const moonDailyDelayMin = (month = SYNODIC_MONTH_DAYS) => (24 * 60) / (month - 1);

/** The Moon's speed along its orbit relative to the Sun–Earth line (and so relative to the Earth's shadow). */
export const moonSpeedRelShadow = (d = DIST.moon, month = SYNODIC_MONTH_DAYS) => (2 * Math.PI * d) / (month * DAY_S);

/** How far above or below the plane of the Earth's orbit the Moon can be, with its orbit tilted by tiltDeg. */
export const orbitOffset = (d = DIST.moon, tiltDeg = MOON_TILT_DEG) => d * Math.sin(rad(tiltDeg));

// ---------------------------------------------------------------------------------------------------
// Eclipses

export type SolarKind = 'total' | 'annular';

export interface SolarEclipse {
  /** the Moon's full-shadow cone, from the Moon to its tip [m] */
  cone: number;
  /** from the Moon to the Earth's surface facing it [m] */
  reach: number;
  /** total if the cone's tip reaches the surface, annular if it stops short */
  kind: SolarKind;
  /** width of the full shadow on the surface (total), or of the region that sees a ring (annular) [m] */
  centralWidth: number;
  /** outer width of the partial shadow on the surface [m] */
  penumbra: number;
}

/**
 * The Moon's shadow on the Earth at an Earth–Moon distance dMoon, with the Sun, the Moon and the point
 * of the Earth's surface under them in one line (the plane cross-section of light-basics).
 */
export function solarEclipse(dMoon: number, dSun = DIST.sun): SolarEclipse {
  const a = dSun - dMoon; // Sun → Moon
  const L = dSun - R_EARTH; // Sun → the Earth's surface facing the Sun
  const cone = umbraConeLength(DIAM.sun, DIAM.moon, a);
  const reach = dMoon - R_EARTH;
  const w = umbraWidth(DIAM.sun, DIAM.moon, a, L);
  return { cone, reach, kind: cone >= reach ? 'total' : 'annular', centralWidth: Math.abs(w), penumbra: penumbraWidth(DIAM.sun, DIAM.moon, a, L) };
}

/** The largest Earth–Moon distance at which the Moon's full shadow still reaches the Earth's surface. */
export function totalEclipseMaxDistance(dSun = DIST.sun): number {
  const k = DIAM.moon / (DIAM.sun - DIAM.moon);
  return (k * dSun + R_EARTH) / (1 + k);
}

/** The Earth's shadow where the Moon crosses it: the full-shadow width and the outer partial-shadow width [m]. */
export function earthShadowAtMoon(dMoon = DIST.moon, dSun = DIST.sun) {
  return {
    umbra: umbraWidth(DIAM.sun, DIAM.earth, dSun, dSun + dMoon),
    penumbra: penumbraWidth(DIAM.sun, DIAM.earth, dSun, dSun + dMoon),
    cone: umbraConeLength(DIAM.sun, DIAM.earth, dSun),
  };
}

export type LunarKind = 'total' | 'partial' | 'penumbral' | 'none';

/**
 * What a Moon of radius r whose centre is at height y across the Earth's shadow undergoes: total if the whole
 * disc is in the full shadow, partial if part of it is, penumbral if it touches only the partial shadow.
 */
export function lunarEclipseKind(y: number, r: number, umbra: Interval | null, penumbra: Interval): LunarKind {
  if (umbra && y - r >= umbra[0] && y + r <= umbra[1]) return 'total';
  if (umbra && y + r > umbra[0] && y - r < umbra[1]) return 'partial';
  if (y + r > penumbra[0] && y - r < penumbra[1]) return 'penumbral';
  return 'none';
}

/** How long the Moon stays wholly inside a full shadow of width w: it must travel w − D_moon. */
export const totalityTime = (w: number, v = moonSpeedRelShadow(), Dmoon = DIAM.moon) => time(w - Dmoon, v);

// ---------------------------------------------------------------------------------------------------
// Covering one body with another: similar triangles from the eye

/** The distance at which a thing of size s exactly covers a body of diameter D at distance d: x = s·d/D. */
export const coverDistance = (s: number, D: number, d: number) => (s * d) / D;
/** The size that exactly covers the body when held at distance x: s = D·x/d. */
export const coverSize = (x: number, D: number, d: number) => (D * x) / d;

// ---------------------------------------------------------------------------------------------------
// A planet crossing its star (a transit: an eclipse seen from far away)

/** The dip in brightness is the fraction of the star's disc covered: (Rp/Rs)², so Rp/Rs = √dip. */
export const radiusRatioFromDip = (dip: number) => Math.sqrt(dip);
/** Speed on a circular orbit of radius r and period T. */
export const orbitSpeed = (r: number, T: number) => (2 * Math.PI * r) / T;
/**
 * A planet crossing its star along a chord: from first to last contact its centre moves 2√((Rs + Rp)² − b²),
 * where b is how far the path passes from the star's centre. Returns b for a measured path length.
 */
export const chordOffset = (Rs: number, Rp: number, path: number) => Math.sqrt(Math.max(0, (Rs + Rp) ** 2 - (path / 2) ** 2));

// ---------------------------------------------------------------------------------------------------
// Seeing the Earth turn: the sunset seen twice

/**
 * Lying down you watch the Sun set, stand up (eyes at height H) and see it set again t seconds later.
 * The eye sees √(2RH) farther along the surface (Pythagoras, H ≪ R), and the Earth's turning carries
 * you that far along in t: 2πR·t/T = √(2RH), so R = H·T² / (2π²·t²).
 */
export const radiusFromTwoSunsets = (H: number, t: number, T = DAY_S) => (H * T * T) / (2 * Math.PI ** 2 * t * t);
/** The distance to the horizon from height H on a sphere of radius R (H ≪ R). */
export const horizonDistance = (H: number, R = R_EARTH) => Math.sqrt(2 * R * H);
