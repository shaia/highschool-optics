/**
 * Ray diagrams of lesson 5.2, on top of the ideal thin lens of ./lens:
 *
 *  - a fan of rays from one object point through the lens (not only the three special rays: every ray
 *    that passes the lens goes through the image point);
 *  - a card that covers part of a round lens, from the top or from the bottom: which stretch of the lens
 *    plane stays open in the drawing plane, and which fraction of the lens AREA stays open (the brightness
 *    of the image, relative to the uncovered lens);
 *  - a screen behind the lens: the spot that the light of one object point makes on it (a point only at
 *    the image distance), and where a ray through any point of the round lens lands on the screen, which
 *    is what the screen view of the figure is drawn from.
 *
 * Geometry as in ./lens: the lens is the plane x = lens.x, the axis y = 0, light toward +x. For the
 * screen view the lens is a disc of radius lens.half; an aperture point (ax, ay) has ay in the drawing
 * plane and ax across it, and the object point lies in the drawing plane.
 */

import { traceThinLens, type LensRay, type ThinLens } from './lens';
import type { Vec2 } from './vec';

/** A card over part of the lens: from the top or the bottom edge, `depth` the covered share of the diameter (0–1). */
export interface Cover {
  side: 'top' | 'bottom';
  depth: number;
}

export const NO_COVER: Cover = { side: 'top', depth: 0 };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** The open stretch [lo, hi] of the lens plane in the drawing plane; null when the card covers it all. */
export function openSpan(lens: ThinLens, cover: Cover = NO_COVER): [number, number] | null {
  const d = clamp01(cover.depth) * 2 * lens.half;
  if (d >= 2 * lens.half) return null;
  return cover.side === 'top' ? [-lens.half, lens.half - d] : [-lens.half + d, lens.half];
}

/**
 * The fraction of a round lens's area that the card leaves open: one minus a circular segment of
 * height depth·2R. Half the diameter covered leaves exactly half the area.
 */
export function openArea(cover: Cover = NO_COVER): number {
  const h = clamp01(cover.depth) * 2; // segment height in units of the radius
  if (h <= 0) return 1;
  if (h >= 2) return 0;
  const segment = Math.acos(1 - h) - (1 - h) * Math.sqrt(2 * h - h * h);
  return 1 - segment / Math.PI;
}

/** Is height y on the lens plane within the open stretch? */
export function isOpen(lens: ThinLens, y: number, cover: Cover = NO_COVER): boolean {
  const span = openSpan(lens, cover);
  return span !== null && y >= span[0] - 1e-12 && y <= span[1] + 1e-12;
}

export interface FanRay {
  ray: LensRay;
  /** passes through the open part of the lens; otherwise it stops at the lens plane (the card or the rim) */
  open: boolean;
}

/**
 * n rays from object point P to n heights spread evenly over the whole lens, rim to rim (n ≥ 2).
 * Each is traced through the lens; the ones that meet the card are marked closed.
 */
export function fan(lens: ThinLens, P: Vec2, n: number, cover: Cover = NO_COVER): FanRay[] {
  const out: FanRay[] = [];
  const k = Math.max(2, Math.round(n));
  for (let i = 0; i < k; i++) {
    const y = lens.half - (2 * lens.half * i) / (k - 1);
    const slope = (y - P[1]) / (lens.x - P[0]);
    const ray = traceThinLens({ ...lens, half: Infinity }, P, slope);
    out.push({ ray, open: isOpen(lens, y, cover) });
  }
  return out;
}

/** Height at which the ray from P through lens-plane height y meets a screen at xs (in the drawing plane). */
export function landing(lens: ThinLens, P: Vec2, y: number, xs: number): number {
  const slopeIn = (y - P[1]) / (lens.x - P[0]);
  return y + (xs - lens.x) * (slopeIn - y / lens.f);
}

/**
 * The light of object point P on a screen at xs > lens.x, in the drawing plane: the stretch [lo, hi] that
 * the rays through the open part of the lens cover. Zero width only at the image distance. Null when the
 * card covers the whole lens.
 */
export function spot(lens: ThinLens, P: Vec2, xs: number, cover: Cover = NO_COVER): { lo: number; hi: number; width: number } | null {
  const span = openSpan(lens, cover);
  if (!span) return null;
  // the landing height is linear in the height on the lens, so the ends of the open stretch are the ends of the spot
  const a = landing(lens, P, span[0], xs);
  const b = landing(lens, P, span[1], xs);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return { lo, hi, width: hi - lo };
}

/**
 * Where the ray from object point P through aperture point (ax, ay) of the round lens lands on a screen
 * at xs: [across, up]. P is in the drawing plane, or `across` out of it (the wings of an arrowhead). The
 * thin-lens rule acts on each coordinate separately.
 */
export function screenHit(lens: ThinLens, P: Vec2, a: Vec2, xs: number, across = 0): Vec2 {
  const u = lens.x - P[0];
  const d = xs - lens.x;
  const side = a[0] + d * ((a[0] - across) / u - a[0] / lens.f);
  const up = a[1] + d * ((a[1] - P[1]) / u - a[1] / lens.f);
  return [side, up];
}

/**
 * n points spread evenly over the unit disc (a sunflower pattern, deterministic), scaled to radius r,
 * keeping only those the card leaves open. Their count follows the open area.
 */
export function apertureSamples(n: number, r: number, cover: Cover = NO_COVER): Vec2[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const edge = 1 - 2 * clamp01(cover.depth); // open: y ≤ edge (top card) or y ≥ −edge (bottom card), unit disc
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const rho = Math.sqrt((i + 0.5) / n);
    const th = i * golden;
    const x = rho * Math.cos(th);
    const y = rho * Math.sin(th);
    const open = cover.depth <= 0 || (cover.side === 'top' ? y <= edge : y >= -edge);
    if (open) pts.push([x * r, y * r]);
  }
  return pts;
}
