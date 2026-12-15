/**
 * Beams through an opening (lesson 1.2). A wall with an opening stands at x = 0 and a screen at x = 80 cm,
 * seen from the side. Light comes from the left in one of three ways:
 *
 *  - `point`: a small lamp the student drags; its rays spread out (a diverging beam), and the patch on the
 *    screen is wider than the opening (physics/rays-beams litPatch);
 *  - `sun`: a far Sun, whose rays arrive parallel at a chosen elevation; the patch is as wide as the opening
 *    whatever the elevation (parallelPatch);
 *  - `converging`: rays given as aimed at a point the student drags (as a lens would aim them, chapter 5);
 *    the patch shrinks to a point there and grows after it (convergingPatch).
 *
 * Marked points A, B, C… (on the screen and in the room) are lit when the straight line from the light to them
 * passes the opening; lit points are filled and captioned "מואר", dark ones hollow and captioned "חשוך", so the
 * state is never colour-only. `sight` draws the straight line from the lamp to every point, stopped with a cross
 * where the wall blocks it. The student drags the lamp (or the meeting point) and the opening; the keyboard moves
 * them with the arrows and PageUp/PageDown, and + / − change the opening.
 *
 * Steps drive it with { mode, src: [x, y], meet: [x, y], sun, gap: [lo, hi], rays, sight }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import type { Interval } from '~/physics/light-basics';
import { convergingLights, convergingPatch, lineYAt, litPatch, parallelLights, parallelPatch, pointLights, type Gap } from '~/physics/rays-beams';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { lampGlyph, opaqueBody, ray, screenGlyph, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  closer: 'קרבו את הנורה אל הפתח עד שהכתם על המסך רחב פי 6 לפחות מהפתח.',
  'aim-C': 'הזיזו את הנורה כך שהנקודה C מוארת והנקודה A חשוכה.',
  'none-lit': 'מצאו מקום לנורה שממנו אף אחת מהנקודות לא מוארת.',
  'sun-tilt': 'בחרו "שמש רחוקה" ושנו את גובה השמש. האם רוחב הכתם משתנה?',
  'meet-screen': 'בחרו "אלומה מתכנסת" והזיזו את נקודת המפגש אל המסך. מה קרה לכתם?',
};

/** world window [cm] */
const X0 = -52;
const X1 = 92;
const Y = 32;
const XS = 80;
const WALL_W = 1.4;

type Mode = 'point' | 'sun' | 'converging';
const MODES: Mode[] = ['point', 'sun', 'converging'];
const MODE_NAME: Record<Mode, string> = { point: 'מקור נקודתי', sun: 'שמש רחוקה', converging: 'אלומה מתכנסת' };
const LETTERS = 'ABCDEFGH';

interface State {
  mode: Mode;
  src: Vec2;
  meet: Vec2;
  /** elevation of the Sun [deg]: the rays go down to the right at this angle */
  sun: number;
  gap: Interval;
  rays: boolean;
  sight: boolean;
}

