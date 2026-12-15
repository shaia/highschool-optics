/**
 * The laws of reflection (lesson 2.1), in two modes.
 *
 * `plane`: a laser shines on a plane mirror. The normal at the hit point is dashed; the angle of incidence
 * θ₁ and the angle of reflection θ₁′ are marked from it, and (on request) the angles to the mirror's surface
 * too, so the two ways of measuring can be compared. The student drags the laser around the hit point
 * (it cannot go behind the mirror), or drags an end of the mirror to tilt it; with the keyboard the arrows
 * turn the laser and PageUp/PageDown tilt the mirror. `stage` (0–3) builds the drawing of the reflected ray
 * step by step: the incident ray, then the normal, then θ₁, then θ₁′ and the reflected ray.
 *
 * `space`: the same reflection seen in perspective, a horizontal mirror and a laser that may come from any
 * direction (azimuth). The plane of incidence (the normal and the incident ray) is shaded: the reflected
 * ray always lies in it, on the other side of the normal. Dragging turns the view; seen edge-on, the plane
 * is a line and the three rays fall on one line. `ghost` adds a ray that leaves at the right angle but out
 * of the plane, which is not where the light goes.
 *
 * Physics from physics/mirror (reflectDir, incidenceAngle, rotateMirror) and physics/reflection-law.
 * Steps drive it with { angle, tilt, surface, stage } (plane) or { angle, azimuth, view, plane, ghost } (space).
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { frontNormal, reflectDir, rotateMirror, type Mirror } from '~/physics/mirror';
import { angleToNormal3, coplanarity, deg, incomingFrom, rad, reflectDir3, reflectionAngles } from '~/physics/reflection-law';
import { add3, scale3, type Vec2, type Vec3 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { angleArc, laser, mirrorGlyph, normalLine, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

const TASK_LABEL: Record<string, string> = {
  normal: 'כוונו את הלייזר בניצב למראה, בזווית פגיעה 0. לאן הולכת הקרן המוחזרת?',
  'right-angle': 'מצאו זווית פגיעה שבה הקרן המוחזרת ניצבת לקרן הפוגעת.',
  tilt: 'הטו את המראה ב־20° לפחות. האם הזוויות עדיין שוות?',
  surface: 'כוונו את הקרן כך שתיצור 20° עם המראה. מהי זווית הפגיעה?',
  turn: 'שנו את הכיוון שממנו מגיע הלייזר ב־90° לפחות. לאן עבר מישור הפגיעה?',
  edge: 'סובבו את המבט עד שמישור הפגיעה נראה כקו. מה קרה לשלוש הקרניים?',
};

const PRIME = '′';
const TH1 = 'θ₁';
const TH1P = `θ₁${PRIME}`;

type Mode = 'plane' | 'space';

interface State {
  /** angle of incidence [deg], signed: + puts the laser on the left of the normal (plane) */
  angle: number;
  /** tilt of the mirror [deg], counter-clockwise (plane) */
  tilt: number;
  /** show the angles to the mirror's surface (plane) */
  surface: boolean;
  /** how much of the construction is drawn: 0 ray, 1 + normal, 2 + θ₁, 3 + reflected ray (plane) */
  stage: number;
  /** the direction the laser comes from, seen from above [deg] (space) */
  azimuth: number;
  /** the direction we look from, seen from above [deg] (space) */
  view: number;
  /** shade the plane of incidence (space) */
  plane: boolean;
  /** show a wrong ray: right angle, out of the plane (space) */
  ghost: boolean;
}

