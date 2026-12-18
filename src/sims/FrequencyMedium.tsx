/**
 * Lesson 7.2 (the wave speed, v = fλ): who sets f, who sets v, and how λ follows. Four modes, three of them on
 * the squared grid of chapters 6–7 (1-cm squares, the chapter's wave: A = 2 cm, λ = 8 cm, T = 4 s, v = 2 cm/s).
 *
 * `derive`: a source at x = 0 starts at t = 0 on a rope at rest. The stretch of rope made in each of the
 *   source's periods is shaded and labelled ("מחזור 1" at the front), so after n periods the rope holds n
 *   wavelengths and the front is at nλ: one period, one wavelength. A marked point P (drag it) counts the crests
 *   that pass it after the front arrives: each one λ behind the last, so f·Δt crests are a length vΔt of wave.
 * `source`: the steady wave of a source (frequency slider) on a rope the student picks (three ropes, three
 *   speeds); the amplitude slider changes neither v nor λ. λ = v/f is marked between two crests.
 * `joint`: the started wave crosses a joint at x = 12 cm into a rope four times heavier (speed halves) or
 *   lighter (speed doubles). The joint moves at the incident rhythm, so both sides have the same period and
 *   λ2 = v2·T. The reflected wave is left out and the transmitted wave drawn at the incident height (Bagrut
 *   figures do the same; the true height is in the readout, beyond the Bagrut). Two marked points, P on the
 *   first rope and Q on the second, count their oscillations.
 * `lab`: measured λ at six frequencies (ultrasound in a water tank, or a long spring as it hangs and stretched),
 *   plotted against f or 1/f; the best line through the λ–1/f points has slope v. A cursor on the horizontal
 *   axis (drag it) reads the line.
 *
 * Physics from physics/harmonic (harmonic, displacementAt) and physics/frequency-medium (frontAt, startedAt,
 * periodSegment, crestTimes, jointWave, jointAt, jointFront, jointArrival, oscillationsAt, transmittedAmplitude,
 * LABS, lambdaLine). Steps drive it with { t, play, P, periods, f, v, A, heavyRight, lab, axis, fit, cursor }.
 * Reduced motion: still frames, and the play button advances the clock by one step.
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  LABS, crestTimes, frontAt, jointArrival, jointAt, jointFront, jointWave, jointWavelengths, lambdaLine, oscillationsAt, periodSegment,
  startedAt, transmittedAmplitude, type LabId,
} from '~/physics/frequency-medium';
import { displacementAt, harmonic } from '~/physics/harmonic';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { drawAxes, drawMarker, insetBox, makePlot, type Plot } from './core/plot';
import { beads, fromPx, grid, rope, squareFrame, toPx, travelArrow, type RopeFrame } from './core/rope';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

export type FrequencyMode = 'derive' | 'source' | 'joint' | 'lab';

/* ---- the scenes (cm, s) ---- */
const A0 = 2;
const DERIVE = { lambda: 8, T: 4, x1: 32, tMax: 16 } as const;
const SOURCE = { x1: 32, tMax: 40 } as const;
const JOINT = { T: 4, vLight: 2, vHeavy: 1, J: 12, x1: 30, tMax: 20 } as const;
/** the three ropes of `source` mode: speed in cm/s */
const ROPES = [
  { id: 'heavy', he: 'חבל כבד', v: 1 },
  { id: 'plain', he: 'חבל רגיל', v: 2 },
  { id: 'tight', he: 'חבל מתוח יותר', v: 3 },
] as const;
type LabView = 'ultrasound' | 'springs';
/** simulated seconds per real second */
const PACE = 2;

const TASK_LABEL: Record<string, string> = {
  'one-period': 'הריצו את הזמן מחזור אחד בדיוק, t = 4 s. כמה אורכי גל יש על החבל, ואיפה החזית?',
  four: 'הריצו ארבעה מחזורים. איזה קטע של החבל נוצר במחזור הראשון, ואיפה הוא עכשיו?',
  count: 'גררו את P ל־x = 12 cm והריצו עד שעברו שני מחזורים מאז שהחזית הגיעה אליה. כמה רכסים עברו בה?',
  'double-f': 'הכפילו את התדירות של המקור באותו חבל. מה קרה לאורך הגל, ומה למהירות?',
  medium: 'החליפו חבל בלי לגעת בתדירות. מה קרה לאורך הגל?',
  amplitude: 'שנו את המשרעת. האם אורך הגל השתנה?',
  cross: 'הריצו עד שהגל עובר את החיבור ומגיע לקצה האיור. ספרו משבצות: מה אורך הגל בכל חבל?',
  'same-f': 'השוו את מספר התנודות של P ושל Q מהרגע שהגל הגיע לכל אחת. האם הן מתנודדות באותו קצב?',
  reverse: 'הפכו: שלחו את הגל מהחבל הכבד אל הקל, והריצו עד הסוף.',
  linear: 'העבירו את הציר האופקי ל־1/f והציגו את הקו הטוב ביותר. האם הוא עובר בראשית?',
  read: 'גררו את הסמן על הציר האופקי וקראו שתי נקודות רחוקות על הקו. חשבו מהן את השיפוע.',
  springs: 'עברו לשני הקפיצים. איזה קו תלול יותר, ולמה?',
};

export interface FrequencyMediumProps {
  id: string;
  mode?: FrequencyMode;
  t?: number;
  /** derive / source: x of the marked point P [cm]; joint: P on the first rope */
  P?: number;
  /** joint: Q on the second rope [cm] */
  Q?: number;
  /** derive: shade the stretch made in each period */
  periods?: boolean;
  /** source: frequency [Hz], rope speed [cm/s], amplitude [cm] */
  f?: number;
  v?: number;
  A?: number;
  /** joint: the heavy rope is on the right (light → heavy) */
  heavyRight?: boolean;
  /** lab */
  lab?: LabView;
  axis?: 'f' | 'inv';
  fit?: boolean;
  cursor?: number;
  tasks?: string[];
}

