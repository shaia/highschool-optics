/**
 * Two pulses meet on one rope, drawn on a squared grid (lesson 6.4).
 *
 * Pulse A starts at the left and moves right, pulse B starts at the right and moves left, both at v. The student
 * picks each pulse's shape (symmetric triangle, steep on the left, steep on the right, trapezoid) and its
 * amplitude in squares (negative: an inverted pulse), and moves the time with a slider, the arrow keys, play or
 * the buttons that jump to the touch, half overlap, full overlap and "after". Each pulse as it would be alone is
 * dashed, the rope (their sum) is solid. Beads with velocity arrows show that the medium moves even when the rope
 * is flat; the readout splits the rope's energy into motion and stretching. A marked particle P can be dragged
 * along the rope; its displacement–time graph under both pulses (solid) and under each alone (dashed) is drawn
 * below, so a node shows as a flat line. In `beams` mode the lower panel shows two laser beams crossing in smoke
 * instead: switching one off does not change the other's spot on the screen.
 *
 * Time runs at real speed; with reduced motion "play" advances in still steps.
 *
 * Physics from physics/pulse (snapshot, superpose, superposeVelocity, displacement, particleVelocity) and
 * physics/superposition (pair, meeting, overlapFraction, sumHistory, isNode, extremes, energyParts, beamAt).
 * Steps drive it with { shapeA, ampA, shapeB, ampB, t, P, separate, beads, graph, energy, beams, laser1, laser2,
 * play }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { displacement, particleVelocity, snapshot, superpose, superposeVelocity, type Pulse } from '~/physics/pulse';
import {
  beamAt, energyParts, extremes, isNode, meeting, overlapFraction, pair, sumHistory, type Beam, type ShapeKind,
} from '~/physics/superposition';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { withAlpha } from './core/ink';
import { drawAxes, insetBox, makePlot } from './core/plot';
import { beads, grid, rope, squareFrame, toPx, fromPx, travelArrow, velocityArrow, type RopeFrame } from './core/rope';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

/** the rope: 0 … 20 cm, one square = 1 cm */
const L = 20;
const X0 = -0.5;
const X1 = 20.5;
const T_MAX = 12;
const STEP = 0.5;
const AMP_MAX = 3;
const SHAPES: ShapeKind[] = ['tri', 'steep-left', 'steep-right', 'box'];
const SHAPE_HE: Record<ShapeKind, string> = {
  tri: 'משולש סימטרי',
  'steep-left': 'תלול משמאל',
  'steep-right': 'תלול מימין',
  box: 'טרפז',
};

const TASK_LABEL: Record<string, string> = {
  half: 'עצרו ברגע של חצי חפיפה. האם החבל שם גבוה פי שניים?',
  double: 'מצאו את הרגע שבו החבל מגיע לגובה הגדול ביותר, וקראו את הגובה.',
  flat: 'עם שני פולסים שווים והפוכים, מצאו את הרגע שבו החבל ישר לגמרי.',
  moving: 'באותו רגע הדליקו את החרוזים: האם החלקיקים במנוחה?',
  node: 'מצאו נקודה P שנשארת במנוחה כל הזמן (הגרף שלה שטוח), כשהפולסים תמונת ראי הפוכה זה של זה.',
  after: 'קדמו את הזמן אל אחרי המפגש: האם כל פולס יצא כמו שנכנס?',
  beam: 'כבו את לייזר 2 והדליקו אותו שוב. האם הכתם של לייזר 1 על המסך זז?',
};

interface State {
  shapeA: ShapeKind;
  ampA: number;
  shapeB: ShapeKind;
  ampB: number;
  /** speed of both pulses [cm/s] */
  v: number;
  t: number;
  P: number;
  separate: boolean;
  beads: boolean;
  graph: boolean;
  energy: boolean;
  beams: boolean;
  laser1: boolean;
  laser2: boolean;
  playing: boolean;
}