export interface ReflectionLawProps {
  id: string;
  mode?: Mode;
  angle?: number;
  tilt?: number;
  surface?: boolean;
  stage?: number;
  azimuth?: number;
  view?: number;
  plane?: boolean;
  ghost?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const clampAngle = (a: number, mode: Mode) => (mode === 'space' ? clamp(Math.round(Math.abs(a)), 0, 85) : clamp(Math.round(a), -85, 85));
const clampTilt = (t: number) => clamp(Math.round(t), -35, 35);
const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

const initial = (p: ReflectionLawProps): State => ({
  angle: clampAngle(p.angle ?? 40, p.mode ?? 'plane'),
  tilt: clampTilt(p.tilt ?? 0),
  surface: p.surface ?? false,
  stage: p.stage ?? 3,
  azimuth: p.azimuth ?? 200,
  view: p.view ?? -55,
  plane: p.plane ?? true,
  ghost: p.ghost ?? false,
});

/** plane mode: the world window [m-ish units], the hit point at the origin */
const PW = 2.4;
const PH = 1.8;
const P_OY = 0.62;
const LASER_R = 0.92;
const OUT_R = 1.02;
const MIRROR_HALF = 1.0;

/** space mode */
const SW = 3.0;
const SH = 2.25;
const S_OY = 0.45;
const ELEV = rad(24);
const SQ = 1.0;

/** screen angle (canvas, y down) of a world direction */
const scr = (v: Vec2) => Math.atan2(-v[1], v[0]);
const rot = (v: Vec2, a: number): Vec2 => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];

