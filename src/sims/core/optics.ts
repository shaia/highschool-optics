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

/* ------------------------------------------------------------ lenses (chapter 5) */

/**
 * A thin lens at screen x from yTop to yBot. `glass` draws the outline of a real biconvex or
 * biconcave lens with a glass tint; otherwise the textbook symbol: a line with outward arrowheads for
 * a converging lens and inward ones (a "V" at each end) for a diverging lens.
 */
export function lensGlyph(
  ctx: CanvasRenderingContext2D,
  p: Palette,
  x: number,
  yTop: number,
  yBot: number,
  converging: boolean,
  o: { glass?: boolean; focused?: boolean } = {},
) {
  const h = yBot - yTop;
  ctx.save();
  ctx.lineWidth = o.focused ? 3 : 1.8;
  ctx.strokeStyle = o.focused ? p.accent : p.ink2;
  if (o.glass) {
    const bulge = Math.min(18, h * 0.09);
    ctx.fillStyle = p.glassFill;
    ctx.beginPath();
    if (converging) {
      ctx.moveTo(x, yTop);
      ctx.quadraticCurveTo(x + 2 * bulge, (yTop + yBot) / 2, x, yBot);
      ctx.quadraticCurveTo(x - 2 * bulge, (yTop + yBot) / 2, x, yTop);
    } else {
      const e = bulge * 0.9;
      ctx.moveTo(x - e, yTop);
      ctx.lineTo(x + e, yTop);
      ctx.quadraticCurveTo(x - e * 0.6, (yTop + yBot) / 2, x + e, yBot);
      ctx.lineTo(x - e, yBot);
      ctx.quadraticCurveTo(x + e * 0.6, (yTop + yBot) / 2, x - e, yTop);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x, yTop);
  ctx.lineTo(x, yBot);
  ctx.stroke();
  const a = 9;
  const tip = (y: number, dir: 1 | -1) => {
    // dir = −1: arrowhead pointing up (away from the lens body at the top end)
    ctx.beginPath();
    ctx.moveTo(x - a, y - dir * a);
    ctx.lineTo(x, y);
    ctx.lineTo(x + a, y - dir * a);
    ctx.stroke();
  };
  if (converging) {
    tip(yTop, -1);
    tip(yBot, 1);
  } else {
    tip(yTop, 1);
    tip(yBot, -1);
  }
  ctx.restore();
}

/** The optical axis: a thin dash-dot line across the figure at screen y. */
export function opticalAxis(ctx: CanvasRenderingContext2D, p: Palette, y: number, x0: number, x1: number) {
  ctx.save();
  ctx.strokeStyle = p.ink3;
  ctx.lineWidth = 1.1;
  ctx.setLineDash([14, 4, 2, 4]);
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.stroke();
  ctx.restore();
}

/** A marked point on the axis (a focal point F, F′ or 2F): a short tick, a dot, and a Latin label below. */
export function axisMark(ctx: CanvasRenderingContext2D, p: Palette, x: number, y: number, text: string, color = p.ink) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x, y - 7);
  ctx.lineTo(x, y + 7);
  ctx.stroke();
  ctx.restore();
  label(ctx, p, text, x, y + 18, { color, size: 13, weight: 700 }, false);
}

/**
 * An upright arrow from base (on the axis) to tip: the object (solid ink), a real image (solid
 * accent), or a virtual image (dashed accent, hollow head), so real and virtual differ by more than colour.
 */
export function objectArrow(ctx: CanvasRenderingContext2D, p: Palette, base: Pt, tip: Pt, kind: 'object' | 'real' | 'virtual', focused = false) {
  const color = kind === 'object' ? p.ink : p.accent;
  const dx = tip[0] - base[0];
  const dy = tip[1] - base[1];
  const L = Math.hypot(dx, dy);
  if (L < 1) return;
  const ux = dx / L;
  const uy = dy / L;
  const head = Math.min(12, L * 0.5);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = focused ? 4 : 3;
  ctx.lineCap = 'round';
  if (kind === 'virtual') ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(base[0], base[1]);
  ctx.lineTo(tip[0] - ux * head * 0.7, tip[1] - uy * head * 0.7);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tip[0], tip[1]);
  ctx.lineTo(tip[0] - ux * head - uy * head * 0.5, tip[1] - uy * head + ux * head * 0.5);
  ctx.lineTo(tip[0] - ux * head + uy * head * 0.5, tip[1] - uy * head - ux * head * 0.5);
  ctx.closePath();
  if (kind === 'virtual') ctx.stroke();
  else ctx.fill();
  ctx.restore();
}

// ── plane mirrors (chapter 3) ────────────────────────────────────────────────────────────────

/**
 * A plane mirror from a to b (screen px): a solid silvered line, hatched on its back. The front
 * (reflecting) face is toward screen-normal (nx, ny): pass the world front normal with its y flipped,
 * because screen y points down. `focused` thickens it in the accent colour (dragged or keyboard-selected).
 */
