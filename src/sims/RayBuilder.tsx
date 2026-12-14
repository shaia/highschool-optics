/**
 * The ray builder of lesson 4.2: an object arrow in front of a converging lens on a 5 cm grid.
 *
 * The student drags the tip of the object (or moves it with the arrow keys) along the axis and across it,
 * and switches on each of the three special rays from the tip: (1) parallel to the axis, out through F′;
 * (2) through the optical centre, undeviated; (3) through F (or, inside F, as if from F), out parallel.
 * Once two rays are on, the image appears where they cross: a solid arrow for a real image, a dashed one
 * for a virtual image, found by the dotted backward extensions. "More rays" adds a fan of ordinary rays
 * from the tip through the lens: they all pass the same image point. Readouts give u, h, v, h′ and the
 * nature of the image; zone buttons put the object beyond 2F, at 2F, between F and 2F, at F, inside F.
 *
 * Physics: specialRays, crossing, imageOf, zone (physics/lens) and fan (physics/ray-diagram).
 * Steps drive it with { u, h, f, rays: ['parallel' | 'centre' | 'focal'], fan }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imageOf, imagePoint, outAt, specialRays, zone, type LensRay, type ThinLens, type Zone } from '~/physics/lens';
import { fan } from '~/physics/ray-diagram';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, useFigureCanvas, toWorld, type FrameInfo, type Palette } from './core/canvas';
import { withAlpha } from './core/ink';
import { axisMark, extension, lensGlyph, objectArrow, opticalAxis, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

export type RayId = 'parallel' | 'centre' | 'focal';
const RAY_IDS: RayId[] = ['parallel', 'centre', 'focal'];
const RAY_HE: Record<RayId, string> = {
  parallel: 'קרן 1: מקבילה לציר',
  centre: 'קרן 2: דרך המרכז',
  focal: 'קרן 3: דרך F',
};
const RAY_NUM: Record<RayId, string> = { parallel: '1', centre: '2', focal: '3' };

export const ZONE_HE: Record<Zone, string> = {
  beyond2f: 'רחוק מ־2F',
  at2f: 'ב־2F',
  between: 'בין F ל־2F',
  atF: 'במוקד F',
  insideF: 'בין F לעדשה',
};

const TASK_LABEL: Record<string, string> = {
  two: 'הדליקו שתי קרניים מיוחדות בלבד. איפה הן נפגשות?',
  three: 'הדליקו גם את הקרן השלישית. האם היא עוברת באותה נקודה?',
  fan: 'הדליקו "עוד קרניים". דרך איזו נקודה עוברות כל הקרניים מהקצה?',
  move: 'הזיזו את העצם לשלושה מקומות שונים, עם שתי קרניים דולקות לפחות.',
  below: 'גררו את קצה העצם אל מתחת לציר. לאן עברה הדמות?',
  beyond2f: 'שימו את העצם רחוק מ־2F.',
  at2f: 'שימו את העצם בדיוק ב־2F.',
  between: 'שימו את העצם בין F ל־2F.',
  atF: 'שימו את העצם בדיוק במוקד F.',
  insideF: 'שימו את העצם בין המוקד לעדשה.',
};

interface State {
  /** object distance [cm] */
  u: number;
  /** object height [cm], signed: negative is below the axis */
  h: number;
  /** focal length [cm] */
  f: number;
  rays: Record<RayId, boolean>;
  fan: boolean;
}

export interface RayBuilderProps {
  id: string;
  u?: number;
  h?: number;
  f?: number;
  rays?: RayId[];
  fan?: boolean;
  /** buttons that put the object in each of the five zones */
  zones?: boolean;
  /** let the student change the focal length */
  pickF?: boolean;
  tasks?: string[];
}

/* world geometry, in cm: the lens is the plane x = 0 */
const X_MIN = -62;
const X_MAX = 62;
const Y_MAX = 34;
const GRID = 5;
/** drawn half-height of the lens; the fan uses a slightly smaller aperture */
const LENS_DRAW = 16;
const APERTURE = 13;
const U_MIN = 1;
const U_MAX = 58;
const H_MAX = 14;
const F_MIN = 5;
const F_MAX = 20;

const rayList = (r: Record<RayId, boolean>) => RAY_IDS.filter((k) => r[k]);
const raysFrom = (ids: unknown, prev: Record<RayId, boolean>): Record<RayId, boolean> =>
  Array.isArray(ids) ? { parallel: ids.includes('parallel'), centre: ids.includes('centre'), focal: ids.includes('focal') } : prev;

const initial = (p: RayBuilderProps): State => ({
  u: p.u ?? 30,
  h: p.h ?? 6,
  f: p.f ?? 10,
  rays: raysFrom(p.rays ?? [], { parallel: false, centre: false, focal: false }),
  fan: p.fan ?? false,
});

