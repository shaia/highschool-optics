/**
 * Angles, right triangles and similar triangles in ray diagrams: the figures of lesson 0.2.
 *
 * - 'angles': the angle bookkeeping of a ray at a surface. Three scenes:
 *   · 'surface': a ray reaches a flat surface (a mirror or water) at O. The angle with the surface α and the
 *     angle with the normal θ are complementary (α + θ = 90°); on the other side of the ray the angle with the
 *     surface is the supplement 180° − α; the straight continuation of the ray makes the vertically opposite
 *     angles α and θ again (MC-angle-from-surface).
 *   · 'corner': a ray between two flat surfaces that meet at angle φ (two mirrors, or two faces of a prism
 *     with apex angle φ). The triangle corner–first point–second point gives β = 180° − φ − α, and the angles
 *     with the two normals add up to φ. No law of reflection or refraction is used: only the angle sum.
 *   · 'parallel': a straight ray inside a slab with parallel faces. Alternate angles: the ray makes the same
 *     angle with both faces, and the same angle with both (parallel) normals.
 * - 'right': a right triangle drawn to scale (metres). 'pool': a ray in water from the surface to the bottom of
 *   a pool of depth h at angle θ to the normal: sideways x = h·tan θ, path L = h/cos θ. 'shadow': a stick of
 *   height h in sunlight at elevation α throws a shadow s = h/tan α. Readouts: sin, cos, tan, Pythagoras.
 * - 'similar': two triangles with the same angles. 'pinhole': object h at distance u before a pinhole, screen v
 *   behind it: the triangles cross at the hole, h'/h = v/u. 'shadow': a point lamp, a card of height h at
 *   distance u, a screen v further: nested triangles, h'/h = (u + v)/u.
 *
 * Every number comes from src/physics/trig-toolbox.ts. Steps drive it with { scene, alpha, phi, h, theta, u, v,
 * normals, opposite }. Tasks tick only on the learner's own changes: a step state and the reset state are
 * skipped by identity (as in SlopeTriangle of the sister course).
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import {
  complement,
  cornerRay,
  cosDeg,
  hypotenuse,
  rayAcrossLayer,
  shadowLength,
  sinDeg,
  supplement,
  tanDeg,
  throughPointImage,
  toRad,
} from '~/physics/trig-toolbox';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo } from './core/canvas';
import { withAlpha } from './core/ink';
import { angleArc, lampGlyph, medium, mirrorGlyph, normalLine, objectArrow, opaqueBody, ray, screenGlyph, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, plain } from './core/text';

export type AngleMode = 'angles' | 'right' | 'similar';
export type AngleScene = 'surface' | 'corner' | 'prism' | 'parallel' | 'pool' | 'shadow' | 'pinhole' | 'lampshadow';

const SCENES: Record<AngleMode, AngleScene[]> = {
  angles: ['surface', 'corner', 'prism', 'parallel'],
  right: ['pool', 'shadow'],
  similar: ['pinhole', 'lampshadow'],
};
const SCENE_HE: Record<AngleScene, string> = {
  surface: 'קרן ומשטח',
  corner: 'שתי מראות',
  prism: 'בתוך מנסרה',
  parallel: 'שני משטחים מקבילים',
  pool: 'קרן בבריכה',
  shadow: 'צל של מקל',
  pinhole: 'לשכה אפלה',
  lampshadow: 'צל ממנורה',
};

const TASK_LABEL: Record<string, string> = {
  'surface-30': 'כוונו את הקרן כך שתיצור 30° עם המשטח. כמה מעלות בינה לבין האנך?',
  'surface-steep': 'הפכו את הקרן לתלולה: זווית של 80° לפחות עם המשטח. מה קרה לזווית עם האנך?',
  'corner-miss': 'מצאו זווית שבה הקרן כבר לא פוגעת במראה השנייה. מה הסכום α + φ?',
  'corner-90': 'קבעו פינה של 90° ושנו את α. מה תמיד מתקיים בין α ל־β?',
  'prism-sum': 'שנו את α בלי לשנות את זווית הראש. מה קורה לסכום θ₁ + θ₂?',
  'parallel-change': 'שנו את הזווית של הקרן. האם שתי הזוויות עם הפאות נשארות שוות?',
  'pool-45': 'כוונו את הקרן ל־45° מהאנך. מה היחס בין x ל־h?',
  'pool-double': 'הכפילו את עומק המים בלי לשנות את הזווית. מה קרה ל־x?',
  'shadow-short': 'קבעו את השמש כך שהצל יהיה קצר מהמקל.',
  'similar-half': 'סדרו את הלשכה כך שהדמות תהיה בדיוק חצי מהעצם.',
  'similar-equal': 'סדרו את הלשכה כך שהדמות תהיה בגודל העצם.',
  'shadow-double': 'סדרו את המסך כך שהצל יהיה פי 2 מהכרטיס.',
};

interface State {
  scene: AngleScene;
  /** angles mode: angle with the (first) surface [deg]; right mode, shadow: elevation of the sun [deg] */
  alpha: number;
  /** corner/prism: the angle between the two surfaces [deg] */
  phi: number;
  /** right mode, pool: angle of the ray to the normal [deg] */
  theta: number;
  /** right mode: depth of the water or height of the stick [m]; similar: object height [cm] */
  h: number;
  /** similar: object (or card) distance [cm] and the distance from it to the screen [cm] */
  u: number;
  v: number;
  normals: boolean;
  opposite: boolean;
}

