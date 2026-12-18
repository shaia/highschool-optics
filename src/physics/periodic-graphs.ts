/**
 * Lesson 7.3: reading and drawing the graphs of a periodic wave on a squared grid, on top of ./harmonic.
 *
 *  - a later snapshot is the earlier one shifted by v·Δt; only the shift modulo λ shows in the picture
 *    (`pictureShift`), because shifting a periodic picture by a whole wavelength gives the same picture;
 *  - the displacement–time graph of one point: exact times at which it is at the top, at the bottom, or passes
 *    the rest line going up or down (`historyFeaturesAt`), the time twin of `featuresAt`;
 *  - "a point copies what the point behind it did": the point behind x is the one the wave reaches first
 *    (`behind`), and the rope at time t can be built from the history of one point P alone (`fromHistory`);
 *  - which of two points leads, by what fraction of a period, and with what time lag (`leadOf`).
 */
import { lagTime, phaseAt, reducedPhase, shiftIn, speedOf, type Harmonic } from './harmonic';

const TAU = 2 * Math.PI;

/** Round off floating noise (to 1e-9) so grid answers come out exact; not for irrational results such as phases. */
function clean(x: number): number {
  const r = Math.round(x * 1e9) / 1e9;
  return Math.abs(r - x) < 1e-9 ? (r === 0 ? 0 : r) : x;
}

/**
 * How the picture changes in Δt: the shift dir·v·Δt, and the part of it that shows, reduced to [0, λ) along the
 * direction of travel (a shift of 1.25λ draws the same picture as a shift of 0.25λ).
 */
export function pictureShift(w: Harmonic, dt: number): { shift: number; visible: number; cycles: number } {
  const shift = clean(shiftIn(w, dt));
  const along = Math.abs(speedOf(w) * dt);
  const visible = clean(((along % w.lambda) + w.lambda) % w.lambda);
  return { shift, visible: Math.abs(visible - w.lambda) < 1e-9 ? 0 : visible, cycles: clean(dt / w.T) };
}

export type TimeFeature = 'top' | 'bottom' | 'rest-up' | 'rest-down';

/**
 * Exact times in [t0, t1] at which the particle at x is at the top (y = A), at the bottom (y = −A), or passes
 * y = 0 moving up or down. Sorted by t.
 */
export function historyFeaturesAt(w: Harmonic, x: number, t0: number, t1: number): { t: number; kind: TimeFeature }[] {
  // phase(t) = 2πt/T + c; features where phase ≡ π/2 (top), 3π/2 (bottom), 0 (rest-up), π (rest-down)
  const c = phaseAt(w, x, 0);
  const kinds: [number, TimeFeature][] = [
    [Math.PI / 2, 'top'],
    [(3 * Math.PI) / 2, 'bottom'],
    [0, 'rest-up'],
    [Math.PI, 'rest-down'],
  ];
  const out: { t: number; kind: TimeFeature }[] = [];
  for (const [p, kind] of kinds) {
    const base = (w.T * (p - c)) / TAU;
    const mLo = Math.floor((t0 - base) / w.T) - 1;
    const mHi = Math.ceil((t1 - base) / w.T) + 1;
    for (let m = mLo; m <= mHi; m++) {
      const t = base + m * w.T;
      if (t >= t0 - 1e-9 && t <= t1 + 1e-9) out.push({ t: clean(t), kind });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** The point a distance d behind x: the side the wave comes from, x − dir·d. It does now what x will do d/v later. */
export const behind = (w: Harmonic, x: number, d: number) => clean(x - w.dir * d);

/**
 * The rope at time t built from the history yP of one point at xP: the particle at x does what P did
 * dir·(x − xP)/v earlier, y(x, t) = yP(t − dir·(x − xP)/v).
 */
export const fromHistory = (yP: (t: number) => number, xP: number, v: number, dir: 1 | -1, x: number, t: number) =>
  yP(t - (dir * (x - xP)) / v);

/**
 * Which of two points leads: the one the wave reaches first (for dir = +1, the one on the left). `lag` is the
 * time by which the other one repeats its motion (Δx/v), `cycles` the same as a fraction of a period (Δx/λ),
 * `reduced` that fraction reduced to [0, 1) (what the two graphs show), `phase` the phase difference 2πΔx/λ.
 * `relation` says whether the points move together, opposite, or neither.
 */
export function leadOf(w: Harmonic, xa: number, xb: number) {
  const dx = Math.abs(xb - xa);
  const leader: 'a' | 'b' | 'none' = dx < 1e-12 ? 'none' : w.dir * (xb - xa) > 0 ? 'a' : 'b';
  const cycles = clean(dx / w.lambda);
  const reduced = clean(reducedPhase(TAU * cycles) / TAU);
  const relation: 'in-phase' | 'opposite' | 'other' =
    Math.abs(reduced) < 1e-9 || Math.abs(reduced - 1) < 1e-9 ? 'in-phase' : Math.abs(reduced - 0.5) < 1e-9 ? 'opposite' : 'other';
  return { leader, dx: clean(dx), lag: clean(lagTime(dx, speedOf(w))), cycles, reduced: Math.abs(reduced - 1) < 1e-9 ? 0 : reduced, phase: TAU * cycles, relation };
}
