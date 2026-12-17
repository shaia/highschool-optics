/**
 * The small-angle approximation, the second figure family of lesson 0.2. One canvas, two panels:
 *
 * - top: a circle of radius 1 and an angle θ at its centre. The arc that θ cuts is θ itself, in radians
 *   (that is what a radian is); the half-chord is sin θ; the tangent segment is tan θ. Always
 *   sin θ < θ < tan θ, and for a small angle the three segments become one. A zoom toggle magnifies the
 *   region near the end of the arc, so the three stay apart even at 5°.
 * - bottom: θ (in radians), sin θ and tan θ against the angle in degrees, 0°–60°, with the band of angles in
 *   which sin θ ≈ tan θ ≈ θ is good to the chosen tolerance (1%, 5% or 10%) shaded.
 *
 * Readouts: θ in degrees and radians, sin θ, tan θ, both errors, the largest angle for the tolerance, and
 * what one gets by putting the number of degrees in place of θ (MC-small-angle-in-degrees).
 * Every number comes from src/physics/trig-toolbox.ts. Steps drive it with { theta, tol, zoom }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { maxSmallAngle, smallAngle, toRad } from '~/physics/trig-toolbox';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo } from './core/canvas';
import { withAlpha } from './core/ink';
import { drawAxes, drawCurve, drawMarker, insetBox, makePlot } from './core/plot';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, plain } from './core/text';

const TH_MIN = 1;
const TH_MAX = 60;
const TOLS = [0.01, 0.05, 0.1] as const;
const ZOOM = 4;

const TASK_LABEL: Record<string, string> = {
  edge: 'מצאו את הזווית הגדולה ביותר שבה הקירוב עדיין טוב מ־1%.',
  thirty: 'כוונו ל־30°. בכמה אחוזים טועה הקירוב tan θ ≈ θ?',
  zoom: 'הדליקו את ההגדלה והקטינו את הזווית ל־5°. האם עדיין רואים שלושה קטעים?',
};

interface State {
  theta: number;
  tol: number;
  zoom: boolean;
}

export interface SmallAngleProps {
  id: string;
  theta?: number;
  tol?: number;
  zoom?: boolean;
  tasks?: string[];
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const pickTol = (x: unknown, fallback: number) => (typeof x === 'number' && (TOLS as readonly number[]).includes(x) ? x : fallback);
const snap = (x: number) => clamp(Math.round(x * 2) / 2, TH_MIN, TH_MAX);
const initial = (p: SmallAngleProps): State => ({ theta: snap(p.theta ?? 10), tol: pickTol(p.tol, 0.01), zoom: p.zoom ?? false });
const pct = (x: number) => `${plain(x * 100, 2)}%`;
const n4 = (x: number) => x.toFixed(4);

const ASPECT = 1.05;

export default function SmallAngle(props: SmallAngleProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const drag = useRef(false);
  const stepState = useRef<State | null>(null);
  const prev = useRef<State | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((old) => {
          const next: State = {
            theta: typeof st.theta === 'number' ? snap(st.theta) : old.theta,
            tol: pickTol(st.tol, old.tol),
            zoom: typeof st.zoom === 'boolean' ? st.zoom : old.zoom,
          };
          stepState.current = next;
          return next;
        }),
      ),
    [props.id],
  );

  const row = smallAngle(s.theta);
  const edge = maxSmallAngle(s.tol);

  useEffect(() => {
    const before = prev.current;
    prev.current = s;
    if (!before || s === stepState.current) return;
    const done = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (Math.abs(s.theta - maxSmallAngle(0.01)) <= 0.5 && s.theta !== before.theta) done('edge');
    if (s.theta === 30) done('thirty');
    if (s.zoom && s.theta <= 5) done('zoom');
  }, [s, props.id, props.tasks]);

  const describe = (st: State) => {
    const r = smallAngle(st.theta);
    return `זווית של ${plain(st.theta, 3)} מעלות, שהן ${n4(r.rad)} רדיאנים. הסינוס ${n4(r.sin)}, הטנגנס ${n4(r.tan)}. הקירוב tan θ ≈ θ טועה ב־${plain(r.errTan * 100, 2)} אחוזים.`;
  };
  const update = (patch: Partial<State>) => {
    const next = { ...s, ...patch, theta: snap(patch.theta ?? s.theta) };
    setS(next);
    setLive(describe(next));
  };

  const draw = (f: FrameInfo) => drawAll(f, s);
  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: ASPECT, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  const thetaAt = (px: number) => {
    const v = viewRef.current;
    if (!v) return null;
    const plot = graphPlot(v.w, v.h);
    return ((px - plot.box.x) / plot.box.w) * (TH_MAX - 0) + 0;
  };
  const onPointerDown = (e: PointerEvent) => {
    const v = viewRef.current;
    if (!v || e.offsetY < v.h * SPLIT) return;
    drag.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const t = thetaAt(e.offsetX);
    if (t !== null) update({ theta: t });
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current) return;
    const t = thetaAt(e.offsetX);
    if (t !== null) update({ theta: t });
  };
  const onPointerUp = () => {
    drag.current = false;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.shiftKey ? 5 : 0.5;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') update({ theta: s.theta + k });
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') update({ theta: s.theta - k });
    else return;
    e.preventDefault();
  };
  const reset = () => {
    const st = initial(props);
    stepState.current = st;
    setS(st);
    setLive('האיור אופס.');
  };

  return (
    <SimShell
      fig={props.id}
      label={`איור חי: מעגל ברדיוס 1 וזווית במרכזו, ומתחתיו גרף של θ, sin θ ו־tan θ. ${describe(s)} גררו בגרף או השתמשו בחצים.`}
      canvasRef={canvasRef}
      aspect={ASPECT}
      live={live}
      tasks={tasks}
      onReset={reset}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      cursor="ew-resize"
      readout={
        <>
          <b class="q">θ = {plain(s.theta, 3)}° = {n4(row.rad)} rad</b>
          <span class="q">sin θ = {n4(row.sin)}</span>
          <span class="q">tan θ = {n4(row.tan)}</span>
          <span>
            θ ≈ sin θ טועה ב־<b class="q">{pct(row.errSin)}</b>
          </span>
          <span>
            θ ≈ tan θ טועה ב־<b class="q">{pct(row.errTan)}</b>
          </span>
          <span>
            הקירוב טוב מ־<span class="q">{pct(s.tol)}</span> עד <b class="q">{plain(Math.floor(edge * 10) / 10, 3)}°</b>
          </span>
          <span>
            ואם מציבים מעלות במקום רדיאנים: <span class="q">θ = {plain(s.theta, 3)}</span>, לא <span class="q">{n4(row.sin)}</span>
          </span>
        </>
      }
      controls={
        <>
          <Slider label="הזווית θ" min={TH_MIN} max={TH_MAX} step={0.5} value={s.theta} format={(x) => `${plain(x, 3)}°`} onChange={(x) => update({ theta: x })} />
          <div class="group" role="group" aria-label="כמה טעות מותרת">
            <span class="hint">טעות מותרת:</span>
            {TOLS.map((t) => (
              <Toggle key={t} label={<bdi dir="ltr">{t * 100}%</bdi>} on={s.tol === t} onChange={() => update({ tol: t })} />
            ))}
          </div>
          <Toggle label="הגדלה ליד קצה הקשת" on={s.zoom} onChange={(on) => update({ zoom: on })} />
        </>
      }
    />
  );
}

/* ------------------------------------------------------------------ drawing */

