/**
 * The dispersion bench of lesson 3.6, in three modes. Light of each colour is traced separately with
 * traceRay through bodies whose index is a function of the colour (dispersiveIndex from
 * physics/dispersion), so the fan of colours is the physics, not a picture of it.
 *
 * `prism`: white light (or one colour) through a 60° glass prism onto a screen, with Newton's two
 *   follow-ups: an inverted prism that recombines the colours, and the experimentum crucis, a slit that
 *   passes one colour into a second prism.
 * `interface`: white light from air into glass or water at one flat boundary; the readouts give the
 *   two angles of refraction, the angle between red and violet, and the speed of each colour.
 * `slab`: white light through a parallel-sided slab: the colours part inside and leave parallel.
 *
 * The true spread of glass is a fraction of a degree, too thin to see, so by default the drawing widens
 * it (and says so on the canvas); `real` draws it true. The readouts always give the true values.
 *
 * Steps drive it with { angle, source, second, pick, material, thickness, real }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { dispersiveIndex, indexFor, prismSplit, slabSplit, speedFor, splitAngle, type ColourId, type Material } from '~/physics/dispersion';
import { COLOURS, deg, prism, prismPoly, rad, rect, reflectance, traceRay, type Colour, type Scene } from '~/physics/refraction';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { chevron } from './core/ink';
import { angleArc, extension, indexTint, laser, medium, normalLine, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

type Mode = 'prism' | 'interface' | 'slab';
type Source = 'white' | ColourId;
type Second = 'none' | 'recombine' | 'crucis';

const COLOUR_IDS = COLOURS.map((c) => c.id);
const isColour = (x: unknown): x is ColourId => typeof x === 'string' && (COLOUR_IDS as string[]).includes(x);
const byId = (id: ColourId) => COLOURS.find((c) => c.id === id)!;
const MATERIAL_HE: Record<Material, string> = { glass: 'זכוכית', water: 'מים' };
const PRISM_A = 60;
/** how much the drawing widens the fan, per mode, when `real` is off */
const STRETCH: Record<Mode, number> = { prism: 4, interface: 12, slab: 12 };

const TASK_LABEL: Record<string, string> = {
  single: 'שלחו דרך המנסרה אור של צבע אחד בלבד. האם הוא מתפרק?',
  crucis: 'העבירו צבע אחד דרך החריץ אל המנסרה השנייה. האם הוא מתפרק שוב?',
  recombine: 'הוסיפו מנסרה הפוכה מיד אחרי הראשונה. מה קורה לצבעים?',
  zero: 'שלחו את האור הלבן בניצב לגבול. האם הצבעים נפרדים?',
  wide: 'מצאו את זווית הפגיעה שבה המניפה של הצבעים רחבה ביותר.',
  water: 'החליפו את הזכוכית במים. האם גם במים יש נפיצה?',
  thick: 'הגדילו את עובי הלוח ל־40 מ״מ לפחות. האם הקרניים היוצאות עדיין מקבילות?',
  real: 'כבו את ההגדלה וראו את הנפיצה בגודלה האמיתי.',
};

interface State {
  angle: number;
  source: Source;
  second: Second;
  pick: ColourId;
  material: Material;
  /** slab thickness [mm] */
  thickness: number;
  real: boolean;
}

export interface DispersionBenchProps {
  id: string;
  mode?: Mode;
  angle?: number;
  source?: Source;
  second?: Second;
  pick?: ColourId;
  material?: Material;
  thickness?: number;
  real?: boolean;
  tasks?: string[];
}

const initial = (p: DispersionBenchProps): State => ({
  angle: p.angle ?? 50,
  source: p.source ?? 'white',
  second: p.second ?? 'none',
  pick: p.pick ?? 'green',
  material: p.material ?? 'glass',
  thickness: p.thickness ?? 4,
  real: p.real ?? false,
});

const f2 = (x: number) => x.toFixed(2);
const f1 = (x: number) => x.toFixed(1).replace(/\.0$/, '');

