/**
 * Lesson 1.3 (how fast light moves): the trips light makes, how they compare with everyday speeds, and the
 * three historical measurements (Galileo's lanterns, Rømer's Io delay, Fizeau's toothed wheel).
 *
 * The relation itself is ./kinematics (v = d/t and its inverses); c, the distances and the light year are
 * ./light-basics. This file adds the everyday speeds the lesson compares with, splitting a time into the
 * units a person reads (minutes, hours, days, years), scientific notation, and the Fizeau wheel's brightness.
 */
import { echoTime, kmhToMs, time } from "./kinematics";
import { C, DIST, SECONDS_PER_YEAR, lightTime } from "./light-basics";
import { SOUND } from "./wave-basics";

/** Everyday speeds in m/s, rounded as the lesson uses them. */
export const SPEED = {
  /** a person walking, about 5 km/h */
  walk: kmhToMs(5),
  /** a car on the highway, 100 km/h */
  car: kmhToMs(100),
  /** a passenger plane, 900 km/h */
  plane: kmhToMs(900),
  /** sound in air */
  sound: SOUND.air,
  /** a rifle bullet, about 1000 m/s */
  bullet: 1000,
  /** the International Space Station in orbit, about 7.7 km/s */
  station: 7700,
  light: C,
} as const;

/** More distances for lesson 1.3, metres. Mars is 7.8·10¹⁰ m away at its closest (DIST.mars). */
export const TRIP = {
  /** across a classroom */
  classroom: 10,
  /** once around the Earth's equator */
  earthAround: 4.0e7,
  /** Mars at its farthest, on the far side of the Sun */
  marsFar: 4.0e11,
  /** across the Earth's orbit: two astronomical units (Rømer) */
  earthOrbit: 2 * DIST.sun,
} as const;

/** A person's reaction time, s: the time between seeing a light and moving a hand. */
export const REACTION_TIME = 0.2;

/** Seconds in a minute, an hour, a day and a (Julian) year. */
export const UNIT_SECONDS = {
  s: 1,
  min: 60,
  h: 3600,
  day: 86_400,
  year: SECONDS_PER_YEAR,
} as const;
export type TimeUnit = keyof typeof UNIT_SECONDS;

/** A time in seconds expressed in another unit. */
export const timeIn = (t: number, unit: TimeUnit) => t / UNIT_SECONDS[unit];

/** Whole minutes and the seconds left over: 500 s → 8 min 20 s. */
export function minutesSeconds(t: number): { min: number; s: number } {
  const min = Math.floor(t / 60 + 1e-9);
  return { min, s: t - 60 * min };
}

/** The largest unit in which the time is at least 1 (seconds below a minute). */
export function bestUnit(t: number): TimeUnit {
  const order: TimeUnit[] = ["year", "day", "h", "min"];
  return order.find((u) => t >= UNIT_SECONDS[u]) ?? "s";
}

/** Scientific notation a·10ⁿ with 1 ≤ |a| < 10 (a rounded to `sig` significant figures). */
export function sciParts(
  x: number,
  sig = 3,
): { mantissa: number; exponent: number } {
  if (x === 0) return { mantissa: 0, exponent: 0 };
  let exponent = Math.floor(Math.log10(Math.abs(x)));
  let mantissa = Number((x / 10 ** exponent).toPrecision(sig));
  if (Math.abs(mantissa) >= 10) {
    mantissa /= 10;
    exponent += 1;
  }
  return { mantissa, exponent };
}

/** How many times faster light is than a speed v. */
export const timesSlower = (v: number) => C / v;

/** Time for something at speed v to cover d (the same as kinematics.time, named for the trip tables). */
export const tripTime = (d: number, v: number) => time(d, v);

/** A radio signal (light) up to a target and back: a question and its answer. */
export const signalRoundTrip = (d: number) => echoTime(d, C);

/**
 * Galileo's lanterns: two people a distance d apart. The light's round trip takes 2d/c; their reaction
 * times are far longer. Returns how many times longer the reaction time is.
 */
export const galileoRatio = (d: number, reaction = REACTION_TIME) =>
  reaction / echoTime(d, C);

/** Rømer: the eclipses of Io are late by the light time of the extra distance (2 AU across the orbit). */
export const roemerDelay = (extra: number = TRIP.earthOrbit, c = C) =>
  lightTime(extra, c);
/** And the other way round: the speed of light from the extra distance and the measured delay. */
export const roemerSpeed = (extra: number, delay: number) => extra / delay;

/**
 * Fizeau's wheel: during the round trip 2d/c the wheel turns by N·f·(2d/c) tooth spacings (a tooth and a
 * gap). The light went out through a gap; it comes back fully through a gap when that number is whole,
 * and is blocked by a tooth when it is a half.
 */
export const fizeauShift = (d: number, N: number, f: number, c = C) =>
  N * f * echoTime(d, c);

/**
 * Fraction of the returning light that passes the wheel (teeth and gaps of equal width, the light filling
 * a gap on the way out): 1 at a whole shift, 0 at a half, falling linearly in between.
 */
export function fizeauBrightness(
  d: number,
  N: number,
  f: number,
  c = C,
): number {
  const s = fizeauShift(d, N, f, c);
  const off = Math.abs(s - Math.round(s));
  return 1 - 2 * off;
}

/** The k-th darkening (k = 1, 2, …): the wheel turns by k − ½ spacings, f = (2k − 1)·c/(4dN). */
export const fizeauDarkFrequency = (d: number, N: number, k = 1, c = C) =>
  ((2 * k - 1) * c) / (4 * d * N);

// ---------------------------------------------------------------------------------------------------
// Circular orbits (for the Trojan-asteroid challenge problem)

/** The straight line between two points on a circle of radius R, an angle θ apart (degrees): 2R·sin(θ/2). */
export const chord = (R: number, thetaDeg: number) =>
  2 * R * Math.sin((thetaDeg * Math.PI) / 360);

/** Speed on a circular orbit of radius R and period T: one circumference per period. */
export const orbitalSpeed = (R: number, T: number) => (2 * Math.PI * R) / T;
