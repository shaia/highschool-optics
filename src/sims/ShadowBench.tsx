/**
 * The shadow bench of lesson 1.4, in cross-section. Units are centimetres; the light runs left to right
 * along the bench, y is the height across it.
 *
 * A lamp (a point, or an extended source of width S), an opaque card of height h and a screen stand on the
 * bench; the student drags each of them along it (or selects one with Enter and moves it with the arrows).
 * The rays that graze the edges of the card are drawn: from a point source two of them, which bound a sharp
 * shadow of size h·L/a; from an extended source four, from both edges of the source: the two that cross over
 * bound the partial shadow, the two that do not bound the full shadow (which ends at umbraEnd when the source
 * is wider than the card). The screen itself is drawn as a brightness strip: each pixel row is shaded by the
 * fraction of the source seen from there (physics/light-basics visibleFraction), and brackets beside it name
 * the full and the partial shadow, so the regions never rely on colour alone. `probe` puts a point on the
 * screen with sight lines back to both edges of the source and reads out how much of the lamp it sees.
 * `fan` adds a spray of rays from the lamp, stopped by the card, to show that a shadow is only where light
 * does not arrive; `tri` shades the two similar triangles of the point-source shadow.
 *
 * Steps drive it with { mode, S, xs, xo, xL, h, fan, tri, probe } (probe: a height on the screen, or false).
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { extendedShadow, penumbraWidth, pointShadow, shadowSize, umbraEnd, umbraWidth, visibleFraction, type Interval } from '~/physics/light-basics';
import { edgeBlur } from '~/physics/pinhole-shadow';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { mix, withAlpha } from './core/ink';
import { lampGlyph, opaqueBody, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  double: 'הזיזו את הגוף או את המסך עד שהצל גדול פי 2 מהגוף.',
  same: 'קרבו את המסך אל הגוף. מתי הצל כמעט בגודל הגוף?',
  'no-umbra': 'הרחיקו את המסך מהגוף עד שהצל המלא נעלם.',
  sharp: 'מצאו מצב שבו שולי הצל חדים: הצל החלקי בכל צד צר מ־2 ס"מ.',
  half: 'הפעילו את הנקודה על המסך, ומצאו מקום שממנו רואים בדיוק חצי מהמנורה.',
  bigger: 'הגדילו את המנורה. מה קורה לצל המלא, ומה קורה לצל החלקי?',
};

/** world window [cm] */
const X0 = -14;
const X1 = 226;
const YH = 56;
const OX = (X0 + X1) / 2;
/** the screen spans this height */
const SCREEN = 52;
const CARD = 1.6;

type Mode = 'point' | 'extended';
type Item = 'lamp' | 'obj' | 'screen' | 'probe';

interface State {
  mode: Mode;
  /** width of the extended source [cm] */
  S: number;
  /** positions along the bench [cm] */
  xs: number;
  xo: number;
  xL: number;
  /** card height [cm], centred on the axis */
  h: number;
  fan: boolean;
  tri: boolean;
  /** a point on the screen [cm], or null */
  probe: number | null;
}