interface State {
  t: number;
  playing: boolean;
  P: number;
  Q: number;
  periods: boolean;
  f: number;
  v: number;
  A: number;
  heavyRight: boolean;
  lab: LabView;
  axis: 'f' | 'inv';
  fit: boolean;
  /** lab: cursor as a fraction of the horizontal axis, 0..1 */
  cursor: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const half = (x: number) => Math.round(x * 2) / 2;
const fmt = (x: number, d = 1) => (Math.abs(x) < 5e-10 ? (0).toFixed(d) : x.toFixed(d)).replace('-', '−');
const isRopeV = (v: unknown): v is number => typeof v === 'number' && ROPES.some((r) => r.v === v);

const tMaxOf = (mode: FrequencyMode) => (mode === 'derive' ? DERIVE.tMax : mode === 'joint' ? JOINT.tMax : SOURCE.tMax);
const stepOf = (mode: FrequencyMode) => (mode === 'joint' ? 1 : 0.5);

function initial(p: FrequencyMediumProps): State {
  const mode = p.mode ?? 'derive';
  return {
    t: clamp(p.t ?? (mode === 'source' ? 6 : 0), 0, tMaxOf(mode)),
    playing: false,
    P: p.P ?? (mode === 'joint' ? 6 : 12),
    Q: p.Q ?? 20,
    periods: p.periods ?? true,
    f: clamp(p.f ?? 0.25, 0.125, 1),
    v: isRopeV(p.v) ? p.v : 2,
    A: clamp(p.A ?? A0, 1, 3),
    heavyRight: p.heavyRight ?? true,
    lab: p.lab ?? 'ultrasound',
    axis: p.axis ?? 'f',
    fit: p.fit ?? false,
    cursor: clamp(p.cursor ?? 0.5, 0, 1),
  };
}

/** the joint of the current state */
const jointOf = (s: State) => (s.heavyRight ? jointWave(A0, JOINT.T, JOINT.vLight, JOINT.vHeavy, JOINT.J) : jointWave(A0, JOINT.T, JOINT.vHeavy, JOINT.vLight, JOINT.J));

/** points of a curve y(x) on [a, b], with at least 32 samples per wavelength */
function sampled(a: number, b: number, lambda: number, y: (x: number) => number): [number, number][] {
  const out: [number, number][] = [];
  if (b <= a) return out;
  const n = Math.max(2, Math.ceil(((b - a) / lambda) * 40));
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    out.push([x, y(x)]);
  }
  return out;
}

/* ---- lab: what each view plots ---- */
interface Series {
  he: string;
  xs: number[];
  ys: number[];
  marker: 'dot' | 'square';
  color: (p: Palette) => string;
}
interface LabSpec {
  series: Series[];
  xLabel: string;
  yLabel: string;
  xMax: number;
  yMax: number;
  /** slope of the plotted line → m/s */
  toSI: number;
  slopeUnit: string;
  fmtX: (x: number) => string;
}
function labSpec(view: LabView, axis: 'f' | 'inv'): LabSpec {
  if (view === 'ultrasound') {
    const t = LABS.ultrasound;
    // λ in cm; f in kHz or 1/f in μs: a slope of 1 cm/μs is 10⁴ m/s
    return {
      series: [
        {
          he: 'מים',
          xs: t.f.map((f) => (axis === 'f' ? f / 1e3 : 1e6 / f)),
          ys: t.lambda.map((l) => l * 100),
          marker: 'dot',
          color: (p) => p.accent,
        },
      ],
      xLabel: axis === 'f' ? 'f (kHz)' : '1/f (μs)',
      yLabel: 'λ (cm)',
      xMax: axis === 'f' ? 70 : 60,
      yMax: 8,
      toSI: 1e4,
      slopeUnit: 'cm/μs',
      fmtX: (x) => fmt(x, 1),
    };
  }
  const a = LABS.spring;
  const b = LABS.springTight;
  const xs = (f: number[]) => f.map((x) => (axis === 'f' ? x : 1 / x));
  return {
    series: [
      { he: 'הקפיץ התלוי', xs: xs(a.f), ys: a.lambda, marker: 'dot', color: (p) => p.accent },
      { he: 'הקפיץ המתוח', xs: xs(b.f), ys: b.lambda, marker: 'square', color: (p) => p.ray },
    ],
    xLabel: axis === 'f' ? 'f (Hz)' : '1/f (s)',
    yLabel: 'λ (m)',
    xMax: axis === 'f' ? 4.5 : 1.1,
    yMax: 5,
    toSI: 1,
    slopeUnit: 'm/s',
    fmtX: (x) => fmt(x, 2),
  };
}
/** best line through one series (only meaningful against 1/f) */
const seriesLine = (view: LabView, k: number) => lambdaLine(view === 'ultrasound' ? LABS.ultrasound : k === 0 ? LABS.spring : LABS.springTight);
/** the line in plot units: ultrasound λ[cm] = (slope·100/10⁶)·(1/f)[μs] + intercept·100 */
function lineInPlot(view: LabView, k: number): { slope: number; intercept: number } {
  const l = seriesLine(view, k);
  return view === 'ultrasound' ? { slope: (l.slope * 100) / 1e6, intercept: l.intercept * 100 } : l;
}

