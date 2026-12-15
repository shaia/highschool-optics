/**
 * The image of an extended object in a plane mirror (lesson 2.3). Units are centimetres; a vertical mirror stands
 * at x = shift (its reflecting face toward +x), and an object stands in front of it: an arrow, or the letter F
 * drawn as three strokes. The student drags the object, tilts it, and slides the mirror.
 *
 *  - `build`: the image is built point by point. Each key point of the object (A, B, C…) gets its normal to the
 *    mirror, a right-angle mark and two equal ticks, and its image A′, B′, C′ (physics/mirror imageOfPoint);
 *    the image of the whole object is drawn once every point has its image (physics/extended-image imageOfShape).
 *  - `shift`: the mirror moved by x from its first place (x = 0). The old mirror and the old image stay as faint
 *    ghosts, with the two displacements measured under the figure: x for the mirror, 2x for the image.
 *  - `rays`: an eye; rays from the first and the last key point reflect into it (mirror reflectionPoint), their
 *    dotted backward extensions meet at the images.
 *
 * The object is solid ink, its image dashed accent; points are dots and dashed rings (core/optics pointMark), so
 * nothing is colour-only. Steps drive it with { shape, pos: [x, y], tilt, shift, points, build, rays, eye: [x, y] }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { handedness, imageOfShape, imageShift, imageSize } from '~/physics/extended-image';
import { imageOfPoint, reflectionPoint, sideOf, type Mirror } from '~/physics/mirror';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { extension, eyeGlyph, mirrorGlyph, objectArrow, pointMark, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  build: 'בנו את הדמות נקודה אחר נקודה, עד שכל הנקודות של העצם קיבלו דמות.',
  tilt: 'הטו את העצם ב־30° לפחות. לאיזה צד נוטה הדמות?',
  letter: 'החליפו את החץ באות F. מה קרה לאות בדמות?',
  shift: 'הזיזו את המראה 10 ס"מ לפחות. כמה זזה הדמות?',
  close: 'קרבו את העצם עד שהנקודה A תהיה במרחק 5 ס"מ או פחות מהמראה. כמה רחוקה ממנה A′?',
};

/** world window [cm] */
const X0 = -62;
const X1 = 62;
const Y0 = -26;
const Y1 = 36;
const MIRROR_TOP = 32;
const MIRROR_BOT = -20;

type Shape = 'arrow' | 'F';
type Target = 'obj' | 'mirror' | 'eye';

interface ShapeDef {
  /** key points in the object's own frame (x away from the mirror, y up), in build order */
  pts: Vec2[];
  names: string[];
  /** strokes as index pairs into pts */
  strokes: [number, number][];
}

const SHAPES: Record<Shape, ShapeDef> = {
  arrow: {
    pts: [
      [0, 0],
      [0, 8],
      [0, 16],
    ],
    names: ['A', 'B', 'C'],
    strokes: [[0, 2]],
  },
  F: {
    pts: [
      [0, 0],
      [0, 9],
      [0, 16],
      [9, 16],
      [6, 9],
    ],
    names: ['A', 'B', 'C', 'D', 'E'],
    strokes: [
      [0, 2],
      [2, 3],
      [1, 4],
    ],
  },
};

interface State {
  shape: Shape;
  /** the object's foot A [cm] */
  pos: Vec2;
  /** tilt [deg]: positive leans the top away from the mirror */
  tilt: number;
  /** the mirror's x [cm]; it starts at 0 */
  shift: number;
  /** how many key points have their image (build mode) */
  points: number;
  build: boolean;
  rays: boolean;
  eye: Vec2;
}