/** the fraction of the canvas height taken by the circle panel */
const SPLIT = 0.46;

function graphPlot(w: number, h: number) {
  const narrow = w < 480;
  const outer = { x: 0, y: h * SPLIT, w, h: h * (1 - SPLIT) };
  const box = insetBox(outer, { l: narrow ? 48 : 56, r: 16, t: 14, b: 44 });
  return makePlot(
    box,
    { min: 0, max: TH_MAX, label: 'הזווית (מעלות)', ticks: [0, 10, 20, 30, 40, 50, 60], format: (v) => `${v}°` },
    { min: 0, max: 1.8, label: 'הערך', ticks: [0, 0.5, 1, 1.5] },
  );
}

function drawAll({ ctx, view, palette: p }: FrameInfo, s: State) {
  const row = smallAngle(s.theta);
  const narrow = view.w < 480;

  /* ---- top panel: the circle */
  const top = 40; // below the reset/fullscreen buttons
  const panelH = view.h * SPLIT - top - 24; // room under the axis for the radius label "1"
  const R0 = Math.min(panelH / 1.8, view.w * 0.42);
  const k = s.zoom ? ZOOM : 1;
  const R = R0 * k;
  // the end of the arc's radius on the axis (point A) stays at the same place when zooming in
  const Ax = view.w * (narrow ? 0.5 : 0.46);
  const Ay = top + panelH;
  const O: [number, number] = [Ax - R, Ay];
  const a = toRad(s.theta);
  const B: [number, number] = [O[0] + R * Math.cos(a), O[1] - R * Math.sin(a)];
  const F: [number, number] = [B[0], Ay];
  const T: [number, number] = [Ax, Ay - R * Math.tan(a)];

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, view.w, view.h * SPLIT);
  ctx.clip();
  // the circle (a quarter of it), the axis radius and the slanted radius extended to the tangent
  ctx.strokeStyle = p.ink3;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(O[0], O[1], R, -Math.PI / 2, 0);
  ctx.stroke();
  ctx.strokeStyle = p.ink2;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(O[0], O[1]);
  ctx.lineTo(Ax + 30, Ay);
  ctx.moveTo(O[0], O[1]);
  ctx.lineTo(T[0], T[1]);
  ctx.stroke();
  // tan θ: the tangent segment at A, dotted
  ctx.strokeStyle = p.hand;
  ctx.lineWidth = 3;
  ctx.setLineDash([2, 4]);
  ctx.beginPath();
  ctx.moveTo(Ax + 5, Ay);
  ctx.lineTo(T[0] + 5, T[1]);
  ctx.stroke();
  // sin θ: the half-chord from B down to the axis, dashed
  ctx.strokeStyle = p.ray;
  ctx.setLineDash([7, 4]);
  ctx.beginPath();
  ctx.moveTo(F[0], F[1]);
  ctx.lineTo(B[0], B[1]);
  ctx.stroke();
  ctx.setLineDash([]);
  // θ: the arc itself, solid
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(O[0], O[1], R, -a, 0);
  ctx.stroke();
  // the angle at the centre, when the centre is on screen
  if (O[0] > 4) {
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(O[0], O[1], 26, -a, 0);
    ctx.stroke();
    label(ctx, p, 'θ', O[0] + 34 * Math.cos(a / 2) + 6, O[1] - 34 * Math.sin(a / 2) - 4, { color: p.ink2, size: 13, weight: 700 }, false);
    label(ctx, p, '1', (O[0] + Ax) / 2, Ay + 12, { color: p.ink2, size: 12 }, false);
  }
  ctx.restore();
  // a legend to the right of the tangent: not colour-only (line styles repeat the dash patterns)
  const lx = Math.min(view.w - (narrow ? 118 : 150), Ax + 44);
  const ly = top + 6;
  const legend: [string, string, number[]][] = [
    [`tan θ = ${n4(row.tan)}`, p.hand, [2, 4]],
    [`θ = ${n4(row.rad)} (קשת)`, p.accent, []],
    [`sin θ = ${n4(row.sin)}`, p.ray, [7, 4]],
  ];
  legend.forEach(([text, color, dash], i) => {
    const y = ly + i * 20;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(lx, y);
    ctx.lineTo(lx + 22, y);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, text, lx + 28, y, { color, size: narrow ? 11 : 12, align: 'left' }, i !== 1 ? false : true);
  });
  if (s.zoom) label(ctx, p, `הגדלה ×${ZOOM}`, 12, top + 4, { color: p.ink2, size: 12, align: 'left' });

  /* ---- bottom panel: the three curves */
  const plot = graphPlot(view.w, view.h);
  const edge = maxSmallAngle(s.tol);
  ctx.save();
  ctx.fillStyle = withAlpha(p.accent, 0.1);
  ctx.fillRect(plot.box.x, plot.box.y, plot.px(edge) - plot.box.x, plot.box.h);
  ctx.restore();
  drawAxes(ctx, plot, p);
  const r = (d: number) => toRad(d);
  drawCurve(ctx, plot, (d) => Math.tan(r(d)), { color: p.hand, dash: [2, 4], width: 2.6 });
  drawCurve(ctx, plot, (d) => r(d), { color: p.accent, width: 2.4 });
  drawCurve(ctx, plot, (d) => Math.sin(r(d)), { color: p.ray, dash: [7, 4], width: 2.4 });
  drawMarker(ctx, plot, s.theta, row.rad, p.accent, { guides: true, radius: 4.5 });
  label(ctx, p, `עד ${plain(Math.floor(edge * 10) / 10, 3)}°`, plot.px(edge) - 4, plot.box.y + 12, { color: p.accent, size: 12, align: 'right' });
  label(ctx, p, 'tan θ', plot.px(TH_MAX) - 4, plot.py(Math.tan(r(TH_MAX))) + 14, { color: p.hand, size: 12, align: 'right' }, false);
  label(ctx, p, 'θ', plot.px(TH_MAX) - 4, plot.py(r(TH_MAX)) + 12, { color: p.accent, size: 12, align: 'right' }, false);
  label(ctx, p, 'sin θ', plot.px(TH_MAX) - 4, plot.py(Math.sin(r(TH_MAX))) + 14, { color: p.ray, size: 12, align: 'right' }, false);
}
