/**
 * Lesson 2.5 (periodic waves): the pieces the two figures need on top of ./wave-basics.
 *
 * A rope whose end (x = 0) a hand moves up and down as y = A·sin(2πft), starting at t = 0: the wave front
 * runs ahead at v = fλ, every crest leaves the hand at the top of its motion and travels at v, and a bead
 * tied to the rope repeats its motion every period. And a sound that crosses from one medium into another:
 * the number of wavelengths between the source and a point, counted layer by layer, gives where the
 * compressions are.
 */
import { sineAt, waveSpeed, wavelength } from './wave-basics';

// ---------------------------------------------------------------------------------------------------
// The rope driven by a hand

/**
 * Displacement of the rope at x [m] and t [s] when the hand at x = 0 started moving up at t = 0 and the rope
 * carries waves of wavelength λ and frequency f. Ahead of the front (x > vt) the rope has not moved yet.
 */
export function ropeAt(x: number, t: number, A: number, lambda: number, f: number): number {
  const v = waveSpeed(f, lambda);
  if (t <= 0 || x > v * t) return 0;
  // the wave moves in +x and the hand is at x = 0 going up at t = 0: y = A·sin(2π(ft − x/λ)) = −sineAt
  return -sineAt(x, t, A, lambda, f);
}

/** The time crest number k (0, 1, 2…) leaves the hand: at the top of the hand's k-th oscillation, (k + ¼)·T. */
export const crestLeaves = (k: number, f: number) => (k + 0.25) / f;

/** Where crest number k is at time t, or null if the hand has not made it yet. */
export function crestX(k: number, t: number, f: number, lambda: number): number | null {
  const t0 = crestLeaves(k, f);
  return t < t0 ? null : waveSpeed(f, lambda) * (t - t0);
}

/** Every crest on the rope [0, length] at time t, nearest the hand first: { k, x }. */
export function crestsOn(length: number, t: number, f: number, lambda: number): { k: number; x: number }[] {
  const out: { k: number; x: number }[] = [];
  const last = Math.floor(f * t - 0.25);
  for (let k = last; k >= 0; k--) {
    const x = crestX(k, t, f, lambda)!;
    if (x > length) break;
    out.push({ k, x });
  }
  return out;
}

/**
 * The next moment, at or after t, when a crest is exactly at position x, and which crest that is.
 * Crest k reaches x at (k + ¼)·T + x/v.
 */
export function nextCrestAt(x: number, t: number, f: number, lambda: number): { k: number; time: number } {
  const v = waveSpeed(f, lambda);
  const k = Math.max(0, Math.ceil(f * (t - x / v) - 0.25 - 1e-9));
  return { k, time: crestLeaves(k, f) + x / v };
}

/** Full oscillations a point makes in a time Δt: n = f·Δt (the inverse of frequencyFromCount). */
export const oscillationsIn = (dt: number, f: number) => f * dt;

// ---------------------------------------------------------------------------------------------------
// A sound that crosses from one medium into another

/** A stretch of medium from x = from to x = to [m] in which sound moves at v [m/s]. */
export interface Layer {
  from: number;
  to: number;
  v: number;
}

/**
 * How many wavelengths fit between the source (x = 0) and x, layer by layer: Σ (length in the layer)/λ.
 * The frequency is the same in every layer (the source sets it); λ = v/f changes from layer to layer.
 */
export function wavesBetween(x: number, layers: readonly Layer[], f: number): number {
  let n = 0;
  for (const L of layers) {
    if (x <= L.from) break;
    n += (Math.min(x, L.to) - L.from) / wavelength(L.v, f);
  }
  return n;
}

/** Pressure above (+1) or below (−1) normal at x and time t: cos 2π(ft − waves between the source and x). */
export const pressureAt = (x: number, t: number, f: number, layers: readonly Layer[]) =>
  Math.cos(2 * Math.PI * (f * t - wavesBetween(x, layers, f)));

/** Positions of the compressions (pressure maxima) at time t, from the source to the end of the last layer. */
export function compressionsAt(t: number, f: number, layers: readonly Layer[]): number[] {
  const out: number[] = [];
  for (const L of layers) {
    const n0 = wavesBetween(L.from, layers, f);
    const lam = wavelength(L.v, f);
    // compression m sits where ft − wavesBetween(x) = m, i.e. x = from + λ·(ft − m − n0)
    const mHi = Math.floor(f * t - n0);
    for (let m = mHi; ; m--) {
      const x = L.from + lam * (f * t - m - n0);
      if (x > L.to) break;
      if (x >= L.from) out.push(x);
    }
  }
  return out;
}

/** How many compressions pass the point x between t0 and t: whole numbers of ft − (waves between source and x). */
export function compressionsPassed(x: number, t0: number, t: number, f: number, layers: readonly Layer[]): number {
  const n = wavesBetween(x, layers, f);
  return Math.floor(f * t - n + 1e-9) - Math.floor(f * t0 - n + 1e-9);
}
