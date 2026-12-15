/**
 * Uniform motion, the one relation chapters 1 and 2 calculate with: v = d/t.
 *
 * Light (chapter 1) and sound and other waves (chapter 2) both move at a constant speed set by the medium,
 * so every "how far / how long / how fast" question is this relation, sometimes with a round trip (echo)
 * or with two signals that leave together and arrive apart (lightning and thunder).
 * Units are whatever the caller uses consistently (SI unless a lesson says otherwise).
 */

export const speed = (d: number, t: number) => d / t;
export const distance = (v: number, t: number) => v * t;
export const time = (d: number, v: number) => d / v;

/** An echo: the sound goes to the wall and back, so 2d = v·t. */
export const echoDistance = (v: number, tEcho: number) => (v * tEcho) / 2;
export const echoTime = (d: number, v: number) => (2 * d) / v;

/**
 * Two signals leave one place together and arrive Δt apart (light and sound from lightning):
 * d/v_slow − d/v_fast = Δt, so d = Δt / (1/v_slow − 1/v_fast).
 */
export const distanceFromDelay = (dt: number, vSlow: number, vFast: number) => dt / (1 / vSlow - 1 / vFast);

/** The same, neglecting the fast signal's travel time (d ≈ v_slow·Δt), as the rule of thumb does. */
export const distanceFromDelayApprox = (dt: number, vSlow: number) => vSlow * dt;

/** Relative error of the approximation above: it underestimates the distance by about this fraction, v_slow / v_fast. */
export const delayApproxError = (vSlow: number, vFast: number) => vSlow / vFast;

/** Position of something moving uniformly: x(t) = x0 + v·t. */
export const positionAt = (x0: number, v: number, t: number) => x0 + v * t;

/** When two uniform movers meet (null if they never do): x1 + v1 t = x2 + v2 t. */
export function meetTime(x1: number, v1: number, x2: number, v2: number): number | null {
  if (v1 === v2) return null;
  const t = (x2 - x1) / (v1 - v2);
  return t >= 0 ? t : null;
}

/** Convert km/h ↔ m/s. */
export const kmhToMs = (v: number) => v / 3.6;
export const msToKmh = (v: number) => v * 3.6;
