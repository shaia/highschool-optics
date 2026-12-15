/**
 * The pinhole camera (לשכה אפלה) of lesson 1.4, in cross-section. Units are centimetres; the hole is at
 * x = 0 in the front wall of a dark box, the back wall (the screen) at x = b.
 *
 * A candle of height h stands a distance u in front of the hole; the student drags it (left/right changes u,
 * up/down moves it across the axis) and drags the back wall to change the depth b. From the flame tip A and
 * the candle base B the rays through the hole are drawn: through a hole of diameter D each point sends a narrow
 * cone, which lands on the back wall as a spot of size D·(u + b)/u (physics/light-basics pinholeSpot). The
 * image is drawn on the back wall upside down, at the heights the straight rays give (pinholeImageY, and
 * `project` for a hole off the axis), smeared over the spot size and as bright as the hole is wide. A and B
 * are labelled on the candle and A′ and B′ on the image, so the inversion is read in letters, not colour.
 * `two` opens a second hole: two images. `tri` shades the two similar triangles (A–hole–B and A′–hole–B′).
 *
 * Steps drive it with { u, b, D, y, two, tri }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { pinholeImageSize, pinholeSpot, project } from '~/physics/light-basics';
import { holeLightRatio, twoHoleSeparation } from '~/physics/pinhole-shadow';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  'same-size': 'מצאו מצב שבו הדמות בגודל הנר עצמו.',
  sharp: 'הקטינו את החור עד שהדמות חדה. מה קרה לבהירות שלה?',
  'big-hole': 'הגדילו את החור ל־2 ס"מ לפחות. האם הדמות גדלה?',
  two: 'פתחו חור שני. כמה דמויות יש על הדופן האחורית?',
  up: 'הרימו את הנר למעלה. לאן זזה הדמות?',
};

/** world window [cm] */
const X0 = -88;
const X1 = 48;
const YH = 27;
const OX = (X0 + X1) / 2;
/** half height of the box */
const BOX = 22;
/** the two holes, when there are two: this far apart [cm] */
const SEP = 4;

interface State {
  u: number;
  b: number;
  /** hole diameter [cm] */
  D: number;
  /** height of the candle's base [cm] */
  y: number;
  two: boolean;
  tri: boolean;
}

