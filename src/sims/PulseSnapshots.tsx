/**
 * A pulse on a long rope drawn on a squared grid (one square = 1 cm), for lesson 6.3, in two modes.
 *
 * `speed`: two snapshots of the same pulse. "Snapshot 1" is kept as a dashed copy; the solid rope is the rope
 * now. Every corner of the pulse is marked in both, with an arrow from its old place to its new one: all of them
 * shift the same Δx, and v = Δx/Δt. The student scrubs time (slider, drag the pulse, ←/→, play), takes snapshot 1
 * at any moment, and changes the shape of the pulse or the rope (the medium): only the medium changes v.
 *
 * `particles`: one snapshot with beads every centimetre. A marked bead P (drag it, or ←/→) and a "ghost": the
 * pulse shifted a short distance s in its direction of travel (drag elsewhere on the rope, or ↑/↓), dashed — the
 * rope a time s/v later. Where the ghost is higher than the rope the particle is rising. Arrows on the beads show
 * the direction of motion only, or the velocity v_y to scale (the same scale as the arrow of v above the pulse).
 * The direction of travel can be reversed in place (D), which reverses every arrow.
 *
 * Time runs in real seconds; with reduced motion the figure stays still and the step button moves the clock.
 * Physics from physics/pulse (pulse, snapshot, displacement, particleVelocity, occupies, trapezoid, triangle,
 * scaled, slopeAt) and physics/particle-motion (ghostStep, velocitySides, motionOf, awayFromRest, speedFromShift).
 * Steps drive it with { shape, v, dir, t, t1, P, ghost, arrows, play }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { awayFromRest, ghostStep, motionOf, speedFromShift, velocitySides } from '~/physics/particle-motion';
import { displacement, occupies, pulse, scaled, slopeAt, snapshot, trapezoid, triangle, type Pulse, type Shape } from '~/physics/pulse';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { beads, fromPx, grid, rope, squareFrame, toPx, travelArrow, velocityArrow, type RopeFrame } from './core/rope';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr, MINUS } from './core/text';

/** the rope on screen [cm] */
const X0 = 0;
const X1 = 20;
const YH = 4.5;
/** velocity arrows: world cm per cm/s (the arrow of v uses the same scale) */
const VSCALE = 0.4;

export const SHAPES: Record<string, { he: string; shape: Shape }> = {
  trap: { he: 'טרפז', shape: trapezoid(2, 4, 2, 1) },
  tri: { he: 'משולש', shape: triangle(2, 2, 2) },
  low: { he: 'נמוך ורחב', shape: triangle(1, 3, 3) },
  dip: { he: 'הפוך', shape: scaled(triangle(2, 3, 1), -1) },
};
type ShapeId = keyof typeof SHAPES;
const SHAPE_IDS = Object.keys(SHAPES) as ShapeId[];

/** the media: the same rope in three states, each with its own speed [cm/s] */
const MEDIA = [
  { v: 1, he: 'חבל כבד' },
  { v: 2, he: 'חבל בינוני' },
  { v: 3, he: 'חבל קל' },
] as const;

type Arrows = 'none' | 'dir' | 'vel';
type Mode = 'speed' | 'particles';

const TASK_LABEL: Record<string, string> = {
  snap: 'צלמו "צילום 1", הריצו את הזמן לפחות שנייה, וקראו את Δx של כל פינה.',
  shape: 'החליפו את צורת הפולס. האם המהירות השתנתה?',
  medium: 'החליפו את החבל. מה קרה למהירות?',
  front: 'הציבו את P על החזית של הפולס, ובדקו בעזרת הרוח לאן הוא זז.',
  back: 'הציבו את P על הגב של הפולס. לאן הוא זז עכשיו?',
  rest: 'מצאו נקודה בתוך הפולס שנמצאת ברגע זה במנוחה.',
  reverse: 'הפכו את כיוון ההתקדמות של הפולס. מה קרה לחצים?',
  faster: 'מצאו נקודה שנעה מהר יותר מהפולס עצמו.',
  slower: 'מצאו נקודה שנעה, אבל לאט יותר מהפולס.',
};

