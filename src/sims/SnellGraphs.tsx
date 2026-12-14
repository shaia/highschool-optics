/**
 * Angle against angle, sine against sine: why the law of refraction is written with sines (lesson 3.2).
 *
 * Left: θ₂ against θ₁ for light going from air into a medium of index n. The curve bends away from the
 * dotted line θ₂ = θ₁/n that a "proportional" law would give, so the ratio θ₁/θ₂ is not constant.
 * Ptolemy's table for water (c. 160 CE) can be laid over it. Right: sin θ₂ against sin θ₁ for the same
 * light, a straight line through the origin with slope 1/n. A marker at the current θ₁ is on both.
 *
 * Physics: physics/refraction (snell) and physics/snell-data (PTOLEMY_WATER).
 * Steps drive it with { n, angle, ptolemy }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { deg, rad, snell } from '~/physics/refraction';
import { PTOLEMY_WATER } from '~/physics/snell-data';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo } from './core/canvas';
import { drawAxes, drawCurve, drawMarker, insetBox, makePlot, type Plot } from './core/plot';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const TASK_LABEL: Record<string, string> = {
  ratio: 'קראו את היחס θ₁/θ₂ בזווית פגיעה קטנה (עד 10°) ובזווית גדולה (70° ומעלה). האם הוא קבוע?',
  ptolemy: 'הציגו את הטבלה של תלמי, ובדקו איפה היא סוטה מהעקומה.',
};

interface State {
  n: number;
  /** incidence angle in air [deg] */
  angle: number;
  ptolemy: boolean;
}

export interface SnellGraphsProps {
  id: string;
  n?: number;
  angle?: number;
  ptolemy?: boolean;
  tasks?: string[];
}

const initial = (p: SnellGraphsProps): State => ({ n: p.n ?? 1.33, angle: p.angle ?? 40, ptolemy: p.ptolemy ?? false });
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0+$/, '');

