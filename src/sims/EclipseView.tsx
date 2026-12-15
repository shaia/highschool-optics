/**
 * Eclipses as shadows (lesson 1.5), seen from the side: the Sun on the left, light going right.
 *
 * `lunar`: the Earth casts a full shadow (umbra) and a partial shadow (penumbra); the student moves the Moon
 * across them (drag, or ↑/↓). The Moon is shaded where it is in shadow, and the readout says which lunar
 * eclipse it is (lunarEclipseKind) and that the whole night side of the Earth sees it.
 * `solar`: the Moon casts its shadow on the Earth. ↑/↓ (or a vertical drag) move the Moon across the
 * Sun–Earth line, ←/→ (or a horizontal drag) change its distance from the Earth between perigee and apogee.
 * If the tip of the Moon's full-shadow cone reaches the Earth, a narrow band sees a total eclipse; if it
 * stops short, the region beyond the tip sees a ring (annular); the partial shadow around it sees a partial
 * eclipse.
 *
 * Both are drawn with the edge rays from the Sun's top and bottom past the body's edges (light-basics:
 * project, umbraEnd), as in lesson 1.4. The default drawing is not to scale: its sizes are chosen so the
 * cones are visible, and in the solar view the Sun's size is calibrated so the full shadow just touches the
 * Earth at the same Moon distance as in reality (totalEclipseMaxDistance). `scale` redraws the Earth and the
 * Moon at their true sizes and distance, with the Sun far off to the left. The readouts always quote the real
 * numbers (solarEclipse, earthShadowAtMoon).
 * Steps drive it with { kind, y, d, scale }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { DIAM, DIST, project, umbraEnd, type Interval } from '~/physics/light-basics';
import { earthShadowAtMoon, lunarEclipseKind, MOON_APOGEE, MOON_PERIGEE, R_EARTH, solarEclipse, totalEclipseMaxDistance, totalityTime, type LunarKind } from '~/physics/sun-earth-moon';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { sci } from './core/format';
import { withAlpha } from './core/ink';
import { ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { bidi, label, ltr } from './core/text';

const TASK_LABEL: Record<string, string> = {
  'total-lunar': 'הכניסו את כל הירח לצל המלא של הארץ.',
  'partial-lunar': 'מצאו מקום שבו רק חלק מהירח בצל המלא.',
  'penumbral-lunar': 'מצאו מקום שבו הירח רק בצל החלקי. האם קל להבחין בליקוי כזה?',
  miss: 'הזיזו את הירח כך שלא יהיה ליקוי בכלל.',
  'total-solar': 'קבעו ליקוי חמה מלא: קצה הצל המלא של הירח נוגע בארץ.',
  annular: 'הרחיקו את הירח עד שהצל המלא לא מגיע לארץ. איזה ליקוי רואים עכשיו?',
  'partial-solar': 'הזיזו את הירח כך שעל הארץ רואים רק ליקוי חלקי.',
  scale: 'עברו לקנה מידה אמיתי. מה קרה לגודל הצל?',
};

type Kind = 'lunar' | 'solar';
type SolarSeen = 'total' | 'annular' | 'partial' | 'none';

interface State {
  kind: Kind;
  /** lunar: the Moon's height across the shadow [Moon radii]; solar: where the shadow's axis meets the Earth [Earth radii] */
  y: number;
  /** solar: Earth–Moon distance [m] */
  d: number;
  scale: boolean;
}