interface State {
  shape: ShapeId;
  v: number;
  dir: 1 | -1;
  /** where the shape's u = 0 is at t = 0 [cm] */
  x0: number;
  t: number;
  /** time of snapshot 1, or null */
  t1: number | null;
  /** the marked bead [cm] */
  P: number;
  /** the ghost's shift [cm], 0 hides it */
  ghost: number;
  arrows: Arrows;
  playing: boolean;
}

export interface PulseSnapshotsProps {
  id: string;
  mode?: Mode;
  shape?: ShapeId;
  v?: number;
  dir?: 1 | -1;
  t?: number;
  t1?: number | null;
  P?: number;
  ghost?: number;
  arrows?: Arrows;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const snapTo = (x: number, q: number) => Math.round(x / q) * q;
const fmt = (x: number, d = 2) => {
  const s = (Math.abs(x) < 1e-9 ? 0 : x).toFixed(d).replace(/\.?0+$/, '');
  return s.replace('-', MINUS);
};
const isShape = (x: unknown): x is ShapeId => typeof x === 'string' && x in SHAPES;

/** the shape starts 1 cm inside the edge it comes from */
const startX0 = (shape: ShapeId, dir: 1 | -1) => {
  const vs = SHAPES[shape].shape.vertices;
  return dir === 1 ? 1 - vs[0][0] : X1 - 1 - vs[vs.length - 1][0];
};

const initial = (p: PulseSnapshotsProps): State => {
  const shape = isShape(p.shape) ? p.shape : 'trap';
  const dir = p.dir ?? 1;
  return {
    shape,
    v: p.v ?? 2,
    dir,
    x0: startX0(shape, dir),
    t: p.t ?? 0,
    t1: p.t1 === undefined ? null : p.t1,
    P: p.P ?? 7.5,
    ghost: p.ghost ?? 0,
    arrows: p.arrows ?? 'none',
    playing: false,
  };
};

const pulseOf = (s: State): Pulse => pulse(SHAPES[s.shape].shape, s.x0, s.v, s.dir);

/** the time the whole pulse has left the screen */
function tEnd(s: State): number {
  const [a, b] = occupies(pulseOf(s), 0);
  const end = s.dir === 1 ? (X1 - a) / s.v : (b - X0) / s.v;
  return clamp(end, 1, 30);
}

/** keep the rope as it is now while changing v or dir: move x0 so the snapshot at t stays put */
const keepSnapshot = (s: State, v: number, dir: 1 | -1): State => ({ ...s, v, dir, x0: s.x0 + s.dir * s.v * s.t - dir * v * s.t });

const MOTION_HE = { up: 'עולה', down: 'יורדת', rest: 'במנוחה' } as const;

export default function PulseSnapshots(props: PulseSnapshotsProps) {
  const mode: Mode = props.mode ?? 'speed';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef<null | { kind: 'time' | 'P' | 'ghost'; x: number; t: number; ghost: number }>(null);
  const raf = useRef(0);
  const start = useRef(initial(props));
  const frameRef = useRef<RopeFrame | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const shape = isShape(st.shape) ? st.shape : prev.shape;
          const dir = st.dir === 1 || st.dir === -1 ? st.dir : prev.dir;
          const v = typeof st.v === 'number' ? clamp(st.v, 1, 3) : prev.v;
          let next: State = {
            ...prev,
            shape,
            v,
            dir,
            x0: shape !== prev.shape || dir !== prev.dir ? startX0(shape, dir) : prev.x0,
            t: typeof st.t === 'number' ? Math.max(0, st.t) : prev.t,
            t1: st.t1 === null ? null : typeof st.t1 === 'number' ? st.t1 : prev.t1,
            P: typeof st.P === 'number' ? clamp(st.P, 0.5, X1 - 0.5) : prev.P,
            ghost: typeof st.ghost === 'number' ? clamp(st.ghost, 0, 4) : prev.ghost,
            arrows: st.arrows === 'none' || st.arrows === 'dir' || st.arrows === 'vel' ? st.arrows : prev.arrows,
            playing: st.play === true && motionAllowed(),
          };
          next = { ...next, t: Math.min(next.t, tEnd(next)) };
          return next;
        }),
      ),
    [props.id],
  );

  // the clock: real seconds while playing, stopping when the pulse has left the screen
  useEffect(() => {
    if (!s.playing) return;
    if (!motionAllowed()) {
      setS((prev) => ({ ...prev, playing: false }));
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const step = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      setS((prev) => {
        if (!prev.playing) return prev;
        const end = tEnd(prev);
        const t = prev.t + step;
        return t >= end ? { ...prev, t: end, playing: false } : { ...prev, t };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  /* ---- the physics of the current state */
  const P = pulseOf(s);
  const end = tEnd(s);
  const dt = s.t1 !== null ? s.t - s.t1 : 0;
  // every corner moved the same distance; report the first one (u = first vertex)
  const dx = s.dir * s.v * dt;
  const vMeasured = s.t1 !== null && Math.abs(dt) > 1e-6 ? speedFromShift(0, s.t1, dx, s.t) : null;
  const yP = displacement(P, s.P, s.t);
  const sides = velocitySides(P, s.P, s.t);
  const vyP = sides.corner ? null : sides.after;
  const slopeP = sides.corner ? null : slopeAt(P.shape, s.P - s.x0 - s.dir * s.v * s.t);
  const g = s.ghost > 0 ? ghostStep(P, s.P, s.t, s.ghost) : null;
  const [occA, occB] = occupies(P, s.t);
  const insideP = s.P > occA + 1e-9 && s.P < occB - 1e-9;

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (mode === 'speed') {
      if (s.t1 !== null && dt >= 1 - 1e-9) mark('snap');
      if (s.shape !== start.current.shape && vMeasured !== null) mark('shape');
      if (s.v !== start.current.v) mark('medium');
      return;
    }
    if (vyP !== null && insideP) {
      const away = awayFromRest(P, s.P, s.t);
      if (away === 1 && s.ghost > 0) mark('front');
      if (away === -1 && s.ghost > 0) mark('back');
      if (away === 0) mark('rest');
      if (Math.abs(vyP) > s.v + 1e-9) mark('faster');
      if (Math.abs(vyP) > 1e-9 && Math.abs(vyP) < s.v - 1e-9) mark('slower');
    }
    if (s.dir !== start.current.dir) mark('reverse');
  }, [s, dt, vMeasured, vyP, insideP, props.id, props.tasks, mode]);

  /* ---------------------------------------------------------------- drawing */
  const frameOf = (view: View): RopeFrame => squareFrame({ left: 8, top: 4, width: view.w - 16, height: view.h - 8 }, X0, X1, YH);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const f = frameOf(view);
    frameRef.current = f;
    const sq = f.width / (X1 - X0);
    grid(ctx, p, f, 1);
    // x every 2 cm along the bottom row
    for (let x = 2; x < X1 - 2; x += 2) {
      const [px] = toPx(f, x, 0);
      label(ctx, p, `${x}`, px, f.top + f.height - 8, { color: p.ink3, size: 10, weight: 500 }, false);
    }
    label(ctx, p, 'x (cm)', f.left + f.width - 6, f.top + f.height - 8, { color: p.ink3, size: 10, weight: 600, align: 'right' }, false);
    label(ctx, p, 'כל משבצת 1 ס"מ', f.left + 6, f.top + f.height - 26, { color: p.ink3, size: 11, weight: 600, align: 'left', bg: p.paper });

    const pts = snapshot([P], s.t, X0, X1);
    const yNow = (x: number) => displacement(P, x, s.t);
    const tip = Math.max(...SHAPES[s.shape].shape.vertices.map(([, y]) => y));
    const [a, b] = occupies(P, s.t);

    if (mode === 'speed') {
      // snapshot 1, dashed, with its corners; then the rope now
      if (s.t1 !== null) {
        const ghostPts = snapshot([P], s.t1, X0, X1);
        rope(ctx, p, f, ghostPts, { color: p.ink3, dash: [7, 5], width: 2.5 });
      }
      rope(ctx, p, f, pts, { color: p.ink, width: 3 });
      const corners = P.shape.vertices.map(([u, y]) => [u, y] as const);
      for (const [u, y] of corners) {
        const xNow = u + s.x0 + s.dir * s.v * s.t;
        const [nx, ny] = toPx(f, xNow, y);
        if (s.t1 !== null) {
          const xOld = u + s.x0 + s.dir * s.v * s.t1;
          const [ox, oy] = toPx(f, xOld, y);
          // the shift of each corner, just above it (below it for an inverted pulse)
          const off = (y < 0 ? 1 : -1) * 9;
          if (Math.abs(nx - ox) > 8) arrow(ctx, ox, oy + off, nx, ny + off, { color: p.accent, width: 2, head: 8 });
          ctx.save();
          ctx.strokeStyle = p.ink3;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(ox, oy, 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.fillStyle = p.ink;
        ctx.beginPath();
        ctx.arc(nx, ny, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // the legend, top left (the reset and fullscreen buttons are top right)
      label(ctx, p, `קו מלא: עכשיו, ${ltr(`t = ${fmt(s.t)} s`)}`, f.left + 8, f.top + 14, { color: p.ink, size: 12, weight: 700, align: 'left', bg: p.paper });
      if (s.t1 !== null) {
        label(ctx, p, `קו מקווקו: צילום 1, ${ltr(`t = ${fmt(s.t1)} s`)}`, f.left + 8, f.top + 32, { color: p.ink2, size: 12, weight: 600, align: 'left', bg: p.paper });
        if (Math.abs(dt) > 1e-6) label(ctx, p, `כל פינה זזה ${ltr(`Δx = ${fmt(Math.abs(dx))} cm`)}`, f.left + 8, f.top + 50, { color: p.accent, size: 12, weight: 700, align: 'left', bg: p.paper });
      }
      // direction of travel over the pulse
      const mid = (a + b) / 2;
      if (mid > X0 + 1 && mid < X1 - 1) travelArrow(ctx, p, f, mid - s.dir * 1, Math.max(tip, 0) + 1.2, s.dir, 2, `v = ${fmt(s.v)} cm/s`);
      return;
    }

    // ---- particles mode
    // the ghost: the rope a little later, dashed
    if (s.ghost > 0) {
      rope(ctx, p, f, snapshot([P], s.t + s.ghost / s.v, X0, X1), { color: p.ink3, dash: [6, 5], width: 2.2, alpha: 0.9 });
      label(ctx, p, `רוח: הפולס מוזז ${ltr(`${fmt(s.ghost)} cm`)}`, f.left + 8, f.top + 32, { color: p.ink2, size: 12, weight: 600, align: 'left', bg: p.paper });
    }
    rope(ctx, p, f, pts, { color: p.ink, width: 3 });
    label(ctx, p, `${ltr(`t = ${fmt(s.t)} s`)}`, f.left + 8, f.top + 14, { color: p.ink, size: 12, weight: 700, align: 'left', bg: p.paper });

    // P's vertical track
    const [Px] = toPx(f, s.P, 0);
    ctx.save();
    ctx.strokeStyle = withAlpha(p.accent, 0.55);
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(Px, toPx(f, 0, 3)[1]);
    ctx.lineTo(Px, toPx(f, 0, -3)[1]);
    ctx.stroke();
    ctx.restore();

    const xs: number[] = [];
    for (let x = 1; x < X1; x += 1) xs.push(x);
    beads(ctx, p, f, xs, yNow);

    // arrows on the beads inside the pulse
    if (s.arrows !== 'none') {
      for (const x of xs) {
        if (x <= a + 1e-9 || x >= b - 1e-9) continue;
        if (Math.abs(x - s.P) < 1e-9) continue;
        const sd = velocitySides(P, x, s.t);
        if (sd.corner) continue;
        const vy = sd.after;
        if (s.arrows === 'vel') velocityArrow(ctx, p, f, x, yNow(x), vy, VSCALE * sq);
        else velocityArrow(ctx, p, f, x, yNow(x), Math.sign(vy) * (Math.abs(vy) < 1e-9 ? 0 : 1), 0.8 * sq);
      }
    }

    // the marked bead P, its arrow, and the step to the ghost
    const [, Py] = toPx(f, s.P, yP);
    if (g && Math.abs(g.dy) > 1e-9) {
      const [, gy] = toPx(f, s.P, g.y1);
      ctx.save();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(Px - 12, gy);
      ctx.lineTo(Px + 12, gy);
      ctx.stroke();
      ctx.restore();
    }
    if (s.arrows !== 'none' && vyP !== null) {
      if (s.arrows === 'vel') velocityArrow(ctx, p, f, s.P, yP, vyP, VSCALE * sq);
      else velocityArrow(ctx, p, f, s.P, yP, Math.abs(vyP) < 1e-9 ? 0 : Math.sign(vyP), 0.8 * sq);
    }
    ctx.save();
    ctx.fillStyle = p.accent;
    ctx.strokeStyle = focused ? p.ink : p.paper;
    ctx.lineWidth = focused ? 3 : 2;
    ctx.beginPath();
    ctx.arc(Px, Py, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // P's name on the side away from its arrow
    const below = vyP !== null && vyP > 0;
    label(ctx, p, 'P', Px - 14, Py + (below ? 12 : -12), { color: p.accent, size: 14, weight: 800, italic: true }, false);

    // direction of travel, with v drawn to the velocity scale when the velocity arrows are on
    const mid = (a + b) / 2;
    const len = s.arrows === 'vel' ? s.v * VSCALE : 2;
    if (mid > X0 + 1 && mid < X1 - 1) travelArrow(ctx, p, f, mid - (s.dir * len) / 2, Math.max(tip, 0) + 1.4, s.dir, len, `v = ${fmt(s.v)} cm/s`);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * YH, animate: false });
  useEffect(invalidate, [s, focused, mode]);

  /* ---------------------------------------------------------------- input */
  const setT = (t: number) => setS((prev) => ({ ...prev, t: clamp(t, 0, tEnd(prev)), playing: false }));

  const play = () => {
    if (s.playing) {
      setS({ ...s, playing: false });
      setLive('הפולס נעצר.');
      return;
    }
    if (!motionAllowed()) {
      setLive('התנועה כבויה בהגדרות. השתמשו בכפתור הצעד או בפס הזמן.');
      return;
    }
    setS({ ...s, t: s.t >= end - 1e-6 ? 0 : s.t, playing: true });
    setLive('הפולס נע.');
  };

  const stepBy = (d: number) => {
    const t = clamp(s.t + d, 0, end);
    setS({ ...s, t, playing: false });
    setLive(`הזמן ${fmt(t)} שניות.`);
  };

  const takeSnapshot = () => {
    setS({ ...s, t1: s.t, playing: false });
    setLive(`צילום 1 נלקח ב־${fmt(s.t)} שניות. הריצו את הזמן והשוו.`);
  };

  const setShape = (shape: ShapeId) => {
    // the new shape starts where the old one did, so snapshot 1 and the clock stay meaningful
    setS({ ...s, shape, x0: startX0(shape, s.dir) });
    setLive(`צורת הפולס: ${SHAPES[shape].he}. המהירות ${fmt(s.v)} סנטימטר לשנייה.`);
  };

  const setV = (v: number) => {
    const next = mode === 'speed' ? { ...s, v } : keepSnapshot(s, v, s.dir);
    setS({ ...next, t: Math.min(next.t, tEnd(next)) });
    setLive(`המהירות בחבל ${fmt(v)} סנטימטר לשנייה.`);
  };

  const flip = () => {
    const dir = (s.dir === 1 ? -1 : 1) as 1 | -1;
    const next = keepSnapshot(s, s.v, dir);
    setS({ ...next, t: Math.min(next.t, tEnd(next)) });
    setLive(`הפולס נע עכשיו ${dir === 1 ? 'ימינה' : 'שמאלה'}. כל החצים התהפכו.`);
  };

  const setP = (x: number) => setS((prev) => ({ ...prev, P: clamp(snapTo(x, 0.5), 0.5, X1 - 0.5) }));
  const setGhost = (gh: number) => setS((prev) => ({ ...prev, ghost: clamp(snapTo(gh, 0.25), 0, 4) }));

  const describeP = () => {
    if (sides.corner) return `P נמצאת בדיוק בפינה של הפולס: ברגע זה המהירות שלה משתנה בבת אחת, מ־${fmt(sides.before)} ל־${fmt(sides.after)} סנטימטר לשנייה.`;
    const mo = motionOf(vyP ?? 0);
    return `P במקום ${fmt(s.P)} סנטימטר, בהעתק ${fmt(yP)} סנטימטר, ${MOTION_HE[mo]}${mo === 'rest' ? '' : ` במהירות ${fmt(Math.abs(vyP ?? 0))} סנטימטר לשנייה`}.`;
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const f = frameRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!f || !viewRef.current) return;
    const r = c.getBoundingClientRect();
    const px = e.clientX - r.left;
    const [wx] = fromPx(f, px, e.clientY - r.top);
    if (phase === 'up') {
      if (drag.current?.kind === 'P') setLive(describeP());
      if (drag.current?.kind === 'ghost') setLive(`הרוח מוזזת ${fmt(s.ghost)} סנטימטר. ${describeP()}`);
      if (drag.current?.kind === 'time') setLive(`הזמן ${fmt(s.t)} שניות.`);
      drag.current = null;
      return;
    }
    if (phase === 'down') {
      setFocused(true);
      c.setPointerCapture(e.pointerId);
      const [Psx] = toPx(f, s.P, 0);
      const kind = mode === 'speed' ? 'time' : Math.abs(Psx - px) < 22 ? 'P' : 'ghost';
      drag.current = { kind, x: wx, t: s.t, ghost: s.ghost };
      if (kind !== 'P') return;
    }
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'time') setT(snapTo(d.t + (s.dir * (wx - d.x)) / s.v, 0.05));
    else if (d.kind === 'P') setP(wx);
    else setGhost(d.ghost + s.dir * (wx - d.x));
  };

  const onKey = (e: KeyboardEvent) => {
    const big = e.shiftKey;
    if (mode === 'speed') {
      if (e.key === 'ArrowRight') stepBy(big ? 1 : 0.25);
      else if (e.key === 'ArrowLeft') stepBy(big ? -1 : -0.25);
      else if (e.key === ' ') play();
      else if (e.key === 'Enter') takeSnapshot();
      else return;
    } else {
      if (e.key === 'ArrowRight') setP(s.P + (big ? 2 : 0.5));
      else if (e.key === 'ArrowLeft') setP(s.P - (big ? 2 : 0.5));
      else if (e.key === 'ArrowUp') setGhost(s.ghost + 0.25);
      else if (e.key === 'ArrowDown') setGhost(s.ghost - 0.25);
      else if (e.key === 'd' || e.key === 'D') flip();
      else if (e.key === ' ') play();
      else if (e.key === '.') stepBy(0.25);
      else if (e.key === ',') stepBy(-0.25);
      else return;
    }
    setFocused(true);
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const timeControls = (
    <>
      <div class="group" role="group" aria-label="הזמן">
        <Toggle label={s.playing ? 'עצירה' : 'הפעלה'} on={s.playing} onChange={play} />
        <button type="button" class="toggle" onClick={() => stepBy(0.25)}>
          צעד של 0.25 s
        </button>
        {mode === 'speed' && (
          <button type="button" class="toggle" onClick={takeSnapshot}>
            צילום 1 עכשיו
          </button>
        )}
        {mode === 'speed' && s.t1 !== null && (
          <button type="button" class="toggle" onClick={() => setS({ ...s, t1: null })}>
            מחיקת צילום 1
          </button>
        )}
      </div>
      <Slider label="הזמן" min={0} max={Math.round(end * 20) / 20} step={0.05} value={s.t} format={(t) => `${fmt(t)} s`} onChange={(t) => setT(t)} />
    </>
  );

  const shapeAndMedium = (
    <>
      <div class="group" role="group" aria-label="צורת הפולס">
        <span class="group-label">הפולס:</span>
        {SHAPE_IDS.map((id) => (
          <Toggle key={id} label={SHAPES[id].he} on={s.shape === id} onChange={() => setShape(id)} />
        ))}
      </div>
      <div class="group" role="group" aria-label="החבל">
        <span class="group-label">החבל:</span>
        {MEDIA.map((md) => (
          <Toggle key={md.v} label={`${md.he} (${md.v} cm/s)`} on={s.v === md.v} onChange={() => setV(md.v)} />
        ))}
      </div>
    </>
  );

  if (mode === 'speed') {
    return (
      <SimShell
        fig={props.id}
        label={`פולס בצורת ${SHAPES[s.shape].he} נע ${s.dir === 1 ? 'ימינה' : 'שמאלה'} לאורך חבל, על דף משבצות שבו כל משבצת סנטימטר אחד. הזמן ${fmt(s.t)} שניות.${s.t1 !== null ? ` צילום 1 מ־${fmt(s.t1)} שניות מסורטט בקו מקווקו. מאז כל פינה של הפולס זזה ${fmt(Math.abs(dx))} סנטימטר${vMeasured !== null ? `, ולכן המהירות ${fmt(vMeasured)} סנטימטר לשנייה` : ''}.` : ''}`}
        canvasRef={canvasRef}
        aspect={(X1 - X0) / (2 * YH)}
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
              עכשיו: <b class="q"><bdi dir="ltr">t = {fmt(s.t)} s</bdi></b>
            </span>
            <span>
              צילום 1: <b class="q">{s.t1 !== null ? <bdi dir="ltr">t = {fmt(s.t1)} s</bdi> : '—'}</b>
            </span>
            <span>
              <b class="q"><bdi dir="ltr">Δt = {s.t1 !== null ? `${fmt(dt)} s` : '—'}</bdi></b>
            </span>
            <span>
              כל פינה זזה: <b class="q"><bdi dir="ltr">Δx = {s.t1 !== null ? `${fmt(Math.abs(dx))} cm` : '—'}</bdi></b>
            </span>
            <span>
              <b class="q"><bdi dir="ltr">Δx / Δt = {vMeasured !== null ? `${fmt(vMeasured)} cm/s` : '—'}</bdi></b>
            </span>
            <span>
              הפולס תופס: <b class="q"><bdi dir="ltr">{fmt(occA)} cm – {fmt(occB)} cm</bdi></b>
            </span>
          </>
        }
        controls={
          <>
            {timeControls}
            {shapeAndMedium}
            <p class="hint">גררו את הפולס לאורך החבל כדי להזיז את הזמן. במקלדת: חצים ימינה ושמאלה מזיזים את הזמן, Enter מצלם את צילום 1, ורווח מפעיל ועוצר.</p>
          </>
        }
      />
    );
  }

  const moP = vyP === null ? null : motionOf(vyP);
  return (
    <SimShell
      fig={props.id}
      label={`צילום רגעי של פולס בצורת ${SHAPES[s.shape].he} שנע ${s.dir === 1 ? 'ימינה' : 'שמאלה'} במהירות ${fmt(s.v)} סנטימטר לשנייה, על דף משבצות שבו כל משבצת סנטימטר אחד, עם חרוזים בכל סנטימטר. ${describeP()}${g ? ` הרוח, הפולס מוזז ${fmt(s.ghost)} סנטימטר בכיוון ההתקדמות, נמצאת במקום של P בגובה ${fmt(g.y1)} סנטימטר.` : ''}`}
      canvasRef={canvasRef}
      aspect={(X1 - X0) / (2 * YH)}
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
            מהירות הפולס: <b class="q"><bdi dir="ltr">v = {fmt(s.v)} cm/s</bdi></b> {s.dir === 1 ? 'ימינה' : 'שמאלה'}
          </span>
          <span>
            P: <b class="q"><bdi dir="ltr">x = {fmt(s.P)} cm, y = {fmt(yP)} cm</bdi></b>
          </span>
          <span>
            שיפוע הפולס ב־P: <b class="q">{slopeP === null ? 'פינה' : <bdi dir="ltr">m = {fmt(slopeP)}</bdi>}</b>
          </span>
          <span>
            P{' '}
            <b class="q">
              {moP === null ? (
                <>
                  בפינה: <bdi dir="ltr">{fmt(sides.before)} → {fmt(sides.after)} cm/s</bdi>
                </>
              ) : (
                <>
                  {MOTION_HE[moP]}, <bdi dir="ltr">|v<sub>y</sub>| = {fmt(Math.abs(vyP ?? 0))} cm/s</bdi>
                </>
              )}
            </b>
          </span>
          {vyP !== null && Math.abs(vyP) > 1e-9 && (
            <span>
              <b class="q"><bdi dir="ltr">|v<sub>y</sub>| / v = {fmt(Math.abs(vyP) / s.v)}</bdi></b>
            </span>
          )}
          {g && (
            <span>
              רוח: <b class="q"><bdi dir="ltr">Δt = {fmt(g.dt, 3)} s, Δy = {fmt(g.dy)} cm, Δy/Δt = {fmt(g.vAvg)} cm/s</bdi></b>
            </span>
          )}
        </>
      }
      controls={
        <>
          {timeControls}
          <div class="group" role="group" aria-label="כיוון ההתקדמות">
            <Toggle label="הפולס נע ימינה" on={s.dir === 1} onChange={() => s.dir !== 1 && flip()} />
            <Toggle label="הפולס נע שמאלה" on={s.dir === -1} onChange={() => s.dir !== -1 && flip()} />
          </div>
          <div class="group" role="group" aria-label="חצים על החרוזים">
            <span class="group-label">חצים:</span>
            <Toggle label="בלי" on={s.arrows === 'none'} onChange={() => setS({ ...s, arrows: 'none' })} />
            <Toggle label="כיוון התנועה" on={s.arrows === 'dir'} onChange={() => setS({ ...s, arrows: 'dir' })} />
            <Toggle label="מהירות בקנה מידה" on={s.arrows === 'vel'} onChange={() => setS({ ...s, arrows: 'vel' })} />
          </div>
          <Slider label="הזזת הרוח" min={0} max={4} step={0.25} value={s.ghost} format={(gh) => `${fmt(gh)} cm`} onChange={setGhost} />
          {shapeAndMedium}
          <p class="hint">גררו את P לאורך החבל, וגררו במקום אחר כדי להזיז את הרוח. במקלדת: חצים ימינה ושמאלה מזיזים את P, למעלה ולמטה מזיזים את הרוח, D הופך את כיוון ההתקדמות, ורווח מפעיל ועוצר.</p>
        </>
      }
    />
  );
}
