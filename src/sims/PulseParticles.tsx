/**
 * The particles of the medium while a pulse passes (lesson 6.1), on a squared grid of 1 cm squares.
 *
 * Three modes:
 *  - 'transverse': a rope with a bead every centimetre. A pulse (a triangle with a steep front, a symmetric
 *    triangle, or a trapezoid with a flat top) moves right at 2 cm/s. Arrows on the beads show their velocity
 *    (only up or down; a ring marks a bead that is displaced but at rest). The marked bead can be dragged to any
 *    centimetre; its "trail" is the stretch of its vertical line it has covered so far. With `energy` the sloped
 *    parts of the rope are shaded, and a band under the rope shows the kinetic (solid) and elastic (striped)
 *    energy per unit length of every straight piece, with the share of the pulse's energy already past the
 *    marked bead.
 *  - 'longitudinal': a spring drawn as coils every half centimetre; the same shapes (half as high) are now the
 *    displacement of each coil ALONG the spring. The compression and the rarefaction are labelled, arrows show
 *    the coils' velocities (forward or back), and the marked coil's rest position stays drawn. With `graph` a
 *    second grid shows that displacement against the rest position, drawn like a transverse pulse.
 *  - 'gap': the rope ends at 10 cm on a ring (a free end), 2 cm of vacuum, and a second rope from 12 cm. The
 *    pulse cannot cross; with `lamp` a light pulse crosses the same vacuum (preview of chapter 10: what
 *    oscillates in light is an electric field, across the direction of travel).
 *
 * Time: a slider, play/pause (real time) and a step of 0.5 s; dragging the rope sideways moves the pulse
 * (changes t). Keyboard: ←/→ move the marked bead, ↑/↓ change t by 0.5 s, Home/End, space plays. With reduced
 * motion "play" steps instead. Physics from physics/pulse and physics/pulse-energy. Steps drive it with
 * { mode, shape, t, marked, arrows, trail, energy, graph, lamp, play }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { lightTime } from '~/physics/light-basics';
import { displacement, occupies, particleVelocity, passesPoint, pulse, reflected, scaled, shape, snapshot, type Pulse, type Shape } from '~/physics/pulse';
import { densityRegions, energyPieces, energyRegions, fractionPast, particlePhases, rangeSoFar, type Motion } from '~/physics/pulse-energy';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { beads, freeEnd, fromPx, grid, rope, squareFrame, toPx, travelArrow, velocityArrow, type RopeFrame } from './core/rope';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

/** the medium runs from 0 to L cm; the pulse moves at V cm/s */
const L = 20;
const V = 2;
const T_MAX = 10;
const STEP = 0.5;
/** gap mode: the first rope ends at CUT, the second starts at CUT + GAP */
const CUT = 10;
const GAP = 2;

export type Mode = 'transverse' | 'longitudinal' | 'gap';
export type ShapeKey = 'ramp' | 'triangle' | 'trapezoid';

const SHAPES: Record<ShapeKey, Shape> = {
  ramp: shape([[0, 0], [4, 2], [6, 0]]),
  triangle: shape([[0, 0], [2, 2], [4, 0]]),
  trapezoid: shape([[0, 0], [2, 2], [4, 2], [6, 0]]),
};
const SHAPE_NAME: Record<ShapeKey, string> = { ramp: 'חזית תלולה', triangle: 'משולש שווה־שוקיים', trapezoid: 'טרפז' };

const TASK_LABEL: Record<string, string> = {
  up: 'הביאו את החלקיק המסומן לרגע שבו הוא עולה. על איזה צד של הפולס הוא נמצא?',
  down: 'עכשיו לרגע שבו הוא יורד. מהר יותר או לאט יותר מאשר בעלייה?',
  home: 'הפעילו את "המסלול של החלקיק" והריצו עד שהפולס עובר אותו כולו. איפה החלקיק בסוף?',
  forward: 'בקפיץ: מצאו רגע שבו הסליל המסומן נע קדימה, בכיוון ההתקדמות. באיזה אזור הוא נמצא?',
  back: 'ורגע שבו הוא נע אחורה. באיזה אזור הוא עכשיו?',
  held: 'בחרו פולס טרפז ומצאו רגע שבו החלקיק המסומן מוסט אבל לא זז. כמה אנרגיה יש סביבו?',
  past: 'הריצו עד שכל האנרגיה עברה את החלקיק המסומן. איפה הוא עכשיו?',
  gap: 'הריצו עד שהפולס מגיע לקצה של החבל הראשון. מה קורה בחבל השני?',
  lamp: 'הדליקו את המנורה. מה עובר דרך הריק?',
};