type V = [number, number];
const rotate = (pts: readonly Vec2[], c: Vec2, a: number): V[] =>
  pts.map(([x, y]) => [c[0] + (x - c[0]) * Math.cos(a) - (y - c[1]) * Math.sin(a), c[1] + (x - c[0]) * Math.sin(a) + (y - c[1]) * Math.cos(a)]);

/** A beam of white light: a pale core inside a grey edge, with direction chevrons. */
function whiteRay(ctx: CanvasRenderingContext2D, p: Palette, a: Pt, b: Pt, every = 100) {
  ray(ctx, a, b, { color: p.ink3, width: 6.5, every: 0 });
  ray(ctx, a, b, { color: '#ffffff', width: 3, every: 0 });
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy);
  if (L < 1 || every <= 0) return;
  const k = Math.max(1, Math.floor(L / every));
  for (let i = 0; i < k; i++) {
    const t = (i + 0.5) / k;
    chevron(ctx, a[0] + dx * t, a[1] + dy * t, dx / L, dy / L, 8, p.ink2);
  }
}

/* ------------------------------------------------------------------ prism layouts */

interface PrismLayout {
  bodies: V[][];
  start: V;
  dir: V;
  /** x of the slit board (crucis only) */
  slitX?: number;
  screenX: number;
}

const SCREEN_X = 0.92;

/** The first prism and the beam; the crucis layout turns the first stage so its colours leave about level. */
function prismLayout(second: Second, angle: number): PrismLayout {
  const A = rad(PRISM_A);
  const turn = second === 'crucis' ? rad(18) : 0;
  const base = second === 'crucis' ? prismPoly(-0.5, -0.3, 0.56, A) : prismPoly(-0.42, -0.34, 0.62, A);
  const centre: Vec2 = second === 'crucis' ? [-0.5, -0.3 + 0.56 / 3] : [-0.42, -0.34 + 0.62 / 3];
  const P1 = rotate(base, centre, turn);
  // the beam meets the middle of the left face; the face normal points 30° below the horizontal (inward)
  const M: V = [(P1[0][0] + P1[2][0]) / 2, (P1[0][1] + P1[2][1]) / 2];
  const a = turn + rad(-30 + angle);
  const dir: V = [Math.cos(a), Math.sin(a)];
  const back = 0.3; // keeps the laser body on the canvas at large incidence
  const start: V = [M[0] - back * dir[0], M[1] - back * dir[1]];
  const bodies = [P1];
  if (second === 'recombine') {
    // an equal prism, apex down, its first face parallel to the second face of the first prism
    const g: Vec2 = [0.05, 0];
    const [bl, br, apex] = P1;
    bodies.push([
      [apex[0] + g[0], apex[1] + g[1]],
      [apex[0] + br[0] - bl[0] + g[0], apex[1] + br[1] - bl[1] + g[1]],
      [br[0] + g[0], br[1] + g[1]],
    ]);
  }
  if (second === 'crucis') bodies.push(rotate(prismPoly(0.5, -0.36, 0.5, A), [0.5, -0.36 + 0.5 / 3], rad(-20)));
  return { bodies, start, dir, slitX: second === 'crucis' ? 0.08 : undefined, screenX: SCREEN_X };
}

