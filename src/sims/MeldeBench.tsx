/**
 * Melde's experiment on a lab bench (lesson 7.6). An electric vibrator at the left shakes one end of a string at
 * frequency f; the string runs over a pulley at distance L and a mass m hangs from it, so the tension is F = mg and
 * the wave speed v = √(F/μ). When L is a whole number of half wavelengths the string shows n steady loops; between
 * those settings it only shivers.
 *
 * - What the eye sees: the blurred band (the envelope of the motion) and, in slow motion as under a strobe
 *   light, the string itself. Displacements are drawn 4 times larger than the bench's horizontal scale.
 * - The student drags the pulley (L), changes f (unless the vibrator is the fixed 50-Hz one), the hanging mass and
 *   the string, and records each steady pattern into their own table.
 * - Optionally a graph under the bench: the class table of one of three runs (f against n, 1/n against √m, L against
 *   n), the student's own records (hollow triangles), the best line, and the miscounted row that can be left out
 *   (hollow square) — so the state is never told by colour alone.
 *
 * Keyboard: ←/→ move the pulley (Shift: 5 cm), ↑/↓ change f by 0.1 Hz (Shift: 1 Hz), + and − change the mass by 1 g
 * (Shift: 10 g), Enter records, space plays or pauses, "." steps an eighth of a period of the slow motion.
 * Reduced motion: a still frame at the top of the swing, and the step button.
 *
 * Physics from physics/melde-lab (benchSpeed, shapeAt, steadyLoops, halfWaves, nodePositions, RUNS, graphPoints,
 * runFit, runResult, FREQ_MISCOUNT) and physics/harmonic (tensionFromMass, meldeSpeed).
 * Steps drive it with { f, m (kg), L, string, graph, fit, drop: number[], marks, play, fixed }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { meldeSpeed, tensionFromMass } from '~/physics/harmonic';
import {
  BENCH, DRIVE, FREQ_MISCOUNT, RUNS, STRINGS, benchSpeed, graphPoints, halfWaves, nodePositions, runFit, runResult, shapeAt, steadyLoops,
  type RunId, type StringId,
} from '~/physics/melde-lab';
import { motionAllowed } from '~/progress/settings';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { drawAxes, makePlot, type Plot } from './core/plot';
import { rope, toPx, type RopeFrame, type Vertex } from './core/rope';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

/* ------------------------------------------------------------------ constants */

const L_MIN = 0.3;
const L_MAX = 1.8;
const F_MIN = 5;
const F_MAX = 120;
const M_MIN = 0.02;
const M_MAX = 0.7;
/** vertical exaggeration of the string's displacement on the bench drawing */
const EXAG = 4;
/** the slow motion: the drawn string swings this many times a second, whatever f is (a strobe) */
const SLOW_HZ = 0.8;

type Graph = 'none' | RunId;

const STRING_LABEL: Record<StringId, string> = { thin: 'מיתר דק', standard: 'מיתר רגיל', thick: 'מיתר עבה' };

const TASK_LABEL: Record<string, string> = {
  'find-4': 'מצאו תבנית יציבה של 4 בטנים.',
  'heavier-fewer': 'הגדילו את המסה התלויה עד שתופיע תבנית יציבה עם פחות בטנים מבהתחלה.',
  'mass-2': 'בלי לגעת בתדירות ובאורך, מצאו את המסה שנותנת תבנית יציבה של 2 בטנים.',
  'move-pulley': 'הזיזו את הגלגלת עד שתופיע תבנית יציבה עם בטן אחת יותר מבהתחלה. כמה זזה הגלגלת?',
  'record-4': 'רשמו בטבלה ארבע תבניות יציבות עם מספר בטנים שונה.',
  thick: 'החליפו למיתר העבה, ומצאו בו תבנית יציבה.',
  outlier: 'בגרף: מצאו את השורה שנספרה לא נכון, והוציאו אותה מקו המגמה.',
  fit: 'הציגו את קו המגמה בגרף, וקראו ממנו את מהירות הגל.',
};

