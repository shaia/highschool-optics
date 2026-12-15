/**
 * The viewing region of lesson 5.5. Units are centimetres; a converging lens of finite aperture sits at
 * x = 0, an object arrow stands at x = −u, and its image (real or virtual) is drawn from the lens equation.
 *
 * Light from the tip of the object fills the lens and leaves it as a cone: for a real image the cone
 * closes at the image and opens again beyond it; for a virtual image it opens from the lens as if from the
 * image. The shaded region (physics/viewing viewingRegion) is where an eye sees the tip of the image;
 * `whole` adds the region from which both the tip and the base are seen. The student drags the eye (or a
 * screen, with `tool: 'screen'`) and the object; the eye glyph fills, and a caption beside it says
 * whether it sees all, part or none of the image (physics/viewing seenPart), so the state is never
 * colour-only. On a screen the light of the tip is a patch (lightSpan), a point only on the image plane.
 *
 * Steps drive it with { u, half, eye: [x, y], tool, whole, rays }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imageOf, imagePoint, seesImage, traceThinLens, outAt, type ThinLens } from '~/physics/lens';
import { lightSpan, seenPart, viewingRegion } from '~/physics/viewing';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { axisMark, extension, lensGlyph, objectArrow, opticalAxis, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  between: 'הציבו את העין בין העדשה לבין הדמות הממשית, על הציר. האם העין רואה את הדמות?',
  'off-axis': 'מצאו מקום רחוק מהציר שממנו העין רואה את קצה הדמות.',
  whole: 'מצאו מקום שממנו העין רואה את כל הדמות.',
  aperture: 'שנו את קוטר העדשה. האם הדמות גדלה? מה השתנה?',
  sharp: 'הזיזו את המסך עד שהדמות עליו חדה. איפה הוא נמצא?',
  virtual: 'קרבו את העצם אל בין המוקד לעדשה, והציבו את העין כך שתראה את הדמות המדומה.',
};

/** world window [cm] */
const X0 = -42;
const X1 = 110;
const Y = 34;
const OX = (X0 + X1) / 2;

type Tool = 'eye' | 'screen';

interface State {
  u: number;
  /** half the aperture [cm] */
  half: number;
  eye: Vec2;
  tool: Tool;
  whole: boolean;
  rays: boolean;
}