export interface EclipseViewProps {
  id: string;
  kind?: Kind;
  y?: number;
  d?: number;
  scale?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const Y_MAX: Record<Kind, number> = { lunar: 9, solar: 2.5 };
const D_MIN = MOON_PERIGEE;
const D_MAX = MOON_APOGEE;

const initial = (p: EclipseViewProps): State => {
  const kind = p.kind ?? 'lunar';
  return { kind, y: clamp(p.y ?? (kind === 'lunar' ? 5 : 0), -Y_MAX[kind], Y_MAX[kind]), d: clamp(p.d ?? MOON_PERIGEE, D_MIN, D_MAX), scale: p.scale ?? false };
};

/** A scene in its own length unit: the Sun at the origin, a window [x0, x1] along the light. */
interface Scene {
  RS: number;
  XE: number;
  RE: number;
  XM: number;
  RM: number;
  /** the Moon's centre height */
  YM: number;
  x0: number;
  x1: number;
  /** the scene is real (Mm) rather than schematic */
  real: boolean;
}

/* schematic sizes (arbitrary units) */
const L_SCH = { RS: 1.8, XE: 5.5, RE: 0.7, XM: 7.1, RM: 0.17, x0: 0.8, x1: 8.2 };
const S_SCH = { RS: 2.2, XE: 9.2, RE: 0.7, RM: 0.16, x0: 1.0, x1: 10.1 };
/** solar: the Moon sits G0·d/DIST.moon before the Earth; G0 is set so the full shadow touches the Earth at the real limiting distance */
const S_XM_LIMIT = ((S_SCH.XE - S_SCH.RE) * (S_SCH.RS - S_SCH.RM)) / S_SCH.RS;
const G0 = ((S_SCH.XE - S_XM_LIMIT) * DIST.moon) / totalEclipseMaxDistance();
const ASPECT = 5 / 3;
const Mm = 1e6;

/** fixed fills (also named in words in the readout) */
const LIT = '#ffe9a8';
const DARK = '#1c2433';
const EARTH_FILL = '#7aa6c2';

function scene(s: State): Scene {
  if (s.kind === 'lunar') {
    if (!s.scale) return { ...L_SCH, YM: s.y * L_SCH.RM, real: false };
    const XE = DIST.sun / Mm;
    const XM = (DIST.sun + DIST.moon) / Mm;
    return { RS: DIAM.sun / 2 / Mm, XE, RE: R_EARTH / Mm, XM, RM: DIAM.moon / 2 / Mm, YM: (s.y * DIAM.moon) / 2 / Mm, x0: XE - 0.12 * (XM - XE), x1: XE + 1.18 * (XM - XE), real: true };
  }
  if (!s.scale) {
    const XM = S_SCH.XE - (G0 * s.d) / DIST.moon;
    return { ...S_SCH, XM, YM: (s.y * S_SCH.RE * XM) / S_SCH.XE, real: false };
  }
  const XE = DIST.sun / Mm;
  const XM = (DIST.sun - s.d) / Mm;
  const span = DIST.moon / Mm;
  return { RS: DIAM.sun / 2 / Mm, XE, RE: R_EARTH / Mm, XM, RM: DIAM.moon / 2 / Mm, YM: (s.y * (R_EARTH / Mm) * XM) / XE, x0: XE - 1.22 * span, x1: XE + 0.08 * span, real: true };
}

/** the four edge lines of the shadow of a ball (centre xa, ya, radius r) lit by the Sun (radius RS at the origin) */
function edges(sc: Scene, xa: number, ya: number, r: number) {
  return {
    umbTop: (x: number) => project(sc.RS, ya + r, xa, x),
    umbBot: (x: number) => project(-sc.RS, ya - r, xa, x),
    penTop: (x: number) => project(-sc.RS, ya + r, xa, x),
    penBot: (x: number) => project(sc.RS, ya - r, xa, x),
    tip: umbraEnd(2 * sc.RS, 2 * r, xa),
  };
}

function lunarKindOf(sc: Scene): LunarKind {
  const e = edges(sc, sc.XE, 0, sc.RE);
  const umbra: Interval | null = sc.XM < e.tip ? [e.umbBot(sc.XM), e.umbTop(sc.XM)] : null;
  return lunarEclipseKind(sc.YM, sc.RM, umbra, [e.penBot(sc.XM), e.penTop(sc.XM)]);
}

function solarSeenOf(sc: Scene): SolarSeen {
  const e = edges(sc, sc.XM, sc.YM, sc.RM);
  const axis = (sc.YM * sc.XE) / sc.XM; // where the line Sun centre → Moon centre crosses x = XE
  if (Math.abs(axis) <= sc.RE) {
    const surface = sc.XE - Math.sqrt(sc.RE * sc.RE - axis * axis);
    return e.tip >= surface ? 'total' : 'annular';
  }
  const lo = e.penBot(sc.XE);
  const hi = e.penTop(sc.XE);
  return hi > -sc.RE && lo < sc.RE ? 'partial' : 'none';
}

const LUNAR_HE: Record<LunarKind, string> = {
  total: 'ליקוי ירח מלא: כל הירח בצל המלא של הארץ',
  partial: 'ליקוי ירח חלקי: רק חלק מהירח בצל המלא',
  penumbral: 'הירח רק בצל החלקי: הוא מתעמעם מעט, וקשה להבחין בזה',
  none: 'אין ליקוי: הירח מחוץ לצל של הארץ',
};
const SOLAR_HE: Record<SolarSeen, string> = {
  total: 'ליקוי חמה מלא ברצועה צרה על הארץ, וליקוי חלקי באזור רחב סביבה',
  annular: 'הצל המלא לא מגיע לארץ: ברצועה צרה רואים ליקוי טבעתי, וליקוי חלקי סביבה',
  partial: 'רק הצל החלקי נוגע בארץ: רואים ליקוי חמה חלקי בלבד',
  none: 'אין ליקוי: הצל של הירח עובר ליד הארץ ולא נופל עליה',
};

export default function EclipseView(props: EclipseViewProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef<{ sx: number; sy: number; y: number; d: number } | null>(null);
  /** tasks count only the student's own moves, not the states the text steps set */
  const touched = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => {
          const kind: Kind = st.kind === 'lunar' || st.kind === 'solar' ? st.kind : prev.kind;
          return {
            kind,
            y: typeof st.y === 'number' ? clamp(st.y, -Y_MAX[kind], Y_MAX[kind]) : clamp(prev.y, -Y_MAX[kind], Y_MAX[kind]),
            d: typeof st.d === 'number' ? clamp(st.d, D_MIN, D_MAX) : prev.d,
            scale: typeof st.scale === 'boolean' ? st.scale : prev.scale,
          };
        });
      }),
    [props.id],
  );

  const sc = scene(s);
  const lunar = s.kind === 'lunar' ? lunarKindOf(sc) : 'none';
  const solar = s.kind === 'solar' ? solarSeenOf(sc) : 'none';
  const real = solarEclipse(s.d);
  const es = earthShadowAtMoon();

  useEffect(() => {
    if (!touched.current) return;
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.kind === 'lunar') {
      if (lunar === 'total') mark('total-lunar');
      if (lunar === 'partial') mark('partial-lunar');
      if (lunar === 'penumbral') mark('penumbral-lunar');
      if (lunar === 'none') mark('miss');
    } else {
      if (solar === 'total') mark('total-solar');
      if (solar === 'annular') mark('annular');
      if (solar === 'partial') mark('partial-solar');
      if (solar === 'none') mark('miss');
    }
    if (s.scale) mark('scale');
  }, [s, lunar, solar, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */
  const frame = (v: View, c: Scene): View => ({ ...v, ox: (c.x0 + c.x1) / 2, oy: 0, ppm: v.w / (c.x1 - c.x0) });

  const poly = (ctx: CanvasRenderingContext2D, pts: Pt[], fill: string) => {
    ctx.beginPath();
    pts.forEach((q, i) => (i === 0 ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1])));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };

  const ball = (ctx: CanvasRenderingContext2D, p: Palette, c: Pt, r: number, fill: string, ring = false) => {
    const rr = Math.max(r, 2.5);
    ctx.save();
    ctx.beginPath();
    ctx.arc(c[0], c[1], rr, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = ring ? p.accent : p.ink2;
    ctx.lineWidth = ring ? 2.5 : 1.2;
    ctx.stroke();
    ctx.restore();
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = frame(view, sc);
    const S = (x: number, y: number): Pt => toScreen(V, x, y);
    const k = V.ppm;
    const lunarMode = s.kind === 'lunar';
    // the body that casts the shadow, and how far the shadow is drawn
    const [xa, ya, ra] = lunarMode ? [sc.XE, 0, sc.RE] : [sc.XM, sc.YM, sc.RM];
    const xFar = lunarMode ? sc.x1 : sc.XE + sc.RE;
    const e = edges(sc, xa, ya, ra);

    // the Sun: a big disc at the left, or (to scale) an arrow pointing to it
    if (!sc.real) {
      const C = S(0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.arc(C[0], C[1], sc.RS * k, 0, Math.PI * 2);
      ctx.fillStyle = withAlpha(p.ray, 0.35);
      ctx.fill();
      ctx.strokeStyle = p.ray;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'השמש', S(sc.x0, 0)[0] + 30, S(0, 0)[1], { color: p.ink, size: 13, weight: 700 });
    } else {
      label(ctx, p, `${ltr('←')} השמש רחוקה מאוד משמאל: פי 390 מהמרחק לירח`, 12, 18, { color: p.ray, size: 12, weight: 700, align: 'left' });
    }

    // the shadow regions: partial shadow, full shadow, and beyond the tip the region that sees a ring
    const P: Pt[] = [S(xa, ya + ra), S(xFar, e.penTop(xFar)), S(xFar, e.penBot(xFar)), S(xa, ya - ra)];
    const tipY = e.umbTop(e.tip);
    const U: Pt[] = e.tip < xFar ? [S(xa, ya + ra), S(e.tip, tipY), S(xa, ya - ra)] : [S(xa, ya + ra), S(xFar, e.umbTop(xFar)), S(xFar, e.umbBot(xFar)), S(xa, ya - ra)];
    const A: Pt[] | null = e.tip < xFar && !(s.kind === 'solar' && solar === 'total') ? [S(e.tip, tipY), S(xFar, e.umbBot(xFar)), S(xFar, e.umbTop(xFar))] : null;
    const shade = () => {
      poly(ctx, P, withAlpha(DARK, 0.2));
      poly(ctx, U, withAlpha(DARK, 0.55));
      if (A) poly(ctx, A, withAlpha(DARK, 0.1));
    };
    ctx.save();
    if (!lunarMode) {
      // a solar eclipse: the Moon's shadow stops at the Earth (the Earth is drawn over it next); nothing
      // behind the Earth's centre, which is the night side
      const E = S(sc.XE, 0);
      ctx.beginPath();
      ctx.rect(0, 0, E[0], view.h);
      ctx.clip();
    }
    shade();
    ctx.restore();

    // the edge rays: from the Sun's top and bottom, past the body's edges (to scale they are almost
    // parallel and would hide the thin shadow, so only its outline is drawn)
    for (const [f, ys] of sc.real ? [] : [
      [e.umbTop, sc.RS],
      [e.umbBot, -sc.RS],
      [e.penTop, -sc.RS],
      [e.penBot, sc.RS],
    ] as [(x: number) => number, number][]) {
      ray(ctx, S(0, ys), S(xFar, f(xFar)), { color: p.ray, width: 1.4, power: 0.45, every: 140 });
    }
    if (sc.real) {
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1;
      ctx.beginPath();
      U.forEach((q, i) => (i === 0 ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1])));
      ctx.stroke();
      ctx.restore();
    }

    if (lunarMode) {
      // the Earth, lit on the Sun's side
      const E = S(sc.XE, 0);
      ball(ctx, p, E, sc.RE * k, EARTH_FILL);
      ctx.save();
      ctx.beginPath();
      ctx.arc(E[0], E[1], Math.max(sc.RE * k, 2.5), -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = withAlpha(DARK, 0.55);
      ctx.fill();
      ctx.restore();
      label(ctx, p, 'הארץ', E[0], E[1] - Math.max(sc.RE * k, 4) - 14, { color: p.ink, size: 13, weight: 700 });
      // the Moon (its far half unlit), shaded where the Earth's shadow covers it
      const M = S(sc.XM, sc.YM);
      ball(ctx, p, M, sc.RM * k, LIT, focused);
      ctx.save();
      ctx.beginPath();
      ctx.arc(M[0], M[1], Math.max(sc.RM * k, 2.5), -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = withAlpha(DARK, 0.75);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(M[0], M[1], Math.max(sc.RM * k, 2.5), 0, Math.PI * 2);
      ctx.clip();
      poly(ctx, P, withAlpha(DARK, 0.3));
      poly(ctx, U, 'rgba(90, 30, 16, 0.85)');
      ctx.restore();
      label(ctx, p, 'הירח', M[0], M[1] - Math.max(sc.RM * k, 3) - 14, { color: p.ink, size: 13, weight: 700 });
      if (!sc.real) {
        const lx = S(sc.XE + sc.RE + 0.35, 0)[0];
        label(ctx, p, 'צל מלא', lx, S(0, 0)[1], { color: '#f4efe4', size: 12, weight: 700 });
        label(ctx, p, 'צל חלקי', lx + 18, S(0, (e.umbTop(sc.XE + sc.RE + 0.8) + e.penTop(sc.XE + sc.RE + 0.8)) / 2)[1], { color: p.ink, size: 11, weight: 700 });
      }
    } else {
      // the Earth, with the Moon's shadow on its day side
      const E = S(sc.XE, 0);
      ball(ctx, p, E, sc.RE * k, EARTH_FILL);
      ctx.save();
      ctx.beginPath();
      ctx.arc(E[0], E[1], Math.max(sc.RE * k, 2.5), -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = withAlpha(DARK, 0.55);
      ctx.fill();
      // the shadow on the day side of the Earth's disc
      ctx.beginPath();
      ctx.rect(0, 0, E[0], view.h);
      ctx.clip();
      ctx.beginPath();
      ctx.arc(E[0], E[1], Math.max(sc.RE * k, 2.5), 0, Math.PI * 2);
      ctx.clip();
      poly(ctx, P, withAlpha(DARK, 0.35));
      poly(ctx, U, withAlpha(DARK, 0.9));
      if (A) poly(ctx, A, withAlpha(DARK, 0.5));
      ctx.restore();
      label(ctx, p, 'הארץ', E[0] - 10, E[1] - Math.max(sc.RE * k, 4) - 14, { color: p.ink, size: 13, weight: 700 });
      const M = S(sc.XM, sc.YM);
      ball(ctx, p, M, sc.RM * k, LIT, focused);
      ctx.save();
      ctx.beginPath();
      ctx.arc(M[0], M[1], Math.max(sc.RM * k, 2.5), -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = withAlpha(DARK, 0.75);
      ctx.fill();
      ctx.restore();
      label(ctx, p, 'הירח', M[0], M[1] - Math.max(sc.RM * k, 3) - 14, { color: p.ink, size: 13, weight: 700 });
      if (A && e.tip > sc.XM) {
        const T = S(e.tip, tipY);
        ctx.save();
        ctx.fillStyle = p.accent;
        ctx.beginPath();
        ctx.arc(T[0], T[1], 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        label(ctx, p, 'קצה הצל המלא', T[0] - 6, T[1] + 30, { color: p.accent, size: 11, weight: 700, align: 'right' });
      }
    }
    label(ctx, p, sc.real ? 'קנה מידה אמיתי: הארץ, הירח והמרחק ביניהם' : 'לא בקנה מידה', 12, view.h - 14, { color: p.ink3, size: 11, weight: 600, align: 'left' });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1 / ASPECT, animate: false });
  useEffect(invalidate, [s, focused]);

  const seenText = (st: State) => {
    const c = scene(st);
    return st.kind === 'lunar' ? LUNAR_HE[lunarKindOf(c)] : SOLAR_HE[solarSeenOf(c)];
  };
  const describe = (st: State) => (st.kind === 'solar' ? `מרחק הירח ${sci(st.d / 1e8, 3)} כפול עשר בחזקת שמונה מטרים. ${seenText(st)}.` : `${seenText(st)}.`);

  const set = (patch: Partial<State>, say = true) => {
    touched.current = true;
    const next = { ...s, ...patch };
    next.y = clamp(next.y, -Y_MAX[next.kind], Y_MAX[next.kind]);
    next.d = clamp(next.d, D_MIN, D_MAX);
    setS(next);
    if (say) setLive(describe(next));
  };

  /** screen px per unit of y, and metres of d per screen px (solar) */
  const rates = (v: View) => {
    const k = v.w / (sc.x1 - sc.x0);
    const yUnit = s.kind === 'lunar' ? sc.RM : (sc.RE * sc.XM) / sc.XE;
    return { pxPerY: Math.max(yUnit * k, 4), mPerPx: sc.real ? Mm / k : DIST.moon / (G0 * k) };
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    const rect = c.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (phase === 'down') {
      drag.current = { sx, sy, y: s.y, d: s.d };
      touched.current = true;
      setFocused(true);
      c.setPointerCapture(e.pointerId);
      return;
    }
    const g = drag.current;
    if (!g) return;
    const r = rates(v);
    const y = clamp(Math.round((g.y - (sy - g.sy) / r.pxPerY) * 20) / 20, -Y_MAX[s.kind], Y_MAX[s.kind]);
    const d = s.kind === 'solar' ? clamp(g.d - (sx - g.sx) * r.mPerPx, D_MIN, D_MAX) : s.d;
    setS((prev) => ({ ...prev, y, d: Math.round(d / 1e5) * 1e5 }));
  };

  const onKey = (e: KeyboardEvent) => {
    const big = e.shiftKey;
    if (e.key === 'ArrowUp') set({ y: Math.round((s.y + (big ? 1 : 0.25)) * 100) / 100 });
    else if (e.key === 'ArrowDown') set({ y: Math.round((s.y - (big ? 1 : 0.25)) * 100) / 100 });
    else if (s.kind === 'solar' && e.key === 'ArrowLeft') set({ d: s.d + (big ? 5e6 : 1e6) });
    else if (s.kind === 'solar' && e.key === 'ArrowRight') set({ d: s.d - (big ? 5e6 : 1e6) });
    else if (e.key === 's' || e.key === 'S') set({ scale: !s.scale }, false);
    else return;
    setFocused(true);
    e.preventDefault();
  };

  const reset = () => {
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const lunarMode = s.kind === 'lunar';
  const where = bidi(lunarMode
    ? lunar === 'none'
      ? 'אף מקום'
      : 'מכל המקומות בצד הלילה של הארץ, באותו זמן'
    : solar === 'none'
      ? 'אף מקום'
      : solar === 'partial'
        ? 'רק בחלק של צד היום שבצל החלקי'
        : `${solar === 'total' ? 'מלא' : 'טבעתי'}: ברצועה ברוחב של כ־${Math.round(real.centralWidth / 1e3)} km; חלקי: באזור ברוחב של כ־${(Math.round(real.penumbra / 1e5) * 100).toLocaleString('en-US')} km`);
  return (
    <SimShell
      fig={props.id}
      label={`מבט מהצד על השמש, ${lunarMode ? 'הארץ והירח: הארץ מטילה צל מלא וצל חלקי, והירח עובר דרכם' : 'הירח והארץ: הירח מטיל את הצל שלו על הארץ'}. ${describe(s)}${sc.real ? ' הציור בקנה מידה אמיתי.' : ' הציור לא בקנה מידה.'}`}
      canvasRef={canvasRef}
      aspect={ASPECT}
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
            מה רואים: <b>{lunarMode ? LUNAR_HE[lunar] : SOLAR_HE[solar]}</b>
          </span>
          <span>
            מאיפה: <b>{where}</b>
          </span>
          {lunarMode ? (
            <>
              <span>
                הצל המלא של הארץ במרחק הירח (במציאות): <b class="q"><bdi dir="ltr">{Math.round(es.umbra / 1e3).toLocaleString('en-US')} km</bdi></b>, כ־<bdi dir="ltr">{(es.umbra / DIAM.moon).toFixed(1)}</bdi> קוטרי ירח
              </span>
              <span>
                ליקוי מלא נמשך עד כ־<b class="q"><bdi dir="ltr">{(totalityTime(es.umbra) / 3600).toFixed(1)} h</bdi></b>
              </span>
            </>
          ) : (
            <>
              <span>
                מרחק ארץ–ירח: <b class="q"><bdi dir="ltr">{(s.d / 1e8).toFixed(2)}·10⁸ m</bdi></b>
              </span>
              <span>
                אורך הצל המלא של הירח: <b class="q"><bdi dir="ltr">{(real.cone / 1e8).toFixed(2)}·10⁸ m</bdi></b>; מהירח עד פני הארץ: <b class="q"><bdi dir="ltr">{(real.reach / 1e8).toFixed(2)}·10⁸ m</bdi></b>
              </span>
            </>
          )}
        </>
      }
      controls={
        <>
          <Slider
            label={lunarMode ? 'גובה הירח מעל קו השמש–הארץ (ברדיוסי ירח)' : 'איפה הצל פוגע (ברדיוסי ארץ מהמרכז)'}
            min={-Y_MAX[s.kind]}
            max={Y_MAX[s.kind]}
            step={lunarMode ? 0.25 : 0.05}
            value={s.y}
            format={(v) => v.toFixed(lunarMode ? 2 : 2).replace('-', '−')}
            onChange={(v) => set({ y: v })}
          />
          {!lunarMode && (
            <Slider label="מרחק ארץ–ירח" min={D_MIN} max={D_MAX} step={1e6} value={s.d} format={(v) => `${(v / 1e3).toLocaleString('en-US', { maximumFractionDigits: 0 })} km`} onChange={(v) => set({ d: v })} />
          )}
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="ליקוי ירח" on={lunarMode} onChange={() => set({ kind: 'lunar', y: lunarMode ? s.y : 0 })} />
            <Toggle label="ליקוי חמה" on={!lunarMode} onChange={() => set({ kind: 'solar', y: lunarMode ? 0 : s.y })} />
            <Toggle label="קנה מידה אמיתי" on={s.scale} onChange={(v) => set({ scale: v }, false)} />
          </div>
          <p class="hint">
            גררו את הירח למעלה ולמטה{lunarMode ? '' : ', וימינה או שמאלה כדי לקרב אותו לארץ או להרחיק אותו'}. במקלדת: חץ למעלה ולמטה{lunarMode ? '' : ', חץ ימינה ושמאלה למרחק'}, ו־S לקנה המידה.
          </p>
        </>
      }
    />
  );
}