export interface PinholeCameraProps {
  id: string;
  /** candle height including the flame [cm] */
  h?: number;
  u?: number;
  b?: number;
  D?: number;
  y?: number;
  two?: boolean;
  tri?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const fmt = (x: number, d = 1) => {
  if (!Number.isFinite(x)) return '∞';
  const s = Math.abs(x) < 0.005 ? '0' : x.toFixed(d).replace(/\.?0+$/, '');
  return s.replace('-', MINUS);
};
const clampU = (u: number) => clamp(Math.round(u), 10, 80);
const clampB = (b: number) => clamp(Math.round(b), 6, 40);
const clampD = (D: number) => clamp(Math.round(D * 10) / 10, 0.1, 4);

const initial = (p: PinholeCameraProps, h: number): State => ({
  u: clampU(p.u ?? 40),
  b: clampB(p.b ?? 20),
  D: clampD(p.D ?? 0.3),
  y: clamp(Math.round(p.y ?? -h / 2), -24, 24 - h),
  two: p.two ?? false,
  tri: p.tri ?? false,
});

export default function PinholeCamera(props: PinholeCameraProps) {
  const h = props.h ?? 14;
  const clampY = (y: number) => clamp(Math.round(y), -24, 24 - h);
  const [s, setS] = useState<State>(() => initial(props, h));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState<'candle' | 'wall' | null>(null);
  const drag = useRef<{ what: 'candle' | 'wall'; dy: number } | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));
  const start = useRef(initial(props, h));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          u: typeof st.u === 'number' ? clampU(st.u) : prev.u,
          b: typeof st.b === 'number' ? clampB(st.b) : prev.b,
          D: typeof st.D === 'number' ? clampD(st.D) : prev.D,
          y: typeof st.y === 'number' ? clampY(st.y) : prev.y,
          two: typeof st.two === 'boolean' ? st.two : prev.two,
          tri: typeof st.tri === 'boolean' ? st.tri : prev.tri,
        }));
      }),
    [props.id],
  );

  /* ---- physics: the object plane is x = −u; light-basics' `project` puts it at x = 0 */
  const holes = s.two ? [SEP / 2, -SEP / 2] : [0];
  const yA = s.y + h; // flame tip
  const yB = s.y; // candle base
  const img = (y: number, yh: number) => project(y, yh, s.u, s.u + s.b);
  const hp = pinholeImageSize(h, s.u, s.b);
  const spot = pinholeSpot(s.D, s.u, s.b);
  const light = holeLightRatio(s.D, 0.1);
  const sep = twoHoleSeparation(SEP, s.u, s.b);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.u === s.b) mark('same-size');
    if (s.D <= 0.2) mark('sharp');
    if (s.D >= 2) mark('big-hole');
    if (s.two) mark('two');
    if (s.y >= start.current.y + 6) mark('up');
  }, [s, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */
  const viewOf = (v: View): View => ({ ...v, ox: OX, oy: 0, ppm: Math.min(v.w / (X1 - X0), v.h / (2 * YH)) });

  /** the candle: body, wick and flame, from base y0 up by height H (negative H draws it upside down) */
  const candle = (ctx: CanvasRenderingContext2D, p: Palette, S: (x: number, y: number) => Pt, x: number, y0: number, H: number, width: number, alpha = 1) => {
    const body = 0.68 * H;
    const flame = H - body;
    ctx.save();
    ctx.globalAlpha = alpha;
    const [bx0, by0] = S(x - width / 2, y0);
    const [bx1, by1] = S(x + width / 2, y0 + body);
    ctx.fillStyle = p.paper2;
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.rect(Math.min(bx0, bx1), Math.min(by0, by1), Math.abs(bx1 - bx0), Math.abs(by1 - by0));
    ctx.fill();
    ctx.stroke();
    // flame: a teardrop from the top of the body to the tip
    const base = S(x, y0 + body);
    const tip = S(x, y0 + H);
    const fw = Math.abs(bx1 - bx0) * 0.45;
    const mid = S(x, y0 + body + flame * 0.35);
    ctx.fillStyle = p.ray;
    ctx.beginPath();
    ctx.moveTo(base[0], base[1]);
    ctx.quadraticCurveTo(base[0] - fw * 1.4, mid[1], tip[0], tip[1]);
    ctx.quadraticCurveTo(base[0] + fw * 1.4, mid[1], base[0], base[1]);
    ctx.fill();
    ctx.restore();
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (x: number, y: number): Pt => toScreen(V, x, y);

    // the box: inside dark, walls in ink, the hole(s) a gap in the front wall
    const tl = S(0, BOX);
    const br = S(s.b, -BOX);
    ctx.save();
    ctx.fillStyle = withAlpha(p.ink, 0.1);
    ctx.fillRect(tl[0], tl[1], br[0] - tl[0], br[1] - tl[1]);
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tl[0], tl[1]);
    ctx.lineTo(br[0], tl[1]);
    ctx.moveTo(tl[0], br[1]);
    ctx.lineTo(br[0], br[1]);
    // front wall with gaps
    const gaps = holes.map((yh) => [yh - s.D / 2, yh + s.D / 2] as const).sort((x, y) => x[0] - y[0]);
    let yFrom = -BOX;
    for (const [g0, g1] of gaps) {
      ctx.moveTo(...S(0, yFrom));
      ctx.lineTo(...S(0, g0));
      yFrom = g1;
    }
    ctx.moveTo(...S(0, yFrom));
    ctx.lineTo(...S(0, BOX));
    ctx.stroke();
    // the back wall: a screen
    ctx.strokeStyle = focused === 'wall' ? p.accent : p.ink;
    ctx.lineWidth = focused === 'wall' ? 5 : 3;
    ctx.beginPath();
    ctx.moveTo(br[0], tl[1]);
    ctx.lineTo(br[0], br[1]);
    ctx.stroke();
    ctx.restore();

    // rays from A and B through each hole: a narrow cone per hole
    const cone = (y: number, yh: number, color: string) => {
      const P = S(-s.u, y);
      const e0 = yh - s.D / 2;
      const e1 = yh + s.D / 2;
      const w0 = project(y, e0, s.u, s.u + s.b);
      const w1 = project(y, e1, s.u, s.u + s.b);
      ctx.save();
      ctx.fillStyle = withAlpha(color, 0.18);
      ctx.beginPath();
      ctx.moveTo(P[0], P[1]);
      ctx.lineTo(...S(0, e0));
      ctx.lineTo(...S(s.b, w0));
      ctx.lineTo(...S(s.b, w1));
      ctx.lineTo(...S(0, e1));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ray(ctx, P, S(s.b, img(y, yh)), { color, every: 110, width: 2 });
    };
    for (const yh of holes) {
      cone(yA, yh, p.ray);
      cone(yB, yh, p.rayRefl);
    }

    // similar triangles
    if (s.tri) {
      const O = S(0, holes[0]);
      ctx.save();
      ctx.fillStyle = withAlpha(p.accent, 0.16);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      for (const tri of [
        [S(-s.u, yA), S(-s.u, yB)],
        [S(s.b, img(yA, holes[0])), S(s.b, img(yB, holes[0]))],
      ]) {
        ctx.beginPath();
        ctx.moveTo(O[0], O[1]);
        ctx.lineTo(tri[0][0], tri[0][1]);
        ctx.lineTo(tri[1][0], tri[1][1]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // the axis through the hole, perpendicular to candle and wall
      ctx.strokeStyle = withAlpha(p.ink2, 0.8);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(...S(-s.u, holes[0]));
      ctx.lineTo(...S(s.b, holes[0]));
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'h', S(-s.u, 0)[0] - 18, S(0, (yA + yB) / 2)[1], { color: p.accent, size: 14, weight: 700, italic: true }, false);
      label(ctx, p, "h'", S(s.b, 0)[0] + 16, S(0, (img(yA, holes[0]) + img(yB, holes[0])) / 2)[1], { color: p.accent, size: 14, weight: 700, italic: true }, false);
    }

    // the candle
    candle(ctx, p, S, -s.u, s.y, h, 3.2);
    if (focused === 'candle') {
      const a = S(-s.u - 3, s.y + h + 1);
      const b = S(-s.u + 3, s.y - 1);
      ctx.save();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      ctx.restore();
    }

    // the image(s): an upside-down candle on the back wall, smeared over the spot size, brightness ∝ hole area
    const bright = clamp(0.3 + 0.7 * Math.sqrt(Math.min(1, light / 100)), 0.3, 1);
    const K = 9;
    const scale = s.b / s.u;
    for (const yh of holes) {
      const yBi = img(yB, yh);
      ctx.save();
      // stay on the wall's inner face
      const c0 = S(s.b - 2.2, BOX);
      const c1 = S(s.b, -BOX);
      ctx.beginPath();
      ctx.rect(c0[0], c0[1], c1[0] - c0[0], c1[1] - c0[1]);
      ctx.clip();
      for (let k = 0; k < K; k++) {
        const off = (k / (K - 1) - 0.5) * spot;
        candle(ctx, p, S, s.b - 1.1, yBi + off, -h * scale, Math.max(1.2, 3.2 * scale), (bright * 2.2) / K);
      }
      ctx.restore();
      const Ai = S(s.b, img(yA, yh));
      const Bi = S(s.b, yBi);
      // keep the letters below the reset and fullscreen buttons in the top-right corner
      label(ctx, p, 'A′', Ai[0] + 14, Math.max(Ai[1], 44), { color: p.ink, size: 13, weight: 700 }, false);
      label(ctx, p, 'B′', Bi[0] + 14, Math.max(Bi[1], 44), { color: p.ink, size: 13, weight: 700 }, false);
    }
    const Ao = S(-s.u, yA);
    const Bo = S(-s.u, yB);
    label(ctx, p, 'A', Ao[0] - 14, Ao[1], { color: p.ink, size: 13, weight: 700 }, false);
    label(ctx, p, 'B', Bo[0] - 14, Bo[1], { color: p.ink, size: 13, weight: 700 }, false);

    // dimension lines u and b, along the bottom
    const dim = (x0: number, x1: number, text: string) => {
      const y = -YH + 2.5;
      const A = S(x0, y);
      const B = S(x1, y);
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(A[0], A[1]);
      ctx.lineTo(B[0], B[1]);
      ctx.moveTo(A[0], A[1] - 5);
      ctx.lineTo(A[0], A[1] + 5);
      ctx.moveTo(B[0], B[1] - 5);
      ctx.lineTo(B[0], B[1] + 5);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, text, (A[0] + B[0]) / 2, A[1] - 9, { color: p.ink2, size: 13, weight: 700, italic: true }, false);
    };
    dim(-s.u, 0, 'u');
    dim(0, s.b, 'b');
    // above the box: the hole's name to its left, the box's name to its right (the dimension lines own the bottom)
    label(ctx, p, 'לשכה אפלה', S(0, 0)[0] + 8, S(0, BOX + 2.4)[1], { color: p.ink2, size: 12, weight: 700, align: 'left' });
    label(ctx, p, s.two ? 'שני חורים' : 'חור', S(0, 0)[0] - 8, S(0, BOX + 2.4)[1], { color: p.ink2, size: 12, weight: 700, align: 'right' });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * YH, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) => {
    const H = pinholeImageSize(h, st.u, st.b);
    const sp = pinholeSpot(st.D, st.u, st.b);
    return `הנר ${st.u} ס"מ לפני החור, עומק הקופסה ${st.b} ס"מ, קוטר החור ${fmt(st.D)} ס"מ. על הדופן האחורית ${st.two ? 'שתי דמויות הפוכות' : 'דמות הפוכה'} בגובה ${fmt(H)} ס"מ, וכל נקודה של הנר נמרחת על כתם של ${fmt(sp)} ס"מ.`;
  };

  const set = (patch: Partial<State>, say = true) => {
    const next = { ...s, ...patch };
    setS(next);
    if (say) setLive(describe(next));
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const V = viewOf(v);
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const w = toWorld(V, sx, sy);
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (phase === 'down') {
      const wall = toScreen(V, s.b, clamp(w[1], -BOX, BOX));
      const dWall = Math.hypot(wall[0] - sx, wall[1] - sy);
      const cnd = toScreen(V, -s.u, clamp(w[1], s.y, s.y + h));
      const dCandle = Math.hypot(cnd[0] - sx, cnd[1] - sy);
      if (Math.min(dWall, dCandle) > 50) return;
      drag.current = dWall < dCandle ? { what: 'wall', dy: 0 } : { what: 'candle', dy: w[1] - s.y };
      setFocused(drag.current.what);
      c.setPointerCapture(e.pointerId);
    }
    const d = drag.current;
    if (!d) return;
    if (d.what === 'wall') setS((prev) => ({ ...prev, b: clampB(w[0]) }));
    else setS((prev) => ({ ...prev, u: clampU(-w[0]), y: clampY(w[1] - d.dy) }));
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowLeft') set({ u: clampU(s.u + step) });
    else if (e.key === 'ArrowRight') set({ u: clampU(s.u - step) });
    else if (e.key === 'ArrowUp') set({ y: clampY(s.y + step) });
    else if (e.key === 'ArrowDown') set({ y: clampY(s.y - step) });
    else if (e.key === 'PageUp') {
      set({ b: clampB(s.b + step) });
      setFocused('wall');
      e.preventDefault();
      return;
    } else if (e.key === 'PageDown') {
      set({ b: clampB(s.b - step) });
      setFocused('wall');
      e.preventDefault();
      return;
    } else return;
    setFocused('candle');
    e.preventDefault();
  };

  const reset = () => {
    setS(initial(props, h));
    setFocused(null);
    setLive('האיור אופס.');
  };

  return (
    <SimShell
      fig={props.id}
      label={`לשכה אפלה במבט מהצד: נר בגובה ${h} ס"מ מול ${s.two ? 'שני חורים' : 'חור'} בדופן הקדמית של קופסה חשוכה. ${describe(s)} הקרניים מקצה הלהבה A ומבסיס הנר B עוברות בחור בקו ישר ומצטלבות בו, ולכן A′ למטה ו־B′ למעלה.`}
      canvasRef={canvasRef}
      aspect={(X1 - X0) / (2 * YH)}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={reset}
      readout={
        <>
          <span>
            <b class="q">
              <bdi dir="ltr">u = {s.u}</bdi> ס"מ
            </b>
          </span>
          <span>
            <b class="q">
              <bdi dir="ltr">b = {s.b}</bdi> ס"מ
            </b>
          </span>
          <span>
            <b class="q">
              <bdi dir="ltr">h = {h}</bdi> ס"מ
            </b>
          </span>
          <span>
            גובה הדמות: <b class="q"><bdi dir="ltr">h' = {fmt(hp, 2)}</bdi> ס"מ</b>, הפוכה
          </span>
          <span>
            הכתם של כל נקודה: <b class="q">{fmt(spot, 2)} ס"מ</b>
          </span>
          <span>
            האור שנכנס: <b class="q">פי {fmt(light, 0)}</b> מחור של 1 מ"מ
          </span>
          {s.two && (
            <span>
              המרחק בין שתי הדמויות: <b class="q">{fmt(sep, 2)} ס"מ</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <Slider label="מרחק הנר מהחור u" min={10} max={80} step={1} value={s.u} format={(v) => `${v} ס"מ`} onChange={(v) => set({ u: clampU(v) })} />
          <Slider label="עומק הקופסה b" min={6} max={40} step={1} value={s.b} format={(v) => `${v} ס"מ`} onChange={(v) => set({ b: clampB(v) })} />
          <Slider label="קוטר החור" min={0.1} max={4} step={0.1} value={s.D} format={(v) => `${fmt(v)} ס"מ`} onChange={(v) => set({ D: clampD(v) })} />
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="חור שני" on={s.two} onChange={(v) => set({ two: v })} />
            <Toggle label="משולשים דומים" on={s.tri} onChange={(v) => set({ tri: v }, false)} />
          </div>
          <p class="hint">גררו את הנר (קדימה, אחורה, למעלה ולמטה) ואת הדופן האחורית. במקלדת: החצים מזיזים את הנר, PageUp ו־PageDown משנים את עומק הקופסה.</p>
        </>
      }
    />
  );
}