export interface ViewingZoneProps {
  id: string;
  /** focal length [cm] (converging) */
  f?: number;
  /** object height [cm] */
  h?: number;
  u?: number;
  half?: number;
  eye?: [number, number];
  tool?: Tool;
  whole?: boolean;
  rays?: boolean;
  /** offer the eye/screen switch (default true) */
  pickTool?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r1 = (x: number) => Math.round(x * 2) / 2;
const clampU = (u: number) => clamp(r1(u), 4, 40);
const clampHalf = (h: number) => clamp(r1(h), 2, 12);
const clampEye = (e: Vec2): Vec2 => [clamp(r1(e[0]), 2, X1 - 3), clamp(r1(e[1]), -Y + 3, Y - 3)];
const fmt = (x: number, d = 1) => (Math.abs(x) < 0.05 ? '0' : x.toFixed(d).replace(/\.0$/, '').replace('-', MINUS));
const isVec = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number');

const initial = (p: ViewingZoneProps): State => ({
  u: p.u ?? 25,
  half: p.half ?? 6,
  eye: p.eye ?? [95, 0],
  tool: p.tool ?? 'eye',
  whole: p.whole ?? false,
  rays: p.rays ?? true,
});

export default function ViewingZone(props: ViewingZoneProps) {
  const f = props.f ?? 15;
  const h = props.h ?? 5;
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState<'eye' | 'obj' | null>(null);
  const drag = useRef<'eye' | 'obj' | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          u: typeof st.u === 'number' ? clampU(st.u) : prev.u,
          half: typeof st.half === 'number' ? clampHalf(st.half) : prev.half,
          eye: isVec(st.eye) ? clampEye(st.eye) : prev.eye,
          tool: st.tool === 'eye' || st.tool === 'screen' ? st.tool : prev.tool,
          whole: typeof st.whole === 'boolean' ? st.whole : prev.whole,
          rays: typeof st.rays === 'boolean' ? st.rays : prev.rays,
        }));
      }),
    [props.id],
  );

  /* ---- physics */
  const lens: ThinLens = { x: 0, f, half: s.half };
  const im = imageOf(s.u, f, h);
  const tip = imagePoint(lens, [-s.u, h]);
  const base = imagePoint(lens, [-s.u, 0]);
  const real = !im.atInfinity && im.real;
  const part = im.atInfinity ? 0 : seenPart(lens, base, tip, s.eye);
  const seesTip = !im.atInfinity && seesImage(lens, tip, s.eye);
  const spot = lightSpan(lens, tip, s.eye[0]);
  const sharp = s.tool === 'screen' && real && Math.abs(s.eye[0] - im.v) < 1.2;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.tool === 'eye') {
      if (real && s.eye[0] < im.v - 3 && Math.abs(s.eye[1]) < s.half) mark('between');
      if (seesTip && Math.abs(s.eye[1]) > s.half + 4) mark('off-axis');
      if (part >= 0.999) mark('whole');
      if (!real && !im.atInfinity && seesTip) mark('virtual');
    }
    if (s.half !== initial(props).half) mark('aperture');
    if (sharp) mark('sharp');
  }, [s, real, seesTip, part, sharp, im.v, props.id, props.tasks]);

  /** the middle line of a viewing region: the line from the centre of the lens through the image point */
  const lineMid = (I: Vec2, x: number) => (I[1] / I[0]) * x;

  const viewOf = (view: View): View => ({ ...view, ox: OX, oy: 0, ppm: Math.min(view.w / (X1 - X0), view.h / (2 * Y)) });

  const status = () => {
    if (im.atInfinity) return 'העצם במוקד: אין דמות';
    if (part >= 0.999) return 'רואה את כל הדמות';
    if (part > 0) return 'רואה רק חלק מהדמות';
    return 'לא רואה את הדמות';
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const L = S([0, 0]);
    opticalAxis(ctx, p, L[1], 0, view.w);

    // the regions: where the tip is seen, and (optionally) where the whole image is seen
    const poly = (pts: Vec2[]) => {
      ctx.beginPath();
      pts.forEach((q, i) => {
        const [x, y] = S(q);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
    };
    if (!im.atInfinity) {
      const regTip = viewingRegion(lens, tip, X1);
      const regBase = viewingRegion(lens, base, X1);
      if (regTip.length) {
        ctx.save();
        ctx.fillStyle = withAlpha(p.accent, 0.13);
        poly(regTip);
        ctx.fill();
        if (s.whole && regBase.length) {
          ctx.clip();
          ctx.fillStyle = withAlpha(p.accent, 0.3);
          poly(regBase);
          ctx.fill();
        }
        ctx.restore();
        // the edges: lines from the rims through the image, dashed
        ctx.save();
        ctx.strokeStyle = withAlpha(p.accent, 0.9);
        ctx.lineWidth = 1.3;
        ctx.setLineDash([6, 5]);
        for (const rim of [s.half, -s.half]) {
          const a = S([0, rim]);
          const far = rim + ((tip[1] - rim) / (tip[0] - 0)) * X1;
          const b = S([X1, far]);
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
          ctx.stroke();
          if (!real) {
            const t = S(tip);
            ctx.globalAlpha = 0.5;
            ctx.beginPath();
            ctx.moveTo(a[0], a[1]);
            ctx.lineTo(t[0], t[1]);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
        }
        ctx.restore();
        const xl = real ? Math.min(X1 - 20, tip[0] + 30) : X1 - 20;
        const lab = S([xl, lineMid(tip, xl)]);
        label(ctx, p, 'מכאן רואים את קצה הדמות', lab[0], clamp(lab[1], 60, view.h - 14), { color: p.accent, size: 12, weight: 700 });
      }
    }

    // the lens with its real aperture, the focal points
    lensGlyph(ctx, p, L[0], S([0, s.half])[1], S([0, -s.half])[1], true);
    axisMark(ctx, p, S([-f, 0])[0], L[1], 'F');
    axisMark(ctx, p, S([f, 0])[0], L[1], 'F′');

    // rays from the tip of the object, across the whole aperture
    if (s.rays && !im.atInfinity) {
      const n = 5;
      for (let i = 0; i < n; i++) {
        const yh = -s.half + (2 * s.half * i) / (n - 1);
        const r = traceThinLens({ ...lens, half: Infinity }, [-s.u, h], (yh - h) / s.u);
        const end = s.tool === 'screen' && s.eye[0] > 0 ? s.eye[0] : X1;
        ray(ctx, S([-s.u, h]), S(r.hit), { color: p.ray, width: 1.5, every: 0, power: 0.6 });
        ray(ctx, S(r.hit), S(outAt(r, end)), { color: p.rayTrans, width: 1.5, every: 120, power: 0.6 });
        if (!real && (i === 0 || i === n - 1)) extension(ctx, S(r.hit), S(tip), p.rayTrans);
      }
    }
    // the ray that actually enters the eye: from the tip if the eye sees it, otherwise from the base
    const seen = seesTip ? ([tip, h] as const) : seesImage(lens, base, s.eye) ? ([base, 0] as const) : null;
    if (s.tool === 'eye' && seen) {
      const [I, hy] = seen;
      const yLens = s.eye[1] + ((0 - s.eye[0]) * (I[1] - s.eye[1])) / (I[0] - s.eye[0]);
      ray(ctx, S([-s.u, hy]), S([0, yLens]), { color: p.ray, width: 2.6, every: 0 });
      ray(ctx, S([0, yLens]), S(s.eye), { color: p.rayTrans, width: 2.6, every: 60 });
      if (!real) extension(ctx, S([0, yLens]), S(I), p.rayTrans);
    }

    // object and image
    objectArrow(ctx, p, S([-s.u, 0]), S([-s.u, h]), 'object', focused === 'obj');
    if (!im.atInfinity && Math.abs(tip[1]) < Y * 1.5) objectArrow(ctx, p, S(base), S(tip), real ? 'real' : 'virtual');

    if (s.tool === 'eye') drawEye(ctx, p, S(s.eye), part);
    else drawScreen(ctx, p, S);
    label(ctx, p, s.tool === 'eye' ? status() : sharp ? 'הדמות חדה על המסך' : 'על המסך: כתם אור', 14, view.h - 16, { color: p.ink, size: 13, align: 'left', weight: 700 });
  };

  const drawEye = (ctx: CanvasRenderingContext2D, p: Palette, at: Pt, seen: number) => {
    // an eye looking left, toward the lens: an almond with an iris; the iris fills when it sees the image
    ctx.save();
    ctx.translate(at[0], at[1]);
    ctx.strokeStyle = focused === 'eye' ? p.accent : p.ink;
    ctx.lineWidth = focused === 'eye' ? 3 : 2;
    ctx.fillStyle = p.paper;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.quadraticCurveTo(2, -13, 16, 0);
    ctx.quadraticCurveTo(2, 13, -14, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = seen > 0 ? p.accent : p.paper2;
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(-5, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    const text = seen >= 0.999 ? 'רואה הכול' : seen > 0 ? 'רואה חלק' : 'לא רואה';
    label(ctx, p, text, at[0], at[1] + 24, { color: seen > 0 ? p.accent : p.ink2, size: 12, weight: 700 });
  };

  const drawScreen = (ctx: CanvasRenderingContext2D, p: Palette, S: (q: Vec2) => Pt) => {
    const x = s.eye[0];
    const a = S([x, Y - 4]);
    const b = S([x, -Y + 4]);
    ctx.save();
    ctx.strokeStyle = focused === 'eye' ? p.accent : p.ink;
    ctx.lineWidth = focused === 'eye' ? 6 : 5;
    ctx.beginPath();
    ctx.moveTo(a[0] + 3, a[1]);
    ctx.lineTo(b[0] + 3, b[1]);
    ctx.stroke();
    ctx.restore();
    if (spot) {
      const lo = S([x, spot[0]]);
      const hi = S([x, spot[1]]);
      ctx.save();
      ctx.strokeStyle = p.ray;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lo[0] - 3, lo[1]);
      ctx.lineTo(hi[0] - 3, hi[1]);
      ctx.stroke();
      ctx.restore();
    }
    label(ctx, p, 'מסך', a[0] + 3, a[1] - 10, { color: p.ink, size: 12, weight: 700 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * Y, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) => {
    const i = imageOf(st.u, f, h);
    if (i.atInfinity) return 'העצם במישור המוקד: הקרניים יוצאות מקבילות ואין דמות.';
    const where = i.real ? `דמות ממשית ${fmt(i.v)} ס"מ אחרי העדשה` : `דמות מדומה ${fmt(-i.v)} ס"מ לפני העדשה`;
    const tool = st.tool === 'eye' ? `העין במרחק ${fmt(st.eye[0])} ס"מ מהעדשה ובגובה ${fmt(st.eye[1])} ס"מ: ${status()}.` : `המסך במרחק ${fmt(st.eye[0])} ס"מ מהעדשה${sharp ? ': הדמות חדה' : ': כתם אור'}.`;
    return `העצם ${fmt(st.u)} ס"מ לפני העדשה. ${where}. ${tool}`;
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v) return;
    const V = viewOf(v);
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const w = toWorld(V, sx, sy) as Vec2;
    if (phase === 'down') {
      const objTop = toScreen(V, -s.u, h / 2);
      const eye = toScreen(V, s.eye[0], s.eye[1]);
      const dObj = Math.hypot(objTop[0] - sx, objTop[1] - sy);
      const dEye = s.tool === 'screen' ? Math.abs(eye[0] - sx) : Math.hypot(eye[0] - sx, eye[1] - sy);
      drag.current = dObj < dEye && dObj < 60 ? 'obj' : 'eye';
      setFocused(drag.current);
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (drag.current === 'obj') setS((prev) => ({ ...prev, u: clampU(-w[0]) }));
    else if (drag.current === 'eye') setS((prev) => ({ ...prev, eye: clampEye(prev.tool === 'screen' ? [w[0], 0] : w) }));
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    const d: Record<string, Vec2> = { ArrowUp: [0, step], ArrowDown: [0, -step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
    if (!d[e.key]) return;
    e.preventDefault();
    const next = { ...s, eye: clampEye([s.eye[0] + d[e.key][0], s.tool === 'screen' ? 0 : s.eye[1] + d[e.key][1]]) };
    setFocused('eye');
    setS(next);
    setLive(describe(next));
  };

  return (
    <SimShell
      fig={props.id}
      label={`עדשה מרכזת שרוחק המוקד שלה ${f} ס"מ וקוטרה ${fmt(2 * s.half)} ס"מ. ${describe(s)} האזור המוצלל הוא האזור שממנו העין רואה את קצה הדמות.`}
      canvasRef={canvasRef}
      aspect={(X1 - X0) / (2 * Y)}
      live={live}
      tasks={tasks}
      cursor="grab"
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
          <span>
            {s.tool === 'eye' ? 'העין' : 'המסך'}: <b class="q">x = {fmt(s.eye[0])} ס"מ{s.tool === 'eye' ? `, y = ${fmt(s.eye[1])} ס"מ` : ''}</b>
          </span>
          {s.tool === 'screen' && spot && (
            <span>
              גובה הכתם של קצה הדמות: <b class="q">{fmt(spot[1] - spot[0])} ס"מ</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <Slider label="מרחק העצם u" min={4} max={40} step={0.5} value={s.u} format={(v) => `${fmt(v)} ס"מ`} onChange={(v) => setS({ ...s, u: clampU(v) })} />
          <Slider label="קוטר העדשה" min={4} max={24} step={1} value={2 * s.half} format={(v) => `${v} ס"מ`} onChange={(v) => setS({ ...s, half: clampHalf(v / 2) })} />
          <div class="group" role="group" aria-label="תצוגה">
            {props.pickTool !== false && (
              <>
                <Toggle label="עין" on={s.tool === 'eye'} onChange={() => setS({ ...s, tool: 'eye' })} />
                <Toggle label="מסך" on={s.tool === 'screen'} onChange={() => setS({ ...s, tool: 'screen', eye: [s.eye[0], 0] })} />
              </>
            )}
            <Toggle label="אזור שממנו רואים את כל הדמות" on={s.whole} onChange={(v) => setS({ ...s, whole: v })} />
            <Toggle label="קרניים" on={s.rays} onChange={(v) => setS({ ...s, rays: v })} />
          </div>
          <p class="hint">גררו את העין (או את המסך) ואת העצם. במקלדת: החצים מזיזים את העין.</p>
        </>
      }
    />
  );
}
