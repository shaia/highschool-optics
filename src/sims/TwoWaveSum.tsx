/**
 * Two periodic waves on one rope, and their sum (lesson 7.4).
 *
 * Three modes:
 *  - `same`: two waves of the same wavelength (8 cm) and period (4 s) both move right. Wave 2 is wave 1's picture
 *    moved forward by Δx (the student drags it, or uses the slider), with its own amplitude. The sum is drawn solid,
 *    each wave dashed; `points` stacks the two displacements as bars at every grid line, so the sum is built point
 *    by point as on the Bagrut grid. The readout gives Δx/λ, the phase difference as a fraction of a period and the
 *    amplitude of the sum.
 *  - `opposite`: two identical waves move toward each other. The sum does not travel; some points never move
 *    (`nodes` marks them). The marked particle P's displacement–time graph shows it.
 *  - `sources`: a top view of two loudspeakers that oscillate together, and a point P (dragged) at distances d1, d2.
 *    The shading shows the amplitude at every point (loud and quiet places); the graph below shows the oscillation at
 *    P from each speaker and their sum. A pointer to chapter 9.
 *
 * Time runs at real speed with play/pause; with reduced motion "play" advances in still steps.
 * Physics from physics/harmonic (harmonic, displacementAt, sumAt, particleVelocityAt, resultantAmplitude, phaseDiff,
 * interferenceKind, cyclesApart, standingParts, standingAmplitudeAt, nodesIn) and physics/two-sources (distance,
 * pathDifference, pathCycles, pathKind, arrivingAt, amplitudeFromPaths).
 * Steps drive it with { mode, A1, A2, shift, t, P, points, separate, graph, nodes, lambdaS, px, py, play }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import {
  cyclesApart, displacementAt, harmonic, interferenceKind, nodesIn, particleVelocityAt, phaseDiff, resultantAmplitude,
  standingAmplitudeAt, standingParts, sumAt, type Harmonic,
} from '~/physics/harmonic';
import { amplitudeFromPaths, arrivingAt, distance, pathCycles, pathDifference, pathKind, type Pt } from '~/physics/two-sources';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { withAlpha } from './core/ink';
import { drawAxes, insetBox, makePlot, type Plot } from './core/plot';
import { beads, fromPx, grid, rope, squareFrame, toPx, travelArrow, type RopeFrame } from './core/rope';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

export type Mode = 'same' | 'opposite' | 'sources';

/** the rope: λ = 8 cm (8 squares), T = 4 s, v = 2 cm/s, shown from 0 to 16 cm */
const LAMBDA = 8;
const PERIOD = 4;
const L = 16;
const X0 = -0.5;
const X1 = 16.5;
const T_MAX = 8;
const STEP = 0.5;
const AMP_MAX = 3;
/** the loudspeakers: top view, metres */
const SX0 = -1;
const SX1 = 11;
const SY = 4;

const TASK_LABEL: Record<string, string> = {
  'in-phase': 'הזיזו את גל 2 עד שהסכום הכי גבוה, בלי שהגלים יהיו בדיוק אחד על השני מההתחלה (Δx ≠ 0).',
  cancel: 'עם שני גלים בגובה שווה, מצאו הזזה שבה החבל ישר לגמרי.',
  remain: 'עם גלים בגבהים שונים, מצאו הזזה שבה הסכום הכי נמוך. מה המשרעת שלו?',
  between: 'מצאו הזזה שבה המשרעת של הסכום לא הכי גדולה ולא הכי קטנה.',
  travel: 'הפעילו את הזמן: האם הסכום נע, ובאיזו מהירות?',
  flat: 'עם שני גלים נגדיים, מצאו רגע שבו החבל ישר לגמרי.',
  node: 'הדליקו את הגרף, וגררו את P לנקודה שלא זזה אף פעם.',
  antinode: 'גררו את P לנקודה שזזה הכי הרבה. מה המשרעת שלה?',
  loud: 'גררו את P למקום חזק (התאבכות בונה) שאינו על הקו האמצעי.',
  quiet: 'גררו את P למקום שקט (התאבכות הורסת).',
  center: 'הציבו את P על הקו האמצעי, באותו מרחק משני הרמקולים.',
};

interface State {
  mode: Mode;
  A1: number;
  A2: number;
  /** wave 2 = wave 1 moved forward by this [cm] (same mode) */
  shift: number;
  t: number;
  P: number;
  points: boolean;
  separate: boolean;
  graph: boolean;
  nodes: boolean;
  /** the speakers: wavelength [m], separation [m], the point P [m] */
  lambdaS: number;
  D: number;
  px: number;
  py: number;
  playing: boolean;
}