const RUN_META: Record<RunId, { title: string; x: string; y: string; xmax: number; ymax: number; xticks: number[]; yticks: number[] }> = {
  freq: {
    title: 'ריצה 1, משנים את התדירות: L = 1.40 m, m = 150 g',
    x: 'מספר הבטנים n',
    y: ltr('f (Hz)'),
    xmax: 7,
    ymax: 90,
    xticks: [0, 1, 2, 3, 4, 5, 6, 7],
    yticks: [0, 15, 30, 45, 60, 75, 90],
  },
  mass: {
    title: 'ריצה 2, משנים את המסה: L = 1.40 m, f = 50 Hz',
    x: ltr('√m (√kg)'),
    y: ltr('1/n'),
    xmax: 0.9,
    ymax: 0.6,
    xticks: [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9],
    yticks: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6],
  },
  length: {
    title: 'ריצה 3, מזיזים את הגלגלת: f = 50 Hz, m = 150 g',
    x: 'מספר הבטנים n',
    y: ltr('L (m)'),
    xmax: 6,
    ymax: 2.1,
    xticks: [0, 1, 2, 3, 4, 5, 6],
    yticks: [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1],
  },
};

/* ------------------------------------------------------------------ state */

interface Record1 {
  n: number;
  f: number;
  m: number;
  L: number;
  str: StringId;
}

interface State {
  f: number;
  m: number;
  L: number;
  str: StringId;
  /** slow-motion phase of the drawn string [rad] */
  phase: number;
  playing: boolean;
  graph: Graph;
  fit: boolean;
  drop: number[];
  marks: boolean;
  fixed: boolean;
  records: Record1[];
}

