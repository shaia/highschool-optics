/**
 * A periodic wave on a squared rope (lesson 7.1): the source's motion repeated every T, read off the snapshot
 * (amplitude, wavelength) and off the displacement–time graph of one point (amplitude, period, frequency).
 *
 * The rope runs from 0 to 24 cm on a grid of 1 cm squares; waves move to the right at v = 2 cm/s. The source
 * at x = 0 repeats one motion every period: a sine, straight-segment "zigzag" or a triangle hump followed by a
 * pause. Modes:
 *
 *  - `source`: the source starts at t = 0 and the wave grows from it; the front (x = vt) moves ahead, and the
 *    particle there moves the way the source first moved. The source may stop after one or two periods (one
 *    pulse, two pulses). Below: the displacement–time graph of the source and of the marked particle P,
 *    which is the source's graph x/v later.
 *  - `snapshot`: the steady wave (running for ever) at one instant; a ruler from P to the next particle in
 *    the same phase measures λ; rings mark the particles in the same phase as P, squares those in opposite
 *    phase.
 *  - `history`: the steady wave above and the displacement–time graph of P below, with a ruler for T, and
 *    optionally a second particle Q whose graph is drawn dashed: identical to P's (same phase), upside down
 *    (opposite phase) or shifted.
 *
 * Time runs at real speed; with reduced motion "play" advances in still steps of 0.5 s. The student drags P
 * (and Q) along the rope and the time on the graph, or uses the sliders and the keyboard.
 *
 * Physics from physics/periodic-source (sourceMotion, humpWithPause, sourceAt, ropeAt, steadyAt, ropeSnapshot,
 * historyAtPoint, frontAt, arrivalAt, wavesOut, wavelengthOf, motionOf, phaseMates, hasOppositePhase,
 * cycleStarts) and physics/harmonic (cyclesApart, inPhase, antiPhase). Steps drive it with
 * { kind, first, A, T, pause, t, P, Q, cycles, play, ruler, phases, showQ }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { antiPhase, cyclesApart, inPhase } from '~/physics/harmonic';
import {
  arrivalAt, cycleStarts, frontAt, hasOppositePhase, historyAtPoint, humpWithPause, motionOf, phaseMates, ropeAt, ropeSnapshot,
  sourceAt, sourceMotion, steadyAt, wavelengthOf, wavesOut, type SourceKind, type SourceMotion,
} from '~/physics/periodic-source';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { drawAxes, insetBox, makePlot, type Plot } from './core/plot';
import { fromPx, grid, rope, squareFrame, toPx, type RopeFrame } from './core/rope';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

/** the rope: 0 … 24 cm, one square = 1 cm; waves move right at 2 cm/s */
const L = 24;
const V = 2;
const Y_HALF = 4.2;
const T_MAX = 12;
const STEP = 0.5;
/** the hump of the `hump` source takes 2 s (4 cm of rope) */
const HUMP = 2;

type Mode = 'source' | 'snapshot' | 'history';

const KIND_HE: Record<SourceKind, string> = { sine: 'סינוס', zigzag: 'משולשים', hump: 'גבעה והפסקה' };
const KINDS: SourceKind[] = ['sine', 'zigzag', 'hump'];
const PERIODS = [2, 3, 4, 6];

const TASK_LABEL: Record<string, string> = {
  'one-pulse': 'בחרו "פולס אחד", והריצו עד שכל הפולס יצא מהמקור.',
  'front-P': 'בחרו "בלי הפסקה", והריצו עד שהחזית עוברת את P. לאן P זזה ראשונה?',
  'down-first': 'הפכו את התנועה הראשונה של המקור (למטה), והריצו שוב עד שהחזית עוברת את P.',
  pause: 'בחרו "גבעה והפסקה", הגדילו את ההפסקה, והריצו עד שיש על החבל לפחות שתי גבעות.',
  crest: 'הזיזו את P לרכס: נקודה שההעתק שלה שווה למשרעת.',
  ruler: 'הדליקו את סרגל אורך הגל, והזיזו את P. האם אורך הגל משתנה?',
  same: 'הדליקו את סימון המופע, והזיזו את P לנקודה שאינה רכס ואינה שקע.',
  shape: 'בחרו צורה אחרת (משולשים או גבעה והפסקה), ומדדו בה את אורך הגל.',
  period: 'הדליקו את סרגל זמן המחזור, ושנו את זמן המחזור של המקור.',
  'in-phase': 'הזיזו את Q לנקודה שנמצאת באותו מופע כמו P.',
  'anti-phase': 'הזיזו את Q לנקודה שנמצאת במופע מנוגד ל־P.',
};

