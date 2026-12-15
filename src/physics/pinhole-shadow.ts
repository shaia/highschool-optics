/**
 * Lesson 1.4 (pinhole camera, shadow and partial shadow): the few inverse and derived relations the lesson's
 * problems need on top of light-basics. Everything is still similar triangles, in the same cross-section:
 * light along x, heights along y, a source at x = 0, an object (or a pinhole) at x = a, a screen at x = L.
 */
import { pinholeSpot, project } from './light-basics';

/** Where to put an object of size h so that a point source throws a shadow h' on a screen at L: a = h·L/h'. */
export const objectDistanceForShadow = (h: number, hp: number, L: number) => (h * L) / hp;

/** Where the screen must be for a shadow h' of an object h at distance a: L = h'·a/h. */
export const screenDistanceForShadow = (h: number, hp: number, a: number) => (hp * a) / h;

/**
 * A street lamp at height H, a person of height h standing a distance d from the foot of the lamp.
 * The ray past the top of the head reaches the ground s beyond the feet: s/h = (s + d)/H, so s = h·d/(H − h).
 */
export function streetLampShadow(H: number, h: number, d: number): number {
  if (h >= H) return Infinity;
  return (h * d) / (H - h);
}

/** The height of a lamp found from a shadow: a person h at distance d casts a shadow s, so H = h·(s + d)/s. */
export const lampHeightFromShadow = (h: number, d: number, s: number) => (h * (s + d)) / s;

/**
 * The width of each partial-shadow band at one edge of the shadow, from a source of width S:
 * S·(L − a)/a. It is half the difference between penumbraWidth and umbraWidth, and it does not depend on
 * the object's size: only on how far the screen is behind the object compared with the source in front of it.
 */
export const edgeBlur = (S: number, a: number, L: number) => (S * (L - a)) / a;

/** Distance u of an object of height h whose pinhole image on a wall b behind the hole is h': u = h·b/h'. */
export const pinholeObjectDistance = (h: number, hp: number, b: number) => (h * b) / hp;

/** The box depth that gives an image h' of an object h at distance u: b = h'·u/h. */
export const pinholeDepthFor = (h: number, hp: number, u: number) => (hp * u) / h;

/**
 * Two pinholes a distance s apart (heights y1 and y2 on the front wall): each makes its own image.
 * Returns the image heights of an object point at height y, distance u, on the back wall b behind the holes.
 */
export const twoHoleImages = (y: number, y1: number, y2: number, u: number, b: number): [number, number] => [
  project(y, y1, u, u + b),
  project(y, y2, u, u + b),
];

/** The distance between the two images of one point through two holes s apart: s·(u + b)/u. */
export const twoHoleSeparation = (s: number, u: number, b: number) => pinholeSpot(s, u, b);

/** How many times more light a hole of diameter D lets in than one of D0: the ratio of the areas. */
export const holeLightRatio = (D: number, D0: number) => (D / D0) ** 2;

/** The blur compared with the image: spot / image size. Smaller is sharper. */
export const pinholeBlurRatio = (D: number, h: number, u: number, b: number) => pinholeSpot(D, u, b) / ((h * b) / u);
