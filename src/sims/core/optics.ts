/**
 * Drawing helpers shared by the optics figures, so every chapter draws light the same way:
 *
 *  - a ray is a straight line with direction chevrons (never colour-only), its opacity and width
 *    following the power it carries;
 *  - incident light is `ray`, reflected light `rayRefl`, refracted light `rayTrans`;
 *  - the normal is a dashed line in `normal`; angles are measured from it and marked with an arc;
 *  - media are flat tints: `water`, `glassFill`, or a tint proportional to the index.
 *
 * Inputs are screen coordinates (CSS px). Convert world points with toScreen from ./canvas first.
 */

import type { Palette } from './canvas';
import { chevron, withAlpha } from './ink';
import { label } from './text';

export type Pt = readonly [number, number];

export interface RayStyle {
  color: string;
  /** 0–1: the fraction of the source power on this ray; sets opacity and width */
  power?: number;
  /** base width at full power */
  width?: number;
  /** spacing between direction chevrons in px; 0 for none */
  every?: number;
  dash?: number[];
}

/** A ray from a to b with direction chevrons every `every` px (and at least one at the middle). */
export function ray(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, s: RayStyle) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy);
  if (L < 1) return;
  const power = Math.max(0, Math.min(1, s.power ?? 1));
  // never fully invisible: a 4% reflection must still be seen, faintly
  const alpha = 0.25 + 0.75 * Math.sqrt(power);
  const w = (s.width ?? 2.6) * (0.55 + 0.45 * Math.sqrt(power));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = s.color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  if (s.dash) ctx.setLineDash(s.dash);
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
  ctx.restore();
  const every = s.every ?? 90;
  if (every <= 0) return;
  const ux = dx / L;
  const uy = dy / L;
  const n = Math.max(1, Math.floor(L / every));
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    chevron(ctx, a[0] + dx * t, a[1] + dy * t, ux, uy, 6 + w, s.color);
  }
  ctx.restore();
}

/** The extension of a ray backward or forward, as the dotted construction line of a virtual image. */
export function extension(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([2, 5]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
  ctx.restore();
}

/** The normal through point c along unit (ux, uy), `len` px each way. */
export function normalLine(ctx: CanvasRenderingContext2D, p: Palette, c: Pt, ux: number, uy: number, len: number) {
  ctx.save();
  ctx.strokeStyle = p.normal;
  ctx.lineWidth = 1.3;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(c[0] - ux * len, c[1] - uy * len);
  ctx.lineTo(c[0] + ux * len, c[1] + uy * len);
  ctx.stroke();
  ctx.restore();
}

/**
 * An angle arc at c between two screen directions a1 and a2 (radians, canvas convention: y down),
 * going the short way, with an optional label just outside the arc.
 */
export function angleArc(
  ctx: CanvasRenderingContext2D,
  p: Palette,
  c: Pt,
  a1: number,
  a2: number,
  r: number,
  color: string,
  text?: string,
) {
  let d = a2 - a1;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  if (Math.abs(d) < 1e-3) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(c[0], c[1], r, a1, a1 + d, d < 0);
  ctx.stroke();
  ctx.restore();
  if (text) {
    const mid = a1 + d / 2;
    label(ctx, p, text, c[0] + Math.cos(mid) * (r + 16), c[1] + Math.sin(mid) * (r + 16), { color, size: 13, weight: 700 }, false);
  }
}

/** Fill a polygon (screen points) as a transparent medium, with a thin edge. */
export function medium(ctx: CanvasRenderingContext2D, pts: readonly Pt[], fill: string, edge: string) {
  if (pts.length < 3) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

/**
 * A tint for a medium of index n: clear at n = 1, deepening with the index, so a denser medium
 * looks "thicker" whatever its name. `base` is a token colour such as p.water or p.glassFill.
 */
export function indexTint(base: string, n: number): string {
  const t = Math.max(0, Math.min(1, (n - 1) / 1.5));
  return withAlpha(base, 0.06 + 0.5 * t);
}

/** A small laser body at `at`, pointing along angle `dir` (screen radians): the source of a ray. */
export function laser(ctx: CanvasRenderingContext2D, p: Palette, at: Pt, dir: number, focused = false) {
  ctx.save();
  ctx.translate(at[0], at[1]);
  ctx.rotate(dir);
  ctx.fillStyle = p.ink;
  ctx.strokeStyle = focused ? p.accent : p.ink2;
  ctx.lineWidth = focused ? 3 : 1.4;
  ctx.beginPath();
  ctx.roundRect(-34, -8, 34, 16, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = p.ray;
  ctx.beginPath();
  ctx.arc(-2, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
