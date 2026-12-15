/**
 * Finding the focus in the lab (lesson 5.1): a converging lens, a far window (or the Sun) on the left, and a
 * paper screen the student slides along the bench until the picture on it is sharp.
 *
 * The light from one point of the window converges behind the lens to the distance v = imageDistance(u, f)
 * (physics/lens); a screen at any other distance s shows a blurred patch of diameter D·|s − v|/v
 * (physics/lens-intro blurDiameter). An inset shows what the screen shows: the window, small and upside
 * down, blurred by that amount, or the Sun's bright spot. Only for the Sun is the sharp distance exactly f;
 * for a window 5 m away it is 2% farther, for one 50 cm away 25% farther, which is why the lab uses a far
 * object. The bench is not to scale on the left: the window is far beyond the edge of the figure.
 *
 * The screen is dragged, or moved with ← → (0.1 cm; Shift: 1 cm). Steps drive it with { u, s }: u in cm
 * or 'sun', s the screen distance in cm.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imageDistance } from '~/physics/lens';
import { blurDiameter, sunSpot } from '~/physics/lens-intro';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo } from './core/canvas';
import { withAlpha } from './core/ink';
import { lensGlyph, opticalAxis, ray, type Pt } from './core/optics';
import SimShell, { Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const TASK_LABEL: Record<string, string> = {
  sun: 'כוונו את העדשה אל השמש, והזיזו את המסך עד שהכתם הבהיר הכי קטן. זה המוקד.',
  five: 'בחרו חלון במרחק 5 מ\' ומצאו את המקום שבו התמונה חדה. כמה רחוק הוא מהמוקד?',
  near: 'בחרו חלון במרחק 50 ס"מ ומצאו את המקום שבו התמונה חדה.',
};

/** object distances on offer [cm]; Infinity is the Sun */
const DISTANCES: { u: number; he: string }[] = [
  { u: Infinity, he: 'השמש' },
  { u: 2000, he: '20 מ\'' },
  { u: 500, he: '5 מ\'' },
  { u: 200, he: '2 מ\'' },
  { u: 100, he: '1 מ\'' },
  { u: 50, he: '50 ס"מ' },
];
const D_LENS = 4;
const WINDOW_H = 60;
const SCREEN_H = 12;
const X0 = -22;
const X1 = 44;
const Y = 16.5;
const S_MIN = 3;
const S_MAX = 30;
const SHARP = 0.06;

interface State {
  u: number;
  s: number;
}

export interface LensFocusLabProps {
  id: string;
  /** focal length of the lens [cm] */
  f?: number;
  u?: number | 'sun';
  s?: number;
  tasks?: string[];
}

const toU = (x: unknown, prev: number) => (x === 'sun' ? Infinity : typeof x === 'number' && x > 0 ? x : prev);
const clampS = (x: number) => Math.max(S_MIN, Math.min(S_MAX, Math.round(x * 10) / 10));
const initial = (p: LensFocusLabProps): State => ({ u: toU(p.u ?? 'sun', Infinity), s: clampS(p.s ?? 20) });
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0$/, '');
const distHe = (u: number) => DISTANCES.find((d) => d.u === u)?.he ?? `${fmt(u / 100, 2)} מ'`;

