/**
 * What a passing pulse does to the particles of the medium, and where its energy is (lesson 6.1).
 *
 * Built on the pulse model of ./pulse (piecewise-linear shapes moving at speed v). Three things:
 *
 *  1. The whole motion of one particle as the pulse passes it: at rest, then on the slopes of the pulse up or
 *     down (along the medium for a longitudinal pulse), at rest but displaced on a flat top, and finally at rest
 *     where it started. Its net displacement is 0; the distance it travels is the sum of the rises and falls.
 *
 *  2. Where the energy is. A piece of rope with slope s (s = Δy/Δx of the drawn shape) is stretched, and its
 *     particles move with v_y = −dir·v·s. Per unit length its kinetic energy is ½μv_y² and its elastic energy
 *     ½T·s² (the extra length of a slanted piece is ≈ ½s² per unit length, and the tension T does work to make
 *     it). With T = μv² (the speed on a rope) the two are equal: ½μv²s² each. So the energy sits exactly on the
 *     sloped parts of the pulse: none outside it and none on a flat top (there the rope is displaced but neither
 *     moving nor stretched). Every piece keeps its slope while the pulse moves, so the energy moves with it.
 *     Units: with μ in kg/m, v in m/s and lengths in m the energies are in J; the figures use μ = 1 and only
 *     compare amounts.
 *
 *  3. A longitudinal pulse on a spring, drawn with the same shapes: s(x, t) is now the displacement ALONG the
 *     spring of the coil whose rest position is x. That coil sits at x + s. Neighbouring coils are 1 + ∂s/∂x
 *     times as far apart as at rest, so a negative slope of the shape is a compression and a positive one a
 *     rarefaction; for a pulse moving right with s > 0 the compression is in front and the coils in it move
 *     forward (in the direction of travel).
 */

import { displacement, historyAt, slopeAt, snapshot, type Pulse, type Vertex } from './pulse';

/** the slope of the shape at x, t (the same at every point of a straight piece) */
export const slopeHere = (p: Pulse, x: number, t: number) => slopeAt(p.shape, x - p.x0 - p.dir * p.v * t);

// ---------------------------------------------------------------------------------------------------------------
// 1. one particle

export type Motion = 'rest' | 'up' | 'down' | 'held';

export interface Phase {
  from: number;
  to: number;
  motion: Motion;
  /** its velocity during the phase (+ up, or forward along +x for a longitudinal pulse) */
  vy: number;
}

/**
 * The motion of the particle at x, phase by phase, from `t0` to `t1`: 'rest' before the pulse arrives and after
 * it leaves, 'up' / 'down' on a slope, 'held' (at rest but displaced) on a flat top.
 */
export function particlePhases(p: Pulse, x: number, t0: number, t1: number): Phase[] {
  const h = historyAt(p, x);
  const out: Phase[] = [];
  const push = (from: number, to: number, motion: Motion, vy: number) => {
    const a = Math.max(from, t0);
    const b = Math.min(to, t1);
    if (b > a + 1e-12) out.push({ from: a, to: b, motion, vy });
  };
  push(-Infinity, h[0][0], 'rest', 0);
  for (let i = 1; i < h.length; i++) {
    const [ta, ya] = h[i - 1];
    const [tb, yb] = h[i];
    if (tb - ta < 1e-12) continue;
    const vy = (yb - ya) / (tb - ta);
    push(ta, tb, Math.abs(vy) < 1e-12 ? 'held' : vy > 0 ? 'up' : 'down', vy);
  }
  push(h[h.length - 1][0], Infinity, 'rest', 0);
  return out;
}

/** the distance the particle at x travels while the pulse passes it: the sum of its rises and falls */
export function pathLength(p: Pulse, x: number): number {
  const h = historyAt(p, x);
  let d = 0;
  for (let i = 1; i < h.length; i++) d += Math.abs(h[i][1] - h[i - 1][1]);
  return d;
}

/** where the particle ends up relative to where it started (0 for any pulse that starts and ends at rest) */
export function netDisplacement(p: Pulse, x: number): number {
  const h = historyAt(p, x);
  return h[h.length - 1][1] - h[0][1];
}

