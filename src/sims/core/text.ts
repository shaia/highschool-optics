/** Text helpers for canvas figures: Hebrew labels in an LTR canvas and signed numbers. */

import { sci } from './format';
import type { Palette } from './canvas';

/** U+2212, the minus sign used everywhere a signed quantity is printed */
export const MINUS = '−';

/** A signed number with an explicit sign: +3, −2, 0. */
export function signed(x: number, sig = 3): string {
  if (Math.abs(x) < 1e-9) return '0';
  return `${x > 0 ? '+' : MINUS}${sci(Math.abs(x), sig)}`;
}

/** A number with a minus sign (U+2212) but no plus sign. */
export const plain = (x: number, sig = 3): string => (Math.abs(x) < 1e-9 ? '0' : sci(x, sig).replace('-', MINUS));

export interface TextStyle {
  size?: number;
  weight?: number;
  color: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  italic?: boolean;
  /** draw with the UI font (default) or the handwriting font */
  hand?: boolean;
  /** a backing colour behind the text (e.g. the paper), so a label over a grid or a curve stays readable */
  bg?: string;
}

/**
 * Draw a label in the figure's font. `rtl` (default true) sets the base direction to right-to-left, so a
 * Hebrew phrase that contains a Latin letter ("מבט מ-A") keeps its reading order. Pure physics
 * symbols and numbers pass `rtl: false`.
 */
export function label(ctx: CanvasRenderingContext2D, p: Palette, text: string, x: number, y: number, s: TextStyle, rtl = true) {
  ctx.save();
  ctx.font = `${s.italic ? 'italic ' : ''}${s.weight ?? 600} ${s.size ?? 13}px ${s.hand ? p.fontHand : p.fontUi}`;
  ctx.fillStyle = s.color;
  ctx.textAlign = s.align ?? 'center';
  ctx.textBaseline = s.baseline ?? 'middle';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  const shown = rtl ? bidi(text) : text;
  if (s.bg) {
    const m = ctx.measureText(shown);
    const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const h = (s.size ?? 13) + 4;
    // the text's box from its measured extents: x − left … x + right, centred on the line around y
    const top = ctx.textBaseline === 'middle' ? y - h / 2 : ctx.textBaseline === 'top' ? y - 2 : y - h + 4;
    const fill = ctx.fillStyle;
    ctx.fillStyle = s.bg;
    ctx.globalAlpha = 0.88;
    ctx.fillRect(x - m.actualBoundingBoxLeft - 3, top, w + 6, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = fill;
  }
  ctx.fillText(shown, x, y);
  ctx.restore();
}

/**
 * Wrap a Latin/math run ("f = −10") in a left-to-right isolate (U+2066 … U+2069), so inside a Hebrew
 * canvas label a leading minus or plus stays in front of its number instead of jumping to the end ("10−").
 */
export const ltr = (s: string) => `⁦${s}⁩`;

/**
 * A run of Latin or math text inside a Hebrew label: letters (Latin and Greek), digits, sub- and superscripts,
 * primes, degree and percent signs and the operators of a short formula, possibly signed. "d = 170 m", "−2 cm",
 * "3·10⁸ m/s", "Δt = 5.9 s", "−30°", "2F". Brackets and colons stay outside, so they keep their right-to-left
 * mirroring.
 */
const LATIN_RUN =
  /(?:[−+-]\s?)?[A-Za-z0-9\u0370-\u03ff](?:[A-Za-z0-9\u0370-\u03ff₀-₉⁰-⁹⁻¹²³′'°% =·×/+−.,:-]*[A-Za-z0-9\u0370-\u03ff₀-₉⁰-⁹¹²³′'°%])?/g;

/**
 * Isolate every Latin/math run of a Hebrew string, so the bidi algorithm keeps it in reading order: without it
 * "במרחק 1 m" shows as "במרחק m 1" and "הלוך: d = 170 m" as "170 m = d :הלוך". Strings with no Hebrew come
 * back unchanged. `label` applies it to every right-to-left label; use it on strings that go into the DOM
 * (task lists, toggles, hints) as well. Runs already wrapped with `ltr` are left as they are.
 */
export function bidi(s: string): string {
  if (!/[\u05d0-\u05ea]/.test(s)) return s;
  // unwrap isolates that hold nothing but a Latin run, so "d = ⁦170 m⁩" becomes one run; keep the others
  s = s.replace(/\u2066([^\u2069]*)\u2069/g, (all, inner: string) => (new RegExp(`^${LATIN_RUN.source}$`).test(inner) ? inner : all));
  // split on the isolates that are left and only touch the parts outside them
  return s
    .split(/(\u2066[^\u2069]*\u2069)/)
    .map((part) => (part.startsWith('\u2066') ? part : part.replace(LATIN_RUN, (m) => ltr(m))))
    .join('');
}