export default function ReflectionLaw(props: ReflectionLawProps) {
  const mode: Mode = props.mode ?? 'plane';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState<'laser' | 'mirror' | null>(null);
  const drag = useRef<{ what: 'laser' | 'mirror' | 'view'; x: number; view: number } | null>(null);
  const start = useRef(initial(props));
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          angle: typeof st.angle === 'number' ? clampAngle(st.angle, mode) : prev.angle,
          tilt: typeof st.tilt === 'number' ? clampTilt(st.tilt) : prev.tilt,
          surface: typeof st.surface === 'boolean' ? st.surface : prev.surface,
          stage: typeof st.stage === 'number' ? clamp(Math.round(st.stage), 0, 3) : prev.stage,
          azimuth: typeof st.azimuth === 'number' ? st.azimuth : prev.azimuth,
          view: typeof st.view === 'number' ? st.view : prev.view,
          plane: typeof st.plane === 'boolean' ? st.plane : prev.plane,
          ghost: typeof st.ghost === 'boolean' ? st.ghost : prev.ghost,
        }));
      }),
    [props.id, mode],
  );

  /* ---- plane-mode physics */
  const mirror: Mirror = rotateMirror({ a: [-MIRROR_HALF, 0], b: [MIRROR_HALF, 0] }, rad(s.tilt), [0, 0]);
  const n = frontNormal(mirror);
  const toLaser = rot(n, rad(s.angle));
  const dIn: Vec2 = [-toLaser[0], -toLaser[1]];
  const dOut = reflectDir(dIn, mirror);
  const A = reflectionAngles(dIn, mirror);

  /* ---- space-mode physics */
  const up: Vec3 = [0, 0, 1];
  const d3 = incomingFrom(s.angle, s.azimuth);
  const r3 = reflectDir3(d3, up);
  const th1s = angleToNormal3(d3, up);
  const th1ps = angleToNormal3(r3, up);
  const offPlane = Math.abs(coplanarity([-d3[0], -d3[1], -d3[2]], up, r3));
  const edgeOn = Math.abs(wrap(s.view - s.azimuth)) < 4 || Math.abs(wrap(s.view - s.azimuth - 180)) < 4;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (mode === 'plane') {
      if (s.angle === 0) mark('normal');
      if (Math.abs(Math.abs(s.angle) - 45) < 0.5) mark('right-angle');
      if (Math.abs(s.tilt) >= 20 && Math.abs(s.angle) >= 10) mark('tilt');
      if (Math.abs(Math.abs(s.angle) - 70) < 0.5) mark('surface');
    } else {
      if (Math.abs(wrap(s.azimuth - start.current.azimuth)) >= 90) mark('turn');
      if (edgeOn && s.angle >= 10) mark('edge');
    }
  }, [s, mode, edgeOn, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing: plane */
  const viewPlane = (v: View): View => ({ ...v, ox: 0, oy: P_OY, ppm: Math.min(v.w / PW, v.h / PH) });

  const drawPlane = (ctx: CanvasRenderingContext2D, view: View, p: Palette) => {
    const V = viewPlane(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const O = S([0, 0]);
    mirrorGlyph(ctx, p, S(mirror.a), S(mirror.b), n[0], -n[1], focused === 'mirror');
    const Lw: Vec2 = [toLaser[0] * LASER_R, toLaser[1] * LASER_R];
    const Lpt = S(Lw);
    ray(ctx, Lpt, O, { color: p.ray, every: 110 });
    if (s.stage >= 1) normalLine(ctx, p, O, n[0], -n[1], view.h * 0.5);
    if (s.stage >= 1) {
      const nl = S([n[0] * 1.12, n[1] * 1.12]);
      label(ctx, p, 'האנך', nl[0] + 26, nl[1] + 6, { color: p.normal || p.ink2, size: 12, weight: 700 });
    }
    if (s.stage >= 3) ray(ctx, O, S([dOut[0] * OUT_R, dOut[1] * OUT_R]), { color: p.rayRefl, every: 110 });
    laser(ctx, p, Lpt, Math.atan2(O[1] - Lpt[1], O[0] - Lpt[0]), focused === 'laser');
    // the hit point
    ctx.save();
    ctx.fillStyle = p.ink;
    ctx.beginPath();
    ctx.arc(O[0], O[1], 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (Math.abs(s.angle) >= 2) {
      if (s.stage >= 2) angleArc(ctx, p, O, scr(n), scr(toLaser), 52, p.ray, TH1);
      if (s.stage >= 3) angleArc(ctx, p, O, scr(n), scr(dOut), 40, p.rayRefl, TH1P);
    }
    if (s.surface && s.stage >= 3) {
      // the angles to the mirror's surface, on each ray's own side
      const t: Vec2 = [n[1], -n[0]];
      const side = (v: Vec2): Vec2 => (v[0] * t[0] + v[1] * t[1] >= 0 ? t : [-t[0], -t[1]]);
      const g = Math.round(A.toSurface);
      angleArc(ctx, p, O, scr(side(toLaser)), scr(toLaser), 84, p.ink3, `${g}°`);
      angleArc(ctx, p, O, scr(side(dOut)), scr(dOut), 84, p.ink3, `${g}°`);
    }
    // what the figure shows, bottom left (the top-right corner belongs to the reset and fullscreen buttons)
    const lines =
      s.stage >= 3
        ? [`${TH1} = ${ltr(`${Math.round(A.incidence)}°`)}`, `${TH1P} = ${ltr(`${Math.round(A.reflection)}°`)}`]
        : [`${TH1} = ${s.stage >= 2 ? ltr(`${Math.round(A.incidence)}°`) : '?'}`];
    lines.forEach((tx, i) => label(ctx, p, tx, 14, view.h - 16 - 20 * (lines.length - 1 - i), { color: i === 0 ? p.ray : p.rayRefl, size: 14, weight: 700, align: 'left' }, false));
    // at the right end: the angle readout owns the bottom-left corner
    label(ctx, p, 'מראה', S(mirror.b)[0] - 4, S(mirror.b)[1] + 22, { color: p.ink2, size: 12, weight: 700, align: 'right' });
  };

  /* ---------------------------------------------------------------- drawing: space */
  const viewSpace = (v: View): View => ({ ...v, ox: 0, oy: S_OY, ppm: Math.min(v.w / SW, v.h / SH) });
  const project = (P: Vec3): Vec2 => {
    const psi = rad(s.view);
    const r: Vec3 = [-Math.sin(psi), Math.cos(psi), 0];
    const u: Vec3 = [-Math.cos(psi) * Math.sin(ELEV), -Math.sin(psi) * Math.sin(ELEV), Math.cos(ELEV)];
    return [P[0] * r[0] + P[1] * r[1], P[0] * u[0] + P[1] * u[1] + P[2] * u[2]];
  };

  const drawSpace = (ctx: CanvasRenderingContext2D, view: View, p: Palette) => {
    const V = viewSpace(view);
    const S3 = (P: Vec3): Pt => {
      const q = project(P);
      return toScreen(V, q[0], q[1]);
    };
    const poly = (pts: Vec3[], fill: string, stroke: string, dash: number[] = []) => {
      ctx.save();
      ctx.beginPath();
      pts.forEach((P, i) => {
        const [x, y] = S3(P);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.4;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.restore();
    };
    // the mirror: a silvered square on the floor
    poly(
      [
        [-SQ, -SQ, 0],
        [SQ, -SQ, 0],
        [SQ, SQ, 0],
        [-SQ, SQ, 0],
      ],
      withAlpha(p.ink3, 0.18),
      p.ink2,
    );
    const ph = rad(s.azimuth);
    const u: Vec3 = [Math.cos(ph), Math.sin(ph), 0];
    const H = 1.3;
    if (s.plane) {
      poly([scale3(u, -1.3), scale3(u, 1.3), add3(scale3(u, 1.3), [0, 0, H]), add3(scale3(u, -1.3), [0, 0, H])], withAlpha(p.accent, 0.12), withAlpha(p.accent, 0.7), [6, 4]);
      const lab = S3(add3(scale3(u, -1.2), [0, 0, H * 0.92]));
      label(ctx, p, 'מישור הפגיעה', lab[0], lab[1], { color: p.accent, size: 12, weight: 700 });
    }
    const O = S3([0, 0, 0]);
    const top = S3([0, 0, 1.35]);
    ctx.save();
    ctx.strokeStyle = p.normal;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(O[0], O[1]);
    ctx.lineTo(top[0], top[1]);
    ctx.stroke();
    ctx.restore();
    // beside the tip, not above it: the laser often hangs right above the normal
    label(ctx, p, 'האנך', top[0] + 10, top[1] + 4, { color: p.ink2, size: 12, weight: 700, align: 'left' });

    const Lpos: Vec3 = scale3(d3, -1.25);
    const Lpt = S3(Lpos);
    ray(ctx, Lpt, O, { color: p.ray, every: 90 });
    const Rend = S3(scale3(r3, 1.35));
    ray(ctx, O, Rend, { color: p.rayRefl, every: 90 });
    if (s.ghost) {
      // equal angle to the normal, but turned 50° out of the plane of incidence: not the reflected ray
      const g = incomingFrom(s.angle, s.azimuth + 180 + 50);
      const ge = S3(scale3([-g[0], -g[1], -g[2]], 1.2));
      ray(ctx, O, ge, { color: p.ink3, every: 0, dash: [4, 5], width: 2 });
      label(ctx, p, 'לא כאן', ge[0], ge[1] - 14, { color: p.ink2, size: 12, weight: 700 });
    }
    laser(ctx, p, Lpt, Math.atan2(O[1] - Lpt[1], O[0] - Lpt[0]));
    // the angles, drawn in the plane of incidence
    const arc3 = (dir: Vec3, r: number, color: string, text: string) => {
      const h: Vec3 = [dir[0], dir[1], 0];
      const hl = Math.hypot(h[0], h[1]);
      if (hl < 1e-6) return;
      const hu: Vec3 = [h[0] / hl, h[1] / hl, 0];
      const th = Math.acos(clamp(dir[2], -1, 1));
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const a = (th * i) / 24;
        const [x, y] = S3([hu[0] * Math.sin(a) * r, hu[1] * Math.sin(a) * r, Math.cos(a) * r]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
      const [x, y] = S3([hu[0] * Math.sin(th / 2) * (r + 0.14), hu[1] * Math.sin(th / 2) * (r + 0.14), Math.cos(th / 2) * (r + 0.14)]);
      label(ctx, p, text, x, y, { color, size: 13, weight: 700 }, false);
    };
    if (s.angle >= 3) {
      arc3([-d3[0], -d3[1], -d3[2]], 0.42, p.ray, TH1);
      arc3(r3, 0.32, p.rayRefl, TH1P);
    }
    label(ctx, p, 'מראה', S3([SQ, -SQ, 0])[0], S3([SQ, -SQ, 0])[1] + 16, { color: p.ink2, size: 12, weight: 700 });
    label(ctx, p, edgeOn ? 'המישור נראה מהצד: הקרניים והאנך על קו אחד' : 'גררו כדי לסובב את המבט', 14, view.h - 16, { color: edgeOn ? p.accent : p.ink2, size: 13, weight: 700, align: 'left' });
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => (mode === 'plane' ? drawPlane(ctx, view, p) : drawSpace(ctx, view, p));

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: mode === 'plane' ? PW : SW, worldHeight: mode === 'plane' ? PH : SH, animate: false });
  useEffect(invalidate, [s, focused, mode]);

  const describe = (st: State) => {
    if (mode === 'space') return `זווית הפגיעה ${st.angle} מעלות, הלייזר מגיע מכיוון ${Math.round(wrap(st.azimuth))} מעלות במבט מלמעלה.`;
    return `זווית הפגיעה ${Math.abs(st.angle)} מעלות, המראה מוטה ב־${Math.abs(st.tilt)} מעלות.`;
  };

  const set = (patch: Partial<State>, say = true) => {
    const next = { ...s, ...patch };
    setS(next);
    if (say) setLive(describe(next));
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (mode === 'space') {
      if (phase === 'down') {
        drag.current = { what: 'view', x: sx, view: s.view };
        c.setPointerCapture(e.pointerId);
        return;
      }
      if (drag.current) setS((prev) => ({ ...prev, view: wrap(drag.current!.view - (sx - drag.current!.x) * 0.5) }));
      return;
    }
    const V = viewPlane(v);
    const w = toWorld(V, sx, sy) as Vec2;
    if (phase === 'down') {
      const ends = [mirror.a, mirror.b].map((q) => toScreen(V, q[0], q[1]));
      const nearEnd = ends.some(([x, y]) => Math.hypot(x - sx, y - sy) < 26);
      drag.current = { what: nearEnd ? 'mirror' : 'laser', x: sx, view: 0 };
      setFocused(drag.current.what === 'mirror' ? 'mirror' : 'laser');
      c.setPointerCapture(e.pointerId);
    }
    if (!drag.current) return;
    if (drag.current.what === 'mirror') {
      // the end follows the pointer: the mirror's direction is the line from the hit point to the pointer
      let a = deg(Math.atan2(w[1], w[0]));
      if (a > 90) a -= 180;
      if (a < -90) a += 180;
      setS((prev) => ({ ...prev, tilt: clampTilt(a) }));
      return;
    }
    // the laser: its angle from the normal; it stays in front of the mirror
    const nn = frontNormal(mirror);
    const along = Math.max(0.02, w[0] * nn[0] + w[1] * nn[1]);
    const across = w[0] * nn[1] - w[1] * nn[0];
    setS((prev) => ({ ...prev, angle: clampAngle(-deg(Math.atan2(across, along)), 'plane') }));
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    if (mode === 'space') {
      if (e.key === 'ArrowLeft') set({ azimuth: wrap(s.azimuth + 5 * (e.shiftKey ? 3 : 1)) });
      else if (e.key === 'ArrowRight') set({ azimuth: wrap(s.azimuth - 5 * (e.shiftKey ? 3 : 1)) });
      else if (e.key === 'ArrowUp') set({ angle: clampAngle(s.angle + step, mode) });
      else if (e.key === 'ArrowDown') set({ angle: clampAngle(s.angle - step, mode) });
      else if (e.key === 'PageUp') set({ view: wrap(s.view + 5) });
      else if (e.key === 'PageDown') set({ view: wrap(s.view - 5) });
      else return;
      e.preventDefault();
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') set({ angle: clampAngle(s.angle + step, mode) });
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') set({ angle: clampAngle(s.angle - step, mode) });
    else if (e.key === 'PageUp') set({ tilt: clampTilt(s.tilt + (e.shiftKey ? 5 : 1)) });
    else if (e.key === 'PageDown') set({ tilt: clampTilt(s.tilt - (e.shiftKey ? 5 : 1)) });
    else return;
    setFocused('laser');
    e.preventDefault();
  };

  const reset = () => {
    setS(initial(props));
    setLive('האיור אופס.');
  };

  if (mode === 'space') {
    return (
      <SimShell
        fig={props.id}
        label={`מראה אופקית במבט מהצד ומלמעלה. לייזר מגיע בזווית פגיעה ${s.angle} מעלות. הקרן המוחזרת יוצאת באותה זווית מהאנך, בצד השני שלו, ונמצאת במישור אחד עם הקרן הפוגעת ועם האנך${s.plane ? ', המישור המוצלל' : ''}.${edgeOn ? ' המישור נראה מהצד, ולכן שלוש הקרניים נראות על קו אחד.' : ''}`}
        canvasRef={canvasRef}
        aspect={SW / SH}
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
              <b class="q">θ₁ = {Math.round(th1s)}°</b>
            </span>
            <span>
              <b class="q">θ₁′ = {Math.round(th1ps)}°</b>
            </span>
            <span>
              הקרן המוחזרת במישור הפגיעה: <b class="q">{offPlane < 1e-6 ? 'כן' : 'לא'}</b>
            </span>
          </>
        }
        controls={
          <>
            <Slider label="זווית הפגיעה" min={0} max={85} step={1} value={s.angle} format={(v) => `${v}°`} onChange={(v) => set({ angle: clampAngle(v, mode) })} />
            <Slider label="הכיוון שממנו מגיע הלייזר" min={-180} max={180} step={5} value={wrap(s.azimuth)} format={(v) => `${v}°`} onChange={(v) => set({ azimuth: v })} />
            <Slider label="כיוון המבט" min={-180} max={180} step={5} value={wrap(s.view)} format={(v) => `${v}°`} onChange={(v) => set({ view: v }, false)} />
            <div class="group" role="group" aria-label="תצוגה">
              <Toggle label="מישור הפגיעה" on={s.plane} onChange={(v) => set({ plane: v }, false)} />
              <Toggle label="קרן מחוץ למישור" on={s.ghost} onChange={(v) => set({ ghost: v }, false)} />
            </div>
            <p class="hint">גררו את האיור כדי לסובב את המבט. במקלדת: חץ ימינה ושמאלה מסובבים את הלייזר סביב האנך, חץ למעלה ולמטה משנים את זווית הפגיעה, PageUp ו־PageDown מסובבים את המבט.</p>
          </>
        }
      />
    );
  }

  const shown = s.stage >= 3;
  return (
    <SimShell
      fig={props.id}
      label={`לייזר פוגע במראה מישורית${s.tilt ? ` מוטה ב־${Math.abs(s.tilt)} מעלות` : ''}. זווית הפגיעה ${Math.round(A.incidence)} מעלות מהאנך${shown ? `, והקרן המוחזרת יוצאת בזווית ${Math.round(A.reflection)} מעלות מהאנך, בצד השני שלו` : '. הקרן המוחזרת עוד לא שורטטה'}.${s.surface ? ` הזווית בין כל קרן למראה היא ${Math.round(A.toSurface)} מעלות.` : ''}`}
      canvasRef={canvasRef}
      aspect={PW / PH}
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
            <b class="q">θ₁ = {Math.round(A.incidence)}°</b>
          </span>
          <span>
            <b class="q">θ₁′ = {shown ? `${Math.round(A.reflection)}°` : '?'}</b>
          </span>
          <span>
            בין הקרן הפוגעת למראה: <b class="q">{Math.round(A.toSurface)}°</b>
          </span>
          <span>
            בין הקרן הפוגעת לקרן המוחזרת: <b class="q">{shown ? `${Math.round(A.between)}°` : '?'}</b>
          </span>
        </>
      }
      controls={
        <>
          <Slider label="זווית הפגיעה" min={-85} max={85} step={1} value={s.angle} format={(v) => `${Math.abs(v)}°`} onChange={(v) => set({ angle: clampAngle(v, mode) })} />
          <Slider label="הטיית המראה" min={-35} max={35} step={1} value={s.tilt} format={(v) => `${Math.abs(v)}°`} onChange={(v) => set({ tilt: clampTilt(v) })} />
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="זוויות למשטח המראה" on={s.surface} onChange={(v) => set({ surface: v }, false)} />
            {!shown && <Toggle label="הראו את הקרן המוחזרת" on={false} onChange={() => set({ stage: 3 })} />}
          </div>
          <p class="hint">גררו את הלייזר, או קצה של המראה כדי להטות אותה. במקלדת: החצים מסובבים את הלייזר, PageUp ו־PageDown מטים את המראה.</p>
        </>
      }
    />
  );
}