export interface PulseParticlesProps {
  id: string;
  mode?: Mode;
  shape?: ShapeKey;
  t?: number;
  marked?: number;
  arrows?: boolean;
  trail?: boolean;
  energy?: boolean;
  graph?: boolean;
  lamp?: boolean;
  /** show buttons to switch between a rope and a spring */
  switchable?: boolean;
  tasks?: string[];
}

interface State {
  mode: Mode;
  shape: ShapeKey;
  t: number;
  marked: number;
  arrows: boolean;
  trail: boolean;
  energy: boolean;
  graph: boolean;
  lamp: boolean;
  playing: boolean;
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const cT = (t: number) => clamp(Math.round(t * 100) / 100, 0, T_MAX);
const cM = (m: Mode, x: number) => {
  const k = clamp(Math.round(x), 1, L - 1);
  // in gap mode there are no beads in the vacuum
  if (m === 'gap' && k > CUT && k < CUT + GAP) return CUT;
  return k;
};
const isMode = (x: unknown): x is Mode => x === 'transverse' || x === 'longitudinal' || x === 'gap';
const isShape = (x: unknown): x is ShapeKey => x === 'ramp' || x === 'triangle' || x === 'trapezoid';
/** a number with a real minus sign, no "−0" */
const num = (x: number, d = 1) => {
  const r = Math.abs(x) < 0.5 * 10 ** -d ? 0 : x;
  return r.toFixed(d).replace('-', '−');
};

const initial = (p: PulseParticlesProps): State => {
  const mode = p.mode ?? 'transverse';
  return {
    mode,
    shape: p.shape ?? 'ramp',
    t: cT(p.t ?? 0),
    marked: cM(mode, p.marked ?? 12),
    arrows: p.arrows ?? false,
    trail: p.trail ?? false,
    energy: p.energy ?? false,
    graph: p.graph ?? false,
    lamp: p.lamp ?? false,
    playing: false,
  };
};

/** the pulse: starts on [0, length] at t = 0; on a spring the coils are displaced half as much */
const pulseOf = (s: State): Pulse => pulse(s.mode === 'longitudinal' ? scaled(SHAPES[s.shape], 0.5) : SHAPES[s.shape], 0, V, 1);
/** the pulses that make up the medium (gap mode adds the reflection from the ring at CUT) */
const partsOf = (s: State): Pulse[] => {
  const p = pulseOf(s);
  return s.mode === 'gap' ? [p, reflected(p, CUT, 1)] : [p];
};
/** whether the point x carries the pulse (gap mode: the second rope never does) */
const onFirst = (s: State, x: number) => s.mode !== 'gap' || x <= CUT + 1e-9;
const yAt = (s: State, x: number) => (onFirst(s, x) ? partsOf(s).reduce((a, q) => a + displacement(q, x, s.t), 0) : 0);
const vAt = (s: State, x: number) => (onFirst(s, x) ? partsOf(s).reduce((a, q) => a + particleVelocity(q, x, s.t), 0) : 0);

/** the marked particle's motion now: from its history (single pulse) or from the sum (gap mode) */
function motionNow(s: State): Motion {
  if (s.mode === 'gap') {
    const v = vAt(s, s.marked);
    if (Math.abs(v) > 1e-9) return v > 0 ? 'up' : 'down';
    return Math.abs(yAt(s, s.marked)) > 1e-9 ? 'held' : 'rest';
  }
  const ph = particlePhases(pulseOf(s), s.marked, -1, T_MAX + 1).find((q) => q.from <= s.t + 1e-9 && s.t + 1e-9 < q.to);
  return ph?.motion ?? 'rest';
}
/** the marked particle sits exactly on a corner of the pulse: its velocity changes there at once */
const atCorner = (s: State) =>
  s.mode !== 'gap' &&
  pulseOf(s).shape.vertices.some(([u]) => Math.abs(s.marked - u - V * s.t) < 1e-9) &&
  Math.abs(s.marked - V * s.t) > 1e-9 &&
  Math.abs(s.marked - V * s.t - pulseOf(s).shape.vertices[pulseOf(s).shape.vertices.length - 1][0]) > 1e-9;

const MOTION_HE: Record<Mode, Record<Motion, string>> = {
  transverse: { rest: 'במנוחה, במקום שלו', up: 'עולה', down: 'יורד', held: 'מוסט אבל לא זז' },
  gap: { rest: 'במנוחה, במקום שלו', up: 'עולה', down: 'יורד', held: 'מוסט אבל לא זז' },
  longitudinal: { rest: 'במנוחה, במקום שלו', up: 'נע קדימה', down: 'נע אחורה', held: 'מוסט אבל לא זז' },
};

export default function PulseParticles(props: PulseParticlesProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef<{ kind: 'bead' } | { kind: 'pulse'; x: number; t: number } | null>(null);
  const frames = useRef<{ main: RopeFrame | null }>({ main: null });
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const mode = isMode(st.mode) ? st.mode : prev.mode;
          const next: State = {
            ...prev,
            mode,
            shape: isShape(st.shape) ? st.shape : prev.shape,
            t: typeof st.t === 'number' ? cT(st.t) : prev.t,
            marked: cM(mode, typeof st.marked === 'number' ? st.marked : prev.marked),
            arrows: typeof st.arrows === 'boolean' ? st.arrows : prev.arrows,
            trail: typeof st.trail === 'boolean' ? st.trail : prev.trail,
            energy: typeof st.energy === 'boolean' ? st.energy : prev.energy,
            graph: typeof st.graph === 'boolean' ? st.graph : prev.graph,
            lamp: typeof st.lamp === 'boolean' ? st.lamp : prev.lamp,
            playing: false,
          };
          if (st.play === true && motionAllowed()) return { ...next, t: 0, playing: true };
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

  const motion = motionNow(s);
  const P = pulseOf(s);
  const pass = passesPoint(P, s.marked);
  const past = s.mode === 'gap' ? 0 : fractionPast(P, s.marked, s.t);
  const reachCut = passesPoint(P, CUT).arrives;

  // tasks
  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.mode === 'transverse' && motion === 'up') mark('up');
    if (s.mode === 'transverse' && motion === 'down') mark('down');
    if (s.mode !== 'gap' && s.trail && s.t >= pass.leaves - 1e-9) mark('home');
    if (s.mode === 'longitudinal' && motion === 'up') mark('forward');
    if (s.mode === 'longitudinal' && motion === 'down') mark('back');
    if (s.mode === 'transverse' && s.shape === 'trapezoid' && motion === 'held') mark('held');
    if (s.mode !== 'gap' && s.energy && past > 0.999) mark('past');
    if (s.mode === 'gap' && s.t >= reachCut) mark('gap');
    if (s.mode === 'gap' && s.lamp) mark('lamp');
  }, [s, motion, past, pass.leaves, reachCut, props.id, props.tasks]);

  const lower = (s.mode === 'transverse' && s.energy) || (s.mode === 'longitudinal' && s.graph) || s.mode === 'gap';

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const pad = 14;
    const top = 30;
    const mainH = lower ? (h - top - 8) * (s.mode === 'gap' ? 0.62 : 0.56) : h - top - 10;
    const f = squareFrame({ left: pad, top, width: w - 2 * pad, height: mainH }, -0.5, L + 0.5, s.mode === 'longitudinal' ? 2.4 : 3);
    frames.current.main = f;
    const bandTop = f.top + f.height + 8;
    const band: RopeFrame = { left: f.left, width: f.width, x0: f.x0, x1: f.x1, top: bandTop, height: Math.max(40, h - bandTop - 8), y0: 0, y1: 1 };

    // header, top left (the top-right corner belongs to the reset and fullscreen buttons)
    label(ctx, p, 'כל משבצת: 1 ס"מ על 1 ס"מ', pad, 14, { color: p.ink2, size: 12, weight: 600, align: 'left' });
    label(ctx, p, `t = ${num(s.t, 2)} s`, pad + 172, 14, { color: p.ink, size: 13, weight: 700, align: 'left' }, false);
    label(ctx, p, `v = ${V} cm/s`, pad + 252, 14, { color: p.ink2, size: 12, weight: 600, align: 'left' }, false);

    if (s.mode === 'gap') {
      // the vacuum: a box across both lanes
      const [gx1] = toPx(f, CUT, 0);
      const [gx2] = toPx(f, CUT + GAP, 0);
      ctx.save();
      ctx.fillStyle = withAlpha(p.ink3, 0.12);
      ctx.fillRect(gx1, f.top, gx2 - gx1, band.top + band.height - f.top);
      ctx.restore();
    }

    grid(ctx, p, f, 1);
    // ruler numbers under the main grid every 2 cm
    for (let x = 0; x <= L; x += 2) {
      const [px] = toPx(f, x, 0);
      label(ctx, p, `${x}`, px, f.top + f.height - 8, { color: p.ink3, size: 10, weight: 500 }, false);
    }

    const parts = partsOf(s);
    const pts = (a: number, b: number) => snapshot(parts, s.t, a, b);
    const [oa, ob] = occupies(P, s.t);
    const A = s.mode === 'longitudinal' ? 1 : 2;

    if (s.mode === 'transverse' || s.mode === 'gap') {
      // energy shading on the rope
      if (s.mode === 'transverse' && s.energy) {
        for (const [x1, x2] of energyRegions(P, s.t, 0, L)) {
          const [px1] = toPx(f, x1, 0);
          const [px2] = toPx(f, x2, 0);
          ctx.save();
          ctx.fillStyle = withAlpha(p.accent, 0.13);
          ctx.fillRect(px1, f.top, px2 - px1, f.height);
          ctx.restore();
        }
      }
      const end = s.mode === 'gap' ? CUT : L;
      rope(ctx, p, f, pts(0, end));
      if (s.mode === 'gap') {
        rope(ctx, p, f, [[CUT + GAP, 0], [L, 0]]);
        freeEnd(ctx, p, f, CUT, yAt(s, CUT));
        freeEnd(ctx, p, f, CUT + GAP, 0);
        const [gx] = toPx(f, CUT + GAP / 2, 0);
        label(ctx, p, 'ריק', gx, f.top + 14, { color: p.ink2, size: 12, weight: 700 });
      }
      const xs = Array.from({ length: L + 1 }, (_, i) => i).filter((x) => s.mode !== 'gap' || x <= CUT || x >= CUT + GAP);
      // trail of the marked bead: the part of its vertical line it has covered
      if (s.trail && s.mode !== 'gap') {
        const [lo, hi] = rangeSoFar(P, s.marked, s.t);
        const [px, pyl] = toPx(f, s.marked, lo);
        const [, pyh] = toPx(f, s.marked, hi);
        ctx.save();
        ctx.strokeStyle = withAlpha(p.accent, 0.7);
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px - 9, pyl);
        ctx.lineTo(px - 9, pyh);
        ctx.stroke();
        ctx.restore();
      }
      beads(ctx, p, f, xs, (x) => yAt(s, x), [s.marked]);
      if (s.arrows) {
        for (const x of xs) {
          const inside = s.mode === 'gap' ? Math.abs(yAt(s, x)) > 1e-9 : x > oa + 1e-9 && x < ob - 1e-9;
          if (!inside) continue;
          // the edges of the pulse are corners where the bead is just starting or stopping: no ring there
          const vy = vAt(s, x);
          const edge = Math.abs(yAt(s, x)) < 1e-9 && Math.abs(vy) < 1e-9;
          if (!edge) velocityArrow(ctx, p, f, x, yAt(s, x), vy, 11);
        }
      }
      // the marked bead's name, below the rope so it never sits on an arrow
      const [mx] = toPx(f, s.marked, 0);
      label(ctx, p, 'P', mx, toPx(f, 0, -0.75)[1], { color: p.accent, size: 13, weight: 800 }, false);
      // travel arrow above the pulse (while it is on the first rope and heading right)
      const back = s.mode === 'gap' && s.t > reachCut + (ob - oa) / V / 2;
      const cx = back ? 2 * CUT - (oa + ob) / 2 : (oa + ob) / 2;
      if (cx > 1 && cx < L - 1) travelArrow(ctx, p, f, cx - 1, A + 0.5, back ? -1 : 1, 2);
    } else {
      // the spring: coils every half centimetre at their displaced positions
      const ys = 1.1;
      // rest ticks under the spring, every centimetre
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.lineWidth = 1;
      for (let x = 0; x <= L; x++) {
        const [px, py] = toPx(f, x, -ys - 0.15);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, py + 5);
        ctx.stroke();
      }
      // the axis of the spring
      const [ax1, ay] = toPx(f, 0, 0);
      const [ax2] = toPx(f, L, 0);
      ctx.strokeStyle = withAlpha(p.ink, 0.5);
      ctx.beginPath();
      ctx.moveTo(ax1, ay);
      ctx.lineTo(ax2, ay);
      ctx.stroke();
      ctx.restore();
      for (let k = 0; k <= 2 * L; k++) {
        const xr = k / 2;
        const xc = xr + yAt(s, xr);
        const [px, py1] = toPx(f, xc, ys);
        const [, py2] = toPx(f, xc, -ys);
        const m = Math.abs(xr - s.marked) < 1e-9;
        ctx.save();
        ctx.strokeStyle = m ? p.accent : p.ink;
        ctx.lineWidth = m ? 4.5 : 1.8;
        ctx.beginPath();
        ctx.moveTo(px, py1);
        ctx.lineTo(px, py2);
        ctx.stroke();
        ctx.restore();
      }
      // the marked coil: its rest position stays drawn, with an arrow for its displacement
      const sM = yAt(s, s.marked);
      const [rx, ry1] = toPx(f, s.marked, ys + 0.2);
      const [, ry2] = toPx(f, s.marked, -ys - 0.2);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.accent, 0.75);
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(rx, ry1);
      ctx.lineTo(rx, ry2);
      ctx.stroke();
      ctx.restore();
      if (Math.abs(sM) > 0.05) {
        const [, ay2] = toPx(f, 0, -ys - 0.7);
        arrow(ctx, rx, ay2, toPx(f, s.marked + sM, 0)[0], ay2, { color: p.accent, width: 2, head: 8 });
      }
      label(ctx, p, 'P', rx, toPx(f, 0, -ys - 1.25)[1], { color: p.accent, size: 13, weight: 800 }, false);
      // trail: the stretch of the axis the marked coil has covered
      if (s.trail) {
        const [lo, hi] = rangeSoFar(P, s.marked, s.t);
        const [tx1, ty] = toPx(f, s.marked + lo, ys + 0.35);
        const [tx2] = toPx(f, s.marked + hi, 0);
        ctx.save();
        ctx.strokeStyle = withAlpha(p.accent, 0.7);
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx1, ty);
        ctx.lineTo(Math.max(tx2, tx1 + 0.5), ty);
        ctx.stroke();
        ctx.restore();
      }
      // velocity arrows, along the spring, above the coils at whole centimetres
      if (s.arrows) {
        for (let x = 0; x <= L; x++) {
          if (!(x > oa + 1e-9 && x < ob - 1e-9)) continue;
          const v = vAt(s, x);
          if (Math.abs(v) < 1e-9) continue;
          const xc = x + yAt(s, x);
          const [px, py] = toPx(f, xc, ys + 0.45);
          arrow(ctx, px, py, px + v * 11, py, { color: p.force, width: 2.4, head: 8 });
        }
      }
      // compression and rarefaction labels, over the actual coils
      for (const r of densityRegions(P, s.t, 0, L)) {
        const xa = r.x1 + yAt(s, r.x1);
        const xb = r.x2 + yAt(s, r.x2);
        const mid = (xa + xb) / 2;
        if (mid < 0.8 || mid > L - 0.8) continue;
        const [px, py] = toPx(f, mid, ys + 1.05);
        label(ctx, p, r.kind === 'compression' ? 'דחיסה' : 'מיהול', px, py, { color: p.ink, size: 12, weight: 700 });
      }
      // where the pulse is heading: an arrow just in front of it
      if (ob > 0 && ob + 2.3 < L) travelArrow(ctx, p, f, ob + 0.3, ys + 1.05, 1, 2);
    }

    if (!lower) return;

    if (s.mode === 'transverse') drawEnergyBand(ctx, p, band, s, P, past);
    else if (s.mode === 'longitudinal') drawGraphBand(ctx, p, band, s, pts(0, L));
    else drawLightBand(ctx, p, band, s);
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  const set = (patch: Partial<State>, msg?: string) => {
    setS((prev) => ({ ...prev, ...patch }));
    if (msg) setLive(msg);
  };
  const step = () => set({ t: cT(Math.floor((s.t + 1e-9) / STEP) * STEP + STEP), playing: false });
  const togglePlay = () => {
    if (!motionAllowed()) return step();
    if (s.playing) return set({ playing: false }, 'נעצר.');
    set({ playing: true, t: s.t >= T_MAX - 1e-9 ? 0 : s.t }, 'הפולס נע.');
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const f = frames.current.main;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!f) return;
    const rect = c.getBoundingClientRect();
    const [x, y] = fromPx(f, e.clientX - rect.left, e.clientY - rect.top);
    if (phase === 'down') {
      if (y < f.y0 || y > f.y1 || x < f.x0 || x > f.x1) return;
      const mx = s.marked + (s.mode === 'longitudinal' ? yAt(s, s.marked) : 0);
      drag.current = Math.abs(x - mx) < 0.7 ? { kind: 'bead' } : { kind: 'pulse', x, t: s.t };
      c.setPointerCapture(e.pointerId);
      setS((prev) => ({ ...prev, playing: false }));
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (phase === 'move') {
      if (d.kind === 'bead') setS((prev) => ({ ...prev, marked: cM(prev.mode, x) }));
      else setS((prev) => ({ ...prev, t: cT(d.t + (x - d.x) / V) }));
      return;
    }
    drag.current = null;
    setLive(describe(s));
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') set({ marked: cM(s.mode, s.marked + 1) }, `החלקיק המסומן ב־${cM(s.mode, s.marked + 1)} ס"מ.`);
    else if (e.key === 'ArrowLeft') set({ marked: cM(s.mode, s.marked - 1) }, `החלקיק המסומן ב־${cM(s.mode, s.marked - 1)} ס"מ.`);
    else if (e.key === 'ArrowUp') set({ t: cT(s.t + STEP), playing: false }, `t = ${num(cT(s.t + STEP), 2)} s`);
    else if (e.key === 'ArrowDown') set({ t: cT(s.t - STEP), playing: false }, `t = ${num(cT(s.t - STEP), 2)} s`);
    else if (e.key === 'Home') set({ t: 0, playing: false });
    else if (e.key === 'End') set({ t: T_MAX, playing: false });
    else if (e.key === ' ' || e.key === 'Enter') togglePlay();
    else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const yM = yAt(s, s.marked);
  const vM = vAt(s, s.marked);
  const [oa, ob] = occupies(P, s.t);
  const corner = atCorner(s);
  const along = s.mode === 'longitudinal';

  return (
    <SimShell
      fig={props.id}
      label={describe(s)}
      canvasRef={canvasRef}
      aspect={lower ? 1.45 : 2.1}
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
            <b class="q">t = {num(s.t, 2)} s</b>
          </span>
          {s.mode !== 'gap' && (
            <span>
              הפולס תופס את הקטע <bdi dir="ltr">{num(oa)} cm – {num(ob)} cm</bdi>
            </span>
          )}
          <span>
            החלקיק <b>P</b> (מקום מנוחה <bdi dir="ltr">x = {s.marked} cm</bdi>): {along ? 'העתק לאורך הקפיץ' : 'העתק'}{' '}
            <b class="q">{along ? `s = ${num(yM)} cm` : `y = ${num(yM)} cm`}</b>, מהירות{' '}
            <b class="q">{along ? 'v' : <>v<sub>y</sub></>} = {num(vM)} cm/s</b>
          </span>
          <span>
            <b>{corner ? 'בפינה של הפולס: כאן המהירות שלו משתנה בבת אחת' : MOTION_HE[s.mode][motion]}</b>
          </span>
          {s.mode === 'transverse' && s.energy && (
            <span>
              האנרגיה של הפולס שכבר עברה את <b>P</b>: <b class="q">{Math.round(past * 100)}%</b>
            </span>
          )}
          {s.mode === 'gap' && (
            <span>
              בחבל השני: <b>שום חלקיק לא זז</b>. {s.lamp && <>האור חוצה את <bdi dir="ltr">20 cm</bdi> ב־<bdi dir="ltr">{(lightTime(0.2) * 1e10).toFixed(1)}·10⁻¹⁰ s</bdi></>}
            </span>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="זמן">
            <Toggle label={s.playing ? 'עצירה' : 'הפעלה'} on={s.playing} onChange={togglePlay} />
            <button type="button" class="toggle" onClick={step}>
              צעד של <bdi dir="ltr">0.5 s</bdi>
            </button>
          </div>
          <Slider label="הזמן" min={0} max={T_MAX} step={0.1} value={s.t} format={(v) => `${num(v, 1)} s`} onChange={(v) => set({ t: cT(v), playing: false })} />
          {props.switchable && (
            <div class="group" role="group" aria-label="התווך">
              <Toggle label="חבל: פולס רוחב" on={s.mode === 'transverse'} onChange={() => set({ mode: 'transverse' }, 'חבל, פולס רוחב.')} />
              <Toggle label="קפיץ: פולס אורך" on={s.mode === 'longitudinal'} onChange={() => set({ mode: 'longitudinal' }, 'קפיץ, פולס אורך.')} />
            </div>
          )}
          {s.mode !== 'gap' && (
            <div class="group" role="group" aria-label="צורת הפולס">
              {(Object.keys(SHAPES) as ShapeKey[]).map((k) => (
                <Toggle key={k} label={SHAPE_NAME[k]} on={s.shape === k} onChange={() => set({ shape: k }, `פולס: ${SHAPE_NAME[k]}.`)} />
              ))}
            </div>
          )}
          <div class="group" role="group" aria-label="מה מראים">
            <Toggle label="חיצי מהירות" on={s.arrows} onChange={(v) => set({ arrows: v })} />
            {s.mode !== 'gap' && <Toggle label="המסלול של החלקיק" on={s.trail} onChange={(v) => set({ trail: v })} />}
            {s.mode === 'transverse' && <Toggle label="אנרגיה" on={s.energy} onChange={(v) => set({ energy: v })} />}
            {s.mode === 'longitudinal' && <Toggle label="גרף ההעתק" on={s.graph} onChange={(v) => set({ graph: v })} />}
            {s.mode === 'gap' && <Toggle label="מנורה" on={s.lamp} onChange={(v) => set({ lamp: v }, v ? 'המנורה דולקת.' : 'המנורה כבויה.')} />}
          </div>
          <p class="hint">
            גררו את החלקיק המסומן P לאורך התווך, או גררו כל מקום אחר באיור הצידה כדי להזיז את הפולס בזמן. במקלדת: חץ ימינה ושמאלה מזיזים את P, חץ למעלה ולמטה משנים את הזמן בחצי שנייה, רווח מפעיל ועוצר.
          </p>
        </>
      }
    />
  );
}

function describe(s: State): string {
  const P = pulseOf(s);
  const [oa, ob] = occupies(P, s.t);
  const m = motionNow(s);
  const y = yAt(s, s.marked);
  const where =
    s.mode === 'gap'
      ? `חבל שנגמר ב־10 סנטימטרים, ריק של 2 סנטימטרים וחבל שני. ${s.lamp ? 'המנורה דולקת והאור עובר דרך הריק. ' : ''}`
      : `${s.mode === 'longitudinal' ? 'קפיץ, פולס אורך' : 'חבל, פולס רוחב'} בצורת ${SHAPE_NAME[s.shape]}, נע ימינה במהירות 2 סנטימטרים לשנייה. הפולס בין ${num(oa)} ל־${num(ob)} סנטימטרים. `;
  return `${where}t = ${num(s.t, 2)} s. החלקיק המסומן במקום מנוחה ${s.marked} סנטימטרים, העתק ${num(y)} סנטימטרים, ${MOTION_HE[s.mode][m]}.`;
}

/** the energy per unit length of every straight piece: kinetic solid, elastic striped on top */
function drawEnergyBand(ctx: CanvasRenderingContext2D, p: Palette, band: RopeFrame, s: State, P: Pulse, past: number) {
  const pieces = energyPieces(P, s.t, 0, L);
  // the scale: the steepest piece of any shape (slope 1) fills 80% of the band
  const top = 2 * 0.5 * V * V * 1;
  const f: RopeFrame = { ...band, top: band.top + 18, height: band.height - 30, y0: 0, y1: top / 0.8 };
  ctx.save();
  ctx.strokeStyle = p.ink3;
  ctx.lineWidth = 1;
  const [bx1, by] = toPx(f, 0, 0);
  const [bx2] = toPx(f, L, 0);
  ctx.beginPath();
  ctx.moveTo(bx1, by);
  ctx.lineTo(bx2, by);
  ctx.stroke();
  for (const e of pieces) {
    if (e.kinetic + e.elastic < 1e-12) continue;
    const [x1, y0] = toPx(f, e.x1, 0);
    const [x2, yk] = toPx(f, e.x2, e.kinetic);
    const [, ye] = toPx(f, e.x2, e.kinetic + e.elastic);
    ctx.fillStyle = withAlpha(p.accent, 0.55);
    ctx.fillRect(x1, yk, x2 - x1, y0 - yk);
    // the elastic part: outlined and striped
    ctx.save();
    ctx.beginPath();
    ctx.rect(x1, ye, x2 - x1, yk - ye);
    ctx.clip();
    ctx.strokeStyle = withAlpha(p.force, 0.8);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let k = x1 - (yk - ye); k < x2; k += 6) {
      ctx.moveTo(k, yk);
      ctx.lineTo(k + (yk - ye), ye);
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = withAlpha(p.force, 0.9);
    ctx.strokeRect(x1, ye, x2 - x1, yk - ye);
  }
  // the marked particle's line through the band, with the share already past it
  const [mx] = toPx(f, s.marked, 0);
  ctx.strokeStyle = p.accent;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(mx, band.top + 4);
  ctx.lineTo(mx, by);
  ctx.stroke();
  ctx.restore();
  label(ctx, p, 'אנרגיה ליחידת אורך:', band.left + 4, band.top + 8, { color: p.ink2, size: 11, weight: 700, align: 'left' });
  // legend with patterns, so it is not colour-only
  const lx = band.left + 128;
  ctx.save();
  ctx.fillStyle = withAlpha(p.accent, 0.55);
  ctx.fillRect(lx, band.top + 2, 12, 12);
  ctx.strokeStyle = withAlpha(p.force, 0.9);
  ctx.strokeRect(lx + 70, band.top + 2, 12, 12);
  ctx.beginPath();
  ctx.moveTo(lx + 70, band.top + 14);
  ctx.lineTo(lx + 82, band.top + 2);
  ctx.stroke();
  ctx.restore();
  label(ctx, p, 'קינטית', lx + 16, band.top + 8, { color: p.ink2, size: 11, weight: 600, align: 'left' });
  label(ctx, p, 'אלסטית', lx + 86, band.top + 8, { color: p.ink2, size: 11, weight: 600, align: 'left' });
  label(ctx, p, `עברה את P: ${Math.round(past * 100)}%`, mx + (s.marked > L / 2 ? -8 : 8), band.top + band.height - 6, {
    color: p.accent,
    size: 11,
    weight: 700,
    align: s.marked > L / 2 ? 'right' : 'left',
  });
}

/** the displacement of each coil along the spring, against its rest position, on its own grid */
function drawGraphBand(ctx: CanvasRenderingContext2D, p: Palette, band: RopeFrame, s: State, pts: readonly (readonly [number, number])[]) {
  const f = squareFrame({ left: band.left, top: band.top + 16, width: band.width, height: band.height - 16 }, band.x0, band.x1, 1.5);
  grid(ctx, p, f, 1);
  rope(ctx, p, f, pts, { color: p.ink, width: 2.5 });
  const [mx, my] = toPx(f, s.marked, yAt(s, s.marked));
  ctx.save();
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.arc(mx, my, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  label(ctx, p, 'גרף: ההעתק s של כל סליל לאורך הקפיץ (קדימה = למעלה), לפי מקום המנוחה x', band.left + 4, band.top + 6, {
    color: p.ink2,
    size: 11,
    weight: 700,
    align: 'left',
  });
}

/** the light lane: a lamp, a beam through the same vacuum, a screen; the field arrows are a chapter-10 preview */
function drawLightBand(ctx: CanvasRenderingContext2D, p: Palette, band: RopeFrame, s: State) {
  const yMid = band.top + band.height / 2 + 6;
  const [lx] = toPx(band, 0, 0);
  const [sx] = toPx(band, L, 0);
  // lamp
  ctx.save();
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 2;
  ctx.fillStyle = s.lamp ? withAlpha(p.ray || p.accent, 0.9) : p.paper;
  ctx.beginPath();
  ctx.arc(lx, yMid, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // screen
  ctx.fillStyle = s.lamp ? withAlpha(p.ray || p.accent, 0.5) : withAlpha(p.ink3, 0.3);
  ctx.fillRect(sx - 3, yMid - 22, 6, 44);
  ctx.strokeRect(sx - 3, yMid - 22, 6, 44);
  ctx.restore();
  label(ctx, p, 'מנורה', lx + 12, band.top + 8, { color: p.ink2, size: 11, weight: 600, align: 'left' });
  label(ctx, p, 'מסך', sx - 8, band.top + 8, { color: p.ink2, size: 11, weight: 600, align: 'right' });
  if (!s.lamp) return;
  ctx.save();
  ctx.strokeStyle = withAlpha(p.ray || p.accent, 0.9);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(lx + 9, yMid);
  ctx.lineTo(sx - 4, yMid);
  ctx.stroke();
  ctx.restore();
  // field arrows: across the beam, their size following a snapshot of the light wave (not to scale)
  const amp = Math.min(16, band.height / 2 - 10);
  for (let k = 0; k < 24; k++) {
    const x = 0.8 + (k * (L - 1.6)) / 23;
    const e = Math.sin((2 * Math.PI * x) / 4);
    if (Math.abs(e) < 0.2) continue;
    const [px] = toPx(band, x, 0);
    arrow(ctx, px, yMid, px, yMid - e * amp, { color: p.efield || p.force, width: 1.6, head: 6 });
  }
  label(ctx, p, 'אור: מתנודד שדה חשמלי, ניצב לקרן (פרק 10)', lx + 52, band.top + band.height - 4, {
    color: p.ink2,
    size: 11,
    weight: 600,
    align: 'left',
  });
}
