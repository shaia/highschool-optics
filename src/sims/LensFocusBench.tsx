/**
 * The lens bench of lesson 5.1: a parallel beam (or a small lamp on the axis) and one lens, drawn two ways.
 *
 *  - `glass`: a real glass lens of one of six shapes (physics/lens-intro lensPoly), every ray traced with
 *    traceRay, so it visibly bends twice, at the front face and at the back face;
 *  - `symbol`: the textbook symbol (lensGlyph) and ideal thin-lens rays (physics/lens traceThinLens) with
 *    the same focal length, which is how the rest of the chapter draws a lens.
 *
 * The focal length shown is the one measured on the real glass: where a ray near the axis crosses it
 * (physics/lens-intro paraxialFocus). The student changes the shape, the index n, the radius of curvature
 * and the surrounding medium (air or water) and sees the focus move. With `showF` the optical axis is
 * labelled, the centre O and the two foci F, F′ are marked and f is drawn as a length; with `ext` the rays
 * that leave a diverging lens are continued backward (dotted) to the point they seem to come from.
 *
 * Beam mode: one ray of the beam is a laser the student drags up and down (or moves with ↑ ↓), to see that
 * a ray far from the axis turns more. Point mode: the lamp sits on the axis and is dragged along it (← →);
 * at F the light leaves the lens parallel.
 *
 * Steps drive it with { shape, n, R, medium, view, source, showF, ext, h, xs }. Lengths in centimetres.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { outAt, rayToward, traceThinLens, type ThinLens } from '~/physics/lens';
import {
  SHAPES,
  lensPoly,
  paraxialFocus,
  thickerAtCentre,
  thinFocal,
  traceBeam,
  type GlassLensSpec,
  type LensShape,
} from '~/physics/lens-intro';
import { traceRay, type Scene } from '~/physics/refraction';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { axisMark, extension, indexTint, laser, lensGlyph, medium, opticalAxis, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

export const SHAPE_HE: Record<LensShape, string> = {
  biconvex: 'דו־קמורה',
  planoconvex: 'מישורית־קמורה',
  'meniscus-convex': 'סהרונית, עבה במרכז',
  biconcave: 'דו־קעורה',
  planoconcave: 'מישורית־קעורה',
  'meniscus-concave': 'סהרונית, דקה במרכז',
};

const TASK_LABEL: Record<string, string> = {
  shapes: 'נסו את כל שש הצורות. אילו מהן מרכזות את האלומה?',
  edge: 'הזיזו את קרן הלייזר לשפת העדשה. האם היא נשברת יותר או פחות מקרן קרובה לציר?',
  parallel: 'הזיזו את המנורה לאורך הציר עד שהאור יוצא מהעדשה באלומה מקבילה.',
  stronger: 'מצאו שתי דרכים לקצר את רוחק המוקד אל מתחת ל־15 ס"מ.',
  water: 'הכניסו את העדשה למים. מה קרה למוקד?',
  symbol: 'עברו לסמל של העדשה, וחזרו לזכוכית. מה נשאר במקום?',
  diverging: 'בחרו עדשה דקה במרכז, והמשיכו את הקרניים היוצאות לאחור.',
};

/** half-aperture of every lens on the bench [cm] */
const A = 6;
/** the world shown: x from X0 to X1, y from −Y to Y [cm] */
const X0 = -24;
const X1 = 44;
const Y = 15;
const N_WATER = 1.33;

type View = 'glass' | 'symbol';
type Source = 'beam' | 'point';
type Medium = 'air' | 'water';

interface State {
  shape: LensShape;
  n: number;
  R: number;
  medium: Medium;
  view: View;
  source: Source;
  showF: boolean;
  ext: boolean;
  /** the laser ray's height (beam mode) */
  h: number;
  /** the lamp's position on the axis (point mode), < 0 */
  xs: number;
}

export interface LensFocusBenchProps {
  id: string;
  shape?: LensShape;
  n?: number;
  R?: number;
  medium?: Medium;
  view?: View;
  source?: Source;
  showF?: boolean;
  ext?: boolean;
  h?: number;
  xs?: number;
  /** which controls the student gets (default: shapes and view only) */
  pickShape?: boolean;
  pickView?: boolean;
  pickSource?: boolean;
  pickN?: boolean;
  pickR?: boolean;
  pickMedium?: boolean;
  tasks?: string[];
}