export default function DispersionBench(props: DispersionBenchProps) {
  const mode: Mode = props.mode ?? 'prism';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          angle: typeof st.angle === 'number' ? st.angle : prev.angle,
          source: st.source === 'white' || isColour(st.source) ? (st.source as Source) : prev.source,
          second: st.second === 'none' || st.second === 'recombine' || st.second === 'crucis' ? st.second : prev.second,
          pick: isColour(st.pick) ? st.pick : prev.pick,
          material: st.material === 'glass' || st.material === 'water' ? st.material : prev.material,
          thickness: typeof st.thickness === 'number' ? st.thickness : prev.thickness,
          real: typeof st.real === 'boolean' ? st.real : prev.real,
        }));
      }),
    [props.id],
  );

  const minAngle = mode === 'prism' ? 30 : 0;
  const maxAngle = mode === 'prism' ? 80 : 85;
  const clamp = (a: number) => Math.max(minAngle, Math.min(maxAngle, Math.round(a)));
  const stretch = s.real ? 1 : STRETCH[mode];
  const mat: Material = mode === 'interface' ? s.material : 'glass';
  const nDraw = dispersiveIndex(mat, stretch);
  const nRed = indexFor(mat, 'red');
  const nViolet = indexFor(mat, 'violet');
  const th = rad(s.angle);

  /* ---- tasks */
  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (mode === 'prism') {
      if (s.source !== 'white') mark('single');
      if (s.second === 'crucis') mark('crucis');
      if (s.second === 'recombine' && s.source === 'white') mark('recombine');
    } else if (mode === 'interface') {
      if (s.angle === 0) mark('zero');
      if (s.angle >= 80) mark('wide');
      if (s.material === 'water') mark('water');
    } else {
      if (s.thickness >= 40) mark('thick');
    }
    if (s.real) mark('real');
  }, [s, props.id, props.tasks, mode]);

  /* ---- drawing */
  const stretchNote = (ctx: CanvasRenderingContext2D, p: Palette, h: number) => {
    if (stretch > 1) label(ctx, p, `בציור הנפיצה מוגדלת פי ${stretch}`, 14, h - 14, { color: p.ink2, size: 12, align: 'left', weight: 600 });
  };

  const drawPrism = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (q: Vec2) => toScreen(view, q[0], q[1]);
    const L = prismLayout(s.second, s.angle);
    for (const b of L.bodies) medium(ctx, b.map(S), indexTint(p.glassFill, 1.52), p.ink2);
    const colours: Colour[] = s.source === 'white' ? COLOURS : [byId(s.source)];
    // the slit passes the picked colour only: find where it meets the board, then open the slit there
    const stops: [Vec2, Vec2][] = [[[L.screenX, -0.75], [L.screenX, 0.75]]];
    let slitY: number | null = null;
    if (L.slitX !== undefined) {
      const probe: Scene = { bodies: [{ poly: L.bodies[0], n: nDraw }], ambient: 1, stops: [[[L.slitX, -0.75], [L.slitX, 0.75]]] };
      const segs = traceRay(probe, L.start, L.dir, { nm: byId(s.pick).nm, reach: 3 });
      slitY = segs[segs.length - 1].b[1];
      const w = 0.0015;
      stops.push([[L.slitX, -0.75], [L.slitX, slitY - w]], [[L.slitX, slitY + w], [L.slitX, 0.75]]);
    }
    const scene: Scene = { bodies: L.bodies.map((poly) => ({ poly, n: nDraw })), ambient: 1, stops };
    // incident beam
    const firstHit = traceRay(scene, L.start, L.dir, { nm: 550, reach: 3 })[0].b;
    if (s.source === 'white') whiteRay(ctx, p, S(L.start), S(firstHit));
    else ray(ctx, S(L.start), S(firstHit), { color: byId(s.source).css, width: 2.6, every: 100 });
    const ends: { c: Colour; at: Vec2 }[] = [];
    for (const c of colours) {
      const segs = traceRay(scene, L.start, L.dir, { nm: c.nm, reach: 3 });
      for (const seg of segs) if (seg.depth > 0) ray(ctx, S(seg.a), S(seg.b), { color: c.css, width: 2, every: seg.depth === 1 ? 0 : 110 });
      ends.push({ c, at: segs[segs.length - 1].b });
    }
    laser(ctx, p, S(L.start), Math.atan2(-L.dir[1], L.dir[0]), focused);
    // the screen, and the slit board
    const scr = (x: number, y0: number, y1: number) => {
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(...S([x, y0]));
      ctx.lineTo(...S([x, y1]));
      ctx.stroke();
      ctx.restore();
    };
    scr(L.screenX, -0.72, 0.42);
    label(ctx, p, 'מסך', S([L.screenX, -0.72])[0] - 8, S([L.screenX, -0.72])[1] + 2, { color: p.ink2, size: 12, align: 'right' });
    if (L.slitX !== undefined && slitY !== null) {
      scr(L.slitX, -0.72, slitY - 0.012);
      scr(L.slitX, slitY + 0.012, 0.42);
      label(ctx, p, 'לוח עם חריץ', S([L.slitX, 0.42])[0], S([L.slitX, 0.42])[1] - 12, { color: p.ink2, size: 12 });
    }
    // name the colours where they land on the screen (the first and the last, and the one alone)
    const onScreen = ends.filter((e) => Math.abs(e.at[0] - L.screenX) < 1e-6);
    const named = onScreen.length <= 1 ? onScreen : [onScreen[0], onScreen[onScreen.length - 1]];
    for (const e of named) {
      const [x, y] = S(e.at);
      label(ctx, p, e.c.he, x - 10, y + (e === onScreen[0] && onScreen.length > 1 ? -8 : 8), { color: e.c.css, size: 12, align: 'right', weight: 700 });
    }
    label(ctx, p, s.source === 'white' ? 'אור לבן' : `אור ${byId(s.source).he}`, 14, 18, { color: p.ink2, size: 13, align: 'left' });
    stretchNote(ctx, p, view.h);
  };

  const drawInterface = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (x: number, y: number) => toScreen(view, x, y);
    const nMid = indexFor(mat, 550);
    medium(ctx, [S(-2, 2), S(2, 2), S(2, 0), S(-2, 0)], indexTint(p.glassFill, 1), 'transparent');
    medium(ctx, [S(-2, 0), S(2, 0), S(2, -2), S(-2, -2)], mat === 'water' ? indexTint(p.water, nMid) : indexTint(p.glassFill, nMid), 'transparent');
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(...S(-2, 0));
    ctx.lineTo(...S(2, 0));
    ctx.stroke();
    ctx.restore();
    const O = S(0, 0);
    normalLine(ctx, p, O, 0, 1, view.h * 0.46);
    const Lw: Vec2 = [-0.62 * Math.sin(th), 0.62 * Math.cos(th)];
    const Lpt = S(Lw[0], Lw[1]);
    // the weak reflection, for honesty: a boundary always reflects a little
    const R = reflectance(1, nMid, th);
    ray(ctx, O, S(0.7 * Math.sin(th), 0.7 * Math.cos(th)), { color: p.ink3, power: R, width: 3 });
    whiteRay(ctx, p, Lpt, O);
    const tip = (c: Colour, r: number) => {
      const t = Math.asin(Math.sin(th) / nDraw(c.nm));
      return S(r * Math.sin(t), -r * Math.cos(t));
    };
    for (const c of COLOURS) ray(ctx, O, tip(c, 0.72), { color: c.css, width: 2, every: 120 });
    laser(ctx, p, Lpt, Math.atan2(O[1] - Lpt[1], O[0] - Lpt[0]), focused);
    if (s.angle >= 2) {
      const ang = (pt: readonly [number, number]) => Math.atan2(pt[1] - O[1], pt[0] - O[0]);
      angleArc(ctx, p, O, -Math.PI / 2, ang(Lpt), 46, p.ink2, 'θ₁');
      angleArc(ctx, p, O, ang(tip(byId('red'), 1)), ang(tip(byId('violet'), 1)), view.ppm * 0.56, p.ink, 'Δθ');
      const red = tip(byId('red'), 0.8);
      const vio = tip(byId('violet'), 0.8);
      label(ctx, p, 'אדום', red[0] + 12, red[1] + 6, { color: byId('red').css, size: 12, align: 'left', weight: 700 });
      label(ctx, p, 'סגול', vio[0] - 12, vio[1] + 6, { color: byId('violet').css, size: 12, align: 'right', weight: 700 });
    }
    label(ctx, p, 'אוויר', 14, 18, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, MATERIAL_HE[mat], 14, view.h - 52, { color: p.ink2, size: 13, align: 'left' });
    stretchNote(ctx, p, view.h - 16);
  };

  const SLAB_T = 0.44;
  const drawSlab = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (q: Vec2) => toScreen(view, q[0], q[1]);
    const top = SLAB_T / 2;
    const slab = rect(-2, -top, 4, SLAB_T);
    medium(ctx, slab.map(S), indexTint(p.glassFill, 1.52), p.ink2);
    const O: Vec2 = [-0.42, top];
    const dir: Vec2 = [Math.sin(th), -Math.cos(th)];
    const start: Vec2 = [O[0] - 0.6 * dir[0], O[1] - 0.6 * dir[1]];
    normalLine(ctx, p, S(O), 0, 1, view.ppm * 0.3);
    // where the beam would go with no slab: the exit rays are parallel to this line
    extension(ctx, S(O), S([O[0] + 1.6 * dir[0], O[1] + 1.6 * dir[1]]), p.ink3);
    const R = reflectance(1, 1.52, th);
    ray(ctx, S(O), S([O[0] + 0.6 * Math.sin(th), top + 0.6 * Math.cos(th)]), { color: p.ink3, power: R, width: 3 });
    whiteRay(ctx, p, S(start), S(O));
    const scene: Scene = { bodies: [{ poly: slab, n: nDraw }], ambient: 1 };
    for (const c of COLOURS) {
      const segs = traceRay(scene, start, dir, { nm: c.nm, reach: 1.2 });
      for (const seg of segs) if (seg.depth > 0) ray(ctx, S(seg.a), S(seg.b), { color: c.css, width: 2, every: seg.depth === 1 ? 0 : 120 });
    }
    laser(ctx, p, S(start), Math.atan2(-dir[1], dir[0]), focused);
    if (s.angle >= 2) angleArc(ctx, p, S(O), -Math.PI / 2, Math.atan2(S(start)[1] - S(O)[1], S(start)[0] - S(O)[0]), 40, p.ink2, 'θ₁');
    label(ctx, p, `לוח זכוכית בעובי ${f1(s.thickness)} מ״מ (בציור מוגדל)`, 14, S([0, -top])[1] + 18, { color: p.ink2, size: 12, align: 'left' });
    label(ctx, p, 'אור לבן', 14, 18, { color: p.ink2, size: 13, align: 'left' });
    stretchNote(ctx, p, view.h);
  };

  const draw = mode === 'prism' ? drawPrism : mode === 'interface' ? drawInterface : drawSlab;
  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 2, worldHeight: 1.5, animate: false });
  useEffect(invalidate, [s, focused, mode]);

  const setAngle = (a: number) => setS((prev) => ({ ...prev, angle: clamp(a) }));

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    if (mode !== 'interface') return;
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
      setLive(`זווית הפגיעה ${s.angle} מעלות.`);
      return;
    }
    if (!drag.current) return;
    setAngle(deg(Math.atan2(Math.max(0, -wx), Math.max(0.02, wy))));
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') setAngle(s.angle + step);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') setAngle(s.angle - step);
    else return;
    e.preventDefault();
  };

  const reset = () => {
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const angleSlider = (
    <Slider
      label="זווית הפגיעה"
      min={minAngle}
      max={maxAngle}
      step={1}
      value={s.angle}
      format={(v) => `${v}°`}
      onChange={(v) => {
        setAngle(v);
        setLive(`זווית הפגיעה ${v} מעלות.`);
      }}
    />
  );
  const realToggle = (
    <Toggle
      label="הנפיצה בגודלה האמיתי"
      on={s.real}
      onChange={(v) => {
        setS({ ...s, real: v });
        setLive(v ? 'הציור מראה את הנפיצה בגודלה האמיתי.' : `הציור מגדיל את הנפיצה פי ${STRETCH[mode]}.`);
      }}
    />
  );

  /* ---- prism mode */
  if (mode === 'prism') {
    const A = rad(PRISM_A);
    const dev = (c: ColourId) => prism(A, indexFor('glass', c), th).deviation;
    const dR = dev('red');
    const dV = dev('violet');
    const split = prismSplit(A, indexFor('glass', 'red'), indexFor('glass', 'violet'), th);
    const what =
      s.second === 'crucis'
        ? `לוח עם חריץ מעביר רק את האור ה${byId(s.pick).he} אל מנסרה שנייה. האור הזה נשבר שוב, ונשאר ${byId(s.pick).he}.`
        : s.second === 'recombine'
          ? 'מנסרה הפוכה מיד אחרי הראשונה מחזירה את הצבעים לכיוון אחד, ועל המסך מגיעה אלומה לבנה.'
          : s.source === 'white'
            ? 'על המסך נפרש ספקטרום, מאדום, שמוסט הכי מעט, ועד סגול, שמוסט הכי הרבה.'
            : `האור ה${byId(s.source).he} משנה כיוון, אבל לא מתפרק לצבעים.`;
    return (
      <SimShell
        fig={props.id}
        label={`מנסרת זכוכית שזווית הראש שלה ${PRISM_A} מעלות. ${s.source === 'white' ? 'אור לבן' : `אור ${byId(s.source).he}`} פוגע בה בזווית פגיעה ${s.angle} מעלות. ${what}`}
        canvasRef={canvasRef}
        aspect={4 / 3}
        live={live}
        tasks={tasks}
        onKeyDown={onKey}
        onPointerDown={() => setFocused(true)}
        onReset={reset}
        readout={
          <>
            <span>
              <b class="q">θ₁ = {s.angle}°</b>
            </span>
            <span>
              זווית ההסחה, אדום: <b class="q">{dR === null ? '—' : `${f2(deg(dR))}°`}</b>
            </span>
            <span>
              זווית ההסחה, סגול: <b class="q">{dV === null ? '—' : `${f2(deg(dV))}°`}</b>
            </span>
            <span>
              הזווית בין האדום לסגול: <b class="q">{split === null ? '—' : `${f2(deg(split))}°`}</b>
            </span>
          </>
        }
        controls={
          <>
            {angleSlider}
            <div class="group" role="group" aria-label="מקור האור">
              <span class="group-label">האור:</span>
              <Toggle label="לבן" on={s.source === 'white'} onChange={() => setS({ ...s, source: 'white' })} />
              {COLOURS.map((c) => (
                <Toggle
                  key={c.id}
                  label={c.he}
                  swatch={c.css}
                  on={s.source === c.id}
                  onChange={() => {
                    setS({ ...s, source: c.id, second: s.second === 'crucis' ? 'none' : s.second });
                    setLive(`אור ${c.he} בלבד.`);
                  }}
                />
              ))}
            </div>
            <div class="group" role="group" aria-label="מה עומד אחרי המנסרה">
              <span class="group-label">אחרי המנסרה:</span>
              <Toggle label="רק מסך" on={s.second === 'none'} onChange={() => setS({ ...s, second: 'none' })} />
              <Toggle
                label="מנסרה הפוכה"
                on={s.second === 'recombine'}
                onChange={() => {
                  setS({ ...s, second: 'recombine' });
                  setLive('מנסרה הפוכה נוספה אחרי הראשונה.');
                }}
              />
              <Toggle
                label="חריץ ומנסרה שנייה"
                on={s.second === 'crucis'}
                onChange={() => {
                  setS({ ...s, second: 'crucis', source: 'white' });
                  setLive(`החריץ מעביר אור ${byId(s.pick).he} אל מנסרה שנייה.`);
                }}
              />
            </div>
            {s.second === 'crucis' && (
              <div class="group" role="group" aria-label="הצבע שעובר בחריץ">
                <span class="group-label">החריץ מעביר:</span>
                {COLOURS.map((c) => (
                  <Toggle
                    key={c.id}
                    label={c.he}
                    swatch={c.css}
                    on={s.pick === c.id}
                    onChange={() => {
                      setS({ ...s, pick: c.id });
                      setLive(`החריץ מעביר אור ${c.he}.`);
                    }}
                  />
                ))}
              </div>
            )}
            {realToggle}
          </>
        }
      />
    );
  }

  /* ---- interface mode */
  if (mode === 'interface') {
    const tR = Math.asin(Math.sin(th) / nRed);
    const tV = Math.asin(Math.sin(th) / nViolet);
    const split = splitAngle(nRed, nViolet, th) ?? 0;
    return (
      <SimShell
        fig={props.id}
        label={`אור לבן עובר מאוויר ל${MATERIAL_HE[mat]} בזווית פגיעה ${s.angle} מעלות. ${s.angle === 0 ? 'בפגיעה ניצבת כל הצבעים ממשיכים יחד, בלי להיפרד.' : `האדום נשבר בזווית ${f2(deg(tR))} מעלות והסגול בזווית ${f2(deg(tV))} מעלות: הסגול קרוב יותר לאנך, והזווית ביניהם ${f2(deg(split))} מעלות.`}`}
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
        onReset={reset}
        readout={
          <>
            <span>
              <b class="q">θ₁ = {s.angle}°</b>
            </span>
            <span>
              אדום: <b class="q">n = {nRed.toFixed(3)}, θ₂ = {f2(deg(tR))}°</b>
            </span>
            <span>
              סגול: <b class="q">n = {nViolet.toFixed(3)}, θ₂ = {f2(deg(tV))}°</b>
            </span>
            <span>
              <b class="q">Δθ = {f2(deg(split))}°</b>
            </span>
            <span>
              מהירות: אדום <b class="q">{(speedFor(mat, 'red') / 1e8).toFixed(3)}·10⁸ m/s</b>, סגול{' '}
              <b class="q">{(speedFor(mat, 'violet') / 1e8).toFixed(3)}·10⁸ m/s</b>
            </span>
          </>
        }
        controls={
          <>
            {angleSlider}
            <div class="group" role="group" aria-label="החומר למטה">
              <span class="group-label">למטה:</span>
              {(['glass', 'water'] as const).map((m) => (
                <Toggle
                  key={m}
                  label={MATERIAL_HE[m]}
                  on={s.material === m}
                  onChange={() => {
                    setS({ ...s, material: m });
                    setLive(`למטה: ${MATERIAL_HE[m]}.`);
                  }}
                />
              ))}
            </div>
            {realToggle}
          </>
        }
      />
    );
  }

  /* ---- slab mode */
  const sp = slabSplit(s.thickness * 1e-3, nRed, nViolet, th);
  return (
    <SimShell
      fig={props.id}
      label={`אור לבן עובר דרך לוח זכוכית שפאותיו מקבילות, בעובי ${f1(s.thickness)} מילימטר, בזווית פגיעה ${s.angle} מעלות. בתוך הלוח הצבעים נפרדים. כל צבע יוצא בזווית ${s.angle} מעלות, מקביל לאלומה הנכנסת, והקרניים היוצאות רחוקות זו מזו ${f1(sp.across * 1e6)} מיקרומטר בלבד.`}
      canvasRef={canvasRef}
      aspect={4 / 3}
      live={live}
      tasks={tasks}
      onKeyDown={onKey}
      onPointerDown={() => setFocused(true)}
      onReset={reset}
      readout={
        <>
          <span>
            <b class="q">θ₁ = {s.angle}°</b>
          </span>
          <span>
            בתוך הלוח: <b class="q">Δθ = {f2(deg(splitAngle(nRed, nViolet, th) ?? 0))}°</b>
          </span>
          <span>
            ביציאה: כל הצבעים ב־<b class="q">{s.angle}°</b>
          </span>
          <span>
            המרחק בין הקרן האדומה לסגולה ביציאה: <b class="q">{f1(sp.across * 1e6)} μm</b>
          </span>
        </>
      }
      controls={
        <>
          {angleSlider}
          <Slider
            label="עובי הלוח"
            min={1}
            max={50}
            step={1}
            value={s.thickness}
            format={(v) => `${v} מ״מ`}
            onChange={(v) => {
              setS({ ...s, thickness: v });
              setLive(`עובי הלוח ${v} מילימטר.`);
            }}
          />
          {realToggle}
        </>
      }
    />
  );
}