export interface PulseOverlapProps {
  id: string;
  shapeA?: ShapeKind;
  ampA?: number;
  shapeB?: ShapeKind;
  ampB?: number;
  v?: number;
  t?: number;
  P?: number;
  separate?: boolean;
  beads?: boolean;
  graph?: boolean;
  energy?: boolean;
  beams?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const cAmp = (x: number) => clamp(Math.round(x), -AMP_MAX, AMP_MAX);
const cT = (x: number) => clamp(Math.round(x * 100) / 100, 0, T_MAX);
const cP = (x: number) => clamp(Math.round(x * 2) / 2, 0, L);
const isShape = (x: unknown): x is ShapeKind => typeof x === 'string' && (SHAPES as string[]).includes(x);
const num = (x: number, d = 1) => {
  const s = (Math.abs(x) < 1e-9 ? 0 : x).toFixed(d);
  return s.replace('-', '−');
};

const initial = (p: PulseOverlapProps): State => ({
  shapeA: p.shapeA ?? 'tri',
  ampA: cAmp(p.ampA ?? 2),
  shapeB: p.shapeB ?? 'tri',
  ampB: cAmp(p.ampB ?? 2),
  v: p.v === 2 ? 2 : 1,
  t: cT(p.t ?? 0),
  P: cP(p.P ?? 10),
  separate: p.separate ?? true,
  beads: p.beads ?? false,
  graph: p.graph ?? false,
  energy: p.energy ?? false,
  beams: p.beams ?? false,
  laser1: true,
  laser2: true,
  playing: false,
});

const pulsesOf = (s: State): [Pulse, Pulse] => pair({ shapeA: s.shapeA, ampA: s.ampA, shapeB: s.shapeB, ampB: s.ampB, v: s.v, L });

/** the two laser beams of the comparison panel (world: x 0 … 24, y −4 … 4) */
const BEAM_W = 24;
const BEAMS: [Beam, Beam] = [
  { x0: 0, y0: -2.5, angle: Math.atan(2.5 / 12) },
  { x0: 0, y0: 2.5, angle: -Math.atan(2.5 / 12) },
];

interface Layout {
  f: RopeFrame;
  sq: number;
  yHalf: number;
  /** top of the lower panel [px] */
  panelTop: number;
  panelH: number;
}

function layout(w: number, h: number, s: State): Layout {
  const yHalf = Math.max(3.5, Math.abs(s.ampA) + Math.abs(s.ampB) + 1);
  const top = 46;
  const panel = s.graph || s.beams;
  const panelH = panel ? Math.min(w * 0.36, h * 0.42) : 0;
  const ropeAvail = h - top - 26 - panelH - (panel ? 8 : 4);
  const sq = Math.max(4, Math.min((w - 28) / (X1 - X0), ropeAvail / (2 * yHalf)));
  const width = (X1 - X0) * sq;
  const f = squareFrame({ left: (w - width) / 2, top, width, height: 2 * yHalf * sq }, X0, X1, yHalf);
  return { f, sq, yHalf, panelTop: top + f.height + 26, panelH };
}

/** a nominal width/height ratio, so the stage has room for the rope and the panel */
function aspectOf(s: State) {
  const w = 640;
  const yHalf = Math.max(3.5, Math.abs(s.ampA) + Math.abs(s.ampB) + 1);
  const sq = (w - 28) / (X1 - X0);
  const panel = s.graph || s.beams;
  const h = 46 + 2 * yHalf * sq + 26 + (panel ? w * 0.36 + 8 : 4);
  return w / h;
}

function overlapWord(a: Pulse, b: Pulse, t: number): string {
  const m = meeting(a, b);
  const f = overlapFraction(a, b, t);
  if (t < m.touch - 1e-9) return 'לפני המפגש';
  if (t > m.apart + 1e-9) return 'אחרי המפגש';
  if (Math.abs(f - 1) < 1e-6) return 'חפיפה מלאה';
  if (Math.abs(f - 0.5) < 1e-6) return 'חצי חפיפה';
  if (f < 1e-9) return 'נוגעים';
  return 'חפיפה חלקית';
}

function drawBeams(ctx: CanvasRenderingContext2D, p: Palette, s: State, box: { x: number; y: number; w: number; h: number }) {
  const sx = (x: number) => box.x + 40 + (x / BEAM_W) * (box.w - 80);
  const sy = (y: number) => box.y + box.h / 2 - (y / 4.4) * (box.h / 2);
  ctx.save();
  ctx.fillStyle = withAlpha(p.ink, 0.07);
  ctx.fillRect(box.x + 8, box.y, box.w - 16, box.h);
  ctx.restore();
  label(ctx, p, 'מלמעלה: שני לייזרים בחדר עם עשן', box.x + 16, box.y + 14, { color: p.ink2, size: 12, weight: 600, align: 'left' });
  // the screen
  ctx.save();
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(sx(BEAM_W), sy(3.8));
  ctx.lineTo(sx(BEAM_W), sy(-3.8));
  ctx.stroke();
  ctx.restore();
  label(ctx, p, 'מסך', sx(BEAM_W) - 8, sy(-3.8) + 12, { color: p.ink2, size: 12, weight: 600, align: 'right' });
  const on = [s.laser1, s.laser2];
  const colors = [p.ray, p.rayRefl];
  BEAMS.forEach((b, i) => {
    // the laser body
    const y0 = sy(b.y0);
    ctx.save();
    ctx.fillStyle = p.ink2;
    ctx.fillRect(sx(0) - 30, y0 - 6, 30, 12);
    ctx.restore();
    label(ctx, p, `לייזר ${i + 1}${on[i] ? '' : ' (כבוי)'}`, sx(0) - 30, y0 + (b.y0 < 0 ? 18 : -18), { color: p.ink2, size: 12, weight: 700, align: 'left' });
    if (!on[i]) return;
    const x1 = BEAM_W;
    ctx.save();
    ctx.strokeStyle = withAlpha(colors[i], 0.35);
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx(0), sy(b.y0));
    ctx.lineTo(sx(x1), sy(beamAt(b, x1)));
    ctx.stroke();
    ctx.strokeStyle = colors[i];
    ctx.lineWidth = 2;
    ctx.stroke();
    // the spot on the screen
    ctx.fillStyle = colors[i];
    ctx.beginPath();
    ctx.arc(sx(x1), sy(beamAt(b, x1)), 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    label(ctx, p, `${i + 1}`, sx(x1) - 16, sy(beamAt(b, x1)), { color: colors[i], size: 13, weight: 800 }, false);
  });
}

export default function PulseOverlap(props: PulseOverlapProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef<'P' | 'time' | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const next: State = {
            ...prev,
            shapeA: isShape(st.shapeA) ? st.shapeA : prev.shapeA,
            shapeB: isShape(st.shapeB) ? st.shapeB : prev.shapeB,
            ampA: typeof st.ampA === 'number' ? cAmp(st.ampA) : prev.ampA,
            ampB: typeof st.ampB === 'number' ? cAmp(st.ampB) : prev.ampB,
            t: typeof st.t === 'number' ? cT(st.t) : prev.t,
            P: typeof st.P === 'number' ? cP(st.P) : prev.P,
            separate: typeof st.separate === 'boolean' ? st.separate : prev.separate,
            beads: typeof st.beads === 'boolean' ? st.beads : prev.beads,
            graph: typeof st.graph === 'boolean' ? st.graph : prev.graph,
            energy: typeof st.energy === 'boolean' ? st.energy : prev.energy,
            beams: typeof st.beams === 'boolean' ? st.beams : prev.beams,
            laser1: typeof st.laser1 === 'boolean' ? st.laser1 : prev.laser1,
            laser2: typeof st.laser2 === 'boolean' ? st.laser2 : prev.laser2,
            playing: false,
          };
          if (st.play === true && motionAllowed()) return { ...next, t: typeof st.t === 'number' ? next.t : 0, playing: true };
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

  const [a, b] = pulsesOf(s);
  const m = meeting(a, b);
  const ext = extremes([a, b], s.t, 0, L);
  const yA = displacement(a, s.P, s.t);
  const yB = displacement(b, s.P, s.t);
  const yP = yA + yB;
  const vP = superposeVelocity([a, b], s.P, s.t);
  const node = s.ampA !== 0 && s.ampB !== 0 && isNode([a, b], s.P, 0, T_MAX);
  const meeting_ = s.t > m.touch + 1e-6 && s.t < m.apart - 1e-6;
  const flat = meeting_ && ext.max < 1e-6 && ext.min > -1e-6;
  const energy = energyParts([a, b], s.t, 0, L);
  const eTotal = energy.kinetic + energy.potential;

  // tasks
  useEffect(() => {
    if (s.playing) return;
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (Math.abs(s.t - m.half) < 0.06 && s.ampA !== 0 && s.ampB !== 0) mark('half');
    if (Math.abs(s.t - m.full) < 0.06 && s.ampA * s.ampB > 0) mark('double');
    if (flat) {
      mark('flat');
      if (s.beads) mark('moving');
    }
    if (node && s.graph) mark('node');
    if (s.t >= m.apart + 0.5) mark('after');
  }, [s.t, s.playing, s.beads, s.graph, s.P, s.ampA, s.ampB, s.shapeA, s.shapeB, props.id, props.tasks]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const { f, sq, yHalf, panelTop, panelH } = layout(w, h, s);
    const pulses = [a, b];

    // top band: the clock and a legend, on the left (the top-right corner holds the buttons)
    label(ctx, p, `t = ${num(s.t)} s`, 14, 16, { color: p.ink, size: 15, weight: 800, align: 'left' }, false);
    label(ctx, p, `כל משבצת ${ltr('1 cm')}, ${ltr(`v = ${s.v} cm/s`)}`, 112, 16, { color: p.ink3, size: 12, weight: 600, align: 'left' });
    label(ctx, p, s.separate ? 'קו מלא: החבל (הסכום). מקווקו: כל פולס כאילו היה לבד.' : 'קו מלא: החבל.', 14, 35, { color: p.ink2, size: 12, weight: 600, align: 'left' });

    grid(ctx, p, f, 1);
    // x numbers under the grid
    for (let x = 0; x <= L; x += 2) {
      const [px] = toPx(f, x, 0);
      label(ctx, p, `${x}`, px, f.top + f.height + 10, { color: p.ink3, size: 11, weight: 500 }, false);
    }
    label(ctx, p, 'x (cm)', f.left + f.width - 4, f.top + f.height + 21, { color: p.ink3, size: 11, weight: 600, align: 'right' }, false);

    // the marked particle's vertical guide
    const [pxP] = toPx(f, s.P, 0);
    ctx.save();
    ctx.strokeStyle = withAlpha(p.accent, 0.55);
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pxP, f.top + 4);
    ctx.lineTo(pxP, f.top + f.height - 4);
    ctx.stroke();
    ctx.restore();

    // the separate pulses, dashed
    const colA = p.ray;
    const colB = p.rayRefl;
    if (s.separate) {
      rope(ctx, p, f, snapshot([a], s.t, X0, X1), { color: colA, width: 2.2, dash: [7, 5] });
      rope(ctx, p, f, snapshot([b], s.t, X0, X1), { color: colB, width: 2.2, dash: [3, 4] });
    }
    // the rope: the sum
    rope(ctx, p, f, snapshot(pulses, s.t, X0, X1), { color: p.ink, width: 3.2 });

    // travel arrows: A above the grid's middle line, B below, each over its own pulse
    const [a0, a1] = [2 + s.v * s.t, 6 + s.v * s.t];
    const [b0, b1] = [L - 6 - s.v * s.t, L - 2 - s.v * s.t];
    if (s.ampA !== 0 && a0 < X1) travelArrow(ctx, p, f, Math.min((a0 + a1) / 2 - 1, X1 - 2.2), yHalf - 0.75, 1, 2, 'A');
    if (s.ampB !== 0 && b1 > X0) travelArrow(ctx, p, f, Math.max((b0 + b1) / 2 + 1, X0 + 2.2), -yHalf + 0.55, -1, 2, 'B');

    // beads and their velocities
    if (s.beads) {
      const xs = Array.from({ length: 2 * L + 1 }, (_, i) => i / 2);
      beads(ctx, p, f, xs, (x) => superpose(pulses, x, s.t), [s.P]);
      for (const x of xs) {
        const vy = superposeVelocity(pulses, x, s.t);
        if (Math.abs(vy) > 1e-9 || Math.abs(x - s.P) < 1e-9) velocityArrow(ctx, p, f, x, superpose(pulses, x, s.t), vy, sq * 0.6);
      }
    } else {
      beads(ctx, p, f, [s.P], (x) => superpose(pulses, x, s.t), [s.P]);
    }
    const [, pyP] = toPx(f, s.P, yP);
    const leftSide = s.P > 15;
    label(ctx, p, 'P', pxP + (leftSide ? -12 : 12), pyP + (yP >= 0 ? -14 : 14), { color: p.accent, size: 14, weight: 800 }, false);

    if (s.beams) {
      drawBeams(ctx, p, s, { x: 0, y: panelTop, w, h: panelH });
      return;
    }
    if (!s.graph) return;

    // the displacement–time graph of P
    const outer = { x: 0, y: panelTop, w, h: panelH };
    const plot = makePlot(
      insetBox(outer, { l: 52, r: 22, t: 22, b: 38 }),
      { min: 0, max: T_MAX, label: 'הזמן t (s)', ticks: [0, 2, 4, 6, 8, 10, 12] },
      { min: -Math.ceil(yHalf - 0.5), max: Math.ceil(yHalf - 0.5), label: 'y (cm)' },
    );
    drawAxes(ctx, plot, p, { grid: true });
    label(ctx, p, `גרף העתק־זמן של P (${ltr(`x = ${num(s.P)} cm`)})`, plot.box.x + 6, panelTop + 9, { color: p.ink2, size: 12, weight: 700, align: 'left' });
    const line = (pts: readonly (readonly [number, number])[], color: string, width: number, dash: number[] = []) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([t, y], i) => (i ? ctx.lineTo(plot.px(t), plot.py(y)) : ctx.moveTo(plot.px(t), plot.py(y))));
      ctx.stroke();
      ctx.restore();
    };
    if (s.separate) {
      line(sumHistory([a], s.P, 0, T_MAX), colA, 1.8, [7, 5]);
      line(sumHistory([b], s.P, 0, T_MAX), colB, 1.8, [3, 4]);
    }
    line(sumHistory(pulses, s.P, 0, T_MAX), p.ink, 2.6);
    // now
    ctx.save();
    ctx.strokeStyle = withAlpha(p.accent, 0.7);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(plot.px(s.t), plot.box.y);
    ctx.lineTo(plot.px(s.t), plot.box.y + plot.box.h);
    ctx.stroke();
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.arc(plot.px(s.t), plot.py(yP), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (node) label(ctx, p, 'P לא זזה: נקודת צומת', plot.box.x + plot.box.w - 6, plot.py(0) - 12, { color: p.accent, size: 12, weight: 800, align: 'right' });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  const set = (patch: Partial<State>, msg?: string) => {
    cancelAnimationFrame(raf.current);
    setS((prev) => ({ ...prev, ...patch, playing: patch.playing ?? false }));
    if (msg) setLive(msg);
  };

  const describeNow = (n: State) => {
    const [na, nb] = pulsesOf(n);
    const e = extremes([na, nb], n.t, 0, L);
    return `t = ${num(n.t)} s, ${overlapWord(na, nb, n.t)}. הגובה הגדול ביותר של החבל ${num(e.max)} ס"מ, הנמוך ביותר ${num(e.min)} ס"מ.`;
  };

  const setT = (t: number) => {
    const next = { ...s, t: cT(t), playing: false };
    set({ t: next.t }, describeNow(next));
  };

  const togglePlay = () => {
    if (!motionAllowed()) return setT(s.t + STEP >= T_MAX + 1e-9 ? 0 : s.t + STEP);
    if (s.playing) return set({ playing: false }, 'נעצר.');
    set({ playing: true, t: s.t >= T_MAX - 1e-6 ? 0 : s.t }, 'הפולסים נעים.');
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const rect = c.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const lay = layout(v.w, v.h, s);
    if (phase === 'down') {
      if (py >= lay.f.top - 10 && py <= lay.f.top + lay.f.height + 20) drag.current = 'P';
      else if (s.graph && !s.beams && py > lay.panelTop) drag.current = 'time';
      else return;
      c.setPointerCapture(e.pointerId);
    }
    if (!drag.current) return;
    if (phase === 'up') {
      const was = drag.current;
      drag.current = null;
      setLive(was === 'P' ? `P ב־x = ${num(s.P)} ס"מ, בהעתק ${num(yP)} ס"מ.` : describeNow(s));
      return;
    }
    if (drag.current === 'P') {
      const [x] = fromPx(lay.f, px, py);
      setS((prev) => ({ ...prev, P: cP(x), playing: false }));
    } else {
      const box = insetBox({ x: 0, y: lay.panelTop, w: v.w, h: lay.panelH }, { l: 52, r: 22, t: 22, b: 38 });
      const t = ((px - box.x) / box.w) * T_MAX;
      setS((prev) => ({ ...prev, t: cT(Math.round(t * 10) / 10), playing: false }));
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' && e.shiftKey) set({ P: cP(s.P + 0.5) }, `P ב־x = ${num(s.P + 0.5)} ס"מ.`);
    else if (e.key === 'ArrowLeft' && e.shiftKey) set({ P: cP(s.P - 0.5) }, `P ב־x = ${num(s.P - 0.5)} ס"מ.`);
    else if (e.key === 'ArrowRight') setT(Math.round((s.t + STEP) * 2) / 2);
    else if (e.key === 'ArrowLeft') setT(Math.round((s.t - STEP) * 2) / 2);
    else if (e.key === 'Home') setT(0);
    else if (e.key === 'End') setT(T_MAX);
    else if (e.key === ' ' || e.key === 'Enter') togglePlay();
    else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const shapePicker = (which: 'A' | 'B') => (
    <div class="group" role="group" aria-label={`הצורה של פולס ${which}`}>
      <span>פולס {which}:</span>
      {SHAPES.map((k) => (
        <Toggle
          key={k}
          label={SHAPE_HE[k]}
          on={(which === 'A' ? s.shapeA : s.shapeB) === k}
          onChange={() => set(which === 'A' ? { shapeA: k } : { shapeB: k }, `פולס ${which}: ${SHAPE_HE[k]}.`)}
        />
      ))}
    </div>
  );

  const pct = (x: number) => (eTotal > 1e-9 ? `${Math.round((100 * x) / eTotal)}%` : '–');
  const jump = (label_: string, t: number) => (
    <button type="button" class="toggle" onClick={() => setT(t)}>
      {label_}, <bdi dir="ltr">t = {num(t)} s</bdi>
    </button>
  );

  return (
    <SimShell
      fig={props.id}
      label={`חבל על רשת משבצות של סנטימטר. פולס A, ${SHAPE_HE[s.shapeA]} בגובה ${s.ampA} משבצות, נע ימינה; פולס B, ${SHAPE_HE[s.shapeB]} בגובה ${s.ampB} משבצות, נע שמאלה. ${describeNow(s)} הנקודה P ב־x = ${num(s.P)} ס"מ, בהעתק ${num(yP)} ס"מ ובמהירות ${num(vP)} ס"מ לשנייה${node ? ', והיא נקודת צומת' : ''}.${
        s.beams ? ` למטה שני לייזרים שאלומותיהם נחתכות: לייזר 1 ${s.laser1 ? 'דולק' : 'כבוי'}, לייזר 2 ${s.laser2 ? 'דולק' : 'כבוי'}.` : ''
      }`}
      canvasRef={canvasRef}
      aspect={aspectOf(s)}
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
            <b class="q">t = {num(s.t)} s</b> · {overlapWord(a, b, s.t)}
          </span>
          <span>
            הגובה הגדול ביותר: <b class="q">{num(ext.max)} cm</b>, הנמוך ביותר: <b class="q">{num(ext.min)} cm</b>
          </span>
          <span>
            ב־P (<bdi dir="ltr">x = {num(s.P)} cm</bdi>): <b class="q"><bdi dir="ltr">y<sub>A</sub> = {num(yA)}, y<sub>B</sub> = {num(yB)}, y = {num(yP)} cm</bdi></b>
          </span>
          <span>
            מהירות P: <b class="q"><bdi dir="ltr">v<sub>y</sub> = {num(vP)} cm/s</bdi></b>
            {' '}(<bdi dir="ltr">A: {num(particleVelocity(a, s.P, s.t))}, B: {num(particleVelocity(b, s.P, s.t))}</bdi>)
          </span>
          {s.energy && (
            <span>
              האנרגיה של החבל: <b class="q">תנועה {pct(energy.kinetic)}</b>, <b class="q">מתיחה {pct(energy.potential)}</b> (הסכום לא משתנה)
            </span>
          )}
          {s.beams && (
            <span>
              הכתם של לייזר 1 על המסך: <b class="q">{s.laser1 ? <bdi dir="ltr">y = {num(beamAt(BEAMS[0], BEAM_W))} cm</bdi> : 'כבוי'}</b>, של לייזר 2:{' '}
              <b class="q">{s.laser2 ? <bdi dir="ltr">y = {num(beamAt(BEAMS[1], BEAM_W))} cm</bdi> : 'כבוי'}</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="הזמן">
            <Toggle label={s.playing ? 'עצירה' : 'הפעלה'} on={s.playing} onChange={togglePlay} />
            <button type="button" class="toggle" onClick={() => setT(s.t + STEP)}>
              צעד של <bdi dir="ltr">0.5 s</bdi>
            </button>
            {jump('מגע', m.touch)}
            {jump('חצי חפיפה', m.half)}
            {jump('חפיפה מלאה', m.full)}
            {jump('אחרי', m.apart + 1)}
          </div>
          <Slider label="הזמן" min={0} max={T_MAX} step={0.1} value={s.t} format={(v) => `t = ${num(v)} s`} onChange={(v) => setT(v)} />
          {shapePicker('A')}
          <Slider label="הגובה של A (משבצות; שלילי: הפוך)" min={-AMP_MAX} max={AMP_MAX} step={1} value={s.ampA} format={(v) => `${num(v, 0)} cm`} onChange={(v) => set({ ampA: cAmp(v) })} />
          {shapePicker('B')}
          <Slider label="הגובה של B (משבצות; שלילי: הפוך)" min={-AMP_MAX} max={AMP_MAX} step={1} value={s.ampB} format={(v) => `${num(v, 0)} cm`} onChange={(v) => set({ ampB: cAmp(v) })} />
          <Slider label="המקום של P" min={0} max={L} step={0.5} value={s.P} format={(v) => `x = ${num(v)} cm`} onChange={(v) => set({ P: cP(v) })} />
          <div class="group" role="group" aria-label="מה מוצג">
            <Toggle label="כל פולס לבד (מקווקו)" on={s.separate} onChange={(v) => set({ separate: v })} />
            <Toggle label="חרוזים ומהירויות" on={s.beads} onChange={(v) => set({ beads: v })} />
            <Toggle label="גרף העתק־זמן של P" on={s.graph} onChange={(v) => set({ graph: v, beams: v ? false : s.beams })} />
            <Toggle label="אנרגיה" on={s.energy} onChange={(v) => set({ energy: v })} />
            <Toggle label="אלומות אור נחתכות" on={s.beams} onChange={(v) => set({ beams: v, graph: v ? false : s.graph })} />
          </div>
          {s.beams && (
            <div class="group" role="group" aria-label="הלייזרים">
              <Toggle label="לייזר 1" on={s.laser1} onChange={(v) => set({ laser1: v }, `לייזר 1 ${v ? 'דולק' : 'כבוי'}.`)} />
              <Toggle
                label="לייזר 2"
                on={s.laser2}
                onChange={(v) => {
                  set({ laser2: v }, `לייזר 2 ${v ? 'דולק' : 'כבוי'}. הכתם של לייזר 1 לא זז.`);
                  if (v && props.tasks?.includes('beam')) markTask(`${props.id}:beam`);
                }}
              />
            </div>
          )}
          <p class="hint">
            גררו על החבל כדי להזיז את הנקודה P, ועל הגרף כדי לשנות את הזמן. במקלדת: חץ ימינה ושמאלה מקדמים ומחזירים את הזמן בחצי שנייה, Shift עם החצים מזיז את P, Home ו־End קופצים להתחלה ולסוף, רווח או Enter מפעילים ועוצרים. כשהתנועה מופחתת, "הפעלה" מתקדמת בצעדים.
          </p>
        </>
      }
    />
  );
}

