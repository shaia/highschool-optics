/**
 * The lens-equation lab of lesson 5.3. Units are centimetres; the converging lens is at x = 0 and light
 * travels left to right.
 *
 * Top: the bench. The student drags the object (or moves it with the arrow keys); the special rays,
 * the image and the distances u and v follow, with the nature of the image under the figure.
 * With `hl` the figure becomes the derivation of the equation: it shades the pair of similar triangles
 * of the centre ray (`centre`: h′/h = v/u), the pair at F′ of the parallel ray (`focal`: h′/h = (v − f)/f),
 * or both, and draws only those two rays.
 *
 * Bottom (`graph`): v against u, the hyperbola with its asymptotes u = f and v = f and the line v = u,
 * or m against u (asymptotes u = f and m = 0), or both side by side. A marker rides on the curve with the
 * object.
 *
 * Physics: physics/lens (imageOf, specialRays, outAt) and physics/lens-data (magnificationAt).
 * Steps drive it with { u, f, graph, hl }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imageDistance, imageOf, outAt, specialRays, type LensRay, type ThinLens } from '~/physics/lens';
import { magnificationAt } from '~/physics/lens-data';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo } from './core/canvas';
import { withAlpha } from './core/ink';
import { axisMark, extension, lensGlyph, objectArrow, opticalAxis, ray, type Pt } from './core/optics';
import { drawAxes, drawCurve, drawMarker, insetBox, makePlot, type Box, type Plot } from './core/plot';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  equal: 'מצאו את המקום שבו מרחק הדמות שווה למרחק העצם. כמה מוקדים זה?',
  far: 'קרבו את העצם למוקד עד שהדמות תהיה רחוקה מהעדשה יותר מ־100 ס"מ.',
  virtual: 'הכניסו את העצם אל בין המוקד לעדשה. מה הסימן של v עכשיו?',
  half: 'מצאו את המקום שבו הדמות הפוכה וגובהה חצי מגובה העצם (m = −0.5).',
};

type Graph = 'none' | 'v' | 'm' | 'both';
type Highlight = 'none' | 'centre' | 'focal' | 'both';

interface State {
  u: number;
  f: number;
  graph: Graph;
  hl: Highlight;
}

export interface LensEquationLabProps {
  id: string;
  /** focal length [cm]; also sets the scale of the bench */
  f?: number;
  /** object distance [cm] */
  u?: number;
  /** object height [cm] */
  h?: number;
  graph?: Graph;
  /** the derivation figure: which similar triangles to shade (the object then stays outside f) */
  hl?: Highlight;
  /** show the toggles that switch the graph */
  graphPick?: boolean;
  tasks?: string[];
}

const GRAPHS: Graph[] = ['none', 'v', 'm', 'both'];
const HLS: Highlight[] = ['none', 'centre', 'focal', 'both'];
const isGraph = (x: unknown): x is Graph => typeof x === 'string' && (GRAPHS as string[]).includes(x);
const isHl = (x: unknown): x is Highlight => typeof x === 'string' && (HLS as string[]).includes(x);

const initial = (p: LensEquationLabProps): State => ({
  u: p.u ?? 40,
  f: p.f ?? 15,
  graph: p.graph ?? 'v',
  hl: p.hl ?? 'none',
});

/** numbers the way the lesson prints them: up to `d` decimals, a real minus sign */
const fmt = (x: number, d = 1) => {
  if (!Number.isFinite(x)) return '∞';
  const s = x.toFixed(d).replace(/\.?0+$/, '');
  return (s === '-0' ? '0' : s).replace('-', MINUS);
};

/** the Hebrew nature of the image */
function natureHe(u: number, f: number): string {
  const im = imageOf(u, f);
  if (im.atInfinity) return 'אין דמות: הקרניים יוצאות מהעדשה מקבילות זו לזו';
  const size = Math.abs(Math.abs(im.m) - 1) < 0.01 ? 'שווה בגודלה לעצם' : im.enlarged ? 'מוגדלת' : 'מוקטנת';
  return `${im.real ? 'ממשית' : 'מדומה'}, ${im.upright ? 'ישרה' : 'הפוכה'}, ${size}`;
}

