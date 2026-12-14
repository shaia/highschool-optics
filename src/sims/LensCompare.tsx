/**
 * Two lenses with the same |f|, one above the other, for the same object (lesson 4.4): a converging
 * lens (f > 0) on top, a diverging lens (f < 0) below. The student drags the object (in either panel,
 * or with the arrow keys) and compares the images: the converging lens gives a real inverted image
 * beyond F, nothing at F and a virtual enlarged one inside F; the diverging lens gives a virtual,
 * upright, reduced image wherever the object is. Two special rays per lens: parallel and central.
 *
 * Steps drive it with { u, f } (f is |f| here, in cm). Physics from physics/lens.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imageOf, outAt, specialRays, type ThinLens } from '~/physics/lens';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { axisMark, extension, lensGlyph, objectArrow, opticalAxis, ray } from './core/optics';
import SimShell, { Slider, type TaskDef } from './core/SimShell';
import { label, ltr, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  real: 'מצאו מקום שבו העדשה המרכזת נותנת דמות ממשית ומוגדלת. מה נותנת באותו מקום העדשה המפזרת?',
  atF: 'שימו את העצם בדיוק במוקד F. מה קורה בכל אחת מהעדשות?',
  inside: 'קרבו את העצם לתוך המוקד. עכשיו שתי הדמויות מדומות וישרות: במה הן עדיין שונות?',
};

const H = 4;
const WORLD_W = 84;
const PANEL_H = 26;
const OX = -6;
const UMAX = 46;

interface State {
  u: number;
  /** |f| in cm */
  F: number;
}

export interface LensCompareProps {
  id: string;
  u?: number;
  /** |f| of both lenses [cm] */
  f?: number;
  pickF?: boolean;
  tasks?: string[];
}

const clampU = (u: number) => Math.max(1, Math.min(UMAX, Math.round(u * 2) / 2));
const clampF = (f: number) => Math.max(5, Math.min(15, Math.round(Math.abs(f))));
const initial = (p: LensCompareProps): State => ({ u: clampU(p.u ?? 30), F: clampF(p.f ?? 10) });
const num = (x: number, d = 2) => Number(x.toFixed(d)).toString().replace('-', MINUS);

function natureHe(u: number, f: number): string {
  const im = imageOf(u, f);
  if (im.atInfinity) return 'אין דמות: הקרניים יוצאות מקבילות';
  const size = Math.abs(Math.abs(im.m) - 1) < 1e-6 ? 'שווה בגודלה לעצם' : Math.abs(im.m) > 1 ? 'מוגדלת' : 'מוקטנת';
  return `${im.real ? 'ממשית' : 'מדומה'}, ${im.upright ? 'ישרה' : 'הפוכה'}, ${size}`;
}