const clampU = (u: number) => Math.max(U_MIN, Math.min(U_MAX, Math.round(u)));
const clampH = (h: number, prev = 1) => {
  const r = Math.max(-H_MAX, Math.min(H_MAX, Math.round(h)));
  return r === 0 ? (prev < 0 ? -1 : 1) : r;
};
const clampF = (f: number) => Math.max(F_MIN, Math.min(F_MAX, Math.round(f)));
const fmt = (x: number, d = 1) => {
  const s = Math.abs(x).toFixed(d).replace(/\.0+$/, '');
  return (x < 0 && s !== '0' ? '−' : '') + s;
};

/** A ray's number in a small disc, so the rays differ by more than colour. */
function tag(ctx: CanvasRenderingContext2D, p: Palette, text: string, at: Pt, color: string) {
  ctx.save();
  ctx.fillStyle = p.paper;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(at[0], at[1], 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  label(ctx, p, text, at[0], at[1] + 0.5, { color, size: 12, weight: 700 }, false);
}

/** Hebrew description of the image, for the readout and the aria label. */
export function natureHe(u: number, f: number): string {
  const im = imageOf(u, f);
  if (im.atInfinity) return 'אין דמות: הקרניים יוצאות מקבילות זו לזו';
  const size = Math.abs(Math.abs(im.m) - 1) < 1e-9 ? 'שווה בגודלה לעצם' : im.enlarged ? 'מוגדלת' : 'מוקטנת';
  return `${im.real ? 'ממשית' : 'מדומה'}, ${im.upright ? 'ישרה' : 'הפוכה'}, ${size}`;
}

export default function RayBuilder(props: RayBuilderProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const visited = useRef(new Set<number>());
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          u: typeof st.u === 'number' ? clampU(st.u) : prev.u,
          h: typeof st.h === 'number' ? clampH(st.h, prev.h) : prev.h,
          f: typeof st.f === 'number' ? clampF(st.f) : prev.f,
          rays: raysFrom(st.rays, prev.rays),
          fan: typeof st.fan === 'boolean' ? st.fan : prev.fan,
        }));
      }),
    [props.id],
  );

  /* ---- the physics of the current state */
  const lens: ThinLens = { x: 0, f: s.f, half: APERTURE };
  const P: Vec2 = [-s.u, s.h];
  const sp = specialRays(lens, P);
  const im = imageOf(s.u, s.f, s.h);
  const I = im.atInfinity ? null : imagePoint(lens, P);
  const on = rayList(s.rays);
  const shown = on.length >= 2 || s.fan;
  const z = zone(s.u, s.f);

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (on.length === 2 && I) mark('two');
    if (on.length === 3 && I) mark('three');
    if (s.fan && I) mark('fan');
    if (on.length >= 2) visited.current.add(s.u);
    if (visited.current.size >= 3) mark('move');
    if (s.h < 0 && shown) mark('below');
    mark(z);
  }, [s, props.id, props.tasks]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (x: number, y: number): Pt => toScreen(view, x, y);
    const SP = (v: Vec2): Pt => S(v[0], v[1]);

    // the grid: 5 cm squares
    ctx.save();
    ctx.strokeStyle = withAlpha(p.rule, 0.55);
    ctx.lineWidth = 1;
    for (let x = Math.ceil(X_MIN / GRID) * GRID; x <= X_MAX; x += GRID) {
      const [sx] = S(x, 0);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, view.h);
      ctx.stroke();
    }
    for (let y = -Math.floor(Y_MAX / GRID) * GRID; y <= Y_MAX; y += GRID) {
      const [, sy] = S(0, y);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(view.w, sy);
      ctx.stroke();
    }
    ctx.restore();

    const [x0] = S(X_MIN - 5, 0);
    const [x1, yAxis] = S(X_MAX + 5, 0);
    opticalAxis(ctx, p, yAxis, x0, x1);
    const top = S(0, LENS_DRAW);
    const bot = S(0, -LENS_DRAW);
    lensGlyph(ctx, p, top[0], top[1], bot[1], true);
    for (const [x, t] of [
      [-s.f, 'F'],
      [s.f, 'F′'],
      [-2 * s.f, '2F'],
      [2 * s.f, '2F′'],
    ] as const) {
      const [sx, sy] = S(x, 0);
      axisMark(ctx, p, sx, sy, t, t.startsWith('2') ? p.ink3 : p.ink);
    }

    // the fan: ordinary rays from the tip through the lens
    if (s.fan) {
      for (const { ray: r } of fan(lens, P, 9)) {
        const end = outAt(r, X_MAX + 5);
        ray(ctx, SP(P), SP(r.hit), { color: p.ink3, width: 1.3, power: 0.5, every: 0 });
        ray(ctx, SP(r.hit), SP(end), { color: p.ink3, width: 1.3, power: 0.5, every: 140 });
      }
    }

    // the special rays
    const colour: Record<RayId, string> = { parallel: p.ray, centre: p.rayRefl, focal: p.rayTrans };
    const virtual = I !== null && I[0] < 0;
    for (const id of on) {
      const r: LensRay | null = id === 'parallel' ? sp.parallel : id === 'centre' ? sp.centre : sp.focal;
      const c = colour[id];
      if (r === null) {
        // object in the focal plane: the line from F through the tip is vertical; no third ray
        label(ctx, p, 'קרן 3: הקו מ־F דרך הקצה לא מגיע לעדשה', S(-s.f, 0)[0] + 8, S(0, -Y_MAX + 6)[1], { color: c, size: 12, align: 'left' });
        continue;
      }
      // the lens line is continued (dotted) where a construction ray meets it beyond the drawn lens
      if (Math.abs(r.hit[1]) > LENS_DRAW) extension(ctx, S(0, Math.sign(r.hit[1]) * LENS_DRAW), SP(r.hit), p.ink2);
      if (id === 'focal' && s.u < s.f) extension(ctx, S(-s.f, 0), SP(P), c); // as if it came from F
      ray(ctx, SP(P), SP(r.hit), { color: c, width: 2.4 });
      ray(ctx, SP(r.hit), SP(outAt(r, X_MAX + 5)), { color: c, width: 2.4 });
      if (virtual && I) extension(ctx, SP(r.hit), SP(outAt(r, I[0] - 6)), c);
      // the number tag on the incoming part, a third of the way to the lens
      const a = SP(P);
      const b = SP(r.hit);
      const k = id === 'parallel' ? 0.3 : id === 'centre' ? 0.5 : 0.7;
      tag(ctx, p, RAY_NUM[id], [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - 13], c);
    }
    if (virtual && I && s.fan) {
      for (const { ray: r } of fan(lens, P, 9)) extension(ctx, SP(r.hit), SP(outAt(r, I[0] - 4)), p.ink3);
    }

    // the object
    objectArrow(ctx, p, S(-s.u, 0), SP(P), 'object', focused);
    label(ctx, p, 'עצם', S(-s.u, 0)[0], S(0, s.h > 0 ? -2.6 : 2.6)[1], { color: p.ink, size: 12 });

    // the image
    if (shown && I) {
      const inView = I[0] > X_MIN && I[0] < X_MAX && Math.abs(I[1]) < Y_MAX;
      if (inView) {
        objectArrow(ctx, p, S(I[0], 0), SP(I), im.real ? 'real' : 'virtual');
        label(ctx, p, 'דמות', S(I[0], 0)[0], S(0, I[1] > 0 ? -2.6 : 2.6)[1], { color: p.accent, size: 12 });
      } else {
        label(ctx, p, 'הדמות מחוץ לאיור', I[0] > 0 ? view.w - 16 : 16, S(0, -Y_MAX + 4)[1], { color: p.accent, size: 12, align: I[0] > 0 ? 'right' : 'left' });
      }
    }
    if (shown && !I) label(ctx, p, 'הקרניים יוצאות מקבילות: אין דמות', view.w / 2 + 40, S(0, -Y_MAX + 4)[1], { color: p.accent, size: 13 });

    // top-left: where the object is; the top-right corner belongs to the reset and fullscreen buttons
    label(ctx, p, `העצם ${ZONE_HE[z]}`, 14, 18, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, 'משבצת: 5 ס"מ', 14, view.h - 16, { color: p.ink3, size: 12, align: 'left', weight: 500 });
    if (on.length < 2 && !s.fan) label(ctx, p, 'הדליקו שתי קרניים כדי למצוא את הדמות', 14, 38, { color: p.ink3, size: 12, align: 'left', weight: 500 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X_MAX - X_MIN, worldHeight: 2 * Y_MAX, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) => {
    const im2 = imageOf(st.u, st.f, st.h);
    const where = ZONE_HE[zone(st.u, st.f)];
    if (im2.atInfinity) return `העצם ${where}. אין דמות.`;
    return `העצם ${where}, ${st.u} ס"מ מהעדשה. הדמות ${natureHe(st.u, st.f)}.`;
  };

  const setObj = (u: number, h: number) => {
    setS((prev) => ({ ...prev, u: clampU(u), h: clampH(h, prev.h) }));
  };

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
      if (drag.current) setLive(describe(s));
      drag.current = false;
      return;
    }
    if (!drag.current) return;
    // the tip follows the pointer; it stays in front of the lens
    setObj(-wx, wy);
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    let u = s.u;
    let h = s.h;
    if (e.key === 'ArrowLeft') u += step;
    else if (e.key === 'ArrowRight') u -= step;
    else if (e.key === 'ArrowUp') h += step;
    else if (e.key === 'ArrowDown') h -= step;
    else return;
    e.preventDefault();
    if (h === 0) h = e.key === 'ArrowUp' ? 1 : -1;
    const next = { ...s, u: clampU(u), h: clampH(h, s.h) };
    setS(next);
    setLive(describe(next));
  };

  const toggleRay = (id: RayId) => {
    const rays = { ...s.rays, [id]: !s.rays[id] };
    setS({ ...s, rays });
    setLive(`${RAY_HE[id]} ${rays[id] ? 'דולקת' : 'כבויה'}.`);
  };

  const zoneButtons: [Zone, number][] = [
    ['beyond2f', 3 * s.f],
    ['at2f', 2 * s.f],
    ['between', 1.5 * s.f],
    ['atF', s.f],
    ['insideF', 0.5 * s.f],
  ];

  const vText = !shown ? '—' : I ? `${fmt(im.v)} ס"מ` : '∞';
  const hText = !shown || !I ? '—' : `${fmt(im.h)} ס"מ`;
  const raysText = on.length ? on.map((k) => RAY_HE[k]).join('; ') : 'אין קרניים דולקות';
  return (
    <SimShell
      fig={props.id}
      label={`עדשה מרכזת שרוחק המוקד שלה ${s.f} ס"מ, על רשת של משבצות בנות 5 ס"מ. עצם בגובה ${fmt(s.h)} ס"מ נמצא ${s.u} ס"מ לפני העדשה, ${ZONE_HE[z]}. ${raysText}. ${shown ? (I ? `הדמות ${natureHe(s.u, s.f)}, במרחק ${fmt(im.v)} ס"מ מהעדשה, בגובה ${fmt(im.h)} ס"מ.` : 'הקרניים יוצאות מקבילות ואין דמות.') : 'הדמות לא מסומנת עד ששתי קרניים דולקות.'}`}
      canvasRef={canvasRef}
      aspect={16 / 9}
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
            <b class="q">u = {s.u} ס"מ</b>
          </span>
          <span>
            <b class="q">h = {fmt(s.h)} ס"מ</b>
          </span>
          <span>
            <b class="q">v = {vText}</b>
          </span>
          <span>
            <b class="q">h′ = {hText}</b>
          </span>
          <span>
            הדמות: <b>{shown ? natureHe(s.u, s.f) : 'הדליקו שתי קרניים'}</b>
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="הקרניים המיוחדות">
            {RAY_IDS.map((id) => (
              <Toggle key={id} label={RAY_HE[id]} on={s.rays[id]} onChange={() => toggleRay(id)} />
            ))}
            <Toggle
              label="עוד קרניים מהקצה"
              on={s.fan}
              onChange={() => {
                setS({ ...s, fan: !s.fan });
                setLive(s.fan ? 'הקרניים הנוספות כבויות.' : 'תשע קרניים נוספות יוצאות מקצה העצם ועוברות בעדשה.');
              }}
            />
          </div>
          <Slider
            label="מרחק העצם מהעדשה"
            min={U_MIN}
            max={U_MAX}
            step={1}
            value={s.u}
            format={(v) => `${v} ס"מ`}
            onChange={(v) => {
              const next = { ...s, u: clampU(v) };
              setS(next);
              setLive(describe(next));
            }}
          />
          <Slider
            label="גובה העצם"
            min={-H_MAX}
            max={H_MAX}
            step={1}
            value={s.h}
            format={(v) => `${fmt(v)} ס"מ`}
            onChange={(v) => {
              const next = { ...s, h: clampH(v, s.h) };
              setS(next);
              setLive(`גובה העצם ${fmt(next.h)} ס"מ.`);
            }}
          />
          {props.pickF && (
            <Slider
              label="רוחק המוקד"
              min={F_MIN}
              max={F_MAX}
              step={1}
              value={s.f}
              format={(v) => `${v} ס"מ`}
              onChange={(v) => {
                const next = { ...s, f: clampF(v) };
                setS(next);
                setLive(`רוחק המוקד ${next.f} ס"מ. ${describe(next)}`);
              }}
            />
          )}
          {props.zones && (
            <div class="group" role="group" aria-label="מקום העצם">
              <span class="group-label">העצם:</span>
              {zoneButtons.map(([zn, u]) => (
                <Toggle
                  key={zn}
                  label={ZONE_HE[zn]}
                  on={z === zn}
                  onChange={() => {
                    const next = { ...s, u: clampU(u) };
                    setS(next);
                    setLive(describe(next));
                  }}
                />
              ))}
            </div>
          )}
        </>
      }
    />
  );
}
