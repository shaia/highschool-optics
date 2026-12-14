/**
 * The arbitrary-ray builder of lesson 4.5, in two modes. Units are centimetres; the lens is at x = 0.
 *
 * `ray`: one ray that is neither parallel to the axis, nor through a focal point, nor through the centre.
 * The student drags its start A (on the left) and the point H where it meets the lens. Layers, each a
 * step of the construction: the helper ray through the centre parallel to it (`helper`), the focal
 * plane and its point Q (`plane`), the refracted ray (`out`), and the tempting wrong answer, "through F′"
 * (`guess`). For a diverging lens Q is in the front focal plane and the refracted ray's backward
 * extension passes through it. Physics: physics/viewing construct, physics/lens traceThinLens.
 *
 * `fan`: a point source P sends a fan of arbitrary rays; all of them (or their extensions) meet at one
 * point, the image of P (physics/lens imagePoint, crossing). P is dragged or moved with the arrow keys.
 *
 * Steps drive it with { converging, f, a, hit, helper, plane, out, guess } (ray) or { converging, f, p } (fan),
 * where a = [x, y] of A, hit = the height of H, p = [x, y] of P.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imagePoint, outAt, focalPoints, traceThinLens, type ThinLens } from '~/physics/lens';
import { axisCrossing, construct } from '~/physics/viewing';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { axisMark, extension, lensGlyph, opticalAxis, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  parallel: 'כוונו את הקרן כך שתצא מהעדשה מקבילה לציר. דרך איזו נקודה עברה הקרן לפני העדשה?',
  centre: 'כוונו את הקרן כך שתעבור במרכז העדשה. מה קרה לקרן העזר?',
  rising: 'כוונו את הקרן כך שתעלה כלפי מעלה לפני העדשה. היכן נמצאת עכשיו הנקודה Q?',
  diverging: 'החליפו לעדשה מפזרת. באיזה צד של העדשה נמצאת עכשיו Q?',
  inside: 'גררו את הנקודה P אל בין המוקד לעדשה. מה קרה לקרניים היוצאות?',
  far: 'הרחיקו את P מהעדשה. לאן זזה הדמות?',
};

/** world window [cm]: x from X0 to X1, y within ±Y */
const X0 = -46;
const X1 = 56;
const Y = 26;
const OX = (X0 + X1) / 2;
const HALF = 22; // drawn half-height of the lens; the construction ignores the aperture

interface State {
  converging: boolean;
  /** |f| [cm] */
  f: number;
  /** the start of the ray (ray mode) */
  a: Vec2;
  /** the height where the ray meets the lens (ray mode) */
  hit: number;
  helper: boolean;
  plane: boolean;
  out: boolean;
  guess: boolean;
  /** the point source (fan mode) */
  p: Vec2;
}

export interface AnyRayProps {
  id: string;
  mode?: 'ray' | 'fan';
  converging?: boolean;
  f?: number;
  a?: [number, number];
  hit?: number;
  helper?: boolean;
  plane?: boolean;
  out?: boolean;
  guess?: boolean;
  p?: [number, number];
  /** let the student switch the lens type and f (default true) */
  pickLens?: boolean;
  tasks?: string[];
}

const initial = (p: AnyRayProps): State => ({
  converging: p.converging ?? true,
  f: p.f ?? 15,
  a: p.a ?? [-40, 12],
  hit: p.hit ?? 6,
  helper: p.helper ?? true,
  plane: p.plane ?? true,
  out: p.out ?? true,
  guess: p.guess ?? false,
  p: p.p ?? [-32, 6],
});

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r1 = (x: number) => Math.round(x * 2) / 2;
const clampA = (a: Vec2): Vec2 => [clamp(r1(a[0]), X0 + 2, -4), clamp(r1(a[1]), -Y + 2, Y - 2)];
const clampP = (a: Vec2): Vec2 => [clamp(r1(a[0]), X0 + 2, -2), clamp(r1(a[1]), -14, 14)];
const clampHit = (y: number) => clamp(r1(y), -HALF + 1, HALF - 1);
const fmt = (x: number, d = 1) => (Math.abs(x) < 0.05 ? '0' : x.toFixed(d).replace(/\.0$/, '').replace('-', MINUS));
const isVec = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number');

