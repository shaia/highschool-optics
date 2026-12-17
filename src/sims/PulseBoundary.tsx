/**
 * A pulse at a boundary (lesson 6.5), on a squared grid, in three modes.
 *
 * `end`: a rope whose right end is tied to a wall (fixed end) or to a ring on a smooth pole (free end). A
 * pulse with a steep front (2 cm high, back edge at x = 8 cm at t = 0, 1 cm/s) runs into the end and comes
 * back. A time slider (and play/pause) runs the clock; the student drags a marked particle along the rope and
 * reads its displacement and velocity. "The separate pulses" draws the incident pulse and its image (mirrored
 * about the end, inverted for a fixed end) dashed, also behind the end, so the rope is seen as their sum.
 *
 * `joint`: a light rope (2 cm/s) tied to a heavy one under the same tension; which side is heavy, how much
 * heavier (mass per metre 1 to 100 times: speed 2/√m cm/s) and where the joint is (drag it) are the
 * student's. The pulse (3 cm high, 4 cm long) starts on the left; the reflected and transmitted pulses are
 * drawn with their amplitudes from the displacement coefficients (beyond the Bagrut, readouts say so).
 *
 * `compare`: the same thing twice, one lane above the other: a short wavetrain on a rope passing into a rope
 * n² times heavier, and light passing from air into a medium of index n (water, glass, diamond), at the same
 * speed ratio 1/n. Both lanes show partial reflection, a shorter wavelength in the slower medium and the
 * same number of oscillations.
 *
 * Physics from physics/pulse and physics/pulse-boundary. Steps drive it with
 * { t, end, ghost, marked, heavyRight, n, J, medium, reverse, play }.
 * Reduced motion: still frames, and the play button advances the clock by one step.
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { pulse, snapshot, triangle, type End, type Pulse } from '~/physics/pulse';
import {
  edgesAt, endDisplacement, endPulses, endSnapshot, endVelocity, heavierSpeed, jointDisplacement, jointParts, jointSnapshot,
  jointVelocity, transmittedLength, wavetrain,
} from '~/physics/pulse-boundary';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { withAlpha } from './core/ink';
import { beads, fixedEnd, freeEnd, fromPx, grid, rope, squareFrame, toPx, travelArrow, velocityArrow, type RopeFrame } from './core/rope';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

export type BoundaryMode = 'end' | 'joint' | 'compare';
type MediumId = 'water' | 'glass' | 'diamond';
const MEDIA: Record<MediumId, { he: string; n: number }> = {
  water: { he: 'מים', n: 1.33 },
  glass: { he: 'זכוכית', n: 1.5 },
  diamond: { he: 'יהלום', n: 2.42 },
};

/* ---- the three scenes (world units: cm and s) ---- */

/** end mode: the pulse, the end, the window */
const END = { L: 16, x0: 0, x1: 22, yHalf: 5, tMax: 13, pulse: pulse(triangle(2, 2, 1), 8, 1, 1) } as const;
/** joint mode: the light rope's speed and the window */
const JOINT = { vLight: 2, x0: 0, x1: 24, yHalf: 6, A: 3 } as const;
const jointPulse = (v1: number) => pulse(triangle(JOINT.A, 3, 1), 2, v1, 1);
/** compare mode */
const CMP = { x0: 0, x1: 24, J: 12, yHalf: 3, v: 2 } as const;
const cmpShape = wavetrain(2, 2, 3);

const TASK_LABEL: Record<string, string> = {
  fixed: 'עם קצה קשור, קדמו את הזמן עד שהפולס חוזר כולו. האם הוא הפוך? איזה צד שלו תלול?',
  'free-peak': 'עברו לקצה חופשי ומצאו את הרגע שבו הטבעת בגובה הרב ביותר. כמה משבצות?',
  ghost: 'הציגו את הפולסים הנפרדים, והראו שבקצה הקשור הם מבטלים זה את זה בכל רגע.',
  'light-heavy': 'שלחו פולס מהחבל הקל אל הכבד, עד שהפולס המוחזר והפולס העובר נפרדים.',
  'heavy-light': 'הפכו את הצדדים: שלחו פולס מהחבל הכבד אל הקל.',
  same: 'קבעו את שני החבלים זהים. מה קרה לפולס המוחזר?',
  limit: 'הגדילו את יחס המסות למקסימום. לאיזה קצה החיבור דומה עכשיו?',
  run: 'הריצו את שני המסלולים עד שהגל המוחזר והגל העובר נפרדים. ספרו את התנודות בכל אחד.',
  reverse: 'הפכו את הכיוון: מהתווך האיטי אל המהיר.',
};

