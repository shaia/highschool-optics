/**
 * Lesson 1.1 (how we see): what a surface does to light, light as energy, how long light lingers in a
 * room, the eye's image on the retina, and the top view of a dark room with a lamp, a few objects and an eye.
 *
 *  - Every surface reflects a fraction R, absorbs A and transmits T of the light that reaches it, and
 *    R + A + T = 1. Reflection is regular (a mirror) or diffuse (paper); transmission is clear (window glass)
 *    or diffuse (frosted glass, milky water). The fractions are typical round values for teaching.
 *  - Light carries energy: power on an area is intensity × area, energy is power × time.
 *  - Light does not stay in a room: each bounce off a wall keeps only R of it, and a bounce takes the time
 *    light needs to cross the room (lightTime), so it is gone in well under a millionth of a second.
 *  - The eye, to first order, is a box whose rays through one point (the nodal point, about 17 mm in front of
 *    the retina) go straight: the image on the retina is h' = h·b/u and inverted, as in a pinhole camera.
 *    The lenses themselves are chapter 5; here only the size of the image is used.
 *
 * Room coordinates: metres, x right, y up in the top view. An object is a segment a → b standing upright;
 * its front face is the left side of a → b, as for a mirror in ./mirror.
 */

import { C, lightTime, pinholeImageSize } from './light-basics';
import { reflectionPoint, type Mirror } from './mirror';
import { add, dot, norm, scale, sub, type Vec2 } from './vec';

// ── what a surface does to light ────────────────────────────────────────────────────────────────

export type Material = 'mirror' | 'white' | 'black' | 'red' | 'glass' | 'frosted';

export interface Surface {
  /** fractions of the light that reaches the surface; they add up to 1 */
  reflect: number;
  absorb: number;
  transmit: number;
  /** regular: one direction, like a mirror; diffuse: every direction, like paper */
  reflection: 'regular' | 'diffuse';
  /** clear: straight through, an image is seen; diffuse: scattered, only a bright blur; none: opaque */
  transmission: 'clear' | 'diffuse' | 'none';
}

/** Typical round values for teaching (a real surface depends on its colour, finish and the angle). */
export const SURFACES: Record<Material, Surface> = {
  mirror: { reflect: 0.9, absorb: 0.1, transmit: 0, reflection: 'regular', transmission: 'none' },
  white: { reflect: 0.85, absorb: 0.15, transmit: 0, reflection: 'diffuse', transmission: 'none' },
  black: { reflect: 0.05, absorb: 0.95, transmit: 0, reflection: 'diffuse', transmission: 'none' },
  // a red shirt: most of what it reflects is red light; the other colours it absorbs
  red: { reflect: 0.3, absorb: 0.7, transmit: 0, reflection: 'diffuse', transmission: 'none' },
  glass: { reflect: 0.08, absorb: 0.02, transmit: 0.9, reflection: 'regular', transmission: 'clear' },
  frosted: { reflect: 0.15, absorb: 0.05, transmit: 0.8, reflection: 'diffuse', transmission: 'diffuse' },
};

/** Transparent, translucent (עמום) or opaque, by how the surface transmits. */
export function clarity(s: Surface): 'transparent' | 'translucent' | 'opaque' {
  if (s.transmit <= 0 || s.transmission === 'none') return 'opaque';
  return s.transmission === 'clear' ? 'transparent' : 'translucent';
}

export interface Split {
  reflected: number;
  absorbed: number;
  transmitted: number;
}

/** How a power (or energy, or percentage) P is shared out by a surface: R·P, A·P, T·P. */
export const split = (P: number, s: Pick<Surface, 'reflect' | 'absorb' | 'transmit'>): Split => ({
  reflected: s.reflect * P,
  absorbed: s.absorb * P,
  transmitted: s.transmit * P,
});

/** The third fraction from the other two: R + A + T = 1. */
export const missingFraction = (a: number, b: number) => 1 - a - b;

/**
 * n identical layers (panes) one behind the other, each reflecting r, absorbing a and transmitting t of what
 * reaches it. Light reflected inside the stack is followed once back out through the layers in front and
 * not reflected again (a good approximation when r is small). T = tⁿ, R = r·(1 + t² + t⁴ + …), A = 1 − R − T.
 */