const initial = (p: LensFocusBenchProps): State => ({
  shape: p.shape ?? 'biconvex',
  n: p.n ?? 1.5,
  R: p.R ?? 20,
  medium: p.medium ?? 'air',
  view: p.view ?? 'glass',
  source: p.source ?? 'beam',
  showF: p.showF ?? false,
  ext: p.ext ?? false,
  h: p.h ?? 3,
  xs: p.xs ?? -20,
});

const clampH = (h: number) => Math.max(-0.85 * A, Math.min(0.85 * A, Math.round(h * 10) / 10));
const clampXs = (x: number) => Math.max(X0 + 1, Math.min(-3, Math.round(x * 10) / 10));
const clampN = (n: number) => Math.max(1.3, Math.min(1.8, Math.round(n * 100) / 100));
const clampR = (r: number) => Math.max(15, Math.min(40, Math.round(r)));
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0$/, '');
const isShape = (x: unknown): x is LensShape => typeof x === 'string' && (SHAPES as readonly string[]).includes(x);

/** the beam: nine rays across 80% of the aperture, nudged off the polygon's vertices */
const BEAM = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((k) => (k / 4) * 0.8 * A + 0.0123);

export default function LensFocusBench(props: LensFocusBenchProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const visited = useRef(new Set<LensShape>());
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          shape: isShape(st.shape) ? st.shape : prev.shape,
          n: typeof st.n === 'number' ? clampN(st.n) : prev.n,
          R: typeof st.R === 'number' ? clampR(st.R) : prev.R,
          medium: st.medium === 'air' || st.medium === 'water' ? st.medium : prev.medium,
          view: st.view === 'glass' || st.view === 'symbol' ? st.view : prev.view,
          source: st.source === 'beam' || st.source === 'point' ? st.source : prev.source,
          showF: typeof st.showF === 'boolean' ? st.showF : prev.showF,
          ext: typeof st.ext === 'boolean' ? st.ext : prev.ext,
          h: typeof st.h === 'number' ? clampH(st.h) : prev.h,
          xs: typeof st.xs === 'number' ? clampXs(st.xs) : prev.xs,
        }));
      }),
    [props.id],
  );

  /* ---- the physics of the current state */
  const n0 = s.medium === 'water' ? N_WATER : 1;
  const spec: GlassLensSpec = { shape: s.shape, R: s.R, a: A, tMin: 0.2 };
  const fMeasured = paraxialFocus(spec, s.n, n0);
  const f = fMeasured ?? Infinity;
  const fThin = thinFocal(s.shape, s.R, s.n, n0);
  const converging = f > 0;
  // a lamp only makes sense in front of a converging lens: a diverging lens never sends a lamp's light out parallel
  const source: Source = converging ? s.source : 'beam';
  const scene: Scene = { bodies: [{ poly: lensPoly(spec, 600), n: s.n }], ambient: n0 };
  const probe = traceBeam(scene, [s.h + 0.0007], X0, 120)[0];
  const thin: ThinLens = { x: 0, f, half: A };
  const parallelOut = source === 'point' && Math.abs(s.xs + f) < 0.6;

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    visited.current.add(s.shape);
    if (visited.current.size >= SHAPES.length) mark('shapes');
    if (Math.abs(s.h) >= 0.8 * A) mark('edge');
    if (parallelOut) mark('parallel');
    if (converging && f < 15) mark('stronger');
    if (s.medium === 'water') mark('water');
    if (s.view === 'symbol') mark('symbol');
    if (!converging && s.ext) mark('diverging');
  }, [s, props.id, props.tasks, f, converging, parallelOut]);

  const describeFocus = (st: State) => {
    const ff = paraxialFocus({ shape: st.shape, R: st.R, a: A, tMin: 0.2 }, st.n, st.medium === 'water' ? N_WATER : 1) ?? Infinity;
    return ff > 0
      ? `עדשה מרכזת. אלומה מקבילה לציר מתכנסת למוקד, כ־${fmt(ff)} סנטימטרים מאחורי העדשה.`
      : `עדשה מפזרת. אלומה מקבילה לציר מתבדרת, כאילו היא יוצאת מנקודה כ־${fmt(-ff)} סנטימטרים לפני העדשה.`;
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const k = Math.min(w / (X1 - X0), h / (2 * Y));
    const offX = (w - (X1 - X0) * k) / 2;
    const S = (q: Vec2 | readonly [number, number]): Pt => [offX + (q[0] - X0) * k, h / 2 - q[1] * k];
    const xL = X0;
    const xR = X1;

    if (s.medium === 'water') {
      ctx.fillStyle = indexTint(p.water, N_WATER);
      ctx.fillRect(0, 0, w, h);
    }
    const axisY = S([0, 0])[1];
    opticalAxis(ctx, p, axisY, 0, w);

    // the lens
    const top = S([0, A]);
    const bot = S([0, -A]);
    if (s.view === 'glass') {
      medium(ctx, lensPoly(spec, 200).map(S), indexTint(p.glassFill, s.n), p.ink2);
    } else {
      lensGlyph(ctx, p, top[0], top[1], bot[1], converging);
    }

    // rays
    const rayStyle = (kind: 'in' | 'glass' | 'out', strong = false) => ({
      color: kind === 'in' ? p.ray : p.rayTrans,
      width: strong ? 3.2 : 1.7,
      every: kind === 'glass' ? 0 : strong ? 120 : 150,
    });
    const drawGlass = (start: Vec2, dir: Vec2, strong: boolean) => {
      const segs = traceRay(scene, start, dir, { reach: 160 });
      for (const seg of segs) ray(ctx, S(seg.a), S(seg.b), rayStyle(seg.depth === 0 ? 'in' : seg.depth === 1 ? 'glass' : 'out', strong));
      const last = segs[segs.length - 1];
      return { exit: last.a, dir: [last.b[0] - last.a[0], last.b[1] - last.a[1]] as Vec2 };
    };
    const drawThin = (start: Vec2, through: Vec2 | null, strong: boolean) => {
      const r = through ? rayToward({ ...thin, half: Infinity }, start, through) : traceThinLens({ ...thin, half: Infinity }, start, 0);
      ray(ctx, S(r.start), S(r.hit), rayStyle('in', strong));
      ray(ctx, S(r.hit), S(outAt(r, xR + 10)), rayStyle('out', strong));
      return { exit: r.hit, dir: [1, r.slopeOut] as Vec2 };
    };
    const backExt = (exit: Vec2, dir: Vec2) => {
      // dotted backward extension of a diverging ray, to where it meets the axis (or the left edge)
      if (!s.ext || converging || Math.abs(dir[1]) < 1e-9) return;
      const slope = dir[1] / dir[0];
      const xc = Math.max(xL, exit[0] - exit[1] / slope);
      extension(ctx, S(exit), S([xc, exit[1] + slope * (xc - exit[0])]), p.ink2);
    };

    if (source === 'beam') {
      for (const y of BEAM) {
        const out = s.view === 'glass' ? drawGlass([xL - 2, y], [1, 0], false) : drawThin([xL - 2, y], null, false);
        backExt(out.exit, out.dir);
      }
      const out = s.view === 'glass' ? drawGlass([xL + 3, s.h + 0.0007], [1, 0], true) : drawThin([xL + 3, s.h], null, true);
      backExt(out.exit, out.dir);
      laser(ctx, p, S([xL + 3, s.h]), 0, focused);
    } else {
      for (const y of BEAM) {
        const yy = y * 0.9;
        if (s.view === 'glass') drawGlass([s.xs, 0], [0 - s.xs, yy], false);
        else drawThin([s.xs, 0], [0, yy], false);
      }
      // the lamp
      const L = S([s.xs, 0]);
      ctx.save();
      ctx.fillStyle = p.ray;
      ctx.strokeStyle = focused ? p.accent : p.ink;
      ctx.lineWidth = focused ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(L[0], L[1], 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'מנורה', L[0], L[1] - 18, { color: p.ink2, size: 12 });
    }

    // the foci, the centre and f
    if (s.showF) {
      // F on the side the light comes from, F′ beyond the lens, for both lens types (the chapter's naming)
      const marks: [number, string][] = [
        [-Math.abs(f), 'F'],
        [Math.abs(f), 'F′'],
      ];
      for (const [x, t] of marks) {
        if (x > xL && x < xR) axisMark(ctx, p, S([x, 0])[0], axisY, t, p.accent);
        else {
          const edge = x > 0 ? w - 70 : 70;
          label(ctx, p, `${t} ${x > 0 ? '→' : '←'}`, edge, axisY + 18, { color: p.accent, size: 13, weight: 700 }, false);
        }
      }
      const O = S([0, 0]);
      label(ctx, p, 'O', O[0] - 11, O[1] - 11, { color: p.ink, size: 13, weight: 700 }, false);
      // f as a length under the beam, from O to the focus the parallel beam goes to (F′) or seems to come from (F)
      const fy = S([0, -A - 3])[1];
      const xa = O[0];
      const xb = S([Math.max(xL, Math.min(xR, f)), 0])[0];
      if (Math.abs(xb - xa) > 24) {
        arrow(ctx, (xa + xb) / 2, fy, xa, fy, { color: p.ink2, width: 1.3, head: 7 });
        arrow(ctx, (xa + xb) / 2, fy, xb, fy, { color: p.ink2, width: 1.3, head: 7 });
        label(ctx, p, converging ? 'f' : '|f|', (xa + xb) / 2, fy + 13, { color: p.ink2, size: 13, weight: 700, italic: true }, false);
      }
      label(ctx, p, 'הציר האופטי', S([xL, 0])[0] + 46, axisY - 12, { color: p.ink3, size: 12 });
    }

    // corner labels: bottom-left (the top-right corner belongs to the reset and fullscreen buttons)
    label(ctx, p, s.medium === 'water' ? 'מים' : 'אוויר', 14, h - 34, { color: p.ink2, size: 12, align: 'left' });
    label(ctx, p, s.view === 'glass' ? `n = ${s.n.toFixed(2)}` : 'סמל העדשה', 14, h - 16, { color: p.ink2, size: 12, align: 'left', weight: 500 }, s.view !== 'glass');
    if (parallelOut) label(ctx, p, 'האור יוצא מקביל', w / 2, 18, { color: withAlpha(p.rayTrans, 1), size: 13, weight: 700 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * Y, animate: false });
  useEffect(invalidate, [s, focused]);

  const update = (patch: Partial<State>, say?: string) => {
    setS((prev) => ({ ...prev, ...patch }));
    if (say) setLive(say);
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const k = Math.min(v.w / (X1 - X0), v.h / (2 * Y));
    const offX = (v.w - (X1 - X0) * k) / 2;
    const wx = (e.clientX - r.left - offX) / k + X0;
    const wy = (v.h / 2 - (e.clientY - r.top)) / k;
    if (phase === 'down') {
      drag.current = true;
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(source === 'beam' ? `קרן הלייזר בגובה ${fmt(Math.abs(s.h))} סנטימטרים ${s.h >= 0 ? 'מעל' : 'מתחת ל'}ציר.` : `המנורה ${fmt(-s.xs)} סנטימטרים לפני העדשה.`);
      drag.current = false;
      return;
    }
    if (!drag.current) return;
    if (source === 'beam') update({ h: clampH(wy) });
    else update({ xs: clampXs(wx) });
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 1 : 0.2;
    if (source === 'beam') {
      if (e.key === 'ArrowUp') update({ h: clampH(s.h + step) });
      else if (e.key === 'ArrowDown') update({ h: clampH(s.h - step) });
      else return;
    } else {
      if (e.key === 'ArrowRight') update({ xs: clampXs(s.xs + step) });
      else if (e.key === 'ArrowLeft') update({ xs: clampXs(s.xs - step) });
      else return;
    }
    e.preventDefault();
  };

  const fText = !Number.isFinite(f) ? '—' : `${fmt(f)} ס"מ`;
  const probeDev = (probe.deviation * 180) / Math.PI;
  const desc = `${s.view === 'glass' ? `עדשת זכוכית ${SHAPE_HE[s.shape]}, מקדם שבירה ${s.n.toFixed(2)}` : 'סמל של עדשה'}, ${s.medium === 'water' ? 'בתוך מים' : 'באוויר'}. ${
    source === 'beam'
      ? `${describeFocus(s)} קרן הלייזר בגובה ${fmt(Math.abs(s.h))} סנטימטרים משנה כיוון ב־${fmt(Math.abs(probeDev))} מעלות.`
      : `מנורה על הציר, ${fmt(-s.xs)} סנטימטרים לפני העדשה. ${parallelOut ? 'המנורה במוקד, והאור יוצא מהעדשה באלומה מקבילה.' : s.xs < -f ? 'האור יוצא מהעדשה ומתכנס.' : 'האור יוצא מהעדשה ומתבדר.'}`
  }`;

  return (
    <SimShell
      fig={props.id}
      label={desc}
      canvasRef={canvasRef}
      aspect={2}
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
        visited.current.clear();
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            {converging ? 'עדשה מרכזת' : 'עדשה מפזרת'}: <b class="q">f ≈ {fText}</b>
          </span>
          {s.view === 'glass' && (props.pickN || props.pickR) && (
            <span>
              לפי נוסחת יוצרי העדשות (מעבר לבגרות): <b class="q">{fmt(fThin)} ס"מ</b>
            </span>
          )}
          {source === 'beam' ? (
            <>
              <span>
                גובה הלייזר: <b class="q">{fmt(s.h)} ס"מ</b>
              </span>
              <span>
                שינוי הכיוון: <b class="q">{fmt(Math.abs(probeDev))}°</b>
              </span>
              <span>
                חוצה את הציר ב־<b class="q">x = {probe.crossX === null ? '—' : `${fmt(probe.crossX)} ס"מ`}</b>
              </span>
            </>
          ) : (
            <span>
              המנורה לפני העדשה: <b class="q">{fmt(-s.xs)} ס"מ</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          {props.pickShape !== false && (
            <div class="group" role="group" aria-label="צורת העדשה">
              <span class="group-label">צורה:</span>
              {SHAPES.map((sh) => (
                <Toggle
                  key={sh}
                  label={SHAPE_HE[sh]}
                  on={s.shape === sh}
                  onChange={() => update({ shape: sh }, `${SHAPE_HE[sh]}, ${thickerAtCentre(sh) ? 'עבה במרכז' : 'דקה במרכז'}. ${describeFocus({ ...s, shape: sh })}`)}
                />
              ))}
            </div>
          )}
          {props.pickView !== false && (
            <div class="group" role="group" aria-label="איך לצייר את העדשה">
              <Toggle label="זכוכית אמיתית" on={s.view === 'glass'} onChange={() => update({ view: 'glass' }, 'עדשת זכוכית אמיתית: כל קרן משנה כיוון פעמיים, בשתי הפאות.')} />
              <Toggle label="סמל העדשה" on={s.view === 'symbol'} onChange={() => update({ view: 'symbol' }, 'סמל העדשה: הקרן משנה כיוון פעם אחת, בקו העדשה.')} />
              <Toggle label="מוקדים" on={s.showF} onChange={(on) => update({ showF: on })} />
              {!converging && <Toggle label="המשכים לאחור" on={s.ext} onChange={(on) => update({ ext: on })} />}
            </div>
          )}
          {props.pickSource && converging && (
            <div class="group" role="group" aria-label="מקור האור">
              <Toggle label="אלומה מקבילה" on={s.source === 'beam'} onChange={() => update({ source: 'beam' })} />
              <Toggle label="מנורה על הציר" on={s.source === 'point'} onChange={() => update({ source: 'point' })} />
            </div>
          )}
          {props.pickN && (
            <Slider
              label="מקדם השבירה של העדשה"
              min={1.3}
              max={1.8}
              step={0.01}
              value={s.n}
              format={(v) => v.toFixed(2)}
              onChange={(v) => {
                const st = { ...s, n: clampN(v) };
                update({ n: st.n }, `מקדם שבירה ${st.n.toFixed(2)}. ${describeFocus(st)}`);
              }}
            />
          )}
          {props.pickR && (
            <Slider
              label="רדיוס העקמומיות"
              min={15}
              max={40}
              step={1}
              value={s.R}
              format={(v) => `${v} ס"מ`}
              onChange={(v) => {
                const st = { ...s, R: clampR(v) };
                update({ R: st.R }, `רדיוס עקמומיות ${st.R} סנטימטרים. ${describeFocus(st)}`);
              }}
            />
          )}
          {props.pickMedium && (
            <div class="group" role="group" aria-label="מה מקיף את העדשה">
              <Toggle label="באוויר" on={s.medium === 'air'} onChange={() => update({ medium: 'air' }, `העדשה באוויר. ${describeFocus({ ...s, medium: 'air' })}`)} />
              <Toggle label="במים" on={s.medium === 'water'} onChange={() => update({ medium: 'water' }, `העדשה במים. ${describeFocus({ ...s, medium: 'water' })}`)} />
            </div>
          )}
          <p class="hint">
            {source === 'beam'
              ? 'גררו את הלייזר למעלה ולמטה, או בחרו את האיור והשתמשו בחצים ↑ ↓ (עם Shift: בקפיצות של 1 ס"מ).'
              : 'גררו את המנורה לאורך הציר, או בחרו את האיור והשתמשו בחצים ← → (עם Shift: בקפיצות של 1 ס"מ).'}
          </p>
        </>
      }
    />
  );
}
