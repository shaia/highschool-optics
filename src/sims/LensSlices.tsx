/**
 * The lens as a stack of prisms (lesson 5.1). A glass lens is cut into horizontal slices whose faces are
 * chords of the real faces (physics/lens-intro slices, lensPoly with few segments): the middle slice is a
 * parallel slab, every other slice a small prism whose apex angle grows with its distance from the axis.
 * One ray crosses each slice through its middle, traced with traceRay through the faceted glass.
 *
 * In a converging lens every prism has its apex away from the axis, so it turns its ray toward the axis
 * (toward its base, as in lesson 4.5), and the turn grows about in proportion to the height: the rays meet
 * near one point. With more slices the faces approach the real curved ones. In a diverging lens the
 * apexes point at the axis and the rays fan out.
 *
 * The student picks a slice (click, or ↑ ↓) to see its apex angle and the turn of its ray, and changes the
 * number of slices (← →). Steps drive it with { slices, shape, sel } (sel counts from the top, 0-based).
 */

import { useEffect, useState } from 'preact/hooks';
import { lensPoly, slices as cut, traceBeam, type GlassLensSpec } from '~/physics/lens-intro';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo } from './core/canvas';
import { withAlpha } from './core/ink';
import { axisMark, extension, indexTint, medium, opticalAxis, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const TASK_LABEL: Record<string, string> = {
  middle: 'בחרו את הפרוסה האמצעית. איזו צורה יש לה, ומה קורה לקרן שעוברת בה?',
  edge: 'בחרו את הפרוסה העליונה. איפה הראש של המנסרה הזאת, ולאן היא מסובבת את הקרן?',
  many: 'הגדילו את מספר הפרוסות ל־15 לפחות. מה קורה לנקודות שבהן הקרניים חוצות את הציר?',
  concave: 'עברו לעדשה דקה במרכז. לאן פונים עכשיו ראשי המנסרות?',
};

/** the slice counts the slider steps through; the last one is the smooth lens */
const COUNTS = [3, 5, 7, 9, 15, 121];
const A = 6;
const R = 20;
const N_GLASS = 1.5;
const X0 = -16;
const X1 = 30;
const Y = 11.5;

type Shape = 'biconvex' | 'biconcave';

interface State {
  count: number;
  shape: Shape;
  sel: number;
}

export interface LensSlicesProps {
  id: string;
  slices?: number;
  shape?: Shape;
  sel?: number;
  tasks?: string[];
}

const nearestCount = (c: number) => COUNTS.reduce((best, x) => (Math.abs(x - c) < Math.abs(best - c) ? x : best), COUNTS[0]);
const initial = (p: LensSlicesProps): State => ({ count: nearestCount(p.slices ?? 5), shape: p.shape ?? 'biconvex', sel: p.sel ?? 0 });
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0$/, '');
const deg = (r: number) => (r * 180) / Math.PI;

