/**
 * The parallel-sided slab (lesson 4.3): a laser beam crosses a slab of thickness t and index n in air.
 *
 * The beam bends toward the normal as it enters and away from it as it leaves; the two faces are parallel,
 * so the angle inside is the same at both faces and the beam leaves parallel to the incident beam, shifted
 * sideways. The incident beam is extended (dotted) through the slab, and the lateral shift d is drawn as the
 * perpendicular distance between the two parallel lines. A faint reflected ray at the top face carries its
 * honest share of the power. The laser is dragged around the entry point or turned with the arrow keys.
 * The path and the shift come from physics/depth.ts (slabPath); this file only draws.
 *
 * Steps drive it with { angle, t, n }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { slabPath } from '~/physics/depth';
import { deg, rad, reflectance } from '~/physics/refraction';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo } from './core/canvas';
import { arrow } from './core/ink';
import { angleArc, extension, indexTint, laser, medium, normalLine, ray } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

/** world units are centimetres: the top face of the slab is y = TOP */
const TOP = 2.2;
const LASER_R = 3.6;
const T_MIN = 0.5;
const T_MAX = 6;

const PRESETS = [
  { he: 'מים', n: 1.33 },
  { he: 'זכוכית', n: 1.5 },
  { he: 'יהלום', n: 2.42 },
] as const;

const TASK_LABEL: Record<string, string> = {
  zero: 'שלחו את האלומה בניצב ללוח. כמה היא מוסטת?',
  thick: 'הכפילו את עובי הלוח. מה קרה להסטה הצידית?',
  same: 'קבעו ללוח מקדם שבירה 1. מה קרה למסלול?',
  grazing: 'הגדילו את זווית הפגיעה מעל 80°. לאיזה ערך מתקרבת ההסטה?',
};

interface State {
  /** incidence angle [deg] */
  angle: number;
  /** thickness [cm] */
  t: number;
  n: number;
}

export interface SlabShiftProps {
  id: string;
  angle?: number;
  t?: number;
  n?: number;
  tasks?: string[];
}

const clampAngle = (a: number) => Math.max(0, Math.min(85, Math.round(a)));
const clampT = (x: number) => Math.max(T_MIN, Math.min(T_MAX, Math.round(x * 10) / 10));
const fmt = (x: number, d = 2) => x.toFixed(d);

const initial = (p: SlabShiftProps): State => ({ angle: clampAngle(p.angle ?? 40), t: clampT(p.t ?? 3), n: p.n ?? 1.5 });

