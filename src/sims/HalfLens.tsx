/**
 * The screen-and-card bench of lesson 4.2: an object arrow, a round converging lens, a screen behind it,
 * and a card that can cover part of the lens.
 *
 * Two fans of rays leave the object: from its tip A and from its middle B. Each fan spreads over the whole
 * lens; the rays that meet the card stop there. The screen catches the light: on the side view the spot of
 * A and of B is marked, and an inset shows what the screen itself looks like, computed ray by ray through a
 * round lens (physics/ray-diagram screenHit over aperture samples): a sharp inverted arrow only when the
 * screen stands at the image, a blur on either side of it, and only a patch of light for a virtual image.
 * Covering part of the lens removes rays, never points of the picture: the whole image stays, dimmer, in
 * proportion to the open area of the lens. "Construction lines" add the parallel and centre rays from A,
 * dashed, even where the card blocks them: a construction, not light.
 *
 * Steps drive it with { u, h, screen (cm behind the lens, or null), depth (0–1), side, construct }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imageOf, imagePoint, inAt, outAt, specialRays, type ThinLens } from '~/physics/lens';
import { apertureSamples, fan, openArea, screenHit, spot, type Cover } from '~/physics/ray-diagram';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo } from './core/canvas';
import { withAlpha } from './core/ink';
import { axisMark, extension, lensGlyph, objectArrow, opticalAxis, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const TASK_LABEL: Record<string, string> = {
  sharp: 'הזיזו את המסך עד שהדמות עליו חדה.',
  before: 'קרבו את המסך לעדשה, לפני הדמות. מה רואים עליו?',
  after: 'הרחיקו את המסך אל מעבר לדמות. מה רואים עליו עכשיו?',
  virtual: 'קרבו את העצם לעדשה, אל תוך המוקד, וחפשו דמות חדה בשלושה מקומות שונים של המסך.',
  half: 'כסו בדיוק חצי מהעדשה. מה חסר בדמות?',
  sides: 'כסו חלק גדול מהעדשה פעם מלמעלה ופעם מלמטה. איזה חלק של הדמות נעלם?',
  most: 'כסו כמעט את כל העדשה. האם עדיין רואים את כל החץ?',
};

interface State {
  u: number;
  h: number;
  /** screen distance behind the lens [cm], or null: no screen */
  screen: number | null;
  depth: number;
  side: 'top' | 'bottom';
  construct: boolean;
}

export interface HalfLensProps {
  id: string;
  u?: number;
  h?: number;
  f?: number;
  screen?: number | null;
  depth?: number;
  side?: 'top' | 'bottom';
  construct?: boolean;
  /** let the student move the object, the screen, the card */
  pickU?: boolean;
  pickScreen?: boolean;
  pickCover?: boolean;
  tasks?: string[];
}

/* world geometry in cm: lens at x = 0, view centred at (CX, CY) so the axis sits above the middle */
const X_MIN = -48;
const X_MAX = 66;
const W_WIDTH = X_MAX - X_MIN;
const W_HEIGHT = 64;
const CX = (X_MIN + X_MAX) / 2;
const CY = -6;
const HALF = 8;
const SCREEN_HALF = 24;
const CARD_X0 = -1.8;
const CARD_X1 = -0.7;
const U_MIN = 3;
const U_MAX = 40;
const XS_MIN = 2;
const XS_MAX = 64;
const N_FAN = 9;
const N_AP = 160;

/* the inset is a screen in a dark room: fixed colours, the same in both themes */
const ROOM: [number, number, number] = [20, 22, 27];
const LIGHT: [number, number, number] = [255, 214, 140];

const initial = (p: HalfLensProps): State => ({
  u: p.u ?? 15,
  h: p.h ?? 4,
  screen: p.screen === undefined ? 30 : p.screen,
  depth: p.depth ?? 0,
  side: p.side ?? 'top',
  construct: p.construct ?? false,
});

const clampU = (u: number) => Math.max(U_MIN, Math.min(U_MAX, Math.round(u)));
const clampXs = (x: number) => Math.max(XS_MIN, Math.min(XS_MAX, Math.round(x * 2) / 2));
const clampDepth = (d: number) => Math.max(0, Math.min(1, Math.round(d * 100) / 100));
const fmt = (x: number, d = 1) => {
  const s = Math.abs(x).toFixed(d).replace(/\.0+$/, '');
  return (x < 0 && s !== '0' ? '−' : '') + s;
};