export default function SnellGraphs(props: SnellGraphsProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const seen = useRef({ small: false, large: false });
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => ({
          n: typeof st.n === 'number' ? st.n : prev.n,
          angle: typeof st.angle === 'number' ? Math.max(0, Math.min(89, st.angle)) : prev.angle,
          ptolemy: typeof st.ptolemy === 'boolean' ? st.ptolemy : prev.ptolemy,
        })),
      ),
    [props.id],
  );

  const th1 = rad(s.angle);
  const th2 = snell(1, s.n, th1)!;

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    if (s.n >= 1.2 && s.angle >= 1 && s.angle <= 10) seen.current.small = true;
    if (s.n >= 1.2 && s.angle >= 70) seen.current.large = true;
    if (has('ratio') && seen.current.small && seen.current.large) markTask(`${props.id}:ratio`);
  }, [s, props.id, props.tasks]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const half = w / 2;
    // both plots are square, and leave the top 44 px to the reset and fullscreen buttons
    const square = (x0: number) => {
      const b = insetBox({ x: x0, y: 0, w: half, h }, { l: 58, r: 14, t: 44, b: 52 });
      const side = Math.min(b.w, b.h);
      return { x: b.x + (b.w - side) / 2, y: b.y + (b.h - side) / 2, w: side, h: side };
    };
    const degTicks = [0, 15, 30, 45, 60, 75, 90];
    const left: Plot = makePlot(
      square(0),
      { min: 0, max: 90, ticks: degTicks, format: (v) => `${v}°`, label: 'θ₁' },
      { min: 0, max: 90, ticks: degTicks, format: (v) => `${v}°`, label: 'θ₂' },
    );
    const sinTicks = [0, 0.25, 0.5, 0.75, 1];
    const f2 = (v: number) => (v === 0 ? '0' : v === 1 ? '1' : v.toFixed(2));
    const right: Plot = makePlot(
      square(half),
      { min: 0, max: 1, ticks: sinTicks, format: f2, label: 'sin θ₁' },
      { min: 0, max: 1, ticks: sinTicks, format: f2, label: 'sin θ₂' },
    );

    // left: the no-bending diagonal, the proportional guess and the true curve
    drawAxes(ctx, left, p);
    drawCurve(ctx, left, (x) => x, { color: p.ink3, width: 1.2, dash: [3, 4] });
    drawCurve(ctx, left, (x) => x / s.n, { color: p.ink2, width: 1.5, dash: [8, 5] });
    drawCurve(ctx, left, (x) => deg(snell(1, s.n, rad(x))!), { color: p.rayTrans, width: 2.6 });
    label(ctx, p, 'θ₂ = θ₁', left.px(70), left.py(70) - 12, { color: p.ink3, size: 11 }, false);
    label(ctx, p, `θ₂ = θ₁/${fmt(s.n, 2)}`, left.px(84), left.py(84 / s.n) + 16, { color: p.ink2, size: 11 }, false);
    if (s.ptolemy) {
      for (const [a, r] of PTOLEMY_WATER) {
        const x = left.px(a);
        const y = left.py(r);
        ctx.save();
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(x - 4.5, y - 4.5, 9, 9);
        ctx.restore();
      }
      label(ctx, p, '□ הטבלה של תלמי (אוויר אל מים)', left.box.x + 6, left.box.y + 12, { color: p.accent, size: 11, align: 'left' });
    }
    drawMarker(ctx, left, s.angle, deg(th2), p.ray, { guides: true });

    // right: the straight line of the sines
    drawAxes(ctx, right, p);
    drawCurve(ctx, right, (x) => x, { color: p.ink3, width: 1.2, dash: [3, 4] });
    drawCurve(ctx, right, (x) => x / s.n, { color: p.rayTrans, width: 2.6 });
    label(ctx, p, `שיפוע 1/${fmt(s.n, 2)} = ${(1 / s.n).toFixed(3)}`, right.px(0.97), right.py(0.97 / s.n) + 18, { color: p.rayTrans, size: 12, align: 'right' });
    drawMarker(ctx, right, Math.sin(th1), Math.sin(th2), p.ray, { guides: true });
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  const ratioDeg = s.angle > 0 ? s.angle / deg(th2) : NaN;
  const ratioSin = s.angle > 0 ? Math.sin(th1) / Math.sin(th2) : NaN;
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    let a = s.angle;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') a += step;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') a -= step;
    else return;
    e.preventDefault();
    a = Math.max(0, Math.min(89, a));
    setS({ ...s, angle: a });
    setLive(`זווית הפגיעה ${a} מעלות, זווית השבירה ${fmt(deg(snell(1, s.n, rad(a))!))} מעלות.`);
  };

  return (
    <SimShell
      fig={props.id}
      label={`שני גרפים לאור שעובר מאוויר לתווך שמקדם השבירה שלו ${fmt(s.n, 2)}. משמאל זווית השבירה כפונקציה של זווית הפגיעה: עקומה שמתכופפת, לא קו ישר. מימין הסינוס של זווית השבירה כפונקציה של הסינוס של זווית הפגיעה: קו ישר דרך הראשית ששיפועו ${(1 / s.n).toFixed(3)}. כרגע זווית הפגיעה ${s.angle} מעלות וזווית השבירה ${fmt(deg(th2))} מעלות.${s.ptolemy ? ' על הגרף השמאלי מסומנות שמונה הנקודות של הטבלה של תלמי.' : ''}`}
      canvasRef={canvasRef}
      aspect={2}
      live={live}
      tasks={tasks}
      onKeyDown={onKey}
      onReset={() => {
        seen.current = { small: false, large: false };
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            <b class="q">θ₁ = {s.angle}°</b>
          </span>
          <span>
            <b class="q">θ₂ = {fmt(deg(th2))}°</b>
          </span>
          <span>
            <b class="q">θ₁ / θ₂ = {Number.isFinite(ratioDeg) ? ratioDeg.toFixed(3) : '—'}</b>
          </span>
          <span>
            <b class="q">sin θ₁ / sin θ₂ = {Number.isFinite(ratioSin) ? ratioSin.toFixed(3) : '—'}</b>
          </span>
        </>
      }
      controls={
        <>
          <Slider
            label="זווית הפגיעה"
            min={0}
            max={89}
            step={1}
            value={s.angle}
            format={(v) => `${v}°`}
            onChange={(v) => {
              setS({ ...s, angle: v });
              setLive(`זווית הפגיעה ${v} מעלות, זווית השבירה ${fmt(deg(snell(1, s.n, rad(v))!))} מעלות.`);
            }}
          />
          <Slider
            label="מקדם השבירה של התווך"
            min={1}
            max={2.5}
            step={0.01}
            value={s.n}
            format={(v) => v.toFixed(2)}
            onChange={(v) => {
              setS({ ...s, n: v });
              setLive(`מקדם השבירה ${v.toFixed(2)}. שיפוע הקו הישר ${(1 / v).toFixed(3)}.`);
            }}
          />
          <Toggle
            label="הטבלה של תלמי"
            on={s.ptolemy}
            onChange={(v) => {
              setS({ ...s, ptolemy: v, n: v ? 1.33 : s.n });
              // the task counts the student's own click, not a step that shows the table
              if (v && props.tasks?.includes('ptolemy')) markTask(`${props.id}:ptolemy`);
              setLive(v ? 'מוצגות שמונה הנקודות של תלמי, למעבר מאוויר למים. מקדם השבירה הוחזר ל־1.33.' : 'הטבלה של תלמי הוסתרה.');
            }}
          />
        </>
      }
    />
  );
}