export interface MirrorObjectImageProps {
  id: string;
  shape?: Shape;
  pos?: [number, number];
  tilt?: number;
  shift?: number;
  points?: number;
  build?: boolean;
  rays?: boolean;
  eye?: [number, number];
  /** offer the arrow / F switch (default true) */
  pickShape?: boolean;
  /** offer the mirror slider (default true) */
  pickShift?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r1 = (x: number) => Math.round(x * 2) / 2;
const fmt = (x: number, d = 1) => (Math.abs(x) < 0.05 ? '0' : x.toFixed(d).replace(/\.0$/, '').replace('-', MINUS));
const isVec = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number');
const rad = (d: number) => (d * Math.PI) / 180;

/** The key points of the object in the world. */
function worldPoints(st: Pick<State, 'shape' | 'pos' | 'tilt'>): Vec2[] {
  const c = Math.cos(rad(st.tilt));
  const s = Math.sin(rad(st.tilt));
  return SHAPES[st.shape].pts.map(([lx, ly]) => [st.pos[0] + lx * c + ly * s, st.pos[1] - lx * s + ly * c] as Vec2);
}

const mirrorAt = (shift: number): Mirror => ({ a: [shift, MIRROR_TOP], b: [shift, MIRROR_BOT] });

/** Keep the object in the window and at least 1 cm in front of the mirror. */
function settle(st: State): State {
  const tilt = clamp(Math.round(st.tilt), -60, 60);
  const shift = clamp(r1(st.shift), -16, 16);
  let pos: Vec2 = [clamp(r1(st.pos[0]), X0 + 2, X1 - 12), clamp(r1(st.pos[1]), Y0 + 4, 14)];
  const minX = Math.min(...worldPoints({ ...st, pos, tilt }).map((p) => p[0]));
  if (minX < shift + 1) pos = [pos[0] + (shift + 1 - minX), pos[1]];
  const n = SHAPES[st.shape].pts.length;
  return {
    ...st,
    tilt,
    shift,
    pos,
    points: clamp(Math.round(st.points), 0, n),
    eye: [clamp(r1(st.eye[0]), shift + 4, X1 - 4), clamp(r1(st.eye[1]), Y0 + 3, Y1 - 6)],
  };
}

const initial = (p: MirrorObjectImageProps): State =>
  settle({
    shape: p.shape ?? 'arrow',
    pos: p.pos ?? [24, -12],
    tilt: p.tilt ?? 0,
    shift: p.shift ?? 0,
    points: p.points ?? 0,
    build: p.build ?? false,
    rays: p.rays ?? false,
    eye: p.eye ?? [50, 22],
  });

export default function MirrorObjectImage(props: MirrorObjectImageProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState<Target | null>(null);
  const drag = useRef<{ target: Target; grab: Vec2 } | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) =>
          settle({
            shape: st.shape === 'arrow' || st.shape === 'F' ? st.shape : prev.shape,
            pos: isVec(st.pos) ? st.pos : prev.pos,
            tilt: typeof st.tilt === 'number' ? st.tilt : prev.tilt,
            shift: typeof st.shift === 'number' ? st.shift : prev.shift,
            points: typeof st.points === 'number' ? st.points : prev.points,
            build: typeof st.build === 'boolean' ? st.build : prev.build,
            rays: typeof st.rays === 'boolean' ? st.rays : prev.rays,
            eye: isVec(st.eye) ? st.eye : prev.eye,
          }),
        );
      }),
    [props.id],
  );

  /* ---- physics */
  const def = SHAPES[s.shape];
  const N = def.pts.length;
  const m = mirrorAt(s.shift);
  const m0 = mirrorAt(0);
  const P = worldPoints(s);
  const I = imageOfShape(P, m);
  const I0 = imageOfShape(P, m0);
  const shown = s.build ? s.points : N;
  const complete = shown >= N;
  const dA = sideOf(P[0], m);
  // the arrow's length, or the stem of the F: A to C, 16 cm
  const length = imageSize(P[0], P[2], m);
  const jump = imageShift(P[0], m0, s.shift)[0];
  const reversed = s.shape === 'F' && handedness([...P]) !== handedness(I);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.build && s.points >= N) mark('build');
    if (Math.abs(s.tilt) >= 30) mark('tilt');
    if (s.shape === 'F') mark('letter');
    if (Math.abs(s.shift) >= 10) mark('shift');
    if (dA <= 5.01) mark('close');
  }, [s, dA, N, props.id, props.tasks]);

  const viewOf = (view: View): View => ({ ...view, ox: (X0 + X1) / 2, oy: (Y0 + Y1) / 2, ppm: Math.min(view.w / (X1 - X0), view.h / (Y1 - Y0)) });

  const drawShape = (ctx: CanvasRenderingContext2D, p: Palette, pts: Vec2[], S: (q: Vec2) => Pt, kind: 'object' | 'virtual' | 'ghost', isFocused = false) => {
    if (s.shape === 'arrow') {
      if (kind === 'ghost') {
        ctx.save();
        ctx.globalAlpha = 0.35;
        objectArrow(ctx, p, S(pts[0]), S(pts[2]), 'virtual');
        ctx.restore();
      } else objectArrow(ctx, p, S(pts[0]), S(pts[2]), kind, isFocused);
      return;
    }
    ctx.save();
    ctx.strokeStyle = kind === 'object' ? (isFocused ? p.accent : p.ink) : p.accent;
    ctx.globalAlpha = kind === 'ghost' ? 0.35 : 1;
    ctx.lineWidth = kind === 'object' ? (isFocused ? 5 : 4) : 3;
    ctx.lineCap = 'round';
    if (kind !== 'object') ctx.setLineDash([6, 5]);
    for (const [i, j] of def.strokes) {
      const a = S(pts[i]);
      const b = S(pts[j]);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
    ctx.restore();
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const floorY = S([0, Y0 + 2])[1];

    // behind the mirror: a light tint, the "world in the mirror"
    const mx = S([s.shift, 0])[0];
    ctx.save();
    ctx.fillStyle = withAlpha(p.ink3, 0.06);
    ctx.fillRect(0, 0, mx, view.h);
    ctx.restore();
    label(ctx, p, 'מאחורי המראה', 14, 18, { color: p.ink3, size: 12, align: 'left', weight: 600 });
    label(ctx, p, 'לפני המראה', mx + 14, 18, { color: p.ink3, size: 12, align: 'left', weight: 600 });

    // the mirror's first place and the first image, as ghosts, when the mirror has moved
    if (Math.abs(s.shift) >= 0.5) {
      const g1 = S(m0.a);
      const g2 = S(m0.b);
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(g1[0], g1[1]);
      ctx.lineTo(g2[0], g2[1]);
      ctx.stroke();
      ctx.restore();
      if (complete) drawShape(ctx, p, I0, S, 'ghost');
      // the two displacements, measured along the floor of the figure
      const y1 = floorY - 2;
      const y2 = floorY - 24;
      arrow(ctx, S([0, 0])[0], y1, mx, y1, { color: p.ink, width: 2, head: 8 });
      // beside each arrow, not above it: above sit the mirror lines and the image's A′ label
      label(ctx, p, ltr(`x = ${fmt(s.shift)} ס"מ`), Math.max(S([0, 0])[0], mx) + 10, y1, { color: p.ink, size: 12, weight: 700, align: 'left' });
      const ia = S([I0[0][0], 0])[0];
      const ib = S([I[0][0], 0])[0];
      arrow(ctx, ia, y2, ib, y2, { color: p.accent, width: 2, head: 8 });
      label(ctx, p, ltr(`2x = ${fmt(jump)} ס"מ`), Math.min(ia, ib) - 10, y2, { color: p.accent, size: 12, weight: 700, align: 'right' });
    }

    mirrorGlyph(ctx, p, S(m.a), S(m.b), 1, 0, focused === 'mirror');

    // the construction: for every built point (or only A when not building), its normal to the mirror,
    // a right angle and two equal ticks
    for (let i = 0; i < (s.build ? shown : 1); i++) {
      const a = S(P[i]);
      const b = S(I[i]);
      const foot = S([s.shift, P[i][1]]);
      extension(ctx, a, b, p.ink2);
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1.2;
      const k = 7;
      ctx.beginPath();
      ctx.moveTo(foot[0] + k, foot[1]);
      ctx.lineTo(foot[0] + k, foot[1] - k);
      ctx.lineTo(foot[0], foot[1] - k);
      ctx.stroke();
      for (const q of [(a[0] + foot[0]) / 2, (b[0] + foot[0]) / 2]) {
        ctx.beginPath();
        ctx.moveTo(q - 2, foot[1] - 5);
        ctx.lineTo(q + 2, foot[1] + 5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // the eye and the rays that reach it from the first and the last key point
    if (s.rays) {
      for (const i of [0, N === 5 ? 3 : 2]) {
        const r = reflectionPoint(s.eye, P[i], m);
        if (!r) continue;
        ray(ctx, S(P[i]), S(r), { color: p.ray, width: 2, every: 70 });
        ray(ctx, S(r), S(s.eye), { color: p.rayRefl, width: 2, every: 70 });
        if (i < shown) extension(ctx, S(r), S(I[i]), p.rayRefl);
      }
      eyeGlyph(ctx, p, S(s.eye), Math.PI, focused === 'eye');
    }

    drawShape(ctx, p, P, S, 'object', focused === 'obj');
    if (complete) drawShape(ctx, p, I, S, 'virtual');
    P.forEach((q, i) => {
      if (s.build || i === 0) pointMark(ctx, p, S(q), 'object', def.names[i]);
      if (i < shown && (s.build || i === 0)) pointMark(ctx, p, S(I[i]), 'image', `${def.names[i]}′`);
    });

    const status = !complete
      ? `נבנו ${shown} מתוך ${N} נקודות`
      : reversed
        ? 'הדמות: ישרה, באותו גודל, הפוכה ימין־שמאל'
        : 'הדמות: ישרה, באותו גודל';
    label(ctx, p, status, 14, view.h - 14, { color: p.ink, size: 13, align: 'left', weight: 700 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: Y1 - Y0, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) => {
    const pts = worldPoints(st);
    const mm = mirrorAt(st.shift);
    const d = sideOf(pts[0], mm);
    const what = st.shape === 'arrow' ? 'חץ' : 'האות F';
    const tiltText = st.tilt === 0 ? 'זקוף' : `נוטה ב־${Math.abs(st.tilt)}° ${st.tilt > 0 ? 'הרחק מהמראה' : 'אל המראה'}`;
    const built = st.build ? ` נבנו ${Math.min(st.points, SHAPES[st.shape].pts.length)} מתוך ${SHAPES[st.shape].pts.length} נקודות.` : '';
    const moved = Math.abs(st.shift) >= 0.5 ? ` המראה הוזזה ${fmt(Math.abs(st.shift))} ס"מ ${st.shift > 0 ? 'אל העצם' : 'הרחק מהעצם'}, והדמות זזה ${fmt(2 * Math.abs(st.shift))} ס"מ.` : '';
    return `${what} ${tiltText}. הנקודה A נמצאת ${fmt(d)} ס"מ לפני המראה, ודמותה A′ ${fmt(d)} ס"מ מאחוריה.${built}${moved}`;
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v) return;
    const V = viewOf(v);
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const w = toWorld(V, sx, sy) as Vec2;
    if (phase === 'down') {
      const cx = P.reduce((a, q) => a + q[0], 0) / N;
      const cy = P.reduce((a, q) => a + q[1], 0) / N;
      const c = toScreen(V, cx, cy);
      const eye = toScreen(V, s.eye[0], s.eye[1]);
      const mxs = toScreen(V, s.shift, 0)[0];
      const cand: [Target, number][] = [
        ['obj', Math.hypot(c[0] - sx, c[1] - sy) - 30],
        ['mirror', Math.abs(mxs - sx) - 4],
      ];
      if (s.rays) cand.push(['eye', Math.hypot(eye[0] - sx, eye[1] - sy) - 6]);
      cand.sort((a, b) => a[1] - b[1]);
      if (cand[0][1] > 40) return;
      const t = cand[0][0];
      drag.current = { target: t, grab: t === 'obj' ? [w[0] - s.pos[0], w[1] - s.pos[1]] : t === 'eye' ? [w[0] - s.eye[0], w[1] - s.eye[1]] : [w[0] - s.shift, 0] };
      setFocused(t);
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
      return;
    }
    const d = drag.current;
    if (phase === 'up') {
      if (d) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (!d) return;
    if (d.target === 'obj') setS((prev) => settle({ ...prev, pos: [w[0] - d.grab[0], w[1] - d.grab[1]] }));
    else if (d.target === 'eye') setS((prev) => settle({ ...prev, eye: [w[0] - d.grab[0], w[1] - d.grab[1]] }));
    else if (props.pickShift !== false) {
      // the mirror may not pass through the object
      const minX = Math.min(...P.map((q) => q[0]));
      setS((prev) => settle({ ...prev, shift: Math.min(w[0] - d.grab[0], minX - 1) }));
    }
  };

  const onKey = (e: KeyboardEvent) => {
    const order: Target[] = s.rays ? ['obj', 'mirror', 'eye'] : ['obj', 'mirror'];
    if (props.pickShift === false) order.splice(order.indexOf('mirror'), 1);
    const cur = focused && order.includes(focused) ? focused : 'obj';
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const next = order[(order.indexOf(cur) + 1) % order.length];
      setFocused(next);
      setLive(next === 'obj' ? 'נבחר העצם.' : next === 'mirror' ? 'נבחרה המראה.' : 'נבחרה העין.');
      return;
    }
    const step = e.shiftKey ? 5 : 1;
    let next = s;
    if (e.key === 'PageUp' || e.key === 'PageDown') next = settle({ ...s, tilt: s.tilt + (e.key === 'PageUp' ? 5 : -5) });
    else {
      const d: Record<string, Vec2> = { ArrowUp: [0, step], ArrowDown: [0, -step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
      if (!d[e.key]) return;
      const [dx, dy] = d[e.key];
      if (cur === 'obj') next = settle({ ...s, pos: [s.pos[0] + dx, s.pos[1] + dy] });
      else if (cur === 'eye') next = settle({ ...s, eye: [s.eye[0] + dx, s.eye[1] + dy] });
      else next = settle({ ...s, shift: Math.min(s.shift + dx, Math.min(...P.map((q) => q[0])) - 1) });
    }
    e.preventDefault();
    setFocused(cur);
    setS(next);
    setLive(describe(next));
  };

  const setPoints = (n: number) => {
    const next = settle({ ...s, build: true, points: n });
    setS(next);
    setLive(n >= N ? 'כל הנקודות נבנו: זו הדמות של העצם.' : `נבנתה הדמות של הנקודה ${def.names[n - 1] ?? ''}.`);
  };

  return (
    <SimShell
      fig={props.id}
      label={`מראה מישורית אנכית, ומולה ${describe(s)} ${complete ? (reversed ? 'הדמות ישרה, באותו גודל, והפוכה ימין־שמאל.' : 'הדמות ישרה ובאותו גודל.') : ''}`}
      canvasRef={canvasRef}
      aspect={(X1 - X0) / (Y1 - Y0)}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            מרחק A מהמראה: <b class="q">d = {fmt(dA)} ס"מ</b>
          </span>
          <span>
            מרחק A′ מהמראה: <b class="q">d′ = {fmt(dA)} ס"מ</b>
          </span>
          <span>
            מרחק A–A′: <b class="q">{fmt(2 * dA)} ס"מ</b>
          </span>
          <span>
            אורך העצם: <b class="q">{fmt(16)} ס"מ</b>, אורך הדמות: <b class="q">{complete ? `${fmt(length)} ס"מ` : '—'}</b>
          </span>
          <span>
            נטיית העצם: <b class="q"><bdi dir="ltr">{fmt(s.tilt, 0)}°</bdi></b>, נטיית הדמות: <b class="q"><bdi dir="ltr">{complete ? `${fmt(-s.tilt, 0)}°` : '—'}</bdi></b>
          </span>
          {Math.abs(s.shift) >= 0.5 && (
            <span>
              המראה זזה <b class="q"><bdi dir="ltr">x = {fmt(s.shift)}</bdi> ס"מ</b>, הדמות זזה <b class="q"><bdi dir="ltr">{fmt(jump)}</bdi> ס"מ</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <Slider label="נטיית העצם" min={-60} max={60} step={5} value={s.tilt} format={(v) => `${fmt(v, 0)}°`} onChange={(v) => setS(settle({ ...s, tilt: v }))} />
          {props.pickShift !== false && (
            <Slider
              label="הזזת המראה x"
              min={-16}
              max={16}
              step={1}
              value={s.shift}
              format={(v) => `${fmt(v)} ס"מ`}
              onChange={(v) => setS(settle({ ...s, shift: Math.min(v, Math.min(...P.map((q) => q[0])) - 1) }))}
            />
          )}
          <div class="group" role="group" aria-label="העצם והבנייה">
            {props.pickShape !== false && (
              <>
                <Toggle label="חץ" on={s.shape === 'arrow'} onChange={() => setS(settle({ ...s, shape: 'arrow', points: Math.min(s.points, 3) }))} />
                <Toggle label="האות F" on={s.shape === 'F'} onChange={() => setS(settle({ ...s, shape: 'F' }))} />
              </>
            )}
            <button type="button" class="toggle" onClick={() => setPoints(s.build ? s.points + 1 : 1)} disabled={s.build && s.points >= N}>
              בנו את הנקודה הבאה
            </button>
            <button type="button" class="toggle" onClick={() => setPoints(0)}>
              מחקו את הבנייה
            </button>
            <Toggle label="עין וקרניים" on={s.rays} onChange={(v) => setS(settle({ ...s, rays: v }))} />
          </div>
          <p class="hint">גררו את העצם, את המראה או את העין. במקלדת: Enter בוחר מה להזיז, החצים מזיזים, PageUp ו־PageDown מטים את העצם.</p>
        </>
      }
    />
  );
}
