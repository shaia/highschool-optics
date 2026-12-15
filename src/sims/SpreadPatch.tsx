/**
 * Why a lamp looks dimmer from further away (lesson 1.2). A small lamp shines through a square window
 * (20 cm × 20 cm) in a card 1 m away; the rays through the window go on in straight lines and spread out.
 *
 * The upper band is a side view: the lamp, the card with its window, the cone of rays through it and a screen
 * at distance d that the student drags (or, with `multi`, screens at 2 m and 3 m together). A tick every 20 cm
 * on each screen shows how many window-sized squares the patch spans. The lower band is a front view of the
 * window and of each screen: a grid of 20 cm squares with the lit patch on it, and under it the share of the
 * light that each square gets (physics/rays-beams squaresCovered, lightPerArea, on light-basics patchSide).
 * Twice as far, the same light covers 4 squares, so each square gets a quarter.
 *
 * Steps drive it with { d, multi }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { patchSide } from '~/physics/light-basics';
import { lightPerArea, squaresCovered } from '~/physics/rays-beams';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { lampGlyph, opaqueBody, ray, screenGlyph, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const TASK_LABEL: Record<string, string> = {
  two: 'הזיזו את המסך למרחק 2 m. על כמה משבצות נופל האור, וכמה אור מקבלת כל משבצת?',
  three: 'הזיזו את המסך למרחק 3 m. פי כמה ירד האור שמקבלת כל משבצת?',
  multi: 'הציגו שלושה מרחקים יחד: 1 m, 2 m ו־3 m.',
};

/** the window: side S0 at distance D0 [m] */
const D0 = 1;
const S0 = 0.2;
const DMIN = 1.2;
const DMAX = 4;
/** side view window [m] */
const XA = -0.3;
const XB = 4.35;

interface State {
  d: number;
  multi: boolean;
}