export default function LensEquationLab(props: LensEquationLabProps) {
  const f0 = props.f ?? 15;
  const h = props.h ?? 4;
  /** bench window [cm]: the object side and the image side of the lens */
  const L = 5 * f0;
  const R = 6.5 * f0;
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const benchRef = useRef<{ x0: number; sx: number; box: Box } | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  const uMin = (st: State) => (st.hl !== 'none' ? 1.2 * st.f : Math.max(2, 0.3 * f0));
  const uMax = L - 2;
  const clampU = (u: number, st: State) => Math.max(uMin(st), Math.min(uMax, Math.round(u * 2) / 2));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const next: State = {
            u: prev.u,
            f: typeof st.f === 'number' ? st.f : prev.f,
            graph: isGraph(st.graph) ? st.graph : prev.graph,
            hl: isHl(st.hl) ? st.hl : prev.hl,
          };
          next.u = clampU(typeof st.u === 'number' ? st.u : prev.u, next);
          return next;
        }),
      ),
    [props.id],
  );

  /* ---- the physics of the current state */
  const im = imageOf(s.u, s.f, h);
  const v = im.v;
  const m = im.m;

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (Number.isFinite(v) && Math.abs(v - s.u) < 0.6) mark('equal');
    if (v > 100) mark('far');
    if (v < 0) mark('virtual');
    if (Number.isFinite(m) && Math.abs(m + 0.5) < 0.02) mark('half');
  }, [s, props.id, props.tasks, v, m]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h: H } = view;
    const graphH = s.graph === 'none' ? 0 : Math.round(H * 0.44);
    const bench: Box = { x: 0, y: 0, w, h: H - graphH };
    const pad = 16;
    const sx = (bench.w - 2 * pad) / (L + R);
    const x0 = pad + L * sx; // screen x of the lens
    const axisY = bench.y + bench.h * 0.5;
    // the vertical scale is stretched so the object stands tall; ratios along each axis are kept, and so are the similar triangles
    const sy = (bench.h * 0.2) / h;
    benchRef.current = { x0, sx, box: bench };
    const X = (x: number) => x0 + x * sx;
    const Y = (y: number) => axisY - y * sy;
    const S = (pt: readonly [number, number]): Pt => [X(pt[0]), Y(pt[1])];

    ctx.save();
    ctx.beginPath();
    ctx.rect(bench.x, bench.y, bench.w, bench.h);
    ctx.clip();

    opticalAxis(ctx, p, axisY, 0, w);
    const lensHalf = bench.h * 0.4;
    lensGlyph(ctx, p, x0, axisY - lensHalf, axisY + lensHalf, true);
    for (const [x, t] of [
      [-s.f, 'F'],
      [s.f, 'F′'],
      [-2 * s.f, '2F'],
      [2 * s.f, '2F′'],
    ] as const) {
      if (x > -L && x < R) axisMark(ctx, p, X(x), axisY, t, x === s.f || x === -s.f ? p.ink : p.ink3);
    }

    const lens: ThinLens = { x: 0, f: s.f, half: Infinity };
    const P: [number, number] = [-s.u, h];
    const I: [number, number] = [v, im.h];
    const derive = s.hl !== 'none';

    // the similar triangles of the derivation, under the rays
    if (derive && im.real) {
      const tri = (pts: [number, number][], color: string) => {
        ctx.save();
        ctx.beginPath();
        pts.forEach((pt, i) => (i ? ctx.lineTo(...S(pt)) : ctx.moveTo(...S(pt))));
        ctx.closePath();
        ctx.fillStyle = withAlpha(color, 0.2);
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      };
      const side = (a: [number, number], b: [number, number], text: string, color: string, dx = 0, dy = 0) => {
        const [ax, ay] = S(a);
        const [bx, by] = S(b);
        label(ctx, p, text, (ax + bx) / 2 + dx, (ay + by) / 2 + dy, { color, size: 14, weight: 700 }, false);
      };
      if (s.hl === 'centre' || s.hl === 'both') {
        tri([[-s.u, 0], P, [0, 0]], p.rayTrans);
        tri([[v, 0], I, [0, 0]], p.rayTrans);
        side([-s.u, 0], P, 'h', p.rayTrans, -12);
        side([-s.u, 0], [0, 0], 'u', p.rayTrans, 0, -12);
        side([v, 0], I, 'h′', p.rayTrans, 14);
        side([0, 0], [v, 0], 'v', p.rayTrans, 0, -12);
      }
      if (s.hl === 'focal' || s.hl === 'both') {
        tri([[0, 0], [0, h], [s.f, 0]], p.ray);
        tri([[s.f, 0], [v, 0], I], p.ray);
        side([0, 0], [0, h], 'h', p.ray, -12);
        side([0, 0], [s.f, 0], 'f', p.ray, 0, s.hl === 'both' ? 26 : -12);
        if (s.hl === 'focal') side([v, 0], I, 'h′', p.ray, 14);
        side([s.f, 0], [v, 0], 'v − f', p.ray, 0, s.hl === 'both' ? 26 : 14);
      }
    }

    // the special rays: the parallel ray, the centre ray, and (outside the derivation) the focal ray
    const sr = specialRays(lens, P);
    const drawRay = (r: LensRay, color: string) => {
      ray(ctx, S(r.start), S(r.hit), { color, width: 2 });
      ray(ctx, S(r.hit), S(outAt(r, R)), { color, width: 2 });
      if (im.real || im.atInfinity) return;
      // a virtual image: the outgoing rays diverge, and their backward extensions meet at the image
      extension(ctx, S(r.hit), S(outAt(r, Math.max(-L, v - 0.15 * Math.abs(v)))), color);
    };
    drawRay(sr.parallel, p.ray);
    drawRay(sr.centre, p.rayTrans);
    if (!derive && sr.focal) {
      drawRay(sr.focal, p.rayRefl);
      // inside f the focal ray only seems to come from F: show the line back to it
      if (s.u < s.f) extension(ctx, S([-s.f, 0]), S(P), p.rayRefl);
    }

    objectArrow(ctx, p, S([-s.u, 0]), S(P), 'object', focused);
    const onBench = Number.isFinite(v) && v > -L && v < R && Math.abs(im.h) * sy < bench.h * 0.55;
    if (onBench) objectArrow(ctx, p, S([v, 0]), S(I), im.real ? 'real' : 'virtual');
    ctx.restore();

    // the distances u and v as dimension lines along the bottom of the bench
    const dim = (xa: number, xb: number, row: number, text: string, color: string) => {
      const a = X(Math.max(-L, Math.min(R, xa)));
      const b = X(Math.max(-L, Math.min(R, xb)));
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(a, row);
      ctx.lineTo(b, row);
      ctx.moveTo(a, row - 5);
      ctx.lineTo(a, row + 5);
      ctx.moveTo(b, row - 5);
      ctx.lineTo(b, row + 5);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, text, (a + b) / 2, row - 10, { color, size: 13, weight: 700 }, false);
    };
    const row1 = bench.y + bench.h - 14;
    dim(-s.u, 0, row1, `u = ${fmt(s.u)}`, p.ink);
    if (Number.isFinite(v)) dim(0, v, v > 0 ? row1 : row1 - 26, `v = ${fmt(v)}${v > R ? ' →' : ''}`, p.accent);
    if (!onBench) {
      const msg = im.atInfinity ? 'אין דמות: הקרניים יוצאות מקבילות' : 'הדמות מחוץ לאיור';
      label(ctx, p, msg, 14, bench.y + 18, { color: p.accent, size: 12, align: 'left' });
    }

    // the graphs
    if (s.graph === 'none') return;
    const gBox: Box = { x: 0, y: bench.h, w, h: graphH };
    ctx.save();
    ctx.strokeStyle = p.rule;
    ctx.beginPath();
    ctx.moveTo(0, gBox.y + 0.5);
    ctx.lineTo(w, gBox.y + 0.5);
    ctx.stroke();
    ctx.restore();
    const boxes: Box[] =
      s.graph === 'both'
        ? [
            { ...gBox, w: w / 2 },
            { ...gBox, x: w / 2, w: w / 2 },
          ]
        : [gBox];
    const kinds: ('v' | 'm')[] = s.graph === 'both' ? ['v', 'm'] : [s.graph];
    kinds.forEach((k, i) => (k === 'v' ? plotV : plotM)(ctx, p, insetBox(boxes[i], { l: 54, r: 14, t: 14, b: 44 })));
  };

  const vertical = (ctx: CanvasRenderingContext2D, pl: Plot, x: number, color: string) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(pl.px(x), pl.box.y);
    ctx.lineTo(pl.px(x), pl.box.y + pl.box.h);
    ctx.stroke();
    ctx.restore();
  };
  const branches = (ctx: CanvasRenderingContext2D, pl: Plot, fn: (u: number) => number, color: string) => {
    // one call per branch, so the curve never jumps across the asymptote
    drawCurve(ctx, pl, (u) => (u < s.f - 1e-6 ? fn(u) : NaN), { color, width: 2.4, samples: 240 });
    drawCurve(ctx, pl, (u) => (u > s.f + 1e-6 ? fn(u) : NaN), { color, width: 2.4, samples: 240 });
  };
  const clampY = (pl: Plot, y: number) => Math.max(pl.y.min, Math.min(pl.y.max, y));

  const plotV = (ctx: CanvasRenderingContext2D, p: FrameInfo['palette'], box: Box) => {
    const pl = makePlot(box, { min: 0, max: L, label: 'מרחק העצם u (ס"מ)' }, { min: -3 * f0, max: 6 * f0, label: 'מרחק הדמות v (ס"מ)' });
    drawAxes(ctx, pl, p);
    drawCurve(ctx, pl, () => 0, { color: p.ink2, width: 1.2 });
    drawCurve(ctx, pl, (u) => u, { color: p.ink3, width: 1.1, dash: [2, 4] });
    drawCurve(ctx, pl, () => s.f, { color: p.ink3, width: 1.2, dash: [6, 5] });
    vertical(ctx, pl, s.f, p.ink3);
    branches(ctx, pl, (u) => imageDistance(u, s.f), p.accent);
    label(ctx, p, 'u = f', pl.px(s.f) + 4, pl.box.y + 10, { color: p.ink2, size: 11, align: 'left' }, false);
    label(ctx, p, 'v = f', pl.box.x + pl.box.w - 4, pl.py(s.f) - 9, { color: p.ink2, size: 11, align: 'right' }, false);
    label(ctx, p, 'v = u', pl.px(5 * f0 * 0.62), pl.py(5 * f0 * 0.62) - 12, { color: p.ink3, size: 11 }, false);
    if (Number.isFinite(v)) drawMarker(ctx, pl, s.u, clampY(pl, v), p.ray, { guides: true });
  };

  const plotM = (ctx: CanvasRenderingContext2D, p: FrameInfo['palette'], box: Box) => {
    const pl = makePlot(box, { min: 0, max: L, label: 'מרחק העצם u (ס"מ)' }, { min: -5, max: 5, ticks: [-4, -2, -1, 0, 1, 2, 4], label: 'הגדלה m' });
    drawAxes(ctx, pl, p);
    drawCurve(ctx, pl, () => 0, { color: p.ink2, width: 1.2 });
    drawCurve(ctx, pl, () => -1, { color: p.ink3, width: 1.1, dash: [2, 4] });
    vertical(ctx, pl, s.f, p.ink3);
    branches(ctx, pl, (u) => magnificationAt(u, s.f), p.accent);
    label(ctx, p, 'u = f', pl.px(s.f) + 4, pl.box.y + 10, { color: p.ink2, size: 11, align: 'left' }, false);
    label(ctx, p, 'הפוכה', pl.box.x + pl.box.w - 6, pl.py(-3), { color: p.ink2, size: 11, align: 'right' });
    label(ctx, p, 'ישרה', pl.box.x + pl.box.w - 6, pl.py(3), { color: p.ink2, size: 11, align: 'right' });
    if (Number.isFinite(m)) drawMarker(ctx, pl, s.u, clampY(pl, m), p.ray, { guides: true });
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s, focused]);

  const say = (st: State) => {
    const i = imageOf(st.u, st.f);
    return i.atInfinity
      ? `העצם במוקד, u = ${fmt(st.u)} ס"מ. אין דמות.`
      : `u = ${fmt(st.u)} ס"מ, v = ${fmt(i.v)} ס"מ, m = ${fmt(i.m, 2)}. הדמות ${natureHe(st.u, st.f)}.`;
  };
  const setU = (u: number) => {
    const next = { ...s, u: clampU(u, s) };
    setS(next);
    return next;
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const b = benchRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!b) return;
    const r = c.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    if (phase === 'down') {
      if (py > b.box.y + b.box.h || px > b.x0) return; // the object lives left of the lens, on the bench
      drag.current = true;
      setFocused(true);
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(say(s));
      drag.current = false;
      return;
    }
    if (!drag.current) return;
    setU((b.x0 - px) / b.sx);
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 0.5;
    let u = s.u;
    // the object is left of the lens: ← moves it away, → toward the lens
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') u += step;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') u -= step;
    else return;
    e.preventDefault();
    setLive(say(setU(u)));
  };

  const desc = say(s);
  const graphHe: Record<Graph, string> = {
    none: '',
    v: ' מתחת לספסל גרף של מרחק הדמות כפונקציה של מרחק העצם: היפרבולה עם אסימפטוטות u = f ו־v = f.',
    m: ' מתחת לספסל גרף של ההגדלה כפונקציה של מרחק העצם.',
    both: ' מתחת לספסל שני גרפים: מרחק הדמות וההגדלה כפונקציה של מרחק העצם.',
  };
  const hlHe: Record<Highlight, string> = {
    none: '',
    centre: ' מודגשים שני המשולשים הדומים של הקרן שעוברת במרכז העדשה.',
    focal: ' מודגשים שני המשולשים הדומים שבמוקד F′, של הקרן שמגיעה מקבילה לציר.',
    both: ' מודגשים שני זוגות המשולשים הדומים.',
  };
  const recip = Number.isFinite(v) ? `1/u + 1/v = ${(1 / s.u).toFixed(4)} ${v < 0 ? MINUS : '+'} ${Math.abs(1 / v).toFixed(4)} = ${(1 / s.u + 1 / v).toFixed(4)}` : '';

  return (
    <SimShell
      fig={props.id}
      label={`עדשה מרכזת שרוחק המוקד שלה ${fmt(s.f)} ס"מ, ועצם בגובה ${h} ס"מ משמאלה. ${desc}${hlHe[s.hl]}${graphHe[s.graph]}`}
      canvasRef={canvasRef}
      aspect={s.graph === 'none' ? 16 / 10 : 4 / 3}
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
            <b class="q">v = {fmt(v)} ס"מ</b>
          </span>
          <span>
            <b class="q">m = {fmt(m, 2)}</b>
          </span>
          <span>
            <b class="q">h′ = {fmt(im.h, 1)} ס"מ</b>
          </span>
          <span>הדמות: {natureHe(s.u, s.f)}</span>
          {recip && (
            <span>
              <bdi dir="ltr" class="q">
                {recip} = 1/{fmt(s.f)}
              </bdi>
            </span>
          )}
        </>
      }
      controls={
        <>
          <Slider
            label="מרחק העצם u"
            min={uMin(s)}
            max={uMax}
            step={0.5}
            value={s.u}
            format={(x) => `${fmt(x)} ס"מ`}
            onChange={(x) => setLive(say(setU(x)))}
          />
          <Slider
            label="רוחק המוקד f"
            min={Math.round(0.6 * f0)}
            max={Math.round(1.5 * f0)}
            step={0.5}
            value={s.f}
            format={(x) => `${fmt(x)} ס"מ`}
            onChange={(x) => {
              const next = { ...s, f: x };
              next.u = clampU(next.u, next);
              setS(next);
              setLive(say(next));
            }}
          />
          {props.graphPick !== false && s.hl === 'none' && (
            <div class="group" role="group" aria-label="איזה גרף להציג">
              <Toggle label="גרף v(u)" on={s.graph === 'v'} onChange={() => setS({ ...s, graph: 'v' })} />
              <Toggle label="גרף m(u)" on={s.graph === 'm'} onChange={() => setS({ ...s, graph: 'm' })} />
              <Toggle label="שניהם" on={s.graph === 'both'} onChange={() => setS({ ...s, graph: 'both' })} />
              <Toggle label="בלי גרף" on={s.graph === 'none'} onChange={() => setS({ ...s, graph: 'none' })} />
            </div>
          )}
        </>
      }
    />
  );
}
