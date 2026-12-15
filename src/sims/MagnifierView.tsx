/**
 * The magnifying glass of lesson 5.5. Units are centimetres; a converging lens at x = 0, an eye just behind
 * it, a small object arrow at x = −u. Inside the focal length the image is virtual, upright and enlarged
 * (physics/lens imageOf): two special rays from the tip leave the lens diverging, their dotted backward
 * extensions meet at the image, and the ray that reaches the eye is drawn bold. Outside the focal length the
 * image becomes real and inverted, behind the eye, and the figure says so.
 *
 * `angles` (a beyond-Bagrut layer, labelled so) adds the angle under which the eye sees the image, against
 * the angle of the same object at the near point, 25 cm from the eye (physics/viewing magnifier).
 *
 * Steps drive it with { u, f, angles }. The object is dragged along the axis, or moved with the arrow keys.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imageOf, outAt, traceThinLens, type ThinLens } from '~/physics/lens';
import { magnifier } from '~/physics/viewing';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { axisMark, extension, lensGlyph, objectArrow, opticalAxis, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  inside: 'הציבו את העצם בין המוקד לעדשה. איזו דמות התקבלה?',
  big: 'קרבו את העצם אל המוקד עד שההגדלה גדולה מ־6. לאן זזה הדמות?',
  near: 'הציבו את העצם כך שהדמות תהיה 25 ס"מ מהעין.',
  outside: 'הרחיקו את העצם אל מעבר למוקד. מה קרה לדמות?',
};

const X0 = -44;
const X1 = 14;
const Y = 17;
const OX = (X0 + X1) / 2;
const EYE: Vec2 = [1.5, 0];
const NEAR = 25;
const HALF = 5;

interface State {
  u: number;
  f: number;
  angles: boolean;
}

export interface MagnifierViewProps {
  id: string;
  u?: number;
  f?: number;
  /** object height [cm] */
  h?: number;
  angles?: boolean;
  /** offer the beyond-Bagrut angle layer (default true) */
  pickAngles?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const clampU = (u: number, f: number) => clamp(Math.round(u * 10) / 10, 1, 2 * f);
const fmt = (x: number, d = 1) => (Math.abs(x) < 0.05 ? '0' : x.toFixed(d).replace(/\.0$/, '').replace('-', MINUS));
const degOf = (r: number) => (r * 180) / Math.PI;

const initial = (p: MagnifierViewProps): State => ({ u: p.u ?? 4, f: p.f ?? 6, angles: p.angles ?? false });