export function mirrorGlyph(ctx: CanvasRenderingContext2D, p: Palette, a: Pt, b: Pt, nx: number, ny: number, focused = false) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy);
  if (L < 1) return;
  const ux = dx / L;
  const uy = dy / L;
  ctx.save();
  // hatches on the back: short slanted strokes behind the face, every 9 px
  ctx.strokeStyle = p.ink3;
  ctx.lineWidth = 1.2;
  const back = 9;
  ctx.beginPath();
  for (let s = 4; s < L; s += 9) {
    const x = a[0] + ux * s;
    const y = a[1] + uy * s;
    ctx.moveTo(x, y);
    ctx.lineTo(x - nx * back - ux * 6, y - ny * back - uy * 6);
  }
  ctx.stroke();
  ctx.strokeStyle = focused ? p.accent : p.ink;
  ctx.lineWidth = focused ? 4.5 : 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
  ctx.restore();
}

/** An eye drawn as an almond with an iris, looking along screen angle `dir` (rad, 0 = right). */
export function eyeGlyph(ctx: CanvasRenderingContext2D, p: Palette, at: Pt, dir: number, focused = false) {
  ctx.save();
  ctx.translate(at[0], at[1]);
  ctx.rotate(dir);
  ctx.beginPath();
  ctx.moveTo(-18, 0);
  ctx.quadraticCurveTo(0, -14, 18, 0);
  ctx.quadraticCurveTo(0, 14, -18, 0);
  ctx.closePath();
  ctx.fillStyle = p.paper;
  ctx.fill();
  ctx.strokeStyle = focused ? p.accent : p.ink;
  ctx.lineWidth = focused ? 2.6 : 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(6, 0, 6, 0, Math.PI * 2);
  ctx.fillStyle = p.ink2;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(7, 0, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = p.ink;
  ctx.fill();
  ctx.restore();
}

/**
 * A point object (filled dot) or its image (hollow dashed ring), with an optional Latin label offset
 * below-left so it stays clear of rays that leave the point toward the mirror.
 */
export function pointMark(ctx: CanvasRenderingContext2D, p: Palette, at: Pt, kind: 'object' | 'image', text?: string, focused = false) {
  ctx.save();
  if (kind === 'object') {
    ctx.fillStyle = focused ? p.accent : p.ink;
    ctx.beginPath();
    ctx.arc(at[0], at[1], focused ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(at[0], at[1], 6, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  if (text) label(ctx, p, text, at[0] - 12, at[1] + 18, { color: kind === 'object' ? p.ink : p.accent, size: 13, weight: 700 }, false);
}

// ── light sources, screens and opaque bodies (chapter 1) ─────────────────────────────────────

/**
 * A light source. A point source is a small filled disc with short radiating strokes; an extended
 * source (from a to b, screen px) is a thick glowing bar with the same strokes along it. Both are in
 * the `ray` colour, so a source reads as "where the rays start".
 */
export function lampGlyph(ctx: CanvasRenderingContext2D, p: Palette, a: Pt, b: Pt | null = null, focused = false) {
  ctx.save();
  const glow = (x: number, y: number) => {
    ctx.strokeStyle = withAlpha(p.ray, 0.55);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const t = (k * Math.PI) / 4;
      ctx.moveTo(x + Math.cos(t) * 9, y + Math.sin(t) * 9);
      ctx.lineTo(x + Math.cos(t) * 14, y + Math.sin(t) * 14);
    }
    ctx.stroke();
  };
  if (!b) {
    glow(a[0], a[1]);
    ctx.fillStyle = p.ray;
    ctx.beginPath();
    ctx.arc(a[0], a[1], focused ? 7.5 : 6, 0, Math.PI * 2);
    ctx.fill();
    if (focused) {
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0; s <= L; s += 14) glow(a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L);
    ctx.strokeStyle = focused ? p.accent : p.ray;
    ctx.lineWidth = focused ? 9 : 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  ctx.restore();
}

/** A screen from a to b (screen px): a thick light-grey bar with an ink edge. */
export function screenGlyph(ctx: CanvasRenderingContext2D, p: Palette, a: Pt, b: Pt, focused = false) {
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.strokeStyle = focused ? p.accent : p.ink2;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
  ctx.strokeStyle = p.paper2;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

/**
 * An opaque body: a polygon filled solid in ink, so it reads as "light does not pass" without colour.
 * `focused` outlines it in the accent colour.
 */
export function opaqueBody(ctx: CanvasRenderingContext2D, p: Palette, pts: readonly Pt[], focused = false) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (const q of pts.slice(1)) ctx.lineTo(q[0], q[1]);
  ctx.closePath();
  ctx.fillStyle = p.ink2;
  ctx.fill();
  ctx.strokeStyle = focused ? p.accent : p.ink;
  ctx.lineWidth = focused ? 3 : 1.5;
  ctx.stroke();
  ctx.restore();
}