export interface ShadowBenchProps {
  id: string;
  mode?: Mode;
  S?: number;
  xs?: number;
  xo?: number;
  xL?: number;
  h?: number;
  fan?: boolean;
  tri?: boolean;
  probe?: number | null;
  /** offer the point/extended switch (default true) */
  pickMode?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r1 = (x: number) => Math.round(x);
const fmt = (x: number, d = 1) => {
  if (!Number.isFinite(x)) return '∞';
  const s = Math.abs(x) < 0.05 ? '0' : x.toFixed(d).replace(/\.0+$/, '');
  return s.replace('-', MINUS);
};

/** keep lamp < card < screen, at least a few centimetres apart */
function arrange(st: State, moved: Item | null = null): State {
  let { xs, xo, xL } = st;
  xs = clamp(r1(xs), 0, 150);
  xo = clamp(r1(xo), 8, 184);
  xL = clamp(r1(xL), 14, 190);
  if (moved === 'lamp') {
    xs = Math.min(xs, xo - 6);
  } else if (moved === 'screen') {
    xL = Math.max(xL, xo + 2);
  } else {
    xo = clamp(xo, xs + 6, xL - 2);
  }
  xs = Math.max(0, Math.min(xs, xo - 6));
  xL = Math.max(xL, xo + 2);
  return {
    ...st,
    xs,
    xo,
    xL,
    S: clamp(Math.round(st.S), 2, 40),
    h: clamp(Math.round(st.h), 4, 30),
    probe: st.probe === null ? null : clamp(Math.round(st.probe), -SCREEN + 1, SCREEN - 1),
  };
}

const initial = (p: ShadowBenchProps): State =>
  arrange({
    mode: p.mode ?? 'point',
    S: p.S ?? 12,
    xs: p.xs ?? 0,
    xo: p.xo ?? 50,
    xL: p.xL ?? 150,
    h: p.h ?? 20,
    fan: p.fan ?? false,
    tri: p.tri ?? false,
    probe: p.probe ?? null,
  });

export default function ShadowBench(props: ShadowBenchProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState<Item | null>(null);
  const drag = useRef<Item | null>(null);
  const start = useRef(initial(props));
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) =>
          arrange({
            mode: st.mode === 'point' || st.mode === 'extended' ? st.mode : prev.mode,
            S: typeof st.S === 'number' ? st.S : prev.S,
            xs: typeof st.xs === 'number' ? st.xs : prev.xs,
            xo: typeof st.xo === 'number' ? st.xo : prev.xo,
            xL: typeof st.xL === 'number' ? st.xL : prev.xL,
            h: typeof st.h === 'number' ? st.h : prev.h,
            fan: typeof st.fan === 'boolean' ? st.fan : prev.fan,
            tri: typeof st.tri === 'boolean' ? st.tri : prev.tri,
            probe: typeof st.probe === 'number' ? st.probe : st.probe === false ? null : prev.probe,
          }),
        );
      }),
    [props.id],
  );

  /* ---- physics (light-basics puts the source at x = 0) */
  const a = s.xo - s.xs;
  const L = s.xL - s.xs;
  const point = s.mode === 'point';
  const src: Interval = point ? [0, 0] : [-s.S / 2, s.S / 2];
  const obj: Interval = [-s.h / 2, s.h / 2];
  const sharpShadow = pointShadow(0, obj, a, L);
  const ext = extendedShadow(src, obj, a, L);
  const hp = shadowSize(s.h, a, L);
  const uw = point ? hp : umbraWidth(s.S, s.h, a, L);
  const pw = point ? hp : penumbraWidth(s.S, s.h, a, L);
  const band = point ? 0 : edgeBlur(s.S, a, L);
  const uEnd = point ? Infinity : umbraEnd(s.S, s.h, a);
  const seen = s.probe === null ? null : visibleFraction(src, obj, a, L, s.probe);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (point && Math.abs(L / a - 2) < 0.02) mark('double');
    if (L / a < 1.1) mark('same');
    if (!point && uw <= 0) mark('no-umbra');
    if (!point && band < 2) mark('sharp');
    if (seen !== null && !point && Math.abs(seen - 0.5) < 0.03) mark('half');
    if (!point && s.S >= start.current.S + 8) mark('bigger');
  }, [s, a, L, uw, band, seen, point, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */
  const viewOf = (v: View): View => ({ ...v, ox: OX, oy: 0, ppm: Math.min(v.w / (X1 - X0), v.h / (2 * YH)) });

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (x: number, y: number): Pt => toScreen(V, x, y);
    const xsrc = s.xs;
    const yAtScreen = (ys: number, yo: number) => ys + ((yo - ys) * L) / a;

    // the bench: a rail under everything
    ctx.save();
    ctx.strokeStyle = p.rule;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const r0 = S(X0 + 2, -YH + 3);
    const r1_ = S(X1 - 2, -YH + 3);
    ctx.moveTo(r0[0], r0[1]);
    ctx.lineTo(r1_[0], r1_[1]);
    ctx.stroke();
    ctx.restore();

    const poly = (pts: Pt[], fill: string) => {
      ctx.save();
      ctx.beginPath();
      pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    };

    // shadow regions behind the card
    if (point) {
      poly([S(s.xo, obj[0]), S(s.xo, obj[1]), S(s.xL, sharpShadow[1]), S(s.xL, sharpShadow[0])], withAlpha(p.ink, 0.16));
    } else {
      const lo = (x: number) => -s.S / 2 + ((obj[0] + s.S / 2) * (x - xsrc)) / a;
      const hi = (x: number) => s.S / 2 + ((obj[1] - s.S / 2) * (x - xsrc)) / a;
      const outLo = (x: number) => s.S / 2 + ((obj[0] - s.S / 2) * (x - xsrc)) / a;
      const outHi = (x: number) => -s.S / 2 + ((obj[1] + s.S / 2) * (x - xsrc)) / a;
      const tipX = Math.min(s.xL, xsrc + uEnd);
      // partial shadow: between the outer edge and the full-shadow edge (or the axis beyond the tip)
      const N = 24;
      const fillBand = (outer: (x: number) => number, inner: (x: number) => number) => {
        const pts: Pt[] = [];
        for (let i = 0; i <= N; i++) {
          const x = s.xo + ((s.xL - s.xo) * i) / N;
          pts.push(S(x, outer(x)));
        }
        for (let i = N; i >= 0; i--) {
          const x = s.xo + ((s.xL - s.xo) * i) / N;
          pts.push(S(x, x <= tipX ? inner(x) : 0));
        }
        poly(pts, withAlpha(p.ink, 0.07));
      };
      fillBand(outLo, lo);
      fillBand(outHi, hi);
      // full shadow: up to the screen, or to the tip where it ends
      const tipY = lo(tipX);
      poly(
        tipX < s.xL
          ? [S(s.xo, obj[0]), S(s.xo, obj[1]), S(tipX, tipY)]
          : [S(s.xo, obj[0]), S(s.xo, obj[1]), S(s.xL, hi(s.xL)), S(s.xL, lo(s.xL))],
        withAlpha(p.ink, 0.2),
      );
    }

    // a spray of rays from the lamp: those that meet the card stop there
    if (s.fan) {
      const sources = point ? [0] : [-s.S / 2, 0, s.S / 2];
      for (const ys of sources) {
        for (let k = -9; k <= 9; k++) {
          const yEnd = (k / 9) * (SCREEN - 2);
          const yAtCard = ys + ((yEnd - ys) * a) / L;
          const blocked = yAtCard >= obj[0] && yAtCard <= obj[1];
          const endX = blocked ? s.xo - CARD / 2 : s.xL;
          const endY = blocked ? yAtCard : yEnd;
          ray(ctx, S(xsrc, ys), S(endX, endY), { color: p.ray, power: 0.12, width: 1.6, every: 0 });
        }
      }
    }

    // the edge rays
    if (point) {
      ray(ctx, S(xsrc, 0), S(s.xL, sharpShadow[1]), { color: p.ray, every: 120 });
      ray(ctx, S(xsrc, 0), S(s.xL, sharpShadow[0]), { color: p.ray, every: 120 });
    } else {
      const t = s.S / 2;
      // full-shadow edges: each edge of the source past the same-side edge of the card
      ray(ctx, S(xsrc, t), S(s.xL, yAtScreen(t, obj[1])), { color: p.ray, every: 120 });
      ray(ctx, S(xsrc, -t), S(s.xL, yAtScreen(-t, obj[0])), { color: p.ray, every: 120 });
      // partial-shadow edges: they cross over, dashed
      ray(ctx, S(xsrc, t), S(s.xL, yAtScreen(t, obj[0])), { color: p.rayRefl, every: 120, dash: [7, 5] });
      ray(ctx, S(xsrc, -t), S(s.xL, yAtScreen(-t, obj[1])), { color: p.rayRefl, every: 120, dash: [7, 5] });
    }

    // similar triangles (point source)
    if (s.tri && point) {
      const O = S(xsrc, 0);
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.8;
      ctx.fillStyle = withAlpha(p.accent, 0.14);
      ctx.beginPath();
      ctx.moveTo(O[0], O[1]);
      ctx.lineTo(...S(s.xL, sharpShadow[1]));
      ctx.lineTo(...S(s.xL, sharpShadow[0]));
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = withAlpha(p.accent, 0.3);
      ctx.beginPath();
      ctx.moveTo(O[0], O[1]);
      ctx.lineTo(...S(s.xo, obj[1]));
      ctx.lineTo(...S(s.xo, obj[0]));
      ctx.closePath();
      ctx.fill();
      // the axis: the common height of both triangles
      ctx.strokeStyle = withAlpha(p.ink2, 0.8);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(O[0], O[1]);
      ctx.lineTo(...S(s.xL, 0));
      ctx.stroke();
      ctx.restore();
    }

    // the lamp, the card and the screen
    if (point) lampGlyph(ctx, p, S(xsrc, 0), null, focused === 'lamp');
    else lampGlyph(ctx, p, S(xsrc, s.S / 2), S(xsrc, -s.S / 2), focused === 'lamp');
    opaqueBody(
      ctx,
      p,
      [S(s.xo - CARD / 2, obj[1]), S(s.xo + CARD / 2, obj[1]), S(s.xo + CARD / 2, obj[0]), S(s.xo - CARD / 2, obj[0])],
      focused === 'obj',
    );

    // the screen as a brightness strip: each row shaded by the fraction of the lamp seen from it
    const top = S(s.xL, SCREEN);
    const bot = S(s.xL, -SCREEN);
    const wpx = 10;
    for (let py = Math.ceil(top[1]); py < bot[1]; py++) {
      const y = toWorld(V, top[0], py + 0.5)[1];
      const f = visibleFraction(src, obj, a, L, y);
      ctx.fillStyle = mix(p.ink, p.paper, 0.12 + 0.88 * f);
      ctx.fillRect(top[0] - wpx / 2, py, wpx, 1);
    }
    ctx.save();
    ctx.strokeStyle = focused === 'screen' ? p.accent : p.ink;
    ctx.lineWidth = focused === 'screen' ? 2.6 : 1.4;
    ctx.strokeRect(top[0] - wpx / 2, top[1], wpx, bot[1] - top[1]);
    ctx.restore();

    // brackets beside the screen name the regions (text, not colour)
    const bracket = (y0: number, y1: number, text: string, dx: number) => {
      const lo = Math.max(-SCREEN, Math.min(y0, y1));
      const hi = Math.min(SCREEN, Math.max(y0, y1));
      if (hi - lo < 0.4) return;
      const A = S(s.xL, hi);
      const B = S(s.xL, lo);
      const x = A[0] + wpx / 2 + dx;
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(x - 4, A[1] + 1);
      ctx.lineTo(x, A[1] + 1);
      ctx.lineTo(x, B[1] - 1);
      ctx.lineTo(x - 4, B[1] - 1);
      ctx.stroke();
      ctx.restore();
      // keep the text clear of the buttons in the top-right corner
      const ym = Math.max((A[1] + B[1]) / 2, 46);
      label(ctx, p, text, x + 6, ym, { color: p.ink, size: 12, weight: 700, align: 'left' });
    };
    if (point) {
      bracket(sharpShadow[0], sharpShadow[1], 'צל', 6);
    } else {
      if (ext.umbra) bracket(ext.umbra[0], ext.umbra[1], 'צל מלא', 6);
      const innerLo = ext.umbra ? ext.umbra[0] : (ext.penumbra[0] + ext.penumbra[1]) / 2;
      const innerHi = ext.umbra ? ext.umbra[1] : (ext.penumbra[0] + ext.penumbra[1]) / 2;
      bracket(ext.penumbra[0], innerLo, 'צל חלקי', 6);
      bracket(innerHi, ext.penumbra[1], 'צל חלקי', 6);
    }

    // the probe: a point on the screen and its sight lines to the edges of the lamp
    if (s.probe !== null && seen !== null) {
      const P = S(s.xL, s.probe);
      const edges = point ? [0] : [s.S / 2, -s.S / 2];
      for (const ys of edges) {
        ctx.save();
        ctx.strokeStyle = p.ink2;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.moveTo(P[0], P[1]);
        ctx.lineTo(...S(xsrc, ys));
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.fillStyle = p.paper;
      ctx.strokeStyle = focused === 'probe' ? p.accent : p.ink;
      ctx.lineWidth = focused === 'probe' ? 3 : 2;
      ctx.beginPath();
      ctx.arc(P[0], P[1], 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      label(ctx, p, `רואה ${Math.round(seen * 100)}% מהמנורה`, P[0] - 12, Math.max(P[1] - 14, 46), { color: p.ink, size: 12, weight: 700, align: 'right' });
    }

    // labels: under each item, on the bench
    const under = (x: number, text: string) => {
      // keep the whole label on the canvas: a lamp pulled to the left edge would cut it off
      ctx.font = `700 12px ${p.fontUi}`;
      const half = ctx.measureText(text).width / 2 + 4;
      const cx = Math.min(Math.max(S(x, 0)[0], half), view.w - half);
      label(ctx, p, text, cx, S(0, -YH + 10)[1], { color: p.ink2, size: 12, weight: 700 });
    };
    under(xsrc, point ? 'מנורה נקודתית' : 'מנורה רחבה');
    under(s.xo, 'גוף אטום');
    under(s.xL, 'מסך');
    // dimension lines a and L, low on the left
    const dim = (x0: number, x1: number, y: number, text: string) => {
      const A = S(x0, y);
      const B = S(x1, y);
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(A[0], A[1]);
      ctx.lineTo(B[0], B[1]);
      ctx.moveTo(A[0], A[1] - 5);
      ctx.lineTo(A[0], A[1] + 5);
      ctx.moveTo(B[0], B[1] - 5);
      ctx.lineTo(B[0], B[1] + 5);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, text, (A[0] + B[0]) / 2, A[1] - 9, { color: p.ink2, size: 13, weight: 700, italic: true }, false);
    };
    dim(xsrc, s.xo, -YH + 22, 'a');
    dim(xsrc, s.xL, -YH + 16, 'L');
    if (s.tri && point) {
      const hx = S(s.xo, obj[1]);
      label(ctx, p, 'h', hx[0] + 10, S(0, obj[1] / 2)[1], { color: p.accent, size: 14, weight: 700, italic: true }, false);
      label(ctx, p, "h'", S(s.xL, 0)[0] - 16, S(0, sharpShadow[1] / 2)[1], { color: p.accent, size: 14, weight: 700, italic: true }, false);
    }
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * YH, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) => {
    const aa = st.xo - st.xs;
    const LL = st.xL - st.xs;
    const where = `הגוף ${aa} ס"מ מהמנורה, המסך ${LL} ס"מ מהמנורה.`;
    if (st.mode === 'point') return `${where} גובה הגוף ${st.h} ס"מ, והצל על המסך ${fmt(shadowSize(st.h, aa, LL))} ס"מ.`;
    const u = umbraWidth(st.S, st.h, aa, LL);
    return `${where} מנורה ברוחב ${st.S} ס"מ. ${u > 0 ? `צל מלא ברוחב ${fmt(u)} ס"מ` : 'אין צל מלא'}, וצל חלקי עד רוחב כולל של ${fmt(penumbraWidth(st.S, st.h, aa, LL))} ס"מ.`;
  };

  const set = (patch: Partial<State>, moved: Item | null = null, say = true) => {
    const next = arrange({ ...s, ...patch }, moved);
    setS(next);
    if (say) setLive(describe(next));
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const V = viewOf(v);
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const w = toWorld(V, sx, sy);
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (phase === 'down') {
      const cand: [Item, number][] = [];
      const lampY = clamp(w[1], point ? 0 : -s.S / 2, point ? 0 : s.S / 2);
      const Lp = toScreen(V, s.xs, lampY);
      cand.push(['lamp', Math.hypot(Lp[0] - sx, Lp[1] - sy)]);
      const Op = toScreen(V, s.xo, clamp(w[1], -s.h / 2, s.h / 2));
      cand.push(['obj', Math.hypot(Op[0] - sx, Op[1] - sy)]);
      if (s.probe !== null) {
        const Pp = toScreen(V, s.xL, s.probe);
        cand.push(['probe', Math.hypot(Pp[0] - sx, Pp[1] - sy) - 8]);
      }
      const Sp = toScreen(V, s.xL, clamp(w[1], -SCREEN, SCREEN));
      cand.push(['screen', Math.hypot(Sp[0] - sx, Sp[1] - sy)]);
      cand.sort((x, y) => x[1] - y[1]);
      if (cand[0][1] > 40) return;
      drag.current = cand[0][0];
      setFocused(drag.current);
      c.setPointerCapture(e.pointerId);
    }
    const d = drag.current;
    if (!d) return;
    if (d === 'probe') setS((prev) => arrange({ ...prev, probe: w[1] }));
    else if (d === 'lamp') setS((prev) => arrange({ ...prev, xs: w[0] }, 'lamp'));
    else if (d === 'obj') setS((prev) => arrange({ ...prev, xo: w[0] }, 'obj'));
    else setS((prev) => arrange({ ...prev, xL: w[0] }, 'screen'));
  };

  const items: Item[] = s.probe === null ? ['lamp', 'obj', 'screen'] : ['lamp', 'obj', 'screen', 'probe'];
  const NAME: Record<Item, string> = { lamp: 'המנורה', obj: 'הגוף', screen: 'המסך', probe: 'הנקודה על המסך' };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const cur: Item = focused && items.includes(focused) ? focused : 'obj';
    if (e.key === 'Enter' || e.key === ' ') {
      const next = items[(items.indexOf(cur) + 1) % items.length];
      setFocused(next);
      setLive(`נבחר${next === 'probe' || next === 'lamp' ? 'ה' : ''}: ${NAME[next]}.`);
      e.preventDefault();
      return;
    }
    const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
    const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    setFocused(cur);
    if (cur === 'probe') set({ probe: (s.probe ?? 0) + (dy || dx) });
    else if (dx) {
      if (cur === 'lamp') set({ xs: s.xs + dx }, 'lamp');
      else if (cur === 'obj') set({ xo: s.xo + dx }, 'obj');
      else set({ xL: s.xL + dx }, 'screen');
    } else if (cur === 'lamp' && !point) set({ S: s.S + dy });
    else if (cur === 'obj') set({ h: s.h + dy });
  };

  const reset = () => {
    setS(initial(props));
    setFocused(null);
    setLive('האיור אופס.');
  };

  return (
    <SimShell
      fig={props.id}
      label={`ספסל צל במבט מהצד: ${point ? 'מנורה נקודתית' : `מנורה רחבה ברוחב ${s.S} ס"מ`}, גוף אטום בגובה ${s.h} ס"מ ומסך. ${describe(s)} הקרניים שעוברות בשולי הגוף מסומנות${point ? '' : ': הרציפות תוחמות את הצל המלא, והמקווקוות, שמצטלבות, את הצל החלקי'}.${seen !== null ? ` מהנקודה המסומנת על המסך רואים ${Math.round(seen * 100)} אחוז מהמנורה.` : ''}`}
      canvasRef={canvasRef}
      aspect={(X1 - X0) / (2 * YH)}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={reset}
      readout={
        <>
          <span>
            <b class="q">
              <bdi dir="ltr">a = {a}</bdi> ס"מ
            </b>
          </span>
          <span>
            <b class="q">
              <bdi dir="ltr">L = {L}</bdi> ס"מ
            </b>
          </span>
          <span>
            <b class="q">
              <bdi dir="ltr">h = {s.h}</bdi> ס"מ
            </b>
          </span>
          {point ? (
            <span>
              גודל הצל: <b class="q"><bdi dir="ltr">h' = {fmt(hp)}</bdi> ס"מ</b> (פי <bdi dir="ltr">{fmt(L / a, 2)}</bdi> מהגוף)
            </span>
          ) : (
            <>
              <span>
                צל מלא: <b class="q">{uw > 0 ? `${fmt(uw)} ס"מ` : 'אין'}</b>
              </span>
              <span>
                רוחב הצל כולו: <b class="q">{fmt(pw)} ס"מ</b>
              </span>
              <span>
                צל חלקי בכל צד: <b class="q">{fmt(band)} ס"מ</b>
              </span>
              <span>
                הצל המלא נגמר: <b class="q">{Number.isFinite(uEnd) ? `${fmt(uEnd)} ס"מ מהמנורה` : 'אף פעם'}</b>
              </span>
            </>
          )}
          {seen !== null && (
            <span>
              מהנקודה על המסך רואים: <b class="q">{Math.round(seen * 100)}% מהמנורה</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          {props.pickMode !== false && (
            <div class="group" role="group" aria-label="סוג המנורה">
              <Toggle label="מנורה נקודתית" on={point} onChange={() => set({ mode: 'point' })} />
              <Toggle label="מנורה רחבה" on={!point} onChange={() => set({ mode: 'extended', tri: false })} />
            </div>
          )}
          {!point && <Slider label="רוחב המנורה" min={2} max={40} step={1} value={s.S} format={(v) => `${v} ס"מ`} onChange={(v) => set({ S: v })} />}
          <Slider label="גובה הגוף" min={4} max={30} step={1} value={s.h} format={(v) => `${v} ס"מ`} onChange={(v) => set({ h: v })} />
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="הרבה קרניים" on={s.fan} onChange={(v) => set({ fan: v }, null, false)} />
            {point && <Toggle label="משולשים דומים" on={s.tri} onChange={(v) => set({ tri: v }, null, false)} />}
            <Toggle label="נקודה על המסך" on={s.probe !== null} onChange={(v) => set({ probe: v ? 0 : null })} />
          </div>
          <p class="hint">
            גררו את המנורה, את הגוף ואת המסך לאורך הספסל. במקלדת: Enter בוחר פריט, החצים ימינה ושמאלה מזיזים אותו. חץ למעלה ולמטה משנים את גובה הגוף, את רוחב המנורה או את מקום הנקודה על המסך.
          </p>
        </>
      }
    />
  );
}