export function layers(s: Pick<Surface, 'reflect' | 'absorb' | 'transmit'>, n: number): Pick<Surface, 'reflect' | 'absorb' | 'transmit'> {
  const t = s.transmit;
  let R = 0;
  for (let k = 0; k < n; k++) R += s.reflect * t ** (2 * k);
  const T = t ** n;
  return { reflect: R, absorb: 1 - R - T, transmit: T };
}

/** Light left after passing n layers that each transmit t: P·tⁿ. */
export const throughLayers = (P: number, t: number, n: number) => P * t ** n;

// ── light is energy ─────────────────────────────────────────────────────────────────────────────

/** Power [W] of light of intensity I [W/m²] on an area A [m²]. */
export const lightPower = (I: number, A: number) => I * A;
/** Energy [J] from power P [W] during t [s]. */
export const energy = (P: number, t: number) => P * t;
/** Electric power [W] from a solar cell of area A and efficiency eff (0–1) in light of intensity I. */
export const cellPower = (I: number, A: number, eff: number) => I * A * eff;
/** Area [m²] a solar cell needs to deliver energy E [J] in time t [s]. */
export const cellArea = (E: number, t: number, I: number, eff: number) => E / (t * I * eff);
/** Chemical energy [J] of a volume V [L] of fuel of density rho [kg/L] and energy content e [J/kg]. */
export const fuelEnergy = (V: number, rho: number, e: number) => V * rho * e;

/**
 * Scattering by particles much smaller than the wavelength goes as 1/λ⁴: how many times more strongly
 * light of wavelength l1 is scattered than light of wavelength l2 (same incoming intensity).
 */
export const smallParticleScatterRatio = (l1: number, l2: number) => (l2 / l1) ** 4;

// ── light does not stay in a room ───────────────────────────────────────────────────────────────

/** The fraction of the light left after n bounces off walls that each reflect R. */
export const leftAfterBounces = (R: number, n: number) => R ** n;
/** The least number of bounces after which less than `fraction` of the light is left. */
export const bouncesUntil = (R: number, fraction: number) => Math.ceil(Math.log(fraction) / Math.log(R) - 1e-12);
/** Time for n crossings of a room of size d [m] (one crossing per bounce). */
export const lingerTime = (d: number, n: number, c = C) => n * lightTime(d, c);

// ── the eye ─────────────────────────────────────────────────────────────────────────────────────

export const EYE = {
  /** cornea to retina [m] */
  length: 0.024,
  /** the point rays pass straight through, to the retina [m] */
  nodalToRetina: 0.017,
  /** cornea to that point [m] */
  corneaToNodal: 0.007,
  /** share of the bending done by the cornea (the lens does the rest) */
  corneaShare: 2 / 3,
} as const;

/** Size of the (inverted) image on the retina of an object of height h at distance u [m]. */
export const retinaImageSize = (h: number, u: number) => pinholeImageSize(h, u, EYE.nodalToRetina);

// ── the dark room, seen from above ──────────────────────────────────────────────────────────────

export interface RoomItem {
  id: string;
  material: Material;
  a: Vec2;
  b: Vec2;
}

/** Unit normal on the front face (left of a → b). */
export function itemNormal(it: RoomItem): Vec2 {
  const d = norm(sub(it.b, it.a));
  return [-d[1], d[0]];
}

/** Light can reach (or leave) a glass pane from both sides; an opaque board only from its front face. */
const twoSided = (it: RoomItem) => SURFACES[it.material].transmission !== 'none';

/** Is p on the side of item it from which light reaches or leaves it? */
export const facing = (it: RoomItem, p: Vec2) => twoSided(it) || dot(sub(p, it.a), itemNormal(it)) > 1e-9;

/** Do segments p→q and a→b cross (strictly inside both)? */
export function crosses(p: Vec2, q: Vec2, a: Vec2, b: Vec2): boolean {
  const d1 = sub(q, p);
  const d2 = sub(b, a);
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(den) < 1e-14) return false;
  const w = sub(a, p);
  const t = (w[0] * d2[1] - w[1] * d2[0]) / den;
  const s = (w[0] * d1[1] - w[1] * d1[0]) / den;
  return t > 1e-6 && t < 1 - 1e-6 && s > -1e-9 && s < 1 + 1e-9;
}