export interface AngleRaysProps {
  id: string;
  mode?: AngleMode;
  scene?: AngleScene;
  alpha?: number;
  phi?: number;
  theta?: number;
  h?: number;
  u?: number;
  v?: number;
  normals?: boolean;
  opposite?: boolean;
  /** let the student switch scenes (default true) */
  pickScene?: boolean;
  tasks?: string[];
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const fmt = (x: number) => (Number.isFinite(x) ? plain(x, 3) : '—');
const deg1 = (x: number) => (Number.isFinite(x) ? `${plain(Math.round(x * 10) / 10, 3)}°` : '—');

/** the ranges each quantity may take, per scene */
function ranges(scene: AngleScene) {
  return {
    alpha: scene === 'shadow' ? [32, 75] : scene === 'parallel' ? [25, 85] : scene === 'surface' ? [5, 85] : [5, 170],
    phi: scene === 'prism' ? [30, 90] : [30, 130],
    theta: [0, 60],
    h: scene === 'pool' || scene === 'shadow' ? [0.5, 2.5] : [4, 20],
    u: scene === 'lampshadow' ? [20, 50] : [15, 50],
    v: [5, 40],
  } as const;
}

function normalise(s: State): State {
  const r = ranges(s.scene);
  return {
    ...s,
    alpha: clamp(Math.round(s.alpha), r.alpha[0], r.alpha[1]),
    phi: clamp(Math.round(s.phi), r.phi[0], r.phi[1]),
    theta: clamp(Math.round(s.theta), r.theta[0], r.theta[1]),
    h: clamp(Math.round(s.h * 10) / 10, r.h[0], r.h[1]),
    u: clamp(Math.round(s.u), r.u[0], r.u[1]),
    v: clamp(Math.round(s.v), r.v[0], r.v[1]),
  };
}

function initial(p: AngleRaysProps): State {
  const mode = p.mode ?? 'angles';
  const scene = p.scene && SCENES[mode].includes(p.scene) ? p.scene : SCENES[mode][0];
  return normalise({
    scene,
    alpha: p.alpha ?? (scene === 'shadow' ? 40 : 35),
    phi: p.phi ?? (scene === 'prism' ? 60 : 90),
    theta: p.theta ?? 30,
    h: p.h ?? (scene === 'pool' || scene === 'shadow' ? 2 : 10),
    u: p.u ?? 40,
    v: p.v ?? 20,
    normals: p.normals ?? true,
    opposite: p.opposite ?? false,
  });
}

/* ------------------------------------------------------------------ geometry */

/** the world box of each mode [world units], width × height */
const WORLD: Record<AngleMode, [number, number]> = { angles: [3.2, 2.4], right: [7.2, 5.4], similar: [120, 90] };

/** corner and prism scenes: the corner in local coordinates is (0,0), surface 1 along +x, surface 2 at angle φ */
const ARM = 2.0;
const HIT1 = 1.15;
function cornerFrame(s: State) {
  const prism = s.scene === 'prism';
  const rot = prism ? toRad(-90 - s.phi / 2) : 0;
  // a wide corner opens to the left: slide it right so the second surface stays on the canvas
  const origin: Pt = prism ? [0, 0.98] : [-1.25 + Math.max(0, -cosDeg(s.phi)) * 1.6, -0.9];
  const toW = (x: number, y: number): Pt => [origin[0] + x * Math.cos(rot) - y * Math.sin(rot), origin[1] + x * Math.sin(rot) + y * Math.cos(rot)];
  const fromW = (x: number, y: number): Pt => {
    const dx = x - origin[0];
    const dy = y - origin[1];
    return [dx * Math.cos(rot) + dy * Math.sin(rot), -dx * Math.sin(rot) + dy * Math.cos(rot)];
  };
  const u2: Pt = [cosDeg(s.phi), sinDeg(s.phi)];
  const A: Pt = [HIT1, 0];
  const { withSurface2: beta } = cornerRay(s.phi, s.alpha);
  // law of sines in triangle corner–A–B: CB / sin α = CA / sin β
  const t = Number.isFinite(beta) ? (HIT1 * sinDeg(s.alpha)) / sinDeg(beta) : NaN;
  const B: Pt | null = Number.isFinite(t) && t <= ARM ? [t * u2[0], t * u2[1]] : null;
  return { toW, fromW, u2, A, B, beta, t, rot };
}

/** parallel scene: the faces at y = ±HALF, the ray through the centre */
const HALF = 0.55;

/** right mode: the corner points in metres */
function poolPoints(s: State) {
  const O: Pt = [-2.6, 1.6];
  const { sideways } = rayAcrossLayer(s.h, s.theta);
  return { O, D: [O[0], O[1] - s.h] as Pt, H: [O[0] + sideways, O[1] - s.h] as Pt, x: sideways };
}
function shadowPoints(s: State) {
  const G = -1.4;
  const foot: Pt = [-2.9, G];
  const sh = shadowLength(s.h, s.alpha);
  return { foot, top: [foot[0], G + s.h] as Pt, tip: [foot[0] + sh, G] as Pt, s: sh, G };
}

/** similar mode: positions in cm; the hole (or lamp) and the axis */
function similarPoints(s: State) {
  if (s.scene === 'pinhole') {
    const P: Pt = [0, 0];
    const obase: Pt = [P[0] - s.u, 0];
    const img = throughPointImage(s.h, s.u, s.v);
    return { P, obase, otip: [obase[0], s.h] as Pt, ibase: [P[0] + s.v, 0] as Pt, itip: [P[0] + s.v, -img] as Pt, hp: img };
  }
  const axisY = -32;
  const P: Pt = [-58, axisY];
  const obase: Pt = [P[0] + s.u, axisY];
  const img = throughPointImage(s.h, s.u, s.u + s.v);
  return { P, obase, otip: [obase[0], axisY + s.h] as Pt, ibase: [obase[0] + s.v, axisY] as Pt, itip: [obase[0] + s.v, axisY + img] as Pt, hp: img };
}

/* ------------------------------------------------------------------ component */

export default function AngleRays(props: AngleRaysProps) {
  const mode: AngleMode = props.mode ?? 'angles';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const drag = useRef<null | 'ray' | 'object' | 'screen'>(null);
  const stepState = useRef<State | null>(null);
  const depthBase = useRef<{ theta: number; h: number } | null>(null);
  const prev = useRef<State | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((old) => {
          const scene = typeof st.scene === 'string' && SCENES[mode].includes(st.scene as AngleScene) ? (st.scene as AngleScene) : old.scene;
          const num = (k: string, fallback: number) => (typeof st[k] === 'number' ? (st[k] as number) : fallback);
          const next = normalise({
            scene,
            alpha: num('alpha', old.alpha),
            phi: num('phi', old.phi),
            theta: num('theta', old.theta),
            h: num('h', old.h),
            u: num('u', old.u),
            v: num('v', old.v),
            normals: typeof st.normals === 'boolean' ? st.normals : old.normals,
            opposite: typeof st.opposite === 'boolean' ? st.opposite : old.opposite,
          });
          stepState.current = next;
          return next;
        }),
      ),
    [props.id],
  );

  // the numbers of the current state
  const corner = cornerFrame(s);
  const pool = poolPoints(s);
  const shadow = shadowPoints(s);
  const sim = similarPoints(s);

  useEffect(() => {
    const before = prev.current;
    prev.current = s;
    if (!before || s === stepState.current) return;
    const has = (t: string) => props.tasks?.includes(t);
    const done = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    const sameScene = s.scene === before.scene;
    if (s.scene === 'surface' && s.alpha === 30) done('surface-30');
    if (s.scene === 'surface' && s.alpha >= 80) done('surface-steep');
    if (s.scene === 'corner' && !Number.isFinite(corner.beta)) done('corner-miss');
    if (s.scene === 'corner' && s.phi === 90 && sameScene && before.phi === 90 && s.alpha !== before.alpha) done('corner-90');
    if (s.scene === 'prism' && sameScene && s.phi === before.phi && s.alpha !== before.alpha && corner.B) done('prism-sum');
    if (s.scene === 'parallel' && sameScene && s.alpha !== before.alpha) done('parallel-change');
    if (s.scene === 'pool' && s.theta === 45) done('pool-45');
    // a doubling may take several slider steps: compare with the depth the water had when this angle was set
    if (s.scene === 'pool') {
      const base = depthBase.current;
      if (!base || base.theta !== s.theta || !sameScene) depthBase.current = { theta: s.theta, h: sameScene && s.theta === before.theta ? before.h : s.h };
      else if (Math.abs(s.h - 2 * base.h) < 1e-9) done('pool-double');
    }
    if (s.scene === 'shadow' && shadow.s < s.h) done('shadow-short');
    if (s.scene === 'pinhole' && Math.abs(sim.hp - s.h / 2) < 1e-9) done('similar-half');
    if (s.scene === 'pinhole' && Math.abs(sim.hp - s.h) < 1e-9) done('similar-equal');
    if (s.scene === 'lampshadow' && Math.abs(sim.hp - 2 * s.h) < 1e-9) done('shadow-double');
  }, [s, props.id, props.tasks]);

  const describe = (st: State): string => {
    const c = cornerFrame(st);
    switch (st.scene) {
      case 'surface':
        return `קרן פוגעת במשטח בזווית ${st.alpha} מעלות עם המשטח, כלומר ${complement(st.alpha)} מעלות עם האנך. בצד השני של הקרן הזווית עם המשטח ${supplement(st.alpha)} מעלות.`;
      case 'corner':
        return Number.isFinite(c.beta) && c.B
          ? `שתי מראות בזווית ${st.phi} מעלות. הקרן יוצאת מהמראה הראשונה בזווית ${st.alpha} מעלות ומגיעה לשנייה בזווית ${fmt(c.beta)} מעלות עם המשטח.`
          : `שתי מראות בזווית ${st.phi} מעלות. בזווית ${st.alpha} מעלות הקרן לא מגיעה למראה השנייה.`;
      case 'prism':
        return Number.isFinite(c.beta) && c.B
          ? `קרן בתוך מנסרה שזווית הראש שלה ${st.phi} מעלות. הזוויות עם האנכים ${fmt(complement(st.alpha))} ו־${fmt(complement(c.beta))} מעלות, וסכומן ${st.phi} מעלות.`
          : `קרן בתוך מנסרה שזווית הראש שלה ${st.phi} מעלות. בזווית הזאת הקרן לא מגיעה לפאה השנייה.`;
      case 'parallel':
        return `קרן ישרה בין שני משטחים מקבילים. היא יוצרת ${st.alpha} מעלות עם שני המשטחים, ו־${complement(st.alpha)} מעלות עם שני האנכים.`;
      case 'pool': {
        const p = poolPoints(st);
        return `קרן במים יורדת לעומק ${fmt(st.h)} מטרים בזווית ${st.theta} מעלות לאנך. היא מתקדמת הצידה ${fmt(p.x)} מטרים, ואורך הדרך שלה ${fmt(rayAcrossLayer(st.h, st.theta).path)} מטרים.`;
      }
      case 'shadow':
        return `מקל בגובה ${fmt(st.h)} מטרים, והשמש בזווית ${st.alpha} מעלות מעל האופק. אורך הצל ${fmt(shadowLength(st.h, st.alpha))} מטרים.`;
      case 'pinhole': {
        const q = similarPoints(st);
        return `עצם בגובה ${st.h} סנטימטרים במרחק ${st.u} סנטימטרים מהחור, ומסך ${st.v} סנטימטרים אחרי החור. הדמות הפוכה, בגובה ${fmt(q.hp)} סנטימטרים.`;
      }
      case 'lampshadow': {
        const q = similarPoints(st);
        return `מנורה נקודתית, כרטיס בגובה ${st.h} סנטימטרים במרחק ${st.u} סנטימטרים ממנה, ומסך ${st.v} סנטימטרים אחרי הכרטיס. גובה הצל ${fmt(q.hp)} סנטימטרים.`;
      }
    }
  };

  const update = (patch: Partial<State>) => {
    const next = normalise({ ...s, ...patch });
    setS(next);
    setLive(describe(next));
  };

  const draw = (f: FrameInfo) => {
    if (mode === 'angles') drawAngles(f, s);
    else if (mode === 'right') drawRight(f, s);
    else drawSimilar(f, s);
  };
  const [ww, wh] = WORLD[mode];
  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: ww, worldHeight: wh, animate: false });
  useEffect(invalidate, [s]);

  /* ---- pointer: the ray in 'angles', the ray end in 'right', the object or the screen in 'similar' */
  const world = (e: PointerEvent): Pt | null => {
    const v = viewRef.current;
    if (!v) return null;
    const c = e.currentTarget as HTMLCanvasElement;
    const r = c.getBoundingClientRect();
    return toWorld(v, e.clientX - r.left, e.clientY - r.top);
  };
  const pointerTo = (w: Pt) => {
    if (mode === 'angles') {
      if (s.scene === 'surface') {
        const O: Pt = [0, -0.15];
        const dx = w[0] - O[0];
        const dy = Math.max(0.01, w[1] - O[1]);
        update({ alpha: (Math.atan2(dy, -dx) * 180) / Math.PI });
      } else if (s.scene === 'parallel') {
        const dy = Math.max(0.01, w[1]);
        update({ alpha: (Math.atan2(dy, Math.abs(w[0]) + 1e-6) * 180) / Math.PI });
      } else {
        const [lx, ly] = corner.fromW(w[0], w[1]);
        update({ alpha: (Math.atan2(Math.max(0.01, ly), -(lx - HIT1)) * 180) / Math.PI });
      }
    } else if (mode === 'right') {
      if (s.scene === 'pool') {
        const dx = Math.max(0, w[0] - pool.O[0]);
        update({ theta: (Math.atan2(dx, s.h) * 180) / Math.PI });
      } else {
        const dx = Math.max(0.05, w[0] - shadow.foot[0]);
        update({ alpha: (Math.atan2(s.h, dx) * 180) / Math.PI });
      }
    } else if (drag.current === 'object') {
      if (s.scene === 'pinhole') update({ u: sim.P[0] - w[0], h: w[1] });
      else update({ u: w[0] - sim.P[0], h: w[1] - sim.P[1] });
    } else if (drag.current === 'screen') {
      update({ v: s.scene === 'pinhole' ? w[0] - sim.P[0] : w[0] - sim.obase[0] });
    }
  };
  const onPointerDown = (e: PointerEvent) => {
    const w = world(e);
    if (!w) return;
    if (mode === 'similar') {
      const dObj = Math.hypot(w[0] - sim.otip[0], (w[1] - sim.otip[1]) * 0.6);
      const dScr = Math.abs(w[0] - sim.ibase[0]);
      drag.current = dObj < 14 ? 'object' : dScr < 8 ? 'screen' : null;
      if (!drag.current) return;
    } else drag.current = 'ray';
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointerTo(w);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current) return;
    const w = world(e);
    if (w) pointerTo(w);
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.shiftKey ? 10 : 1;
    const dir = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    if (mode === 'angles' || s.scene === 'shadow') update({ alpha: s.alpha + dir * k });
    else if (s.scene === 'pool') update({ theta: s.theta + dir * k });
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') update({ h: s.h + dir * k });
    else update({ u: s.u - dir * k });
  };

  const reset = () => {
    const st = initial(props);
    stepState.current = st;
    depthBase.current = null;
    setS(st);
    setLive('האיור אופס.');
  };

  /* ---- readouts */
  let readout;
  if (s.scene === 'surface') {
    readout = (
      <>
        <b class="q">α = {s.alpha}°</b>
        <span>
          עם האנך: <b class="q">θ = 90° − α = {complement(s.alpha)}°</b>
        </span>
        <span class="q">α + θ = 90°</span>
        <span>
          בצד השני של הקרן: <span class="q">180° − α = {supplement(s.alpha)}°</span>
        </span>
      </>
    );
  } else if (s.scene === 'corner' || s.scene === 'prism') {
    const ok = corner.B !== null;
    const th1 = complement(s.alpha);
    const th2 = complement(corner.beta);
    readout = (
      <>
        <b class="q">
          {s.scene === 'prism' ? 'A' : 'φ'} = {s.phi}°
        </b>
        <b class="q">α = {s.alpha}°</b>
        <span>
          זווית שלישית: <b class="q">β = 180° − {s.scene === 'prism' ? 'A' : 'φ'} − α = {ok ? deg1(corner.beta) : '—'}</b>
        </span>
        {s.normals && ok && (
          <>
            <span class="q">θ₁ = 90° − α = {deg1(th1)}</span>
            <span class="q">θ₂ = 90° − β = {deg1(th2)}</span>
            <span class="q">
              θ₁ + θ₂ = {deg1(th1 + th2)}
            </span>
          </>
        )}
        {!ok && <span>{Number.isFinite(corner.beta) ? 'הקרן יוצאת מהאיור לפני שהיא פוגעת.' : 'α + φ ≥ 180°: אין משולש, והקרן לא פוגעת במשטח השני.'}</span>}
      </>
    );
  } else if (s.scene === 'parallel') {
    readout = (
      <>
        <span>
          עם הפאה העליונה: <b class="q">α = {s.alpha}°</b>
        </span>
        <span>
          עם הפאה התחתונה: <b class="q">α = {s.alpha}°</b>
        </span>
        <span>
          עם שני האנכים: <b class="q">θ = {complement(s.alpha)}°</b>
        </span>
      </>
    );
  } else if (s.scene === 'pool') {
    const L = rayAcrossLayer(s.h, s.theta).path;
    readout = (
      <>
        <b class="q">θ = {s.theta}°</b>
        <span class="q">h = {fmt(s.h)} m</span>
        <span class="q">x = h·tan θ = {fmt(pool.x)} m</span>
        <span class="q">L = h/cos θ = {fmt(L)} m</span>
        <b class="q">sin θ = x/L = {fmt(sinDeg(s.theta))}</b>
        <b class="q">cos θ = h/L = {fmt(cosDeg(s.theta))}</b>
        <b class="q">tan θ = x/h = {fmt(tanDeg(s.theta))}</b>
        <span>
          פיתגורס: <span class="q">x² + h² = {fmt(pool.x ** 2 + s.h ** 2)} m²</span>
        </span>
        <span class="q">L² = {fmt(L ** 2)} m²</span>
      </>
    );
  } else if (s.scene === 'shadow') {
    const L = hypotenuse(s.h, shadow.s);
    readout = (
      <>
        <b class="q">α = {s.alpha}°</b>
        <span class="q">h = {fmt(s.h)} m</span>
        <span class="q">s = h/tan α = {fmt(shadow.s)} m</span>
        <b class="q">tan α = h/s = {fmt(tanDeg(s.alpha))}</b>
        <span class="q">sin α = h/L = {fmt(sinDeg(s.alpha))}</span>
        <span class="q">L = {fmt(L)} m</span>
      </>
    );
  } else {
    const pin = s.scene === 'pinhole';
    readout = (
      <>
        <span class="q">h = {s.h} cm</span>
        <span class="q">u = {s.u} cm</span>
        <span class="q">v = {s.v} cm</span>
        <b class="q">h&apos; = {fmt(sim.hp)} cm</b>
        <span class="q">h&apos;/h = {fmt(sim.hp / s.h)}</span>
        <span class="q">{pin ? `v/u = ${fmt(s.v / s.u)}` : `(u + v)/u = ${fmt((s.u + s.v) / s.u)}`}</span>
      </>
    );
  }

  /* ---- controls */
  const r = ranges(s.scene);
  const sliders = [];
  if (mode === 'angles') {
    sliders.push(
      <Slider key="a" label={s.scene === 'parallel' ? 'הזווית עם הפאות α' : 'הזווית עם המשטח α'} min={r.alpha[0]} max={r.alpha[1]} step={1} value={s.alpha} format={(x) => `${x}°`} onChange={(x) => update({ alpha: x })} />,
    );
    if (s.scene === 'corner' || s.scene === 'prism')
      sliders.push(
        <Slider key="p" label={s.scene === 'prism' ? 'זווית הראש A' : 'הזווית בין המראות φ'} min={r.phi[0]} max={r.phi[1]} step={1} value={s.phi} format={(x) => `${x}°`} onChange={(x) => update({ phi: x })} />,
      );
  } else if (mode === 'right') {
    if (s.scene === 'pool')
      sliders.push(<Slider key="t" label="הזווית עם האנך θ" min={r.theta[0]} max={r.theta[1]} step={1} value={s.theta} format={(x) => `${x}°`} onChange={(x) => update({ theta: x })} />);
    else sliders.push(<Slider key="a" label="גובה השמש α" min={r.alpha[0]} max={r.alpha[1]} step={1} value={s.alpha} format={(x) => `${x}°`} onChange={(x) => update({ alpha: x })} />);
    sliders.push(
      <Slider key="h" label={s.scene === 'pool' ? 'עומק המים h' : 'גובה המקל h'} min={r.h[0]} max={r.h[1]} step={0.1} value={s.h} format={(x) => `${fmt(x)} m`} onChange={(x) => update({ h: x })} />,
    );
  } else {
    sliders.push(
      <Slider key="h" label={s.scene === 'pinhole' ? 'גובה העצם h' : 'גובה הכרטיס h'} min={r.h[0]} max={r.h[1]} step={1} value={s.h} format={(x) => `${x} cm`} onChange={(x) => update({ h: x })} />,
      <Slider key="u" label={s.scene === 'pinhole' ? 'מהעצם לחור u' : 'מהמנורה לכרטיס u'} min={r.u[0]} max={r.u[1]} step={1} value={s.u} format={(x) => `${x} cm`} onChange={(x) => update({ u: x })} />,
      <Slider key="v" label={s.scene === 'pinhole' ? 'מהחור למסך v' : 'מהכרטיס למסך v'} min={r.v[0]} max={r.v[1]} step={1} value={s.v} format={(x) => `${x} cm`} onChange={(x) => update({ v: x })} />,
    );
  }
  const scenes = SCENES[mode];
  const controls = (
    <>
      {sliders}
      {props.pickScene !== false && scenes.length > 1 && (
        <div class="group" role="group" aria-label="בחירת מצב">
          {scenes.map((sc) => (
            <Toggle
              key={sc}
              label={SCENE_HE[sc]}
              on={s.scene === sc}
              onChange={() => {
                const next = normalise({ ...s, scene: sc, phi: sc === 'prism' ? 60 : sc === 'corner' ? 90 : s.phi, h: initial({ ...props, scene: sc, h: undefined }).h });
                setS(next);
                setLive(describe(next));
              }}
            />
          ))}
        </div>
      )}
      {mode === 'angles' && s.scene === 'surface' && <Toggle label="ההמשך הישר של הקרן" on={s.opposite} onChange={(on) => update({ opposite: on })} />}
      {mode === 'angles' && s.scene !== 'surface' && s.scene !== 'parallel' && <Toggle label="האנכים" on={s.normals} onChange={(on) => update({ normals: on })} />}
      <p class="hint">{mode === 'similar' ? 'גררו את ראש העצם או את המסך.' : 'גררו את הקרן, או השתמשו בחצים.'}</p>
    </>
  );

  return (
    <SimShell
      fig={props.id}
      label={`איור חי: ${SCENE_HE[s.scene]}. ${describe(s)}`}
      canvasRef={canvasRef}
      aspect={ww / wh}
      live={live}
      tasks={tasks}
      onReset={reset}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      cursor="grab"
      readout={readout}
      controls={controls}
    />
  );
}