export interface BeamBoxProps {
  id: string;
  mode?: Mode;
  src?: [number, number];
  meet?: [number, number];
  sun?: number;
  gap?: [number, number];
  rays?: boolean;
  sight?: boolean;
  /** marked points [cm], named A, B, C… in this order */
  points?: [number, number][];
  /** offer the three modes (default true) */
  pickMode?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r1 = (x: number) => Math.round(x);
const clampSrc = (q: Vec2): Vec2 => [clamp(r1(q[0]), -48, -4), clamp(r1(q[1]), -Y + 3, Y - 3)];
const clampMeet = (q: Vec2): Vec2 => [clamp(r1(q[0]), 8, X1 - 4), clamp(r1(q[1]), -Y + 4, Y - 4)];
const clampSun = (a: number) => clamp(Math.round(a), 0, 45);
function clampGap(g: Interval): Interval {
  const w = clamp(Math.round(g[1] - g[0]), 2, 30);
  const c = clamp(Math.round((g[0] + g[1]) / 2), -Y + 4 + w / 2, Y - 4 - w / 2);
  return [c - w / 2, c + w / 2];
}
const fmt = (x: number, d = 1) => (Math.abs(x) < 0.05 ? '0' : x.toFixed(d).replace(/\.0$/, '').replace('-', MINUS));
const isVec = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number');

const DEFAULT_POINTS: [number, number][] = [
  [XS, 22],
  [XS, 4],
  [XS, -16],
  [40, 15],
  [40, -9],
];

const initial = (p: BeamBoxProps): State => ({
  mode: p.mode ?? 'point',
  src: clampSrc(p.src ?? [-25, 0]),
  meet: clampMeet(p.meet ?? [50, 0]),
  sun: clampSun(p.sun ?? 15),
  gap: clampGap(p.gap ?? [-6, 6]),
  rays: p.rays ?? true,
  sight: p.sight ?? false,
});

/** the slope of the Sun's rays: down to the right at the elevation angle */
const sunSlope = (deg: number) => -Math.tan((deg * Math.PI) / 180);

export default function BeamBox(props: BeamBoxProps) {
  const points = props.points ?? DEFAULT_POINTS;
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState<'src' | 'gap' | null>(null);
  const drag = useRef<'src' | 'gap' | null>(null);
  const grab = useRef(0);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          mode: MODES.includes(st.mode as Mode) ? (st.mode as Mode) : prev.mode,
          src: isVec(st.src) ? clampSrc(st.src) : prev.src,
          meet: isVec(st.meet) ? clampMeet(st.meet) : prev.meet,
          sun: typeof st.sun === 'number' ? clampSun(st.sun) : prev.sun,
          gap: isVec(st.gap) ? clampGap(st.gap) : prev.gap,
          rays: typeof st.rays === 'boolean' ? st.rays : prev.rays,
          sight: typeof st.sight === 'boolean' ? st.sight : prev.sight,
        }));
      }),
    [props.id],
  );

  /* ---- physics */
  const physics = (st: State) => {
    const gap: Gap = { x: 0, lo: st.gap[0], hi: st.gap[1] };
    const k = sunSlope(st.sun);
    const patch = st.mode === 'point' ? litPatch(st.src, gap, XS) : st.mode === 'sun' ? parallelPatch(k, gap, XS) : convergingPatch(st.meet, gap, XS);
    const lit = points.map((q) => (st.mode === 'point' ? pointLights(st.src, gap, q) : st.mode === 'sun' ? parallelLights(k, gap, q) : convergingLights(st.meet, gap, q)));
    return { gap, k, patch, lit, width: patch[1] - patch[0], open: gap.hi - gap.lo };
  };
  const P = physics(s);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.mode === 'point') {
      if (P.width >= 6 * P.open - 1e-9) mark('closer');
      if (points.length > 2 && P.lit[2] && !P.lit[0]) mark('aim-C');
      if (points.length > 0 && P.lit.every((l) => !l)) mark('none-lit');
    }
    if (s.mode === 'sun' && s.sun !== initial(props).sun) mark('sun-tilt');
    if (s.mode === 'converging' && Math.abs(s.meet[0] - XS) <= 2) mark('meet-screen');
  }, [s, props.id, props.tasks]);

  const viewOf = (view: View): View => ({ ...view, ox: (X0 + X1) / 2, oy: 0, ppm: Math.min(view.w / (X1 - X0), view.h / (2 * Y)) });

  /** where a ray that crosses the wall at height yw starts (on the left) */
  const startOf = (st: State, k: number, yw: number): Vec2 => {
    if (st.mode === 'point') return st.src;
    if (st.mode === 'sun') return [X0, yw - k * X0];
    return [X0, lineYAt(st.meet, [0, yw], X0)];
  };
  /** where that ray meets the screen */
  const endOf = (st: State, k: number, yw: number): Vec2 => {
    if (st.mode === 'point') return [XS, lineYAt(st.src, [0, yw], XS)];
    if (st.mode === 'sun') return [XS, yw + k * XS];
    return [XS, lineYAt([0, yw], st.meet, XS)];
  };

  const kindText = (st: State, ph: ReturnType<typeof physics>) => {
    if (st.mode === 'sun') return 'אלומה מקבילה: הכתם רחב בדיוק כמו הפתח';
    if (st.mode === 'point') return `אלומה מתבדרת: הכתם רחב פי ${fmt(ph.width / ph.open)} מהפתח`;
    return st.meet[0] < XS ? 'אלומה מתכנסת עד נקודת המפגש, ומתבדרת אחריה' : st.meet[0] - XS < 2.5 ? 'אלומה מתכנסת: כל האור נפגש בנקודה אחת על המסך' : 'אלומה מתכנסת: הכתם צר מהפתח';
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const ph = physics(s);
    const [lo, hi] = s.gap;

    ctx.save();
    const c0 = S([X0, Y]);
    const c1 = S([X1, -Y]);
    ctx.beginPath();
    ctx.rect(c0[0], c0[1], c1[0] - c0[0], c1[1] - c0[1]);
    ctx.clip();

    // the beam beyond the opening, shaded
    const poly = (pts: Vec2[], alpha: number) => {
      ctx.fillStyle = withAlpha(p.ray, alpha);
      ctx.beginPath();
      pts.map(S).forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
      ctx.closePath();
      ctx.fill();
    };
    const eLo = endOf(s, ph.k, lo);
    const eHi = endOf(s, ph.k, hi);
    if (s.mode === 'converging' && s.meet[0] < XS) {
      poly([[0, lo], [0, hi], s.meet], 0.22);
      poly([s.meet, eLo, eHi], 0.22);
    } else poly([[0, lo], [0, hi], eHi, eLo], 0.22);

    // light that the wall stops
    if (s.rays) {
      for (let yw = -Y + 2; yw <= Y - 2; yw += 5) {
        if (yw >= lo && yw <= hi) continue;
        ray(ctx, S(startOf(s, ph.k, yw)), S([-WALL_W, yw]), { color: p.ray, width: 1.2, every: 0, power: 0.15 });
      }
      // rays through the opening, edge to edge
      const n = 6;
      for (let i = 0; i <= n; i++) {
        const yw = lo + ((hi - lo) * i) / n;
        ray(ctx, S(startOf(s, ph.k, yw)), S(endOf(s, ph.k, yw)), { color: p.ray, width: 1.8, every: 110, power: i === 0 || i === n ? 1 : 0.6 });
      }
    }

    // straight lines from the lamp to each point
    if (s.sight) {
      points.forEach((q, i) => {
        if (s.mode === 'point') {
          if (ph.lit[i]) ray(ctx, S(s.src), S(q), { color: p.accent, width: 1.6, every: 80 });
          else {
            const yb = lineYAt(s.src, q, -WALL_W);
            ctx.save();
            ctx.strokeStyle = p.ink2;
            ctx.setLineDash([5, 5]);
            ctx.lineWidth = 1.3;
            const a = S(s.src);
            const b = S([-WALL_W, yb]);
            ctx.beginPath();
            ctx.moveTo(a[0], a[1]);
            ctx.lineTo(b[0], b[1]);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(b[0] - 5, b[1] - 5);
            ctx.lineTo(b[0] + 5, b[1] + 5);
            ctx.moveTo(b[0] + 5, b[1] - 5);
            ctx.lineTo(b[0] - 5, b[1] + 5);
            ctx.stroke();
            ctx.restore();
          }
        } else if (ph.lit[i]) {
          const yw = s.mode === 'sun' ? q[1] - ph.k * q[0] : lineYAt(s.meet, q, 0);
          ray(ctx, S(startOf(s, ph.k, yw)), S(q), { color: p.accent, width: 1.6, every: 80 });
        }
      });
    }

    // the wall with its opening, and the screen with the lit patch
    const wallFocus = focused === 'gap';
    opaqueBody(ctx, p, [S([-WALL_W, -Y]), S([0, -Y]), S([0, lo]), S([-WALL_W, lo])], wallFocus);
    opaqueBody(ctx, p, [S([-WALL_W, hi]), S([0, hi]), S([0, Y]), S([-WALL_W, Y])], wallFocus);
    screenGlyph(ctx, p, S([XS + 1, -Y + 2]), S([XS + 1, Y - 2]));
    const pa = S([XS, clamp(ph.patch[0], -Y + 2, Y - 2)]);
    const pb = S([XS, clamp(ph.patch[1], -Y + 2, Y - 2)]);
    if (ph.patch[1] > -Y + 2 && ph.patch[0] < Y - 2) {
      ctx.strokeStyle = p.ray;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pa[0] - 2, pa[1]);
      ctx.lineTo(pb[0] - 2, pb[1] + (Math.abs(pb[1] - pa[1]) < 1 ? 1 : 0));
      ctx.stroke();
    }
    ctx.restore();

    // the source
    if (s.mode === 'point') lampGlyph(ctx, p, S(s.src), null, focused === 'src');
    else if (s.mode === 'sun') {
      const at = S([X0 + 6, Y - 6]);
      label(ctx, p, `שמש רחוקה, בגובה ${s.sun}°`, at[0] - 6, at[1], { color: p.ink, size: 12, weight: 700, align: 'left' });
    } else {
      const m = S(s.meet);
      ctx.save();
      ctx.strokeStyle = focused === 'src' ? p.accent : p.ink;
      ctx.lineWidth = focused === 'src' ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(m[0] - 7, m[1]);
      ctx.lineTo(m[0] + 7, m[1]);
      ctx.moveTo(m[0], m[1] - 7);
      ctx.lineTo(m[0], m[1] + 7);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'נקודת המפגש', m[0], m[1] + 18, { color: p.ink, size: 12, weight: 700 });
      const at = S([X0 + 6, Y - 6]);
      label(ctx, p, 'קרניים שמכוונות לנקודה אחת', at[0] - 6, at[1], { color: p.ink, size: 12, weight: 700, align: 'left' });
    }

    // the marked points
    points.forEach((q, i) => {
      const at = S(q);
      const lit = ph.lit[i];
      ctx.save();
      ctx.beginPath();
      ctx.arc(at[0], at[1], 6, 0, Math.PI * 2);
      ctx.fillStyle = lit ? p.ray : p.paper;
      ctx.fill();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
      const left = q[0] > XS - 5;
      label(ctx, p, LETTERS[i], at[0] + (left ? -14 : 12), at[1] - 9, { color: p.ink, size: 14, weight: 700 }, false);
      label(ctx, p, lit ? 'מואר' : 'חשוך', at[0] + (left ? -26 : 0), at[1] + (left ? 9 : 17), { color: lit ? p.accent : p.ink2, size: 11, weight: 700 });
    });

    const wl = S([0, Y - 3]);
    label(ctx, p, 'קיר עם פתח', wl[0] + 8, wl[1], { color: p.ink2, size: 12, weight: 700, align: 'left' });
    const sl = S([XS, -Y + 3]);
    label(ctx, p, 'מסך', sl[0] - 10, sl[1], { color: p.ink2, size: 12, weight: 700, align: 'right' });
    label(ctx, p, kindText(s, ph), 14, view.h - 16, { color: p.ink, size: 13, align: 'left', weight: 700 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * Y, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) => {
    const ph = physics(st);
    const lit = points.map((_, i) => LETTERS[i]).filter((_, i) => ph.lit[i]);
    const where =
      st.mode === 'point'
        ? `נורה קטנה ${fmt(-st.src[0])} ס"מ לפני הקיר ובגובה ${fmt(st.src[1])} ס"מ`
        : st.mode === 'sun'
          ? `קרני שמש מקבילות שיורדות בזווית ${st.sun} מעלות`
          : `קרניים שמכוונות לנקודה ${fmt(st.meet[0])} ס"מ אחרי הקיר ובגובה ${fmt(st.meet[1])} ס"מ`;
    return `${where}. הפתח ברוחב ${fmt(ph.open)} ס"מ, והכתם על המסך ברוחב ${fmt(ph.width)} ס"מ. ${kindText(st, ph)}.${points.length ? ` נקודות מוארות: ${lit.length ? lit.join(', ') : 'אין'}.` : ''}`;
  };

  const set = (patch: Partial<State>, say = true) => {
    const next = { ...s, ...patch };
    setS(next);
    if (say) setLive(describe(next));
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v) return;
    const V = viewOf(v);
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const w = toWorld(V, e.clientX - r.left, e.clientY - r.top) as Vec2;
    if (phase === 'down') {
      const handle = s.mode === 'point' ? s.src : s.mode === 'converging' ? s.meet : null;
      const dH = handle ? Math.hypot(w[0] - handle[0], w[1] - handle[1]) : Infinity;
      const dW = Math.abs(w[0] + WALL_W / 2);
      if (dH < 8 && dH <= dW) drag.current = 'src';
      else if (dW < 5) {
        drag.current = 'gap';
        grab.current = w[1] - (s.gap[0] + s.gap[1]) / 2;
      } else if (handle) drag.current = 'src';
      else return;
      setFocused(drag.current);
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (drag.current === 'src') setS((prev) => (prev.mode === 'point' ? { ...prev, src: clampSrc(w) } : prev.mode === 'converging' ? { ...prev, meet: clampMeet(w) } : prev));
    else if (drag.current === 'gap') {
      setS((prev) => {
        const half = (prev.gap[1] - prev.gap[0]) / 2;
        const c = w[1] - grab.current;
        return { ...prev, gap: clampGap([c - half, c + half]) };
      });
    }
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    const half = (s.gap[1] - s.gap[0]) / 2;
    const c = (s.gap[0] + s.gap[1]) / 2;
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      const d = e.key === 'PageUp' ? step : -step;
      setFocused('gap');
      set({ gap: clampGap([c + d - half, c + d + half]) });
      return;
    }
    if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_') {
      e.preventDefault();
      const d = e.key === '+' || e.key === '=' ? 1 : -1;
      setFocused('gap');
      set({ gap: clampGap([c - half - d, c + half + d]) });
      return;
    }
    const d: Record<string, Vec2> = { ArrowUp: [0, step], ArrowDown: [0, -step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
    if (!d[e.key]) return;
    e.preventDefault();
    setFocused('src');
    if (s.mode === 'point') set({ src: clampSrc([s.src[0] + d[e.key][0], s.src[1] + d[e.key][1]]) });
    else if (s.mode === 'converging') set({ meet: clampMeet([s.meet[0] + d[e.key][0], s.meet[1] + d[e.key][1]]) });
    else set({ sun: clampSun(s.sun + d[e.key][1] - d[e.key][0]) });
  };

  const litNames = points.map((_, i) => LETTERS[i]).filter((_, i) => P.lit[i]);

  return (
    <SimShell
      fig={props.id}
      label={`מבט מהצד על קיר עם פתח ועל מסך שמאחוריו. ${describe(s)}`}
      canvasRef={canvasRef}
      aspect={(X1 - X0) / (2 * Y)}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            <b>{MODE_NAME[s.mode]}</b>
          </span>
          <span>
            רוחב הפתח: <b class="q"><bdi dir="ltr">{fmt(P.open)} cm</bdi></b>
          </span>
          <span>
            רוחב הכתם על המסך: <b class="q"><bdi dir="ltr">{fmt(P.width)} cm</bdi></b>
          </span>
          {s.mode === 'point' && (
            <span>
              מרחק הנורה מהקיר: <b class="q"><bdi dir="ltr">{fmt(-s.src[0])} cm</bdi></b>
            </span>
          )}
          {points.length > 0 && (
            <span>
              מוארות: <b class="q">{litNames.length ? litNames.join(', ') : 'אף נקודה'}</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          {props.pickMode !== false && (
            <div class="group" role="group" aria-label="מאיפה מגיע האור">
              {MODES.map((m) => (
                <Toggle key={m} label={MODE_NAME[m]} on={s.mode === m} onChange={() => set({ mode: m })} />
              ))}
            </div>
          )}
          <Slider label="רוחב הפתח" min={2} max={30} step={1} value={P.open} format={(v) => `${v} ס"מ`} onChange={(v) => set({ gap: clampGap([(s.gap[0] + s.gap[1]) / 2 - v / 2, (s.gap[0] + s.gap[1]) / 2 + v / 2]) })} />
          {s.mode === 'sun' && <Slider label="גובה השמש" min={0} max={45} step={1} value={s.sun} format={(v) => `${v}°`} onChange={(v) => set({ sun: clampSun(v) })} />}
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="קרניים" on={s.rays} onChange={(v) => set({ rays: v }, false)} />
            {points.length > 0 && <Toggle label="קו ישר אל כל נקודה" on={s.sight} onChange={(v) => set({ sight: v }, false)} />}
          </div>
          <p class="hint">
            גררו את {s.mode === 'converging' ? 'נקודת המפגש' : 'הנורה'} ואת הפתח שבקיר. במקלדת: החצים מזיזים{s.mode === 'sun' ? ' את השמש' : ''}, PageUp ו־PageDown מזיזים את הפתח, ו־+ ו־− משנים את רוחבו.
          </p>
        </>
      }
    />
  );
}
