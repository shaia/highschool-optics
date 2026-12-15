/**
 * Smooth and rough surfaces (lesson 2.1). A lamp sends a wide parallel beam onto a surface at 35° from
 * the normal. A smooth surface is one plane mirror: every ray leaves in the same direction, so an eye sees
 * light only inside the reflected beam (a glare: the lamp seen in the surface), and nothing elsewhere. A
 * rough surface is a row of tiny plane mirrors, seeded facets tilted by up to `rough` degrees
 * (physics/reflection-law roughSurface): each ray obeys the law on its own facet, but the facets face
 * every way, so light leaves the lit patch in all directions and the eye sees the patch from anywhere.
 *
 * The student drags the eye (or moves it with the arrows); a label under it says whether light reaches it,
 * and the rays that enter it are drawn bold, so the state is never colour-only. `zoom` magnifies a tiny
 * piece of the surface: the facets, their normals and equal angles on each.
 *
 * Steps drive it with { rough, eye: [x, y], zoom }.
 */

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { frontNormal } from '~/physics/mirror';
import { fromNormalDeg, parallelBeam, raysIntoEye, roughSurface, scatter, spreadDeg } from '~/physics/reflection-law';
import { sub, type Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { angleArc, eyeGlyph, mirrorGlyph, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const TASK_LABEL: Record<string, string> = {
  glare: 'משטח חלק: מצאו מקום שבו העין מקבלת אור מהמשטח.',
  everywhere: 'משטח מחוספס: הראו שהעין רואה את הכתם גם משמאל לאנך וגם מימין לו.',
  zoom: 'הגדילו פיסה קטנה מהמשטח המחוספס. האם כל קרן מקיימת את חוק ההחזרה?',
};

/** world window */
const X0 = -1.6;
const X1 = 1.6;
const W = X1 - X0;
const H = 2.4;
const OY = 0.9;
/** the beam */
const THETA = 35;
const RAYS = 301;
const BEAM_W = 0.5;
const REACH = 2.0;
const PUPIL = 0.09;
/** the surface */
const FACETS = 640;
const SEED = 5;
/** zoom window width */
const ZW = 0.12;

interface State {
  /** largest facet tilt [deg]; 0 = smooth */
  rough: number;
  eye: Vec2;
  zoom: boolean;
}

export interface DiffuseSurfaceProps {
  id: string;
  rough?: number;
  eye?: [number, number];
  zoom?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r2 = (x: number) => Math.round(x * 100) / 100;
const clampEye = (e: Vec2): Vec2 => [clamp(r2(e[0]), -1.5, 1.5), clamp(r2(e[1]), 0.3, 2.0)];
const clampRough = (r: number) => clamp(Math.round(r), 0, 60);
const isVec = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number');
const side = (a: number) => (Math.abs(a) < 0.5 ? 'על האנך' : `${Math.abs(Math.round(a))}° ${a > 0 ? 'ימינה' : 'שמאלה'} מהאנך`);

const initial = (p: DiffuseSurfaceProps): State => ({
  rough: clampRough(p.rough ?? 0),
  eye: clampEye(p.eye ?? [-0.35, 1.3]),
  zoom: p.zoom ?? false,
});

export default function DiffuseSurface(props: DiffuseSurfaceProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const seenSides = useRef({ left: false, right: false });
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          rough: typeof st.rough === 'number' ? clampRough(st.rough) : prev.rough,
          eye: isVec(st.eye) ? clampEye(st.eye) : prev.eye,
          zoom: typeof st.zoom === 'boolean' ? st.zoom : prev.zoom,
        }));
      }),
    [props.id],
  );

  /* ---- physics: the surface and the scattered beam change only with the roughness */
  const surface = useMemo(() => roughSurface({ x0: X0, x1: X1, facets: FACETS, maxTiltDeg: s.rough, seed: SEED }), [s.rough]);
  const beam = useMemo(() => parallelBeam(THETA, RAYS, BEAM_W, 0, REACH), []);
  const paths = useMemo(() => scatter(surface, beam.origins, beam.dir, 4, 6), [surface, beam]);
  const spread = useMemo(() => spreadDeg(paths), [paths]);
  const k = raysIntoEye(paths, s.eye, PUPIL);
  const eyeDir = fromNormalDeg(s.eye);
  const smooth = s.rough === 0;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (smooth && k > 0) mark('glare');
    if (!smooth && s.rough >= 30 && k > 0) {
      if (eyeDir < -10) seenSides.current.left = true;
      if (eyeDir > 10) seenSides.current.right = true;
      if (seenSides.current.left && seenSides.current.right) mark('everywhere');
    }
    if (s.zoom && !smooth) mark('zoom');
  }, [s, k, smooth, eyeDir, props.id, props.tasks]);

  const status = () => {
    if (smooth) return k > 0 ? 'בוהק: העין רואה את הפנס במשטח' : 'לא מגיע אור לעין: המשטח נראה כהה';
    return k > 0 ? 'העין רואה את הכתם המואר' : 'כמעט לא מגיע אור לעין';
  };

  const viewMain = (v: View): View => ({ ...v, ox: 0, oy: OY, ppm: Math.min(v.w / W, v.h / H) });
  const viewZoom = (v: View): View => ({ ...v, ox: 0, oy: 0.015, ppm: v.w / ZW });

  const drawMain = (ctx: CanvasRenderingContext2D, view: View, p: Palette) => {
    const V = viewMain(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    // the lamp: a box across the beam, behind the first rays
    const c: Vec2 = [-beam.dir[0] * (REACH + 0.06), -beam.dir[1] * (REACH + 0.06)];
    const across: Vec2 = [-beam.dir[1], beam.dir[0]];
    const half = BEAM_W * Math.cos((THETA * Math.PI) / 180) * 0.5 + 0.06;
    const q1 = S([c[0] + across[0] * half, c[1] + across[1] * half]);
    const q2 = S([c[0] - across[0] * half, c[1] - across[1] * half]);
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(q1[0], q1[1]);
    ctx.lineTo(q2[0], q2[1]);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'פנס', (q1[0] + q2[0]) / 2 - 22, (q1[1] + q2[1]) / 2 - 18, { color: p.ink2, size: 12, weight: 700 });

    // the surface
    if (smooth) {
      mirrorGlyph(ctx, p, S([X0, 0]), S([X1, 0]), 0, -1);
    } else {
      ctx.save();
      ctx.fillStyle = withAlpha(p.ink3, 0.18);
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const a0 = S(surface[0].a);
      ctx.moveTo(a0[0], a0[1]);
      for (const f of surface) {
        const b = S(f.b);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
      const e = S([X1, -0.3]);
      const g = S([X0, -0.3]);
      ctx.lineTo(e[0], e[1]);
      ctx.lineTo(g[0], g[1]);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // the lit patch glows: it sends light everywhere
      const l = S([-BEAM_W / 2, 0]);
      const r = S([BEAM_W / 2, 0]);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.ray, 0.55);
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(l[0], l[1] - 2);
      ctx.lineTo(r[0], r[1] - 2);
      ctx.stroke();
      ctx.restore();
    }
    label(ctx, p, smooth ? 'משטח חלק' : 'משטח מחוספס', S([X1, 0])[0] - 12, S([X1, 0])[1] + 22, { color: p.ink2, size: 12, weight: 700, align: 'right' });

    // a sample of the rays, faint; the ones that enter the eye, bold
    const into = new Set<number>();
    paths.forEach((path, i) => {
      if (raysIntoEye([path], s.eye, PUPIL) > 0) into.add(i);
    });
    paths.forEach((path, i) => {
      if (i % 20 !== 10) return;
      ray(ctx, S(path.points[0]), S(path.points[1] ?? path.points[0]), { color: p.ray, width: 1.8, every: 0, power: 0.55 });
      for (let j = 1; j < path.points.length - 1; j++) ray(ctx, S(path.points[j]), S(path.points[j + 1]), { color: p.rayRefl, width: 1.5, every: 140, power: 0.2 });
    });
    let drawn = 0;
    for (const i of into) {
      if (drawn++ > 24) break;
      const path = paths[i];
      const from = path.points[path.points.length - 2];
      ray(ctx, S(from), S(s.eye), { color: p.rayRefl, width: 2.4, every: 70, power: 1 });
    }
    const E = S(s.eye);
    const O = S([0, 0]);
    eyeGlyph(ctx, p, E, Math.atan2(O[1] - E[1], O[0] - E[0]), focused);
    label(ctx, p, k > 0 ? 'מגיע אור' : 'לא מגיע אור', E[0], E[1] + 26, { color: k > 0 ? p.rayRefl : p.ink2, size: 12, weight: 700 });
    label(ctx, p, status(), 14, view.h - 16, { color: p.ink, size: 13, weight: 700, align: 'left' });
  };

  const drawZoom = (ctx: CanvasRenderingContext2D, view: View, p: Palette) => {
    const V = viewZoom(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const xl = -ZW / 2 - 0.01;
    const xr = ZW / 2 + 0.01;
    for (const f of surface) {
      if (f.b[0] < xl || f.a[0] > xr) continue;
      const n = frontNormal(f);
      mirrorGlyph(ctx, p, S(f.a), S(f.b), n[0], -n[1]);
    }
    const picked = paths.map((path, i) => ({ path, i })).filter(({ path, i }) => i % 4 === 0 && path.hits.length > 0 && Math.abs(path.points[1][0]) < 0.042);
    picked.forEach(({ path }, j) => {
      const hit = path.points[1];
      const f = surface[path.hits[0]];
      const n = frontNormal(f);
      const a = S([hit[0] - beam.dir[0] * 0.09, hit[1] - beam.dir[1] * 0.09]);
      const h = S(hit);
      ray(ctx, a, h, { color: p.ray, width: 2, every: 0 });
      const next = path.points[2];
      const out = sub(next, hit);
      const L = Math.hypot(out[0], out[1]);
      const end: Vec2 = L > 0.07 ? [hit[0] + (out[0] / L) * 0.07, hit[1] + (out[1] / L) * 0.07] : next;
      ray(ctx, h, S(end), { color: p.rayRefl, width: 2, every: 0 });
      // the facet's own normal, short and dashed
      const n1 = S([hit[0] + n[0] * 0.022, hit[1] + n[1] * 0.022]);
      ctx.save();
      ctx.strokeStyle = p.normal;
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(h[0], h[1]);
      ctx.lineTo(n1[0], n1[1]);
      ctx.stroke();
      ctx.restore();
      if (j % 2 === 0) {
        const sc = (v: Vec2) => Math.atan2(-v[1], v[0]);
        angleArc(ctx, p, h, sc(n), sc([-beam.dir[0], -beam.dir[1]]), 22, p.ray);
        angleArc(ctx, p, h, sc(n), sc(out), 16, p.rayRefl);
      }
    });
    label(ctx, p, 'מבט מקרוב: כל פיסה קטנה של המשטח היא מראה קטנה, עם אנך משלה', 14, view.h - 16, { color: p.ink, size: 13, weight: 700, align: 'left' });
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => (s.zoom ? drawZoom(ctx, view, p) : drawMain(ctx, view, p));

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: W, worldHeight: H, animate: false });
  useEffect(invalidate, [s, focused, paths]);

  const describe = (st: State, kk: number) =>
    `${st.rough === 0 ? 'משטח חלק' : `משטח מחוספס, נטייה של עד ${st.rough} מעלות`}. העין ${side(fromNormalDeg(st.eye))} של הכתם. ${kk > 0 ? `${kk} קרניים נכנסות לעין.` : 'שום קרן לא נכנסת לעין.'}`;

  const moveEye = (e: Vec2) => {
    const eye = clampEye(e);
    setS((prev) => ({ ...prev, eye }));
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    if (s.zoom) return;
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const w = toWorld(viewMain(v), e.clientX - r.left, e.clientY - r.top) as Vec2;
    if (phase === 'down') {
      drag.current = true;
      setFocused(true);
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s, k));
      drag.current = false;
      return;
    }
    if (drag.current) moveEye(w);
  };

  const onKey = (e: KeyboardEvent) => {
    if (s.zoom) return;
    const d = e.shiftKey ? 0.2 : 0.05;
    const dirs: Record<string, Vec2> = { ArrowUp: [0, d], ArrowDown: [0, -d], ArrowLeft: [-d, 0], ArrowRight: [d, 0] };
    if (!dirs[e.key]) return;
    e.preventDefault();
    const eye = clampEye([s.eye[0] + dirs[e.key][0], s.eye[1] + dirs[e.key][1]]);
    setFocused(true);
    setS({ ...s, eye });
    setLive(describe({ ...s, eye }, raysIntoEye(paths, eye, PUPIL)));
  };

  return (
    <SimShell
      fig={props.id}
      label={
        s.zoom
          ? `מבט מקרוב על פיסה קטנה של המשטח. ${smooth ? 'המשטח ישר, וכל הקרניים מוחזרות לאותו כיוון.' : 'המשטח בנוי מהרבה פיסות קטנות ישרות שנוטות לכיוונים שונים. כל קרן מוחזרת מהפיסה שלה באותה זווית לאנך של הפיסה שבה פגעה בה, ולכן הקרניים יוצאות לכיוונים שונים.'}`
          : `פנס שולח אלומה של קרניים מקבילות אל ${smooth ? 'משטח חלק' : 'משטח מחוספס'} בזווית פגיעה ${THETA} מעלות. ${describe(s, k)} ${status()}.`
      }
      canvasRef={canvasRef}
      aspect={W / H}
      live={live}
      tasks={tasks}
      cursor={s.zoom ? 'default' : 'grab'}
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        seenSides.current = { left: false, right: false };
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            המשטח: <b class="q">{smooth ? 'חלק' : `מחוספס, נטייה עד ${s.rough}°`}</b>
          </span>
          <span>
            קרניים שנכנסות לעין: <b class="q">{k} מתוך {RAYS}</b>
          </span>
          <span>
            העין: <b class="q">{side(eyeDir)}</b>
          </span>
          <span>
            הקרניים המוחזרות יוצאות:{' '}
            <b class="q">{!spread ? '—' : Math.abs(spread[1] - spread[0]) < 0.5 ? `כולן ${side(spread[0])}` : `בין ${side(spread[0])} ל־${side(spread[1])}`}</b>
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="סוג המשטח">
            <Toggle label="משטח חלק" on={smooth} onChange={() => setS({ ...s, rough: 0 })} />
            <Toggle label="משטח מחוספס" on={!smooth} onChange={() => setS({ ...s, rough: smooth ? 55 : s.rough })} />
            <Toggle label="מבט מקרוב" on={s.zoom} onChange={(v) => setS({ ...s, zoom: v })} />
          </div>
          <Slider label="החספוס: הנטייה הגדולה ביותר של פיסה" min={0} max={60} step={1} value={s.rough} format={(v) => `${v}°`} onChange={(v) => setS({ ...s, rough: clampRough(v) })} />
          <p class="hint">גררו את העין. במקלדת: החצים מזיזים אותה.</p>
        </>
      }
    />
  );
}
