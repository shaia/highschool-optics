/**
 * Apparent depth (lesson 3.3): a cross-section of a pool with a coin on the bottom and an eye above the water.
 *
 * Two rays leave the coin: one straight up along the vertical (it crosses the surface without bending), and
 * the one that reaches the eye (it bends away from the normal as it leaves the water). Extended back, the
 * second ray meets the vertical at the image of the coin: that is where the eye sees it. The eye is dragged
 * sideways (or moved with the arrow keys): the larger the viewing angle, the higher the image.
 *
 * Options: the index of the liquid, a layer of oil on the water, the labels of the derivation (h, h', x and
 * the two angles), and a stick standing in the water instead of a coin, whose submerged part is seen raised.
 * All physics comes from physics/depth.ts; this file only draws.
 *
 * Steps drive it with { eye, h, n, oil, geometry, stick }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imageOfPoint, sightLine, type Layer } from '~/physics/depth';
import { deg } from '~/physics/refraction';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { withAlpha } from './core/ink';
import { angleArc, extension, indexTint, medium, normalLine, ray } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

/** world geometry, in metres: the water surface is at y = SURF, the coin on the vertical x = XC */
const SURF = 0.4;
const XC = -0.95;
/** the eye moves on a horizontal line this high above the surface */
const EYE_H = 0.8;
const EYE_MAX = 2.6;
/** the oil the course uses (3.1): lighter than water, optically denser */
const OIL_N = 1.47;
const OIL_T = 0.3;
const H_MIN = 0.4;
const H_MAX = 1.4;

const TASK_LABEL: Record<string, string> = {
  above: 'הביטו במטבע כמעט מלמעלה, בזווית צפייה של פחות מ־3°. מה היחס בין העומק המדומה לעומק האמיתי?',
  side: 'הזיזו את העין הצידה עד זווית צפייה של 50° לפחות. לאן זזה הדמות?',
  deeper: 'שנו את עומק המים והביטו שוב כמעט מלמעלה. האם היחס h′/h השתנה?',
  same: 'קבעו לנוזל מקדם שבירה 1. איפה הדמות עכשיו?',
  oil: 'הוסיפו שכבת שמן על המים. האם המטבע נראה עמוק יותר או רדוד יותר?',
  stick: 'הזיזו את העין עד שהמקל נראה שבור בבירור, בזווית צפייה של 40° לפחות.',
};

interface State {
  /** horizontal distance from the vertical through the coin to the eye [m] */
  eye: number;
  /** depth of the water under the coin's surface layer [m] */
  h: number;
  /** index of the liquid */
  n: number;
  oil: boolean;
  geometry: boolean;
  stick: boolean;
}

export interface ApparentDepthProps {
  id: string;
  eye?: number;
  h?: number;
  n?: number;
  oil?: boolean;
  geometry?: boolean;
  stick?: boolean;
  /** show the liquid controls (index, oil) */
  pickLiquid?: boolean;
  tasks?: string[];
}

const clampEye = (x: number) => Math.max(0, Math.min(EYE_MAX, Math.round(x * 100) / 100));
const clampH = (x: number) => Math.max(H_MIN, Math.min(H_MAX, Math.round(x * 100) / 100));
const fmt = (x: number, d = 2) => x.toFixed(d);

const initial = (p: ApparentDepthProps): State => ({
  eye: clampEye(p.eye ?? 0.25),
  h: clampH(p.h ?? 1.2),
  n: p.n ?? 1.33,
  oil: p.oil ?? false,
  geometry: p.geometry ?? false,
  stick: p.stick ?? false,
});

