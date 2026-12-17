/**
 * The two graphs of a pulse (lesson 6.2), built on the moving pulse of ./pulse.
 *
 *  - the displacement–position graph (a snapshot): y against x at one time t, from `snapshot`;
 *  - the displacement–time graph of one point P: y against t at one place x_P, from `historyAt`.
 *
 * Each vertex of the shape (u, y) reaches P at the time t = (x_P − x0 − u)/(dir·v): the vertex furthest
 * along the direction of travel (the front) arrives first, so the time graph is the shape mirrored, with
 * every length ℓ turned into a time ℓ/v. The reverse conversion, from the time graph of P and the speed back
 * to the rope at a time t, puts the vertex that passed P at t_i at x = x_P + dir·v·(t − t_i).
 *
 * For the link back to lesson 2.2: the position–time graph of the pulse's edges is two straight lines.
 */

import { extent, type Pulse, type Shape, type Vertex, length, pulse, shape } from './pulse';

/** the time each vertex of the shape passes the point x, in the order of the shape's vertices */
export const vertexTimes = (p: Pulse, x: number): number[] => p.shape.vertices.map(([u]) => (x - p.x0 - u) / (p.dir * p.v));

/** how long the pulse takes to pass a point: Δt = ℓ/v */
export const passDuration = (p: Pulse): number => length(p.shape) / p.v;

/** where the front edge and the back edge are at time t (each moves on a straight line in an x–t graph) */
export function edgesAt(p: Pulse, t: number): { front: number; back: number } {
  const [a, b] = extent(p.shape);
  const shift = p.x0 + p.dir * p.v * t;
  return p.dir === 1 ? { front: b + shift, back: a + shift } : { front: a + shift, back: b + shift };
}

/**
 * The rope at time t from the displacement–time graph of the point xP (its vertices (t_i, y_i)) and the speed:
 * the part that passed P at t_i is now dir·v·(t − t_i) further along. Returns the vertices (x, y), x ascending.
 */
export function snapshotFromHistory(history: readonly Vertex[], xP: number, v: number, dir: 1 | -1, t: number): Vertex[] {
  return history.map(([ti, y]) => [xP + dir * v * (t - ti), y] as const).sort((m, n) => m[0] - n[0]);
}

/** the moving pulse whose displacement–time graph at xP is `history` (x0 = 0) */
export function pulseFromHistory(history: readonly Vertex[], xP: number, v: number, dir: 1 | -1): Pulse {
  const verts = history.map(([ti, y]) => [xP - dir * v * ti, y] as const).sort((m, n) => m[0] - n[0]);
  return pulse(shape(verts), 0, v, dir);
}

/** the shapes of the lesson's figures, in cm, u = 0 at the left edge */
export const SHAPES: Record<'tri' | 'trap' | 'step', Shape> = {
  // a triangle: a long gentle side (3 cm) on the left, a short steep side (1 cm) on the right, 3 cm high
  tri: shape([
    [0, 0],
    [3, 3],
    [4, 0],
  ]),
  // a trapezoid: rises over 2 cm to 2 cm, flat for 2 cm, falls over 1 cm
  trap: shape([
    [0, 0],
    [2, 2],
    [4, 2],
    [5, 0],
  ]),
  // a "step": a low shelf 1 cm high, then a peak 3 cm high, then straight down over 1 cm
  step: shape([
    [0, 0],
    [1, 1],
    [3, 1],
    [4, 3],
    [5, 0],
  ]),
};