export interface TwoWaveSumProps {
  id: string;
  mode?: Mode;
  A1?: number;
  A2?: number;
  shift?: number;
  t?: number;
  P?: number;
  points?: boolean;
  separate?: boolean;
  graph?: boolean;
  nodes?: boolean;
  lambdaS?: number;
  D?: number;
  px?: number;
  py?: number;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const cAmp = (x: number) => clamp(Math.round(x), 0, AMP_MAX);
const cShift = (x: number) => clamp(Math.round(x), 0, 16);
const cT = (x: number) => clamp(Math.round(x * 100) / 100, 0, T_MAX);
const cP = (x: number) => clamp(Math.round(x * 2) / 2, 0, L);
const cLam = (x: number) => clamp(Math.round(x * 4) / 4, 0.5, 2);
const cD = (x: number) => clamp(Math.round(x * 2) / 2, 1, 4);
const cPx = (x: number) => clamp(Math.round(x * 10) / 10, 0.5, SX1 - 0.5);
const cPy = (x: number) => clamp(Math.round(x * 10) / 10, -SY + 0.4, SY - 0.4);
const isMode = (x: unknown): x is Mode => x === 'same' || x === 'opposite' || x === 'sources';
const num = (x: number, d = 1) => (Math.abs(x) < 10 ** -(d + 1) ? 0 : x).toFixed(d).replace('-', '−');
/** a number with up to d decimals, trailing zeros dropped */
const trim = (x: number, d = 2) => num(Number(x.toFixed(d)), d).replace(/\.?0+$/, '') || '0';

const initial = (p: TwoWaveSumProps): State => ({
  mode: p.mode ?? 'same',
  A1: cAmp(p.A1 ?? 2),
  A2: cAmp(p.A2 ?? (p.mode === 'opposite' ? p.A1 ?? 2 : 1)),
  shift: cShift(p.shift ?? 0),
  t: cT(p.t ?? 0),
  P: cP(p.P ?? 2),
  points: p.points ?? false,
  separate: p.separate ?? true,
  graph: p.graph ?? false,
  nodes: p.nodes ?? false,
  lambdaS: cLam(p.lambdaS ?? 1),
  D: cD(p.D ?? 3),
  px: cPx(p.px ?? 6),
  py: cPy(p.py ?? 0),
  playing: false,
});

/** the two waves on the rope: wave 1 has a crest at x = 2 cm at t = 0 */
function wavesOf(s: State): [Harmonic, Harmonic] {
  if (s.mode === 'opposite') {
    const [left, right] = standingParts(s.A1, LAMBDA, PERIOD, 0);
    return [right, left];
  }
  return [harmonic(s.A1, LAMBDA, PERIOD, 1, Math.PI), harmonic(s.A2, LAMBDA, PERIOD, 1, Math.PI + phaseDiff(s.shift, LAMBDA))];
}

const S1 = (s: State): Pt => [0, -s.D / 2];
const S2 = (s: State): Pt => [0, s.D / 2];

/** a phase difference in periods, as a fraction the student reads ("¼", "½", "1¼") */
function periods(c: number): string {
  const q = Math.round(c * 4);
  if (Math.abs(c * 4 - q) > 1e-6) return trim(c, 2);
  const whole = Math.floor(q / 4);
  const frac = ['', '¼', '½', '¾'][q % 4];
  return whole === 0 ? frac || '0' : `${whole}${frac}`;
}

const KIND_HE = { constructive: 'התאבכות בונה', destructive: 'התאבכות הורסת', partial: 'בין בונה להורסת' } as const;

interface Layout {
  f: RopeFrame;
  sq: number;
  yHalf: number;
  panelTop: number;
  panelH: number;
}

const yHalfOf = (s: State) => (s.mode === 'opposite' ? 2 * s.A1 + 1 : Math.max(3, s.A1 + s.A2 + 1));

function layout(w: number, h: number, s: State): Layout {
  const top = 50;
  const panel = s.mode === 'sources' || s.graph;
  const panelH = panel ? Math.min(w * 0.34, h * 0.42) : 0;
  const avail = h - top - 26 - panelH - (panel ? 8 : 4);
  if (s.mode === 'sources') {
    const sq = Math.max(4, Math.min((w - 28) / (SX1 - SX0), avail / (2 * SY)));
    const width = (SX1 - SX0) * sq;
    const f = squareFrame({ left: (w - width) / 2, top, width, height: 2 * SY * sq }, SX0, SX1, SY);
    return { f, sq, yHalf: SY, panelTop: top + f.height + 26, panelH };
  }
  const yHalf = yHalfOf(s);
  const sq = Math.max(4, Math.min((w - 28) / (X1 - X0), avail / (2 * yHalf)));
  const width = (X1 - X0) * sq;
  const f = squareFrame({ left: (w - width) / 2, top, width, height: 2 * yHalf * sq }, X0, X1, yHalf);
  return { f, sq, yHalf, panelTop: top + f.height + 26, panelH };
}

function aspectOf(s: State) {
  const w = 640;
  const panel = s.mode === 'sources' || s.graph;
  const sources = s.mode === 'sources';
  const sq = (w - 28) / (sources ? SX1 - SX0 : X1 - X0);
  const h = 50 + 2 * (sources ? SY : yHalfOf(s)) * sq + 26 + (panel ? w * 0.34 + 8 : 4);
  return w / h;
}

const GRAPH_INSET = { l: 52, r: 22, t: 24, b: 38 };

function curve(ctx: CanvasRenderingContext2D, plot: Plot, f: (t: number) => number, color: string, width: number, dash: number[] = []) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const n = 320;
  for (let i = 0; i <= n; i++) {
    const t = plot.x.min + ((plot.x.max - plot.x.min) * i) / n;
    const [x, y] = [plot.px(t), plot.py(f(t))];
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

function nowLine(ctx: CanvasRenderingContext2D, p: Palette, plot: Plot, t: number, y: number) {
  ctx.save();
  ctx.strokeStyle = withAlpha(p.accent, 0.7);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(plot.px(t), plot.box.y);
  ctx.lineTo(plot.px(t), plot.box.y + plot.box.h);
  ctx.stroke();
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.arc(plot.px(t), plot.py(y), 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export default function TwoWaveSum(props: TwoWaveSumProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef<{ kind: 'P' | 'wave' | 'time'; x0: number; shift0: number } | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const mode = isMode(st.mode) ? st.mode : prev.mode;
          const next: State = {
            ...prev,
            mode,
            A1: typeof st.A1 === 'number' ? cAmp(st.A1) : prev.A1,
            A2: typeof st.A2 === 'number' ? cAmp(st.A2) : prev.A2,
            shift: typeof st.shift === 'number' ? cShift(st.shift) : prev.shift,
            t: typeof st.t === 'number' ? cT(st.t) : prev.t,
            P: typeof st.P === 'number' ? cP(st.P) : prev.P,
            points: typeof st.points === 'boolean' ? st.points : prev.points,
            separate: typeof st.separate === 'boolean' ? st.separate : prev.separate,
            graph: typeof st.graph === 'boolean' ? st.graph : prev.graph,
            nodes: typeof st.nodes === 'boolean' ? st.nodes : prev.nodes,
            lambdaS: typeof st.lambdaS === 'number' ? cLam(st.lambdaS) : prev.lambdaS,
            D: typeof st.D === 'number' ? cD(st.D) : prev.D,
            px: typeof st.px === 'number' ? cPx(st.px) : prev.px,
            py: typeof st.py === 'number' ? cPy(st.py) : prev.py,
            playing: false,
          };
          if (mode === 'opposite') next.A2 = next.A1;
          if (st.play === true && motionAllowed()) return { ...next, playing: true };
          return next;
        }),
      ),
    [props.id],
  );

