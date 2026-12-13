const rad = Math.PI / 180;
export const sin = (a: number) => Math.sin(a * rad);
export const cos = (a: number) => Math.cos(a * rad);
export const tan = (a: number) => Math.tan(a * rad);
export const critical = (from: number, to: number) =>
  from > to ? Math.asin(to / from) / rad : null;

/** Angles measured from the normal, in degrees. null means no transmitted ray. */
export function refract(i: number, from: number, to: number) {
  if (!(from > 0 && to > 0 && i >= 0 && i <= 90)) throw new RangeError('Invalid ray');
  const s = from * sin(i) / to;
  if (s > 1 + 1e-12) return null;
  return s >= 1 - 1e-12 ? 90 : Math.asin(s) / rad;
}

/** Intersection of two symmetric back projections, including the paraxial limit. */
export function apparent(depth: number, n: number, i: number) {
  const r = refract(i, n, 1);
  if (r === null || r === 90) return null;
  return i === 0 ? depth/n : depth*tan(i)/tan(r);
}

/** Ray through both faces of a prism with apex angle 50 degrees. */
export function prism(i: number, n: number) {
  const first = refract(i, 1, n);
  if (first === null || first > 50) return null;
  const out = refract(50-first, n, 1);
  return out === null ? null : { inside: 25-first, exit: out-25, deviation: i+out-50 };
}