export interface MeldeBenchProps {
  id: string;
  f?: number;
  /** hanging mass [kg] */
  m?: number;
  L?: number;
  string?: StringId;
  graph?: Graph;
  fit?: boolean;
  drop?: number[];
  /** number the loops and mark the nodes */
  marks?: boolean;
  /** the 50-Hz mains vibrator: f cannot be changed */
  fixed?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const fx = (x: number, d = 2) => x.toFixed(d);
const grams = (m: number) => Math.round(m * 1000);

const initial = (p: MeldeBenchProps): State => ({
  f: clamp(p.fixed ? BENCH.f : (p.f ?? BENCH.f), F_MIN, F_MAX),
  m: clamp(p.m ?? BENCH.m, M_MIN, M_MAX),
  L: clamp(p.L ?? BENCH.L, L_MIN, L_MAX),
  str: p.string ?? 'standard',
  phase: 0,
  playing: false,
  graph: p.graph ?? 'none',
  fit: p.fit ?? false,
  drop: p.drop ?? [],
  marks: p.marks ?? false,
  fixed: p.fixed ?? false,
  records: [],
});

/** world → px for the bench: the string along y = 0, x in metres from the vibrator */
function benchFrame(v: View, hasGraph: boolean): { f: RopeFrame; top: number; bottom: number } {
  const bottom = hasGraph ? v.h * 0.5 : v.h;
  const left = Math.max(64, v.w * 0.1);
  const right = Math.max(56, v.w * 0.08);
  const width = v.w - left - right;
  const s = width / L_MAX;
  const yMid = bottom * 0.4;
  const half = yMid / s;
  return { f: { left, top: 0, width, height: 2 * yMid, x0: 0, x1: L_MAX, y0: -half, y1: half }, top: 0, bottom };
}

function graphPlot(v: View, run: RunId): Plot {
  const meta = RUN_META[run];
  const narrow = v.w < 480;
  const box = { x: narrow ? 58 : 72, y: v.h * 0.5 + 34, w: v.w - (narrow ? 58 : 72) - 24, h: v.h * 0.5 - 34 - (narrow ? 44 : 48) };
  const fmt = (t: number) => (Number.isInteger(t) ? String(t) : String(Number(t.toFixed(2))));
  return makePlot(
    box,
    { min: 0, max: meta.xmax, ticks: meta.xticks, label: meta.x, format: fmt },
    { min: 0, max: meta.ymax, ticks: meta.yticks, label: meta.y, format: fmt },
  );
}

/** a student's record as a point of the chosen graph, or null if it does not belong there */
function recordPoint(r: Record1, run: RunId): [number, number] | null {
  if (r.str !== 'standard') return null;
  if (run === 'freq' && Math.abs(r.L - BENCH.L) < 0.005 && Math.abs(r.m - BENCH.m) < 0.0005) return [r.n, r.f];
  if (run === 'mass' && Math.abs(r.L - BENCH.L) < 0.005 && Math.abs(r.f - BENCH.f) < 0.05) return [Math.sqrt(r.m), 1 / r.n];
  if (run === 'length' && Math.abs(r.f - BENCH.f) < 0.05 && Math.abs(r.m - BENCH.m) < 0.0005) return [r.n, r.L];
  return null;
}

export default function MeldeBench(props: MeldeBenchProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const drag = useRef(false);
  const raf = useRef(0);
  const start = useRef(initial(props));
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  const mu = STRINGS[s.str];
  const F = tensionFromMass(s.m);
  const v = benchSpeed(s.m, mu);
  const lam = v / s.f;
  const x = halfWaves(s.f, s.L, v);
  const n = steadyLoops(s.f, s.L, v);
  const hasGraph = s.graph !== 'none';

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const fixed = typeof st.fixed === 'boolean' ? st.fixed : prev.fixed;
          const next: State = {
            ...prev,
            fixed,
            f: fixed ? BENCH.f : typeof st.f === 'number' ? clamp(st.f, F_MIN, F_MAX) : prev.f,
            m: typeof st.m === 'number' ? clamp(st.m, M_MIN, M_MAX) : prev.m,
            L: typeof st.L === 'number' ? clamp(st.L, L_MIN, L_MAX) : prev.L,
            str: typeof st.string === 'string' && st.string in STRINGS ? (st.string as StringId) : prev.str,
            graph: typeof st.graph === 'string' && ['none', 'freq', 'mass', 'length'].includes(st.graph) ? (st.graph as Graph) : prev.graph,
            fit: typeof st.fit === 'boolean' ? st.fit : prev.fit,
            drop: Array.isArray(st.drop) ? st.drop.filter((k): k is number => typeof k === 'number') : prev.drop,
            marks: typeof st.marks === 'boolean' ? st.marks : prev.marks,
            playing: st.play === true && motionAllowed(),
          };
          if (st.play !== true) next.phase = 0;
          return next;
        }),
      ),
    [props.id],
  );

  // the slow-motion clock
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
      setS((prev) => (prev.playing ? { ...prev, phase: (prev.phase + 2 * Math.PI * SLOW_HZ * dt) % (2 * Math.PI) } : prev));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  /* ---------------------------------------------------------------- tasks (the student's own actions only) */
  const has = (t: string) => props.tasks?.includes(t) ?? false;
  const done = (t: string) => has(t) && markTask(`${props.id}:${t}`);
  const checkTasks = (next: State) => {
    const vv = benchSpeed(next.m, STRINGS[next.str]);
    const nn = steadyLoops(next.f, next.L, vv);
    const st0 = start.current;
    const n0 = steadyLoops(st0.f, st0.L, benchSpeed(st0.m, STRINGS[st0.str]));
    if (nn === 4) done('find-4');
    if (nn !== null && n0 !== null && nn < n0 && next.m > st0.m) done('heavier-fewer');
    if (nn === 2 && Math.abs(next.f - st0.f) < 1e-9 && Math.abs(next.L - st0.L) < 1e-9) done('mass-2');
    if (nn !== null && n0 !== null && nn === n0 + 1 && Math.abs(next.L - st0.L) > 0.05) done('move-pulley');
    if (nn !== null && next.str === 'thick') done('thick');
    if (new Set(next.records.map((r) => r.n)).size >= 4) done('record-4');
    if (next.graph === 'freq' && next.drop.length === 1 && next.drop[0] === FREQ_MISCOUNT) done('outlier');
    if (next.graph !== 'none' && next.fit) done('fit');
  };

  const describe = (st: State) => {
    const vv = benchSpeed(st.m, STRINGS[st.str]);
    const nn = steadyLoops(st.f, st.L, vv);
    return nn
      ? `תבנית יציבה של ${nn} בטנים. f = ${fx(st.f, 1)} Hz, L = ${fx(st.L)} m, m = ${grams(st.m)} g.`
      : `אין תבנית יציבה: המיתר רק רועד. f = ${fx(st.f, 1)} Hz, L = ${fx(st.L)} m, m = ${grams(st.m)} g.`;
  };

  /** a change by the student: apply, announce, check the tasks */
  const change = (patch: Partial<State>) => {
    const next = { ...s, ...patch };
    setS(next);
    setLive(describe(next));
    checkTasks(next);
  };

  const record = () => {
    if (n === null) {
      setLive('אין תבנית יציבה, ולכן אין מה לרשום. כוונו קודם עד שהבטנים יציבים.');
      return;
    }
    const rec: Record1 = { n, f: s.f, m: s.m, L: s.L, str: s.str };
    const next = { ...s, records: [...s.records, rec].slice(-8) };
    setS(next);
    setLive(`נרשם: ${n} בטנים, f = ${fx(s.f, 1)} Hz, L = ${fx(s.L)} m, m = ${grams(s.m)} g. מכאן v = 2Lf/n = ${fx(meldeSpeed(s.f, s.L, n), 1)} m/s.`);
    checkTasks(next);
  };

  const play = () => {
    if (s.playing) {
      setS({ ...s, playing: false });
      setLive('ההילוך האיטי נעצר.');
      return;
    }
    if (!motionAllowed()) {
      setLive('התנועה כבויה בהגדרות. השתמשו בכפתור "צעד".');
      return;
    }
    setS({ ...s, playing: true });
    setLive('המיתר נע בהילוך איטי.');
  };
  const step = () => setS({ ...s, playing: false, phase: (s.phase + Math.PI / 4) % (2 * Math.PI) });

  const toggleDrop = (i: number) => {
    const drop = s.drop.includes(i) ? s.drop.filter((k) => k !== i) : [...s.drop, i].sort((a, b) => a - b);
    change({ drop });
  };

  /* ---------------------------------------------------------------- drawing */

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { f: fr, bottom } = benchFrame(view, hasGraph);
    const P = (xw: number, yw: number) => toPx(fr, xw, yw);
    const narrow = view.w < 480;
    const [x0, y0] = P(0, 0);
    const [xL] = P(s.L, 0);

    // the table top
    ctx.save();
    ctx.fillStyle = withAlpha(p.ink3, 0.18);
    ctx.fillRect(12, bottom * 0.86, view.w - 24, 6);
    ctx.restore();

    // the vibrator: a box on a stand with a vertical blade; the string is tied to the blade
    ctx.save();
    ctx.fillStyle = p.paper2;
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x0 - 50, y0 + 14, 46, 34, 6);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = p.ink2;
    ctx.beginPath();
    ctx.moveTo(x0 - 27, y0 + 48);
    ctx.lineTo(x0 - 27, bottom * 0.86);
    ctx.stroke();
    ctx.strokeStyle = p.equip || p.ink;
    ctx.lineWidth = 3;
    const bladeY = -shapeAt(0, s.f, s.L, v) * Math.cos(s.phase) * EXAG;
    const [, by] = P(0, bladeY);
    ctx.beginPath();
    ctx.moveTo(x0, y0 + 16);
    ctx.lineTo(x0, by);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'מרטט', x0 - 27, y0 + 31, { color: p.ink, size: narrow ? 11 : 12, weight: 700 });
    label(ctx, p, s.fixed ? '50 Hz' : `${fx(s.f, 1)} Hz`, x0 - 27, y0 + 60, { color: p.ink2, size: 11, weight: 600 }, false);

    // the envelope (what the eye sees) and the string at this moment of the slow motion
    const N = 360;
    const env: Vertex[] = [];
    const low: Vertex[] = [];
    const now: Vertex[] = [];
    for (let i = 0; i <= N; i++) {
      const sw = (s.L * i) / N;
      const y = shapeAt(sw, s.f, s.L, v) * EXAG;
      env.push([sw, Math.abs(y)]);
      low.push([sw, -Math.abs(y)]);
      now.push([sw, y * Math.cos(s.phase)]);
    }
    ctx.save();
    ctx.fillStyle = withAlpha(p.accent, 0.16);
    ctx.beginPath();
    env.forEach(([a, b], i) => {
      const [px, py] = P(a, b);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    for (let i = low.length - 1; i >= 0; i--) {
      const [px, py] = P(low[i][0], low[i][1]);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    rope(ctx, p, fr, env, { color: withAlpha(p.accent, 0.7), width: 1.2 });
    rope(ctx, p, fr, low, { color: withAlpha(p.accent, 0.7), width: 1.2 });
    rope(ctx, p, fr, now, { color: p.ink, width: 2.4 });

    // the pulley, the string over it and the hanging mass
    const R = 11;
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.6;
    ctx.fillStyle = p.paper2;
    ctx.beginPath();
    ctx.arc(xL + R * 0.2, y0 + R, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(xL + R * 0.2, y0 + R, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = p.ink;
    ctx.fill();
    // the clamp holding the pulley to the table
    ctx.strokeStyle = p.ink2;
    ctx.beginPath();
    ctx.moveTo(xL + R * 0.2, y0 + R);
    ctx.lineTo(xL + R * 0.2 - 8, bottom * 0.86);
    ctx.stroke();
    // the string down to the mass
    const hang = Math.min(bottom * 0.78, y0 + 30 + 40 * Math.sqrt(s.m / 0.15));
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xL + R * 1.2, y0 + R);
    ctx.lineTo(xL + R * 1.2, hang);
    ctx.stroke();
    const mw = 14 + 10 * Math.sqrt(s.m / 0.15);
    ctx.fillStyle = p.ink2;
    ctx.fillRect(xL + R * 1.2 - mw / 2, hang, mw, mw * 0.9);
    ctx.restore();
    label(ctx, p, `m = ${grams(s.m)} g`, Math.min(xL + R * 1.2, view.w - 40), hang + mw * 0.9 + 12, { color: p.ink, size: 12, weight: 700, bg: p.paper }, false);
    // above the string next to the pulley, clear of the band there (and below the corner buttons)
    let near = 0;
    for (let k = 0; k <= 12; k++) {
      const sw = s.L - ((k / 12) * 28) / (fr.width / (fr.x1 - fr.x0));
      if (sw > 0) near = Math.max(near, Math.abs(shapeAt(sw, s.f, s.L, v)) * EXAG);
    }
    label(ctx, p, 'גלגלת', xL + R * 0.2, Math.max(52, P(s.L, near)[1] - 12), { color: p.ink2, size: 11, weight: 600, bg: p.paper });

    // the ruler: L from the blade to the top of the pulley
    const yr = y0 + Math.min(70, (bottom * 0.86 - y0) * 0.55);
    arrow(ctx, (x0 + xL) / 2, yr, x0, yr, { color: p.ink2, width: 1.4, head: 7 });
    arrow(ctx, (x0 + xL) / 2, yr, xL, yr, { color: p.ink2, width: 1.4, head: 7 });
    label(ctx, p, `L = ${fx(s.L)} m`, (x0 + xL) / 2, yr + 12, { color: p.ink, size: 12, weight: 700, bg: p.paper }, false);

    // loops and nodes, numbered (counting loops, not nodes)
    if (s.marks && n !== null) {
      const nodes = nodePositions(s.L, n);
      ctx.save();
      for (const xn of nodes) {
        const [px, py] = P(xn, 0);
        ctx.strokeStyle = p.ink;
        ctx.fillStyle = p.paper;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      const top = (DRIVE.a / DRIVE.delta) * EXAG;
      for (let k = 0; k < n; k++) {
        const [px, py] = P(((k + 0.5) * s.L) / n, top);
        label(ctx, p, String(k + 1), px, py - 10, { color: p.accent, size: 12, weight: 700 }, false);
      }
    }

    // the state of the pattern, top left (the reset and fullscreen buttons are top right)
    const msg = n !== null ? `תבנית יציבה: ${n} בטנים` : 'אין תבנית יציבה';
    label(ctx, p, msg, 14, 18, { color: n !== null ? p.ink : p.ink2, size: narrow ? 12 : 13, weight: 700, align: 'left', bg: p.paper });
    label(ctx, p, 'ההעתקים בציור מוגדלים פי 4', 14, bottom * 0.86 + 18, { color: p.ink3, size: 11, weight: 500, align: 'left' });

    if (hasGraph) drawGraph(ctx, p, view, s.graph as RunId);
  };

  const drawGraph = (ctx: CanvasRenderingContext2D, p: Palette, view: View, run: RunId) => {
    const plot = graphPlot(view, run);
    const meta = RUN_META[run];
    ctx.save();
    ctx.strokeStyle = p.rule;
    ctx.beginPath();
    ctx.moveTo(12, view.h * 0.5 + 2);
    ctx.lineTo(view.w - 12, view.h * 0.5 + 2);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, meta.title, view.w / 2, view.h * 0.5 + 16, { color: p.ink, size: view.w < 480 ? 11 : 12, weight: 700 });
    drawAxes(ctx, plot, p);
    const { X, Y } = graphPoints(run);
    const { box } = plot;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y - 6, box.w + 6, box.h + 6);
    ctx.clip();
    if (s.fit) {
      const line = runFit(run, s.drop);
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(plot.px(0), plot.py(line.intercept));
      ctx.lineTo(plot.px(meta.xmax), plot.py(line.intercept + line.slope * meta.xmax));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // the class table: circles in the fit, hollow squares left out of it
    for (let i = 0; i < X.length; i++) {
      const px = plot.px(X[i]);
      const py = plot.py(Y[i]);
      const out = s.drop.includes(i);
      ctx.beginPath();
      if (out) ctx.rect(px - 5, py - 5, 10, 10);
      else ctx.arc(px, py, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = out ? p.paper : p.ink;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = out ? p.ink3 : p.ink;
      ctx.stroke();
    }
    // the student's own records: hollow triangles
    for (const r of s.records) {
      const q = recordPoint(r, run);
      if (!q) continue;
      const px = plot.px(q[0]);
      const py = plot.py(q[1]);
      ctx.beginPath();
      ctx.moveTo(px, py - 7);
      ctx.lineTo(px - 6, py + 5);
      ctx.lineTo(px + 6, py + 5);
      ctx.closePath();
      ctx.lineWidth = 2;
      ctx.strokeStyle = p.accent;
      ctx.stroke();
    }
    ctx.restore();
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 2.2, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  /* ---------------------------------------------------------------- input */

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const vw = viewRef.current;
    if (!vw) return;
    const c = e.currentTarget as HTMLCanvasElement;
    const r = c.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    const { f: fr, bottom } = benchFrame(vw, hasGraph);
    if (phase === 'up') {
      if (drag.current) {
        setLive(describe(s));
        checkTasks(s);
      }
      drag.current = false;
      return;
    }
    if (phase === 'down') {
      // a tap on a point of the graph leaves it out of the best line (or puts it back)
      if (hasGraph && py > vw.h * 0.5) {
        const plot = graphPlot(vw, s.graph as RunId);
        const { X, Y } = graphPoints(s.graph as RunId);
        const k = X.findIndex((xv, i) => Math.hypot(px - plot.px(xv), py - plot.py(Y[i])) < 14);
        if (k >= 0) toggleDrop(k);
        return;
      }
      const [xL] = toPx(fr, s.L, 0);
      if (Math.abs(px - xL) > 34 || py > bottom) return;
      drag.current = true;
      c.setPointerCapture(e.pointerId);
    }
    if (!drag.current) return;
    const Lw = fr.x0 + ((px - fr.left) / fr.width) * (fr.x1 - fr.x0);
    setS((prev) => ({ ...prev, L: r2(clamp(Lw, L_MIN, L_MAX)) }));
  };

  const onKey = (e: KeyboardEvent) => {
    const big = e.shiftKey;
    if (e.key === 'ArrowLeft') change({ L: r2(clamp(s.L - (big ? 0.05 : 0.01), L_MIN, L_MAX)) });
    else if (e.key === 'ArrowRight') change({ L: r2(clamp(s.L + (big ? 0.05 : 0.01), L_MIN, L_MAX)) });
    else if (e.key === 'ArrowUp' && !s.fixed) change({ f: r1(clamp(s.f + (big ? 1 : 0.1), F_MIN, F_MAX)) });
    else if (e.key === 'ArrowDown' && !s.fixed) change({ f: r1(clamp(s.f - (big ? 1 : 0.1), F_MIN, F_MAX)) });
    else if (e.key === '+' || e.key === '=') change({ m: r3(clamp(s.m + (big ? 0.01 : 0.001), M_MIN, M_MAX)) });
    else if (e.key === '-' || e.key === '_') change({ m: r3(clamp(s.m - (big ? 0.01 : 0.001), M_MIN, M_MAX)) });
    else if (e.key === 'Enter') record();
    else if (e.key === ' ') play();
    else if (e.key === '.') step();
    else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  /* ---------------------------------------------------------------- panel */

  const vMeasured = n !== null ? meldeSpeed(s.f, s.L, n) : null;
  const run = hasGraph ? (s.graph as RunId) : null;
  const line = run ? runFit(run, s.drop) : null;
  const result = run ? runResult(run, s.drop) : null;
  const cell = { padding: '3px 8px', borderBottom: '1px solid var(--rule)', textAlign: 'center' as const };
  const head = { ...cell, color: 'var(--ink-2)', whiteSpace: 'nowrap' as const };

  return (
    <SimShell
      fig={props.id}
      label={`ניסוי מלדה: מרטט בתדירות ${fx(s.f, 1)} הרץ מרעיד קצה של ${STRING_LABEL[s.str]}. המיתר עובר מעל גלגלת במרחק ${fx(s.L)} מטר, ותלויה בו מסה של ${grams(s.m)} גרם, כלומר מתיחות של ${fx(F)} ניוטון. מהירות הגל במיתר ${fx(v, 1)} מטר לשנייה ואורך הגל ${fx(lam)} מטר, ולכן לאורך המיתר נכנסים ${fx(x)} חצאי אורך גל. ${n !== null ? `רואים תבנית יציבה של ${n} בטנים.` : 'אין תבנית יציבה: המיתר רק רועד.'}${run ? ` מתחת: גרף של ${RUN_META[run].title}.` : ''}`}
      canvasRef={canvasRef}
      aspect={hasGraph ? 1.15 : 2.2}
      live={live}
      tasks={tasks}
      cursor="ew-resize"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={reset}
      readout={
        <>
          <span>
            מתיחות: <b class="q"><bdi dir="ltr">F = mg = {fx(F)} N</bdi></b>
          </span>
          <span>
            צפיפות אורכית: <b class="q"><bdi dir="ltr">μ = {fx(mu * 1000, 1)} g/m</bdi></b>
          </span>
          <span>
            מהירות הגל: <b class="q"><bdi dir="ltr">v = √(F/μ) = {fx(v, 1)} m/s</bdi></b>
          </span>
          <span>
            אורך הגל: <b class="q"><bdi dir="ltr">λ = v/f = {fx(lam)} m</bdi></b>
          </span>
          <span>
            חצאי גל במיתר: <b class="q"><bdi dir="ltr">2L/λ = {fx(x)}</bdi></b>
          </span>
          <span>
            תבנית: <b class="q">{n !== null ? <><bdi dir="ltr">n = {n}</bdi> בטנים</> : 'לא יציבה'}</b>
          </span>
          <span>
            מהספירה: <b class="q">{vMeasured !== null ? <bdi dir="ltr">v = 2Lf/n = {fx(vMeasured, 1)} m/s</bdi> : '—'}</b>
          </span>
          {run && line && result !== null && (
            <span>
              קו המגמה: שיפוע <b class="q"><bdi dir="ltr">{fx(line.slope, run === 'mass' ? 3 : 2)} {run === 'freq' ? 'Hz' : run === 'mass' ? '1/√kg' : 'm'}</bdi></b>, חיתוך{' '}
              <b class="q"><bdi dir="ltr">{fx(line.intercept, run === 'freq' ? 1 : 3)}</bdi></b>, ומכאן{' '}
              <b class="q">
                {run === 'mass' ? <bdi dir="ltr">μ = {fx(result * 1000, 2)} g/m</bdi> : <bdi dir="ltr">v = {fx(result, 1)} m/s</bdi>}
              </b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="תנועה ומדידה">
            <Toggle label={s.playing ? 'עצירה' : 'הילוך איטי'} on={s.playing} onChange={play} />
            <button type="button" class="toggle" onClick={step}>
              צעד של שמינית תנודה
            </button>
            <button type="button" class="toggle" onClick={record}>
              רישום בטבלה
            </button>
            <Toggle label="מספור בטנים וצמתים" on={s.marks} onChange={(on) => change({ marks: on })} />
          </div>
          {s.fixed ? (
            <p class="hint">המרטט מחובר לרשת החשמל ורוטט בתדירות קבועה של 50 Hz.</p>
          ) : (
            <Slider label="תדירות המרטט" min={F_MIN} max={F_MAX} step={0.1} value={s.f} format={(q) => `${fx(q, 1)} Hz`} onChange={(q) => change({ f: r1(q) })} />
          )}
          <Slider label="המסה התלויה" min={M_MIN * 1000} max={M_MAX * 1000} step={1} value={grams(s.m)} format={(q) => `${Math.round(q)} g`} onChange={(q) => change({ m: r3(q / 1000) })} />
          <div class="group" role="group" aria-label="כוונון עדין של המסה">
            <button type="button" class="toggle" onClick={() => change({ m: r3(clamp(s.m - 0.001, M_MIN, M_MAX)) })}>
              מסה: פחות גרם
            </button>
            <button type="button" class="toggle" onClick={() => change({ m: r3(clamp(s.m + 0.001, M_MIN, M_MAX)) })}>
              מסה: עוד גרם
            </button>
          </div>
          <Slider label="המרחק לגלגלת" min={L_MIN} max={L_MAX} step={0.01} value={s.L} format={(q) => `${fx(q)} m`} onChange={(q) => change({ L: r2(q) })} />
          <div class="group" role="group" aria-label="המיתר">
            {(Object.keys(STRINGS) as StringId[]).map((k) => (
              <Toggle key={k} label={`${STRING_LABEL[k]} (${fx(STRINGS[k] * 1000, 1)} g/m)`} on={s.str === k} onChange={() => change({ str: k })} />
            ))}
          </div>
          {hasGraph && (
            <div class="group" role="group" aria-label="הגרף">
              <Toggle label="קו מגמה" on={s.fit} swatch="var(--accent)" onChange={(on) => change({ fit: on })} />
              {RUNS[s.graph as RunId].x.map((_, i) => (
                <Toggle key={i} label={`שורה ${i + 1}`} on={!s.drop.includes(i)} onChange={() => toggleDrop(i)} />
              ))}
            </div>
          )}
          {run && (
            <div style={{ width: '100%', overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', fontSize: '0.82rem', fontVariantNumeric: 'tabular-nums', direction: 'ltr', margin: '0 auto' }}>
                <caption style={{ direction: 'rtl', color: 'var(--ink-2)', paddingBottom: '4px' }}>טבלת הכיתה, {RUN_META[run].title}</caption>
                <tbody>
                  <tr>
                    <th scope="row" style={head}>n</th>
                    {RUNS[run].x.map((xv, i) => (
                      <td key={i} style={{ ...cell, textDecoration: s.drop.includes(i) ? 'line-through' : 'none' }}>
                        {xv}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" style={head}>{run === 'freq' ? 'f (Hz)' : run === 'mass' ? 'm (g)' : 'L (m)'}</th>
                    {RUNS[run].y.map((yv, i) => (
                      <td key={i} style={{ ...cell, textDecoration: s.drop.includes(i) ? 'line-through' : 'none' }}>
                        {run === 'freq' ? fx(yv, 1) : run === 'mass' ? grams(yv) : fx(yv)}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {s.records.length > 0 && (
            <div style={{ width: '100%', overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', fontSize: '0.82rem', fontVariantNumeric: 'tabular-nums', direction: 'ltr', margin: '0 auto' }}>
                <caption style={{ direction: 'rtl', color: 'var(--ink-2)', paddingBottom: '4px' }}>המדידות שלכם</caption>
                <thead>
                  <tr>
                    {['n', 'f (Hz)', 'L (m)', 'm (g)', 'μ (g/m)', 'v = 2Lf/n (m/s)'].map((h) => (
                      <th key={h} scope="col" style={head}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.records.map((r, i) => (
                    <tr key={i}>
                      <td style={cell}>{r.n}</td>
                      <td style={cell}>{fx(r.f, 1)}</td>
                      <td style={cell}>{fx(r.L)}</td>
                      <td style={cell}>{grams(r.m)}</td>
                      <td style={cell}>{fx(STRINGS[r.str] * 1000, 1)}</td>
                      <td style={cell}>{fx(meldeSpeed(r.f, r.L, r.n), 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p class="hint">
            גררו את הגלגלת. במקלדת: חץ ימינה ושמאלה מזיזים את הגלגלת, חץ למעלה ולמטה משנים את התדירות, פלוס ומינוס משנים את המסה בגרם, Enter רושם
            מדידה, רווח מפעיל ועוצר, ונקודה מקדמת צעד. בגרף: הקישו על נקודה כדי להוציא אותה מקו המגמה.
          </p>
        </>
      }
    />
  );
}
