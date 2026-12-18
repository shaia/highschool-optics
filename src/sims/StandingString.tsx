/**
 * Standing waves on a rope (lesson 7.5), on a squared grid of 1 cm, in three modes.
 *
 * `parts`: two identical harmonic waves (amplitude 1 cm, wavelength λ = 8 cm by default, period 4 s, so 2 cm/s)
 * move opposite ways on a long rope. Each is drawn dashed (wave 1 moving right, wave 2 moving left, different
 * dashes as well as colours) and their sum is the rope. A time slider, play/pause and a step of T/8 run the
 * clock. Toggles add node (צ) and antinode (ב) markers, the envelope ±2A·|sin(2πx/λ)|, and beads with their
 * velocity arrows. The student drags a marked particle P and reads its displacement, velocity, amplitude and
 * the loop it is in.
 *
 * `build`: one hand at x = 0 starts a wave at t = 0; the rope is tied to a wall at x = 24 cm. The wave runs into
 * the wall and comes back inverted (lesson 6.5: the incident wave mirrored about the wall and inverted). Where
 * both waves are, the rope is a standing wave with a node at the wall and every λ/2 from it. The run stops when
 * the reflected front gets back to the hand (t = 24 s).
 *
 * `string`: a string tied at x = 0 and at x = L (drag the right wall, 8 to 24 cm), wave speed v (48 cm/s by
 * default), driven at frequency f (slider, or jump to the next or previous allowed frequency). The boundary test:
 * the standing wave of wavelength v/f with a node at x = 0 must also have a node at x = L. When it does (f = n·v/2L)
 * the string shows it, with n loops; otherwise the string stays still and "the candidate" (dashed, if shown)
 * shows how far the wall would have to move. Beyond the Bagrut: a free right end (a ring on a smooth pole) needs
 * an antinode there instead, f = (2n − 1)·v/4L.
 *
 * Physics from physics/harmonic (standingAt, standingParts, displacementAt, standingAmplitudeAt, nodesIn,
 * antinodesIn, allowedFrequencies, openEndFrequency) and physics/standing-string. Steps drive it with
 * { t, play, parts, marks, envelope, beads, P, lambda, L, f, end, candidate }.
 * Reduced motion: still frames, and the play button advances the clock by one step.
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  allowedFrequencies, antinodesIn, displacementAt, nodesIn, openEndFrequency, standingAmplitudeAt, standingAt, standingParts,
} from '~/physics/harmonic';
import {
  endMismatch, extremeMoments, flatMoments, incidentPartAt, loopOf, modeFor, reflectedFront, reflectedPartAt, standingVelocityAt, startedWave,
  wallRopeAt, type FarEnd,
} from '~/physics/standing-string';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { beads, fixedEnd, freeEnd, fromPx, grid, rope, squareFrame, toPx, travelArrow, velocityArrow, type RopeFrame, type Vertex } from './core/rope';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

export type StandingMode = 'parts' | 'build' | 'string';

/* ---- the scenes (world units: cm and s) ---- */
const A = 1;
const PARTS = { T: 4, x0: 0, x1: 24, yHalf: 3.4 } as const;
const BUILD = { lambda: 8, T: 4, xs: 0, wall: 24, x0: 0, x1: 25, yHalf: 3.4, tMax: 24 } as const;
const STR = { x0: -1, x1: 26, yHalf: 3.4, Lmin: 8, Lmax: 24, fMin: 0.25, fMax: 6 } as const;
const buildWave = startedWave(A, BUILD.lambda, BUILD.T, BUILD.xs);

const TASK_LABEL: Record<string, string> = {
  node: 'גררו את P לנקודה שלא זזה אף פעם. כמה משבצות בינה לבין הצומת הבא?',
  antinode: 'גררו את P לבטן. מה המשרעת שלה, בהשוואה למשרעת של כל גל?',
  flat: 'מצאו רגע שבו החבל ישר לגמרי. האם החלקיקים עומדים באותו רגע?',
  loops: 'הדליקו את החרוזים: אילו חלקיקים נעים למעלה יחד עם P, ואילו הפוך?',
  reach: 'קדמו את הזמן עד שהגל המוחזר יוצא מהקיר. מה קורה לחבל ליד הקיר?',
  full: 'קדמו את הזמן עד שהגל המוחזר מגיע ליד. איפה הצמתים?',
  third: 'מצאו את התדירות שבה יש במיתר שלוש לולאות.',
  'not-allowed': 'בחרו תדירות באמצע בין שתי תדירויות מותרות. מה דורש הגל המועמד מהקיר הימני?',
  'half-L': 'קצרו את המיתר לחצי ומצאו את התדירות היסודית החדשה.',
  free: 'מעבר לבגרות: שחררו את הקצה הימני ומצאו את התדירות הנמוכה ביותר שבה נוצר גל עומד.',
};

export interface StandingStringProps {
  id: string;
  mode?: StandingMode;
  t?: number;
  /** show the separate travelling waves, dashed */
  parts?: boolean;
  /** node and antinode markers */
  marks?: boolean;
  envelope?: boolean;
  beads?: boolean;
  /** x of the marked particle [cm]; null hides it */
  P?: number | null;
  /** parts mode: the wavelength, 4, 8 or 12 cm */
  lambda?: number;
  /** string mode: length [cm], frequency [Hz], wave speed [cm/s], the right end, the dashed candidate */
  L?: number;
  f?: number;
  v?: number;
  end?: FarEnd;
  candidate?: boolean;
  tasks?: string[];
}