export default function SlabShift(props: SlabShiftProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const startT = useRef(s.t);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          angle: typeof st.angle === 'number' ? clampAngle(st.angle) : prev.angle,
          t: typeof st.t === 'number' ? clampT(st.t) : prev.t,
          n: typeof st.n === 'number' ? st.n : prev.n,
        }));
      }),
    [props.id],
  );

  /* ---- physics of the current state (physics/depth) */
  const th1 = rad(s.angle);
  const path = slabPath([{ t: s.t, n: s.n }], th1)!;
  const th2 = path.inside[0];
  const d = path.shift;
  const R = reflectance(1, s.n, th1);

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (s.angle === 0 && s.n > 1.01) mark('zero');
    if (s.t >= 2 * startT.current - 0.05 && s.angle >= 10 && s.n > 1.01) mark('thick');
    if (Math.abs(s.n - 1) < 0.005) mark('same');
    if (s.angle >= 80 && s.n > 1.01) mark('grazing');
  }, [s, props.id, props.tasks]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (x: number, y: number) => toScreen(view, x, y);
    const left = -view.w / 2 / view.ppm;
    const right = view.w / 2 / view.ppm;
    const bottomY = TOP - s.t;

    // ---- the slab between two parallel faces, air above and below
    medium(ctx, [S(left, TOP), S(right, TOP), S(right, bottomY), S(left, bottomY)], indexTint(p.glassFill, s.n), s.n > 1.001 ? p.ink2 : 'transparent');

    // the entry point is placed so the whole path stays centred
    const x0 = -(s.t * Math.tan(th2)) / 2;
    const P0: [number, number] = [x0, TOP];
    const E: [number, number] = [x0 + path.points[1][0], TOP + path.points[1][1]];
    const u: [number, number] = [Math.sin(th1), -Math.cos(th1)];
    const far = 9;
    const P0s = S(...P0);
    const Es = S(...E);

    normalLine(ctx, p, P0s, 0, 1, 1.6 * view.ppm);
    normalLine(ctx, p, Es, 0, 1, 1.6 * view.ppm);

    // ---- the incident ray extended through the slab: where the beam would go without it
    extension(ctx, P0s, S(P0[0] + u[0] * (s.t / Math.cos(th1) + far), P0[1] + u[1] * (s.t / Math.cos(th1) + far)), p.ray);

    // ---- incident, reflected (faint), inside, emerging
    const L: [number, number] = [P0[0] - u[0] * LASER_R, P0[1] - u[1] * LASER_R];
    const Ls = S(...L);
    ray(ctx, Ls, P0s, { color: p.ray, power: 1 });
    ray(ctx, P0s, S(P0[0] + Math.sin(th1) * 3, P0[1] + Math.cos(th1) * 3), { color: p.rayRefl, power: R });
    ray(ctx, P0s, Es, { color: p.rayTrans, power: 1 - R, every: 60 });
    const out = S(E[0] + u[0] * far, E[1] + u[1] * far);
    ray(ctx, Es, out, { color: p.rayTrans, power: (1 - R) * (1 - R) });
    laser(ctx, p, Ls, Math.atan2(P0s[1] - Ls[1], P0s[0] - Ls[0]), focused);

    // ---- angles at both faces
    if (s.angle >= 2) {
      const ang = (a: readonly [number, number], b: readonly [number, number]) => Math.atan2(b[1] - a[1], b[0] - a[0]);
      angleArc(ctx, p, P0s, -Math.PI / 2, ang(P0s, Ls), 44, p.ray, 'θ₁');
      if (s.n > 1.001) {
        angleArc(ctx, p, P0s, Math.PI / 2, ang(P0s, Es), 40, p.rayTrans, 'θ₂');
        angleArc(ctx, p, Es, -Math.PI / 2, ang(Es, P0s), 40, p.rayTrans, 'θ₂');
      }
      angleArc(ctx, p, Es, Math.PI / 2, ang(Es, out), 44, p.rayTrans, 'θ₁');
    }

    // ---- the lateral shift: from the exit point, perpendicular to the extended incident ray
    if (d * view.ppm > 3) {
      const k = (E[0] - P0[0]) * u[0] + (E[1] - P0[1]) * u[1];
      const F: [number, number] = [P0[0] + u[0] * k, P0[1] + u[1] * k];
      // move the marker down the two parallel lines, below the slab, where it is not crowded
      const off = Math.min(5, 1.5 / Math.max(0.2, Math.cos(th1)));
      const A = S(E[0] + u[0] * off, E[1] + u[1] * off);
      const B = S(F[0] + u[0] * off, F[1] + u[1] * off);
      arrow(ctx, (A[0] + B[0]) / 2, (A[1] + B[1]) / 2, A[0], A[1], { color: p.accent, width: 1.8, head: 8 });
      arrow(ctx, (A[0] + B[0]) / 2, (A[1] + B[1]) / 2, B[0], B[1], { color: p.accent, width: 1.8, head: 8 });
      label(ctx, p, 'd', (A[0] + B[0]) / 2 - 12, (A[1] + B[1]) / 2 - 10, { color: p.accent, size: 15, weight: 700 }, false);
    }

    // ---- thickness bar at the left edge of the slab
    const tx = S(left + 0.9, TOP);
    const bx = S(left + 0.9, bottomY);
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(tx[0], tx[1]);
    ctx.lineTo(bx[0], bx[1]);
    ctx.moveTo(tx[0] - 5, tx[1]);
    ctx.lineTo(tx[0] + 5, tx[1]);
    ctx.moveTo(bx[0] - 5, bx[1]);
    ctx.lineTo(bx[0] + 5, bx[1]);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 't', tx[0] + 12, (tx[1] + bx[1]) / 2, { color: p.ink2, size: 14, weight: 700 }, false);

    // ---- names on the left: the top-right corner belongs to the reset and fullscreen buttons
    label(ctx, p, 'אוויר', 14, 18, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, `הלוח: n = ${fmt(s.n)}`, 14, view.h - 18, { color: p.ink2, size: 13, align: 'left' });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 16, worldHeight: 12, animate: false });
  useEffect(invalidate, [s, focused]);

  const setAngle = (a: number) => setS((prev) => ({ ...prev, angle: clampAngle(a) }));

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const [wx, wy] = toWorld(v, e.clientX - r.left, e.clientY - r.top);
    if (phase === 'down') {
      drag.current = true;
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      drag.current = false;
      setLive(`זווית הפגיעה ${s.angle} מעלות. ההסטה הצידית ${fmt(d)} סנטימטר.`);
      return;
    }
    if (!drag.current) return;
    const x0 = -(s.t * Math.tan(th2)) / 2;
    // the laser stays above the slab, on the left of the normal
    setAngle(deg(Math.atan2(x0 - wx, Math.max(0.05, wy - TOP))));
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') setAngle(s.angle + step);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') setAngle(s.angle - step);
    else return;
    e.preventDefault();
  };

  const desc =
    s.n < 1.005
      ? `אלומה פוגעת בזווית ${s.angle} מעלות בלוח שמקדם השבירה שלו 1, כמו אוויר: היא עוברת ישר, בלי הסטה.`
      : `אלומה פוגעת בזווית ${s.angle} מעלות בלוח שעוביו ${fmt(s.t, 1)} סנטימטר ומקדם השבירה שלו ${fmt(s.n)}. בתוך הלוח היא בזווית ${deg(th2).toFixed(1)} מעלות מהאנך, והיא יוצאת בזווית ${s.angle} מעלות, מקבילה לאלומה הפוגעת ומוסטת הצידה ב־${fmt(d)} סנטימטר.`;

  return (
    <SimShell
      fig={props.id}
      label={desc}
      canvasRef={canvasRef}
      aspect={4 / 3}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => {
        setFocused(true);
        onPointer(e, 'down');
      }}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            <b class="q">θ₁ = {s.angle}°</b>
          </span>
          <span>
            בתוך הלוח: <b class="q">θ₂ = {deg(th2).toFixed(1)}°</b>
          </span>
          <span>
            יציאה: <b class="q">{deg(path.exit).toFixed(1)}°</b>
          </span>
          <span>
            הסטה צידית: <b class="q">d = {fmt(d)} cm</b>
          </span>
          <span>
            דרך בתוך הלוח: <b class="q">{fmt(path.length)} cm</b>
          </span>
        </>
      }
      controls={
        <>
          <Slider
            label="זווית הפגיעה"
            min={0}
            max={85}
            step={1}
            value={s.angle}
            format={(v) => `${v}°`}
            onChange={(v) => {
              setAngle(v);
              setLive(`זווית הפגיעה ${v} מעלות.`);
            }}
          />
          <Slider
            label="עובי הלוח"
            min={T_MIN}
            max={T_MAX}
            step={0.1}
            value={s.t}
            format={(v) => `${v.toFixed(1)} cm`}
            onChange={(v) => {
              setS({ ...s, t: clampT(v) });
              setLive(`עובי הלוח ${v.toFixed(1)} סנטימטר.`);
            }}
          />
          <Slider
            label="מקדם השבירה של הלוח"
            min={1}
            max={2.5}
            step={0.01}
            value={s.n}
            format={(v) => v.toFixed(2)}
            onChange={(v) => {
              setS({ ...s, n: v });
              setLive(`מקדם השבירה של הלוח ${v.toFixed(2)}.`);
            }}
          />
          <div class="group" role="group" aria-label="חומר הלוח">
            {PRESETS.map((m) => (
              <Toggle
                key={m.he}
                label={m.he}
                on={Math.abs(s.n - m.n) < 0.001}
                onChange={() => {
                  setS({ ...s, n: m.n });
                  setLive(`לוח של ${m.he}, מקדם שבירה ${m.n}.`);
                }}
              />
            ))}
          </div>
        </>
      }
    />
  );
}