export default function LensCompare(props: LensCompareProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          u: typeof st.u === 'number' ? clampU(st.u) : prev.u,
          F: typeof st.f === 'number' ? clampF(st.f) : prev.F,
        }));
      }),
    [props.id],
  );

  const conv = imageOf(s.u, s.F, H);
  const div = imageOf(s.u, -s.F, H);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (conv.real && conv.enlarged && !conv.atInfinity) mark('real');
    if (conv.atInfinity) mark('atF');
    if (s.u < s.F - 0.5) mark('inside');
  }, [s, props.id, props.tasks, conv]);

  const view0 = (v: View): View => ({ ...v, ox: OX, oy: 0 });

  const drawPanel = (fi: FrameInfo, top: boolean) => {
    const { ctx, palette: p } = fi;
    const view = view0(fi.view);
    const yc = top ? PANEL_H / 2 : -PANEL_H / 2;
    const S = (x: number, y: number) => toScreen(view, x, y + yc);
    const Sv = (q: Vec2) => S(q[0], q[1]);
    const xL = view.ox - view.w / 2 / view.ppm;
    const xR = view.ox + view.w / 2 / view.ppm;
    const f = top ? s.F : -s.F;
    const im = top ? conv : div;
    const y0 = S(0, PANEL_H / 2)[1];
    const y1 = S(0, -PANEL_H / 2)[1];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y0, view.w, y1 - y0);
    ctx.clip();
    const yAxis = S(0, 0)[1];
    opticalAxis(ctx, p, yAxis, 0, view.w);
    lensGlyph(ctx, p, S(0, 0)[0], S(0, 10)[1], S(0, -10)[1], top);
    axisMark(ctx, p, S(-s.F, 0)[0], yAxis, 'F');
    axisMark(ctx, p, S(s.F, 0)[0], yAxis, 'F′');
    axisMark(ctx, p, S(-2 * s.F, 0)[0], yAxis, '2F', p.ink3);
    axisMark(ctx, p, S(2 * s.F, 0)[0], yAxis, '2F′', p.ink3);

    const lens: ThinLens = { x: 0, f, half: Infinity };
    const P: Vec2 = [-s.u, H];
    const r = specialRays(lens, P);
    const cols = [p.ray, p.rayRefl];
    [r.parallel, r.centre].forEach((rr, k) => {
      ray(ctx, Sv(P), Sv(rr.hit), { color: cols[k], width: 2 });
      ray(ctx, Sv(rr.hit), Sv(outAt(rr, xR)), { color: cols[k], width: 2 });
      // a virtual image: the outgoing rays diverge, and their backward extensions meet at it
      if (!im.atInfinity && !im.real) extension(ctx, Sv(rr.hit), Sv(outAt(rr, Math.max(xL, Math.min(im.v, -s.F)))), cols[k]);
    });
    objectArrow(ctx, p, S(P[0], 0), Sv(P), 'object', focused);
    if (!im.atInfinity) objectArrow(ctx, p, S(im.v, 0), S(im.v, im.h), im.real ? 'real' : 'virtual');
    else label(ctx, p, 'הדמות באינסוף', S(12, 0)[0], S(0, -7)[1], { color: p.accent, size: 13 });
    ctx.restore();
    // panel title, top-left (the top-right corner belongs to the reset and fullscreen buttons)
    label(ctx, p, `${top ? 'עדשה מרכזת' : 'עדשה מפזרת'}, ${ltr(`f = ${top ? '+' : MINUS}${s.F}`)} ס"מ`, 14, y0 + 16, { color: p.ink2, size: 13, align: 'left' });
    if (!top) {
      ctx.save();
      ctx.strokeStyle = p.rule;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.lineTo(view.w, y0);
      ctx.stroke();
      ctx.restore();
    }
  };

  const draw = (fi: FrameInfo) => {
    drawPanel(fi, true);
    drawPanel(fi, false);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: WORLD_W, worldHeight: 2 * PANEL_H, animate: false });
  useEffect(invalidate, [s, focused]);

  const say = (st: State) => {
    setLive(`העצם במרחק ${num(st.u, 1)} סנטימטר. בעדשה המרכזת: ${natureHe(st.u, st.F)}. בעדשה המפזרת: ${natureHe(st.u, -st.F)}.`);
  };
  const setU = (u: number) => setS((prev) => ({ ...prev, u: clampU(u) }));

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const raw = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!raw) return;
    const r = c.getBoundingClientRect();
    const [wx] = toWorld(view0(raw), e.clientX - r.left, e.clientY - r.top);
    if (phase === 'down') {
      drag.current = true;
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      drag.current = false;
      say(s);
      return;
    }
    if (drag.current) setU(-wx);
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 0.5;
    let u = s.u;
    if (e.key === 'ArrowLeft') u = clampU(s.u + step);
    else if (e.key === 'ArrowRight') u = clampU(s.u - step);
    else return;
    e.preventDefault();
    const next = { ...s, u };
    setS(next);
    say(next);
  };

  const row = (name: string, im: ReturnType<typeof imageOf>, f: number) => (
    <span>
      {name}:{' '}
      <b class="q">{im.atInfinity ? 'v = ∞' : `v = ${num(im.v)} ס"מ, m = ${num(im.m, 3)}`}</b> ({natureHe(s.u, f)})
    </span>
  );

  return (
    <SimShell
      fig={props.id}
      label={`שתי עדשות שרוחק המוקד שלהן ${s.F} סנטימטר, ועצם במרחק ${num(s.u, 1)} סנטימטר לפני כל אחת. למעלה עדשה מרכזת: ${natureHe(s.u, s.F)}. למטה עדשה מפזרת: ${natureHe(s.u, -s.F)}.`}
      canvasRef={canvasRef}
      aspect={WORLD_W / (2 * PANEL_H)}
      live={live}
      tasks={tasks}
      cursor="ew-resize"
      onKeyDown={onKey}
      onPointerDown={(e) => {
        setFocused(true);
        onPointer(e, 'down');
      }}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            <b class="q">u = {num(s.u, 1)} ס"מ</b>
          </span>
          {row('מרכזת', conv, s.F)}
          {row('מפזרת', div, -s.F)}
        </>
      }
      controls={
        <>
          <Slider
            label="מרחק העצם u"
            min={1}
            max={UMAX}
            step={0.5}
            value={s.u}
            format={(v) => `${v} ס"מ`}
            onChange={(v) => {
              const next = { ...s, u: clampU(v) };
              setS(next);
              say(next);
            }}
          />
          {props.pickF !== false && (
            <Slider
              label="רוחק המוקד |f| של שתי העדשות"
              min={5}
              max={15}
              step={1}
              value={s.F}
              format={(v) => `${v} ס"מ`}
              onChange={(v) => {
                const next = { ...s, F: clampF(v) };
                setS(next);
                say(next);
              }}
            />
          )}
        </>
      }
    />
  );
}