export default function AnyRay(props: AnyRayProps) {
  const mode = props.mode ?? 'ray';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState<'a' | 'hit' | 'p' | null>(null);
  const drag = useRef<'a' | 'hit' | 'p' | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          converging: typeof st.converging === 'boolean' ? st.converging : prev.converging,
          f: typeof st.f === 'number' ? st.f : prev.f,
          a: isVec(st.a) ? clampA(st.a) : prev.a,
          hit: typeof st.hit === 'number' ? clampHit(st.hit) : prev.hit,
          helper: typeof st.helper === 'boolean' ? st.helper : prev.helper,
          plane: typeof st.plane === 'boolean' ? st.plane : prev.plane,
          out: typeof st.out === 'boolean' ? st.out : prev.out,
          guess: typeof st.guess === 'boolean' ? st.guess : prev.guess,
          p: isVec(st.p) ? clampP(st.p) : prev.p,
        }));
      }),
    [props.id],
  );

  /* ---- physics */
  const fs = s.converging ? s.f : -s.f;
  const lens: ThinLens = { x: 0, f: fs, half: Infinity };
  const slope = (s.hit - s.a[1]) / (0 - s.a[0]);
  const c = construct(lens, s.a, slope);
  const cross = axisCrossing(c.ray);
  const { F, F2 } = focalPoints(lens);
  const img = imagePoint(lens, s.p);
  const imgReal = img[0] > 0;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (mode === 'ray') {
      if (Math.abs(c.ray.slopeOut) < 0.012 && Math.abs(s.hit) > 1) mark('parallel');
      if (Math.abs(s.hit) < 0.25) mark('centre');
      if (slope > 0.05) mark('rising');
      if (!s.converging) mark('diverging');
    } else {
      if (s.converging && -s.p[0] < s.f) mark('inside');
      if (s.converging && -s.p[0] > 2.5 * s.f) mark('far');
    }
  }, [s, mode, props.id, props.tasks, c.ray.slopeOut, slope]);

  const viewOf = (view: View): View => ({ ...view, ox: OX, oy: 0, ppm: Math.min(view.w / (X1 - X0), view.h / (2 * Y)) });

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const L = S([0, 0]);
    const xl = S([X0, 0])[0];
    const xr = S([X1, 0])[0];
    opticalAxis(ctx, p, L[1], 0, view.w);

    // the focal planes, faint, and the one the construction uses, marked
    const plane = (x: number, strong: boolean) => {
      const a = S([x, Y]);
      const b = S([x, -Y]);
      ctx.save();
      ctx.strokeStyle = strong ? withAlpha(p.accent, 0.8) : withAlpha(p.ink3, 0.5);
      ctx.lineWidth = strong ? 1.5 : 1;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.restore();
    };
    if (mode === 'ray' && s.plane) {
      plane(c.Q[0], true);
      const top = S([c.Q[0], Y - 1.5]);
      label(ctx, p, 'מישור המוקד', top[0] + (c.Q[0] > 0 ? 6 : -6), top[1] + 4, { color: p.accent, size: 12, align: c.Q[0] > 0 ? 'left' : 'right', weight: 700 });
    }

    lensGlyph(ctx, p, L[0], S([0, HALF])[1], S([0, -HALF])[1], s.converging, { focused: focused === 'hit' });
    axisMark(ctx, p, S(F)[0], L[1], 'F');
    axisMark(ctx, p, S(F2)[0], L[1], 'F′');
    for (const x of [-2 * fs, 2 * fs]) {
      if (x > X0 && x < X1) axisMark(ctx, p, S([x, 0])[0], L[1], x < 0 ? '2F' : '2F′', p.ink3);
    }

    if (mode === 'ray') drawRay(ctx, p, S);
    else drawFan(ctx, p, S, xl, xr);
  };

  const drawRay = (ctx: CanvasRenderingContext2D, p: FrameInfo['palette'], S: (q: Vec2) => Pt) => {
    const A = S(s.a);
    const H = S(c.ray.hit);
    const Q = S(c.Q);
    // the incident ray
    ray(ctx, A, H, { color: p.ray, every: 80 });
    // the tempting wrong path: through F′ (drawn dashed, crossed out in words)
    if (s.guess) {
      // the line through H and the focal point at x = f: after a converging lens, or as the extension of a diverging one
      const far: Vec2 = [X1, c.ray.hit[1] + ((0 - c.ray.hit[1]) / fs) * X1];
      ctx.save();
      ctx.strokeStyle = withAlpha(p.neg, 0.75);
      ctx.lineWidth = 2;
      ctx.setLineDash([9, 6]);
      ctx.beginPath();
      const e = S(far);
      ctx.moveTo(H[0], H[1]);
      ctx.lineTo(e[0], e[1]);
      if (!s.converging) {
        const f0 = S([fs, 0]);
        ctx.moveTo(H[0], H[1]);
        ctx.lineTo(f0[0], f0[1]);
      }
      ctx.stroke();
      ctx.restore();
      const m = S([X1 - 12, far[1] + (far[1] > 0 ? 2.5 : -2.5)]);
      label(ctx, p, '✗ ניחוש שגוי', m[0], clamp(m[1], 60, 100000), { color: p.neg, size: 13, weight: 700 });
    }
    // the helper ray through the centre, parallel to the given ray
    if (s.helper) {
      const h0: Vec2 = [X0, slope * X0];
      const h1: Vec2 = [X1, slope * X1];
      ctx.save();
      ctx.strokeStyle = withAlpha(p.accent, 0.85);
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      const a = S(h0);
      const b = S(h1);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.restore();
      const t = S([X0 + 6, slope * (X0 + 6) + 2.2]);
      label(ctx, p, 'קרן עזר', t[0], t[1], { color: p.accent, size: 12, weight: 700 });
    }
    // the refracted ray: through Q (converging) or away from Q (diverging, with the dotted extension back to Q)
    if (s.out) {
      const end = outAt(c.ray, X1);
      ray(ctx, H, S(end), { color: p.rayTrans, every: 80 });
      if (c.onExtension) extension(ctx, H, Q, p.rayTrans);
      if (Number.isFinite(cross) && cross > 0 && cross < X1 && s.converging) {
        const X = S([cross, 0]);
        ctx.save();
        ctx.strokeStyle = p.rayTrans;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(X[0], X[1], 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    if (s.plane && (s.helper || s.out)) {
      ctx.save();
      ctx.fillStyle = p.accent;
      ctx.beginPath();
      ctx.arc(Q[0], Q[1], 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      label(ctx, p, 'Q', Q[0] + (c.Q[0] > 0 ? 14 : -14), Q[1] - 12, { color: p.accent, size: 14, weight: 800 }, false);
    }
    // handles: A (start) and H (on the lens)
    const handle = (q: Pt, on: boolean, text: string, dx: number) => {
      ctx.save();
      ctx.fillStyle = p.paper;
      ctx.strokeStyle = on ? p.accent : p.ink;
      ctx.lineWidth = on ? 3 : 2;
      ctx.beginPath();
      ctx.arc(q[0], q[1], 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      label(ctx, p, text, q[0] + dx, q[1] - 14, { color: p.ink, size: 13, weight: 700 }, false);
    };
    handle(A, focused === 'a', 'A', 0);
    handle(H, focused === 'hit', 'H', -14);
  };

  const drawFan = (ctx: CanvasRenderingContext2D, p: FrameInfo['palette'], S: (q: Vec2) => Pt, xl: number, xr: number) => {
    const P = S(s.p);
    const fanLens: ThinLens = { x: 0, f: fs, half: HALF - 2 };
    const hits = [-16, -11, -6, -1.5, 3, 8, 13, 17];
    for (const yh of hits) {
      const r = traceThinLens(fanLens, s.p, (yh - s.p[1]) / -s.p[0]);
      const H = S(r.hit);
      ray(ctx, P, H, { color: p.ray, width: 1.8, every: 0 });
      const end = outAt(r, X1);
      ray(ctx, H, S(end), { color: p.rayTrans, width: 1.8, every: 110 });
      if (!imgReal && Number.isFinite(img[0])) extension(ctx, H, S(outAt(r, Math.max(img[0], X0))), p.rayTrans);
    }
    ctx.save();
    ctx.fillStyle = p.ink;
    ctx.strokeStyle = focused === 'p' ? p.accent : p.ink;
    ctx.lineWidth = focused === 'p' ? 3 : 1;
    ctx.beginPath();
    ctx.arc(P[0], P[1], 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'P', P[0] - 4, P[1] - 15, { color: p.ink, size: 14, weight: 800 }, false);
    if (Number.isFinite(img[0])) {
      const I = S(img);
      if (I[0] > xl - 20 && I[0] < xr + 20 && Math.abs(img[1]) < Y) {
        ctx.save();
        ctx.strokeStyle = p.accent;
        ctx.fillStyle = imgReal ? p.accent : p.paper;
        ctx.lineWidth = 2.2;
        if (!imgReal) ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(I[0], I[1], 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        label(ctx, p, imgReal ? 'P′ (ממשית)' : 'P′ (מדומה)', I[0], I[1] + (img[1] > 0 ? -18 : 18), { color: p.accent, size: 13, weight: 700 });
      }
    } else {
      label(ctx, p, 'הקרניים יוצאות מקבילות: אין דמות', S([20, 0])[0], S([0, -Y + 3])[1], { color: p.ink2, size: 13, weight: 700 });
    }
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * Y, animate: false });
  useEffect(invalidate, [s, focused, mode]);

  const describe = (st: State) => {
    if (mode === 'fan') {
      const im = imagePoint({ x: 0, f: st.converging ? st.f : -st.f, half: Infinity }, st.p);
      if (!Number.isFinite(im[0])) return 'הנקודה P במישור המוקד: הקרניים יוצאות מקבילות זו לזו.';
      return `הנקודה P במרחק ${fmt(-st.p[0])} ס"מ לפני העדשה. כל הקרניים ${im[0] > 0 ? 'נפגשות' : 'נראות כאילו יוצאות'} בנקודה אחת, ${fmt(Math.abs(im[0]))} ס"מ ${im[0] > 0 ? 'אחרי' : 'לפני'} העדשה.`;
    }
    return `הקרן פוגעת בעדשה בגובה ${fmt(st.hit)} ס"מ. ${c.onExtension ? 'ההמשך לאחור של הקרן השבורה עובר' : 'הקרן השבורה עוברת'} דרך Q, בגובה ${fmt(c.Q[1])} ס"מ במישור המוקד.`;
  };

  const pick = (e: PointerEvent): [Vec2, Pt] | null => {
    const v = viewRef.current;
    if (!v) return null;
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const V = viewOf(v);
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    return [toWorld(V, sx, sy) as Vec2, [sx, sy]];
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const got = pick(e);
    const v = viewRef.current;
    if (!got || !v) return;
    const [w, scr] = got;
    const V = viewOf(v);
    if (phase === 'down') {
      if (mode === 'fan') drag.current = 'p';
      else {
        const dA = Math.hypot(...(toScreen(V, s.a[0], s.a[1]).map((q, i) => q - scr[i]) as [number, number]));
        const dH = Math.hypot(...(toScreen(V, 0, s.hit).map((q, i) => q - scr[i]) as [number, number]));
        drag.current = dH < dA ? 'hit' : 'a';
      }
      setFocused(drag.current);
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    const which = drag.current;
    if (!which) return;
    if (which === 'p') setS((prev) => ({ ...prev, p: clampP(w) }));
    else if (which === 'a') setS((prev) => ({ ...prev, a: clampA(w) }));
    else setS((prev) => ({ ...prev, hit: clampHit(w[1]) }));
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 2 : 0.5;
    let next: State | null = null;
    if (mode === 'fan') {
      const d: Record<string, Vec2> = { ArrowUp: [0, step], ArrowDown: [0, -step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
      if (d[e.key]) next = { ...s, p: clampP([s.p[0] + d[e.key][0], s.p[1] + d[e.key][1]]) };
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      next = { ...s, hit: clampHit(s.hit + (e.key === 'ArrowUp' ? step : -step)) };
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      // left/right raise and lower the start A: together with up/down they set any direction
      next = { ...s, a: clampA([s.a[0], s.a[1] + (e.key === 'ArrowLeft' ? step : -step)]) };
    }
    if (!next) return;
    e.preventDefault();
    setS(next);
    setLive(describe(next));
  };

  const lensControls = props.pickLens !== false && (
    <>
      <div class="group" role="group" aria-label="סוג העדשה">
        <Toggle label="עדשה מרכזת" on={s.converging} onChange={() => setS({ ...s, converging: true })} />
        <Toggle label="עדשה מפזרת" on={!s.converging} onChange={() => setS({ ...s, converging: false })} />
      </div>
      <Slider label="רוחק המוקד |f|" min={8} max={25} step={1} value={s.f} format={(v) => `${v} ס"מ`} onChange={(v) => setS({ ...s, f: v })} />
    </>
  );

  if (mode === 'fan') {
    const u = -s.p[0];
    return (
      <SimShell
        fig={props.id}
        label={`עדשה ${s.converging ? 'מרכזת' : 'מפזרת'} שרוחק המוקד שלה ${s.f} ס"מ. מנקודה P יוצאות שמונה קרניים שפוגעות בעדשה בגבהים שונים. ${describe(s)}`}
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
              מרחק P מהעדשה: <b class="q">{fmt(u)} ס"מ</b>
            </span>
            <span>
              הדמות P′:{' '}
              <b class="q">
                {Number.isFinite(img[0]) ? `${fmt(Math.abs(img[0]))} ס"מ ${imgReal ? 'אחרי העדשה (ממשית)' : 'לפני העדשה (מדומה)'}` : 'אין: הקרניים מקבילות'}
              </b>
            </span>
            <span>
              <b class="q">f = {fmt(fs)} ס"מ</b>
            </span>
          </>
        }
        controls={
          <>
            {lensControls}
            <p class="hint">גררו את P, או בחרו את האיור והזיזו אותה בחצים.</p>
          </>
        }
      />
    );
  }

  const deg = (m: number) => (Math.atan(m) * 180) / Math.PI;
  return (
    <SimShell
      fig={props.id}
      label={`עדשה ${s.converging ? 'מרכזת' : 'מפזרת'} שרוחק המוקד שלה ${s.f} ס"מ, וקרן כלשהי שיוצאת מהנקודה A. ${describe(s)}`}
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
            הקרן פוגעת בעדשה בגובה <b class="q">{fmt(s.hit)} ס"מ</b>
          </span>
          <span>
            זווית הקרן עם הציר: <b class="q">{fmt(deg(slope))}°</b>
          </span>
          <span>
            Q: <b class="q">({fmt(c.Q[0])}, {fmt(c.Q[1])}) ס"מ</b>
          </span>
          <span>
            {s.converging ? 'הקרן השבורה חוצה את הציר ב־' : 'ההמשך לאחור חוצה את הציר ב־'}
            <b class="q">{Number.isFinite(cross) ? `x = ${fmt(cross)} ס"מ` : 'אף פעם: היא מקבילה לציר'}</b>
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="שלבי הבנייה">
            <Toggle label="קרן עזר" on={s.helper} onChange={(v) => setS({ ...s, helper: v })} />
            <Toggle label="מישור המוקד ו־Q" on={s.plane} onChange={(v) => setS({ ...s, plane: v })} />
            <Toggle label="הקרן השבורה" on={s.out} onChange={(v) => setS({ ...s, out: v })} />
            <Toggle label='הניחוש "דרך F′"' on={s.guess} onChange={(v) => setS({ ...s, guess: v })} />
          </div>
          {lensControls}
          <p class="hint">גררו את A או את H. במקלדת: חצים למעלה ולמטה מזיזים את H, חצים ימינה ושמאלה מזיזים את A.</p>
        </>
      }
    />
  );
}
