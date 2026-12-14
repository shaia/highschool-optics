/**
 * The diverging lens (lesson 4.4), in the "real is positive" convention of lens.ts: f < 0.
 *
 * For a real object (u > 0) the lens equation gives v = uf/(u − f) and m = f/(f − u). Two forms
 * follow that make the image's limits visible:
 *
 *     v = f(1 − m)          u = f(1 − 1/m)
 *
 * so for 0 < m < 1 the image lies between the lens (v = 0) and the focal point (v = f): it is always
 * virtual, upright and reduced. The lab method measures |f| from the spread of a parallel beam,
 * which seems to come from the focal point F on the object's side.
 */

import { imageOf, type Image } from './lens';

/** The image of a real object, with a guard: a diverging lens has f < 0. */
export function divergingImage(u: number, f: number, h = 1): Image {
  if (!(f < 0)) throw new Error('a diverging lens has f < 0');
  return imageOf(u, f, h);
}

/** Image distance from the magnification of a single lens: v = f(1 − m). */
export const imageFromMagnification = (m: number, f: number) => f * (1 - m);

/** Object distance that gives magnification m: u = f(1 − 1/m). */
export const objectFromMagnification = (m: number, f: number) => f * (1 - 1 / m);

/** Distance between object and image along the axis (both on the object's side for a virtual image). */
export const objectImageGap = (u: number, v: number) => Math.abs(u + v);

/**
 * Width of the spot that a parallel beam of width D0 makes on a screen at distance d behind a
 * diverging lens: the rays leave as if from F, |f| in front of the lens, so D = D0 (|f| + d)/|f|.
 */
export const spotWidth = (D0: number, d: number, f: number) => (D0 * (Math.abs(f) + d)) / Math.abs(f);

/** The focal length (negative) from one spot measurement: |f| = D0·d/(D − D0). */
export const focalFromSpot = (D0: number, d: number, D: number) => -(D0 * d) / (D - D0);

/** The focal length (negative) from two spots, without knowing the beam width: the slope of D(d) is D0/|f|. */
export function focalFromTwoSpots(d1: number, D1: number, d2: number, D2: number): number {
  const slope = (D2 - D1) / (d2 - d1);
  const D0 = D1 - slope * d1;
  return -D0 / slope;
}

/** Spectacles for short sight, worn close to the eye: an object at infinity must image at the far point. */
export const farPointLens = (farPoint: number) => -Math.abs(farPoint);