export interface SpreadPatchProps {
  id: string;
  d?: number;
  multi?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const clampD = (d: number) => clamp(Math.round(d * 10) / 10, DMIN, DMAX);
const fmt = (x: number, dp = 1) => x.toFixed(dp).replace(/\.0+$/, '');
const initial = (p: SpreadPatchProps): State => ({ d: clampD(p.d ?? 2), multi: p.multi ?? false });

/** The share of the window's light on one square, as a fraction when it is 1/n², otherwise in percent. */
export function shareText(d: number): string {
  const f = lightPerArea(d, D0);
  const n = Math.round(1 / f);
  if (Math.abs(1 / f - n) < 1e-6) return n === 1 ? 'כל האור' : `1/${n} מהאור`;
  return `${fmt(100 * f, 0)}% מהאור`;
}

export default function SpreadPatch(props: SpreadPatchProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          d: typeof st.d === 'number' ? clampD(st.d) : prev.d,
          multi: typeof st.multi === 'boolean' ? st.multi : prev.multi,
        }));
      }),
    [props.id],
  );

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (!s.multi && Math.abs(s.d - 2) < 1e-9) mark('two');
    if (!s.multi && Math.abs(s.d - 3) < 1e-9) mark('three');
    if (s.multi) mark('multi');
  }, [s, props.id, props.tasks]);

  const screens = (st: State) => (st.multi ? [2, 3] : [st.d]);

  /** side-view transform: metres to px, in the upper band */
  const side = (v: View) => {
    const ppm = v.w / (XB - XA);
    const cy = v.h * 0.3;
    return { ppm, S: (x: number, y: number): Pt => [(x - XA) * ppm, cy - y * ppm] };
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { ppm, S } = side(view);
    const list = screens(s);
    const far = Math.max(...list);
    const hf = patchSide(S0, D0, far) / 2;

    // the cone through the window, shaded, and its edge rays
    ctx.save();
    ctx.fillStyle = withAlpha(p.ray, 0.2);
    const c = [S(D0, S0 / 2), S(far, hf), S(far, -hf), S(D0, -S0 / 2)];
    ctx.beginPath();
    c.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    for (const y of [S0 / 2, -S0 / 2, 0]) ray(ctx, S(0, 0), S(far, (y * far) / D0), { color: p.ray, width: y === 0 ? 1.4 : 2, every: 120, power: y === 0 ? 0.5 : 1 });
    // light that the card stops
    for (const y of [0.25, 0.4, -0.25, -0.4]) ray(ctx, S(0, 0), S(D0 - 0.02, y), { color: p.ray, width: 1.2, every: 0, power: 0.15 });

    // the card with its window
    const cardH = 0.45;
    opaqueBody(ctx, p, [S(D0 - 0.02, cardH), S(D0 + 0.02, cardH), S(D0 + 0.02, S0 / 2), S(D0 - 0.02, S0 / 2)]);
    opaqueBody(ctx, p, [S(D0 - 0.02, -S0 / 2), S(D0 + 0.02, -S0 / 2), S(D0 + 0.02, -cardH), S(D0 - 0.02, -cardH)]);
    const cl = S(D0, -cardH - 0.08);
    label(ctx, p, 'חלון 20 ס"מ, במרחק 1 m', cl[0], cl[1], { color: p.ink, size: 12, weight: 700 });

    // the screens: ticks every 20 cm, the lit patch
    list.forEach((d) => {
      const hh = Math.min(0.5, (view.h * 0.27) / ppm);
      screenGlyph(ctx, p, S(d + 0.03, hh), S(d + 0.03, -hh), !s.multi && focused);
      const half = patchSide(S0, D0, d) / 2;
      ctx.save();
      ctx.strokeStyle = p.ray;
      ctx.lineWidth = 6;
      const a = S(d, half);
      const b = S(d, -half);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 1.2;
      // a tick at every 20 cm, counted from the edge of the patch, so the patch spans whole squares
      for (let k = -20; k <= 20; k++) {
        const y = half - k * S0;
        if (Math.abs(y) > hh + 1e-9) continue;
        const q = S(d + 0.06, y);
        ctx.beginPath();
        ctx.moveTo(q[0], q[1]);
        ctx.lineTo(q[0] + 7, q[1]);
        ctx.stroke();
      }
      ctx.restore();
      const t = S(d, -hh - 0.08);
      label(ctx, p, `${fmt(d)} m`, t[0], t[1], { color: p.ink, size: 12, weight: 700 }, false);
    });
    lampGlyph(ctx, p, S(0, 0));
    const ll = S(0, -0.2);
    label(ctx, p, 'נורה', ll[0], ll[1], { color: p.ink, size: 12, weight: 700 });

    // the front views
    const boxes = [D0, ...list];
    const top = view.h * 0.64;
    const bandH = view.h * 0.36 - 8;
    const cell = Math.max(8, Math.min(22, (bandH - 46) / 5, view.w / (boxes.length * 6.5)));
    boxes.forEach((d, i) => {
      const cx = ((i + 0.5) * view.w) / boxes.length;
      frontView(ctx, p, cx, top, cell, d);
    });
  };

  const frontView = (ctx: CanvasRenderingContext2D, p: Palette, cx: number, top: number, cell: number, d: number) => {
    const n = 5;
    const x0 = cx - (n * cell) / 2;
    const side = (patchSide(S0, D0, d) / S0) * cell;
    ctx.save();
    // the lit patch, centred
    ctx.fillStyle = withAlpha(p.ray, Math.max(0.12, 0.9 * lightPerArea(d, D0)));
    ctx.fillRect(cx - side / 2, top + (n * cell) / 2 - side / 2, side, side);
    ctx.strokeStyle = p.ray;
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - side / 2, top + (n * cell) / 2 - side / 2, side, side);
    // the grid of window-sized squares, lined up with the edge of the patch, inside a box of n × n cells
    ctx.strokeStyle = withAlpha(p.ink, 0.45);
    ctx.lineWidth = 1;
    const box = n * cell;
    const y0 = top;
    const start = cx - side / 2;
    const ystart = y0 + box / 2 - side / 2;
    ctx.beginPath();
    for (let k = -n; k <= 2 * n; k++) {
      const gx = start + k * cell;
      if (gx >= x0 - 0.5 && gx <= x0 + box + 0.5) {
        ctx.moveTo(gx, y0);
        ctx.lineTo(gx, y0 + box);
      }
      const gy = ystart + k * cell;
      if (gy >= y0 - 0.5 && gy <= y0 + box + 0.5) {
        ctx.moveTo(x0, gy);
        ctx.lineTo(x0 + box, gy);
      }
    }
    ctx.stroke();
    ctx.strokeStyle = p.ink2;
    ctx.strokeRect(x0, y0, box, box);
    ctx.restore();
    const name = d === D0 ? 'החלון, 1 m' : `המסך, ${fmt(d)} m`;
    label(ctx, p, name, cx, top + n * cell + 12, { color: p.ink, size: 12, weight: 700 });
    label(ctx, p, d === D0 ? 'משבצת אחת: כל האור' : `${fmt(squaresCovered(d, D0), 2)} משבצות · בכל משבצת ${shareText(d)}`, cx, top + n * cell + 28, { color: p.ink2, size: 11, weight: 600 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: XB - XA, worldHeight: (XB - XA) / 1.6, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) =>
    screens(st)
      .map((d) => `במרחק ${fmt(d)} מטר הכתם ברוחב ${fmt(100 * patchSide(S0, D0, d), 0)} ס"מ, הוא מכסה ${fmt(squaresCovered(d, D0), 2)} משבצות בגודל החלון, ובכל משבצת ${shareText(d)} שעבר בחלון.`)
      .join(' ');

  const set = (patch: Partial<State>, say = true) => {
    const next = { ...s, ...patch };
    setS(next);
    if (say) setLive(describe(next));
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v || s.multi) return;
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const { ppm } = side(v);
    const x = sx / ppm + XA;
    if (phase === 'down') {
      if (sy > v.h * 0.62 || Math.abs(x - s.d) > 0.4) return;
      drag.current = true;
      setFocused(true);
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = false;
      return;
    }
    if (drag.current) setS((prev) => ({ ...prev, d: clampD(x) }));
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.5 : 0.1;
    const dd = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0;
    if (!dd || s.multi) return;
    e.preventDefault();
    setFocused(true);
    set({ d: clampD(s.d + dd) });
  };

  const side1 = patchSide(S0, D0, s.d);

  return (
    <SimShell
      fig={props.id}
      label={`נורה קטנה מאירה דרך חלון ריבועי בצלע 20 ס"מ שנמצא במרחק 1 מטר. ${describe(s)}`}
      canvasRef={canvasRef}
      aspect={1.6}
      live={live}
      tasks={tasks}
      cursor={s.multi ? 'default' : 'ew-resize'}
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        s.multi ? (
          <span>
            ב־<bdi dir="ltr">2 m</bdi>: 4 משבצות, ובכל אחת 1/4 מהאור. ב־<bdi dir="ltr">3 m</bdi>: 9 משבצות, ובכל אחת 1/9.
          </span>
        ) : (
          <>
            <span>
              מרחק המסך: <b class="q"><bdi dir="ltr">d = {fmt(s.d)} m</bdi></b>
            </span>
            <span>
              צלע הכתם: <b class="q"><bdi dir="ltr">{fmt(100 * side1, 0)} cm</bdi></b>
            </span>
            <span>
              משבצות בגודל החלון: <b class="q"><bdi dir="ltr">{fmt(squaresCovered(s.d, D0), 2)}</bdi></b>
            </span>
            <span>
              בכל משבצת: <b class="q">{shareText(s.d)}</b>
            </span>
          </>
        )
      }
      controls={
        <>
          {!s.multi && <Slider label="מרחק המסך מהנורה" min={DMIN} max={DMAX} step={0.1} value={s.d} format={(v) => `${fmt(v)} m`} onChange={(v) => set({ d: clampD(v) })} />}
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="שלושה מרחקים: 1 m, 2 m, 3 m" on={s.multi} onChange={(v) => set({ multi: v })} />
          </div>
          <p class="hint">גררו את המסך ימינה ושמאלה. במקלדת: החצים מזיזים אותו ב־10 ס"מ (עם Shift ב־50 ס"מ).</p>
        </>
      }
    />
  );
}
