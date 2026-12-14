/**
 * The diverging-lens figure of lesson 4.4, in two modes.
 *
 * `build`: an object arrow in front of a diverging lens (textbook symbol). The student drags the
 * object (or uses the arrow keys) anywhere from touching the lens to far off the figure. The three
 * special rays leave the object's tip: (1) parallel to the axis, leaving as if from F on the object's
 * side; (2) through the centre, straight on; (3) aimed at F′ beyond the lens, leaving parallel. Their
 * dotted backward extensions meet at the virtual image (dashed arrow). With `track` the figure also
 * draws the segment from the lens rim to F on which the image's tip always lies, and ghost images
 * for several object distances: v runs from 0 to −|f|, m from 1 to 0.
 *
 * `beam`: a parallel beam of width D0 through the lens onto a screen the student slides; the spot
 * width D and the extensions back to F give |f| = D0·d/(D − D0), the lab method for a lens that
 * forms no real image.
 *
 * Steps drive it with { u, f, rays, track } (build) or { d, f } (beam). Lengths in cm, f signed (< 0).
 * Physics comes from physics/lens and physics/diverging; this file only draws.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { focalFromSpot, spotWidth } from '~/physics/diverging';
import { imageOf, outAt, specialRays, type LensRay, type ThinLens } from '~/physics/lens';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { axisMark, extension, lensGlyph, objectArrow, opticalAxis, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr, MINUS } from './core/text';

export type RayId = 'parallel' | 'centre' | 'focal';
const RAY_IDS: RayId[] = ['parallel', 'centre', 'focal'];
const RAY_HE: Record<RayId, string> = {
  parallel: 'קרן 1: מקבילה לציר',
  centre: 'קרן 2: דרך המרכז',
  focal: "קרן 3: אל F′",
};

const TASK_LABEL: Record<string, string> = {
  near: 'קרבו את העצם לעדשה, קרוב יותר מ־F. האם הדמות התהפכה או הפכה לממשית?',
  far: 'הרחיקו את העצם עד הקצה השמאלי של האיור. לאן מתקרבת הדמות?',
  half: 'מצאו מקום לעצם שבו הדמות קטנה פי 2 ממנו.',
  touch: 'הצמידו את העצם כמעט לעדשה. מה גודל הדמות עכשיו?',
  infinity: 'לחצו "עצם רחוק מאוד". איפה הדמות?',
  double: 'הזיזו את המסך עד שהכתם רחב פי 2 מהאלומה.',
  'beam-far': 'הרחיקו את המסך ל־30 ס"מ לפחות, ובדקו שהחישוב של |f| לא משתנה.',
};

/** object height in the build mode [cm] */
const H = 6;
/** the "very far" object of the preset button [cm] */
const FAR_U = 400;
/** beam width in the beam mode [cm] */
const D0 = 4;
/** the world box [cm]; the view is shifted so the lens is not in the middle */
const WORLD_W = 72;
const WORLD_H = 40;
const OX_BUILD = -16;
const OX_BEAM = 12;

type Mode = 'build' | 'beam';

interface State {
  /** object distance [cm], > 0 */
  u: number;
  /** focal length [cm], < 0 */
  f: number;
  rays: RayId[];
  track: boolean;
  /** beam mode: lens-to-screen distance [cm] */
  d: number;
}

export interface DivergingLensProps {
  id: string;
  mode?: Mode;
  u?: number;
  f?: number;
  rays?: RayId[];
  track?: boolean;
  d?: number;
  /** let the student change |f| with a slider */
  pickF?: boolean;
  tasks?: string[];
}

const clampU = (u: number) => Math.max(0.5, Math.min(FAR_U, Math.round(u * 2) / 2));
const clampD = (d: number) => Math.max(2, Math.min(42, Math.round(d)));
const clampF = (f: number) => -Math.max(4, Math.min(20, Math.abs(Math.round(f))));
const isRays = (x: unknown): x is RayId[] => Array.isArray(x) && x.every((r) => RAY_IDS.includes(r as RayId));