export default function MagnifierView(props: MagnifierViewProps) {
  const h = props.h ?? 1.5;
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => {
          const f = typeof st.f === 'number' ? clamp(st.f, 3, 12) : prev.f;
          return {
            f,
            u: typeof st.u === 'number' ? clampU(st.u, f) : clampU(prev.u, f),
            angles: typeof st.angles === 'boolean' ? st.angles : prev.angles,
          };
        });
      }),
    [props.id],
  );

  /* ---- physics */
  const lens: ThinLens = { x: 0, f: s.f, half: HALF };
  const im = imageOf(s.u, s.f, h);
  const g = magnifier(s.f, s.u, h, NEAR, EYE[0]);
  const virtual = !im.atInfinity && !im.real;
  const tip: Vec2 = [im.v, im.h];
  // the distance of the image from the eye, which sits EYE[0] behind the lens
  const fromEye = virtual ? -im.v + EYE[0] : NaN;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (virtual) mark('inside');
    if (virtual && im.m > 6) mark('big');
    if (virtual && Math.abs(-im.v - NEAR) < 0.8) mark('near');
    if (!im.atInfinity && im.real) mark('outside');
  }, [s, virtual, im.m, im.v, im.real, im.atInfinity, props.id, props.tasks]);

  const viewOf = (view: View): View => ({ ...view, ox: OX, oy: 0, ppm: Math.min(view.w / (X1 - X0), view.h / (2 * Y)) });

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const L = S([0, 0]);
    opticalAxis(ctx, p, L[1], 0, view.w);
    lensGlyph(ctx, p, L[0], S([0, HALF])[1], S([0, -HALF])[1], true, { glass: true });
    axisMark(ctx, p, S([-s.f, 0])[0], L[1], 'F');
    axisMark(ctx, p, S([s.f, 0])[0], L[1], 'F′');

    const O: Vec2 = [-s.u, h];
    const wide: ThinLens = { ...lens, half: Infinity };
    const par = traceThinLens(wide, O, 0);
    const cen = traceThinLens(wide, O, -h / -s.u);
    for (const r of [par, cen]) {
      ray(ctx, S(O), S(r.hit), { color: p.ray, width: 1.8, every: 0 });
      ray(ctx, S(r.hit), S(outAt(r, X1)), { color: p.rayTrans, width: 1.8, every: 70 });
      if (virtual) extension(ctx, S(r.hit), S(outAt(r, Math.max(tip[0], X0 - 5))), p.rayTrans);
    }

    if (virtual) {
      const onScreen = tip[0] > X0 + 1 && Math.abs(tip[1]) < Y - 1;
      if (onScreen) {
        objectArrow(ctx, p, S([tip[0], 0]), S(tip), 'virtual');
        label(ctx, p, 'דמות מדומה', S(tip)[0], S(tip)[1] - 14, { color: p.accent, size: 12, weight: 700 });
        // the ray that reaches the eye, and its extension back to the image
        const yLens = EYE[1] + ((0 - EYE[0]) * (tip[1] - EYE[1])) / (tip[0] - EYE[0]);
        if (Math.abs(yLens) <= HALF) {
          ray(ctx, S(O), S([0, yLens]), { color: p.ray, width: 2.8, every: 0 });
          ray(ctx, S([0, yLens]), S(EYE), { color: p.rayTrans, width: 2.8, every: 0 });
        }
      } else {
        label(ctx, p, `הדמות רחוקה משמאל: ${fmt(-im.v)} ס"מ לפני העדשה ←`, 16, 20, { color: p.accent, size: 12, align: 'left', weight: 700 });
      }
    } else if (im.atInfinity) {
      label(ctx, p, 'העצם במוקד: הקרניים יוצאות מקבילות', 16, 20, { color: p.ink2, size: 12, align: 'left', weight: 700 });
    } else {
      label(ctx, p, 'העצם מחוץ למוקד: הדמות ממשית והפוכה, מאחורי העין', 16, 20, { color: p.neg, size: 12, align: 'left', weight: 700 });
    }

    objectArrow(ctx, p, S([-s.u, 0]), S(O), 'object', focused);
    drawEye(ctx, p, S(EYE));

    // beyond the Bagrut: the angle under which the eye sees the image, and the naked-eye angle at the near point
    if (s.angles && virtual) {
      const E = S(EYE);
      const r = 0.42 * Math.min(V.ppm * 20, 120);
      arc(ctx, p, E, r, g.angleWith, p.accent, 'θ');
      const ghostX = EYE[0] - NEAR;
      ctx.save();
      ctx.globalAlpha = 0.45;
      objectArrow(ctx, p, S([ghostX, 0]), S([ghostX, h]), 'object');
      ctx.restore();
      label(ctx, p, '25 ס"מ', S([ghostX, 0])[0], L[1] + 32, { color: p.ink3, size: 11, weight: 600 }, false);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.ink2, 0.6);
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      const gt = S([ghostX, h]);
      ctx.moveTo(gt[0], gt[1]);
      ctx.lineTo(E[0], E[1]);
      ctx.stroke();
      ctx.restore();
      arc(ctx, p, E, r * 1.5, g.angleNaked, p.ink2, 'θ₀');
    }
  };

  /** an arc at the eye from the axis (pointing left) up by `ang` radians */
  const arc = (ctx: CanvasRenderingContext2D, p: Palette, c: Pt, r: number, ang: number, color: string, text: string) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(c[0], c[1], r, Math.PI, Math.PI + ang, false);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, text, c[0] - (r + 12) * Math.cos(ang / 2), c[1] - (r + 12) * Math.sin(ang / 2), { color, size: 12, weight: 700 }, false);
  };

  const drawEye = (ctx: CanvasRenderingContext2D, p: Palette, at: Pt) => {
    ctx.save();
    ctx.translate(at[0] + 8, at[1]);
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 2;
    ctx.fillStyle = p.paper;
    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.quadraticCurveTo(2, -11, 14, 0);
    ctx.quadraticCurveTo(2, 11, -12, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = p.ink2;
    ctx.beginPath();
    ctx.arc(-4, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    label(ctx, p, 'עין', at[0] + 10, at[1] + 22, { color: p.ink2, size: 12, weight: 700 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * Y, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) => {
    const i = imageOf(st.u, st.f, h);
    if (i.atInfinity) return `העצם במוקד, ${fmt(st.u)} ס"מ מהעדשה: הקרניים יוצאות מקבילות.`;
    if (i.real) return `העצם ${fmt(st.u)} ס"מ מהעדשה, מחוץ למוקד: הדמות ממשית והפוכה, ${fmt(i.v)} ס"מ אחרי העדשה.`;
    return `העצם ${fmt(st.u)} ס"מ מהעדשה, בתוך המוקד: דמות מדומה, ישרה, מוגדלת פי ${fmt(i.m, 1)}, ${fmt(-i.v)} ס"מ לפני העדשה.`;
  };

  const setU = (u: number) => {
    const next = { ...s, u: clampU(u, s.f) };
    setS(next);
    return next;
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v) return;
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const [wx] = toWorld(viewOf(v), e.clientX - r.left, e.clientY - r.top);
    if (phase === 'down') {
      drag.current = true;
      setFocused(true);
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = false;
      return;
    }
    if (drag.current) setU(-wx);
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 1 : 0.1;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setFocused(true);
    setLive(describe(setU(s.u + (e.key === 'ArrowLeft' ? step : -step))));
  };

  return (
    <SimShell
      fig={props.id}
      label={`זכוכית מגדלת שרוחק המוקד שלה ${fmt(s.f)} ס"מ, והעין צמודה אליה. ${describe(s)}`}
      canvasRef={canvasRef}
      aspect={(X1 - X0) / (2 * Y)}
      live={live}
      tasks={tasks}
      cursor="ew-resize"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            <b class="q">u = {fmt(s.u)} ס"מ</b>
          </span>
          <span>
            <b class="q">v = {im.atInfinity ? '∞' : `${fmt(im.v)} ס"מ`}</b>
          </span>
          <span>
            <b class="q">m = {im.atInfinity ? '∞' : fmt(im.m, 2)}</b>
          </span>
          <span>
            הדמות: <b class="q">{im.atInfinity ? 'אין' : `${im.real ? 'ממשית' : 'מדומה'}, ${im.upright ? 'ישרה' : 'הפוכה'}, ${im.enlarged ? 'מוגדלת' : 'מוקטנת'}`}</b>
          </span>
          {virtual && (
            <span>
              מרחק הדמות מהעין: <b class="q">{fmt(fromEye)} ס"מ</b>
            </span>
          )}
          {s.angles && virtual && (
            <span>
              העשרה: <b class="q">θ = {fmt(degOf(g.angleWith))}°, θ₀ = {fmt(degOf(g.angleNaked))}°, הגדלה זוויתית {fmt(g.M, 2)}</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <Slider label="מרחק העצם u" min={1} max={2 * s.f} step={0.1} value={s.u} format={(v) => `${fmt(v)} ס"מ`} onChange={(v) => setU(v)} />
          <Slider label="רוחק המוקד f" min={3} max={12} step={0.5} value={s.f} format={(v) => `${fmt(v)} ס"מ`} onChange={(v) => setS({ ...s, f: v, u: clampU(s.u, v) })} />
          {props.pickAngles !== false && (
            <div class="group" role="group" aria-label="העשרה">
              <Toggle label="זוויות הראייה (העשרה, מעבר לבגרות)" on={s.angles} onChange={(v) => setS({ ...s, angles: v })} />
            </div>
          )}
          <p class="hint">גררו את העצם לאורך הציר, או בחרו את האיור והזיזו אותו בחצים ימינה ושמאלה.</p>
        </>
      }
    />
  );
}