export default function HalfLens(props: HalfLensProps) {
  const f = props.f ?? 10;
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef<'screen' | 'object' | null>(null);
  const off = useRef<HTMLCanvasElement | null>(null);
  const virtualSpots = useRef(new Set<number>());
  const sidesUsed = useRef(new Set<string>());
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          u: typeof st.u === 'number' ? clampU(st.u) : prev.u,
          h: typeof st.h === 'number' ? Math.max(1, Math.min(HALF, st.h)) : prev.h,
          screen: st.screen === null ? null : typeof st.screen === 'number' ? clampXs(st.screen) : prev.screen,
          depth: typeof st.depth === 'number' ? clampDepth(st.depth) : prev.depth,
          side: st.side === 'top' || st.side === 'bottom' ? st.side : prev.side,
          construct: typeof st.construct === 'boolean' ? st.construct : prev.construct,
        }));
      }),
    [props.id],
  );

  /* ---- the physics of the current state */
  const lens: ThinLens = { x: 0, f, half: HALF };
  const cover: Cover = { side: s.side, depth: s.depth };
  const A: Vec2 = [-s.u, s.h];
  const B: Vec2 = [-s.u, s.h / 2];
  const im = imageOf(s.u, f, s.h);
  const real = !im.atInfinity && im.real;
  const sharp = real && s.screen !== null && Math.abs(s.screen - im.v) < 0.3;
  const spotA = s.screen !== null ? spot(lens, A, s.screen, cover) : null;
  const open = openArea(cover);

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (sharp) mark('sharp');
    if (real && s.screen !== null && s.screen < im.v - 2) mark('before');
    if (real && s.screen !== null && s.screen > im.v + 2) mark('after');
    if (!real && s.screen !== null) virtualSpots.current.add(s.screen);
    if (virtualSpots.current.size >= 3) mark('virtual');
    if (Math.abs(s.depth - 0.5) < 0.011) mark('half');
    if (s.depth >= 0.4 && s.depth < 1) sidesUsed.current.add(s.side);
    if (sidesUsed.current.size === 2) mark('sides');
    if (s.depth >= 0.85 && s.depth < 1) mark('most');
  }, [s, props.id, props.tasks]);

  /** what the screen shows, ray by ray through a round lens, accumulated in a float buffer */
  const screenView = (ctx: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, xs: number) => {
    // half resolution, drawn at twice the size: a sharp line comes out two to four pixels wide
    const bw = Math.max(40, Math.round(box.w / 2));
    const bh = Math.max(30, Math.round(box.h / 2));
    const buf = new Float32Array(bw * bh);
    // the scale: the sharp image (or, for a virtual image, the chief-ray picture at this screen) fills the box
    const mRef = real ? Math.abs(im.m) : xs / s.u;
    const R = Math.max(6, 1.35 * s.h * mRef);
    const k = (bh / 2 - 3) / R; // buffer px per cm on the screen
    const cx = bw / 2;
    const cy = bh / 2;
    const samples = apertureSamples(N_AP, HALF, cover);
    const nFull = N_AP;
    // object points: the shaft, base to tip, and the two wings of the arrowhead (out of the drawing plane)
    const head = Math.min(1.6, s.h * 0.35);
    const pts: { y: number; across: number; ds: number }[] = [];
    const nShaft = 60;
    for (let i = 0; i <= nShaft; i++) pts.push({ y: (s.h * i) / nShaft, across: 0, ds: s.h / nShaft });
    const nWing = 14;
    const wingLen = Math.hypot(head, head * 0.6);
    for (const sgn of [-1, 1]) {
      for (let i = 1; i <= nWing; i++) {
        const t = i / nWing;
        pts.push({ y: s.h - head * t, across: sgn * head * 0.6 * t, ds: wingLen / nWing });
      }
    }
    for (const pt of pts) {
      // each object point carries light in proportion to its length, spread over the full aperture
      const w = (pt.ds * mRef * k) / nFull;
      for (const a of samples) {
        const [X, Y] = screenHit(lens, [-s.u, pt.y], a, xs, pt.across);
        const px = cx - X * k;
        const py = cy - Y * k;
        const ix = Math.floor(px);
        const iy = Math.floor(py);
        if (ix < 0 || iy < 0 || ix >= bw - 1 || iy >= bh - 1) continue;
        const fx = px - ix;
        const fy = py - iy;
        const o = iy * bw + ix;
        buf[o] += w * (1 - fx) * (1 - fy);
        buf[o + 1] += w * fx * (1 - fy);
        buf[o + bw] += w * (1 - fx) * fy;
        buf[o + bw + 1] += w * fx * fy;
      }
    }
    const img = new ImageData(bw, bh);
    for (let i = 0; i < bw * bh; i++) {
      const v = Math.min(1, buf[i] * 1.6);
      img.data[4 * i] = ROOM[0] + (LIGHT[0] - ROOM[0]) * v;
      img.data[4 * i + 1] = ROOM[1] + (LIGHT[1] - ROOM[1]) * v;
      img.data[4 * i + 2] = ROOM[2] + (LIGHT[2] - ROOM[2]) * v;
      img.data[4 * i + 3] = 255;
    }
    off.current ??= document.createElement('canvas');
    const oc = off.current;
    oc.width = bw;
    oc.height = bh;
    oc.getContext('2d')?.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(oc, box.x, box.y, box.w, box.h);
    ctx.restore();
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (x: number, y: number): Pt => toScreen(view, x - CX, y - CY);
    const SP = (v: Vec2): Pt => S(v[0], v[1]);
    const [x0, yAxis] = S(X_MIN - 4, 0);
    const [x1] = S(X_MAX + 4, 0);
    opticalAxis(ctx, p, yAxis, x0, x1);
    const top = S(0, HALF);
    const bot = S(0, -HALF);
    lensGlyph(ctx, p, top[0], top[1], bot[1], true, { glass: true });
    for (const [x, t] of [
      [-f, 'F'],
      [f, 'F′'],
      [-2 * f, '2F'],
      [2 * f, '2F′'],
    ] as const) {
      const [sx, sy] = S(x, 0);
      axisMark(ctx, p, sx, sy, t, t.startsWith('2') ? p.ink3 : p.ink);
    }
    const xEnd = s.screen ?? X_MAX + 4;
    const I = im.atInfinity ? null : imagePoint(lens, A);
    const IB = im.atInfinity ? null : imagePoint(lens, B);

    // two fans of light: from A (the tip) and from B (the middle)
    for (const [P, colour] of [
      [A, p.ray],
      [B, p.rayTrans],
    ] as const) {
      for (const { ray: r, open: ok } of fan(lens, P, N_FAN, cover)) {
        if (!ok) {
          ray(ctx, SP(P), SP(inAt(r, CARD_X0)), { color: colour, width: 1.5, power: 0.6, every: 0 });
          continue;
        }
        ray(ctx, SP(P), SP(r.hit), { color: colour, width: 1.5, power: 0.6, every: 0 });
        ray(ctx, SP(r.hit), SP(outAt(r, xEnd)), { color: colour, width: 1.5, power: 0.6, every: 130 });
        if (s.screen === null && I && !real) extension(ctx, SP(r.hit), SP(outAt(r, (P === A ? I : IB!)[0] - 3)), colour);
      }
    }

    // construction lines from A: the parallel and the centre ray, dashed, through the card if need be
    if (s.construct && I) {
      const sp = specialRays(lens, A);
      const reach = real ? Math.max(I[0] + 6, xEnd) : xEnd;
      for (const r of [sp.parallel, sp.centre]) {
        ray(ctx, SP(A), SP(r.hit), { color: p.ink2, width: 1.4, dash: [7, 5], every: 0 });
        ray(ctx, SP(r.hit), SP(outAt(r, reach)), { color: p.ink2, width: 1.4, dash: [7, 5], every: 0 });
      }
    }

    // the card over part of the lens
    if (s.depth > 0) {
      const yEdge = s.side === 'top' ? HALF - 2 * HALF * s.depth : -HALF + 2 * HALF * s.depth;
      const [ya, yb] = s.side === 'top' ? [HALF + 1.2, yEdge] : [yEdge, -HALF - 1.2];
      const a = S(CARD_X0, ya);
      const b = S(CARD_X1, yb);
      ctx.save();
      ctx.fillStyle = p.ink2;
      ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      ctx.restore();
      label(ctx, p, 'כיסוי', a[0] - 6, S(0, s.side === 'top' ? HALF + 3 : -HALF - 3)[1], { color: p.ink2, size: 12, align: 'right' });
    }

    // the object, and its two marked points
    objectArrow(ctx, p, S(-s.u, 0), SP(A), 'object', focused && drag.current === 'object');
    label(ctx, p, 'A', SP(A)[0] - 12, SP(A)[1], { color: p.ray, size: 13, weight: 700 }, false);
    label(ctx, p, 'B', SP(B)[0] - 12, SP(B)[1], { color: p.rayTrans, size: 13, weight: 700 }, false);

    // the screen and the light on it
    if (s.screen !== null) {
      const st = S(s.screen, SCREEN_HALF);
      const sb = S(s.screen, -SCREEN_HALF);
      ctx.save();
      ctx.strokeStyle = focused && drag.current === 'screen' ? p.accent : p.ink2;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(st[0], st[1]);
      ctx.lineTo(sb[0], sb[1]);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'מסך', sb[0], sb[1] + 14, { color: p.ink2, size: 12 });
      for (const [P, colour] of [
        [A, p.ray],
        [B, p.rayTrans],
      ] as const) {
        const sp = spot(lens, P, s.screen, cover);
        if (!sp) continue;
        const lo = S(s.screen, sp.lo);
        const hi = S(s.screen, sp.hi);
        ctx.save();
        ctx.strokeStyle = withAlpha(colour, 0.9);
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(lo[0], lo[1]);
        ctx.lineTo(hi[0], hi[1] + 0.01);
        ctx.stroke();
        ctx.restore();
      }
      if (sharp && I && IB) {
        label(ctx, p, 'A′', SP(I)[0] + 16, SP(I)[1], { color: p.ray, size: 13, weight: 700 }, false);
        label(ctx, p, 'B′', SP(IB)[0] + 16, SP(IB)[1], { color: p.rayTrans, size: 13, weight: 700 }, false);
      }
    } else if (I && IB && Math.abs(I[0]) < X_MAX) {
      objectArrow(ctx, p, S(I[0], 0), SP(I), real ? 'real' : 'virtual');
      label(ctx, p, 'A′', SP(I)[0] + 16, SP(I)[1], { color: p.ray, size: 13, weight: 700 }, false);
    }

    // the inset: what the screen looks like, bottom-left (the top-right corner belongs to the buttons)
    if (s.screen !== null) {
      const box = { x: 10, y: view.h - 10 - view.h * 0.36, w: view.w * 0.3, h: view.h * 0.36 };
      screenView(ctx, box, s.screen);
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      ctx.restore();
      label(ctx, p, 'מה רואים על המסך', box.x + box.w - 8, box.y + 12, { color: '#d9dde4', size: 12, align: 'right' });
    }
    label(ctx, p, `עובר בעדשה: ${Math.round(open * 100)}% מהאור`, 14, 18, { color: p.ink2, size: 13, align: 'left' });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: W_WIDTH, worldHeight: W_HEIGHT, animate: false });
  useEffect(invalidate, [s, focused]);

  const onScreenText = (st: State) => {
    if (st.screen === null) return 'אין מסך';
    if (st.depth >= 1) return 'חושך: העדשה מכוסה כולה';
    const im2 = imageOf(st.u, f);
    if (im2.atInfinity || !im2.real) return 'כתם אור מטושטש בלבד: אין מקום שבו הקרניים נפגשות';
    return Math.abs(st.screen - im2.v) < 0.3 ? 'דמות חדה והפוכה של כל החץ' : 'דמות מטושטשת';
  };
  const describe = (st: State) =>
    `העצם ${st.u} ס"מ מהעדשה. ${st.screen === null ? 'אין מסך.' : `המסך ${fmt(st.screen)} ס"מ מאחורי העדשה.`} ${
      st.depth > 0 ? `${Math.round(st.depth * 100)}% מקוטר העדשה מכוסים ${st.side === 'top' ? 'מלמעלה' : 'מלמטה'}, ועובר ${Math.round(openArea({ side: st.side, depth: st.depth }) * 100)}% מהאור.` : 'העדשה פתוחה.'
    } על המסך: ${onScreenText(st)}.`;

  const update = (next: State, msg?: string) => {
    setS(next);
    setLive(msg ?? describe(next));
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const [sx, sy] = [e.clientX - r.left, e.clientY - r.top];
    const [wx0] = toWorld(v, sx, sy);
    const wx = wx0 + CX;
    if (phase === 'down') {
      drag.current = wx > 0 && s.screen !== null && props.pickScreen !== false ? 'screen' : wx < 0 && props.pickU ? 'object' : null;
      if (drag.current) c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (drag.current === 'screen') setS((prev) => ({ ...prev, screen: clampXs(wx) }));
    else if (drag.current === 'object') setS((prev) => ({ ...prev, u: clampU(-wx) }));
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 0.5;
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && s.screen !== null && props.pickScreen !== false) {
      update({ ...s, screen: clampXs(s.screen + (e.key === 'ArrowRight' ? step : -step)) });
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && props.pickCover) {
      update({ ...s, depth: clampDepth(s.depth + (e.key === 'ArrowUp' ? 0.05 : -0.05)) });
    } else return;
    e.preventDefault();
  };

  const widthText = spotA ? `${fmt(spotA.width)} ס"מ` : '—';
  return (
    <SimShell
      fig={props.id}
      label={`עדשה מרכזת עגולה שרוחק המוקד שלה ${f} ס"מ. חץ בגובה ${fmt(s.h)} ס"מ עומד ${s.u} ס"מ לפניה, ומנקודות A (הקצה) ו־B (האמצע) יוצאות קרניים דרך כל העדשה. ${describe(s)}`}
      canvasRef={canvasRef}
      aspect={16 / 9}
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
        virtualSpots.current.clear();
        sidesUsed.current.clear();
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            <b class="q">u = {s.u} ס"מ</b>
          </span>
          {s.screen !== null && (
            <span>
              מסך: <b class="q">{fmt(s.screen)} ס"מ</b> מהעדשה
            </span>
          )}
          {s.screen !== null && (
            <span>
              הכתם של A על המסך: <b class="q">{widthText}</b>
            </span>
          )}
          <span>
            עובר בעדשה: <b class="q">{Math.round(open * 100)}%</b> מהאור
          </span>
          <span>
            על המסך: <b>{onScreenText(s)}</b>
          </span>
        </>
      }
      controls={
        <>
          {props.pickU && (
            <Slider
              label="מרחק העצם מהעדשה"
              min={U_MIN}
              max={U_MAX}
              step={1}
              value={s.u}
              format={(v) => `${v} ס"מ`}
              onChange={(v) => update({ ...s, u: clampU(v) })}
            />
          )}
          {s.screen !== null && props.pickScreen !== false && (
            <Slider
              label="מרחק המסך מהעדשה"
              min={XS_MIN}
              max={XS_MAX}
              step={0.5}
              value={s.screen}
              format={(v) => `${fmt(v)} ס"מ`}
              onChange={(v) => update({ ...s, screen: clampXs(v) })}
            />
          )}
          {props.pickCover && (
            <>
              <Slider
                label="כמה מקוטר העדשה מכוסה"
                min={0}
                max={1}
                step={0.01}
                value={s.depth}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => update({ ...s, depth: clampDepth(v) })}
              />
              <div class="group" role="group" aria-label="מאיזה צד הכיסוי">
                <Toggle label="כיסוי מלמעלה" on={s.side === 'top'} onChange={() => update({ ...s, side: 'top' })} />
                <Toggle label="כיסוי מלמטה" on={s.side === 'bottom'} onChange={() => update({ ...s, side: 'bottom' })} />
                <Toggle
                  label="קווי בנייה מ־A"
                  on={s.construct}
                  onChange={() => update({ ...s, construct: !s.construct }, s.construct ? 'קווי הבנייה כבויים.' : 'הקרן המקבילה לציר והקרן דרך המרכז מ־A מסורטטות בקו מקווקו.')}
                />
              </div>
            </>
          )}
        </>
      }
    />
  );
}