  // the clock: loops over two periods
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
      setS((prev) => (prev.playing ? { ...prev, t: (prev.t + dt) % T_MAX } : prev));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  const sources = s.mode === 'sources';
  const [w1, w2] = wavesOf(s);
  const waves = [w1, w2];
  const dphi = phaseDiff(s.shift, LAMBDA);
  const ampSum = s.mode === 'opposite' ? standingAmplitudeAt(s.A1, LAMBDA, s.P, 0) : resultantAmplitude(s.A1, s.A2, dphi);
  const kind = interferenceKind(dphi);
  const y1P = displacementAt(w1, s.P, s.t);
  const y2P = displacementAt(w2, s.P, s.t);
  const yP = y1P + y2P;
  const vP = particleVelocityAt(w1, s.P, s.t) + particleVelocityAt(w2, s.P, s.t);
  const flatNow = s.mode === 'opposite' && Math.abs(Math.cos((2 * Math.PI * s.t) / PERIOD)) < 1e-6;
  const atNode = s.mode === 'opposite' && s.A1 > 0 && ampSum < 1e-9;

  // the speakers
  const d1 = distance(S1(s), [s.px, s.py]);
  const d2 = distance(S2(s), [s.px, s.py]);
  const dd = pathDifference(S1(s), S2(s), [s.px, s.py]);
  const cyc = pathCycles(dd, s.lambdaS);
  // P is dragged on a 0.1 m grid, so "loud" and "quiet" are judged within 3% of a wavelength
  const verdict = pathKind(dd, s.lambdaS, 0.03);
  const ampS = amplitudeFromPaths(1, 1, d1, d2, s.lambdaS);
  const tS = s.t / PERIOD; // time in periods, for the speaker graph
  const s1Wave = arrivingAt(1, s.lambdaS, 1, d1);
  const s2Wave = arrivingAt(1, s.lambdaS, 1, d2);
  const yS1 = displacementAt(s1Wave, 0, tS);
  const yS2 = displacementAt(s2Wave, 0, tS);