const initial = (p: DivergingLensProps): State => ({
  u: clampU(p.u ?? 30),
  f: clampF(p.f ?? -10),
  rays: p.rays ?? [...RAY_IDS],
  track: p.track ?? false,
  d: clampD(p.d ?? 10),
});

/** a number in cm for the figure: 7.5, −3.33, using the true minus sign */
const num = (x: number, d = 2) => {
  const s = Number(x.toFixed(d)).toString();
  return s.replace('-', MINUS);
};

/** Hebrew nature of the image, for readouts and the aria label */
function natureHe(real: boolean, upright: boolean, m: number): string {
  const size = Math.abs(Math.abs(m) - 1) < 1e-6 ? 'שווה בגודלה לעצם' : Math.abs(m) > 1 ? 'מוגדלת' : 'מוקטנת';
  return `${real ? 'ממשית' : 'מדומה'}, ${upright ? 'ישרה' : 'הפוכה'}, ${size}`;
}

export default function DivergingLens(props: DivergingLensProps) {
  const mode: Mode = props.mode ?? 'build';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          u: typeof st.u === 'number' ? clampU(st.u) : prev.u,
          f: typeof st.f === 'number' ? clampF(st.f) : prev.f,
          rays: isRays(st.rays) ? st.rays : prev.rays,
          track: typeof st.track === 'boolean' ? st.track : prev.track,
          d: typeof st.d === 'number' ? clampD(st.d) : prev.d,
        }));
      }),
    [props.id],
  );

  /* ---- physics of the current state */
  const F = Math.abs(s.f);
  const im = imageOf(s.u, s.f, H);
  const D = spotWidth(D0, s.d, s.f);
  const fMeasured = focalFromSpot(D0, s.d, D);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (mode === 'build') {
      if (s.u < F - 0.5) mark('near');
      if (s.u >= 50) mark('far');
      if (Math.abs(im.m - 0.5) < 0.02) mark('half');
      if (s.u <= 1) mark('touch');
      if (s.u >= FAR_U) mark('infinity');
    } else {
      if (Math.abs(D - 2 * D0) < 0.05) mark('double');
      if (s.d >= 30) mark('beam-far');
    }
  }, [s, props.id, props.tasks, mode, F, im.m, D]);

  const shifted = (view: View): View => ({ ...view, ox: mode === 'build' ? OX_BUILD : OX_BEAM, oy: 0 });

  const draw = ({ ctx, view: raw, palette: p }: FrameInfo) => {
    const view = shifted(raw);
    const S = (x: number, y: number) => toScreen(view, x, y);
    const Sv = (q: Vec2) => S(q[0], q[1]);
    const xL = view.ox - view.w / 2 / view.ppm;
    const xR = view.ox + view.w / 2 / view.ppm;
    const yAxis = S(0, 0)[1];
    opticalAxis(ctx, p, yAxis, 0, view.w);
    const lensTop = S(0, mode === 'build' ? 15 : 9)[1];
    const lensBot = S(0, mode === 'build' ? -15 : -9)[1];
    lensGlyph(ctx, p, S(0, 0)[0], lensTop, lensBot, false);
    axisMark(ctx, p, S(-F, 0)[0], yAxis, 'F');
    axisMark(ctx, p, S(F, 0)[0], yAxis, 'F′');
    // the label sits top-left: the top-right corner belongs to the reset and fullscreen buttons
    label(ctx, p, `עדשה מפזרת, ${ltr(`f = ${num(s.f)}`)} ס"מ`, 14, 18, { color: p.ink2, size: 13, align: 'left' });

    if (mode === 'beam') {
      const Fl: Vec2 = [-F, 0];
      for (const y of [-D0 / 2, -D0 / 4, 0, D0 / 4, D0 / 2]) {
        const slope = y / F;
        const end: Vec2 = [s.d, y + slope * s.d];
        ray(ctx, S(xL, y), S(0, y), { color: p.ray, width: 2, every: 110 });
        ray(ctx, S(0, y), Sv(end), { color: p.ray, width: 2, every: 90 });
        if (y !== 0 && Math.abs(y) === D0 / 2) extension(ctx, S(0, y), Sv(Fl), p.ray);
      }
      // the screen
      const sx = S(s.d, 0)[0];
      ctx.save();
      ctx.strokeStyle = focused ? p.accent : p.ink2;
      ctx.lineWidth = focused ? 5 : 4;
      ctx.beginPath();
      ctx.moveTo(sx + 3, S(0, 15)[1]);
      ctx.lineTo(sx + 3, S(0, -15)[1]);
      ctx.stroke();
      // the lit spot
      ctx.strokeStyle = withAlpha(p.ray, 0.9);
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(sx + 3, S(0, D / 2)[1]);
      ctx.lineTo(sx + 3, S(0, -D / 2)[1]);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'מסך', sx + 3, S(0, -15)[1] + 14, { color: p.ink2, size: 12 });
      label(ctx, p, `D = ${num(D, 1)} ס"מ`, sx + 3, S(0, -15)[1] + 30, { color: p.ink, size: 13, weight: 700 });
      label(ctx, p, `D₀ = ${D0} ס"מ`, S(xL, 0)[0] + 50, S(0, D0 / 2)[1] - 14, { color: p.ink2, size: 12 });
      // the distance d, drawn under the axis
      const yd = S(0, -12)[1];
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(S(0, 0)[0], yd);
      ctx.lineTo(sx, yd);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, `d = ${s.d} ס"מ`, (S(0, 0)[0] + sx) / 2, yd + 13, { color: p.ink2, size: 12 });
      return;
    }

    // ---- build mode
    const lens: ThinLens = { x: 0, f: s.f, half: Infinity };
    const P: Vec2 = [-s.u, H];
    const I: Vec2 = [im.v, im.h];
    const rays = specialRays(lens, P);
    const colour: Record<RayId, string> = { parallel: p.ray, centre: p.rayRefl, focal: p.rayTrans };

    if (s.track) {
      // the image tip always lies on the backward extension of ray 1, from the lens rim down to F
      ctx.save();
      ctx.strokeStyle = withAlpha(p.accent, 0.22);
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const a = S(0, H);
      const b = S(-F, 0);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.restore();
      for (const u of [2, 5, 10, 20, 60]) {
        if (Math.abs(u - s.u) < 0.75) continue;
        const g = imageOf(u, s.f, H);
        ctx.save();
        ctx.globalAlpha = 0.35;
        objectArrow(ctx, p, S(g.v, 0), S(g.v, g.h), 'virtual');
        ctx.restore();
      }
      label(ctx, p, 'ראש הדמות תמיד על הפס', S(-F / 2, 0)[0], S(0, -4)[1], { color: p.accent, size: 12 });
    }

    const segOut = (r: LensRay) => outAt(r, xR);
    const hitLabel = (r: LensRay, n: string, c: string) => {
      const q = Sv(r.hit);
      label(ctx, p, n, q[0] + 12, q[1] - 10, { color: c, size: 12, weight: 700 }, false);
    };
    const on = (r: RayId) => s.rays.includes(r);
    // incoming rays start at the object tip, or at the left edge when the object is off the figure
    const start = (r: LensRay): Pt => (P[0] < xL ? S(xL, r.start[1] + r.slopeIn * (xL - r.start[0])) : Sv(P));

    if (on('parallel')) {
      const r = rays.parallel;
      const c = colour.parallel;
      ray(ctx, start(r), Sv(r.hit), { color: c, width: 2.2 });
      ray(ctx, Sv(r.hit), Sv(segOut(r)), { color: c, width: 2.2 });
      extension(ctx, Sv(r.hit), S(-F, 0), c);
      hitLabel(r, '1', c);
    }
    if (on('centre')) {
      const r = rays.centre;
      const c = colour.centre;
      ray(ctx, start(r), Sv(r.hit), { color: c, width: 2.2 });
      ray(ctx, Sv(r.hit), Sv(segOut(r)), { color: c, width: 2.2 });
      hitLabel(r, '2', c);
    }
    if (on('focal') && rays.focal) {
      const r = rays.focal;
      const c = colour.focal;
      ray(ctx, start(r), Sv(r.hit), { color: c, width: 2.2 });
      ray(ctx, Sv(r.hit), Sv(segOut(r)), { color: c, width: 2.2 });
      // where it was heading: toward F′, the focal point beyond the lens (faint, long dashes)
      ctx.save();
      ctx.strokeStyle = withAlpha(c, 0.45);
      ctx.lineWidth = 1.2;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      const h0 = Sv(r.hit);
      const fp = S(F, 0);
      ctx.moveTo(h0[0], h0[1]);
      ctx.lineTo(fp[0], fp[1]);
      ctx.stroke();
      ctx.restore();
      extension(ctx, Sv(r.hit), S(I[0], r.hit[1]), c);
      hitLabel(r, '3', c);
    }

    // object and image
    if (P[0] >= xL) objectArrow(ctx, p, S(P[0], 0), Sv(P), 'object', focused);
    else label(ctx, p, `← העצם רחוק: u = ${num(s.u, 0)} ס"מ`, 14, S(0, H)[1] - 18, { color: p.ink, size: 13, align: 'left' });
    const showImage = s.rays.length >= 2 || s.track;
    if (showImage) objectArrow(ctx, p, S(I[0], 0), Sv(I), 'virtual');
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: WORLD_W, worldHeight: WORLD_H, animate: false });
  useEffect(invalidate, [s, focused, mode]);

  const setU = (u: number) => setS((prev) => ({ ...prev, u: clampU(u) }));
  const setD = (d: number) => setS((prev) => ({ ...prev, d: clampD(d) }));
  const say = (st: { u: number; f: number; d: number }) => {
    if (mode === 'beam') {
      const Dx = spotWidth(D0, st.d, st.f);
      setLive(`המסך במרחק ${st.d} סנטימטר מהעדשה. רוחב הכתם ${num(Dx, 1)} סנטימטר.`);
    } else {
      const g = imageOf(st.u, st.f, H);
      setLive(`העצם במרחק ${num(st.u, 1)} סנטימטר. הדמות במרחק ${num(-g.v, 2)} סנטימטר לפני העדשה, בהגדלה ${num(g.m, 2)}.`);
    }
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const raw = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!raw) return;
    const v = shifted(raw);
    const r = c.getBoundingClientRect();
    const [wx] = toWorld(v, e.clientX - r.left, e.clientY - r.top);
    if (phase === 'down') {
      drag.current = true;
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      drag.current = false;
      say(s);
      return;
    }
    if (!drag.current) return;
    if (mode === 'build') setU(-wx);
    else setD(wx);
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : mode === 'build' ? 0.5 : 1;
    const next = { ...s };
    if (mode === 'build') {
      // light goes left to right: ArrowLeft moves the object away from the lens
      if (e.key === 'ArrowLeft') next.u = clampU(s.u + step);
      else if (e.key === 'ArrowRight') next.u = clampU(s.u - step);
      else return;
    } else {
      if (e.key === 'ArrowRight') next.d = clampD(s.d + step);
      else if (e.key === 'ArrowLeft') next.d = clampD(s.d - step);
      else return;
    }
    e.preventDefault();
    setS(next);
    say(next);
  };

  const reset = () => {
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const fSlider = props.pickF ? (
    <Slider
      label="רוחק המוקד |f|"
      min={4}
      max={20}
      step={1}
      value={F}
      format={(v) => `${v} ס"מ`}
      onChange={(v) => {
        const next = { ...s, f: clampF(-v) };
        setS(next);
        say(next);
      }}
    />
  ) : null;

  if (mode === 'beam') {
    return (
      <SimShell
        fig={props.id}
        label={`אלומה מקבילה ברוחב ${D0} סנטימטר עוברת דרך עדשה מפזרת שרוחק המוקד שלה ${F} סנטימטר. הקרניים יוצאות כאילו מהמוקד F שלפני העדשה. על מסך במרחק ${s.d} סנטימטר הכתם ברוחב ${num(D, 1)} סנטימטר.`}
        canvasRef={canvasRef}
        aspect={WORLD_W / WORLD_H}
        live={live}
        tasks={tasks}
        cursor="ew-resize"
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
              רוחב האלומה: <b class="q">D₀ = {D0} ס"מ</b>
            </span>
            <span>
              מרחק המסך: <b class="q">d = {s.d} ס"מ</b>
            </span>
            <span>
              רוחב הכתם: <b class="q">D = {num(D, 1)} ס"מ</b>
            </span>
            <span>
              מהמדידה: <b class="q">|f| = D₀·d/(D − D₀) = {num(-fMeasured, 1)} ס"מ</b>
            </span>
          </>
        }
        controls={
          <>
            <Slider label="מרחק המסך מהעדשה" min={2} max={42} step={1} value={s.d} format={(v) => `${v} ס"מ`} onChange={(v) => {
              const next = { ...s, d: clampD(v) };
              setS(next);
              say(next);
            }} />
            {fSlider}
          </>
        }
      />
    );
  }

  const nature = natureHe(im.real, im.upright, im.m);
  return (
    <SimShell
      fig={props.id}
      label={`עצם בגובה ${H} סנטימטר עומד במרחק ${num(s.u, 1)} סנטימטר לפני עדשה מפזרת שרוחק המוקד שלה ${F} סנטימטר. ${s.rays.length ? `מסומנות ${s.rays.length} קרניים מיוחדות, וההמשכים שלהן לאחור נפגשים` : 'לא מסומנות קרניים'}. הדמות במרחק ${num(-im.v, 2)} סנטימטר לפני העדשה, בין המוקד לעדשה: ${nature}.`}
      canvasRef={canvasRef}
      aspect={WORLD_W / WORLD_H}
      live={live}
      tasks={tasks}
      cursor="ew-resize"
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
            <b class="q">u = {num(s.u, 1)} ס"מ</b>
          </span>
          <span>
            <b class="q">v = {num(im.v)} ס"מ</b>
          </span>
          <span>
            <b class="q">m = {num(im.m, 3)}</b>
          </span>
          <span>
            <b class="q">h′ = {num(im.h)} ס"מ</b> (h = {H} ס"מ)
          </span>
          <span>
            הדמות: <b>{nature}</b>
          </span>
        </>
      }
      controls={
        <>
          <Slider
            label="מרחק העצם u"
            min={0.5}
            max={60}
            step={0.5}
            value={Math.min(s.u, 60)}
            format={(v) => `${v} ס"מ`}
            onChange={(v) => {
              const next = { ...s, u: clampU(v) };
              setS(next);
              say(next);
            }}
          />
          {fSlider}
          <div class="group" role="group" aria-label="הקרניים המיוחדות">
            {RAY_IDS.map((r) => (
              <Toggle
                key={r}
                label={RAY_HE[r]}
                on={s.rays.includes(r)}
                onChange={(v) => setS({ ...s, rays: v ? RAY_IDS.filter((x) => x === r || s.rays.includes(x)) : s.rays.filter((x) => x !== r) })}
              />
            ))}
          </div>
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="מסלול הדמות" on={s.track} onChange={(v) => setS({ ...s, track: v })} />
            <Toggle
              label="עצם רחוק מאוד"
              on={s.u >= FAR_U}
              onChange={(v) => {
                const next = { ...s, u: v ? FAR_U : 30 };
                setS(next);
                say(next);
              }}
            />
          </div>
        </>
      }
    />
  );
}
