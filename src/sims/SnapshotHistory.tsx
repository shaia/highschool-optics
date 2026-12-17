/**
 * A pulse on a squared rope and the displacement–time graph of one point P of the rope (lesson 6.2).
 *
 * The rope runs from 0 to 24 cm on a grid of 1 cm squares; an asymmetric pulse (a triangle with a long gentle side
 * and a short steep side, a trapezoid, or a "step") moves along it at v. The student drags the marked point P
 * along the rope and the time with a slider, the plot or play. Modes:
 *
 *  - `snapshot`: only the rope at one instant (the displacement–position graph), with readouts of P's position and
 *    displacement, the amplitude and where the pulse is;
 *  - `history`: the rope above, and below it the displacement–time graph of P drawn as the pulse passes; the
 *    vertices may carry letters in the order they reach P, so the time graph shows as the mirror image of the
 *    shape. The lower panel can show the position–time graph of the pulse's edges instead (lesson 2.2);
 *  - `reverse`: the displacement–time graph of P is given whole; the rope at time t is built from it vertex by
 *    vertex (x = x_P + dir·v·(t − t_i)) and dashed; "reveal" draws the real rope on top.
 *
 * Time runs at real speed; with reduced motion "play" advances in still steps of 0.5 s.
 *
 * Physics from physics/pulse (pulse, snapshot, displacement, historyAt, passesPoint, length, amplitude, extent,
 * scaled) and physics/pulse-graphs (SHAPES, vertexTimes, edgesAt, passDuration, snapshotFromHistory). Steps drive
 * it with { shape, inv, dir, v, P, t, front0, letters, graph, reveal, play }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { amplitude, displacement, extent, historyAt, length, passesPoint, pulse, scaled, snapshot, type Pulse } from '~/physics/pulse';
import { edgesAt, passDuration, SHAPES, snapshotFromHistory, vertexTimes } from '~/physics/pulse-graphs';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { drawAxes, insetBox, makePlot, type Plot } from './core/plot';
import { fromPx, grid, rope, squareFrame, toPx, travelArrow, type RopeFrame } from './core/rope';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

/** the rope: 0 … 24 cm, one square = 1 cm */
const L = 24;
const Y_HALF = 4.2;
const T_MAX = 12;
const STEP = 0.5;
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

type ShapeId = keyof typeof SHAPES;
type Mode = 'snapshot' | 'history' | 'reverse';
type Graph = 'yt' | 'xt';

const SHAPE_HE: Record<ShapeId, string> = { tri: 'משולש', trap: 'טרפז', step: 'מדרגה' };

const TASK_LABEL: Record<string, string> = {
  peak: 'הזיזו את P לנקודה שההעתק שלה הוא המשרעת.',
  front: 'הזיזו את P לקצה הקדמי של הפולס.',
  one: 'מצאו נקודה על החבל שההעתק שלה 1 ס"מ בדיוק.',
  pass: 'הריצו את הזמן עד שכל הפולס עבר את P.',
  flip: 'שנו את כיוון התנועה, והריצו שוב עד שהפולס עבר את P. מה קרה לגרף?',
  move: 'הזיזו את P למקום אחר והריצו שוב. מה השתנה בגרף, ומה לא?',
  shapes: 'בחרו טרפז או מדרגה, והריצו עד שהפולס עבר את P.',
  xt: 'עברו לגרף מקום־זמן של הפולס (כמו בשיעור 2.2) והשוו.',
  reveal: 'בנו את החבל מהגרף, ואז הציגו את החבל האמיתי ובדקו.',
  later: 'הזיזו את הזמן לרגע אחר, וודאו שהבנייה עדיין מתלכדת עם החבל.',
};

interface State {
  shape: ShapeId;
  inv: boolean;
  dir: 1 | -1;
  /** pulse speed [cm/s] */
  v: number;
  /** where P is [cm] */
  xP: number;
  t: number;
  /** where the front edge is at t = 0 [cm] */
  front0: number;
  letters: boolean;
  graph: Graph;
  reveal: boolean;
  playing: boolean;
}

