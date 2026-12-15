/**
 * Sound (lesson 2.3): a longitudinal wave of the medium, its speed in different media, and the two-signal
 * problems (lightning and thunder, a hammer on a rail) that turn a delay into a distance.
 *
 * Speeds come from ./wave-basics (SOUND, soundInAir); the uniform-motion relations from ./kinematics.
 * This file adds the media the figures switch between, the rule of thumb for thunder, arrival times
 * of two signals, and the displacement of the air layers that the figures draw.
 */
import { delayApproxError, distanceFromDelay, distanceFromDelayApprox, time } from './kinematics';
import { C } from './light-basics';
import { SOUND } from './wave-basics';

/** The media of the sound figures. `vacuum` has no layers at all: no sound. */
export type SoundMedium = 'air' | 'water' | 'wood' | 'steel' | 'vacuum';

/** Speed of sound in a medium [m/s], or null in a vacuum, where sound does not travel. */
export const soundSpeedIn = (m: SoundMedium): number | null => (m === 'vacuum' ? null : SOUND[m]);

/** Hebrew name of each medium, for figure labels and screen readers. */
export const MEDIUM_HE: Record<SoundMedium, string> = {
  air: 'אוויר',
  water: 'מים',
  wood: 'עץ',
  steel: 'פלדה',
  vacuum: 'ריק',
};

// ---------------------------------------------------------------------------------------------------
// Two signals that leave together: lightning and thunder, a hammer blow along a rail and through the air

export interface Arrivals {
  /** arrival time of the fast signal [s] */
  fast: number;
  /** arrival time of the slow signal [s] */
  slow: number;
  /** the gap between them [s] */
  gap: number;
}

/** Both signals leave a place a distance d away at t = 0: when does each arrive, and how far apart? */
export function arrivals(d: number, vSlow: number, vFast: number): Arrivals {
  const fast = time(d, vFast);
  const slow = time(d, vSlow);
  return { fast, slow, gap: slow - fast };
}

/** The flash and the thunder of a lightning strike d metres away (light at c, sound in air at v). */
export const thunderArrivals = (d: number, v: number = SOUND.air) => arrivals(d, v, C);

/** Distance to the lightning [m] from the gap, exactly and as the rule "sound only" does. */
export const lightningDistance = (gap: number, v: number = SOUND.air) => distanceFromDelay(gap, v, C);
export const lightningDistanceApprox = (gap: number, v: number = SOUND.air) => distanceFromDelayApprox(gap, v);
/** How much the "sound only" estimate falls short, as a fraction of the distance: v/c, about one part in a million. */
export const lightningApproxError = (v: number = SOUND.air) => delayApproxError(v, C);

/** The rule of thumb: about 3 seconds of delay for every kilometre. */
export const SECONDS_PER_KM_RULE = 3;
/** Distance [km] by the rule of thumb. */
export const thunderRuleKm = (gap: number) => gap / SECONDS_PER_KM_RULE;
/** The true number of seconds sound needs for one kilometre. */
export const secondsPerKm = (v: number = SOUND.air) => time(1000, v);
/** Relative error of the rule of thumb against d = v·Δt (negative: the rule gives a little less). */
export const thunderRuleError = (v: number = SOUND.air) => (1000 / SECONDS_PER_KM_RULE) / v - 1;

// ---------------------------------------------------------------------------------------------------
// The air layers of the figures: displacement ξ of the layer whose rest position is x

/**
 * A single push of the speaker (a clap): a bump of displacement that leaves the speaker face (x = 0) at
 * t = 0 and moves at v. Each layer moves forward by at most A and comes back to where it was.
 * The bump is centred 2w behind the face at t = 0, so the medium starts essentially at rest.
 */
export const clapShift = (x: number, t: number, v: number, A: number, w: number) =>
  A * Math.exp(-(((x - (v * t - 2 * w)) / w) ** 2));

/**
 * A speaker that keeps vibrating (period T) from t = 0: layers ahead of the front x = v·t have not moved
 * yet; behind it each layer moves back and forth, ξ = A·sin(2π(t/T − x/(vT))). The layer at the speaker
 * face moves with the face.
 */
export function humShift(x: number, t: number, v: number, A: number, T: number): number {
  if (x > v * t || t < 0) return 0;
  return A * Math.sin(2 * Math.PI * (t / T - x / (v * T)));
}

/**
 * How squeezed the medium is at x: the density relative to rest, ρ/ρ₀ = 1/(1 + ∂ξ/∂x), from the
 * displacement function by a central difference. Above 1 is a compression, below 1 a rarefaction.
 */
export function densityRatio(shift: (x: number) => number, x: number, h = 1e-4): number {
  const slope = (shift(x + h) - shift(x - h)) / (2 * h);
  return 1 / (1 + slope);
}