export default function LensFocusLab(props: LensFocusLabProps) {
  const f = props.f ?? 10;
  const [st, setSt] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (x) => {
        setSt((prev) => ({ u: toU(x.u, prev.u), s: typeof x.s === 'number' ? clampS(x.s) : prev.s }));
      }),
    [props.id],
  );

  /* ---- the physics */
  const sun = !Number.isFinite(st.u);
  const v = sun ? f : imageDistance(st.u, f);
  const blur = blurDiameter(D_LENS, v, st.s);
  const sharp = Math.abs(st.s - v) <= SHARP;
  // the picture on the screen: the window's height scaled by v/u, or the Sun's spot
  const picH = sun ? sunSpot(f) : (WINDOW_H * v) / st.u;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (sharp && sun) mark('sun');
    if (sharp && st.u === 500) mark('five');
    if (sharp && st.u === 50) mark('near');
  }, [st, sharp, sun, props.id, props.tasks]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const k = Math.min(w / (X1 - X0), h / (2 * Y));
    const offX = (w - (X1 - X0) * k) / 2;
    const S = (q: Vec2 | readonly [number, number]): Pt => [offX + (q[0] - X0) * k, h / 2 - q[1] * k];
    const axisY = S([0, 0])[1];
    opticalAxis(ctx, p, axisY, S([-17, 0])[0], w);

    // the far object, off the scale of the bench: a break in the axis says so
    const ob = S([-19.5, 0]);
    if (sun) {
      ctx.save();
      ctx.fillStyle = p.ray;
      ctx.strokeStyle = p.ink2;
      ctx.beginPath();
      ctx.arc(ob[0], ob[1], 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(ob[0] + Math.cos(a) * 17, ob[1] + Math.sin(a) * 17);
        ctx.lineTo(ob[0] + Math.cos(a) * 23, ob[1] + Math.sin(a) * 23);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      const hw = 0.9 * k;
      const hh = 2.4 * k;
      ctx.save();
      ctx.fillStyle = withAlpha(p.ray, 0.35);
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 1.6;
      ctx.fillRect(ob[0] - hw, ob[1] - hh, 2 * hw, 2 * hh);
      ctx.strokeRect(ob[0] - hw, ob[1] - hh, 2 * hw, 2 * hh);
      ctx.beginPath();
      ctx.moveTo(ob[0], ob[1] - hh);
      ctx.lineTo(ob[0], ob[1] + hh);
      ctx.moveTo(ob[0] - hw, ob[1]);
      ctx.lineTo(ob[0] + hw, ob[1]);
      ctx.stroke();
      // one dark pane, top right, so the turned picture on the screen can be recognised
      ctx.fillStyle = withAlpha(p.ink, 0.35);
      ctx.fillRect(ob[0], ob[1] - hh, hw, hh);
      ctx.restore();
    }
    label(ctx, p, sun ? 'השמש' : `חלון, ${distHe(st.u)}`, ob[0] + 6, ob[1] - 3.6 * k, { color: p.ink2, size: 12 });
    const brk = S([-16, 0]);
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.4;
    for (const dx of [-3, 3]) {
      ctx.beginPath();
      ctx.moveTo(brk[0] + dx - 4, brk[1] + 8);
      ctx.lineTo(brk[0] + dx + 4, brk[1] - 8);
      ctx.stroke();
    }
    ctx.restore();
    // below the beam, which fills the axis region at the break
    label(ctx, p, 'לא בקנה מידה', brk[0], S([-16, -D_LENS / 2])[1] + 16, { color: p.ink3, size: 11 });

    // the lens
    const top = S([0, D_LENS / 2]);
    const bot = S([0, -D_LENS / 2]);
    lensGlyph(ctx, p, top[0], top[1], bot[1], true, { glass: true });

    // the light from the middle of the object: three rays to the rim and the centre of the lens, then to the screen
    for (const yl of [D_LENS / 2 - 0.05, 0.0001, -D_LENS / 2 + 0.05]) {
      const x0 = -14;
      const y0 = sun ? yl : yl * (1 + x0 / st.u);
      ray(ctx, S([x0, y0]), S([0, yl]), { color: p.ray, width: 1.6, every: 110 });
      const ys = yl * (1 - st.s / v);
      ray(ctx, S([0, yl]), S([st.s, ys]), { color: p.rayTrans, width: 1.6, every: 110 });
    }

    // the screen
    const sTop = S([st.s, SCREEN_H / 2]);
    const sBot = S([st.s, -SCREEN_H / 2]);
    ctx.save();
    ctx.strokeStyle = focused ? p.accent : p.ink;
    ctx.lineWidth = focused ? 5 : 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sTop[0], sTop[1]);
    ctx.lineTo(sBot[0], sBot[1]);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'מסך', sTop[0], sTop[1] - 12, { color: p.ink2, size: 12 });
    // the bright patch on the screen, seen edge-on
    const half = Math.max(blur, picH) / 2;
    ctx.save();
    ctx.strokeStyle = p.rayTrans;
    ctx.lineWidth = 3;
    const pa = S([st.s - 0.25, Math.min(SCREEN_H / 2, half)]);
    const pb = S([st.s - 0.25, -Math.min(SCREEN_H / 2, half)]);
    ctx.beginPath();
    ctx.moveTo(pa[0], pa[1]);
    ctx.lineTo(pb[0], pb[1] + (pa[1] === pb[1] ? 1 : 0));
    ctx.stroke();
    ctx.restore();
    // s as a length under the bench
    const yDim = S([0, -SCREEN_H / 2 - 1.5])[1];
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(S([0, 0])[0], yDim);
    ctx.lineTo(sBot[0], yDim);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, `${fmt(st.s)} ס"מ`, (S([0, 0])[0] + sBot[0]) / 2, yDim + 13, { color: p.ink2, size: 12, weight: 700 });

    // the inset: what the screen shows (bottom-right; the top-right corner belongs to the buttons)
    const box = Math.min(150, h * 0.42);
    const bx = w - box - 12;
    const by = h - box - 30;
    const ppc = box / SCREEN_H; // px per cm on the screen
    ctx.save();
    ctx.fillStyle = p.paper2;
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.2;
    ctx.fillRect(bx, by, box, box);
    ctx.strokeRect(bx, by, box, box);
    ctx.beginPath();
    ctx.rect(bx, by, box, box);
    ctx.clip();
    const cx = bx + box / 2;
    const cy = by + box / 2;
    const blurPx = (blur * ppc) / 2;
    ctx.filter = blurPx > 0.3 ? `blur(${blurPx.toFixed(1)}px)` : 'none';
    if (sun) {
      ctx.fillStyle = p.ray;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1.5, (picH * ppc) / 2), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // the window turned through 180°: the dark pane, top right on the window, is bottom left on the screen
      const ph = picH * ppc;
      const pw = ph * 0.75;
      ctx.fillStyle = withAlpha(p.ray, 0.9);
      ctx.fillRect(cx - pw / 2, cy - ph / 2, pw, ph);
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = Math.max(1, ph * 0.06);
      ctx.strokeRect(cx - pw / 2, cy - ph / 2, pw, ph);
      ctx.beginPath();
      ctx.moveTo(cx, cy - ph / 2);
      ctx.lineTo(cx, cy + ph / 2);
      ctx.moveTo(cx - pw / 2, cy);
      ctx.lineTo(cx + pw / 2, cy);
      ctx.stroke();
      ctx.fillStyle = withAlpha(p.ink, 0.35);
      ctx.fillRect(cx - pw / 2, cy, pw / 2, ph / 2);
    }
    ctx.restore();
    label(ctx, p, 'על המסך', bx + box / 2, by + box + 14, { color: p.ink2, size: 12 });
    if (sharp) label(ctx, p, 'חד', bx + 16, by + 14, { color: p.rayTrans, size: 13, weight: 700 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * Y, animate: false });
  useEffect(invalidate, [st, focused]);

  const describe = (x: State) => {
    const vv = Number.isFinite(x.u) ? imageDistance(x.u, f) : f;
    const ok = Math.abs(x.s - vv) <= SHARP;
    return `${Number.isFinite(x.u) ? `חלון במרחק ${distHe(x.u)}` : 'השמש'}. המסך ${fmt(x.s)} סנטימטרים מאחורי העדשה, והתמונה עליו ${ok ? 'חדה' : x.s < vv ? 'מטושטשת: המסך קרוב מדי לעדשה' : 'מטושטשת: המסך רחוק מדי מהעדשה'}.`;
  };
  const moveS = (x: number) => setSt((prev) => ({ ...prev, s: clampS(x) }));

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const vw = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!vw) return;
    const r = c.getBoundingClientRect();
    const k = Math.min(vw.w / (X1 - X0), vw.h / (2 * Y));
    const offX = (vw.w - (X1 - X0) * k) / 2;
    const wx = (e.clientX - r.left - offX) / k + X0;
    if (phase === 'down') {
      drag.current = true;
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(st));
      drag.current = false;
      return;
    }
    if (drag.current) moveS(wx);
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 1 : 0.1;
    if (e.key === 'ArrowRight') moveS(st.s + step);
    else if (e.key === 'ArrowLeft') moveS(st.s - step);
    else return;
    e.preventDefault();
    setLive(describe({ ...st, s: clampS(st.s + (e.key === 'ArrowRight' ? step : -step)) }));
  };

  return (
    <SimShell
      fig={props.id}
      label={`ספסל אופטי: עדשה מרכזת, ${sun ? 'השמש משמאל' : `חלון במרחק ${distHe(st.u)} משמאל`}, ומסך מאחורי העדשה. ${describe(st)}`}
      canvasRef={canvasRef}
      aspect={2}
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
        setSt(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            מרחק המקור: <b class="q">{sun ? 'השמש, רחוקה מאוד' : distHe(st.u)}</b>
          </span>
          <span>
            מהעדשה למסך: <b class="q">{fmt(st.s)} ס"מ</b>
          </span>
          <span>
            קוטר הכתם המטושטש: <b class="q">{fmt(blur * 10, 1)} מ"מ</b>
          </span>
          <span>
            <b class="q">{sharp ? 'התמונה חדה' : 'התמונה מטושטשת'}</b>
            {sharp && sun && <> — זה המוקד: <bdi dir="ltr">f = {fmt(st.s)}</bdi> ס"מ</>}
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="מה העדשה רואה">
            <span class="group-label">מקור:</span>
            {DISTANCES.map((d) => (
              <Toggle
                key={d.he}
                label={d.he}
                on={st.u === d.u}
                onChange={() => {
                  const x = { ...st, u: d.u };
                  setSt(x);
                  setLive(describe(x));
                }}
              />
            ))}
          </div>
          <p class="hint">גררו את המסך לאורך הספסל, או בחרו את האיור והשתמשו בחצים ← → (בצעדים של 1 מ"מ; עם Shift: 1 ס"מ).</p>
        </>
      }
    />
  );
}