export interface SnapshotHistoryProps {
  id: string;
  mode?: Mode;
  shape?: ShapeId;
  inv?: boolean;
  dir?: 1 | -1;
  v?: number;
  P?: number;
  t?: number;
  front0?: number;
  letters?: boolean;
  graph?: Graph;
  reveal?: boolean;
  /** offer the shape, inverted and speed controls */
  pickShape?: boolean;
  /** offer the switch to the position–time graph of 2.2 */
  pickGraph?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const cP = (x: number) => clamp(Math.round(x), 0, L);
const cT = (x: number) => clamp(Math.round(x * 10) / 10, 0, T_MAX);
const cV = (x: number) => clamp(Math.round(x * 2) / 2, 1, 4);
/** a number for the readout: at most two decimals, no trailing zeros, U+2212 minus */
const fmt = (x: number) => {
  const r = Math.round(x * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toString().replace('-', '−');
};
const isShape = (x: unknown): x is ShapeId => typeof x === 'string' && x in SHAPES;

const initial = (p: SnapshotHistoryProps): State => ({
  shape: p.shape ?? 'tri',
  inv: p.inv ?? false,
  dir: p.dir ?? 1,
  v: cV(p.v ?? 2),
  xP: cP(p.P ?? 12),
  t: cT(p.t ?? 0),
  front0: p.front0 ?? ((p.dir ?? 1) === 1 ? 6 : 18),
  letters: p.letters ?? false,
  graph: p.graph ?? 'yt',
  reveal: p.reveal ?? false,
  playing: false,
});

/** the moving pulse of a state */
function pulseOf(s: State): Pulse {
  const sh = s.inv ? scaled(SHAPES[s.shape], -1) : SHAPES[s.shape];
  const ell = length(sh);
  return pulse(sh, s.dir === 1 ? s.front0 - ell : s.front0, s.v, s.dir);
}

/** the letter of each vertex of the shape: A for the first to reach P (the front), and so on */
function lettersOf(p: Pulse): string[] {
  const times = vertexTimes(p, 0);
  const order = times.map((t, i) => [t, i] as const).sort((a, b) => a[0] - b[0]);
  const out: string[] = [];
  order.forEach(([, i], k) => (out[i] = LETTERS[k] ?? '?'));
  return out;
}

export default function SnapshotHistory(props: SnapshotHistoryProps) {
  const mode: Mode = props.mode ?? 'history';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef<'P' | 't' | null>(null);
  /** passes completed: "dir shape xP" */
  const passes = useRef<Set<string>>(new Set());
  const startP = useRef(initial(props).xP);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));
  const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const dir = st.dir === 1 || st.dir === -1 ? st.dir : prev.dir;
          const next: State = {
            ...prev,
            shape: isShape(st.shape) ? st.shape : prev.shape,
            inv: typeof st.inv === 'boolean' ? st.inv : prev.inv,
            dir,
            v: typeof st.v === 'number' ? cV(st.v) : prev.v,
            xP: typeof st.P === 'number' ? cP(st.P) : prev.xP,
            t: typeof st.t === 'number' ? cT(st.t) : prev.t,
            front0: typeof st.front0 === 'number' ? st.front0 : dir !== prev.dir ? L - prev.front0 : prev.front0,
            letters: typeof st.letters === 'boolean' ? st.letters : prev.letters,
            graph: st.graph === 'xt' || st.graph === 'yt' ? st.graph : prev.graph,
            reveal: typeof st.reveal === 'boolean' ? st.reveal : prev.reveal,
            playing: false,
          };
          if (st.play === true) {
            // from the start; with reduced motion, a still frame of the end
            return motionAllowed() ? { ...next, t: 0, playing: true } : { ...next, t: T_MAX };
          }
          return next;
        }),
      ),
    [props.id],
  );

  // the clock
  useEffect(() => {
    if (!s.playing) return;
    if (!motionAllowed()) {
      setS((prev) => ({ ...prev, playing: false }));
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      setS((prev) => {
        if (!prev.playing) return prev;
        const t = prev.t + dt;
        return t >= T_MAX ? { ...prev, t: T_MAX, playing: false } : { ...prev, t };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  /* ---- the physics of the current state */
  const p = pulseOf(s);
  const ell = length(p.shape);
  const A = amplitude(p.shape);
  const yP = displacement(p, s.xP, s.t);
  const { arrives, leaves } = passesPoint(p, s.xP);
  const hist = historyAt(p, s.xP);
  const [occA, occB] = (() => {
    const [a, b] = extent(p.shape);
    const shift = p.x0 + p.dir * p.v * s.t;
    return [a + shift, b + shift];
  })();
  const edges = edgesAt(p, s.t);
  const letters = lettersOf(p);
  const dT = passDuration(p);
  const built = snapshotFromHistory(hist, s.xP, s.v, s.dir, s.t);

  // tasks
  useEffect(() => {
    if (mode === 'snapshot') {
      if (Math.abs(yP) > 0 && Math.abs(Math.abs(yP) - Math.abs(A)) < 1e-9) mark('peak');
      if (Math.abs(s.xP - edges.front) < 1e-9) mark('front');
      if (Math.abs(yP - 1) < 1e-9) mark('one');
    }
    if (mode === 'history') {
      const whole = arrives >= 0 && s.t >= leaves;
      if (whole) {
        mark('pass');
        passes.current.add(`${s.dir} ${s.shape} ${s.xP}`);
        const list = [...passes.current].map((k) => k.split(' '));
        if (list.some((k) => k[0] === '1') && list.some((k) => k[0] === '-1')) mark('flip');
        if (s.xP !== startP.current) mark('move');
        if (s.shape !== 'tri') mark('shapes');
      }
      if (s.graph === 'xt') mark('xt');
    }
    if (mode === 'reverse' && s.reveal) {
      mark('reveal');
      if (Math.abs(s.t - (props.t ?? 0)) >= 0.5) mark('later');
    }
  }, [s]);

  /* ---- drawing */
  const layout = (w: number, h: number) => {
    const topH = mode === 'snapshot' ? h : h * 0.5;
    const box = { left: 34, top: 30, width: w - 34 - 14, height: topH - 30 - 22 };
    const f = squareFrame(box, 0, L, Y_HALF);
    return { topH, f };
  };

  const drawRopePanel = (ctx: CanvasRenderingContext2D, pal: Palette, f: RopeFrame) => {
    grid(ctx, pal, f, 1);
    // x every 2 cm under the frame, y every 1 cm left of it
    for (let x = 0; x < L; x += 2) label(ctx, pal, `${x}`, toPx(f, x, 0)[0], f.top + f.height + 10, { color: pal.ink3, size: 10, weight: 500 }, false);
    for (let y = -3; y <= 3; y++) label(ctx, pal, `${y}`.replace('-', '−'), f.left - 8, toPx(f, 0, y)[1], { color: pal.ink3, size: 10, weight: 500, align: 'right' }, false);
    label(ctx, pal, 'x (cm)', f.left + f.width - 2, f.top + f.height + 10, { color: pal.ink3, size: 10, weight: 600, align: 'right' }, false);
    label(ctx, pal, 'y (cm)', f.left + 4, f.top + 8, { color: pal.ink3, size: 10, weight: 600, align: 'left' }, false);

    const real = snapshot([p], s.t, 0, L);
    const showReal = mode !== 'reverse' || s.reveal;
    if (mode === 'reverse') {
      // the rope built from P's graph: dashed, with its vertices as dots
      const inside = built.filter(([x]) => x >= 0 && x <= L);
      const pts: [number, number][] = [[0, 0], ...built.map(([x, y]) => [x, y] as [number, number]), [L, 0]].filter(([x]) => x >= 0 && x <= L) as [number, number][];
      rope(ctx, pal, f, pts, { color: pal.ray, width: 2.5, dash: [7, 5] });
      ctx.save();
      ctx.fillStyle = pal.ray;
      for (const [x, y] of inside) {
        const [px, py] = toPx(f, x, y);
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (showReal) rope(ctx, pal, f, real, { width: mode === 'reverse' ? 2 : 3, alpha: mode === 'reverse' ? 0.75 : 1 });

    // letters on the vertices, in the order they reach P
    if (s.letters) {
      // the built rope and the real one share their vertices, so one position serves both
      p.shape.vertices.forEach(([u, y], i) => {
        const x = u + p.x0 + p.dir * p.v * s.t;
        if (!(x >= -0.01 && x <= L + 0.01)) return;
        const [px, py] = toPx(f, x, y);
        const below = y < 0;
        label(ctx, pal, letters[i], px, py + (below ? 14 : -13), { color: pal.accent, size: 12, weight: 700 }, false);
      });
    }

    // the direction of travel, over the pulse
    const mid = (occA + occB) / 2;
    if (mid > -2 && mid < L + 2) {
      // below the rope for a pulse that rises, above it for a dip: clear of the letters and of P's label
      const ay = A > 0 ? -1.4 : 1.4;
      travelArrow(ctx, pal, f, clamp(mid - (s.dir * 1.5) / 2, 1, L - 1), ay, s.dir, 1.5, `v = ${fmt(s.v)} cm/s`);
    }

    // P: a dashed line across the rope and a ringed bead
    const [px, py] = toPx(f, s.xP, yP);
    ctx.save();
    ctx.strokeStyle = withAlpha(pal.accent, 0.7);
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px, f.top);
    ctx.lineTo(px, f.top + f.height);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.paper;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    // the label beside P, on the side away from the pulse when it can
    const side = s.xP > L - 2 ? -1 : 1;
    label(ctx, pal, 'P', px + side * 12, f.top + 10, { color: pal.accent, size: 13, weight: 700 }, false);
    // the clock, top left (the top-right corner belongs to the reset and fullscreen buttons)
    label(ctx, pal, `t = ${fmt(s.t)} s`, 8, 12, { color: pal.ink, size: 13, weight: 700, align: 'left' }, false);
  };

  const drawGraph = (ctx: CanvasRenderingContext2D, pal: Palette, plot: Plot) => {
    const { box } = plot;
    // half-second columns: one square of the time graph
    ctx.save();
    ctx.strokeStyle = withAlpha(pal.rule, 0.6);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let t = 0.5; t < T_MAX; t += 1) {
      ctx.moveTo(Math.round(plot.px(t)) + 0.5, box.y);
      ctx.lineTo(Math.round(plot.px(t)) + 0.5, box.y + box.h);
    }
    ctx.stroke();
    ctx.restore();
    drawAxes(ctx, plot, pal);
    const clip = () => {
      ctx.beginPath();
      ctx.rect(box.x, box.y - 2, box.w, box.h + 4);
      ctx.clip();
    };

    if (s.graph === 'xt') {
      // lesson 2.2: where the pulse is, against time. The edges are straight lines; P is a horizontal line.
      const line = (x0: number, color: string, dash: number[], text: string, at: number, above: 1 | -1) => {
        const xAt = (t: number) => x0 + s.dir * s.v * t;
        ctx.save();
        clip();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(plot.px(0), plot.py(xAt(0)));
        ctx.lineTo(plot.px(T_MAX), plot.py(xAt(T_MAX)));
        ctx.stroke();
        ctx.restore();
        // the name where the line leaves the plot
        const tEnd = clamp(s.dir === 1 ? (L - x0) / s.v : x0 / s.v, 0, T_MAX) * at;
        label(ctx, pal, text, plot.px(tEnd) + 8, plot.py(xAt(tEnd)) - 11 * above * s.dir, { color, size: 11, weight: 700, align: 'left' });
      };
      const e0 = edgesAt(p, 0);
      line(e0.front, pal.ray, [], 'הקצה הקדמי', 0.45, 1);
      line(e0.back, pal.rayRefl, [6, 4], 'הקצה האחורי', 0.8, -1);
      ctx.save();
      ctx.strokeStyle = withAlpha(pal.accent, 0.8);
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(box.x, plot.py(s.xP));
      ctx.lineTo(box.x + box.w, plot.py(s.xP));
      ctx.stroke();
      ctx.restore();
      label(ctx, pal, `x = ${s.xP} cm (P)`, box.x + 6, plot.py(s.xP) - 9, { color: pal.accent, size: 11, weight: 700, align: 'left' }, false);
      for (const [x, c] of [
        [edges.front, pal.ray],
        [edges.back, pal.rayRefl],
      ] as const)
        if (x >= 0 && x <= L) {
          ctx.save();
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.arc(plot.px(s.t), plot.py(x), 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      return;
    }

    // the displacement–time graph of P
    const pts = (until: number): [number, number][] => {
      const out: [number, number][] = [[0, displacement(p, s.xP, 0)]];
      for (const [ti, y] of hist) if (ti > 0 && ti < until) out.push([ti, y]);
      out.push([until, displacement(p, s.xP, until)]);
      return out;
    };
    const stroke = (list: [number, number][], color: string, width: number, dash: number[] = []) => {
      ctx.save();
      clip();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.setLineDash(dash);
      ctx.beginPath();
      list.forEach(([t, y], i) => (i ? ctx.lineTo(plot.px(t), plot.py(y)) : ctx.moveTo(plot.px(t), plot.py(y))));
      ctx.stroke();
      ctx.restore();
    };
    if (mode === 'reverse') stroke(pts(T_MAX), pal.ink, 2.6);
    else {
      stroke(pts(s.t), pal.accent, 2.8);
      // the clock line and P now
      ctx.save();
      ctx.strokeStyle = withAlpha(pal.ink3, 0.7);
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(plot.px(s.t), box.y);
      ctx.lineTo(plot.px(s.t), box.y + box.h);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(plot.px(s.t), plot.py(yP), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // letters on the time graph at the vertices already drawn
    if (s.letters) {
      const times = vertexTimes(p, s.xP);
      p.shape.vertices.forEach(([, y], i) => {
        const ti = times[i];
        if (ti < 0 || ti > T_MAX || (mode !== 'reverse' && ti > s.t + 1e-9)) return;
        label(ctx, pal, letters[i], plot.px(ti), plot.py(y) + (y < 0 ? 14 : -12), { color: pal.accent, size: 12, weight: 700 }, false);
      });
    }

    // Δt = ℓ/v under the graph once the whole pulse has passed
    if (arrives >= 0 && leaves <= T_MAX && (mode === 'reverse' || s.t >= leaves)) {
      const yy = A > 0 ? plot.py(-1) : plot.py(1);
      const a = plot.px(arrives);
      const b = plot.px(leaves);
      arrow(ctx, (a + b) / 2, yy, a, yy, { color: pal.ink2, width: 1.5, head: 7 });
      arrow(ctx, (a + b) / 2, yy, b, yy, { color: pal.ink2, width: 1.5, head: 7 });
      label(ctx, pal, `Δt = ${fmt(dT)} s`, (a + b) / 2, yy + 12, { color: pal.ink2, size: 11, weight: 700 }, false);
    }
  };

  const draw = ({ ctx, view, palette: pal }: FrameInfo) => {
    const { w, h } = view;
    const { topH, f } = layout(w, h);
    drawRopePanel(ctx, pal, f);
    if (mode === 'snapshot') return;
    const outer = { x: 0, y: topH + 4, w, h: h - topH - 4 };
    const inner = insetBox(outer, { l: 56, r: 16, t: 12, b: 42 });
    const plot =
      s.graph === 'xt'
        ? makePlot(inner, { min: 0, max: T_MAX, label: 'הזמן t (s)', ticks: [0, 2, 4, 6, 8, 10, 12] }, { min: 0, max: L, label: 'מקום הפולס x (cm)', ticks: [0, 4, 8, 12, 16, 20, 24] })
        : makePlot(
            inner,
            { min: 0, max: T_MAX, label: 'הזמן t (s)', ticks: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
            { min: -4, max: 4, label: 'ההעתק של P, y (cm)', ticks: [-4, -3, -2, -1, 0, 1, 2, 3, 4], format: (v) => `${v}`.replace('-', '−') },
          );
    drawGraph(ctx, pal, plot);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s, mode]);

  /* ---- interaction */
  const set = (patch: Partial<State>, msg?: string) => {
    setS((prev) => ({ ...prev, ...patch }));
    if (msg) setLive(msg);
  };
  const setDir = (dir: 1 | -1) => {
    if (dir === s.dir) return;
    cancelAnimationFrame(raf.current);
    set({ dir, front0: L - s.front0, t: 0, playing: false }, dir === 1 ? 'הפולס נע עכשיו ימינה. הזמן חזר לאפס.' : 'הפולס נע עכשיו שמאלה. הזמן חזר לאפס.');
  };
  const togglePlay = () => {
    if (!motionAllowed()) {
      set({ t: cT((s.t >= T_MAX ? 0 : s.t) + STEP) });
      return;
    }
    if (s.playing) return set({ playing: false }, 'נעצר.');
    set({ playing: true, t: s.t >= T_MAX ? 0 : s.t }, 'הזמן רץ.');
  };
  const say = (st: State) => {
    const q = pulseOf(st);
    return `P ב־${st.xP} סנטימטרים, ההעתק שלה ${fmt(displacement(q, st.xP, st.t))} סנטימטרים, בזמן ${fmt(st.t)} שניות.`;
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const { topH, f } = layout(v.w, v.h);
    if (phase === 'down') {
      drag.current = sy < topH || mode === 'snapshot' ? 'P' : 't';
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(say(s));
      drag.current = null;
      return;
    }
    if (!drag.current) return;
    if (drag.current === 'P') {
      const [x] = fromPx(f, sx, sy);
      setS((prev) => ({ ...prev, xP: cP(x) }));
    } else {
      const inner = insetBox({ x: 0, y: topH + 4, w: v.w, h: v.h - topH - 4 }, { l: 56, r: 16, t: 12, b: 42 });
      const t = ((sx - inner.x) / inner.w) * T_MAX;
      setS((prev) => ({ ...prev, t: cT(t), playing: false }));
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') set({ xP: cP(s.xP + 1) }, say({ ...s, xP: cP(s.xP + 1) }));
    else if (e.key === 'ArrowLeft') set({ xP: cP(s.xP - 1) }, say({ ...s, xP: cP(s.xP - 1) }));
    else if (e.key === 'ArrowUp') set({ t: cT(s.t + STEP), playing: false }, say({ ...s, t: cT(s.t + STEP) }));
    else if (e.key === 'ArrowDown') set({ t: cT(s.t - STEP), playing: false }, say({ ...s, t: cT(s.t - STEP) }));
    else if (e.key === 'd' || e.key === 'D') setDir(s.dir === 1 ? -1 : 1);
    else if (e.key === ' ' || e.key === 'Enter') togglePlay();
    else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    passes.current.clear();
    setS(initial(props));
    setLive('האיור אופס.');
  };

  /* ---- words */
  const dirHe = s.dir === 1 ? 'ימינה' : 'שמאלה';
  const shapeHe = `${SHAPE_HE[s.shape]}${s.inv ? ' הפוך' : ''}`;
  const where = occB < 0 || occA > L ? 'הפולס מחוץ לחבל שבאיור' : `הפולס תופס את החבל מ־x = ${fmt(occA)} עד x = ${fmt(occB)} סנטימטרים`;
  const desc =
    `חבל על רשת של משבצות בנות סנטימטר אחד. פולס בצורת ${shapeHe}, במשרעת ${fmt(Math.abs(A))} סנטימטרים ובאורך ${fmt(ell)} סנטימטרים, נע ${dirHe} במהירות ${fmt(s.v)} סנטימטרים לשנייה. ` +
    `ברגע t = ${fmt(s.t)} שניות ${where}. הנקודה P נמצאת ב־x = ${s.xP}, וההעתק שלה ${fmt(yP)} סנטימטרים.` +
    (mode === 'snapshot'
      ? ''
      : s.graph === 'xt'
        ? ' למטה: גרף מקום־זמן של הקצה הקדמי והקצה האחורי של הפולס, שני קווים ישרים מקבילים.'
        : ` למטה: גרף העתק־זמן של P. הקצה הקדמי מגיע ל־P ב־t = ${fmt(arrives)} שניות והאחורי עוזב ב־${fmt(leaves)}, כלומר הפולס עובר את P במשך ${fmt(dT)} שניות.` +
          (mode === 'reverse' ? ` החבל נבנה מהגרף נקודה אחר נקודה${s.reveal ? ', והחבל האמיתי מוצג מעליו ומתלכד איתו' : ''}.` : ''));

  const order = p.shape.vertices
    .map(([, y], i) => ({ i, y, ti: vertexTimes(p, s.xP)[i] }))
    .sort((a, b) => a.ti - b.ti);

  return (
    <SimShell
      fig={props.id}
      label={desc}
      canvasRef={canvasRef}
      aspect={mode === 'snapshot' ? 2.1 : 1.05}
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
            <b class="q">t = {fmt(s.t)} s</b>
          </span>
          <span>
            P: <b class="q">x = {s.xP} cm</b>, <b class="q">y = {fmt(yP)} cm</b>
          </span>
          <span>
            משרעת: <b class="q">A = {fmt(Math.abs(A))} cm</b>
          </span>
          <span>
            אורך הפולס: <b class="q">ℓ = {fmt(ell)} cm</b>
          </span>
          {mode === 'snapshot' ? (
            <span>
              הפולס בין <b class="q">x = {fmt(occA)} cm</b> ל־<b class="q">x = {fmt(occB)} cm</b>
            </span>
          ) : (
            <>
              <span>
                הקצה הקדמי מגיע ל־P: <b class="q">{arrives >= 0 ? `t = ${fmt(arrives)} s` : 'כבר עבר'}</b>
              </span>
              <span>
                הקצה האחורי עוזב: <b class="q">t = {fmt(leaves)} s</b>
              </span>
              <span>
                <b class="q">
                  Δt = ℓ/v = {fmt(ell)}/{fmt(s.v)} = {fmt(dT)} s
                </b>
              </span>
            </>
          )}
          {mode !== 'snapshot' && s.letters && (
            <div style={{ flexBasis: '100%', width: '100%', overflowX: 'auto' }}>
              <table dir="rtl" style={{ fontSize: '0.85rem', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }} aria-label="הקודקודים של הפולס: מתי כל אחד מגיע ל־P, ואיפה הוא עכשיו">
                <thead>
                  <tr>
                    <th style={{ padding: '0 0.6em' }}>קודקוד</th>
                    <th style={{ padding: '0 0.6em' }}>
                      העתק <bdi dir="ltr">y (cm)</bdi>
                    </th>
                    <th style={{ padding: '0 0.6em' }}>
                      מגיע ל־P בזמן <bdi dir="ltr">
                        t<sub>i</sub> (s)
                      </bdi>
                    </th>
                    <th style={{ padding: '0 0.6em' }}>
                      המקום עכשיו <bdi dir="ltr">
                        x = x<sub>P</sub> {s.dir === 1 ? '+' : '−'} v(t − t<sub>i</sub>) (cm)
                      </bdi>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {order.map(({ i, y, ti }) => (
                    <tr key={i}>
                      <td style={{ padding: '0 0.6em', textAlign: 'center' }}>{letters[i]}</td>
                      <td style={{ padding: '0 0.6em', textAlign: 'center' }}>{fmt(y)}</td>
                      <td style={{ padding: '0 0.6em', textAlign: 'center' }}>{fmt(ti)}</td>
                      <td style={{ padding: '0 0.6em', textAlign: 'center' }}>{fmt(s.xP + s.dir * s.v * (s.t - ti))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="הזמן">
            <Toggle label={motionAllowed() ? (s.playing ? 'עצירה' : 'הפעלה') : 'צעד'} on={s.playing} onChange={togglePlay} />
            <button type="button" class="toggle" onClick={() => set({ t: cT(s.t + STEP), playing: false }, say({ ...s, t: cT(s.t + STEP) }))}>
              צעד של <bdi dir="ltr">0.5 s</bdi>
            </button>
            <button type="button" class="toggle" onClick={() => set({ t: 0, playing: false }, 'הזמן חזר לאפס.')}>
              לרגע <bdi dir="ltr">t = 0</bdi>
            </button>
          </div>
          <Slider label="הזמן" min={0} max={T_MAX} step={0.1} value={s.t} format={(v) => `${fmt(v)} s`} onChange={(v) => set({ t: cT(v), playing: false })} />
          <Slider label="המקום של P" min={0} max={L} step={1} value={s.xP} format={(v) => `${v} cm`} onChange={(v) => set({ xP: cP(v) }, say({ ...s, xP: cP(v) }))} />
          <div class="group" role="group" aria-label="כיוון התנועה">
            <span class="group-label">הפולס נע:</span>
            <Toggle label="ימינה" on={s.dir === 1} onChange={() => setDir(1)} />
            <Toggle label="שמאלה" on={s.dir === -1} onChange={() => setDir(-1)} />
          </div>
          {props.pickShape && (
            <>
              <div class="group" role="group" aria-label="צורת הפולס">
                <span class="group-label">צורה:</span>
                {(Object.keys(SHAPES) as ShapeId[]).map((k) => (
                  <Toggle key={k} label={SHAPE_HE[k]} on={s.shape === k} onChange={() => set({ shape: k, t: 0, playing: false }, `צורת הפולס: ${SHAPE_HE[k]}.`)} />
                ))}
                <Toggle label="פולס הפוך (שקע)" on={s.inv} onChange={(v) => set({ inv: v }, v ? 'הפולס הפוך: ההעתק שלו שלילי.' : 'הפולס כלפי מעלה.')} />
              </div>
              <Slider label="מהירות הפולס" min={1} max={4} step={0.5} value={s.v} format={(v) => `${fmt(v)} cm/s`} onChange={(v) => set({ v: cV(v), t: 0, playing: false })} />
            </>
          )}
          <div class="group" role="group" aria-label="תצוגה">
            {mode !== 'snapshot' && <Toggle label="אותיות על הקודקודים" on={s.letters} onChange={(v) => set({ letters: v })} />}
            {props.pickGraph && (
              <Toggle
                label="גרף מקום־זמן של הפולס (2.2)"
                on={s.graph === 'xt'}
                onChange={(v) => set({ graph: v ? 'xt' : 'yt' }, v ? 'למטה: גרף מקום־זמן של הפולס.' : 'למטה: גרף העתק־זמן של P.')}
              />
            )}
            {mode === 'reverse' && <Toggle label="הצגת החבל האמיתי" on={s.reveal} onChange={(v) => set({ reveal: v }, v ? 'החבל האמיתי מוצג.' : 'החבל האמיתי מוסתר.')} />}
          </div>
          <p class="hint">
            גררו את P לאורך החבל{mode === 'snapshot' ? '' : ', או גררו על הגרף כדי לשנות את הזמן'}. במקלדת: חץ ימינה ושמאלה מזיזים את P, חץ למעלה ולמטה משנים את הזמן בחצי שנייה, D מחליף את כיוון התנועה, רווח מפעיל ועוצר. כשהתנועה מופחתת, הכפתור מקדם את הזמן בצעדים.
          </p>
        </>
      }
    />
  );
}