interface State {
  kind: SourceKind;
  first: 1 | -1;
  A: number;
  /** period of the sine and zigzag sources [s] */
  T: number;
  /** pause of the hump source [s] */
  pause: number;
  t: number;
  xP: number;
  xQ: number;
  /** 0: the source never stops; 1, 2: it stops after that many periods */
  cycles: number;
  ruler: boolean;
  phases: boolean;
  showQ: boolean;
  playing: boolean;
}

export interface PeriodicSnapshotProps {
  id: string;
  mode?: Mode;
  kind?: SourceKind;
  first?: 1 | -1;
  A?: number;
  T?: number;
  pause?: number;
  t?: number;
  P?: number;
  Q?: number;
  cycles?: number;
  ruler?: boolean;
  phases?: boolean;
  showQ?: boolean;
  /** offer the shape, first-motion, amplitude and period controls */
  pickShape?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const cX = (x: number) => clamp(Math.round(x), 0, L);
const cT = (x: number) => clamp(Math.round(x * 10) / 10, 0, T_MAX);
const cA = (x: number) => clamp(Math.round(x), 1, 3);
const cPer = (x: number) => PERIODS.reduce((b, p) => (Math.abs(p - x) < Math.abs(b - x) ? p : b), 4);
const cPause = (x: number) => clamp(Math.round(x), 0, 4);
const cCycles = (x: number) => (x === 1 || x === 2 ? x : 0);
/** a number for the readout: at most two decimals, no trailing zeros, U+2212 minus */
const fmt = (x: number) => {
  const r = Math.round(x * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toString().replace('-', '−');
};
const isKind = (x: unknown): x is SourceKind => typeof x === 'string' && (KINDS as string[]).includes(x);

const initial = (p: PeriodicSnapshotProps): State => ({
  kind: p.kind ?? 'sine',
  first: p.first ?? 1,
  A: cA(p.A ?? 2),
  T: cPer(p.T ?? 4),
  pause: cPause(p.pause ?? 2),
  t: cT(p.t ?? 0),
  xP: cX(p.P ?? 12),
  xQ: cX(p.Q ?? 20),
  cycles: cCycles(p.cycles ?? 0),
  ruler: p.ruler ?? false,
  phases: p.phases ?? false,
  showQ: p.showQ ?? false,
  playing: false,
});

/** the source of a state */
const motionOfState = (s: State): SourceMotion =>
  s.kind === 'hump' ? humpWithPause(s.A, HUMP, s.pause, s.first) : sourceMotion(s.kind, s.A, s.T, s.first);

const MOVE_HE = { up: 'עולה', down: 'יורדת', rest: 'עומדת ברגע זה' } as const;

export default function PeriodicSnapshot(props: PeriodicSnapshotProps) {
  const mode: Mode = props.mode ?? 'snapshot';
  const steady = mode !== 'source';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef<'P' | 'Q' | 't' | null>(null);
  const startP = useRef(initial(props).xP);
  const startT = useRef(initial(props).T);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));
  const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const next: State = {
            ...prev,
            kind: isKind(st.kind) ? st.kind : prev.kind,
            first: st.first === 1 || st.first === -1 ? st.first : prev.first,
            A: typeof st.A === 'number' ? cA(st.A) : prev.A,
            T: typeof st.T === 'number' ? cPer(st.T) : prev.T,
            pause: typeof st.pause === 'number' ? cPause(st.pause) : prev.pause,
            t: typeof st.t === 'number' ? cT(st.t) : prev.t,
            xP: typeof st.P === 'number' ? cX(st.P) : prev.xP,
            xQ: typeof st.Q === 'number' ? cX(st.Q) : prev.xQ,
            cycles: typeof st.cycles === 'number' ? cCycles(st.cycles) : prev.cycles,
            ruler: typeof st.ruler === 'boolean' ? st.ruler : prev.ruler,
            phases: typeof st.phases === 'boolean' ? st.phases : prev.phases,
            showQ: typeof st.showQ === 'boolean' ? st.showQ : prev.showQ,
            playing: false,
          };
          if (st.play === true) {
            // from the start; with reduced motion, a still frame of the end (12 s: a whole number of periods 2, 3, 4, 6 s)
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
  const m = motionOfState(s);
  const T = m.T;
  const lambda = wavelengthOf(m, V);
  const cycles = s.cycles === 0 ? Infinity : s.cycles;
  const yAt = (x: number, t: number) => (steady ? steadyAt(m, V, x, t) : ropeAt(m, V, x, t, cycles));
  const yP = yAt(s.xP, s.t);
  const yQ = yAt(s.xQ, s.t);
  const moveP = motionOf(m, V, s.xP, s.t, cycles, steady);
  const front = frontAt(V, s.t);
  const arriveP = arrivalAt(V, s.xP);
  const mates = phaseMates(lambda, s.xP, 0, L);
  const opp = hasOppositePhase(m);
  const dx = Math.abs(s.xQ - s.xP);
  const nApart = cyclesApart(dx, lambda);
  const relation: 'same' | 'opposite' | 'half' | 'other' = !s.showQ
    ? 'other'
    : dx > 0 && inPhase(dx, lambda)
      ? 'same'
      : antiPhase(dx, lambda)
        ? opp
          ? 'opposite'
          : 'half'
        : 'other';
  const relationHe =
    dx === 0
      ? 'Q ו־P הן אותה נקודה'
      : relation === 'same'
        ? 'Q באותו מופע כמו P'
        : relation === 'opposite'
          ? 'Q במופע מנוגד ל־P'
          : relation === 'half'
            ? 'Q חצי מחזור אחרי P (בצורה הזאת אין "מופע מנוגד")'
            : 'Q לא באותו מופע ולא במופע מנוגד';

  // tasks
  useEffect(() => {
    if (mode === 'source') {
      if (s.cycles === 1 && s.t >= T) mark('one-pulse');
      if (s.cycles === 0 && s.t > arriveP + 0.25 && s.first === 1) mark('front-P');
      if (s.first === -1 && s.t > arriveP + 0.25) mark('down-first');
      if (s.kind === 'hump' && s.pause >= 2 && s.t >= 2 * T) mark('pause');
    }
    if (mode === 'snapshot') {
      if (Math.abs(yP - s.A) < 1e-9) mark('crest');
      if (s.ruler && s.xP !== startP.current) mark('ruler');
      if (s.phases && Math.abs(Math.abs(yP) - s.A) > 1e-6) mark('same');
      if (s.ruler && s.kind !== 'sine') mark('shape');
    }
    if (mode === 'history') {
      if (s.ruler && s.T !== startT.current) mark('period');
      if (relation === 'same') mark('in-phase');
      if (relation === 'opposite') mark('anti-phase');
    }
  }, [s]);

  /* ---- drawing */
  const layout = (w: number, h: number) => {
    const topH = mode === 'snapshot' ? h : h * 0.5;
    const box = { left: 34, top: 30, width: w - 34 - 14, height: topH - 30 - 22 };
    const f = squareFrame(box, 0, L, Y_HALF);
    return { topH, f };
  };
  const graphBox = (w: number, h: number, topH: number) => insetBox({ x: 0, y: topH + 4, w, h: h - topH - 4 }, { l: 56, r: 16, t: 12, b: 42 });

  const ring = (ctx: CanvasRenderingContext2D, px: number, py: number, color: string, square: boolean) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (square) ctx.rect(px - 7, py - 7, 14, 14);
    else ctx.arc(px, py, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  const bead = (ctx: CanvasRenderingContext2D, pal: Palette, f: RopeFrame, x: number, y: number, name: string, color: string, labelY: number) => {
    const [px, py] = toPx(f, x, y);
    ctx.save();
    ctx.strokeStyle = withAlpha(color, 0.7);
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px, f.top);
    ctx.lineTo(px, f.top + f.height);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.paper;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    const side = x > L - 2 ? -1 : 1;
    label(ctx, pal, name, px + side * 12, labelY, { color, size: 13, weight: 700 }, false);
  };

  const drawRopePanel = (ctx: CanvasRenderingContext2D, pal: Palette, f: RopeFrame) => {
    grid(ctx, pal, f, 1);
    for (let x = 0; x <= L - 2; x += 2) label(ctx, pal, `${x}`, toPx(f, x, 0)[0], f.top + f.height + 10, { color: pal.ink3, size: 10, weight: 500 }, false);
    for (let y = -3; y <= 3; y++) label(ctx, pal, `${y}`.replace('-', '−'), f.left - 8, toPx(f, 0, y)[1], { color: pal.ink3, size: 10, weight: 500, align: 'right' }, false);
    label(ctx, pal, 'x (cm)', f.left + f.width - 2, f.top + f.height + 10, { color: pal.ink3, size: 10, weight: 600, align: 'right' }, false);
    label(ctx, pal, 'y (cm)', f.left + 4, f.top + 8, { color: pal.ink3, size: 10, weight: 600, align: 'left' }, false);

    const pts = ropeSnapshot(m, V, s.t, 0, L, { cycles, steady });
    rope(ctx, pal, f, pts, { width: 3 });

    if (mode === 'source') {
      // the source: a block on the rope's end, moving up and down
      const ys = sourceAt(m, s.t, cycles);
      const [sx, sy] = toPx(f, 0, ys);
      ctx.save();
      ctx.fillStyle = pal.ink2;
      ctx.fillRect(sx - 6, sy - 9, 12, 18);
      ctx.restore();
      label(ctx, pal, 'המקור', f.left + 8, toPx(f, 0, -Y_HALF + 0.5)[1], { color: pal.ink2, size: 12, weight: 700, align: 'left', bg: pal.paper });
      // the front: where the source's first motion has just arrived
      if (front > 0 && front < L) {
        const [fx] = toPx(f, front, 0);
        ctx.save();
        ctx.strokeStyle = pal.ray;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(fx, f.top);
        ctx.lineTo(fx, f.top + f.height);
        ctx.stroke();
        ctx.restore();
        // a short arrow at the front: the way the wave moves
        const ay = toPx(f, 0, Y_HALF - 0.6)[1];
        arrow(ctx, fx + 2, ay, fx + 26, ay, { color: pal.ray, width: 2, head: 8 });
        const fl = front > L - 4 ? -1 : 1;
        if (front > 3) label(ctx, pal, 'החזית', fx + fl * 8, toPx(f, 0, -Y_HALF + 0.5)[1], { color: pal.ray, size: 12, weight: 700, align: fl === 1 ? 'left' : 'right', bg: pal.paper });
      }
    }

    // the ruler for λ: from P to the next particle in the same phase
    if (s.ruler && mode !== 'history') {
      const xa = s.xP + lambda <= L ? s.xP : s.xP - lambda;
      if (xa >= 0) {
        const ry = s.A + 0.7;
        const [ax, ay] = toPx(f, xa, ry);
        const [bx] = toPx(f, xa + lambda, ry);
        arrow(ctx, (ax + bx) / 2, ay, ax, ay, { color: pal.ink, width: 1.6, head: 8 });
        arrow(ctx, (ax + bx) / 2, ay, bx, ay, { color: pal.ink, width: 1.6, head: 8 });
        for (const px of [ax, bx]) {
          ctx.save();
          ctx.strokeStyle = withAlpha(pal.ink, 0.6);
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(px, ay);
          ctx.lineTo(px, toPx(f, 0, yAt(px === ax ? xa : xa + lambda, s.t))[1]);
          ctx.stroke();
          ctx.restore();
        }
        label(ctx, pal, `λ = ${fmt(lambda)} cm`, (ax + bx) / 2, ay - 11, { color: pal.ink, size: 12, weight: 700, bg: pal.paper }, false);
      }
    }

    // the particles in the same phase as P (rings) and in opposite phase (squares)
    if (s.phases) {
      for (const x of mates.same) ring(ctx, ...toPx(f, x, yAt(x, s.t)), pal.accent, false);
      if (opp) for (const x of mates.opposite) ring(ctx, ...toPx(f, x, yAt(x, s.t)), pal.ink2, true);
    }

    bead(ctx, pal, f, s.xP, yP, 'P', pal.accent, f.top + 10);
    if (s.showQ) bead(ctx, pal, f, s.xQ, yQ, 'Q', pal.ink2, f.top + 24);
    // the clock, top left (the top-right corner belongs to the reset and fullscreen buttons)
    label(ctx, pal, `t = ${fmt(s.t)} s`, 8, 12, { color: pal.ink, size: 13, weight: 700, align: 'left' }, false);
  };

  const drawGraph = (ctx: CanvasRenderingContext2D, pal: Palette, plot: Plot) => {
    const { box } = plot;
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
    const stroke = (list: [number, number][], color: string, width: number, dash: number[] = []) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(box.x, box.y - 2, box.w, box.h + 4);
      ctx.clip();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.setLineDash(dash);
      ctx.beginPath();
      list.forEach(([t, y], i) => (i ? ctx.lineTo(plot.px(t), plot.py(y)) : ctx.moveTo(plot.px(t), plot.py(y))));
      ctx.stroke();
      ctx.restore();
    };
    // the source graph builds up with time; the steady graphs are drawn whole and the clock line moves
    const until = mode === 'source' ? Math.max(s.t, 1e-6) : T_MAX;
    if (mode === 'source') stroke(historyAtPoint(m, V, 0, 0, until, { cycles }), pal.ink2, 1.6);
    if (s.showQ) stroke(historyAtPoint(m, V, s.xQ, 0, until, { cycles, steady }), pal.ink2, 2.4, [7, 5]);
    stroke(historyAtPoint(m, V, s.xP, 0, until, { cycles, steady }), pal.accent, 3.2);

    // the clock line and the points now
    ctx.save();
    ctx.strokeStyle = withAlpha(pal.ink3, 0.7);
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(plot.px(s.t), box.y);
    ctx.lineTo(plot.px(s.t), box.y + box.h);
    ctx.stroke();
    ctx.restore();
    const dot = (y: number, color: string) => {
      ctx.save();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(plot.px(s.t), plot.py(y), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    if (s.showQ) dot(yQ, pal.ink2);
    dot(yP, pal.accent);

    // names of the curves, at the left edge of the plot, above the curves
    if (mode === 'source') {
      label(ctx, pal, 'המקור', box.x + 6, plot.py(-3.5), { color: pal.ink2, size: 11, weight: 700, align: 'left', bg: pal.paper });
      label(ctx, pal, 'P (קו עבה)', box.x + 60, plot.py(-3.5), { color: pal.accent, size: 11, weight: 700, align: 'left', bg: pal.paper });
    } else if (s.showQ) {
      label(ctx, pal, 'P: קו מלא   Q: קו מקווקו', box.x + 6, plot.py(-3.5), { color: pal.ink, size: 11, weight: 700, align: 'left', bg: pal.paper });
    }

    // the ruler for T: between two starts of a cycle of P (of the source in the source mode)
    if (s.ruler && mode !== 'snapshot') {
      const starts = mode === 'source' ? [0, T] : cycleStarts(m, V, s.xP, 0, T_MAX);
      if (starts.length >= 2 && starts[1] <= T_MAX) {
        const ry = plot.py(Math.min(s.A + 0.6, 3.6));
        const a = plot.px(starts[0]);
        const b = plot.px(starts[1]);
        arrow(ctx, (a + b) / 2, ry, a, ry, { color: pal.ink, width: 1.6, head: 8 });
        arrow(ctx, (a + b) / 2, ry, b, ry, { color: pal.ink, width: 1.6, head: 8 });
        label(ctx, pal, `T = ${fmt(T)} s`, (a + b) / 2, ry - 11, { color: pal.ink, size: 12, weight: 700, bg: pal.paper }, false);
      }
    }
  };

  const draw = ({ ctx, view, palette: pal }: FrameInfo) => {
    const { w, h } = view;
    const { topH, f } = layout(w, h);
    drawRopePanel(ctx, pal, f);
    if (mode === 'snapshot') return;
    const plot = makePlot(
      graphBox(w, h, topH),
      { min: 0, max: T_MAX, label: 'הזמן t (s)', ticks: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
      { min: -4, max: 4, label: mode === 'source' ? 'ההעתק y (cm)' : 'ההעתק של P, y (cm)', ticks: [-4, -3, -2, -1, 0, 1, 2, 3, 4], format: (v) => `${v}`.replace('-', '−') },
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
  const say = (st: State) => {
    const mm = motionOfState(st);
    const cyc = st.cycles === 0 ? Infinity : st.cycles;
    const y = (x: number) => (steady ? steadyAt(mm, V, x, st.t) : ropeAt(mm, V, x, st.t, cyc));
    return (
      `בזמן ${fmt(st.t)} שניות: P ב־${st.xP} סנטימטרים, ההעתק שלה ${fmt(y(st.xP))} סנטימטרים.` +
      (st.showQ ? ` Q ב־${st.xQ} סנטימטרים, ההעתק שלה ${fmt(y(st.xQ))} סנטימטרים.` : '')
    );
  };
  const togglePlay = () => {
    if (!motionAllowed()) {
      const t = cT((s.t >= T_MAX ? 0 : s.t) + STEP);
      set({ t }, say({ ...s, t }));
      return;
    }
    if (s.playing) return set({ playing: false }, 'נעצר.');
    set({ playing: true, t: s.t >= T_MAX ? 0 : s.t }, 'הזמן רץ.');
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
      if (sy < topH || mode === 'snapshot') {
        const [x] = fromPx(f, sx, sy);
        drag.current = s.showQ && Math.abs(x - s.xQ) < Math.abs(x - s.xP) ? 'Q' : 'P';
      } else drag.current = 't';
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(say(s));
      drag.current = null;
      return;
    }
    if (!drag.current) return;
    if (drag.current === 'P' || drag.current === 'Q') {
      const [x] = fromPx(f, sx, sy);
      const key = drag.current === 'P' ? 'xP' : 'xQ';
      setS((prev) => ({ ...prev, [key]: cX(x) }));
    } else {
      const inner = graphBox(v.w, v.h, topH);
      const t = ((sx - inner.x) / inner.w) * T_MAX;
      setS((prev) => ({ ...prev, t: cT(t), playing: false }));
    }
  };

  const onKey = (e: KeyboardEvent) => {
    const which = e.shiftKey && s.showQ ? 'xQ' : 'xP';
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const x = cX(s[which] + (e.key === 'ArrowRight' ? 1 : -1));
      set({ [which]: x }, say({ ...s, [which]: x }));
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const t = cT(s.t + (e.key === 'ArrowUp' ? STEP : -STEP));
      set({ t, playing: false }, say({ ...s, t }));
    } else if (e.key === ' ' || e.key === 'Enter') togglePlay();
    else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  /* ---- words */
  const f = 1 / T;
  const shapeHe =
    s.kind === 'sine'
      ? 'גל סינוסי'
      : s.kind === 'zigzag'
        ? 'גל של משולשים (קווים ישרים)'
        : `גל של גבעות: גבעה של ${HUMP} שניות ואחריה הפסקה של ${s.pause} שניות`;
  const firstHe = s.first === 1 ? 'למעלה' : 'למטה';
  const stopHe = s.cycles === 0 ? 'בלי הפסקה' : s.cycles === 1 ? 'מחזור אחד ואז עוצר' : 'שני מחזורים ואז עוצר';
  const desc =
    `חבל על רשת של משבצות בנות סנטימטר אחד, והגל נע ימינה במהירות ${V} סנטימטרים לשנייה. ${shapeHe}, במשרעת ${s.A} סנטימטרים, ` +
    `זמן מחזור ${fmt(T)} שניות ואורך גל ${fmt(lambda)} סנטימטרים. ` +
    (mode === 'source'
      ? `המקור בקצה השמאלי התחיל לנוע ${firstHe} ברגע t = 0, ${stopHe}. ברגע t = ${fmt(s.t)} שניות החזית ב־x = ${fmt(Math.min(front, L))} סנטימטרים, והמקור עשה ${fmt(wavesOut(m, s.t))} תנודות. `
      : `ברגע t = ${fmt(s.t)} שניות. `) +
    `הנקודה P ב־x = ${s.xP}, ההעתק שלה ${fmt(yP)} סנטימטרים, והיא ${MOVE_HE[moveP]}.` +
    (s.showQ ? ` הנקודה Q ב־x = ${s.xQ}, ההעתק שלה ${fmt(yQ)} סנטימטרים. ${relationHe}.` : '') +
    (s.phases ? ` באותו מופע כמו P (טבעות): x = ${mates.same.join(', ') || 'אין'}.` + (opp ? ` במופע מנוגד (ריבועים): x = ${mates.opposite.join(', ') || 'אין'}.` : '') : '') +
    (mode === 'snapshot' ? '' : mode === 'source' ? ' למטה: גרף העתק־זמן של המקור ושל P.' : ` למטה: גרף העתק־זמן של P${s.showQ ? ' ושל Q' : ''}.`);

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
            P: <b class="q">x = {s.xP} cm</b>, <b class="q">y = {fmt(yP)} cm</b>, {MOVE_HE[moveP]}
          </span>
          {s.showQ && (
            <span>
              Q: <b class="q">x = {s.xQ} cm</b>, <b class="q">y = {fmt(yQ)} cm</b>
            </span>
          )}
          <span>
            משרעת: <b class="q">A = {s.A} cm</b>
          </span>
          <span>
            אורך גל: <b class="q">λ = {fmt(lambda)} cm</b>
          </span>
          <span>
            זמן מחזור: <b class="q">T = {fmt(T)} s</b>
          </span>
          <span>
            תדירות: <b class="q">f = 1/T = {fmt(f)} Hz</b>
          </span>
          {mode === 'source' && (
            <>
              <span>
                החזית: <b class="q">x = v·t = {fmt(Math.min(front, L))} cm</b>
                {front > L ? ' (מחוץ לאיור)' : ''}
              </span>
              <span>
                תנודות של המקור: <b class="q">t/T = {fmt(wavesOut(m, s.t))}</b>
              </span>
              <span>
                החזית מגיעה ל־P: <b class="q">t = x/v = {fmt(arriveP)} s</b>
              </span>
            </>
          )}
          {s.showQ && (
            <span>
              <b class="q">
                Δx = {dx} cm = {fmt(nApart)}λ
              </b>
              : {relationHe}
            </span>
          )}
          {s.phases && (
            <span>
              באותו מופע כמו P (טבעת): <b class="q">x = {mates.same.join(', ') || '—'} cm</b>
              {opp && (
                <>
                  {' '}
                  · במופע מנוגד (ריבוע): <b class="q">x = {mates.opposite.join(', ') || '—'} cm</b>
                </>
              )}
            </span>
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
          <Slider label="המקום של P" min={0} max={L} step={1} value={s.xP} format={(v) => `${v} cm`} onChange={(v) => set({ xP: cX(v) }, say({ ...s, xP: cX(v) }))} />
          {s.showQ && <Slider label="המקום של Q" min={0} max={L} step={1} value={s.xQ} format={(v) => `${v} cm`} onChange={(v) => set({ xQ: cX(v) }, say({ ...s, xQ: cX(v) }))} />}
          {mode === 'source' && (
            <div class="group" role="group" aria-label="כמה זמן המקור פועל">
              <span class="group-label">המקור:</span>
              <Toggle label="פולס אחד" on={s.cycles === 1} onChange={() => set({ cycles: 1, t: 0, playing: false }, 'המקור יעשה מחזור אחד ויעצור.')} />
              <Toggle label="שני פולסים" on={s.cycles === 2} onChange={() => set({ cycles: 2, t: 0, playing: false }, 'המקור יעשה שני מחזורים ויעצור.')} />
              <Toggle label="בלי הפסקה" on={s.cycles === 0} onChange={() => set({ cycles: 0, t: 0, playing: false }, 'המקור חוזר על התנועה בלי הפסקה.')} />
            </div>
          )}
          {(props.pickShape || mode === 'source') && (
            <>
              <div class="group" role="group" aria-label="התנועה של המקור">
                <span class="group-label">צורה:</span>
                {KINDS.map((k) => (
                  <Toggle key={k} label={KIND_HE[k]} on={s.kind === k} onChange={() => set({ kind: k, t: mode === 'source' ? 0 : s.t, playing: false }, `תנועת המקור: ${KIND_HE[k]}.`)} />
                ))}
              </div>
              <div class="group" role="group" aria-label="התנועה הראשונה של המקור">
                <span class="group-label">המקור מתחיל:</span>
                <Toggle label="למעלה" on={s.first === 1} onChange={() => set({ first: 1, t: mode === 'source' ? 0 : s.t, playing: false }, 'המקור מתחיל לנוע למעלה.')} />
                <Toggle label="למטה" on={s.first === -1} onChange={() => set({ first: -1, t: mode === 'source' ? 0 : s.t, playing: false }, 'המקור מתחיל לנוע למטה.')} />
              </div>
              <Slider label="המשרעת" min={1} max={3} step={1} value={s.A} format={(v) => `${v} cm`} onChange={(v) => set({ A: cA(v) })} />
              {s.kind === 'hump' ? (
                <Slider
                  label="ההפסקה אחרי כל גבעה"
                  min={0}
                  max={4}
                  step={1}
                  value={s.pause}
                  format={(v) => `${v} s`}
                  onChange={(v) => set({ pause: cPause(v) }, `הפסקה של ${cPause(v)} שניות: זמן המחזור ${HUMP + cPause(v)} שניות.`)}
                />
              ) : (
                <Slider
                  label="זמן המחזור של המקור"
                  min={2}
                  max={6}
                  step={1}
                  value={s.T}
                  format={(v) => `${fmt(cPer(v))} s`}
                  onChange={(v) => set({ T: cPer(v) }, `זמן המחזור ${cPer(v)} שניות.`)}
                />
              )}
            </>
          )}
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle
              label={mode === 'snapshot' ? 'סרגל אורך גל' : mode === 'history' ? 'סרגל זמן מחזור' : 'סרגלים: אורך גל וזמן מחזור'}
              on={s.ruler}
              onChange={(v) => set({ ruler: v })}
            />
            {mode !== 'source' && <Toggle label="סימון נקודות באותו מופע כמו P" on={s.phases} onChange={(v) => set({ phases: v })} />}
            {mode === 'history' && <Toggle label="נקודה שנייה Q" on={s.showQ} onChange={(v) => set({ showQ: v })} />}
          </div>
          <p class="hint">
            גררו את P{s.showQ ? ' או את Q' : ''} לאורך החבל{mode === 'snapshot' ? '' : ', או גררו על הגרף כדי לשנות את הזמן'}. במקלדת: חץ ימינה ושמאלה מזיזים את P
            {s.showQ ? ' (עם Shift: את Q)' : ''}, חץ למעלה ולמטה משנים את הזמן בחצי שנייה, רווח מפעיל ועוצר. כשהתנועה מופחתת, הכפתור מקדם את הזמן בצעדים.
          </p>
        </>
      }
    />
  );
}