/* ================================================================== drawing */

const ang = (a: Pt, b: Pt) => Math.atan2(b[1] - a[1], b[0] - a[0]);

function drawAngles({ ctx, view, palette: p }: FrameInfo, s: State) {
  const S = (x: number, y: number) => toScreen(view, x, y);
  const big = view.w >= 480;
  const R1 = big ? 46 : 36;
  const R2 = big ? 70 : 56;

  if (s.scene === 'surface') {
    const O: Pt = [0, -0.15];
    const Os = S(O[0], O[1]);
    // the surface: a mirror line with its back below; the region under it tinted as a second medium
    medium(ctx, [S(-1.6, O[1]), S(1.6, O[1]), S(1.6, -1.2), S(-1.6, -1.2)], withAlpha(p.water, 0.14), 'transparent');
    mirrorGlyph(ctx, p, S(-1.5, O[1]), S(1.5, O[1]), 0, 1);
    normalLine(ctx, p, Os, 0, 1, view.ppm * 0.95);
    const Rw = 1.25;
    const P: Pt = [O[0] - Rw * cosDeg(s.alpha), O[1] + Rw * sinDeg(s.alpha)];
    const Ps = S(P[0], P[1]);
    ray(ctx, Ps, Os, { color: p.ray });
    const toP = ang(Os, Ps);
    angleArc(ctx, p, Os, Math.PI, toP, R1, p.accent, 'α');
    angleArc(ctx, p, Os, -Math.PI / 2, toP, R2, p.hand, 'θ');
    // the supplement's arc spans the normal, so its label goes beside the arc's right end, on a paper backing,
    // instead of on the arc's middle, where the dashed normal and the θ arc cross it
    angleArc(ctx, p, Os, 0, toP, 24, p.ink3);
    label(ctx, p, '180°−α', Os[0] + 62, Os[1] - 14, { color: p.ink3, size: 13, weight: 700, bg: p.paper }, false);
    if (s.opposite) {
      const Q: Pt = [O[0] + 0.95 * cosDeg(s.alpha), O[1] - 0.95 * sinDeg(s.alpha)];
      const Qs = S(Q[0], Q[1]);
      ctx.save();
      ctx.strokeStyle = p.ray;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(Os[0], Os[1]);
      ctx.lineTo(Qs[0], Qs[1]);
      ctx.stroke();
      ctx.restore();
      const toQ = ang(Os, Qs);
      angleArc(ctx, p, Os, 0, toQ, R1, p.accent, 'α');
      angleArc(ctx, p, Os, Math.PI / 2, toQ, R2, p.hand, 'θ');
    }
    label(ctx, p, 'האנך', Os[0] + 8, S(0, 0.78)[1], { color: p.ink2, size: 12, align: 'left' });
    label(ctx, p, 'המשטח', S(-1.45, 0)[0], Os[1] - 12, { color: p.ink2, size: 12, align: 'left' });
    return;
  }

  if (s.scene === 'corner' || s.scene === 'prism') {
    const c = cornerFrame(s);
    const W = (x: number, y: number) => {
      const w = c.toW(x, y);
      return S(w[0], w[1]);
    };
    const C = W(0, 0);
    const E1 = W(ARM, 0);
    const E2 = W(ARM * c.u2[0], ARM * c.u2[1]);
    const prism = s.scene === 'prism';
    if (prism) medium(ctx, [C, E1, E2], withAlpha(p.glassFill, 0.35), p.ink2);
    else {
      // the reflecting faces look into the wedge; screen normals have y flipped
      const n1 = c.toW(0, 1);
      const o = c.toW(0, 0);
      mirrorGlyph(ctx, p, C, E1, n1[0] - o[0], -(n1[1] - o[1]));
      const n2 = c.toW(c.u2[1], -c.u2[0]);
      mirrorGlyph(ctx, p, C, E2, n2[0] - o[0], -(n2[1] - o[1]));
    }
    const A = W(c.A[0], c.A[1]);
    // the incoming ray on mirror 1 (mirrors only): the reflection is chapter 3's, drawn faintly
    if (!prism) {
      const inc = W(c.A[0] + 0.9 * cosDeg(s.alpha), 0.9 * sinDeg(s.alpha));
      ray(ctx, inc, A, { color: p.ray, power: 0.35, every: 0 });
    }
    const far = c.B ?? [c.A[0] - 2.6 * cosDeg(s.alpha), 2.6 * sinDeg(s.alpha)];
    const B = W(far[0], far[1]);
    if (c.B) {
      ctx.save();
      ctx.fillStyle = withAlpha(p.accent, 0.08);
      ctx.beginPath();
      ctx.moveTo(C[0], C[1]);
      ctx.lineTo(A[0], A[1]);
      ctx.lineTo(B[0], B[1]);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ray(ctx, A, B, { color: p.ray });
    angleArc(ctx, p, C, ang(C, E1), ang(C, E2), R1 - 6, p.ink2, prism ? 'A' : 'φ');
    angleArc(ctx, p, A, ang(A, C), ang(A, B), R1, p.accent, 'α');
    if (c.B) angleArc(ctx, p, B, ang(B, C), ang(B, A), R1, p.accent, 'β');
    if (s.normals && c.B) {
      const nA = W(c.A[0], 1);
      const unA = [(nA[0] - A[0]) / Math.hypot(nA[0] - A[0], nA[1] - A[1]), (nA[1] - A[1]) / Math.hypot(nA[0] - A[0], nA[1] - A[1])];
      normalLine(ctx, p, A, unA[0], unA[1], 62);
      const nB = W(c.B[0] + c.u2[1], c.B[1] - c.u2[0]);
      const lB = Math.hypot(nB[0] - B[0], nB[1] - B[1]);
      normalLine(ctx, p, B, (nB[0] - B[0]) / lB, (nB[1] - B[1]) / lB, 62);
      angleArc(ctx, p, A, ang(A, nA), ang(A, B), R2, p.hand, 'θ₁');
      angleArc(ctx, p, B, ang(B, nB), ang(B, A), R2, p.hand, 'θ₂');
    }
    if (prism) label(ctx, p, 'זכוכית', E1[0] + (E2[0] - E1[0]) * 0.5, E1[1] - 14, { color: p.ink2, size: 12 });
    else label(ctx, p, 'מראה 1', E1[0] - 40, E1[1] + 18, { color: p.ink2, size: 12 });
    return;
  }

  // parallel faces of a slab: the ray between them is straight
  const top = HALF;
  const xT = -top / tanDeg(s.alpha);
  const T = S(xT, top);
  const Bt = S(-xT, -top);
  medium(ctx, [S(-1.55, top), S(1.55, top), S(1.55, -top), S(-1.55, -top)], withAlpha(p.glassFill, 0.32), p.ink2);
  ray(ctx, T, Bt, { color: p.ray });
  const leftEdge = S(-1.55, top);
  const rightEdge = S(1.55, -top);
  angleArc(ctx, p, T, 0, ang(T, Bt), R1, p.accent, 'α');
  angleArc(ctx, p, Bt, Math.PI, ang(Bt, T), R1, p.accent, 'α');
  normalLine(ctx, p, T, 0, 1, 56);
  normalLine(ctx, p, Bt, 0, 1, 56);
  angleArc(ctx, p, T, Math.PI / 2, ang(T, Bt), R2, p.hand, 'θ');
  angleArc(ctx, p, Bt, -Math.PI / 2, ang(Bt, T), R2, p.hand, 'θ');
  label(ctx, p, 'פאה עליונה', leftEdge[0] + 4, leftEdge[1] - 12, { color: p.ink2, size: 12, align: 'left' });
  label(ctx, p, 'פאה תחתונה', rightEdge[0] - 4, rightEdge[1] + 14, { color: p.ink2, size: 12, align: 'right' });
}

function drawRight({ ctx, view, palette: p }: FrameInfo, s: State) {
  const S = (x: number, y: number) => toScreen(view, x, y);
  const legStyle = (a: Pt, b: Pt) => {
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
    ctx.restore();
  };
  const rightMark = (c: Pt, ux: number, uy: number, vx: number, vy: number) => {
    const m = 11;
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(c[0] + ux * m, c[1] + uy * m);
    ctx.lineTo(c[0] + ux * m + vx * m, c[1] + uy * m + vy * m);
    ctx.lineTo(c[0] + vx * m, c[1] + vy * m);
    ctx.stroke();
    ctx.restore();
  };

  if (s.scene === 'pool') {
    const q = poolPoints(s);
    const O = S(q.O[0], q.O[1]);
    const D = S(q.D[0], q.D[1]);
    const H = S(q.H[0], q.H[1]);
    // water from the surface to the bottom, wider than any ray can reach
    medium(ctx, [S(-3.4, q.O[1]), S(3.5, q.O[1]), S(3.5, q.D[1]), S(-3.4, q.D[1])], withAlpha(p.water, 0.3), 'transparent');
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(S(-3.4, q.O[1])[0], O[1]);
    ctx.lineTo(S(3.5, q.O[1])[0], O[1]);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = p.ink;
    ctx.beginPath();
    ctx.moveTo(S(-3.4, q.D[1])[0], D[1]);
    ctx.lineTo(S(3.5, q.D[1])[0], D[1]);
    ctx.stroke();
    ctx.restore();
    legStyle(O, D);
    legStyle(D, H);
    ray(ctx, O, H, { color: p.rayTrans });
    rightMark(D, 1, 0, 0, -1);
    if (s.theta > 0) angleArc(ctx, p, O, Math.PI / 2, ang(O, H), 42, p.accent, 'θ');
    label(ctx, p, `h = ${fmt(s.h)} m`, O[0] - 8, (O[1] + D[1]) / 2, { color: p.ink, size: 13, align: 'right', bg: p.paper }, false);
    if (q.x > 0.05) label(ctx, p, `x = ${fmt(q.x)} m`, (D[0] + H[0]) / 2, D[1] + 16, { color: p.ink, size: 13, bg: p.paper }, false);
    const L = rayAcrossLayer(s.h, s.theta).path;
    const n = [Math.cos(toRad(s.theta)), Math.sin(toRad(s.theta))];
    label(ctx, p, `L = ${fmt(L)} m`, (O[0] + H[0]) / 2 + n[0] * 30, (O[1] + H[1]) / 2 - n[1] * 30 + 0, { color: p.rayTrans, size: 13, bg: p.paper }, false);
    label(ctx, p, 'פני המים', S(1.6, 0)[0], O[1] - 12, { color: p.ink2, size: 12 });
    label(ctx, p, 'קרקעית', S(2.6, 0)[0], D[1] + 16, { color: p.ink2, size: 12 });
    return;
  }

  // the stick and its shadow
  const q = shadowPoints(s);
  const foot = S(q.foot[0], q.foot[1]);
  const topS = S(q.top[0], q.top[1]);
  const tip = S(q.tip[0], q.tip[1]);
  ctx.save();
  ctx.strokeStyle = p.ink3;
  ctx.lineWidth = 1.2;
  const g0 = S(-3.5, q.G);
  const g1 = S(3.5, q.G);
  ctx.beginPath();
  ctx.moveTo(g0[0], g0[1]);
  ctx.lineTo(g1[0], g1[1]);
  ctx.stroke();
  for (let gx = g0[0] + 4; gx < g1[0]; gx += 12) {
    ctx.beginPath();
    ctx.moveTo(gx, g0[1]);
    ctx.lineTo(gx - 6, g0[1] + 7);
    ctx.stroke();
  }
  // the shadow on the ground
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 6;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(foot[0], foot[1] - 3);
  ctx.lineTo(tip[0], tip[1] - 3);
  ctx.stroke();
  ctx.restore();
  // parallel sunrays: the one past the top of the stick ends at the tip of the shadow
  const dir: Pt = [cosDeg(s.alpha), -sinDeg(s.alpha)];
  for (const off of [-1.2, 1.2]) {
    const a: Pt = [q.top[0] - 3 * dir[0] + off, q.top[1] - 3 * dir[1]];
    const b: Pt = [a[0] + 3.4 * dir[0], a[1] + 3.4 * dir[1]];
    ray(ctx, S(a[0], a[1]), S(b[0], b[1]), { color: p.ray, power: 0.2, every: 0 });
  }
  const start: Pt = [q.top[0] - 1.2 * dir[0], q.top[1] - 1.2 * dir[1]];
  ray(ctx, S(start[0], start[1]), tip, { color: p.ray });
  ctx.save();
  ctx.strokeStyle = p.equip;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(foot[0], foot[1]);
  ctx.lineTo(topS[0], topS[1]);
  ctx.stroke();
  ctx.restore();
  rightMark(foot, 1, 0, 0, -1);
  angleArc(ctx, p, tip, Math.PI, ang(tip, topS), 40, p.accent, 'α');
  // inside the triangle, beside the stick: the left margin is too narrow for it
  label(ctx, p, `h = ${fmt(s.h)} m`, foot[0] + 10, foot[1] - (foot[1] - topS[1]) * 0.4, { color: p.ink, size: 13, align: 'left', bg: p.paper }, false);
  label(ctx, p, `s = ${fmt(q.s)} m`, (foot[0] + tip[0]) / 2, foot[1] + 18, { color: p.ink, size: 13, bg: p.paper }, false);
  label(ctx, p, 'קרן שמש', S(-3.2, 0)[0], S(0, 2.3)[1], { color: p.ray, size: 12, align: 'left' });
}

function drawSimilar({ ctx, view, palette: p }: FrameInfo, s: State) {
  const S = (x: number, y: number) => toScreen(view, x, y);
  const q = similarPoints(s);
  const P = S(q.P[0], q.P[1]);
  const ob = S(q.obase[0], q.obase[1]);
  const ot = S(q.otip[0], q.otip[1]);
  const ib = S(q.ibase[0], q.ibase[1]);
  const it = S(q.itip[0], q.itip[1]);
  const tri = (a: Pt, b: Pt, c: Pt, fill: string) => {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(c[0], c[1]);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  // the axis
  ctx.save();
  ctx.strokeStyle = p.ink3;
  ctx.setLineDash([8, 5]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(S(-60, q.P[1])[0], P[1]);
  ctx.lineTo(S(60, q.P[1])[0], P[1]);
  ctx.stroke();
  ctx.restore();

  if (s.scene === 'pinhole') {
    tri(ob, ot, P, withAlpha(p.accent, 0.14));
    tri(ib, it, P, withAlpha(p.hand, 0.18));
    // the box: a wall with the hole, and the screen at the back
    const wallTop = S(0, 44);
    const wallBot = S(0, -44);
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(wallTop[0], wallTop[1]);
    ctx.lineTo(P[0], P[1] - 5);
    ctx.moveTo(P[0], P[1] + 5);
    ctx.lineTo(wallBot[0], wallBot[1]);
    ctx.stroke();
    ctx.restore();
    screenGlyph(ctx, p, S(q.ibase[0], 44), S(q.ibase[0], -44));
    ray(ctx, ot, it, { color: p.ray });
    ray(ctx, ob, ib, { color: p.ray, power: 0.4, every: 0 });
    objectArrow(ctx, p, ob, ot, 'object');
    objectArrow(ctx, p, ib, it, 'real');
    label(ctx, p, 'חור', P[0] + 6, P[1] - 14, { color: p.ink2, size: 12, align: 'left' });
  } else {
    tri(P, ob, ot, withAlpha(p.accent, 0.2));
    tri(P, ib, it, withAlpha(p.hand, 0.12));
    screenGlyph(ctx, p, S(q.ibase[0], q.P[1] - 2), S(q.ibase[0], 46));
    // the shadow on the screen
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(ib[0] + 4, ib[1]);
    ctx.lineTo(it[0] + 4, Math.max(it[1], S(0, 46)[1]));
    ctx.stroke();
    ctx.restore();
    ray(ctx, P, it, { color: p.ray });
    ray(ctx, P, ib, { color: p.ray, power: 0.4, every: 0 });
    opaqueBody(ctx, p, [S(q.obase[0] - 1, q.obase[1]), S(q.obase[0] + 1, q.obase[1]), S(q.otip[0] + 1, q.otip[1]), S(q.otip[0] - 1, q.otip[1])]);
    lampGlyph(ctx, p, P);
    label(ctx, p, 'צל', ib[0] + 14, (ib[1] + Math.max(it[1], S(0, 46)[1])) / 2, { color: p.ink, size: 12, align: 'left' });
  }
  // the dimensions
  label(ctx, p, `h = ${s.h} cm`, ot[0] - 8, (ob[1] + ot[1]) / 2, { color: p.ink, size: 12, align: 'right', bg: p.paper }, false);
  label(ctx, p, `h' = ${fmt(q.hp)} cm`, ib[0] + 10, (ib[1] + it[1]) / 2, { color: p.accent, size: 12, align: 'left', bg: p.paper }, false);
  // dimension lines low in the figure, clear of the object and the image
  const yDim = s.scene === 'pinhole' ? S(0, -40)[1] : S(0, q.P[1] - 5)[1];
  const uA = s.scene === 'pinhole' ? ob : P;
  const uB = s.scene === 'pinhole' ? P : ob;
  const vA = s.scene === 'pinhole' ? P : ob;
  dim(ctx, p, uA[0], uB[0], yDim, `u = ${s.u} cm`);
  dim(ctx, p, vA[0], ib[0], yDim, `v = ${s.v} cm`);
}

/** a dimension line between two x positions at screen height y, with its text below */
function dim(ctx: CanvasRenderingContext2D, p: FrameInfo['palette'], x1: number, x2: number, y: number, text: string) {
  ctx.save();
  ctx.strokeStyle = p.ink2;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.moveTo(x1, y - 4);
  ctx.lineTo(x1, y + 4);
  ctx.moveTo(x2, y - 4);
  ctx.lineTo(x2, y + 4);
  ctx.stroke();
  ctx.restore();
  label(ctx, p, text, (x1 + x2) / 2, y + 11, { color: p.ink2, size: 11, weight: 500 }, false);
}