  // tasks
  useEffect(() => {
    if (s.playing && !props.tasks?.includes('travel')) return;
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.mode === 'same' && s.A1 > 0 && s.A2 > 0) {
      if (kind === 'constructive' && s.shift > 0) mark('in-phase');
      if (kind === 'destructive' && s.A1 === s.A2) mark('cancel');
      if (kind === 'destructive' && s.A1 !== s.A2) mark('remain');
      if (kind === 'partial') mark('between');
      if (s.playing && s.t > 1) mark('travel');
    }
    if (s.mode === 'opposite' && s.A1 > 0) {
      if (flatNow) mark('flat');
      if (atNode && s.graph) mark('node');
      if (Math.abs(ampSum - 2 * s.A1) < 1e-9) mark('antinode');
    }
    if (sources) {
      if (verdict.kind === 'constructive' && verdict.n! > 0) mark('loud');
      if (verdict.kind === 'destructive') mark('quiet');
      if (Math.abs(s.py) < 1e-9) mark('center');
    }
  }, [s, props.id, props.tasks]);

  const drawRope = (ctx: CanvasRenderingContext2D, p: Palette, lay: Layout, w: number) => {
    const { f, sq, yHalf } = lay;
    const colA = p.ray;
    const colB = p.rayRefl;
    label(ctx, p, `t = ${num(s.t, 2)} s`, 14, 16, { color: p.ink, size: 15, weight: 800, align: 'left' }, false);
    label(ctx, p, `כל משבצת ${ltr('1 cm')}, ${ltr(`λ = ${LAMBDA} cm`)}, ${ltr(`T = ${PERIOD} s`)}`, 122, 16, { color: p.ink3, size: 12, weight: 600, align: 'left' });
    label(ctx, p, s.separate ? 'מקווקו ארוך: גל 1. מקווקו קצר: גל 2. קו מלא: החבל, הסכום.' : 'קו מלא: החבל, הסכום של שני הגלים.', 14, 36, { color: p.ink2, size: 12, weight: 600, align: 'left' });

    grid(ctx, p, f, 1);
    for (let x = 0; x <= L; x += 2) {
      const [px] = toPx(f, x, 0);
      label(ctx, p, `${x}`, px, f.top + f.height + 10, { color: p.ink3, size: 11, weight: 500 }, false);
    }
    label(ctx, p, 'x (cm)', f.left + f.width - 4, f.top + f.height + 21, { color: p.ink3, size: 11, weight: 600, align: 'right' }, false);

    // P's vertical guide
    const [pxP] = toPx(f, s.P, 0);
    ctx.save();
    ctx.strokeStyle = withAlpha(p.accent, 0.5);
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pxP, f.top + 4);
    ctx.lineTo(pxP, f.top + f.height - 4);
    ctx.stroke();
    ctx.restore();

    const samples = (fn: (x: number) => number) => Array.from({ length: 321 }, (_, i) => X0 + ((X1 - X0) * i) / 320).map((x) => [x, fn(x)] as const);
    if (s.separate) {
      rope(ctx, p, f, samples((x) => displacementAt(w1, x, s.t)), { color: colA, width: 2.2, dash: [8, 5] });
      rope(ctx, p, f, samples((x) => displacementAt(w2, x, s.t)), { color: colB, width: 2.2, dash: [3, 4] });
    }
    // the point-by-point bars: wave 1 from the axis, wave 2 stacked on it
    if (s.points) {
      for (let x = 0; x <= L; x++) {
        const a = displacementAt(w1, x, s.t);
        const b = displacementAt(w2, x, s.t);
        const [bx, b0] = toPx(f, x, 0);
        const [, b1] = toPx(f, x, a);
        const [, b2] = toPx(f, x, a + b);
        ctx.save();
        ctx.lineCap = 'butt';
        ctx.lineWidth = Math.max(3, sq * 0.22);
        ctx.strokeStyle = withAlpha(colA, 0.75);
        ctx.beginPath();
        ctx.moveTo(bx - sq * 0.13, b0);
        ctx.lineTo(bx - sq * 0.13, b1);
        ctx.stroke();
        ctx.strokeStyle = withAlpha(colB, 0.75);
        ctx.beginPath();
        ctx.moveTo(bx + sq * 0.13, b1);
        ctx.lineTo(bx + sq * 0.13, b2);
        ctx.stroke();
        ctx.restore();
      }
    }
    rope(ctx, p, f, samples((x) => sumAt(waves, x, s.t)), { color: p.ink, width: 3.2 });
    if (s.points) beads(ctx, p, f, Array.from({ length: L + 1 }, (_, i) => i), (x) => sumAt(waves, x, s.t));

    // the nodes: rings on the rest line
    if (s.mode === 'opposite' && s.nodes) {
      for (const xn of nodesIn(LAMBDA, 0, L, 0)) {
        const [nx, ny] = toPx(f, xn, 0);
        ctx.save();
        ctx.strokeStyle = p.force;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(nx, ny, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const [nx] = toPx(f, 4, 0);
      label(ctx, p, 'צומת', nx, f.top + f.height - 10, { color: p.force, size: 12, weight: 800, bg: p.paper });
    }

    // travel arrows, inside the frame on the left half (the top right holds the buttons)
    const arrowY = yHalf - 0.6;
    travelArrow(ctx, p, f, 0.6, arrowY, 1, 1.6, '1');
    if (s.mode === 'opposite') travelArrow(ctx, p, f, 6.4, arrowY, -1, 1.6, '2');
    else travelArrow(ctx, p, f, 3.4, arrowY, 1, 1.6, '2');

    // the marked particle
    beads(ctx, p, f, [s.P], (x) => sumAt(waves, x, s.t), [s.P]);
    const [, pyP] = toPx(f, s.P, yP);
    label(ctx, p, 'P', pxP + (s.P > 14 ? -13 : 13), pyP + (yP >= 0 ? -14 : 14), { color: p.accent, size: 14, weight: 800 }, false);

    if (!s.graph) return;
    const outer = { x: 0, y: lay.panelTop, w, h: lay.panelH };
    const ymax = Math.ceil(yHalf - 0.5);
    const plot = makePlot(insetBox(outer, GRAPH_INSET), { min: 0, max: T_MAX, label: 'הזמן t (s)', ticks: [0, 1, 2, 3, 4, 5, 6, 7, 8] }, { min: -ymax, max: ymax, label: 'y (cm)' });
    drawAxes(ctx, plot, p, { grid: true });
    label(ctx, p, `גרף העתק־זמן של P (${ltr(`x = ${num(s.P)} cm`)})`, plot.box.x + 6, lay.panelTop + 10, { color: p.ink2, size: 12, weight: 700, align: 'left' });
    if (s.separate) {
      curve(ctx, plot, (t) => displacementAt(w1, s.P, t), colA, 1.8, [8, 5]);
      curve(ctx, plot, (t) => displacementAt(w2, s.P, t), colB, 1.8, [3, 4]);
    }
    curve(ctx, plot, (t) => sumAt(waves, s.P, t), p.ink, 2.6);
    nowLine(ctx, p, plot, s.t, yP);
    if (atNode) label(ctx, p, 'P לא זזה: נקודת צומת', plot.box.x + plot.box.w - 6, plot.py(0) - 12, { color: p.accent, size: 12, weight: 800, align: 'right', bg: p.paper });
  };

  const drawSpeakers = (ctx: CanvasRenderingContext2D, p: Palette, lay: Layout, w: number) => {
    const { f } = lay;
    label(ctx, p, 'מלמעלה: שני רמקולים שרועדים יחד', 14, 16, { color: p.ink, size: 13, weight: 800, align: 'left' });
    label(ctx, p, `כל משבצת ${ltr('1 m')}, ${ltr(`λ = ${trim(s.lambdaS)} m`)}. כהה: חזק; בהיר: שקט.`, 14, 36, { color: p.ink2, size: 12, weight: 600, align: 'left' });
    // the amplitude map, in cells of ~6 px
    const cell = 6;
    ctx.save();
    for (let py = f.top; py < f.top + f.height; py += cell) {
      for (let px = f.left; px < f.left + f.width; px += cell) {
        const [x, y] = fromPx(f, px + cell / 2, py + cell / 2);
        if (x < 0) continue;
        const a = amplitudeFromPaths(1, 1, distance(S1(s), [x, y]), distance(S2(s), [x, y]), s.lambdaS) / 2;
        ctx.fillStyle = withAlpha(p.accent, 0.42 * a * a);
        ctx.fillRect(px, py, cell, cell);
      }
    }
    ctx.restore();
    grid(ctx, p, f, 1);
    // the speakers
    for (const [i, S] of [S1(s), S2(s)].entries()) {
      const [sx, sy] = toPx(f, S[0], S[1]);
      ctx.save();
      ctx.fillStyle = p.ink2;
      ctx.fillRect(sx - 14, sy - 9, 14, 18);
      ctx.beginPath();
      ctx.moveTo(sx, sy - 6);
      ctx.lineTo(sx + 9, sy - 12);
      ctx.lineTo(sx + 9, sy + 12);
      ctx.lineTo(sx, sy + 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      label(ctx, p, `S${i + 1}`, sx - 7, sy + (i === 0 ? 20 : -20), { color: p.ink, size: 13, weight: 800, bg: p.paper }, false);
    }
    // the paths to P
    const [ppx, ppy] = toPx(f, s.px, s.py);
    for (const [i, S] of [S1(s), S2(s)].entries()) {
      const [sx, sy] = toPx(f, S[0] + 0.6, S[1]);
      ctx.save();
      ctx.strokeStyle = i === 0 ? p.ray : p.rayRefl;
      ctx.lineWidth = 2;
      ctx.setLineDash(i === 0 ? [8, 5] : [3, 4]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ppx, ppy);
      ctx.stroke();
      ctx.restore();
      const mx = (sx + ppx) / 2;
      const my = (sy + ppy) / 2 + (i === 0 ? 14 : -14);
      label(ctx, p, `d${i + 1} = ${num(i === 0 ? d1 : d2, 2)} m`, mx, my, { color: p.ink, size: 12, weight: 700, bg: p.paper }, false);
    }
    ctx.save();
    ctx.fillStyle = p.accent;
    ctx.strokeStyle = p.paper;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ppx, ppy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'P', ppx + (s.px > 9 ? -14 : 14), ppy - 12, { color: p.accent, size: 14, weight: 800 }, false);

    // the oscillation at P from each speaker, and the sum
    const outer = { x: 0, y: lay.panelTop, w, h: lay.panelH };
    const plot = makePlot(insetBox(outer, GRAPH_INSET), { min: 0, max: 2, label: 'הזמן, במחזורים (t/T)', ticks: [0, 0.5, 1, 1.5, 2] }, { min: -2, max: 2, label: 'ההעתק ב־P' });
    drawAxes(ctx, plot, p, { grid: true });
    label(ctx, p, 'ב־P: מרמקול 1 (מקווקו ארוך), מרמקול 2 (מקווקו קצר), והסכום (קו מלא)', plot.box.x + 6, lay.panelTop + 10, { color: p.ink2, size: 12, weight: 700, align: 'left' });
    curve(ctx, plot, (t) => displacementAt(s1Wave, 0, t), p.ray, 1.8, [8, 5]);
    curve(ctx, plot, (t) => displacementAt(s2Wave, 0, t), p.rayRefl, 1.8, [3, 4]);
    curve(ctx, plot, (t) => sumAt([s1Wave, s2Wave], 0, t), p.ink, 2.6);
    nowLine(ctx, p, plot, tS % 2, yS1 + yS2);
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const lay = layout(view.w, view.h, s);
    if (sources) drawSpeakers(ctx, p, lay, view.w);
    else drawRope(ctx, p, lay, view.w);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  const set = (patch: Partial<State>, msg?: string) => {
    cancelAnimationFrame(raf.current);
    setS((prev) => {
      const next = { ...prev, ...patch, playing: patch.playing ?? false };
      if (next.mode === 'opposite') next.A2 = next.A1;
      return next;
    });
    if (msg) setLive(msg);
  };

  const describeSame = (n: State) => {
    const c = cyclesApart(n.shift, LAMBDA);
    const k = interferenceKind(phaseDiff(n.shift, LAMBDA));
    return `גל 2 מוזז ב־${n.shift} ס"מ, ${trim(c)} אורכי גל, הפרש מופע של ${periods(c)} מחזור. ${KIND_HE[k]}: משרעת הסכום ${trim(resultantAmplitude(n.A1, n.A2, phaseDiff(n.shift, LAMBDA)))} ס"מ.`;
  };
  const describeSpeakers = (n: State) => {
    const a = distance(S1(n), [n.px, n.py]);
    const b = distance(S2(n), [n.px, n.py]);
    const v = pathKind(b - a, n.lambdaS, 0.03);
    return `P במרחק ${num(a, 2)} מ' מרמקול 1 ו־${num(b, 2)} מ' מרמקול 2. הפרש הדרכים ${num(b - a, 2)} מ', ${num((b - a) / n.lambdaS, 2)} אורכי גל: ${KIND_HE[v.kind]}.`;
  };

  const setT = (t: number) => {
    const tt = cT(((t % T_MAX) + T_MAX) % T_MAX);
    set({ t: tt }, `t = ${num(tt, 2)} s. ההעתק של P ${num(sumAt(waves, s.P, tt), 2)} ס"מ.`);
  };
  const setShift = (x: number) => {
    const shift = cShift(x);
    set({ shift }, describeSame({ ...s, shift }));
  };

  const togglePlay = () => {
    if (!motionAllowed()) return setT(s.t + STEP);
    if (s.playing) return set({ playing: false }, 'נעצר.');
    set({ playing: true }, 'הזמן רץ.');
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const rect = c.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const lay = layout(v.w, v.h, s);
    const [x, y] = fromPx(lay.f, px, py);
    if (phase === 'down') {
      const inFrame = py >= lay.f.top - 10 && py <= lay.f.top + lay.f.height + 20;
      if (inFrame && sources) drag.current = { kind: 'P', x0: x, shift0: s.shift };
      else if (inFrame && s.mode === 'same' && Math.abs(x - s.P) > 0.75) drag.current = { kind: 'wave', x0: x, shift0: s.shift };
      else if (inFrame) drag.current = { kind: 'P', x0: x, shift0: s.shift };
      else if ((s.graph || sources) && py > lay.panelTop) drag.current = { kind: 'time', x0: x, shift0: s.shift };
      else return;
      c.setPointerCapture(e.pointerId);
    }
    const d = drag.current;
    if (!d) return;
    if (phase === 'up') {
      drag.current = null;
      if (sources) setLive(describeSpeakers(s));
      else if (d.kind === 'wave') setLive(describeSame(s));
      else if (d.kind === 'P') setLive(`P ב־x = ${num(s.P)} ס"מ. משרעת התנודה שלה ${trim(ampSum)} ס"מ.`);
      else setLive(`t = ${num(s.t, 2)} s.`);
      return;
    }
    if (d.kind === 'time') {
      const box = insetBox({ x: 0, y: lay.panelTop, w: v.w, h: lay.panelH }, GRAPH_INSET);
      const frac = clamp((px - box.x) / box.w, 0, 1);
      const t = sources ? frac * 2 * PERIOD : frac * T_MAX;
      setS((prev) => ({ ...prev, t: cT(Math.round(t * 20) / 20), playing: false }));
    } else if (sources) {
      setS((prev) => ({ ...prev, px: cPx(x), py: cPy(y), playing: false }));
    } else if (d.kind === 'wave') {
      setS((prev) => ({ ...prev, shift: cShift(d.shift0 + (x - d.x0)), playing: false }));
    } else {
      setS((prev) => ({ ...prev, P: cP(x), playing: false }));
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (sources) {
      const step = e.shiftKey ? 0.5 : 0.1;
      if (e.key === 'ArrowRight') set({ px: cPx(s.px + step) });
      else if (e.key === 'ArrowLeft') set({ px: cPx(s.px - step) });
      else if (e.key === 'ArrowUp') set({ py: cPy(s.py + step) });
      else if (e.key === 'ArrowDown') set({ py: cPy(s.py - step) });
      else if (e.key === ' ' || e.key === 'Enter') return void (e.preventDefault(), setLive(describeSpeakers(s)));
      else return;
      e.preventDefault();
      return;
    }
    if (e.key === 'ArrowRight' && e.shiftKey) set({ P: cP(s.P + 0.5) }, `P ב־x = ${num(s.P + 0.5)} ס"מ.`);
    else if (e.key === 'ArrowLeft' && e.shiftKey) set({ P: cP(s.P - 0.5) }, `P ב־x = ${num(s.P - 0.5)} ס"מ.`);
    else if (e.key === 'ArrowRight') setT(s.t + 0.25);
    else if (e.key === 'ArrowLeft') setT(s.t - 0.25);
    else if ((e.key === 'ArrowUp' || e.key === 'PageUp') && s.mode === 'same') setShift(s.shift + 1);
    else if ((e.key === 'ArrowDown' || e.key === 'PageDown') && s.mode === 'same') setShift(s.shift - 1);
    else if (e.key === 'Home') setT(0);
    else if (e.key === ' ' || e.key === 'Enter') togglePlay();
    else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const c = cyclesApart(s.shift, LAMBDA);
  const stateLabel = sources
    ? `מבט מלמעלה על שני רמקולים שרועדים יחד, במרחק ${trim(s.D)} מטר זה מזה, באורך גל ${trim(s.lambdaS)} מטר. ${describeSpeakers(s)} משרעת התנודה ב־P פי ${trim(ampS)} ממשרעת של רמקול אחד.`
    : s.mode === 'same'
      ? `חבל על רשת משבצות של סנטימטר, ושני גלים נעים בו ימינה: גל 1 במשרעת ${s.A1} ס"מ וגל 2 במשרעת ${s.A2} ס"מ, אורך גל 8 ס"מ. ${describeSame(s)} ברגע t = ${num(s.t, 2)} s הנקודה P ב־x = ${num(s.P)} ס"מ בהעתק ${num(yP, 2)} ס"מ.`
      : `חבל על רשת משבצות של סנטימטר, ושני גלים זהים במשרעת ${s.A1} ס"מ ובאורך גל 8 ס"מ נעים זה לקראת זה. ברגע t = ${num(s.t, 2)} s ${flatNow ? 'החבל ישר לגמרי' : 'החבל מתעקם במקום'}. הנקודות x = 0, 4, 8, 12, 16 ס"מ לא זזות אף פעם. P ב־x = ${num(s.P)} ס"מ, בהעתק ${num(yP, 2)} ס"מ ובמשרעת ${trim(ampSum)} ס"מ${atNode ? ', והיא נקודת צומת' : ''}.`;

  return (
    <SimShell
      fig={props.id}
      label={stateLabel}
      canvasRef={canvasRef}
      aspect={aspectOf(s)}
      live={live}
      tasks={tasks}
      cursor={sources ? 'move' : 'ew-resize'}
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={reset}
      readout={
        sources ? (
          <>
            <span>
              <bdi dir="ltr">d<sub>1</sub> = {num(d1, 2)} m, d<sub>2</sub> = {num(d2, 2)} m</bdi>
            </span>
            <span>
              הפרש הדרכים: <b class="q"><bdi dir="ltr">Δd = {num(dd, 2)} m = {num(cyc, 2)}λ</bdi></b>
            </span>
            <span>
              ב־P: <b class="q">{KIND_HE[verdict.kind]}</b>, משרעת פי <b class="q">{trim(ampS)}</b> ממשרעת של רמקול אחד
            </span>
          </>
        ) : (
          <>
            <span>
              <b class="q"><bdi dir="ltr">t = {num(s.t, 2)} s</bdi></b>
            </span>
            {s.mode === 'same' && (
              <>
                <span>
                  גל 2 מוזז ב־<b class="q"><bdi dir="ltr">Δx = {s.shift} cm = {trim(c)}λ</bdi></b>: הפרש מופע של <b class="q">{periods(c)} מחזור</b>
                </span>
                <span>
                  הסכום: גל באורך <bdi dir="ltr">8 cm</bdi> ובמשרעת <b class="q"><bdi dir="ltr">{trim(ampSum)} cm</bdi></b> ({KIND_HE[kind]})
                </span>
              </>
            )}
            <span>
              ב־P (<bdi dir="ltr">x = {num(s.P)} cm</bdi>):{' '}
              <b class="q">
                <bdi dir="ltr">
                  y<sub>1</sub> = {num(y1P, 2)}, y<sub>2</sub> = {num(y2P, 2)}, y = {num(yP, 2)} cm
                </bdi>
              </b>
            </span>
            <span>
              מהירות P: <b class="q"><bdi dir="ltr">v<sub>y</sub> = {num(vP, 2)} cm/s</bdi></b>
              {s.mode === 'opposite' && (
                <>
                  , משרעת התנודה של P: <b class="q"><bdi dir="ltr">{trim(ampSum)} cm</bdi></b>
                  {atNode && ' (נקודת צומת)'}
                </>
              )}
            </span>
          </>
        )
      }
      controls={
        <>
          <div class="group" role="group" aria-label="הזמן">
            <Toggle label={s.playing ? 'עצירה' : 'הפעלה'} on={s.playing} onChange={togglePlay} />
            <button type="button" class="toggle" onClick={() => setT(s.t + STEP)}>
              צעד של <bdi dir="ltr">0.5 s</bdi>
            </button>
            <button type="button" class="toggle" onClick={() => setT(0)}>
              <bdi dir="ltr">t = 0</bdi>
            </button>
          </div>
          <Slider label="הזמן" min={0} max={T_MAX} step={0.05} value={s.t} format={(v) => `t = ${num(v, 2)} s`} onChange={(v) => setT(v)} />
          {s.mode === 'same' && (
            <>
              <Slider label="ההזזה של גל 2 קדימה" min={0} max={16} step={1} value={s.shift} format={(v) => `Δx = ${v} cm`} onChange={setShift} />
              <Slider label="המשרעת של גל 1" min={0} max={AMP_MAX} step={1} value={s.A1} format={(v) => `${v} cm`} onChange={(v) => set({ A1: cAmp(v) })} />
              <Slider label="המשרעת של גל 2" min={0} max={AMP_MAX} step={1} value={s.A2} format={(v) => `${v} cm`} onChange={(v) => set({ A2: cAmp(v) })} />
            </>
          )}
          {s.mode === 'opposite' && (
            <Slider label="המשרעת של כל גל" min={1} max={AMP_MAX} step={1} value={s.A1} format={(v) => `${v} cm`} onChange={(v) => set({ A1: cAmp(v) })} />
          )}
          {!sources && <Slider label="המקום של P" min={0} max={L} step={0.5} value={s.P} format={(v) => `x = ${num(v)} cm`} onChange={(v) => set({ P: cP(v) })} />}
          {sources && (
            <>
              <Slider label="אורך הגל" min={0.5} max={2} step={0.25} value={s.lambdaS} format={(v) => `λ = ${trim(v)} m`} onChange={(v) => set({ lambdaS: cLam(v) }, describeSpeakers({ ...s, lambdaS: cLam(v) }))} />
              <Slider label="המרחק בין הרמקולים" min={1} max={4} step={0.5} value={s.D} format={(v) => `${trim(v)} m`} onChange={(v) => set({ D: cD(v) })} />
              <Slider label="P: המרחק מהקיר של הרמקולים" min={0.5} max={SX1 - 0.5} step={0.1} value={s.px} format={(v) => `x = ${num(v)} m`} onChange={(v) => set({ px: cPx(v) })} />
              <Slider label="P: הגובה בשרטוט" min={-SY + 0.4} max={SY - 0.4} step={0.1} value={s.py} format={(v) => `y = ${num(v)} m`} onChange={(v) => set({ py: cPy(v) })} />
            </>
          )}
          {!sources && (
            <div class="group" role="group" aria-label="מה מוצג">
              <Toggle label="כל גל לבד (מקווקו)" on={s.separate} onChange={(v) => set({ separate: v })} />
              <Toggle label="נקודה אחר נקודה" on={s.points} onChange={(v) => set({ points: v })} />
              <Toggle label="גרף העתק־זמן של P" on={s.graph} onChange={(v) => set({ graph: v })} />
              {s.mode === 'opposite' && <Toggle label="סימון נקודות הצומת" on={s.nodes} onChange={(v) => set({ nodes: v })} />}
            </div>
          )}
          <p class="hint">
            {sources
              ? 'גררו את P על המבט מלמעלה, או הזיזו אותה בחצים (Shift: צעד של חצי מטר). גררו על הגרף כדי לשנות את הזמן.'
              : s.mode === 'same'
                ? 'גררו את החבל ימינה ושמאלה כדי להזיז את גל 2, וליד הקו המקווקו של P כדי להזיז את P. במקלדת: חצים ימינה ושמאלה משנים את הזמן ברבע שנייה, חצים למעלה ולמטה מזיזים את גל 2 בסנטימטר, Shift עם החצים מזיז את P, רווח או Enter מפעילים ועוצרים.'
                : 'גררו על החבל כדי להזיז את P, ועל הגרף כדי לשנות את הזמן. במקלדת: חצים ימינה ושמאלה משנים את הזמן ברבע שנייה, Shift עם החצים מזיז את P, רווח או Enter מפעילים ועוצרים.'}{' '}
            כשהתנועה מופחתת, "הפעלה" מתקדמת בצעדים.
          </p>
        </>
      }
    />
  );
}