interface State {
  t: number;
  playing: boolean;
  parts: boolean;
  marks: boolean;
  envelope: boolean;
  beads: boolean;
  P: number | null;
  lambda: number;
  L: number;
  f: number;
  v: number;
  end: FarEnd;
  candidate: boolean;
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const half = (x: number) => Math.round(x * 2) / 2;
const r2 = (x: number) => Math.round(x * 100) / 100;
const fmt = (x: number, d = 1) => (Math.abs(x) < 5 * 10 ** -(d + 1) ? (0).toFixed(d) : x.toFixed(d)).replace('-', '−');
/** a number without trailing zeros: 1.5, 2, 0.25 */
const num = (x: number) => String(Math.round(x * 1000) / 1000).replace('-', '−');
const LAMBDAS = [4, 8, 12];

const initial = (p: StandingStringProps): State => ({
  t: p.t ?? 0,
  playing: false,
  parts: p.parts ?? (p.mode ?? 'parts') !== 'string',
  marks: p.marks ?? false,
  envelope: p.envelope ?? false,
  beads: p.beads ?? false,
  P: p.P === undefined ? (p.mode === 'string' ? null : 9) : p.P,
  lambda: LAMBDAS.includes(p.lambda ?? 8) ? (p.lambda ?? 8) : 8,
  L: clamp(Math.round(p.L ?? 24), STR.Lmin, STR.Lmax),
  f: clamp(r2(p.f ?? 1), STR.fMin, STR.fMax),
  v: p.v ?? 48,
  end: p.end ?? 'fixed',
  candidate: p.candidate ?? false,
});

/** the period that sets the clock of a mode */
const periodOf = (mode: StandingMode, s: State) => (mode === 'string' ? 1 / s.f : PARTS.T);
const tMaxOf = (mode: StandingMode, s: State) => (mode === 'parts' ? 2 * PARTS.T : mode === 'build' ? BUILD.tMax : 2 / s.f);
const stepOf = (mode: StandingMode, s: State) => (mode === 'build' ? 1 : periodOf(mode, s) / 8);
/** the far x of the rope in a mode (where P may go) */
const ropeEnd = (mode: StandingMode, s: State) => (mode === 'parts' ? PARTS.x1 : mode === 'build' ? BUILD.wall : s.L);

/** string mode: the allowed frequencies up to fMax, for the chosen right end */
function allowedOf(s: State): number[] {
  if (s.end === 'fixed') return allowedFrequencies(s.L, s.v, STR.fMax).map(r2);
  const out: number[] = [];
  for (let n = 1; openEndFrequency(s.L, n, s.v) <= STR.fMax + 1e-9; n++) out.push(r2(openEndFrequency(s.L, n, s.v)));
  return out;
}

export default function StandingString(props: StandingStringProps) {
  const mode: StandingMode = props.mode ?? 'parts';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef<'P' | 'wall' | null>(null);
  const frame = useRef<RopeFrame | null>(null);
  const start = useRef(initial(props));
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));
  const tMax = tMaxOf(mode, s);
  const step = stepOf(mode, s);

  /* ---- the physics of the current state ---- */
  const lam = mode === 'parts' ? s.lambda : mode === 'build' ? BUILD.lambda : s.v / s.f;
  const n = mode === 'string' ? modeFor(s.f, s.L, s.v, s.end, 1e-6) : null;
  const yAt = (x: number): number => {
    if (mode === 'parts') return standingAt(A, s.lambda, PARTS.T, x, s.t);
    if (mode === 'build') return x > BUILD.wall ? 0 : wallRopeAt(buildWave, BUILD.xs, BUILD.wall, x, s.t);
    return n !== null && x >= 0 && x <= s.L ? standingAt(A, lam, 1 / s.f, x, s.t) : 0;
  };
  const vAt = (x: number): number => {
    if (mode === 'parts') return standingVelocityAt(A, s.lambda, PARTS.T, x, s.t);
    if (mode === 'build') {
      const h = 1e-4;
      return (wallRopeAt(buildWave, BUILD.xs, BUILD.wall, x, s.t + h) - wallRopeAt(buildWave, BUILD.xs, BUILD.wall, x, s.t - h)) / (2 * h);
    }
    return n !== null && x >= 0 && x <= s.L ? standingVelocityAt(A, lam, 1 / s.f, x, s.t) : 0;
  };
  /** the amplitude of the particle at x once the standing wave is there */
  const ampAt = (x: number): number => {
    if (mode === 'string') return n !== null ? standingAmplitudeAt(A, lam, x) : 0;
    return standingAmplitudeAt(A, lam, x);
  };
  const rf = mode === 'build' ? reflectedFront(buildWave, BUILD.xs, BUILD.wall, s.t) : null;
  const incFront = mode === 'build' ? Math.min(BUILD.xs + 2 * s.t, BUILD.wall) : 0;
  const isFlat = mode !== 'build' && flatMoments(periodOf(mode, s), s.t - 1e-6, s.t + 1e-6).length > 0 && (mode === 'parts' || n !== null);

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const next: State = {
            ...prev,
            parts: typeof st.parts === 'boolean' ? st.parts : prev.parts,
            marks: typeof st.marks === 'boolean' ? st.marks : prev.marks,
            envelope: typeof st.envelope === 'boolean' ? st.envelope : prev.envelope,
            beads: typeof st.beads === 'boolean' ? st.beads : prev.beads,
            P: st.P === null ? null : typeof st.P === 'number' ? st.P : prev.P,
            lambda: typeof st.lambda === 'number' && LAMBDAS.includes(st.lambda) ? st.lambda : prev.lambda,
            L: typeof st.L === 'number' ? clamp(Math.round(st.L), STR.Lmin, STR.Lmax) : prev.L,
            f: typeof st.f === 'number' ? clamp(r2(st.f), STR.fMin, STR.fMax) : prev.f,
            end: st.end === 'fixed' || st.end === 'free' ? st.end : prev.end,
            candidate: typeof st.candidate === 'boolean' ? st.candidate : prev.candidate,
            playing: false,
          };
          const tm = tMaxOf(mode, next);
          next.t = clamp(typeof st.t === 'number' ? st.t : next.t, 0, tm);
          if (next.P !== null) next.P = clamp(next.P, 0, ropeEnd(mode, next));
          if (st.play === true && motionAllowed()) next.playing = true;
          return next;
        }),
      ),
    [props.id, mode],
  );

  // the clock: real seconds (the build runs twice as fast); parts and string wrap round, the build stops at the end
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
        const tm = tMaxOf(mode, prev);
        let t = prev.t + dt * (mode === 'build' ? 2 : 1);
        if (mode === 'build') return t >= tm ? { ...prev, t: tm, playing: false } : { ...prev, t };
        if (t >= tm) t -= tm;
        return { ...prev, t };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing, mode]);

  // tasks
  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (mode === 'parts' && s.P !== null) {
      const u = s.P / (s.lambda / 2);
      if (Math.abs(u - Math.round(u)) < 1e-6) mark('node');
      if (Math.abs(u - Math.round(u - 0.5) - 0.5) < 1e-6) mark('antinode');
    }
    if (mode !== 'build' && isFlat) mark('flat');
    if (mode === 'parts' && s.beads) mark('loops');
    if (mode === 'build') {
      if (s.t >= 14) mark('reach');
      if (s.t >= BUILD.tMax - 1e-6) mark('full');
    }
    if (mode === 'string') {
      if (n === 3 && s.end === 'fixed') mark('third');
      const list = allowedOf(s);
      const below = [...list].reverse().find((f) => f < s.f - 1e-9);
      const above = list.find((f) => f > s.f + 1e-9);
      if (n === null && below !== undefined && above !== undefined && Math.abs(s.f - (below + above) / 2) < 0.06) mark('not-allowed');
      if (s.end === 'fixed' && s.L * 2 === start.current.L && n === 1) mark('half-L');
      if (s.end === 'free' && n === 1) mark('free');
    }
  }, [s, mode, n, isFlat, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */

  const sample = (a: number, b: number, y: (x: number) => number): Vertex[] => {
    const out: Vertex[] = [];
    const N = Math.max(2, Math.ceil((b - a) / 0.05));
    for (let i = 0; i <= N; i++) {
      const x = a + ((b - a) * i) / N;
      out.push([x, y(x)]);
    }
    return out;
  };

  const xTicks = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, from: number, to: number) => {
    for (let x = from; x <= to + 1e-9; x += 4) {
      const [px] = toPx(f, x, 0);
      label(ctx, p, `${x}`, px, f.top + f.height + 10, { color: p.ink3, size: 10, weight: 500 }, false);
    }
    label(ctx, p, 'x (cm)', f.left + f.width - 4, f.top + f.height + 22, { color: p.ink3, size: 10, weight: 600, align: 'right' }, false);
  };

  /** node (צ) and antinode (ב) markers in a row under the rope */
  const markers = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, nodes: number[], antinodes: number[]) => {
    const yRow = -(2 * A + 0.85);
    for (const x of nodes) {
      const [px, py] = toPx(f, x, 0);
      ctx.save();
      ctx.fillStyle = p.ink;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // the end nodes sit on a wall (or the frame edge): their letter goes just inside so the hatching does not hide it
      const lx = x === nodes[0] && x <= f.x0 + 1e-9 ? px + 10 : x === nodes[nodes.length - 1] ? px - 10 : px;
      label(ctx, p, 'צ', lx, toPx(f, x, yRow)[1], { color: p.ink, size: 12, weight: 700, bg: p.paper });
    }
    for (const x of antinodes) {
      const [px] = toPx(f, x, 0);
      label(ctx, p, 'ב', px, toPx(f, x, yRow)[1], { color: p.accent, size: 12, weight: 700, bg: p.paper });
      ctx.save();
      ctx.strokeStyle = withAlpha(p.accent, 0.6);
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(px, toPx(f, x, 2 * A)[1]);
      ctx.lineTo(px, toPx(f, x, -2 * A)[1]);
      ctx.stroke();
      ctx.restore();
    }
  };

  const envelopeLines = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, a: number, b: number) => {
    for (const sg of [1, -1]) rope(ctx, p, f, sample(a, b, (x) => sg * ampAt(x)), { color: p.ink3, width: 1.4, dash: [3, 4], alpha: 0.9 });
  };

  const beadRow = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, a: number, b: number) => {
    const xs: number[] = [];
    for (let x = Math.ceil(a); x <= b + 1e-9; x++) xs.push(x);
    const s0 = f.width / (f.x1 - f.x0);
    for (const x of xs) velocityArrow(ctx, p, f, x, yAt(x), vAt(x), s0 * 0.32);
    beads(ctx, p, f, xs, yAt);
  };

  const markedP = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame) => {
    if (s.P === null) return;
    const x = s.P;
    const y = yAt(x);
    const s0 = f.width / (f.x1 - f.x0);
    if (!s.beads) velocityArrow(ctx, p, f, x, y, vAt(x), s0 * 0.32);
    beads(ctx, p, f, [x], () => y, [x]);
    const [px, py] = toPx(f, x, y);
    label(ctx, p, 'P', px - 12, py + 14, { color: p.accent, size: 12, weight: 700 }, false);
  };

  const header = (ctx: CanvasRenderingContext2D, p: Palette, extra: string) => {
    label(ctx, p, `t = ${fmt(s.t, 2)} s`, 14, 16, { color: p.ink, size: 14, weight: 700, align: 'left' }, false);
    label(ctx, p, extra, 108, 16, { color: p.ink3, size: 11, weight: 500, align: 'left' });
  };

  const drawParts = (ctx: CanvasRenderingContext2D, p: Palette, w: number, h: number) => {
    const f = squareFrame({ left: 12, top: 34, width: w - 24, height: h - 34 - 28 }, PARTS.x0, PARTS.x1, PARTS.yHalf);
    frame.current = f;
    grid(ctx, p, f, 1);
    if (s.envelope) envelopeLines(ctx, p, f, PARTS.x0, PARTS.x1);
    if (s.parts) {
      // standingParts gives [the wave moving in −x, the wave moving in +x]; wave 1 is the one moving right
      const [w2, w1] = standingParts(A, s.lambda, PARTS.T, 0);
      rope(ctx, p, f, sample(PARTS.x0, PARTS.x1, (x) => displacementAt(w1, x, s.t)), { color: p.ray, width: 2, dash: [7, 4], alpha: 0.9 });
      rope(ctx, p, f, sample(PARTS.x0, PARTS.x1, (x) => displacementAt(w2, x, s.t)), { color: p.rayRefl, width: 2, dash: [2, 4], alpha: 0.9 });
      travelArrow(ctx, p, f, 3, 2.7, 1, 2.2, 'גל 1');
      travelArrow(ctx, p, f, 21, 2.7, -1, 2.2, 'גל 2');
    }
    if (s.marks) markers(ctx, p, f, nodesIn(s.lambda, PARTS.x0, PARTS.x1), antinodesIn(s.lambda, PARTS.x0, PARTS.x1));
    rope(ctx, p, f, sample(PARTS.x0, PARTS.x1, yAt), { width: 3.2 });
    if (s.beads) beadRow(ctx, p, f, PARTS.x0, PARTS.x1);
    markedP(ctx, p, f);
    header(ctx, p, `כל משבצת ${ltr('1 cm')}. ${ltr(`λ = ${s.lambda} cm`)}, ${ltr('T = 4 s')}`);
    if (isFlat) label(ctx, p, 'החבל ישר ברגע הזה', f.left + f.width / 2, toPx(f, 0, f.y0 + 0.55)[1], { color: p.ink2, size: 12, weight: 700, bg: p.paper });
    xTicks(ctx, p, f, PARTS.x0, PARTS.x1);
  };

  const drawBuild = (ctx: CanvasRenderingContext2D, p: Palette, w: number, h: number) => {
    const f = squareFrame({ left: 40, top: 34, width: w - 52, height: h - 34 - 28 }, BUILD.x0, BUILD.x1, BUILD.yHalf);
    frame.current = f;
    const [wx] = toPx(f, BUILD.wall, 0);
    ctx.save();
    ctx.fillStyle = withAlpha(p.paper2, 0.75);
    ctx.fillRect(wx, f.top, f.left + f.width - wx, f.height);
    ctx.restore();
    grid(ctx, p, f, 1);
    // where the standing wave already is: between the reflected front and the wall
    if (rf !== null) {
      const [ax] = toPx(f, Math.max(rf, 0), 0);
      ctx.save();
      ctx.fillStyle = withAlpha(p.accent, 0.08);
      ctx.fillRect(ax, f.top, wx - ax, f.height);
      ctx.restore();
      if (s.envelope) envelopeLines(ctx, p, f, Math.max(rf, 0), BUILD.wall);
      if (s.marks) markers(ctx, p, f, nodesIn(BUILD.lambda, Math.max(rf, 0), BUILD.wall), antinodesIn(BUILD.lambda, Math.max(rf, 0), BUILD.wall));
    }
    if (s.parts) {
      rope(ctx, p, f, sample(0, BUILD.wall, (x) => incidentPartAt(buildWave, BUILD.xs, BUILD.wall, x, s.t)), { color: p.ray, width: 2, dash: [7, 4], alpha: 0.9 });
      if (rf !== null) rope(ctx, p, f, sample(0, BUILD.wall, (x) => reflectedPartAt(buildWave, BUILD.xs, BUILD.wall, x, s.t)), { color: p.rayRefl, width: 2, dash: [2, 4], alpha: 0.9 });
    }
    rope(ctx, p, f, sample(0, BUILD.wall, yAt), { width: 3.2 });
    fixedEnd(ctx, p, f, BUILD.wall, 1);
    // the hand at x = 0
    const [hx, hy] = toPx(f, 0, yAt(0));
    ctx.save();
    ctx.fillStyle = p.hand || p.ink2;
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(hx - 26, hy - 9, 26, 18, 6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'יד', hx - 13, toPx(f, 0, f.y0 + 0.55)[1], { color: p.ink2, size: 12, weight: 700 });
    // the fronts
    if (incFront < BUILD.wall) travelArrow(ctx, p, f, Math.max(incFront - 2.2, 0.5), 2.7, 1, 2.2, 'הגל הפוגע');
    else travelArrow(ctx, p, f, 2, 2.7, 1, 2.2, 'הגל הפוגע');
    if (rf !== null && rf > 0.5) travelArrow(ctx, p, f, Math.min(rf + 2.2, BUILD.wall - 0.5), 2.7, -1, 2.2, 'הגל המוחזר');
    if (rf !== null && rf > 0) {
      const [fx] = toPx(f, rf, 0);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.rayRefl, 0.8);
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(fx, f.top + 4);
      ctx.lineTo(fx, f.top + f.height - 4);
      ctx.stroke();
      ctx.restore();
    }
    markedP(ctx, p, f);
    label(ctx, p, 'קיר', wx - 8, toPx(f, 0, f.y0 + 0.55)[1], { color: p.ink2, size: 11, weight: 700, align: 'right' });
    header(ctx, p, `כל משבצת ${ltr('1 cm')}, ${ltr('v = 2 cm/s')}`);
    xTicks(ctx, p, f, 0, BUILD.wall);
  };

  const drawString = (ctx: CanvasRenderingContext2D, p: Palette, w: number, h: number) => {
    const f = squareFrame({ left: 12, top: 34, width: w - 24, height: h - 34 - 28 }, STR.x0, STR.x1, STR.yHalf);
    frame.current = f;
    const [lx] = toPx(f, 0, 0);
    const [wx] = toPx(f, s.L, 0);
    ctx.save();
    ctx.fillStyle = withAlpha(p.paper2, 0.75);
    ctx.fillRect(f.left, f.top, lx - f.left, f.height);
    ctx.fillRect(wx, f.top, f.left + f.width - wx, f.height);
    ctx.restore();
    grid(ctx, p, f, 1);
    if (n !== null) {
      if (s.envelope) envelopeLines(ctx, p, f, 0, s.L);
      if (s.marks) {
        const nodes = nodesIn(lam, 0, s.L);
        const anti = antinodesIn(lam, 0, s.L);
        markers(ctx, p, f, nodes, anti);
      }
    }
    // the candidate: the standing wave of wavelength v/f with a node at x = 0, also beyond the right end
    const mis = endMismatch(s.L, lam, s.end);
    if (s.candidate) {
      rope(ctx, p, f, sample(0, STR.x1, (x) => standingAt(A, lam, 1 / s.f, x, s.t)), { color: p.rayRefl, width: 2, dash: [5, 4], alpha: 0.85 });
      if (mis > 1e-6) {
        const need = 2 * A * (s.end === 'fixed' ? Math.abs(Math.sin((2 * Math.PI * s.L) / lam)) : 1);
        const [ex, ey0] = toPx(f, s.L, 0);
        const [, eyTop] = toPx(f, s.L, need);
        const [, eyBot] = toPx(f, s.L, -need);
        if (s.end === 'fixed') {
          arrow(ctx, ex + 10, ey0, ex + 10, eyTop, { color: p.force, width: 2.2, head: 8 });
          arrow(ctx, ex + 10, ey0, ex + 10, eyBot, { color: p.force, width: 2.2, head: 8 });
        }
        label(ctx, p, s.end === 'fixed' ? 'הקיר היה צריך לזוז' : 'כאן צריכה להיות בטן', Math.max(ex - 70, f.left + 70), toPx(f, 0, -(2 * A + 0.85))[1], {
          color: p.force,
          size: 12,
          weight: 700,
          bg: p.paper,
        });
      }
    }
    rope(ctx, p, f, sample(0, s.L, yAt), { width: 3.2 });
    if (s.beads && n !== null) beadRow(ctx, p, f, 0, s.L);
    fixedEnd(ctx, p, f, 0, -1);
    if (s.end === 'fixed') fixedEnd(ctx, p, f, s.L, 1);
    else freeEnd(ctx, p, f, s.L, yAt(s.L));
    markedP(ctx, p, f);
    const status = n !== null ? `גל עומד: ${n} ${n === 1 ? 'לולאה' : 'לולאות'}` : 'אין גל עומד בתדירות הזאת';
    label(ctx, p, status, f.left + f.width / 2, toPx(f, 0, f.y0 + 0.55)[1], { color: n !== null ? p.ink : p.force, size: 12, weight: 700, bg: p.paper });
    header(ctx, p, `כל משבצת ${ltr('1 cm')}, ${ltr(`v = ${num(s.v)} cm/s`)}${s.end === 'free' ? ', קצה חופשי: מעבר לבגרות' : ''}`);
    xTicks(ctx, p, f, 0, 24);
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    if (mode === 'parts') drawParts(ctx, p, view.w, view.h);
    else if (mode === 'build') drawBuild(ctx, p, view.w, view.h);
    else drawString(ctx, p, view.w, view.h);
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  /* ---------------------------------------------------------------- controls */

  const setT = (t: number) => setS((prev) => ({ ...prev, t: clamp(r2(t), 0, tMaxOf(mode, prev)), playing: false }));
  const togglePlay = () => {
    if (!motionAllowed()) {
      setT(s.t + step > tMax + 1e-9 ? 0 : s.t + step);
      setLive('התנועה כבויה בהגדרות: הזמן התקדם בצעד אחד.');
      return;
    }
    if (s.playing) {
      setS({ ...s, playing: false });
      setLive('נעצר.');
    } else {
      setS({ ...s, t: mode === 'build' && s.t >= tMax ? 0 : s.t, playing: true });
      setLive('הזמן רץ.');
    }
  };
  const patch = (q: Partial<State>, msg: string) => {
    setS((prev) => {
      const next = { ...prev, ...q, playing: false };
      next.t = clamp(next.t, 0, tMaxOf(mode, next));
      if (next.P !== null) next.P = clamp(next.P, 0, ropeEnd(mode, next));
      return next;
    });
    setLive(msg);
  };
  const describeF = (q: State) => {
    const m = modeFor(q.f, q.L, q.v, q.end, 1e-6);
    return m !== null
      ? `התדירות ${num(q.f)} הרץ: גל עומד עם ${m} ${m === 1 ? 'לולאה' : 'לולאות'}.`
      : `התדירות ${num(q.f)} הרץ: אין גל עומד, כי הגל לא מתאים לתנאי השפה בקצה הימני.`;
  };
  const setF = (fv: number) => {
    const next = { ...s, f: clamp(r2(fv), STR.fMin, STR.fMax) };
    patch({ f: next.f }, describeF(next));
  };
  const jump = (dir: 1 | -1) => {
    const list = allowedOf(s);
    const target = dir === 1 ? list.find((x) => x > s.f + 1e-9) : [...list].reverse().find((x) => x < s.f - 1e-9);
    if (target === undefined) {
      setLive(dir === 1 ? 'אין תדירות מותרת גבוהה יותר בתחום.' : 'אין תדירות מותרת נמוכה יותר.');
      return;
    }
    setF(target);
  };
  const setL = (L: number) => {
    const next = { ...s, L: clamp(Math.round(L), STR.Lmin, STR.Lmax) };
    patch({ L: next.L }, `אורך המיתר ${next.L} סנטימטרים. ${describeF(next)}`);
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const c = e.currentTarget as HTMLCanvasElement;
    const f = frame.current;
    if (!f) return;
    const rect = c.getBoundingClientRect();
    const [x] = fromPx(f, e.clientX - rect.left, e.clientY - rect.top);
    if (phase === 'down') {
      drag.current = mode === 'string' && Math.abs(x - s.L) < 1 ? 'wall' : 'P';
      c.setPointerCapture(e.pointerId);
    }
    if (!drag.current) return;
    if (drag.current === 'wall') {
      const L = clamp(Math.round(x), STR.Lmin, STR.Lmax);
      if (L !== s.L) setS((prev) => ({ ...prev, L, P: prev.P === null ? null : clamp(prev.P, 0, L), playing: false }));
    } else {
      setS((prev) => ({ ...prev, P: clamp(half(x), 0, ropeEnd(mode, prev)) }));
    }
    if (phase === 'up') {
      setLive(drag.current === 'wall' ? `אורך המיתר ${s.L} סנטימטרים. ${describeF(s)}` : `החלקיק P ב־${fmt(s.P ?? 0)} סנטימטרים.`);
      drag.current = null;
    }
  };

  const onKey = (e: KeyboardEvent) => {
    const hi = ropeEnd(mode, s);
    const moveP = (d: number) => {
      const P = clamp((s.P ?? 0) + d, 0, hi);
      patch({ P }, `החלקיק P ב־${fmt(P)} סנטימטרים.`);
    };
    if (e.key === 'ArrowRight') setT(s.t + step);
    else if (e.key === 'ArrowLeft') setT(s.t - step);
    else if (e.key === 'ArrowUp') moveP(0.5);
    else if (e.key === 'ArrowDown') moveP(-0.5);
    else if (e.key === 'PageUp' && mode === 'string') jump(1);
    else if (e.key === 'PageDown' && mode === 'string') jump(-1);
    else if (e.key === ']' && mode === 'string') setL(s.L + 1);
    else if (e.key === '[' && mode === 'string') setL(s.L - 1);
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

  const pInfo = (): ComponentChildren => {
    if (s.P === null) return null;
    const x = s.P;
    const there = mode !== 'build' || (rf !== null && x >= rf);
    const loop = loopOf(lam, x, 0);
    return (
      <span>
        החלקיק P: <b class="q"><bdi dir="ltr">x = {fmt(x)} cm</bdi></b>, <b class="q"><bdi dir="ltr">y = {fmt(yAt(x), 2)} cm</bdi></b>,{' '}
        <b class="q">
          <bdi dir="ltr">
            v<sub>y</sub> = {fmt(vAt(x), 2)} cm/s
          </bdi>
        </b>
        {there && (mode !== 'string' || n !== null) && (
          <>
            , משרעת <b class="q"><bdi dir="ltr">{fmt(ampAt(x), 2)} cm</bdi></b>, {loop === null ? <b>בצומת</b> : <>בלולאה מספר <b class="q">{loop + 1}</b></>}
          </>
        )}
      </span>
    );
  };

  let description = '';
  let readout: ComponentChildren = null;
  if (mode === 'parts') {
    const nodes = nodesIn(s.lambda, PARTS.x0, PARTS.x1);
    const anti = antinodesIn(s.lambda, PARTS.x0, PARTS.x1);
    const ext = extremeMoments(PARTS.T, s.t - 1e-6, s.t + 1e-6).length > 0;
    description = `חבל ארוך על רשת משבצות של סנטימטר. שני גלים זהים, במשרעת סנטימטר אחד, באורך גל ${s.lambda} סנטימטרים ובזמן מחזור 4 שניות, נעים זה לקראת זה: גל 1 ימינה וגל 2 שמאלה. החבל הוא הסכום שלהם, גל עומד: הצמתים ב־x = ${nodes.join(', ')} סנטימטרים לא זזים אף פעם, והבטנים ב־x = ${anti.join(', ')} נעים במשרעת 2 סנטימטרים. t = ${fmt(s.t, 2)} שניות.${isFlat ? ' ברגע הזה החבל ישר.' : ext ? ' ברגע הזה כל החלקיקים בהעתק המרבי שלהם, ועומדים לרגע.' : ''}${
      s.P !== null ? ` החלקיק P ב־x = ${fmt(s.P)}: העתק ${fmt(yAt(s.P), 2)} סנטימטרים, משרעת ${fmt(ampAt(s.P), 2)}.` : ''
    }`;
    readout = (
      <>
        <span>
          <b class="q"><bdi dir="ltr">t = {fmt(s.t, 2)} s = {fmt(s.t / PARTS.T, 3)} T</bdi></b>
        </span>
        <span>
          צמתים: <b class="q"><bdi dir="ltr">x = {nodes.join(', ')} cm</bdi></b>
        </span>
        <span>
          בטנים: <b class="q"><bdi dir="ltr">x = {anti.join(', ')} cm</bdi></b>
        </span>
        <span>
          בין צמתים שכנים: <b class="q"><bdi dir="ltr">λ/2 = {num(s.lambda / 2)} cm</bdi></b>; מצומת לבטן: <b class="q"><bdi dir="ltr">λ/4 = {num(s.lambda / 4)} cm</bdi></b>
        </span>
        <span>
          משרעת בבטן: <b class="q"><bdi dir="ltr">2A = 2 cm</bdi></b>
        </span>
        {pInfo()}
        <span>
          מצב החבל: <b>{isFlat ? 'ישר, והחלקיקים נעים הכי מהר' : ext ? 'בצורה הקיצונית, וכל החלקיקים עומדים לרגע' : 'בתנועה'}</b>
        </span>
      </>
    );
  } else if (mode === 'build') {
    description = `יד בקצה השמאלי של חבל מתחילה ב־t = 0 לנענע אותו, והגל נע ימינה ב־2 סנטימטרים לשנייה אל קיר ב־x = 24 סנטימטרים. אורך הגל 8 סנטימטרים. t = ${fmt(s.t, 1)} שניות. ${
      rf === null
        ? `החזית של הגל הפוגע ב־x = ${fmt(incFront)}, והוא עוד לא הגיע לקיר.`
        : `הגל המוחזר יוצא מהקיר הפוך, והחזית שלו ב־x = ${fmt(Math.max(rf, 0))}. בין החזית שלו לקיר החבל הוא גל עומד: צומת בקיר וצמתים כל 4 סנטימטרים ממנו.`
    }`;
    readout = (
      <>
        <span>
          <b class="q"><bdi dir="ltr">t = {fmt(s.t, 1)} s</bdi></b>
        </span>
        <span>
          חזית הגל הפוגע: <b class="q"><bdi dir="ltr">x = {fmt(incFront)} cm</bdi></b>
          {incFront >= BUILD.wall ? ' (הגיעה לקיר)' : ''}
        </span>
        <span>
          חזית הגל המוחזר: <b class="q">{rf === null ? '—' : <bdi dir="ltr">x = {fmt(Math.max(rf, 0))} cm</bdi>}</b>
        </span>
        <span>
          גל עומד: <b class="q">{rf === null ? '—' : <bdi dir="ltr">{fmt(Math.max(rf, 0))} ≤ x ≤ 24 cm</bdi>}</b>
        </span>
        {pInfo()}
      </>
    );
  } else {
    const list = allowedOf(s);
    const f1 = list[0];
    const halves = (2 * s.L) / lam;
    const mis = endMismatch(s.L, lam, s.end);
    description = `מיתר באורך ${s.L} סנטימטרים, קשור בקצה השמאלי ${s.end === 'fixed' ? 'ובקצה הימני' : 'ובקצה הימני טבעת חופשית על מוט חלק (מעבר לבגרות)'}. מהירות הגל ${num(s.v)} סנטימטרים לשנייה, התדירות ${num(s.f)} הרץ, ולכן אורך הגל ${fmt(lam, 2)} סנטימטרים. ${
      n !== null ? `נוצר גל עומד עם ${n} ${n === 1 ? 'לולאה' : 'לולאות'}.` : `אין גל עומד: גל באורך הזה עם צומת בקצה השמאלי לא מתאים לקצה הימני.`
    } התדירויות המותרות: ${list.map(num).join(', ')} הרץ.`;
    readout = (
      <>
        <span>
          <b class="q"><bdi dir="ltr">L = {s.L} cm</bdi></b>, <b class="q"><bdi dir="ltr">v = {num(s.v)} cm/s</bdi></b>, <b class="q"><bdi dir="ltr">f = {num(s.f)} Hz</bdi></b>
        </span>
        <span>
          אורך הגל: <b class="q"><bdi dir="ltr">λ = v/f = {fmt(lam, 2)} cm</bdi></b>
        </span>
        <span>
          {s.end === 'fixed' ? 'כמה חצאי אורך גל נכנסים במיתר: ' : 'כמה רבעי אורך גל נכנסים במיתר: '}
          <b class="q"><bdi dir="ltr">{s.end === 'fixed' ? `2L/λ = ${fmt(halves, 2)}` : `4L/λ = ${fmt(2 * halves, 2)}`}</bdi></b>
        </span>
        <span>
          {s.end === 'fixed' ? 'בקצה הימני צריך צומת: ' : 'בקצה הימני צריכה בטן: '}
          <b>{mis < 1e-6 ? 'מתקיים' : 'לא מתקיים'}</b>
        </span>
        <span>
          {s.end === 'fixed' ? 'תדירות יסודית: ' : 'התדירות הנמוכה ביותר: '}
          <b class="q"><bdi dir="ltr">{s.end === 'fixed' ? 'f₁ = v/2L' : 'v/4L'} = {num(f1)} Hz</bdi></b>
        </span>
        <span>
          תדירויות מותרות עד <bdi dir="ltr">6 Hz</bdi>: <b class="q"><bdi dir="ltr">{list.map(num).join(', ')} Hz</bdi></b>
        </span>
        {pInfo()}
      </>
    );
  }

  return (
    <SimShell
      fig={props.id}
      label={description}
      canvasRef={canvasRef}
      aspect={2}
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
          <div class="group" role="group" aria-label="זמן">
            <Toggle label={s.playing ? 'עצירה' : 'הפעלה'} on={s.playing} onChange={togglePlay} />
            <button type="button" class="toggle" onClick={() => setT(s.t + step > tMax + 1e-9 ? 0 : s.t + step)}>
              צעד של <bdi dir="ltr">{mode === 'build' ? '1 s' : 'T/8'}</bdi>
            </button>
          </div>
          <Slider label="הזמן" min={0} max={r2(tMax)} step={0.01} value={s.t} format={(v) => `t = ${fmt(v, 2)} s`} onChange={setT} />
          <div class="group" role="group" aria-label="תצוגה">
            {mode !== 'string' && <Toggle label="שני הגלים בנפרד" on={s.parts} onChange={(v) => patch({ parts: v }, v ? 'שני הגלים מוצגים בקו מקווקו.' : 'הגלים הנפרדים הוסתרו.')} />}
            <Toggle label="צמתים ובטנים" on={s.marks} onChange={(v) => patch({ marks: v }, v ? 'הצמתים מסומנים באות צ, והבטנים באות ב.' : 'הסימונים הוסתרו.')} />
            <Toggle label="מעטפת" on={s.envelope} onChange={(v) => patch({ envelope: v }, v ? 'הקו המקווקו מראה עד לאן מגיע כל חלקיק.' : 'המעטפת הוסתרה.')} />
            <Toggle label="חרוזים ומהירויות" on={s.beads} onChange={(v) => patch({ beads: v }, v ? 'חרוז בכל סנטימטר, עם חץ המהירות שלו.' : 'החרוזים הוסתרו.')} />
            <Toggle label="החלקיק P" on={s.P !== null} onChange={(v) => patch({ P: v ? Math.min(9, ropeEnd(mode, s)) : null }, v ? 'החלקיק P מסומן.' : 'החלקיק P הוסתר.')} />
          </div>
          {mode === 'parts' && (
            <div class="group" role="group" aria-label="אורך הגל">
              {LAMBDAS.map((l) => (
                <Toggle key={l} label={<bdi dir="ltr">λ = {l} cm</bdi>} on={s.lambda === l} onChange={() => patch({ lambda: l }, `אורך הגל ${l} סנטימטרים: הצמתים כל ${l / 2} סנטימטרים.`)} />
              ))}
            </div>
          )}
          {mode === 'string' && (
            <>
              <Slider label="תדירות" min={STR.fMin} max={STR.fMax} step={0.05} value={s.f} format={(v) => `f = ${num(v)} Hz`} onChange={setF} />
              <div class="group" role="group" aria-label="תדירויות מותרות">
                <button type="button" class="toggle" onClick={() => jump(-1)}>
                  התדירות המותרת הקודמת
                </button>
                <button type="button" class="toggle" onClick={() => jump(1)}>
                  התדירות המותרת הבאה
                </button>
              </div>
              <Slider label="אורך המיתר" min={STR.Lmin} max={STR.Lmax} step={1} value={s.L} format={(v) => `L = ${v} cm`} onChange={setL} />
              <div class="group" role="group" aria-label="הקצה הימני">
                <Toggle label="קצה ימני קשור" on={s.end === 'fixed'} onChange={() => patch({ end: 'fixed' }, 'הקצה הימני קשור: שם צריך להיות צומת.')} />
                <Toggle label="קצה ימני חופשי (מעבר לבגרות)" on={s.end === 'free'} onChange={() => patch({ end: 'free' }, 'הקצה הימני חופשי: שם צריכה להיות בטן. זה מעבר לבגרות.')} />
                <Toggle label="הגל המועמד" on={s.candidate} onChange={(v) => patch({ candidate: v }, v ? 'הגל המועמד, עם צומת בקצה השמאלי, מוצג בקו מקווקו.' : 'הגל המועמד הוסתר.')} />
              </div>
            </>
          )}
          <p class="hint">
            {mode === 'string'
              ? 'גררו את הקיר הימני כדי לשנות את אורך המיתר, או גררו על המיתר כדי להזיז את P. במקלדת: חץ ימינה ושמאלה מזיזים את הזמן, חץ למעלה ולמטה את P, PageUp ו־PageDown קופצים לתדירות המותרת הבאה או הקודמת, סוגריים מרובעים משנים את האורך, רווח או Enter מפעילים ועוצרים.'
              : 'גררו על החבל כדי להזיז את החלקיק P. במקלדת: חץ ימינה ושמאלה מזיזים את הזמן, חץ למעלה ולמטה את P, רווח או Enter מפעילים ועוצרים. כשהתנועה מופחתת, "הפעלה" מקדמת צעד אחד.'}
          </p>
        </>
      }
    />
  );
}
