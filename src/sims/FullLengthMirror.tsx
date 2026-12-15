/**
 * The full-length mirror of lesson 3.3, side view, in metres. A vertical mirror hangs on a wall at x = 0 (its
 * face toward +x) between heights `bottom` and `top`; a person of height H, eyes at height e, stands D in front
 * of it, and their image (dashed) stands D behind it.
 *
 * The part of the body the person sees (physics/extended-image bodySeen) is marked beside the body and beside the
 * image. With `rays`, the rays from the lowest and the highest seen body points reflect into the eye at heights
 * (e + y)/2 (mirrorPointFor); their dotted extensions reach the image. With `need`, the lines from the eye to the
 * image's feet and head cross the wall at e/2 and (e + H)/2 (mirror fullLengthMirror): the mirror needed, H/2
 * long, bracketed on the wall. Dragging the person changes D and nothing else changes: the point of the figure.
 *
 * The student drags the person, either edge of the mirror, or the whole mirror; Enter picks one for the keyboard.
 * Steps drive it with { D, H, e, bottom, top, rays, need }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { bodySeen, mirrorPointFor } from '~/physics/extended-image';
import { fullLengthMirror } from '~/physics/mirror';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { extension, eyeGlyph, mirrorGlyph, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

const TASK_LABEL: Record<string, string> = {
  whole: 'הזיזו את קצוות המראה עד שהאדם רואה את כל גופו.',
  minimum: 'מצאו את המראה הקצרה ביותר שבה האדם רואה את כל גופו. מה אורכה?',
  distance: 'כשהאדם רואה את כל גופו, הרחיקו אותו מהמראה (או קרבו אותו) במטר לפחות. האם הוא רואה יותר?',
  child: 'הקטינו את גובה האדם לגובה של ילד, 1.30 מ\' או פחות. איפה צריכה להיות עכשיו התחתית של המראה?',
};

/** world window [m] */
const X0 = -2.9;
const X1 = 2.9;
// room below the floor for the status caption
const Y0 = -0.45;
const Y1 = 2.36;
const WALL_TOP = 2.3;

type Target = 'person' | 'top' | 'bottom' | 'mirror';
const TARGET_HE: Record<Target, string> = { person: 'האדם', top: 'הקצה העליון של המראה', bottom: 'הקצה התחתון של המראה', mirror: 'המראה כולה' };

interface State {
  D: number;
  H: number;
  e: number;
  bottom: number;
  top: number;
  rays: boolean;
  need: boolean;
}

