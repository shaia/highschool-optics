/**
 * Drawing helpers for one-dimensional media (chapter 6 onwards), so every pulse and wave figure looks the same:
 *
 *  - the medium is drawn on a squared grid, as in Bagrut figures, so students can count squares;
 *  - the rope is a thick ink line through exact vertices (from `snapshot` in ~/physics/pulse), optionally with
 *    beads that show particles moving only up and down;
 *  - a pulse's direction of travel is an arrow above it; a particle's velocity is a short vertical arrow in
 *    `force`, labelled, never colour-only;
 *  - a second pulse drawn for comparison (the separate pulses before superposition, the reflected part) is
 *    dashed.
 *
 * World units are whatever the figure uses (cm or m); `RopeFrame` maps them to CSS px. Labels are drawn with
 * `label` from ./text, which keeps Latin runs in Hebrew labels in reading order.
 */

import type { Palette } from './canvas';
import { arrow, withAlpha } from './ink';
import { label } from './text';

export type Vertex = readonly [number, number];

/** a rectangle of the canvas showing world x in [x0, x1] and y in [y0, y1] */
export interface RopeFrame {
  /** CSS px box */
  left: number;
  top: number;
  width: number;
  height: number;
  /** world window */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** world → screen */
export const toPx = (f: RopeFrame, x: number, y: number): [number, number] => [
  f.left + ((x - f.x0) / (f.x1 - f.x0)) * f.width,
  f.top + ((f.y1 - y) / (f.y1 - f.y0)) * f.height,
];

/** screen → world (for dragging) */
export const fromPx = (f: RopeFrame, px: number, py: number): [number, number] => [
  f.x0 + ((px - f.left) / f.width) * (f.x1 - f.x0),
  f.y1 - ((py - f.top) / f.height) * (f.y1 - f.y0),
];

/**
 * A frame whose x and y scales are equal (one grid square is a square), fitted in the box and centred
 * vertically on y = 0. `yHalf` is the smallest half-height in world units that must show.
 */
export function squareFrame(box: { left: number; top: number; width: number; height: number }, x0: number, x1: number, yHalf: number): RopeFrame {
  const s = box.width / (x1 - x0);
  const half = Math.max(yHalf, box.height / s / 2);
  const height = Math.min(box.height, 2 * half * s);
  return { left: box.left, top: box.top + (box.height - height) / 2, width: box.width, height, x0, x1, y0: -half, y1: half };
}

/** The squared grid: thin lines every `step` world units, the rest line y = 0 a little darker. */
export function grid(ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, step: number) {
  ctx.save();
  ctx.strokeStyle = withAlpha(p.rule, 0.9);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.ceil(f.x0 / step) * step; x <= f.x1 + 1e-9; x += step) {
    const [px] = toPx(f, x, 0);
    ctx.moveTo(Math.round(px) + 0.5, f.top);
    ctx.lineTo(Math.round(px) + 0.5, f.top + f.height);
  }
  for (let y = Math.ceil(f.y0 / step) * step; y <= f.y1 + 1e-9; y += step) {
    const [, py] = toPx(f, 0, y);
    ctx.moveTo(f.left, Math.round(py) + 0.5);
    ctx.lineTo(f.left + f.width, Math.round(py) + 0.5);
  }
  ctx.stroke();
  const [, y0] = toPx(f, 0, 0);
  ctx.strokeStyle = withAlpha(p.ink3, 0.8);
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(f.left, y0);
  ctx.lineTo(f.left + f.width, y0);
  ctx.stroke();
  ctx.restore();
}

export interface RopeStyle {
  color?: string;
  width?: number;
  dash?: number[];
  alpha?: number;
}

/** The medium through exact vertices (x, y) in world units. */
export function rope(ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, pts: readonly Vertex[], s: RopeStyle = {}) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.globalAlpha = s.alpha ?? 1;
  ctx.strokeStyle = s.color ?? p.ink;
  ctx.lineWidth = s.width ?? 3;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (s.dash) ctx.setLineDash(s.dash);
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    const [px, py] = toPx(f, x, y);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.restore();
}

/** Beads on the rope at the given x positions; `marked` ones are larger and in the accent colour, with a ring. */
export function beads(
  ctx: CanvasRenderingContext2D,
  p: Palette,
  f: RopeFrame,
  xs: readonly number[],
  y: (x: number) => number,
  marked: readonly number[] = [],
) {
  ctx.save();
  for (const x of xs) {
    const [px, py] = toPx(f, x, y(x));
    const m = marked.some((mx) => Math.abs(mx - x) < 1e-9);
    ctx.fillStyle = m ? p.accent : p.ink2;
    ctx.beginPath();
    ctx.arc(px, py, m ? 6 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    if (m) {
      ctx.strokeStyle = p.paper;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** An arrow over a pulse showing where it travels: from x to x + dir·len (world), at height y (world). */
export function travelArrow(ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, x: number, y: number, dir: 1 | -1, len: number, text?: string) {
  const [ax, ay] = toPx(f, x, y);
  const [bx] = toPx(f, x + dir * len, y);
  arrow(ctx, ax, ay, bx, ay, { color: p.ink2, width: 2, head: 9 });
  if (text) label(ctx, p, text, (ax + bx) / 2, ay - 11, { color: p.ink2, size: 12, weight: 700, bg: p.paper });
}

/**
 * A particle's velocity: a vertical arrow from the particle, `pxPerUnit` CSS px per unit of speed, in `force`,
 * with an optional label beside it. Zero velocity draws a small ring instead, so "at rest" is visible.
 */
export function velocityArrow(
  ctx: CanvasRenderingContext2D,
  p: Palette,
  f: RopeFrame,
  x: number,
  y: number,
  vy: number,
  pxPerUnit: number,
  text?: string,
) {
  const [px, py] = toPx(f, x, y);
  ctx.save();
  if (Math.abs(vy * pxPerUnit) < 2) {
    ctx.strokeStyle = p.force;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, 9, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    arrow(ctx, px, py, px, py - vy * pxPerUnit, { color: p.force, width: 2.6, head: 10 });
  }
  ctx.restore();
  if (text) label(ctx, p, text, px + 10, py - (vy * pxPerUnit) / 2, { color: p.force, size: 12, weight: 700, align: 'left' });
}

/** A wall the rope is tied to (fixed end) at world x, drawn as a hatched block. */
export function fixedEnd(ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, x: number, side: 1 | -1 = 1) {
  const [px] = toPx(f, x, 0);
  ctx.save();
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(px, f.top + 6);
  ctx.lineTo(px, f.top + f.height - 6);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let y = f.top + 10; y < f.top + f.height - 6; y += 9) {
    ctx.moveTo(px, y);
    ctx.lineTo(px + side * 8, y - 8);
  }
  ctx.stroke();
  ctx.restore();
}

/** A free end: a ring on a smooth vertical pole at world x; the ring sits at the rope's height `y` there. */
export function freeEnd(ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, x: number, y: number) {
  const [px, py] = toPx(f, x, y);
  ctx.save();
  ctx.strokeStyle = p.ink3;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(px, f.top + 4);
  ctx.lineTo(px, f.top + f.height - 4);
  ctx.stroke();
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(px, py, 5, 8, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