export default function LensSlices(props: LensSlicesProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => {
          const count = typeof st.slices === 'number' ? nearestCount(st.slices) : prev.count;
          const sel = typeof st.sel === 'number' ? st.sel : prev.sel;
          return {
            count,
            shape: st.shape === 'biconvex' || st.shape === 'biconcave' ? st.shape : prev.shape,
            sel: Math.max(0, Math.min(count - 1, sel)),
          };
        });
      }),
    [props.id],
  );

  /* ---- the physics */
  const spec: GlassLensSpec = { shape: s.shape, R, a: A, tMin: 0.2 };
  const smooth = s.count >= 100;
  const parts = cut(spec, s.count);
  const sel = Math.max(0, Math.min(parts.length - 1, s.sel));
  const scene = { bodies: [{ poly: lensPoly(spec, s.count), n: N_GLASS }], ambient: 1 };
  // one ray per slice through its middle (with the smooth lens, a ray every 1.2 cm of height and the chosen one)
  const heights = smooth ? [-5, -3.8, -2.6, -1.4, 1.4, 2.6, 3.8, 5].map((y) => y + 0.0013) : parts.map((q) => (q.y0 + q.y1) / 2);
  // on the smooth lens the chosen ray stays within 5 cm of the axis: nearer the rim a ray in a diverging lens
  // climbs out through the lens's edge instead of its back face
  const midY = (parts[sel].y0 + parts[sel].y1) / 2;
  const selY = smooth ? Math.max(-5, Math.min(5, midY)) + 0.0013 : midY;
  const beam = traceBeam(scene, heights, X0 - 2, 80);
  const probe = traceBeam(scene, [selY], X0 - 2, 80)[0];
  const crosses = beam.map((b) => b.crossX).filter((x): x is number => x !== null);
  const spread = crosses.length ? [Math.min(...crosses), Math.max(...crosses)] : null;
  const middle = Math.abs(parts[sel].apex) < 1e-9;
  const isTop = sel === 0;

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (middle && !smooth) mark('middle');
    if (isTop && !smooth) mark('edge');
    if (s.count >= 15) mark('many');
    if (s.shape === 'biconcave') mark('concave');
  }, [s, props.id, props.tasks, middle, isTop, smooth]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const k = Math.min(w / (X1 - X0), h / (2 * Y));
    const offX = (w - (X1 - X0) * k) / 2;
    const S = (q: Vec2 | readonly [number, number]): Pt => [offX + (q[0] - X0) * k, h / 2 - q[1] * k];
    const axisY = S([0, 0])[1];
    opticalAxis(ctx, p, axisY, 0, w);

    // the glass, then the cuts between the slices
    medium(ctx, lensPoly(spec, s.count).map(S), indexTint(p.glassFill, N_GLASS), p.ink2);
    if (!smooth) {
      ctx.save();
      ctx.strokeStyle = withAlpha(p.ink2, 0.7);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      for (const q of parts.slice(1)) {
        const [l, r] = [q.poly[0], q.poly[3]];
        const a = S([l[0] - 0.6, l[1]]);
        const b = S([r[0] + 0.6, r[1]]);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
      ctx.restore();
      // the chosen slice, its faces continued toward its apex
      const q = parts[sel];
      ctx.save();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = focused ? 3 : 2.2;
      ctx.beginPath();
      q.poly.forEach((pt, i) => {
        const sp = S(pt);
        if (i === 0) ctx.moveTo(sp[0], sp[1]);
        else ctx.lineTo(sp[0], sp[1]);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
      if (q.apexSide !== 0) {
        const reach = 4.5;
        for (const [a, b] of [
          [q.poly[1], q.poly[0]],
          [q.poly[2], q.poly[3]],
        ] as const) {
          const dir = q.apexSide; // continue upward (+1) or downward (−1)
          const [from, to] = dir > 0 ? [a, b] : [b, a];
          const dx = to[0] - from[0];
          const dy = to[1] - from[1];
          const L = Math.hypot(dx, dy);
          extension(ctx, S(to), S([to[0] + (dx / L) * reach, to[1] + (dy / L) * reach]), p.accent);
        }
        const tip = q.apexSide > 0 ? q.y0 : q.y1;
        label(ctx, p, `A = ${fmt(deg(q.apex))}°`, S([0, tip])[0] + 52, S([0, tip + q.apexSide * 2.6])[1], { color: p.accent, size: 13, weight: 700 }, false);
      } else {
        label(ctx, p, 'לוח מקביל', S([0, 0])[0] + 58, S([0, q.y0 + 0.8])[1], { color: p.accent, size: 12, weight: 700 });
      }
    }

    // the rays
    for (const b of beam) for (const seg of b.segs) ray(ctx, S(seg.a), S(seg.b), { color: seg.depth === 0 ? p.ray : p.rayTrans, width: 1.6, every: seg.depth === 1 ? 0 : 150 });
    for (const seg of probe.segs) ray(ctx, S(seg.a), S(seg.b), { color: seg.depth === 0 ? p.ray : p.rayTrans, width: 3.2, every: seg.depth === 1 ? 0 : 120 });
    // where the rays (or, for a diverging lens, their backward extensions) cross the axis
    for (const b of [...beam, probe]) {
      if (b.crossX === null || b.crossX < X0 || b.crossX > X1) continue;
      if (b.crossX < 0) extension(ctx, S(b.exit), S([b.crossX, 0]), p.ink2);
      const c = S([b.crossX, 0]);
      ctx.save();
      ctx.fillStyle = p.accent;
      ctx.beginPath();
      ctx.arc(c[0], c[1], 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (smooth && spread) {
      const xF = (spread[0] + spread[1]) / 2;
      // F′ beyond the lens for a converging lens; F in front of it, where the extensions meet, for a diverging one
      if (xF > X0 && xF < X1) axisMark(ctx, p, S([xF, 0])[0], axisY, xF > 0 ? 'F′' : 'F', p.accent);
    }
    label(ctx, p, smooth ? 'עדשה חלקה' : `${s.count} פרוסות`, 14, h - 16, { color: p.ink2, size: 12, align: 'left' });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * Y, animate: false });
  useEffect(invalidate, [s, focused]);

  const sayState = (st: State) => {
    const ps = cut({ ...spec, shape: st.shape }, st.count);
    const q = ps[Math.min(st.sel, ps.length - 1)];
    const y = st.count >= 100 ? Math.max(-5, Math.min(5, (q.y0 + q.y1) / 2)) + 0.0013 : (q.y0 + q.y1) / 2;
    const pr = traceBeam({ bodies: [{ poly: lensPoly({ ...spec, shape: st.shape }, st.count), n: N_GLASS }], ambient: 1 }, [y], X0 - 2)[0];
    const where = q.apex < 1e-9 ? 'זה לוח מקביל, והקרן לא משנה כיוון.' : `זו מנסרה עם זווית ראש של ${fmt(deg(q.apex))} מעלות, והקרן משנה בה כיוון ב־${fmt(Math.abs(deg(pr.deviation)))} מעלות, ${pr.deviation * y < 0 ? 'אל הציר' : 'הרחק מהציר'}.`;
    return `${st.count >= 100 ? 'עדשה חלקה' : `${st.count} פרוסות`}. הפרוסה שנבחרה בגובה ${fmt(Math.abs(y))} סנטימטרים ${y >= 0 ? 'מעל' : 'מתחת ל'}ציר: ${where}`;
  };

  const setCount = (c: number) => {
    const st = { ...s, count: c, sel: Math.round(((s.sel + 0.5) / s.count) * c - 0.5) };
    st.sel = Math.max(0, Math.min(c - 1, st.sel));
    setS(st);
    setLive(sayState(st));
  };
  const setSel = (i: number) => {
    const st = { ...s, sel: Math.max(0, Math.min(parts.length - 1, i)) };
    setS(st);
    setLive(sayState(st));
  };

  const onPointerDown = (e: PointerEvent) => {
    setFocused(true);
    const v = viewRef.current;
    if (!v) return;
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const k = Math.min(v.w / (X1 - X0), v.h / (2 * Y));
    const wy = (v.h / 2 - (e.clientY - r.top)) / k;
    if (Math.abs(wy) > A) return;
    setSel(Math.floor(((A - wy) / (2 * A)) * parts.length));
  };

  const onKey = (e: KeyboardEvent) => {
    const i = COUNTS.indexOf(s.count);
    if (e.key === 'ArrowUp') setSel(sel - 1);
    else if (e.key === 'ArrowDown') setSel(sel + 1);
    else if (e.key === 'ArrowRight' && i < COUNTS.length - 1) setCount(COUNTS[i + 1]);
    else if (e.key === 'ArrowLeft' && i > 0) setCount(COUNTS[i - 1]);
    else return;
    e.preventDefault();
  };

  const devPerCm = Math.abs(selY) > 0.05 ? Math.abs(deg(probe.deviation) / selY) : null;
  const desc = `עדשת זכוכית ${s.shape === 'biconvex' ? 'עבה במרכז' : 'דקה במרכז'}, ${smooth ? 'חלקה' : `חתוכה ל־${s.count} פרוסות אופקיות`}. ${sayState({ ...s, sel })} ${
    spread
      ? s.shape === 'biconvex'
        ? `הקרניים חוצות את הציר בין ${fmt(spread[0])} ל־${fmt(spread[1])} סנטימטרים מאחורי העדשה.`
        : 'הקרניים מתבדרות, וההמשכים שלהן לאחור חוצים את הציר לפני העדשה.'
      : ''
  }`;

  return (
    <SimShell
      fig={props.id}
      label={desc}
      canvasRef={canvasRef}
      aspect={2}
      live={live}
      tasks={tasks}
      cursor="pointer"
      onKeyDown={onKey}
      onPointerDown={onPointerDown}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            גובה הפרוסה: <b class="q">{fmt(selY, 1)} ס"מ</b>
          </span>
          <span>
            זווית הראש: <b class="q">A = {fmt(deg(parts[sel].apex))}°</b>
          </span>
          <span>
            שינוי הכיוון: <b class="q">{fmt(Math.abs(deg(probe.deviation)))}°</b>
          </span>
          {devPerCm !== null && (
            <span>
              לכל ס"מ של גובה: <b class="q">{fmt(devPerCm, 2)}°</b>
            </span>
          )}
          {spread && s.shape === 'biconvex' && (
            <span>
              הקרניים חוצות את הציר בין <b class="q">{fmt(spread[0])}</b> ל־<b class="q">{fmt(spread[1])} ס"מ</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <Slider
            label="מספר הפרוסות"
            min={0}
            max={COUNTS.length - 1}
            step={1}
            value={COUNTS.indexOf(s.count)}
            format={(v) => (COUNTS[v] >= 100 ? 'חלקה' : String(COUNTS[v]))}
            onChange={(v) => setCount(COUNTS[v])}
          />
          <div class="group" role="group" aria-label="צורת העדשה">
            <Toggle label="עבה במרכז" on={s.shape === 'biconvex'} onChange={() => setS({ ...s, shape: 'biconvex' })} />
            <Toggle label="דקה במרכז" on={s.shape === 'biconcave'} onChange={() => setS({ ...s, shape: 'biconcave' })} />
          </div>
          <p class="hint">לחצו על פרוסה כדי לבחור אותה, או בחרו את האיור והשתמשו בחצים: ↑ ↓ בוחרים פרוסה, ← → משנים את מספר הפרוסות.</p>
        </>
      }
    />
  );
}