/**
 * What lies between p and q: 'clear' (nothing, or clear glass only), 'blur' (a translucent pane: light
 * passes, but scattered) or 'blocked' (an opaque body). Items in `skip` are ignored (the ends themselves).
 */
export function between(p: Vec2, q: Vec2, items: readonly RoomItem[], skip: readonly string[] = []): 'clear' | 'blur' | 'blocked' {
  let out: 'clear' | 'blur' = 'clear';
  for (const it of items) {
    if (skip.includes(it.id) || !crosses(p, q, it.a, it.b)) continue;
    const t = SURFACES[it.material].transmission;
    if (t === 'none') return 'blocked';
    if (t === 'diffuse') out = 'blur';
  }
  return out;
}

/** Angle [deg, −180…180] between the gaze direction (deg, 0 = +x, counter-clockwise) and the direction to p. */
export function offGaze(eye: Vec2, gazeDeg: number, p: Vec2): number {
  const a = (Math.atan2(p[1] - eye[1], p[0] - eye[0]) * 180) / Math.PI;
  let d = a - gazeDeg;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

/** The half-angle of the cone the figure treats as "in front of the eye" [deg]. */
export const VIEW_HALF = 55;
export const inView = (eye: Vec2, gazeDeg: number, p: Vec2, half = VIEW_HALF) => Math.abs(offGaze(eye, gazeDeg, p)) <= half;

/**
 * Why an object is or is not seen:
 *  seen      light from the lamp reaches it and comes from it into the eye (diffuse reflection or glow)
 *  glint     a mirror or a pane sends the lamp's light into the eye: the eye sees the lamp in it
 *  faint     the object is lit and its light enters the eye, but it reflects very little (black, clear glass)
 *  dark      the lamp is off: no light at all
 *  unlit     no light from the lamp reaches it (blocked, or the lamp is behind it)
 *  hidden    its light cannot reach the eye (something opaque in between, or the eye is behind it)
 *  away      its light would reach the eye, but the eye is turned away from it
 *  elsewhere a mirror: lit, but the light it reflects goes past the eye
 */
export type SightReason = 'seen' | 'glint' | 'faint' | 'dark' | 'unlit' | 'hidden' | 'away' | 'elsewhere';

export interface Sight {
  id: string;
  reason: SightReason;
  /** the point the drawn light leaves the object from (null when there is none) */
  at: Vec2 | null;
  /** true when its light is reaching the eye only through a translucent pane (seen blurred) */
  blurred: boolean;
}

const SAMPLES = 9;
const along = (it: RoomItem, s: number): Vec2 => add(it.a, scale(sub(it.b, it.a), s));

/** What the eye sees of one object: lamp → object → eye, each leg checked for blocking. */
export function sightOf(it: RoomItem, items: readonly RoomItem[], lamp: Vec2, lampOn: boolean, eye: Vec2, gazeDeg: number): Sight {
  const none = (reason: SightReason): Sight => ({ id: it.id, reason, at: null, blurred: false });
  if (!lampOn) return none('dark');
  const s = SURFACES[it.material];
  if (s.reflection === 'regular' && s.transmission === 'none') {
    // a mirror: the only light from it that reaches the eye comes along the reflected ray of the lamp
    const m: Mirror = { a: it.a, b: it.b };
    if (!facing(it, lamp)) return none('unlit');
    let litAny = false;
    for (let i = 0; i < SAMPLES; i++) {
      const q = along(it, (i + 0.5) / SAMPLES);
      if (between(lamp, q, items, [it.id]) !== 'blocked') litAny = true;
    }
    if (!litAny) return none('unlit');
    if (!facing(it, eye)) return none('hidden');
    const P = reflectionPoint(eye, lamp, m);
    if (!P) return none('elsewhere');
    const l1 = between(lamp, P, items, [it.id]);
    const l2 = between(P, eye, items, [it.id]);
    if (l1 === 'blocked') return none('unlit');
    if (l2 === 'blocked') return none('hidden');
    if (!inView(eye, gazeDeg, P)) return { id: it.id, reason: 'away', at: P, blurred: false };
    return { id: it.id, reason: 'glint', at: P, blurred: l1 === 'blur' || l2 === 'blur' };
  }
  // a diffuse surface or a pane: find a sample point that is lit and whose light reaches the eye
  let lit = false;
  let reaches: { q: Vec2; blur: boolean; score: number } | null = null;
  for (let i = 0; i < SAMPLES; i++) {
    const q = along(it, (i + 0.5) / SAMPLES);
    if (!facing(it, lamp)) break;
    const l1 = between(lamp, q, items, [it.id]);
    if (l1 === 'blocked') continue;
    lit = true;
    if (!facing(it, eye)) continue;
    const l2 = between(q, eye, items, [it.id]);
    if (l2 === 'blocked') continue;
    // prefer a point in view, then one seen without a translucent pane in the way
    const blur = l1 === 'blur' || l2 === 'blur';
    const score = (inView(eye, gazeDeg, q) ? 2 : 0) + (blur ? 0 : 1);
    if (!reaches || score > reaches.score) reaches = { q, blur, score };
  }
  if (!lit) return none('unlit');
  if (!reaches) return none('hidden');
  if (!inView(eye, gazeDeg, reaches.q)) return { id: it.id, reason: 'away', at: reaches.q, blurred: reaches.blur };
  // a black board reflects 5 %, a clear pane 8 %: lit and in view, but only faintly
  const faint = s.reflect < 0.1;
  return { id: it.id, reason: faint ? 'faint' : 'seen', at: reaches.q, blurred: reaches.blur };
}

/** Does the eye see the lamp itself (directly, through clear glass, or only as a blur through a translucent pane)? */
export function sightOfLamp(items: readonly RoomItem[], lamp: Vec2, lampOn: boolean, eye: Vec2, gazeDeg: number): Sight {
  const base = { id: 'lamp', at: lamp };
  if (!lampOn) return { ...base, reason: 'dark', blurred: false };
  const path = between(lamp, eye, items);
  if (path === 'blocked') return { ...base, reason: 'hidden', blurred: false };
  if (!inView(eye, gazeDeg, lamp)) return { ...base, reason: 'away', blurred: path === 'blur' };
  return { ...base, reason: 'seen', blurred: path === 'blur' };
}

// ── a sketch of the eye for the figure (millimetres; x from the front of the cornea toward the retina) ──

/**
 * The sketch eye of the figure: the eyeball a circle of radius `ball` about (centre, 0), the cornea in front
 * of it at x = 0, the lens around x = `lens`, the retina on the inside of the back of the ball. Rays through
 * the nodal point (x = `nodal`) go straight, so the image of a direction at angle α (h/u) sits at
 * height −α·(retina − nodal), inverted, as retinaImageSize says.
 */
export const EYE_SKETCH = { centre: 13, ball: 11, retinaR: 10.6, nodal: 7, lens: 5.5, retina: 24, corneaOnly: 31 } as const;

/** Where the image of a direction of angle α lies on the retina (on the curved back of the eye) [mm]. */
export function retinaPoint(alpha: number): Vec2 {
  const e = EYE_SKETCH;
  const y = -alpha * (e.retina - e.nodal);
  return [e.centre + Math.sqrt(e.retinaR ** 2 - y * y), y];
}

/**
 * One ray of the figure that enters the cornea at height yEntry from a far object at angle α: the cornea
 * turns it toward the point where the cornea alone would bring the rays together (behind the retina); the
 * lens turns it the rest of the way, to the image on the retina. Without the lens it goes on to the back of
 * the eye off the image point, and the rays make a blurred patch. Returns [cornea, lens, end].
 */
export function eyeRay(alpha: number, yEntry: number, withLens: boolean): [Vec2, Vec2, Vec2] {
  const e = EYE_SKETCH;
  const P0: Vec2 = [0, yEntry];
  const Ic: Vec2 = [e.corneaOnly, -alpha * (e.corneaOnly - e.nodal)];
  const k = (e.lens - P0[0]) / (Ic[0] - P0[0]);
  const P1: Vec2 = [e.lens, P0[1] + k * (Ic[1] - P0[1])];
  if (withLens) return [P0, P1, retinaPoint(alpha)];
  // straight on from P1 toward Ic, stopped at the retina circle
  const d = norm(sub(Ic, P1));
  const c: Vec2 = [e.centre, 0];
  const w = sub(P1, c);
  const b = dot(w, d);
  const t = -b + Math.sqrt(b * b - (dot(w, w) - e.retinaR ** 2));
  return [P0, P1, add(P1, scale(d, t))];
}