export interface FullLengthMirrorProps {
  id: string;
  D?: number;
  H?: number;
  e?: number;
  bottom?: number;
  top?: number;
  rays?: boolean;
  need?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const c2 = (x: number) => Math.round(x * 100) / 100;
const fmt = (x: number) => (Math.abs(x) < 0.005 ? '0' : x.toFixed(2));

function settle(st: State): State {
  const H = clamp(c2(st.H), 1.0, 2.0);
  // the eyes stay inside the stick figure's head (its top 13% of the height)
  const e = clamp(c2(st.e), c2(0.88 * H), H - 0.05);
  const bottom = clamp(c2(st.bottom), 0, WALL_TOP - 0.1);
  const top = clamp(c2(st.top), bottom + 0.1, WALL_TOP);
  return { ...st, D: clamp(c2(st.D), 0.4, 2.5), H, e, bottom: c2(bottom), top: c2(top) };
}

const initial = (p: FullLengthMirrorProps): State =>
  settle({
    D: p.D ?? 1.2,
    H: p.H ?? 1.8,
    e: p.e ?? 1.68,
    bottom: p.bottom ?? 1.0,
    top: p.top ?? 1.6,
    rays: p.rays ?? true,
    need: p.need ?? false,
  });

export default function FullLengthMirror(props: FullLengthMirrorProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState<Target | null>(null);
  const drag = useRef<{ target: Target; grab: number } | null>(null);
  const span = useRef<{ lo: number; hi: number } | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) =>
          settle({
            D: typeof st.D === 'number' ? st.D : prev.D,
            H: typeof st.H === 'number' ? st.H : prev.H,
            e: typeof st.e === 'number' ? st.e : prev.e,
            bottom: typeof st.bottom === 'number' ? st.bottom : prev.bottom,
            top: typeof st.top === 'number' ? st.top : prev.top,
            rays: typeof st.rays === 'boolean' ? st.rays : prev.rays,
            need: typeof st.need === 'boolean' ? st.need : prev.need,
          }),
        );
      }),
    [props.id],
  );

  /* ---- physics */
  const seen = bodySeen(s.H, s.e, s.bottom, s.top);
  const whole = !!seen && seen[0] <= 0.005 && seen[1] >= s.H - 0.005;
  const need = fullLengthMirror(s.H, s.e);
  const length = s.top - s.bottom;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (whole) {
      mark('whole');
      if (length <= need.length + 0.02) mark('minimum');
      const sp = span.current ?? { lo: s.D, hi: s.D };
      span.current = { lo: Math.min(sp.lo, s.D), hi: Math.max(sp.hi, s.D) };
      if (span.current.hi - span.current.lo >= 0.999) mark('distance');
    } else span.current = null;
    if (s.H <= 1.3) mark('child');
  }, [s, whole, length, need.length, props.id, props.tasks]);

  const viewOf = (view: View): View => ({ ...view, ox: (X0 + X1) / 2, oy: (Y0 + Y1) / 2, ppm: Math.min(view.w / (X1 - X0), view.h / (Y1 - Y0)) });

  /** A stick figure of height H standing at x, facing the mirror; `image` draws it dashed in the accent colour. */
  const figure = (ctx: CanvasRenderingContext2D, p: Palette, S: (q: Vec2) => Pt, x: number, image: boolean, isFocused: boolean) => {
    const H = s.H;
    const r = 0.065 * H;
    const toward = x > 0 ? -1 : 1; // facing the mirror
    const neck = H - 2 * r;
    const hip = 0.52 * H;
    const shoulder = neck - 0.04 * H;
    ctx.save();
    ctx.strokeStyle = image ? p.accent : isFocused ? p.accent : p.ink;
    ctx.lineWidth = image ? 2.2 : isFocused ? 3.6 : 2.8;
    ctx.lineCap = 'round';
    if (image) ctx.setLineDash([6, 5]);
    const line = (a: Vec2, b: Vec2) => {
      const A = S(a);
      const B = S(b);
      ctx.beginPath();
      ctx.moveTo(A[0], A[1]);
      ctx.lineTo(B[0], B[1]);
      ctx.stroke();
    };
    const c = S([x, H - r]);
    ctx.beginPath();
    ctx.arc(c[0], c[1], r * (S([1, 0])[0] - S([0, 0])[0]), 0, Math.PI * 2);
    ctx.stroke();
    line([x, neck], [x, hip]);
    line([x, hip], [x - 0.09, 0]);
    line([x, hip], [x + 0.09, 0]);
    line([x, shoulder], [x + toward * 0.16, shoulder - 0.3 * H * 0.6]);
    line([x, shoulder], [x - toward * 0.1, shoulder - 0.3 * H * 0.7]);
    ctx.restore();
  };

  /** A bracket beside a vertical stretch from y0 to y1 at x, with a label beside it. */
  const bracket = (ctx: CanvasRenderingContext2D, p: Palette, S: (q: Vec2) => Pt, x: number, y0: number, y1: number, color: string, text: string, side: 1 | -1) => {
    const a = S([x, y0]);
    const b = S([x, y1]);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = withAlpha(color, 0.18);
    ctx.fillRect(Math.min(a[0], a[0] + side * 7), b[1], 7, a[1] - b[1]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a[0] - side * 4, a[1]);
    ctx.lineTo(a[0] + side * 7, a[1]);
    ctx.moveTo(a[0] + side * 7, a[1]);
    ctx.lineTo(b[0] + side * 7, b[1]);
    ctx.moveTo(b[0] - side * 4, b[1]);
    ctx.lineTo(b[0] + side * 7, b[1]);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, text, a[0] + side * 12, (a[1] + b[1]) / 2, { color, size: 12, weight: 700, align: side > 0 ? 'left' : 'right' });
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const eye: Vec2 = [s.D, s.e];

    // floor (and the floor of the world in the mirror), the wall
    const f0 = S([X0, 0]);
    const f1 = S([X1, 0]);
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(S([0, 0])[0], f0[1]);
    ctx.lineTo(f1[0], f1[1]);
    ctx.stroke();
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(f0[0], f0[1]);
    ctx.lineTo(S([0, 0])[0], f0[1]);
    ctx.stroke();
    ctx.fillStyle = withAlpha(p.ink3, 0.06);
    ctx.fillRect(0, 0, S([0, 0])[0], view.h);
    ctx.restore();
    const w0 = S([0, 0]);
    const w1 = S([0, WALL_TOP]);
    ctx.save();
    ctx.strokeStyle = p.ink3;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(w0[0] - 1, w0[1]);
    ctx.lineTo(w1[0] - 1, w1[1]);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'הדמות, מאחורי המראה', 14, 18, { color: p.ink3, size: 12, align: 'left', weight: 600 });

    // the needed mirror: lines from the eye to the image's feet and head
    if (s.need) {
      for (const y of [0, s.H]) extension(ctx, S(eye), S([-s.D, y]), p.ink2);
      bracket(ctx, p, S, 0.07, need.bottom, need.top, p.ink2, ltr(`H/2 = ${fmt(need.length)} מ'`), 1);
    }

    // the rays that bring the lowest and the highest seen body points to the eye
    if (s.rays && seen) {
      for (const y of seen) {
        const hit: Vec2 = [0, mirrorPointFor(s.e, y)];
        ray(ctx, S([s.D, y]), S(hit), { color: p.ray, width: 2, every: 80 });
        ray(ctx, S(hit), S(eye), { color: p.rayRefl, width: 2, every: 80 });
        extension(ctx, S(hit), S([-s.D, y]), p.rayRefl);
      }
    }

    mirrorGlyph(ctx, p, S([0, s.top]), S([0, s.bottom]), 1, 0, focused === 'mirror');
    for (const [t, y] of [['top', s.top], ['bottom', s.bottom]] as [Target, number][]) {
      const q = S([0, y]);
      ctx.save();
      ctx.fillStyle = focused === t ? p.accent : p.paper;
      ctx.strokeStyle = focused === t ? p.accent : p.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(q[0], q[1], 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    figure(ctx, p, S, -s.D, true, false);
    figure(ctx, p, S, s.D, false, focused === 'person');
    ctx.save();
    const E = S(eye);
    ctx.translate(E[0], E[1]);
    ctx.scale(0.45, 0.45);
    eyeGlyph(ctx, p, [0, 0], Math.PI);
    ctx.restore();

    if (seen) {
      bracket(ctx, p, S, s.D + 0.2, seen[0], seen[1], p.accent, 'רואה', 1);
      bracket(ctx, p, S, -s.D - 0.2, seen[0], seen[1], p.accent, 'נראה', -1);
    }

    const status = !seen ? 'האדם לא רואה את עצמו במראה' : whole ? 'האדם רואה את כל גופו' : `האדם רואה מגובה ${fmt(seen[0])} עד ${fmt(seen[1])} מ'`;
    label(ctx, p, status, 14, view.h - 12, { color: p.ink, size: 13, align: 'left', weight: 700 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: Y1 - Y0, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) => {
    const sn = bodySeen(st.H, st.e, st.bottom, st.top);
    const all = !!sn && sn[0] <= 0.005 && sn[1] >= st.H - 0.005;
    const what = !sn ? 'הוא לא רואה את עצמו' : all ? 'הוא רואה את כל גופו' : `הוא רואה את גופו מגובה ${fmt(sn[0])} עד ${fmt(sn[1])} מטר`;
    return `אדם שגובהו ${fmt(st.H)} מטר, ועיניו בגובה ${fmt(st.e)} מטר, עומד ${fmt(st.D)} מטר מהמראה. המראה תלויה מגובה ${fmt(st.bottom)} עד ${fmt(st.top)} מטר. ${what}.`;
  };

  const moveTarget = (st: State, t: Target, v: number): State => {
    if (t === 'person') return settle({ ...st, D: v });
    if (t === 'top') return settle({ ...st, top: Math.max(v, st.bottom + 0.1) });
    if (t === 'bottom') return settle({ ...st, bottom: Math.min(v, st.top - 0.1) });
    const L = st.top - st.bottom;
    const b = clamp(v, 0, WALL_TOP - L);
    return settle({ ...st, bottom: b, top: b + L });
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v) return;
    const V = viewOf(v);
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const w = toWorld(V, sx, sy);
    if (phase === 'down') {
      const top = toScreen(V, 0, s.top);
      const bot = toScreen(V, 0, s.bottom);
      const person = toScreen(V, s.D, s.H / 2);
      const personH = s.H * V.ppm;
      const cand: [Target, number][] = [
        ['top', Math.hypot(top[0] - sx, top[1] - sy) - 6],
        ['bottom', Math.hypot(bot[0] - sx, bot[1] - sy) - 6],
        ['mirror', sy > top[1] && sy < bot[1] ? Math.abs(top[0] - sx) : 999],
        ['person', Math.abs(sy - person[1]) < personH / 2 + 10 ? Math.abs(person[0] - sx) - 6 : 999],
      ];
      cand.sort((a, b) => a[1] - b[1]);
      if (cand[0][1] > 30) return;
      const t = cand[0][0];
      drag.current = { target: t, grab: t === 'person' ? w[0] - s.D : t === 'mirror' ? w[1] - s.bottom : 0 };
      setFocused(t);
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
      return;
    }
    const d = drag.current;
    if (phase === 'up') {
      if (d) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (!d) return;
    const val = d.target === 'person' ? w[0] - d.grab : d.target === 'mirror' ? w[1] - d.grab : w[1];
    setS((prev) => moveTarget(prev, d.target, val));
  };

  const onKey = (e: KeyboardEvent) => {
    const order: Target[] = ['person', 'top', 'bottom', 'mirror'];
    const cur = focused ?? 'person';
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const next = order[(order.indexOf(cur) + 1) % order.length];
      setFocused(next);
      setLive(`נבחר: ${TARGET_HE[next]}.`);
      return;
    }
    const step = e.shiftKey ? 0.1 : 0.01;
    let delta = 0;
    if (cur === 'person') {
      if (e.key === 'ArrowLeft') delta = -step;
      else if (e.key === 'ArrowRight') delta = step;
    } else if (e.key === 'ArrowUp') delta = step;
    else if (e.key === 'ArrowDown') delta = -step;
    if (!delta) return;
    e.preventDefault();
    const base = cur === 'person' ? s.D : cur === 'top' ? s.top : s.bottom;
    const next = moveTarget(s, cur, base + delta);
    setFocused(cur);
    setS(next);
    setLive(describe(next));
  };

  return (
    <SimShell
      fig={props.id}
      label={`מבט מהצד על מראה שתלויה על קיר. ${describe(s)} המראה הקצרה ביותר שבה הוא רואה את כל גופו ארוכה ${fmt(need.length)} מטר, מגובה ${fmt(need.bottom)} עד ${fmt(need.top)} מטר.`}
      canvasRef={canvasRef}
      aspect={(X1 - X0) / (Y1 - Y0)}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        span.current = null;
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            מרחק מהמראה: <b class="q">{fmt(s.D)} מ'</b>
          </span>
          <span>
            המראה: <b class="q">מ־{fmt(s.bottom)} עד {fmt(s.top)} מ'</b>, אורך <b class="q">{fmt(length)} מ'</b>
          </span>
          <span>
            נראה במראה: <b class="q">{!seen ? 'כלום' : whole ? 'כל הגוף' : `מ־${fmt(seen[0])} עד ${fmt(seen[1])} מ'`}</b>
          </span>
          <span>
            המראה הדרושה: <b class="q">{fmt(need.length)} מ'</b>, מ־<b class="q">{fmt(need.bottom)}</b> עד <b class="q">{fmt(need.top)} מ'</b>
          </span>
        </>
      }
      controls={
        <>
          <Slider label="גובה האדם H" min={1.0} max={2.0} step={0.01} value={s.H} format={(v) => `${fmt(v)} מ'`} onChange={(v) => setS(settle({ ...s, H: v, e: v - (s.H - s.e) }))} />
          <Slider label="גובה העיניים e" min={c2(0.88 * s.H)} max={s.H - 0.05} step={0.01} value={s.e} format={(v) => `${fmt(v)} מ'`} onChange={(v) => setS(settle({ ...s, e: v }))} />
          <Slider label="מרחק מהמראה" min={0.4} max={2.5} step={0.05} value={s.D} format={(v) => `${fmt(v)} מ'`} onChange={(v) => setS(settle({ ...s, D: v }))} />
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="קרניים אל העין" on={s.rays} onChange={(v) => setS({ ...s, rays: v })} />
            <Toggle label="המראה הדרושה" on={s.need} onChange={(v) => setS({ ...s, need: v })} />
          </div>
          <p class="hint">גררו את האדם, את קצוות המראה או את המראה כולה. במקלדת: Enter בוחר מה להזיז, והחצים מזיזים.</p>
        </>
      }
    />
  );
}