/** An eye drawn as an almond with an iris, looking along screen angle `dir`. */
function eyeIcon(ctx: CanvasRenderingContext2D, p: Palette, at: readonly [number, number], dir: number, focused: boolean) {
  ctx.save();
  ctx.translate(at[0], at[1]);
  ctx.rotate(dir);
  ctx.beginPath();
  ctx.moveTo(-18, 0);
  ctx.quadraticCurveTo(0, -14, 18, 0);
  ctx.quadraticCurveTo(0, 14, -18, 0);
  ctx.closePath();
  ctx.fillStyle = p.paper;
  ctx.fill();
  ctx.strokeStyle = focused ? p.accent : p.ink;
  ctx.lineWidth = focused ? 2.6 : 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(6, 0, 6, 0, Math.PI * 2);
  ctx.fillStyle = p.ink2;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(7, 0, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = p.ink;
  ctx.fill();
  ctx.restore();
}

/** A coin seen edge-on: a flat rounded bar. `ghost` draws only a dashed outline (the image). */
function coin(ctx: CanvasRenderingContext2D, p: Palette, at: readonly [number, number], ghost: boolean) {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(at[0], at[1] - 4, 16, 5, 0, 0, Math.PI * 2);
  if (ghost) {
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.8;
    ctx.fillStyle = withAlpha('#d4a017', 0.25);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = '#d4a017';
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.4;
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** A dimension bar between two screen points with a label beside it. */
function dimension(ctx: CanvasRenderingContext2D, p: Palette, a: readonly [number, number], b: readonly [number, number], text: string, color: string, side: 'left' | 'below') {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  const tick = 5;
  if (side === 'left') {
    ctx.moveTo(a[0] - tick, a[1]);
    ctx.lineTo(a[0] + tick, a[1]);
    ctx.moveTo(b[0] - tick, b[1]);
    ctx.lineTo(b[0] + tick, b[1]);
  } else {
    ctx.moveTo(a[0], a[1] - tick);
    ctx.lineTo(a[0], a[1] + tick);
    ctx.moveTo(b[0], b[1] - tick);
    ctx.lineTo(b[0], b[1] + tick);
  }
  ctx.stroke();
  ctx.restore();
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  if (side === 'left') label(ctx, p, text, mx - 16, my, { color, size: 14, weight: 700 }, false);
  else label(ctx, p, text, mx, my + 15, { color, size: 14, weight: 700 }, false);
}

export default function ApparentDepth(props: ApparentDepthProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const startH = useRef(s.h);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          eye: typeof st.eye === 'number' ? clampEye(st.eye) : prev.eye,
          h: typeof st.h === 'number' ? clampH(st.h) : prev.h,
          n: typeof st.n === 'number' ? st.n : prev.n,
          oil: typeof st.oil === 'boolean' ? st.oil : prev.oil,
          geometry: typeof st.geometry === 'boolean' ? st.geometry : prev.geometry,
          stick: typeof st.stick === 'boolean' ? st.stick : prev.stick,
        }));
      }),
    [props.id],
  );

  /* ---- physics of the current state (physics/depth) */
  const layers: Layer[] = s.oil ? [{ t: OIL_T, n: OIL_N }, { t: s.h, n: s.n }] : [{ t: s.h, n: s.n }];
  const total = layers.reduce((a, l) => a + l.t, 0);
  const sight = sightLine(layers, 1, [s.eye, EYE_H]);
  const theta = sight ? Math.abs(sight.theta) : 0;
  const hImg = sight ? sight.imageDepth : NaN;
  const paraxial = layers.reduce((a, l) => a + l.t / l.n, 0);
  const thetaDeg = deg(theta);

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (thetaDeg < 3 && !s.oil && Math.abs(s.n - 1.33) < 0.005) mark('above');
    if (thetaDeg >= 50) mark('side');
    if (thetaDeg < 5 && Math.abs(s.h - startH.current) >= 0.3) mark('deeper');
    if (Math.abs(s.n - 1) < 0.005) mark('same');
    if (s.oil) mark('oil');
    if (s.stick && thetaDeg >= 40) mark('stick');
  }, [s, thetaDeg, props.id, props.tasks]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (x: number, y: number) => toScreen(view, x, y);
    const left = -view.w / 2 / view.ppm;
    const right = view.w / 2 / view.ppm;
    const top = view.h / 2 / view.ppm;
    const yBottom = SURF - total;

    // ---- media: air above, oil (optional) and the liquid below, the pool floor under the coin
    medium(ctx, [S(left, top), S(right, top), S(right, SURF), S(left, SURF)], indexTint(p.glassFill, 1), 'transparent');
    const yWater = s.oil ? SURF - OIL_T : SURF;
    if (s.oil) medium(ctx, [S(left, SURF), S(right, SURF), S(right, yWater), S(left, yWater)], withAlpha('#e0b23a', 0.28), 'transparent');
    medium(ctx, [S(left, yWater), S(right, yWater), S(right, yBottom), S(left, yBottom)], indexTint(p.water, s.n), 'transparent');
    ctx.save();
    ctx.fillStyle = withAlpha(p.ink3, 0.35);
    const [fx, fy] = S(left, yBottom);
    ctx.fillRect(fx, fy, view.w, view.h - fy);
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.5;
    for (const y of s.oil ? [SURF, yWater] : [SURF]) {
      const [ax, ay] = S(left, y);
      const [bx] = S(right, y);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, ay);
      ctx.stroke();
    }
    ctx.restore();

    const coinW: [number, number] = [XC, yBottom];
    const coinS = S(coinW[0], coinW[1]);
    const imgS = S(XC, SURF - hImg);

    // ---- the vertical through the coin: the normal of the straight-up ray, and the line the image sits on
    normalLine(ctx, p, S(XC, (top + yBottom) / 2), 0, 1, ((top - yBottom) / 2) * view.ppm);

    // ---- the stick (instead of a coin): real stick and the stick as the eye sees it
    if (s.stick) {
      const topEnd: [number, number] = [XC - 0.75, SURF + 0.55];
      const tip = coinW;
      const at = (u: number): [number, number] => [tip[0] + (topEnd[0] - tip[0]) * u, tip[1] + (topEnd[1] - tip[1]) * u];
      const uSurf = (SURF - tip[1]) / (topEnd[1] - tip[1]);
      const eyeW: [number, number] = [XC + s.eye, SURF + EYE_H];
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = withAlpha(p.ink2, 0.55);
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(...S(...tip));
      ctx.lineTo(...S(...topEnd));
      ctx.stroke();
      // the image: each submerged point raised on its own vertical (single surface, so no oil here)
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      for (let k = 0; k <= 40; k++) {
        const u = (uSurf * k) / 40;
        const [x, y] = at(u);
        const img = imageOfPoint(x - XC, SURF - y, s.n, 1, [eyeW[0] - XC, EYE_H]);
        const pt = S(XC + img[0], SURF + img[1]);
        if (k === 0) ctx.moveTo(pt[0], pt[1]);
        else ctx.lineTo(pt[0], pt[1]);
      }
      ctx.lineTo(...S(...topEnd));
      ctx.stroke();
      ctx.restore();
      const tl = S(topEnd[0], topEnd[1]);
      label(ctx, p, 'המקל', tl[0] + 6, tl[1] - 14, { color: p.ink2, size: 13 });
    }

    // ---- the two rays from the coin, with colours by medium (in the liquid / in air) and chevrons
    const topS = S(XC, top);
    ray(ctx, coinS, S(XC, SURF), { color: p.ray, every: 70 });
    ray(ctx, S(XC, SURF), topS, { color: p.rayTrans, every: 70 });
    if (sight && s.eye > 0.005) {
      const pts = sight.path.map(([x, y]) => S(XC + x, SURF + y));
      for (let i = 0; i < pts.length - 1; i++) ray(ctx, pts[i], pts[i + 1], { color: p.ray, every: 70 });
      const surfPt = pts.at(-1)!;
      const eyeS = S(XC + s.eye, SURF + EYE_H);
      ray(ctx, surfPt, eyeS, { color: p.rayTrans, every: 70 });
      // the backward extension of the ray that reaches the eye, down to the vertical through the coin
      extension(ctx, surfPt, imgS, p.rayTrans);
      const sxW = XC + sight.xs;
      if (s.geometry) {
        // the derivation: x along the surface, h and h' down the vertical, θ₁ at the coin and θ₂ at the image
        const surfLeft = S(XC, SURF);
        dimension(ctx, p, [surfLeft[0], surfLeft[1] - 22], [surfPt[0], surfPt[1] - 22], 'x', p.ink, 'below');
        dimension(ctx, p, [surfLeft[0] - 34, surfLeft[1]], [coinS[0] - 34, coinS[1]], 'h', p.ink, 'left');
        dimension(ctx, p, [surfLeft[0] - 12, surfLeft[1]], [imgS[0] - 12, imgS[1]], "h'", p.rayTrans, 'left');
        if (!s.oil) angleArc(ctx, p, coinS, -Math.PI / 2, Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]), 40, p.ray, 'θ₁');
        angleArc(ctx, p, imgS, -Math.PI / 2, Math.atan2(surfPt[1] - imgS[1], surfPt[0] - imgS[0]), 30, p.rayTrans, 'θ₂');
      } else {
        // the normal at the point where the ray leaves the water, and the angle in air
        normalLine(ctx, p, S(sxW, SURF), 0, 1, 0.32 * view.ppm);
        if (thetaDeg >= 4) angleArc(ctx, p, surfPt, -Math.PI / 2, Math.atan2(eyeS[1] - surfPt[1], eyeS[0] - surfPt[0]), 34, p.rayTrans, 'θ₂');
      }
    }

    // ---- coin and image (no coin drawn under the stick's tip)
    if (!s.stick) {
      coin(ctx, p, coinS, false);
      label(ctx, p, 'המטבע', coinS[0] + 48, coinS[1] - 6, { color: p.ink, size: 13 });
    }
    if (Number.isFinite(hImg)) {
      coin(ctx, p, imgS, true);
      // with the derivation's bars on the left of the vertical, the image is named on the right
      label(ctx, p, 'הדמות', imgS[0] + (s.geometry ? 50 : -46), imgS[1] - 8, { color: p.ink, size: 13 });
    }

    // ---- the eye, looking at the point where its ray leaves the surface
    const eyeS = S(XC + s.eye, SURF + EYE_H);
    const look = sight ? S(XC + sight.xs, SURF) : S(XC, SURF);
    eyeIcon(ctx, p, eyeS, Math.atan2(look[1] - eyeS[1], look[0] - eyeS[0]), focused);

    // ---- media names on the left (the top-right corner belongs to the reset and fullscreen buttons)
    label(ctx, p, 'אוויר', 14, 18, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, 'n = 1.00', 14, 36, { color: p.ink2, size: 12, align: 'left', weight: 500 }, false);
    const [, wy] = S(0, yWater);
    if (s.oil) {
      const [, oy] = S(0, SURF);
      label(ctx, p, `שמן, n = ${OIL_N}`, 14, (oy + wy) / 2, { color: p.ink2, size: 12, align: 'left' });
    }
    label(ctx, p, s.n === 1 ? 'אוויר' : 'מים', 14, wy + 18, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, `n = ${fmt(s.n)}`, 14, wy + 36, { color: p.ink2, size: 12, align: 'left', weight: 500 }, false);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 3.7, worldHeight: 2.8, animate: false });
  useEffect(invalidate, [s, focused]);

  const setEye = (x: number) => setS((prev) => ({ ...prev, eye: clampEye(x) }));
  const describe = (st: State = s) => {
    const sl = sightLine(st.oil ? [{ t: OIL_T, n: OIL_N }, { t: st.h, n: st.n }] : [{ t: st.h, n: st.n }], 1, [st.eye, EYE_H]);
    if (!sl) return '';
    return `זווית הצפייה ${deg(Math.abs(sl.theta)).toFixed(0)} מעלות. הדמות בעומק ${fmt(sl.imageDepth)} מטר.`;
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const [wx] = toWorld(v, e.clientX - r.left, e.clientY - r.top);
    if (phase === 'down') {
      drag.current = true;
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      drag.current = false;
      setLive(describe());
      return;
    }
    if (!drag.current) return;
    setEye(wx - XC);
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    if (e.key === 'ArrowRight') setEye(s.eye + step);
    else if (e.key === 'ArrowLeft') setEye(s.eye - step);
    else if (e.key === 'ArrowDown') setS({ ...s, h: clampH(s.h + 0.05) });
    else if (e.key === 'ArrowUp') setS({ ...s, h: clampH(s.h - 0.05) });
    else return;
    e.preventDefault();
  };

  const what = s.stick ? 'קצה של מקל שעומד באלכסון במים' : 'מטבע';
  const liquidHe = Math.abs(s.n - 1) < 0.005 ? 'אוויר' : `נוזל שמקדם השבירה שלו ${fmt(s.n)}`;
  const desc = `חתך של בריכה. ${what} בעומק ${fmt(total)} מטר, ב${liquidHe}${s.oil ? `, ומעליו שכבת שמן בעובי ${OIL_T} מטר` : ''}. עין מעל המים מביטה בזווית ${thetaDeg.toFixed(0)} מעלות מהאנך. קרן אחת עולה ישר למעלה, והקרן שמגיעה לעין נשברת בפני המים. ההמשך שלה לאחור פוגש את האנך בעומק ${fmt(hImg)} מטר: שם נראית הדמות${s.stick ? ', ולכן החלק השקוע של המקל נראה מורם ושבור' : ''}.`;

  return (
    <SimShell
      fig={props.id}
      label={desc}
      canvasRef={canvasRef}
      aspect={4 / 3}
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
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            זווית הצפייה: <b class="q">θ₂ = {thetaDeg.toFixed(0)}°</b>
          </span>
          <span>
            עומק אמיתי: <b class="q">h = {fmt(total)} m</b>
          </span>
          <span>
            עומק מדומה: <b class="q">h′ = {fmt(hImg)} m</b>
          </span>
          <span>
            בקירוב לזוויות קטנות: <b class="q">{fmt(paraxial)} m</b>
          </span>
          <span>
            <b class="q">h′/h = {fmt(hImg / total)}</b>
          </span>
        </>
      }
      controls={
        <>
          <Slider
            label="מיקום העין (הצידה מהמטבע)"
            min={0}
            max={EYE_MAX}
            step={0.01}
            value={s.eye}
            format={(v) => `${v.toFixed(2)} m`}
            onChange={(v) => {
              setEye(v);
              setLive(describe({ ...s, eye: clampEye(v) }));
            }}
          />
          <Slider
            label="עומק המים"
            min={H_MIN}
            max={H_MAX}
            step={0.01}
            value={s.h}
            format={(v) => `${v.toFixed(2)} m`}
            onChange={(v) => {
              const next = { ...s, h: clampH(v) };
              setS(next);
              setLive(describe(next));
            }}
          />
          {props.pickLiquid !== false && (
            <>
              <Slider
                label="מקדם השבירה של הנוזל"
                min={1}
                max={1.8}
                step={0.01}
                value={s.n}
                format={(v) => v.toFixed(2)}
                onChange={(v) => {
                  const next = { ...s, n: v };
                  setS(next);
                  setLive(describe(next));
                }}
              />
              <div class="group" role="group" aria-label="אפשרויות">
                <Toggle label="מים" on={Math.abs(s.n - 1.33) < 0.001} onChange={() => setS({ ...s, n: 1.33 })} />
                <Toggle
                  label="שכבת שמן"
                  on={s.oil}
                  onChange={(v) => {
                    const next = { ...s, oil: v, stick: v ? false : s.stick };
                    setS(next);
                    setLive(v ? `נוספה שכבת שמן בעובי ${OIL_T} מטר. ${describe(next)}` : `השמן הוסר. ${describe(next)}`);
                  }}
                />
                <Toggle label="סימוני החישוב" on={s.geometry} onChange={(v) => setS({ ...s, geometry: v })} />
                <Toggle
                  label="מקל במקום מטבע"
                  on={s.stick}
                  onChange={(v) => {
                    setS({ ...s, stick: v, oil: v ? false : s.oil });
                    setLive(v ? 'במקום המטבע עומד במים מקל באלכסון.' : 'חזרנו למטבע.');
                  }}
                />
              </div>
            </>
          )}
          <p class="hint">גררו את העין הצידה, או בחרו את האיור והשתמשו בחצים: ימינה ושמאלה מזיזים את העין, למעלה ולמטה משנים את העומק.</p>
        </>
      }
    />
  );
}