/** the largest and smallest displacement the particle at x reaches between t = −∞ and t */
export function rangeSoFar(p: Pulse, x: number, t: number): [number, number] {
  const ys = [0, displacement(p, x, t), ...historyAt(p, x).filter(([ti]) => ti <= t).map(([, y]) => y)];
  return [Math.min(...ys), Math.max(...ys)];
}

// ---------------------------------------------------------------------------------------------------------------
// 2. energy

export interface EnergyPiece {
  x1: number;
  x2: number;
  /** slope of the rope on the piece */
  slope: number;
  /** velocity of every particle of the piece */
  vy: number;
  /** energies per unit length */
  kinetic: number;
  elastic: number;
}

/** The medium between xMin and xMax at time t, cut into straight pieces, with the energy per unit length of each. */
export function energyPieces(p: Pulse, t: number, xMin: number, xMax: number, mu = 1): EnergyPiece[] {
  const pts: Vertex[] = snapshot([p], t, xMin, xMax);
  const out: EnergyPiece[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1];
    const [x2, y2] = pts[i];
    if (x2 - x1 < 1e-12) continue;
    const slope = (y2 - y1) / (x2 - x1);
    const vy = -p.dir * p.v * slope;
    out.push({ x1, x2, slope, vy, kinetic: 0.5 * mu * vy * vy, elastic: 0.5 * mu * p.v * p.v * slope * slope });
  }
  return out;
}

/** the kinetic, elastic and total energy of the medium between a and b at time t */
export function energyBetween(p: Pulse, t: number, a: number, b: number, mu = 1) {
  let kinetic = 0;
  let elastic = 0;
  for (const e of energyPieces(p, t, a, b, mu)) {
    kinetic += e.kinetic * (e.x2 - e.x1);
    elastic += e.elastic * (e.x2 - e.x1);
  }
  return { kinetic, elastic, total: kinetic + elastic };
}

/** the energy the pulse carries: μv²·Σ(Δy)²/Δu over the pieces of its shape (the same at every moment) */
export function pulseEnergy(p: Pulse, mu = 1): number {
  const v = p.shape.vertices;
  let sum = 0;
  for (let i = 1; i < v.length; i++) {
    const du = v[i][0] - v[i - 1][0];
    if (du > 1e-12) sum += (v[i][1] - v[i - 1][1]) ** 2 / du;
  }
  return mu * p.v * p.v * sum;
}

/** the fraction of the pulse's energy that is already past x (on the side the pulse moves to) at time t */
export function fractionPast(p: Pulse, x: number, t: number): number {
  const total = pulseEnergy(p);
  if (total === 0) return 0;
  const big = 1e6;
  const past = p.dir === 1 ? energyBetween(p, t, x, x + big) : energyBetween(p, t, x - big, x);
  return past.total / total;
}

/** the stretches of the medium that hold energy at time t (the sloped parts), as [x1, x2] intervals */
export function energyRegions(p: Pulse, t: number, xMin: number, xMax: number): [number, number][] {
  const out: [number, number][] = [];
  for (const e of energyPieces(p, t, xMin, xMax)) {
    if (Math.abs(e.slope) < 1e-12) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last[1] - e.x1) < 1e-9) last[1] = e.x2;
    else out.push([e.x1, e.x2]);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// 3. a longitudinal pulse on a spring

/** where the coil whose rest position is x is at time t */
export const coilPosition = (p: Pulse, x: number, t: number) => x + displacement(p, x, t);

/** how far apart neighbouring coils are, as a multiple of their rest spacing: < 1 compression, > 1 rarefaction */
export const spacingRatio = (p: Pulse, x: number, t: number) => 1 + slopeHere(p, x, t);

export type Density = 'compression' | 'rarefaction';

/** the compressions and rarefactions at time t, in rest positions [x1, x2] */
export function densityRegions(p: Pulse, t: number, xMin: number, xMax: number): { kind: Density; x1: number; x2: number }[] {
  const out: { kind: Density; x1: number; x2: number }[] = [];
  for (const e of energyPieces(p, t, xMin, xMax)) {
    if (Math.abs(e.slope) < 1e-12) continue;
    const kind: Density = e.slope < 0 ? 'compression' : 'rarefaction';
    const last = out[out.length - 1];
    if (last && last.kind === kind && Math.abs(last.x2 - e.x1) < 1e-9) last.x2 = e.x2;
    else out.push({ kind, x1: e.x1, x2: e.x2 });
  }
  return out;
}