export interface PulseBoundaryProps {
  id: string;
  mode?: BoundaryMode;
  end?: End;
  t?: number;
  ghost?: boolean;
  /** x of the marked particle [cm]; null hides it */
  marked?: number | null;
  /** joint: the heavy rope is on the right (the pulse goes light → heavy) */
  heavyRight?: boolean;
  /** joint: √(mass ratio), 1..10 */
  n?: number;
  /** joint: x of the joint [cm] */
  J?: number;
  medium?: MediumId;
  reverse?: boolean;
  tasks?: string[];
}

interface State {
  end: End;
  t: number;
  playing: boolean;
  ghost: boolean;
  marked: number | null;
  heavyRight: boolean;
  n: number;
  J: number;
  medium: MediumId;
  reverse: boolean;
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const half = (x: number) => Math.round(x * 2) / 2;
const fmt = (x: number, d = 1) => (Math.abs(x) < 5e-10 ? (0).toFixed(d) : x.toFixed(d)).replace('-', '−');

/** the two speeds of the joint: [incident rope, far rope] */
function jointSpeeds(s: State): [number, number] {
  const vH = heavierSpeed(JOINT.vLight, s.n * s.n);
  return s.heavyRight ? [JOINT.vLight, vH] : [vH, JOINT.vLight];
}
/** compare: [incident, far] speeds, the same in both lanes (the rope's are cm/s; the light's are c/n scaled) */
function cmpSpeeds(s: State): [number, number] {
  const slow = CMP.v / MEDIA[s.medium].n;
  return s.reverse ? [slow, CMP.v] : [CMP.v, slow];
}

/** the last useful time of a mode: the reflected pulse back where the incident one started */
function tMaxOf(mode: BoundaryMode, s: State): number {
  if (mode === 'end') return END.tMax;
  if (mode === 'joint') return Math.ceil(((2 * s.J - 6) / jointSpeeds(s)[0]) * 2) / 2;
  return Math.ceil(((2 * CMP.J - 8) / cmpSpeeds(s)[0]) * 2) / 2;
}
/** keyboard / step-button time step: 0.5 s, or a 30th of the run when the run is long */
const stepOf = (mode: BoundaryMode, s: State) => Math.max(0.5, Math.round(tMaxOf(mode, s) / 15) / 2);

const initial = (p: PulseBoundaryProps): State => ({
  end: p.end ?? 'fixed',
  t: p.t ?? 0,
  playing: false,
  ghost: p.ghost ?? false,
  marked: p.marked === undefined ? (p.mode === 'compare' ? null : 13) : p.marked,
  heavyRight: p.heavyRight ?? true,
  n: clamp(Math.round(p.n ?? 2), 1, 10),
  J: clamp(Math.round(p.J ?? 12), 8, 16),
  medium: p.medium ?? 'glass',
  reverse: p.reverse ?? false,
});

const shapeWord = (k: number) => (Math.abs(k) < 1e-9 ? 'אין' : k < 0 ? 'הפוך' : 'ישר');

export default function PulseBoundary(props: PulseBoundaryProps) {
  const mode: BoundaryMode = props.mode ?? 'end';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef<'marked' | 'joint' | null>(null);
  const frames = useRef<RopeFrame[]>([]);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));
  const tMax = tMaxOf(mode, s);
  const step = stepOf(mode, s);

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const next: State = {
            ...prev,
            end: st.end === 'fixed' || st.end === 'free' ? st.end : prev.end,
            ghost: typeof st.ghost === 'boolean' ? st.ghost : prev.ghost,
            marked: st.marked === null ? null : typeof st.marked === 'number' ? st.marked : prev.marked,
            heavyRight: typeof st.heavyRight === 'boolean' ? st.heavyRight : prev.heavyRight,
            n: typeof st.n === 'number' ? clamp(Math.round(st.n), 1, 10) : prev.n,
            J: typeof st.J === 'number' ? clamp(Math.round(st.J), 8, 16) : prev.J,
            medium: st.medium === 'water' || st.medium === 'glass' || st.medium === 'diamond' ? st.medium : prev.medium,
            reverse: typeof st.reverse === 'boolean' ? st.reverse : prev.reverse,
            playing: false,
          };
          const tm = tMaxOf(mode, next);
          if (typeof st.t === 'number') next.t = clamp(st.t, 0, tm);
          else next.t = clamp(next.t, 0, tm);
          if (st.play === true) {
            next.t = typeof st.t === 'number' ? next.t : 0;
            if (motionAllowed()) next.playing = true;
          }
          return next;
        }),
      ),
    [props.id, mode],
  );

  // the clock: a whole run takes about 8 real seconds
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
        const t = prev.t + (dt * tm) / 8;
        return t >= tm ? { ...prev, t: tm, playing: false } : { ...prev, t };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing, mode]);

  // tasks
  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (mode === 'end') {
      if (s.end === 'fixed' && s.t >= 8) mark('fixed');
      if (s.end === 'free' && Math.abs(s.t - 6) < 0.26) mark('free-peak');
      if (s.ghost && s.end === 'fixed' && s.t > 5 && s.t < 8) mark('ghost');
    } else if (mode === 'joint') {
      const [v1] = jointSpeeds(s);
      const separated = s.t >= (s.J - 2) / v1 + 0.5;
      if (s.n > 1 && separated) mark(s.heavyRight ? 'light-heavy' : 'heavy-light');
      if (s.n === 1 && separated) mark('same');
      if (s.n === 10) mark('limit');
    } else {
      if (s.t >= (CMP.J - 1) / cmpSpeeds(s)[0] + 0.5) mark(s.reverse ? 'reverse' : 'run');
    }
  }, [s, mode, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */

  const xTicks = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame) => {
    for (let x = f.x0; x <= f.x1 + 1e-9; x += 2) {
      const [px] = toPx(f, x, 0);
      label(ctx, p, `${x}`, px, f.top + f.height + 10, { color: p.ink3, size: 10, weight: 500 }, false);
    }
    const [px] = toPx(f, f.x1, 0);
    label(ctx, p, 'x (cm)', px - 4, f.top + f.height + 22, { color: p.ink3, size: 10, weight: 600, align: 'right' }, false);
  };

  /** dashed separate pulses, clipped to [a, b] */
  const dashed = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, q: Pulse, a: number, b: number, color: string) => {
    if (b <= a) return;
    rope(ctx, p, f, snapshot([q], s.t, a, b), { color, width: 2, dash: [6, 4], alpha: 0.85 });
  };

  /** an arrow above a pulse that is (at least partly) inside [a, b] */
  const arrowOver = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, q: Pulse, a: number, b: number, y: number, text?: string) => {
    const e = edgesAt(q, s.t);
    const mid = (e.front + e.back) / 2;
    if (mid < a + 1 || mid > b - 1) return;
    travelArrow(ctx, p, f, mid - q.dir * 1, y, q.dir, 2, text);
  };

  const markedBead = (ctx: CanvasRenderingContext2D, p: Palette, f: RopeFrame, x: number, y: number, vy: number) => {
    const s0 = f.width / (f.x1 - f.x0);
    velocityArrow(ctx, p, f, x, y, vy, s0 * 0.55);
    beads(ctx, p, f, [x], () => y, [x]);
    label(ctx, p, 'P', toPx(f, x, y)[0] - 12, toPx(f, x, y)[1] + 14, { color: p.accent, size: 12, weight: 700 }, false);
  };

  const drawEnd = (ctx: CanvasRenderingContext2D, p: Palette, w: number, h: number) => {
    const f = squareFrame({ left: 12, top: 40, width: w - 24, height: h - 40 - 28 }, END.x0, END.x1, END.yHalf);
    frames.current = [f];
    grid(ctx, p, f, 1);
    const L = END.L;
    const [wx] = toPx(f, L, 0);
    // behind the end: not rope; tinted, and only the image lives there
    ctx.save();
    ctx.fillStyle = withAlpha(p.paper2, 0.75);
    ctx.fillRect(wx, f.top, f.left + f.width - wx, f.height);
    ctx.restore();
    const [inc, img] = endPulses(END.pulse, L, s.end);
    if (s.ghost) {
      dashed(ctx, p, f, inc, END.x0, END.x1, p.ray);
      dashed(ctx, p, f, img, END.x0, END.x1, p.rayRefl);
      const e = edgesAt(img, s.t);
      if (e.back > L + 0.5) label(ctx, p, 'הפולס הדמיוני', Math.min(toPx(f, (e.front + e.back) / 2, 0)[0], f.left + f.width - 50), toPx(f, 0, -3.6)[1], { color: p.rayRefl, size: 11, weight: 700 });
    }
    const pts = endSnapshot(END.pulse, L, s.end, s.t, END.x0);
    rope(ctx, p, f, pts, { width: 3.2 });
    if (s.end === 'fixed') fixedEnd(ctx, p, f, L, 1);
    else freeEnd(ctx, p, f, L, endDisplacement(END.pulse, L, 'free', L, s.t));
    arrowOver(ctx, p, f, inc, END.x0, L, 3.6);
    arrowOver(ctx, p, f, img, END.x0, L, 3.6);
    if (s.marked !== null) {
      const x = clamp(s.marked, END.x0, L);
      markedBead(ctx, p, f, x, endDisplacement(END.pulse, L, s.end, x, s.t), endVelocity(END.pulse, L, s.end, x, s.t));
    }
    label(ctx, p, s.end === 'fixed' ? 'קיר: קצה קשור' : 'טבעת על מוט חלק: קצה חופשי', wx - 8, toPx(f, 0, -4.4)[1], { color: p.ink2, size: 11, weight: 700, align: 'right' });
    label(ctx, p, `t = ${fmt(s.t)} s`, 14, 16, { color: p.ink, size: 14, weight: 700, align: 'left' }, false);
    label(ctx, p, `כל משבצת ${ltr('1 cm')}, הפולס נע ב־${ltr('1 cm/s')}`, 96, 16, { color: p.ink3, size: 11, weight: 500, align: 'left' });
    xTicks(ctx, p, f);
  };

  const drawJoint = (ctx: CanvasRenderingContext2D, p: Palette, w: number, h: number) => {
    const f = squareFrame({ left: 12, top: 40, width: w - 24, height: h - 40 - 28 }, JOINT.x0, JOINT.x1, JOINT.yHalf);
    frames.current = [f];
    grid(ctx, p, f, 1);
    const [v1, v2] = jointSpeeds(s);
    const inc = jointPulse(v1);
    const parts = jointParts(inc, s.J, v2);
    if (s.ghost) {
      dashed(ctx, p, f, inc, JOINT.x0, s.J, p.ray);
      dashed(ctx, p, f, parts.reflected, JOINT.x0, s.J, p.rayRefl);
    }
    const snap = jointSnapshot(inc, s.J, v2, s.t, JOINT.x0, JOINT.x1);
    const heavyLeft = !s.heavyRight;
    const same = s.n === 1;
    rope(ctx, p, f, snap.near, { width: !same && heavyLeft ? 5.5 : 2.6 });
    rope(ctx, p, f, snap.far, { width: !same && !heavyLeft ? 5.5 : 2.6 });
    // the knot
    const [jx, jy] = toPx(f, s.J, jointDisplacement(inc, s.J, v2, s.J, s.t));
    ctx.save();
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.arc(jx, jy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = withAlpha(p.accent, 0.5);
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(jx, f.top + 4);
    ctx.lineTo(jx, f.top + f.height - 4);
    ctx.stroke();
    ctx.restore();
    arrowOver(ctx, p, f, inc, JOINT.x0, s.J, 4.6);
    arrowOver(ctx, p, f, parts.reflected, JOINT.x0, s.J, 4.6);
    arrowOver(ctx, p, f, parts.transmitted, s.J, JOINT.x1, 4.6);
    if (s.marked !== null) {
      const x = clamp(s.marked, JOINT.x0, JOINT.x1);
      markedBead(ctx, p, f, x, jointDisplacement(inc, s.J, v2, x, s.t), jointVelocity(inc, s.J, v2, x, s.t));
    }
    const yLab = toPx(f, 0, -JOINT.yHalf + 0.7)[1];
    const name = (heavy: boolean) => (same ? 'חבל' : heavy ? 'חבל כבד' : 'חבל קל');
    label(ctx, p, `${name(heavyLeft)}: ${ltr(`v = ${fmt(v1, 2)} cm/s`)}`, toPx(f, s.J / 2, 0)[0], yLab, { color: p.ink2, size: 11, weight: 700 });
    label(ctx, p, `${name(!heavyLeft)}: ${ltr(`v = ${fmt(v2, 2)} cm/s`)}`, toPx(f, (s.J + JOINT.x1) / 2, 0)[0], yLab, { color: p.ink2, size: 11, weight: 700 });
    label(ctx, p, `t = ${fmt(s.t)} s`, 14, 16, { color: p.ink, size: 14, weight: 700, align: 'left' }, false);
    label(ctx, p, `כל משבצת ${ltr('1 cm')}`, 96, 16, { color: p.ink3, size: 11, weight: 500, align: 'left' });
    xTicks(ctx, p, f);
  };

  const drawCompare = (ctx: CanvasRenderingContext2D, p: Palette, w: number, h: number) => {
    const [v1, v2] = cmpSpeeds(s);
    const inc = pulse(cmpShape, 1, v1, 1);
    const m = MEDIA[s.medium];
    const laneH = (h - 34) / 2;
    const fs: RopeFrame[] = [];
    for (let lane = 0; lane < 2; lane++) {
      const top = 34 + lane * laneH + 20;
      const f = squareFrame({ left: 12, top, width: w - 24, height: laneH - 26 }, CMP.x0, CMP.x1, CMP.yHalf);
      fs.push(f);
      const [jx] = toPx(f, CMP.J, 0);
      const slowRight = !s.reverse;
      if (lane === 1) {
        // the denser medium tinted
        ctx.save();
        ctx.fillStyle = p.glassFill;
        if (slowRight) ctx.fillRect(jx, f.top, f.left + f.width - jx, f.height);
        else ctx.fillRect(f.left, f.top, jx - f.left, f.height);
        ctx.restore();
      }
      grid(ctx, p, f, 1);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.ink3, 0.9);
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(jx, f.top);
      ctx.lineTo(jx, f.top + f.height);
      ctx.stroke();
      ctx.restore();
      const snap = jointSnapshot(inc, CMP.J, v2, s.t, CMP.x0, CMP.x1);
      if (lane === 0) {
        rope(ctx, p, f, snap.near, { width: slowRight ? 2.4 : 4.6 });
        rope(ctx, p, f, snap.far, { width: slowRight ? 4.6 : 2.4 });
      } else {
        rope(ctx, p, f, snap.near, { color: p.ray, width: 2.4 });
        rope(ctx, p, f, snap.far, { color: p.ray, width: 2.4 });
      }
      const title =
        lane === 0
          ? `חבל: ${slowRight ? 'מחבל קל לחבל כבד' : 'מחבל כבד לחבל קל'} פי ${ltr(fmt(m.n * m.n, 2))}`
          : `אור: ${slowRight ? `מאוויר ל${m.he}` : `מ${m.he} לאוויר`} (${ltr(`n = ${m.n}`)})`;
      label(ctx, p, title, 14, top - 10, { color: lane === 0 ? p.ink : p.ray, size: 12, weight: 700, align: 'left' });
    }
    frames.current = fs;
    label(ctx, p, `t = ${fmt(s.t)} s`, 14, 14, { color: p.ink, size: 13, weight: 700, align: 'left' }, false);
    label(ctx, p, 'האור: אותה תמונה, בהילוך איטי מאוד', 96, 14, { color: p.ink3, size: 11, weight: 500, align: 'left' });
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    if (mode === 'end') drawEnd(ctx, p, view.w, view.h);
    else if (mode === 'joint') drawJoint(ctx, p, view.w, view.h);
    else drawCompare(ctx, p, view.w, view.h);
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  /* ---------------------------------------------------------------- controls */

  const setT = (t: number) => setS((prev) => ({ ...prev, t: clamp(t, 0, tMaxOf(mode, prev)), playing: false }));
  const togglePlay = () => {
    if (!motionAllowed()) {
      setT(s.t >= tMax ? 0 : s.t + step);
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
    setS((prev) => {
      const next = { ...prev, ...q, playing: false };
      next.t = clamp(next.t, 0, tMaxOf(mode, next));
      return next;
    });
    setLive(msg);
  };
  const setEnd = (end: End) => patch({ end }, end === 'fixed' ? 'הקצה קשור לקיר.' : 'הקצה חופשי: טבעת על מוט חלק.');
  const setHeavyRight = (heavyRight: boolean) =>
    patch({ heavyRight, t: 0 }, heavyRight ? 'החבל הכבד מימין: הפולס עובר מחבל קל לכבד.' : 'החבל הכבד משמאל: הפולס עובר מחבל כבד לקל.');

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const c = e.currentTarget as HTMLCanvasElement;
    const f = frames.current[0];
    if (!f || mode === 'compare') return;
    const rect = c.getBoundingClientRect();
    const [x] = fromPx(f, e.clientX - rect.left, e.clientY - rect.top);
    if (phase === 'down') {
      if (mode === 'joint' && Math.abs(x - s.J) < 0.7) drag.current = 'joint';
      else drag.current = 'marked';
      c.setPointerCapture(e.pointerId);
    }
    if (!drag.current) return;
    if (drag.current === 'joint') {
      const J = clamp(Math.round(x), 8, 16);
      if (J !== s.J) setS((prev) => ({ ...prev, J, t: clamp(prev.t, 0, tMaxOf(mode, { ...prev, J })), playing: false }));
    } else {
      const hi = mode === 'end' ? END.L : JOINT.x1;
      setS((prev) => ({ ...prev, marked: clamp(half(x), 0, hi) }));
    }
    if (phase === 'up') {
      setLive(drag.current === 'joint' ? `החיבור ב־${s.J} סנטימטרים.` : `החלקיק P ב־${fmt(s.marked ?? 0)} סנטימטרים.`);
      drag.current = null;
    }
  };

  const onKey = (e: KeyboardEvent) => {
    const hi = mode === 'end' ? END.L : JOINT.x1;
    if (e.key === 'ArrowRight') setT(s.t + step);
    else if (e.key === 'ArrowLeft') setT(s.t - step);
    else if (e.key === 'ArrowUp' && mode !== 'compare') patch({ marked: clamp((s.marked ?? 10) + 0.5, 0, hi) }, `החלקיק P ב־${fmt(clamp((s.marked ?? 10) + 0.5, 0, hi))} סנטימטרים.`);
    else if (e.key === 'ArrowDown' && mode !== 'compare') patch({ marked: clamp((s.marked ?? 10) - 0.5, 0, hi) }, `החלקיק P ב־${fmt(clamp((s.marked ?? 10) - 0.5, 0, hi))} סנטימטרים.`);
    else if ((e.key === 'e' || e.key === 'E') && mode === 'end') setEnd(s.end === 'fixed' ? 'free' : 'fixed');
    else if ((e.key === 'h' || e.key === 'H') && mode === 'joint') setHeavyRight(!s.heavyRight);
    else if (e.key === 'PageUp' && mode === 'joint') patch({ J: clamp(s.J + 1, 8, 16) }, `החיבור ב־${clamp(s.J + 1, 8, 16)} סנטימטרים.`);
    else if (e.key === 'PageDown' && mode === 'joint') patch({ J: clamp(s.J - 1, 8, 16) }, `החיבור ב־${clamp(s.J - 1, 8, 16)} סנטימטרים.`);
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
  if (mode === 'end') {
    const L = END.L;
    const yEnd = endDisplacement(END.pulse, L, s.end, L, s.t);
    const after = s.t >= 8;
    const mx = s.marked === null ? null : clamp(s.marked, 0, L);
    const my = mx === null ? 0 : endDisplacement(END.pulse, L, s.end, mx, s.t);
    const mv = mx === null ? 0 : endVelocity(END.pulse, L, s.end, mx, s.t);
    description = `חבל על רשת משבצות של סנטימטר, ${s.end === 'fixed' ? 'קשור לקיר' : 'עם טבעת על מוט חלק'} ב־x = 16 סנטימטרים. פולס בגובה 2 סנטימטרים עם חזית תלולה נע ימינה בסנטימטר לשנייה. t = ${fmt(s.t)} שניות. ${
      after ? `הפולס המוחזר ${s.end === 'fixed' ? 'הפוך' : 'ישר'}, והצד התלול שלו עכשיו משמאל, בחזית.` : s.t >= 5 ? 'הפולס פוגע בקצה עכשיו.' : 'הפולס עוד לא הגיע לקצה.'
    } גובה הקצה ${fmt(yEnd)} סנטימטרים.${mx !== null ? ` החלקיק P ב־x = ${fmt(mx)}: העתק ${fmt(my)} סנטימטרים, מהירות ${fmt(mv)} סנטימטרים לשנייה.` : ''}`;
    readout = (
      <>
        <span>
          <b class="q">t = {fmt(s.t)} s</b>
        </span>
        <span>
          גובה הקצה: <b class="q">y = {fmt(yEnd)} cm</b>
        </span>
        {mx !== null && (
          <span>
            החלקיק P: <b class="q">x = {fmt(mx)} cm</b>, <b class="q">y = {fmt(my)} cm</b>,{' '}
            <b class="q">
              v<sub>y</sub> = {fmt(mv)} cm/s
            </b>
          </span>
        )}
        <span>
          הפולס המוחזר: <b>{after ? (s.end === 'fixed' ? 'הפוך, ותמונת ראי' : 'ישר, ותמונת ראי') : '—'}</b>
        </span>
      </>
    );
  } else if (mode === 'joint') {
    const [v1, v2] = jointSpeeds(s);
    const parts = jointParts(jointPulse(v1), s.J, v2);
    const l2 = transmittedLength(4, v1, v2);
    const inc = jointPulse(v1);
    const mx = s.marked;
    const my = mx === null ? 0 : jointDisplacement(inc, s.J, v2, mx, s.t);
    const mv = mx === null ? 0 : jointVelocity(inc, s.J, v2, mx, s.t);
    description = `חבל קל (מהירות 2 סנטימטרים לשנייה) מחובר ב־x = ${s.J} סנטימטרים לחבל כבד ממנו פי ${s.n * s.n}. ${
      s.heavyRight ? 'הפולס יוצא מהחבל הקל.' : 'הפולס יוצא מהחבל הכבד.'
    } t = ${fmt(s.t)} שניות. הפולס המוחזר ${shapeWord(parts.r)}, הפולס העובר ישר ואורכו ${fmt(l2, 2)} סנטימטרים במקום 4.`;
    readout = (
      <>
        <span>
          <b class="q">t = {fmt(s.t)} s</b>
        </span>
        <span>
          מהירויות: <b class="q">v₁ = {fmt(v1, 2)} cm/s</b>, <b class="q">v₂ = {fmt(v2, 2)} cm/s</b>
        </span>
        <span>
          אורך הפולס: <b class="q">ℓ₁ = 4 cm</b>, <b class="q">ℓ₂ = {fmt(l2, 2)} cm</b>
        </span>
        <span>
          משך המעבר בנקודה: <b class="q">Δt = {fmt(4 / v1, 2)} s</b> בשני החבלים
        </span>
        <span>
          מוחזר: <b>{shapeWord(parts.r)}</b>; עובר: <b>ישר</b>
        </span>
        {mx !== null && (
          <span>
            P: <b class="q">x = {fmt(mx)} cm</b>, <b class="q">y = {fmt(my, 2)} cm</b>,{' '}
            <b class="q">
              v<sub>y</sub> = {fmt(mv, 2)} cm/s
            </b>
          </span>
        )}
        <span>
          מעבר לבגרות, גבהים: פוגע <b class="q">3 cm</b>, מוחזר <b class="q">{fmt(JOINT.A * parts.r, 2)} cm</b>, עובר{' '}
          <b class="q">{fmt(JOINT.A * parts.tau, 2)} cm</b>
        </span>
      </>
    );
  } else {
    const [v1, v2] = cmpSpeeds(s);
    const parts = jointParts(pulse(cmpShape, 1, v1, 1), CMP.J, v2);
    const m = MEDIA[s.medium];
    description = `שני מסלולים זה מעל זה. למעלה גל קצר של שלוש תנודות בחבל, למטה גל אור, שניהם עוברים ${
      s.reverse ? `מהתווך האיטי לתווך המהיר` : 'מהתווך המהיר לתווך האיטי'
    } פי ${m.n}. t = ${fmt(s.t)} שניות. בשניהם חלק מהגל מוחזר וחלק עובר; בתווך האיטי אורך הגל קצר פי ${m.n}, ומספר התנודות לא משתנה.`;
    readout = (
      <>
        <span>
          <b class="q">t = {fmt(s.t)} s</b>
        </span>
        <span>
          אורך גל: <b class="q">λ₁ = 2 cm</b>, <b class="q">λ₂ = {fmt(transmittedLength(2, v1, v2), 2)} cm</b>
        </span>
        <span>
          תנודות בגל העובר: <b class="q">3</b>, כמו בגל הפוגע
        </span>
        <span>
          המוחזר: <b>{shapeWord(parts.r)}</b>; מעבר לבגרות: <b class="q">r = {fmt(parts.r, 2)}</b>
        </span>
      </>
    );
  }

  return (
    <SimShell
      fig={props.id}
      label={description}
      canvasRef={canvasRef}
      aspect={mode === 'end' ? 1.7 : 1.55}
      live={live}
      tasks={tasks}
      cursor={mode === 'compare' ? 'default' : 'ew-resize'}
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
            <button type="button" class="toggle" onClick={() => setT(s.t + step)}>
              צעד של <bdi dir="ltr">{fmt(step)} s</bdi>
            </button>
          </div>
          <Slider label="הזמן" min={0} max={tMax} step={0.1} value={s.t} format={(v) => `t = ${fmt(v)} s`} onChange={setT} />
          {mode === 'end' && (
            <div class="group" role="group" aria-label="הקצה">
              <Toggle label="קצה קשור (קיר)" on={s.end === 'fixed'} onChange={() => setEnd('fixed')} />
              <Toggle label="קצה חופשי (טבעת)" on={s.end === 'free'} onChange={() => setEnd('free')} />
              <Toggle label="הפולסים הנפרדים" on={s.ghost} onChange={(v) => patch({ ghost: v }, v ? 'מוצגים הפולס הפוגע והפולס הדמיוני, בקו מקווקו.' : 'הפולסים הנפרדים הוסתרו.')} />
            </div>
          )}
          {mode === 'joint' && (
            <>
              <div class="group" role="group" aria-label="איזה חבל כבד">
                <Toggle label="הכבד מימין (קל ← כבד)" on={s.heavyRight} onChange={() => setHeavyRight(true)} />
                <Toggle label="הכבד משמאל (כבד ← קל)" on={!s.heavyRight} onChange={() => setHeavyRight(false)} />
                <Toggle label="הפולסים הנפרדים" on={s.ghost} onChange={(v) => patch({ ghost: v }, v ? 'מוצגים הפולס הפוגע והמוחזר בנפרד.' : 'הפולסים הנפרדים הוסתרו.')} />
              </div>
              <Slider
                label="פי כמה החבל הכבד כבד יותר (מסה לכל מטר)"
                min={1}
                max={10}
                step={1}
                value={s.n}
                format={(v) => `פי ${v * v}`}
                onChange={(v) => patch({ n: v }, `החבל הכבד כבד פי ${v * v}, והמהירות בו ${fmt(heavierSpeed(2, v * v), 2)} סנטימטרים לשנייה.`)}
              />
            </>
          )}
          {mode === 'compare' && (
            <div class="group" role="group" aria-label="התווך">
              {(Object.keys(MEDIA) as MediumId[]).map((k) => (
                <Toggle key={k} label={`${MEDIA[k].he} (n = ${MEDIA[k].n})`} on={s.medium === k} onChange={() => patch({ medium: k, t: 0 }, `התווך האיטי: ${MEDIA[k].he}.`)} />
              ))}
              <Toggle label="מהאיטי אל המהיר" on={s.reverse} onChange={(v) => patch({ reverse: v, t: 0 }, v ? 'הגל יוצא מהתווך האיטי.' : 'הגל יוצא מהתווך המהיר.')} />
            </div>
          )}
          <p class="hint">
            {mode === 'compare'
              ? 'חץ ימינה ושמאלה מזיזים את הזמן, רווח או Enter מפעילים ועוצרים.'
              : `גררו על האיור כדי להזיז את החלקיק המסומן P${mode === 'joint' ? ', או גררו את הקשר כדי להזיז את החיבור' : ''}. במקלדת: חץ ימינה ושמאלה מזיזים את הזמן, חץ למעלה ולמטה את P, ${
                  mode === 'end' ? 'E מחליף את סוג הקצה' : 'H מחליף את הצד הכבד, PageUp ו־PageDown מזיזים את החיבור'
                }, רווח או Enter מפעילים ועוצרים. כשהתנועה מופחתת, "הפעלה" מקדם צעד אחד.`}
          </p>
        </>
      }
    />
  );
}