export default function FrequencyMedium(props: FrequencyMediumProps) {
  const mode: FrequencyMode = props.mode ?? 'derive';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef<'P' | 'Q' | 'cursor' | null>(null);
  const frame = useRef<RopeFrame | null>(null);
  const plotRef = useRef<Plot | null>(null);
  const start = useRef(initial(props));
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));
  const tMax = tMaxOf(mode);
  const step = stepOf(mode);

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const next: State = {
            ...prev,
            P: typeof st.P === 'number' ? st.P : prev.P,
            Q: typeof st.Q === 'number' ? st.Q : prev.Q,
            periods: typeof st.periods === 'boolean' ? st.periods : prev.periods,
            f: typeof st.f === 'number' ? clamp(st.f, 0.125, 1) : prev.f,
            v: isRopeV(st.v) ? st.v : prev.v,
            A: typeof st.A === 'number' ? clamp(st.A, 1, 3) : prev.A,
            heavyRight: typeof st.heavyRight === 'boolean' ? st.heavyRight : prev.heavyRight,
            lab: st.lab === 'ultrasound' || st.lab === 'springs' ? st.lab : prev.lab,
            axis: st.axis === 'f' || st.axis === 'inv' ? st.axis : prev.axis,
            fit: typeof st.fit === 'boolean' ? st.fit : prev.fit,
            cursor: typeof st.cursor === 'number' ? clamp(st.cursor, 0, 1) : prev.cursor,
            playing: false,
          };
          next.t = clamp(typeof st.t === 'number' ? st.t : prev.t, 0, tMaxOf(mode));
          if (st.play === true && motionAllowed()) next.playing = true;
          return next;
        }),
      ),
    [props.id, mode],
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
        const tm = tMaxOf(mode);
        const t = prev.t + dt * PACE;
        // the steady wave of `source` mode loops; the started waves stop at the end of the run
        if (t >= tm) return mode === 'source' ? { ...prev, t: t - tm + 8 } : { ...prev, t: tm, playing: false };
        return { ...prev, t };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing, mode]);

  /* ---- derived physics of the state ---- */
  const wD = harmonic(A0, DERIVE.lambda, DERIVE.T);
  const ropeV = s.v;
  const wS = harmonic(s.A, ropeV / s.f, 1 / s.f);
  const jw = jointOf(s);
  const [l1, l2] = jointWavelengths(jw);
  const lab = labSpec(s.lab, s.axis);
  const cursorX = s.cursor * lab.xMax;

  // tasks
  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (mode === 'derive') {
      if (Math.abs(s.t - DERIVE.T) < 0.05) mark('one-period');
      if (s.t >= 4 * DERIVE.T - 0.05) mark('four');
      if (Math.abs(s.P - 12) < 0.26 && s.t >= 12 / 2 + 2 * DERIVE.T - 0.05) mark('count');
    } else if (mode === 'source') {
      const s0 = start.current;
      if (s.v === s0.v && Math.abs(s.f - 2 * s0.f) < 1e-6) mark('double-f');
      if (s.v !== s0.v && Math.abs(s.f - s0.f) < 1e-6) mark('medium');
      if (Math.abs(s.A - s0.A) >= 0.99) mark('amplitude');
    } else if (mode === 'joint') {
      if (s.heavyRight && jointFront(jw, s.t) >= JOINT.x1 - 4) mark('cross');
      if (oscillationsAt(jw, s.Q, s.t) >= 2 - 1e-6) mark('same-f');
      if (!s.heavyRight && s.t >= JOINT.tMax - 0.05) mark('reverse');
    } else {
      if (s.axis === 'inv' && s.fit) mark('linear');
      if (s.axis === 'inv' && Math.abs(s.cursor - start.current.cursor) > 0.2) mark('read');
      if (s.lab === 'springs' && s.axis === 'inv') mark('springs');
    }
  }, [s, mode, props.id, props.tasks, jw]);

  /* ---------------------------------------------------------------- drawing */

  const xTicks = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame) => {
    for (let x = f.x0; x <= f.x1 + 1e-9; x += 2) {
      const [px] = toPx(f, x, 0);
      label(ctx, p, `${x}`, px, f.top + f.height + 10, { color: p.ink3, size: 10, weight: 500 }, false);
    }
    const [px] = toPx(f, f.x1, 0);
    label(ctx, p, 'x (cm)', px - 4, f.top + f.height + 22, { color: p.ink3, size: 10, weight: 600, align: 'right' }, false);
  };

  /** the source: a block on a vertical track at x = 0, at height y */
  const source = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, y: number, A: number) => {
    const [sx, sy] = toPx(f, 0, y);
    const [, top] = toPx(f, 0, A);
    const [, bot] = toPx(f, 0, -A);
    ctx.save();
    ctx.strokeStyle = p.ink3;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sx, top - 4);
    ctx.lineTo(sx, bot + 4);
    ctx.stroke();
    ctx.fillStyle = p.hand || p.ink2;
    ctx.strokeStyle = p.ink;
    ctx.beginPath();
    ctx.roundRect(sx - 7, sy - 7, 14, 14, 3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  /** a λ bracket under the rope between x = a and x = b at height y */
  const bracket = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, a: number, b: number, y: number, text: string, color = p.ink) => {
    const [ax, ay] = toPx(f, a, y);
    const [bx] = toPx(f, b, y);
    arrow(ctx, (ax + bx) / 2, ay, ax, ay, { color, width: 1.6, head: 7 });
    arrow(ctx, (ax + bx) / 2, ay, bx, ay, { color, width: 1.6, head: 7 });
    label(ctx, p, text, (ax + bx) / 2, ay + 12, { color, size: 11, weight: 700, bg: p.paper }, false);
  };

  const header = (ctx: CanvasRenderingContext2D, p: Palette, extra: string) => {
    label(ctx, p, `t = ${fmt(s.t)} s`, 14, 16, { color: p.ink, size: 14, weight: 700, align: 'left' }, false);
    label(ctx, p, extra, 96, 16, { color: p.ink3, size: 11, weight: 500, align: 'left' });
  };

  const markedPoint = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, x: number, y: number, name: string) => {
    const [px] = toPx(f, x, 0);
    ctx.save();
    ctx.strokeStyle = withAlpha(p.accent, 0.5);
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(px, toPx(f, 0, A0 + 0.6)[1]);
    ctx.lineTo(px, toPx(f, 0, -A0 - 0.6)[1]);
    ctx.stroke();
    ctx.restore();
    beads(ctx, p, f, [x], () => y, [x]);
    label(ctx, p, name, px + 12, toPx(f, x, y)[1] - 12, { color: p.accent, size: 12, weight: 700, bg: p.paper }, false);
  };

  const drawDerive = (ctx: CanvasRenderingContext2D, p: Palette, w: number, h: number) => {
    const f = squareFrame({ left: 12, top: 40, width: w - 24, height: h - 40 - 28 }, 0, DERIVE.x1, 4);
    frame.current = f;
    const xf = frontAt(wD, s.t);
    // the stretch of rope made in each period, from the front back
    if (s.periods) {
      for (let k = 1; k <= 4; k++) {
        const seg = periodSegment(wD, k, s.t);
        if (!seg) break;
        const [a] = toPx(f, seg[0], 0);
        const [b] = toPx(f, seg[1], 0);
        ctx.save();
        ctx.fillStyle = withAlpha(k % 2 ? p.accent : p.ray, 0.08);
        ctx.fillRect(a, f.top, b - a, f.height);
        ctx.restore();
        if (seg[1] - seg[0] >= 3.5) label(ctx, p, `מחזור ${k}`, (a + b) / 2, toPx(f, 0, 3.4)[1], { color: p.ink2, size: 11, weight: 700 });
      }
    }
    grid(ctx, p, f, 1);
    const y = (x: number) => startedAt(wD, x, s.t);
    rope(ctx, p, f, [...sampled(0, xf, DERIVE.lambda, y), [DERIVE.x1, 0]], { width: 3 });
    source(ctx, p, f, y(0), A0);
    // the front
    if (xf > 0.2 && xf < DERIVE.x1) {
      const [fx] = toPx(f, xf, 0);
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(fx, toPx(f, 0, 2.7)[1]);
      ctx.lineTo(fx, toPx(f, 0, -2.7)[1]);
      ctx.stroke();
      ctx.restore();
      travelArrow(ctx, p, f, Math.max(0.5, xf - 1.6), 2.9, 1, 1.6);
      label(ctx, p, 'חזית', fx, toPx(f, 0, -3.3)[1], { color: p.ink2, size: 11, weight: 700, bg: p.paper });
    }
    // a λ bracket under the first wavelength made, once it is complete
    if (s.periods) {
      const seg = periodSegment(wD, 1, s.t);
      if (seg && seg[1] - seg[0] >= DERIVE.lambda - 1e-9) bracket(ctx, p, f, seg[0], seg[1], -2.6, 'λ = 8 cm');
    }
    markedPoint(ctx, p, f, s.P, y(s.P), 'P');
    header(ctx, p, `כל משבצת ${ltr('1 cm')}`);
    xTicks(ctx, p, f);
  };

  const drawSource = (ctx: CanvasRenderingContext2D, p: Palette, w: number, h: number) => {
    const f = squareFrame({ left: 12, top: 40, width: w - 24, height: h - 40 - 28 }, 0, SOURCE.x1, 4.2);
    frame.current = f;
    grid(ctx, p, f, 1);
    const lam = wS.lambda;
    const y = (x: number) => displacementAt(wS, x, s.t);
    rope(ctx, p, f, sampled(0, SOURCE.x1, lam, y), { width: ropeV === 1 ? 5 : ropeV === 3 ? 2.2 : 3 });
    source(ctx, p, f, y(0), s.A);
    // λ between two crests near the middle of the rope: crest where 2π(t/T − x/λ) = π/2 + 2πk
    const c0 = lam * (s.t * s.f - 0.25);
    let a = c0 - Math.floor((c0 - 0.5) / lam) * lam;
    while (a + 2 * lam <= 22) a += lam;
    if (a + lam <= SOURCE.x1 - 0.5) {
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      for (const x of [a, a + lam]) {
        ctx.moveTo(...toPx(f, x, s.A));
        ctx.lineTo(...toPx(f, x, -s.A - 0.9));
      }
      ctx.stroke();
      ctx.restore();
      bracket(ctx, p, f, a, a + lam, -s.A - 0.6, `λ = ${fmt(lam)} cm`);
    }
    markedPoint(ctx, p, f, s.P, y(s.P), 'P');
    const rp = ROPES.find((r) => r.v === ropeV)!;
    label(ctx, p, `${rp.he}: ${ltr(`v = ${ropeV} cm/s`)}`, toPx(f, SOURCE.x1 * 0.75, 0)[0], toPx(f, 0, -3.7)[1], { color: p.ink2, size: 11, weight: 700, bg: p.paper });
    header(ctx, p, `כל משבצת ${ltr('1 cm')}`);
    xTicks(ctx, p, f);
  };

  const drawJoint = (ctx: CanvasRenderingContext2D, p: Palette, w: number, h: number) => {
    const f = squareFrame({ left: 12, top: 40, width: w - 24, height: h - 40 - 28 }, 0, JOINT.x1, 4);
    frame.current = f;
    // the heavy rope's side tinted
    const [jx] = toPx(f, JOINT.J, 0);
    ctx.save();
    ctx.fillStyle = withAlpha(p.paper2, 0.8);
    if (s.heavyRight) ctx.fillRect(jx, f.top, f.left + f.width - jx, f.height);
    else ctx.fillRect(f.left, f.top, jx - f.left, f.height);
    ctx.restore();
    grid(ctx, p, f, 1);
    const xf = jointFront(jw, s.t);
    const y = (x: number) => jointAt(jw, x, s.t);
    const near = sampled(0, Math.min(xf, JOINT.J), l1, y);
    const far = xf > JOINT.J ? [...sampled(JOINT.J, xf, l2, y), [JOINT.x1, 0] as [number, number]] : [[JOINT.J, 0] as [number, number], [JOINT.x1, 0] as [number, number]];
    if (xf < JOINT.J) near.push([JOINT.J, 0]);
    rope(ctx, p, f, near, { width: s.heavyRight ? 2.6 : 5.5 });
    rope(ctx, p, f, far, { width: s.heavyRight ? 5.5 : 2.6 });
    source(ctx, p, f, y(0), A0);
    // the knot
    const [kx, ky] = toPx(f, JOINT.J, y(JOINT.J));
    ctx.save();
    ctx.fillStyle = p.ink;
    ctx.beginPath();
    ctx.arc(kx, ky, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = withAlpha(p.ink3, 0.9);
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(jx, f.top + 4);
    ctx.lineTo(jx, f.top + f.height - 4);
    ctx.stroke();
    ctx.restore();
    if (xf > 0.5 && xf < JOINT.x1 - 0.5) travelArrow(ctx, p, f, Math.max(0.5, xf - 1.6), 2.9, 1, 1.6);
    // λ brackets once a whole wavelength is on each side
    if (xf >= l1) bracket(ctx, p, f, 0, l1, -2.7, `λ₁ = ${fmt(l1, 0)} cm`);
    if (xf >= JOINT.J + l2 + 0.01) bracket(ctx, p, f, JOINT.J, JOINT.J + l2, -2.7, `λ₂ = ${fmt(l2, 0)} cm`);
    markedPoint(ctx, p, f, s.P, y(s.P), 'P');
    markedPoint(ctx, p, f, s.Q, y(s.Q), 'Q');
    const yLab = toPx(f, 0, Math.max(f.y0 + 0.7, -4.6))[1];
    const v1 = s.heavyRight ? JOINT.vLight : JOINT.vHeavy;
    const v2 = s.heavyRight ? JOINT.vHeavy : JOINT.vLight;
    label(ctx, p, `${s.heavyRight ? 'חבל קל' : 'חבל כבד'}: ${ltr(`v₁ = ${v1} cm/s`)}`, toPx(f, JOINT.J / 2, 0)[0], yLab, { color: p.ink2, size: 11, weight: 700, bg: p.paper });
    label(ctx, p, `${s.heavyRight ? 'חבל כבד' : 'חבל קל'}: ${ltr(`v₂ = ${v2} cm/s`)}`, toPx(f, (JOINT.J + JOINT.x1) / 2, 0)[0], yLab, { color: p.ink2, size: 11, weight: 700, bg: p.paper });
    header(ctx, p, `כל משבצת ${ltr('1 cm')}, ${ltr('T = 4 s')} בשני החבלים`);
    xTicks(ctx, p, f);
  };

  const drawLab = (ctx: CanvasRenderingContext2D, p: Palette, w: number, h: number) => {
    const box = insetBox({ x: 0, y: 0, w, h }, { l: 64, r: 24, t: 40, b: 52 });
    const plot = makePlot(box, { min: 0, max: lab.xMax, label: lab.xLabel }, { min: 0, max: lab.yMax, label: lab.yLabel });
    plotRef.current = plot;
    drawAxes(ctx, plot, p);
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    lab.series.forEach((se, k) => {
      const col = se.color(p);
      if (s.fit && s.axis === 'inv') {
        const l = lineInPlot(s.lab, k);
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.setLineDash(k ? [7, 4] : []);
        ctx.beginPath();
        ctx.moveTo(plot.px(0), plot.py(l.intercept));
        ctx.lineTo(plot.px(lab.xMax), plot.py(l.intercept + l.slope * lab.xMax));
        ctx.stroke();
        ctx.setLineDash([]);
      }
      se.xs.forEach((x, i) => {
        if (se.marker === 'dot') drawMarker(ctx, plot, x, se.ys[i], col, { radius: 5 });
        else {
          ctx.fillStyle = col;
          ctx.fillRect(plot.px(x) - 5, plot.py(se.ys[i]) - 5, 10, 10);
        }
      });
    });
    ctx.restore();
    // the cursor
    const cx = plot.px(cursorX);
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, box.y);
    ctx.lineTo(cx, box.y + box.h);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = p.ink;
    ctx.beginPath();
    ctx.moveTo(cx, box.y + box.h);
    ctx.lineTo(cx - 7, box.y + box.h + 10);
    ctx.lineTo(cx + 7, box.y + box.h + 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (s.fit && s.axis === 'inv') {
      lab.series.forEach((se, k) => {
        const l = lineInPlot(s.lab, k);
        drawMarker(ctx, plot, cursorX, l.intercept + l.slope * cursorX, se.color(p), { radius: 4, guides: true });
      });
    }
    // legend, top left inside the plot (the buttons are top right)
    lab.series.forEach((se, k) => {
      const ly = box.y + 14 + k * 18;
      const col = se.color(p);
      ctx.save();
      ctx.fillStyle = col;
      if (se.marker === 'dot') {
        ctx.beginPath();
        ctx.arc(box.x + 14, ly, 5, 0, Math.PI * 2);
        ctx.fill();
      } else ctx.fillRect(box.x + 9, ly - 5, 10, 10);
      ctx.restore();
      label(ctx, p, se.he, box.x + 26, ly, { color: p.ink, size: 12, weight: 700, align: 'left', bg: p.paper });
    });
    label(ctx, p, s.lab === 'ultrasound' ? 'אולטרסאונד במיכל מים' : 'גל בקפיץ ארוך', 14, 16, { color: p.ink, size: 13, weight: 700, align: 'left' });
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    if (mode === 'derive') drawDerive(ctx, p, view.w, view.h);
    else if (mode === 'source') drawSource(ctx, p, view.w, view.h);
    else if (mode === 'joint') drawJoint(ctx, p, view.w, view.h);
    else drawLab(ctx, p, view.w, view.h);
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  /* ---------------------------------------------------------------- controls */

  const setT = (t: number) => setS((prev) => ({ ...prev, t: clamp(t, 0, tMax), playing: false }));
  const togglePlay = () => {
    if (!motionAllowed()) {
      setT(s.t >= tMax ? 0 : s.t + step);
      setLive(`הזמן התקדם ל־${fmt(Math.min(tMax, s.t + step))} שניות.`);
      return;
    }
    if (s.playing) {
      setS({ ...s, playing: false });
      setLive('נעצר.');
    } else {
      setS({ ...s, t: s.t >= tMax ? 0 : s.t, playing: true });
      setLive('הזמן רץ.');
    }
  };
  const patch = (q: Partial<State>, msg: string) => {
    setS((prev) => ({ ...prev, ...q, playing: q.playing ?? prev.playing }));
    setLive(msg);
  };
  const pointRange = (which: 'P' | 'Q'): [number, number] =>
    mode === 'joint' ? (which === 'P' ? [0.5, JOINT.J - 0.5] : [JOINT.J + 0.5, JOINT.x1 - 0.5]) : [0.5, (mode === 'derive' ? DERIVE.x1 : SOURCE.x1) - 0.5];
  const movePoint = (which: 'P' | 'Q', x: number) => {
    const [lo, hi] = pointRange(which);
    const v = clamp(half(x), lo, hi);
    setS((prev) => ({ ...prev, [which]: v }));
    return v;
  };
  const setF = (f: number) => patch({ f }, `התדירות של המקור ${fmt(f, 3)} הרץ. אורך הגל ${fmt(s.v / f)} סנטימטרים.`);
  const setRope = (v: number) => patch({ v }, `${ROPES.find((r) => r.v === v)!.he}: מהירות הגל ${v} סנטימטרים לשנייה, אורך הגל ${fmt(v / s.f)} סנטימטרים.`);
  const setHeavy = (heavyRight: boolean) =>
    patch({ heavyRight, t: 0, playing: false }, heavyRight ? 'הגל יוצא מהחבל הקל ועובר לחבל הכבד.' : 'הגל יוצא מהחבל הכבד ועובר לחבל הקל.');

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const c = e.currentTarget as HTMLCanvasElement;
    const rect = c.getBoundingClientRect();
    const px = e.clientX - rect.left;
    if (mode === 'lab') {
      const plot = plotRef.current;
      if (!plot) return;
      if (phase === 'down') {
        drag.current = 'cursor';
        c.setPointerCapture(e.pointerId);
      }
      if (drag.current !== 'cursor') return;
      const frac = clamp((px - plot.box.x) / plot.box.w, 0, 1);
      setS((prev) => ({ ...prev, cursor: Math.round(frac * 200) / 200 }));
      if (phase === 'up') {
        drag.current = null;
        setLive(`הסמן ב־${lab.fmtX(frac * lab.xMax)} על הציר האופקי.`);
      }
      return;
    }
    const f = frame.current;
    if (!f) return;
    const [x] = fromPx(f, px, e.clientY - rect.top);
    if (phase === 'down') {
      drag.current = mode === 'joint' && Math.abs(x - s.Q) < Math.abs(x - s.P) ? 'Q' : 'P';
      c.setPointerCapture(e.pointerId);
    }
    const which = drag.current;
    if (which !== 'P' && which !== 'Q') return;
    const v = movePoint(which, x);
    if (phase === 'up') {
      drag.current = null;
      setLive(`הנקודה ${which} ב־x = ${fmt(v)} סנטימטרים.`);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (mode === 'lab') {
      if (e.key === 'ArrowRight') patch({ cursor: clamp(s.cursor + 0.02, 0, 1) }, `הסמן ב־${lab.fmtX(clamp(s.cursor + 0.02, 0, 1) * lab.xMax)}.`);
      else if (e.key === 'ArrowLeft') patch({ cursor: clamp(s.cursor - 0.02, 0, 1) }, `הסמן ב־${lab.fmtX(clamp(s.cursor - 0.02, 0, 1) * lab.xMax)}.`);
      else if (e.key === 'a' || e.key === 'A') patch({ axis: s.axis === 'f' ? 'inv' : 'f' }, s.axis === 'f' ? 'הציר האופקי: 1/f.' : 'הציר האופקי: f.');
      else if (e.key === 'f' || e.key === 'F') patch({ fit: !s.fit }, s.fit ? 'הקו הוסתר.' : 'הקו הטוב ביותר מוצג.');
      else return;
      e.preventDefault();
      return;
    }
    if (e.key === 'ArrowRight') setT(s.t + step);
    else if (e.key === 'ArrowLeft') setT(s.t - step);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const which = e.shiftKey && mode === 'joint' ? 'Q' : 'P';
      const v = movePoint(which, s[which] + (e.key === 'ArrowUp' ? 0.5 : -0.5));
      setLive(`הנקודה ${which} ב־x = ${fmt(v)} סנטימטרים.`);
    } else if (mode === 'source' && e.key === 'PageUp') setF(clamp(s.f + 0.125, 0.125, 1));
    else if (mode === 'source' && e.key === 'PageDown') setF(clamp(s.f - 0.125, 0.125, 1));
    else if (mode === 'source' && (e.key === 'm' || e.key === 'M')) setRope(ROPES[(ROPES.findIndex((r) => r.v === s.v) + 1) % ROPES.length].v);
    else if (mode === 'joint' && (e.key === 'h' || e.key === 'H')) setHeavy(!s.heavyRight);
    else if (e.key === ' ' || e.key === 'Enter') togglePlay();
    else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  /* ---------------------------------------------------------------- readouts and label */

  let description = '';
  let readout: ComponentChildren = null;
  if (mode === 'derive') {
    const xf = frontAt(wD, s.t);
    const n = s.t / DERIVE.T;
    const tP = s.P / 2;
    const after = s.t > tP;
    const crests = after ? crestTimes(wD, s.P, tP, s.t).length : 0;
    const yP = startedAt(wD, s.P, s.t);
    description = `חבל על רשת משבצות של סנטימטר. מקור בקצה השמאלי התחיל לנוע למעלה ולמטה ברגע t = 0, בזמן מחזור 4 שניות. t = ${fmt(s.t)} שניות: המקור עשה ${fmt(n, 2)} תנודות, החזית ב־x = ${fmt(xf)} סנטימטרים, ועל החבל ${fmt(xf / 8, 2)} אורכי גל של 8 סנטימטרים. הנקודה P ב־x = ${fmt(s.P)}, העתק ${fmt(yP)} סנטימטרים${
      after ? `; החזית הגיעה אליה ב־${fmt(tP)} שניות, ומאז עברו בה ${crests} רכסים` : '; החזית עוד לא הגיעה אליה'
    }.`;
    readout = (
      <>
        <span>
          <b class="q">t = {fmt(s.t)} s</b> = <b class="q">{fmt(n, 2)} T</b>
        </span>
        <span>
          המקור עשה: <b class="q">{fmt(n, 2)}</b> תנודות
        </span>
        <span>
          החזית: <b class="q"><bdi dir="ltr">x = {fmt(xf)} cm = {fmt(xf / 8, 2)} λ</bdi></b>
        </span>
        <span>
          <b class="q"><bdi dir="ltr">λ/T = 8/4 = 2 cm/s</bdi></b>
        </span>
        <span>
          P: <b class="q"><bdi dir="ltr">x = {fmt(s.P)} cm</bdi></b>, <b class="q"><bdi dir="ltr">y = {fmt(yP, 2)} cm</bdi></b>
        </span>
        <span>
          החזית הגיעה ל־P: <b class="q"><bdi dir="ltr">t = {fmt(tP, 2)} s</bdi></b>
        </span>
        <span>
          רכסים שעברו ב־P מאז: <b class="q">{after ? crests : '—'}</b>
        </span>
        <span>
          החזית התקדמה מאז:{' '}
          <b class="q">{after ? <bdi dir="ltr">{fmt(2 * (s.t - tP))} cm = {fmt((s.t - tP) / 4, 2)} λ</bdi> : '—'}</b>
        </span>
      </>
    );
  } else if (mode === 'source') {
    const lam = s.v / s.f;
    const rp = ROPES.find((r) => r.v === s.v)!;
    description = `מקור בקצה השמאלי של ${rp.he} מתנודד בתדירות ${fmt(s.f, 3)} הרץ, במשרעת ${fmt(s.A)} סנטימטרים. מהירות הגל בחבל ${s.v} סנטימטרים לשנייה, ולכן אורך הגל ${fmt(lam)} סנטימטרים. כל נקודה בחבל, וגם P, מתנודדת בזמן המחזור של המקור, ${fmt(1 / s.f)} שניות.`;
    readout = (
      <>
        <span>
          המקור: <b class="q"><bdi dir="ltr">f = {fmt(s.f, 3)} Hz</bdi></b>, <b class="q"><bdi dir="ltr">T = {fmt(1 / s.f)} s</bdi></b>
        </span>
        <span>
          התווך ({rp.he}): <b class="q"><bdi dir="ltr">v = {s.v} cm/s</bdi></b>
        </span>
        <span>
          נובע משניהם: <b class="q"><bdi dir="ltr">λ = v/f = {fmt(lam)} cm</bdi></b>
        </span>
        <span>
          זמן המחזור של P: <b class="q"><bdi dir="ltr">{fmt(1 / s.f)} s</bdi></b>, כמו המקור
        </span>
        <span>
          משרעת: <b class="q"><bdi dir="ltr">A = {fmt(s.A)} cm</bdi></b>
        </span>
      </>
    );
  } else if (mode === 'joint') {
    const xf = jointFront(jw, s.t);
    const nP = oscillationsAt(jw, s.P, s.t);
    const nQ = oscillationsAt(jw, s.Q, s.t);
    description = `חבל ${s.heavyRight ? 'קל' : 'כבד'} מחובר ב־x = 12 סנטימטרים לחבל ${s.heavyRight ? 'כבד ממנו פי 4' : 'קל ממנו פי 4'}. המקור התחיל ברגע 0, בזמן מחזור 4 שניות. t = ${fmt(s.t)} שניות, החזית ב־x = ${fmt(xf)}. אורך הגל ${fmt(l1, 0)} סנטימטרים בחבל הראשון ו־${fmt(l2, 0)} בשני; זמן המחזור זהה. P עשתה ${fmt(nP, 2)} תנודות ו־Q עשתה ${fmt(nQ, 2)}.`;
    readout = (
      <>
        <span>
          <b class="q">t = {fmt(s.t)} s</b>, החזית ב־<b class="q"><bdi dir="ltr">x = {fmt(xf)} cm</bdi></b>
        </span>
        <span>
          זמן מחזור: <b class="q"><bdi dir="ltr">T = 4 s</bdi></b> בשני החבלים
        </span>
        <span>
          אורכי גל: <b class="q"><bdi dir="ltr">λ₁ = {fmt(l1, 0)} cm</bdi></b>, <b class="q"><bdi dir="ltr">λ₂ = {fmt(l2, 0)} cm</bdi></b>
        </span>
        <span>
          P (<bdi dir="ltr">x = {fmt(s.P)} cm</bdi>): הגל הגיע ב־<b class="q"><bdi dir="ltr">{fmt(jointArrival(jw, s.P), 2)} s</bdi></b>, עשתה <b class="q">{fmt(nP, 2)}</b> תנודות
        </span>
        <span>
          Q (<bdi dir="ltr">x = {fmt(s.Q)} cm</bdi>): הגל הגיע ב־<b class="q"><bdi dir="ltr">{fmt(jointArrival(jw, s.Q), 2)} s</bdi></b>, עשתה <b class="q">{fmt(nQ, 2)}</b> תנודות
        </span>
        <span>
          מעבר לבגרות: הגל המוחזר הושמט, והגובה האמיתי של הגל העובר <b class="q"><bdi dir="ltr">{fmt(transmittedAmplitude(jw), 2)} cm</bdi></b>
        </span>
      </>
    );
  } else {
    const lines = lab.series.map((se, k) => {
      const l = lineInPlot(s.lab, k);
      return { he: se.he, slope: l.slope, intercept: l.intercept, at: l.intercept + l.slope * cursorX };
    });
    description = `גרף של אורך הגל ${s.axis === 'f' ? 'כפונקציה של התדירות: הנקודות יורדות בעקומה' : 'כפונקציה של 1/f: הנקודות על קו ישר שעובר קרוב לראשית'}. ${
      s.lab === 'ultrasound' ? 'אולטרסאונד במים, שש תדירויות בין 20 ל־60 קילוהרץ.' : 'גל בקפיץ ארוך, תלוי ומתוח, שש תדירויות בין 1 ל־4 הרץ.'
    }${s.fit && s.axis === 'inv' ? ` שיפוע הקו ${lines.map((l) => `${fmt(l.slope * lab.toSI, s.lab === 'ultrasound' ? 0 : 2)} מטר לשנייה`).join(' ו־')}.` : ''}`;
    readout = (
      <>
        <span>
          הסמן: <b class="q"><bdi dir="ltr">{lab.xLabel.split(' ')[0]} = {lab.fmtX(cursorX)} {lab.xLabel.split(' ')[1]?.replace(/[()]/g, '')}</bdi></b>
        </span>
        {s.axis === 'inv' && s.fit ? (
          lines.map((l) => (
            <span key={l.he}>
              {l.he}: על הקו <b class="q"><bdi dir="ltr">λ = {fmt(l.at, 2)} {s.lab === 'ultrasound' ? 'cm' : 'm'}</bdi></b>; שיפוע{' '}
              <b class="q">
                <bdi dir="ltr">
                  {s.lab === 'ultrasound' ? `${fmt(l.slope, 4)} cm/μs = ${fmt(l.slope * lab.toSI, 0)} m/s` : `${fmt(l.slope, 2)} m/s`}
                </bdi>
              </b>
              ; חיתוך <b class="q"><bdi dir="ltr">{fmt(l.intercept, 2)} {s.lab === 'ultrasound' ? 'cm' : 'm'}</bdi></b>
            </span>
          ))
        ) : (
          <span>{s.axis === 'f' ? 'מול f הנקודות יורדות בעקומה: אין שיפוע אחד.' : 'הציגו את הקו כדי לקרוא שיפוע.'}</span>
        )}
      </>
    );
  }

  const timeControls = (
    <>
      <div class="group" role="group" aria-label="זמן">
        <Toggle label={s.playing ? 'עצירה' : 'הפעלה'} on={s.playing} onChange={togglePlay} />
        <button type="button" class="toggle" onClick={() => setT(s.t + step)}>
          צעד של <bdi dir="ltr">{fmt(step)} s</bdi>
        </button>
        {mode === 'derive' && (
          <button type="button" class="toggle" onClick={() => setT(Math.floor(s.t / DERIVE.T + 1e-6) * DERIVE.T + DERIVE.T)}>
            עוד מחזור אחד
          </button>
        )}
      </div>
      <Slider label="הזמן" min={0} max={tMax} step={0.1} value={s.t} format={(v) => `t = ${fmt(v)} s`} onChange={setT} />
    </>
  );

  return (
    <SimShell
      fig={props.id}
      label={description}
      canvasRef={canvasRef}
      aspect={mode === 'lab' ? 1.45 : 1.75}
      live={live}
      tasks={tasks}
      cursor="ew-resize"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={reset}
      readout={readout}
      controls={
        <>
          {mode !== 'lab' && timeControls}
          {mode === 'derive' && (
            <div class="group" role="group" aria-label="תצוגה">
              <Toggle label="סימון הקטע של כל מחזור" on={s.periods} onChange={(v) => patch({ periods: v }, v ? 'כל קטע חבל מסומן לפי המחזור שבו נוצר.' : 'הסימון הוסתר.')} />
            </div>
          )}
          {mode === 'source' && (
            <>
              <Slider label="תדירות המקור" min={0.125} max={1} step={0.125} value={s.f} format={(v) => `f = ${fmt(v, 3)} Hz`} onChange={setF} />
              <div class="group" role="group" aria-label="התווך">
                {ROPES.map((r) => (
                  <Toggle key={r.id} label={`${r.he} (v = ${r.v} cm/s)`} on={s.v === r.v} onChange={() => setRope(r.v)} />
                ))}
              </div>
              <Slider label="משרעת" min={1} max={3} step={0.5} value={s.A} format={(v) => `A = ${fmt(v)} cm`} onChange={(A) => patch({ A }, `המשרעת ${fmt(A)} סנטימטרים. אורך הגל ${fmt(s.v / s.f)} סנטימטרים.`)} />
            </>
          )}
          {mode === 'joint' && (
            <div class="group" role="group" aria-label="כיוון המעבר">
              <Toggle label="מהקל אל הכבד" on={s.heavyRight} onChange={() => setHeavy(true)} />
              <Toggle label="מהכבד אל הקל" on={!s.heavyRight} onChange={() => setHeavy(false)} />
            </div>
          )}
          {mode === 'lab' && (
            <>
              <div class="group" role="group" aria-label="המדידות">
                <Toggle label="אולטרסאונד במים" on={s.lab === 'ultrasound'} onChange={() => patch({ lab: 'ultrasound' }, 'מדידות של אולטרסאונד במיכל מים.')} />
                <Toggle label="שני קפיצים" on={s.lab === 'springs'} onChange={() => patch({ lab: 'springs' }, 'מדידות בקפיץ תלוי ובאותו קפיץ מתוח יותר.')} />
              </div>
              <div class="group" role="group" aria-label="הציר האופקי">
                <Toggle label="λ מול f" on={s.axis === 'f'} onChange={() => patch({ axis: 'f' }, 'הציר האופקי: f.')} />
                <Toggle label="λ מול 1/f" on={s.axis === 'inv'} onChange={() => patch({ axis: 'inv' }, 'הציר האופקי: 1/f.')} />
                <Toggle label="הקו הטוב ביותר" on={s.fit} onChange={(v) => patch({ fit: v }, v ? 'הקו הטוב ביותר מוצג (רק מול 1/f).' : 'הקו הוסתר.')} />
              </div>
              <Slider label="הסמן" min={0} max={1} step={0.005} value={s.cursor} format={(v) => lab.fmtX(v * lab.xMax)} onChange={(cursor) => patch({ cursor }, '')} />
            </>
          )}
          <p class="hint">
            {mode === 'lab'
              ? 'גררו על הגרף כדי להזיז את הסמן. במקלדת: חץ ימינה ושמאלה מזיזים את הסמן, A מחליף ציר, F מציג את הקו.'
              : `גררו על האיור כדי להזיז את ${mode === 'joint' ? 'P (בחבל הראשון) או Q (בשני)' : 'הנקודה P'}. במקלדת: חץ ימינה ושמאלה מזיזים את הזמן, חץ למעלה ולמטה את P${mode === 'joint' ? ' (עם Shift את Q), H הופך את הכיוון' : ''}${
                  mode === 'source' ? ', PageUp ו־PageDown משנים את התדירות, M מחליף חבל' : ''
                }, רווח או Enter מפעילים ועוצרים. כשהתנועה מופחתת, "הפעלה" מקדם צעד אחד.`}
          </p>
        </>
      }
    />
  );
}
