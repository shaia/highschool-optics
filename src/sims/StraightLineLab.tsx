/**
 * The graphing lab of lesson 0.4: a table of measurements from optics and waves, drawn as a graph.
 *
 * - The student chooses what goes on the horizontal axis (x, x², √x, 1/x, 1/x²) until the points fall on a
 *   straight line (linearisation).
 * - A ruler (apparatus colour, solid) is laid through the points by dragging its two round handles, or with
 *   the keyboard (space picks a handle, arrows move it); the dashed triangle between the handles shows Δx and
 *   Δy, and the readout gives the slope, the intercept and both handle points, as a student reads them.
 * - The best line (least squares, dashed) can be shown; the vertical gaps of the points from the line in use
 *   can be drawn, since the best line is the one that makes their squares smallest.
 * - With `pick`, each point can be left out of the best line (tap it, or its numbered chip): a suspicious
 *   reading is drawn as a hollow square, so the state is never told by colour alone.
 *
 * Data and fits: src/physics/graph-lab.ts. Steps drive it with { dataset, transform, showFit, showRuler,
 * showGaps, drop: number[], ruler: 'ends' | 'start' }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { DATASETS, bestLine, lineThrough, lineAt, TRANSFORMS, without, type DatasetId, type Transform } from '~/physics/graph-lab';
import { relativeError } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { handNote, withAlpha } from './core/ink';
import { sci } from './core/format';
import SimShell, { Toggle, type TaskDef } from './core/SimShell';

const ASPECT = 1.45;
const HANDLE_PX = 9;
const ALL: Transform[] = ['x', 'x2', 'sqrt', 'inv', 'inv2'];

interface Axis {
  sym: string;
  unit: string;
  /** what the quantity is, in Hebrew */
  he: string;
}
interface SetMeta {
  title: string;
  /** the chip label */
  chip: string;
  x: Axis;
  y: Axis;
  /** decimals of the readings in the table */
  xDigits: number;
  yDigits: number;
  /** a simpler name for the unit of the slope on the straight axes, e.g. m·Hz = m/s */
  simpler?: Partial<Record<Transform, string>>;
}

const SETS: Record<DatasetId, SetMeta> = {
  fibre: {
    title: 'סיב אופטי: זמן ההגעה של הבזק אור מול אורך הסיב',
    chip: 'סיב אופטי',
    x: { sym: 'L', unit: 'm', he: 'אורך הסיב' },
    y: { sym: 't', unit: 'ns', he: 'זמן ההגעה' },
    xDigits: 0,
    yDigits: 0,
  },
  echo: {
    title: 'הד: זמן ההד מול המרחק מהקיר',
    chip: 'הד',
    x: { sym: 'd', unit: 'm', he: 'המרחק מהקיר' },
    y: { sym: 't', unit: 'ms', he: 'זמן ההד' },
    xDigits: 0,
    yDigits: 0,
  },
  sound: {
    title: 'קול: אורך הגל מול התדירות',
    chip: 'אורך גל',
    x: { sym: 'f', unit: 'Hz', he: 'התדירות' },
    y: { sym: 'λ', unit: 'm', he: 'אורך הגל' },
    xDigits: 0,
    yDigits: 2,
    simpler: { inv: 'm/s' },
  },
  light: {
    title: 'מד אור: הקריאה מול המרחק מהנורה',
    chip: 'מד אור',
    x: { sym: 'd', unit: 'm', he: 'המרחק מהנורה' },
    y: { sym: 'b', unit: 'lx', he: 'קריאת מד האור' },
    xDigits: 2,
    yDigits: 0,
  },
};

const xSym = (a: Axis, t: Transform) => ({ x: a.sym, x2: `${a.sym}²`, sqrt: `√${a.sym}`, inv: `1/${a.sym}`, inv2: `1/${a.sym}²` })[t];
const xUnit = (a: Axis, t: Transform) => ({ x: a.unit, x2: `${a.unit}²`, sqrt: `√${a.unit}`, inv: `1/${a.unit}`, inv2: `1/${a.unit}²` })[t];
/** units of Δy/Δx */
const slopeUnit = (y: Axis, a: Axis, t: Transform) =>
  ({ x: `${y.unit}/${a.unit}`, x2: `${y.unit}/${a.unit}²`, sqrt: `${y.unit}/√${a.unit}`, inv: `${y.unit}·${a.unit}`, inv2: `${y.unit}·${a.unit}²` })[t];
const axisTitle = (sym: string, unit: string) => `${sym} (${unit})`;

const TASK_LABEL: Record<string, string> = {
  'ruler-slope': 'הניחו את הסרגל (הקו הרציף) כך שיעבור קרוב ככל האפשר לכל הנקודות: גררו את שתי הנקודות העגולות שעליו.',
  'linearize-sound': 'באורך הגל: מצאו מה לשים על הציר האופקי כדי שהנקודות יסתדרו על קו ישר.',
  'linearize-light': 'במד האור: מצאו מה לשים על הציר האופקי כדי שהנקודות יסתדרו על קו ישר.',
  outlier: 'מצאו את המדידה החשודה והוציאו רק אותה מקו המגמה: הקישו עליה, או על הכפתור עם המספר שלה.',
};

type Handles = [[number, number], [number, number]];
interface State {
  set: DatasetId;
  t: Transform;
  showFit: boolean;
  showRuler: boolean;
  showGaps: boolean;
  /** indices of the points left out of the best line */
  drop: number[];
  /** ruler handles in plot fractions [0,1]², so they survive a change of axes */
  h: Handles;
  selected: 0 | 1 | null;
}

export interface StraightLineLabProps {
  id: string;
  dataset?: DatasetId;
  /** datasets offered as chips (default: only `dataset`) */
  datasets?: DatasetId[];
  transform?: Transform;
  /** offer the axis choice (off for a plain "read the slope" figure) */
  choose?: boolean;
  showFit?: boolean;
  showRuler?: boolean;
  showGaps?: boolean;
  /** let the student leave points out of the best line */
  pick?: boolean;
  /** name the independent and the dependent variable under the figure */
  roles?: boolean;
  tasks?: string[];
}

const START: Handles = [
  [0.12, 0.3],
  [0.88, 0.62],
];

function initial(p: StraightLineLabProps): State {
  return {
    set: p.dataset ?? 'fibre',
    t: p.transform ?? 'x',
    showFit: p.showFit ?? false,
    showRuler: p.showRuler ?? false,
    showGaps: p.showGaps ?? false,
    drop: [],
    h: START,
    selected: null,
  };
}

/** 1, 2 or 5 times a power of ten, at least `raw` */
function niceStep(raw: number) {
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/** the data on the chosen axes, and axis ranges from 0, rounded up to whole ticks */
function ranges(set: DatasetId, t: Transform) {
  const d = DATASETS[set];
  const X = d.x.map(TRANSFORMS[t]);
  const xStep = niceStep((Math.max(...X) * 1.05) / 7);
  const yStep = niceStep((Math.max(...d.y) * 1.05) / 7);
  return {
    X,
    Y: d.y,
    xStep,
    yStep,
    xmax: Math.ceil((Math.max(...X) * 1.05) / xStep) * xStep,
    ymax: Math.ceil((Math.max(...d.y) * 1.05) / yStep) * yStep,
  };
}

function plotFrame(v: View, s: State) {
  const r = ranges(s.set, s.t);
  const narrow = v.w < 480;
  const left = narrow ? 52 : 64;
  const right = 18;
  const top = 34;
  const bottom = narrow ? 42 : 46;
  const pw = v.w - left - right;
  const ph = v.h - top - bottom;
  return {
    ...r,
    left,
    top,
    pw,
    ph,
    narrow,
    sx: (x: number) => left + (x / r.xmax) * pw,
    sy: (y: number) => top + ph - (y / r.ymax) * ph,
  };
}

/** a number without floating-point noise: 0.15000000000000002 → "0.15" */
const num = (v: number, sig = 3) => (Math.abs(v) < 1e-12 ? '0' : sci(Number(v.toPrecision(6)), sig).replace('-', '−'));

/** the two ruler handles in data units */
function rulerPoints(s: State): [[number, number], [number, number]] {
  const { xmax, ymax } = ranges(s.set, s.t);
  return [
    [s.h[0][0] * xmax, s.h[0][1] * ymax],
    [s.h[1][0] * xmax, s.h[1][1] * ymax],
  ];
}

export default function StraightLineLab(props: StraightLineLabProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const drag = useRef<0 | 1 | null>(null);
  const [live, setLive] = useState('');
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));
  const offered = props.datasets ?? [s.set];

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const next = { ...prev };
          // a new experiment starts on its raw axis, as the chip does: a step never solves the task for the student
          if (typeof st.dataset === 'string' && st.dataset in DATASETS && st.dataset !== prev.set) {
            next.set = st.dataset as DatasetId;
            next.t = 'x';
            next.drop = [];
          }
          if (typeof st.transform === 'string' && ALL.includes(st.transform as Transform)) next.t = st.transform as Transform;
          if (typeof st.showFit === 'boolean') next.showFit = st.showFit;
          if (typeof st.showRuler === 'boolean') next.showRuler = st.showRuler;
          if (typeof st.showGaps === 'boolean') next.showGaps = st.showGaps;
          if (Array.isArray(st.drop)) next.drop = st.drop.filter((k): k is number => typeof k === 'number');
          if (st.ruler === 'start') next.h = START;
          if (st.ruler === 'ends') {
            // the ruler through the first and the last reading: the line a careless student draws
            const r = ranges(next.set, next.t);
            const last = r.X.length - 1;
            next.h = [
              [r.X[0] / r.xmax, r.Y[0] / r.ymax],
              [r.X[last] / r.xmax, r.Y[last] / r.ymax],
            ];
          }
          return next;
        }),
      ),
    [props.id],
  );

  const d = DATASETS[s.set];
  const meta = SETS[s.set];
  const usable = (t: Transform) => !(t === 'inv' || t === 'inv2') || d.x.every((x) => x !== 0);
  const X = d.x.map(TRANSFORMS[s.t]);
  const fit = bestLine(without(X, s.drop), without(d.y, s.drop));
  const straight = s.t === d.linear;
  const [p1, p2] = rulerPoints(s);
  const ruler = lineThrough(p1, p2);
  const su = slopeUnit(meta.y, meta.x, s.t);
  const simpler = meta.simpler?.[s.t];

  const has = (t: string) => props.tasks?.includes(t) ?? false;
  const done = (t: string) => markTask(`${props.id}:${t}`);
  // the linearisation and outlier tasks count the student's own choice, never a step that sets the same state
  const checkChoice = (set: DatasetId, t: Transform, drop: number[]) => {
    if (has('linearize-sound') && set === 'sound' && t === 'inv') done('linearize-sound');
    if (has('linearize-light') && set === 'light' && t === 'inv2') done('linearize-light');
    const k = DATASETS[set].outlier;
    if (has('outlier') && k !== undefined && drop.length === 1 && drop[0] === k) done('outlier');
  };

  useEffect(() => {
    const { ymax } = ranges(s.set, s.t);
    if (
      has('ruler-slope') &&
      s.showRuler &&
      straight &&
      relativeError(ruler.slope, fit.slope) < 0.05 &&
      Math.abs(ruler.intercept - fit.intercept) < 0.04 * ymax
    ) {
      done('ruler-slope');
    }
  }, [s, props.id, props.tasks]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const f = plotFrame(view, s);
    axes(ctx, f, p, xSym(meta.x, s.t), xUnit(meta.x, s.t), meta.y);

    // the line the gaps are measured from: the ruler when it is out, otherwise the best line
    const gapLine = s.showRuler ? ruler : fit;
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.left, f.top, f.pw, f.ph);
    ctx.clip();
    if (s.showGaps && (s.showRuler || s.showFit)) {
      ctx.strokeStyle = p.hand;
      ctx.lineWidth = 1.6;
      for (let i = 0; i < f.X.length; i++) {
        if (s.drop.includes(i)) continue;
        ctx.beginPath();
        ctx.moveTo(f.sx(f.X[i]), f.sy(f.Y[i]));
        ctx.lineTo(f.sx(f.X[i]), f.sy(lineAt(gapLine, f.X[i])));
        ctx.stroke();
      }
    }
    if (s.showFit) {
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(f.sx(0), f.sy(fit.intercept));
      ctx.lineTo(f.sx(f.xmax), f.sy(lineAt(fit, f.xmax)));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (s.showRuler) {
      ctx.strokeStyle = p.equip;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(f.sx(0), f.sy(ruler.intercept));
      ctx.lineTo(f.sx(f.xmax), f.sy(lineAt(ruler, f.xmax)));
      ctx.stroke();
      // the slope triangle between the two handles: Δy over Δx, read on the line
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = withAlpha(p.equip, 0.6);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(f.sx(p1[0]), f.sy(p1[1]));
      ctx.lineTo(f.sx(p2[0]), f.sy(p1[1]));
      ctx.lineTo(f.sx(p2[0]), f.sy(p2[1]));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // the measurements: circles in the line, hollow squares left out of it
    ctx.save();
    for (let i = 0; i < f.X.length; i++) {
      const x = f.sx(f.X[i]);
      const y = f.sy(f.Y[i]);
      const out = s.drop.includes(i);
      ctx.beginPath();
      if (out) ctx.rect(x - 5, y - 5, 10, 10);
      else ctx.arc(x, y, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = p.paper;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = out ? p.ink3 : p.ink;
      ctx.stroke();
      if (props.pick) {
        ctx.font = `600 11px ${p.fontUi}`;
        ctx.fillStyle = p.ink2;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(String(i + 1), x - 6, y - 5);
      }
    }
    ctx.restore();

    if (s.showRuler) {
      [p1, p2].forEach((q, i) => handle(ctx, f.sx(q[0]), f.sy(q[1]), p, s.selected === i));
      ctx.save();
      ctx.font = `600 13px ${p.fontUi}`;
      ctx.fillStyle = p.equip;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('Δx', f.sx((p1[0] + p2[0]) / 2), f.sy(p1[1]) + 4);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('Δy', Math.min(f.sx(p2[0]) + 6, f.left + f.pw - 18), f.sy((p1[1] + p2[1]) / 2));
      ctx.restore();
    }

    if (props.choose !== false) {
      // in the top margin, clear of the points and of the corner buttons
      handNote(ctx, straight ? 'הנקודות על קו ישר' : 'הנקודות מתעקמות', f.left + f.pw * 0.45, f.top - 16, p, f.narrow ? 13 : 15);
    }
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: ASPECT, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  const handleAt = (v: View, i: 0 | 1): [number, number] => {
    const f = plotFrame(v, s);
    return [f.left + s.h[i][0] * f.pw, f.top + f.ph - s.h[i][1] * f.ph];
  };

  const toggleDrop = (i: number) => {
    const on = s.drop.includes(i);
    const drop = on ? s.drop.filter((k) => k !== i) : [...s.drop, i].sort((a, b) => a - b);
    setS({ ...s, drop });
    checkChoice(s.set, s.t, drop);
    const next = bestLine(without(X, drop), without(d.y, drop));
    setLive(`נקודה ${i + 1} ${on ? 'חזרה לקו המגמה' : 'הוצאה מקו המגמה'}. השיפוע של קו המגמה ${num(next.slope)} ${su}.`);
  };

  const onPointerDown = (e: PointerEvent) => {
    const v = viewRef.current;
    if (!v) return;
    if (s.showRuler) {
      const hit = ([0, 1] as const).find((i) => {
        const [x, y] = handleAt(v, i);
        return Math.hypot(e.offsetX - x, e.offsetY - y) < HANDLE_PX + 12;
      });
      if (hit !== undefined) {
        setS((prev) => ({ ...prev, selected: hit }));
        drag.current = hit;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
    }
    if (props.pick) {
      const f = plotFrame(v, s);
      const k = f.X.findIndex((x, i) => Math.hypot(e.offsetX - f.sx(x), e.offsetY - f.sy(f.Y[i])) < 14);
      if (k >= 0) toggleDrop(k);
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    const v = viewRef.current;
    const i = drag.current;
    if (!v || i === null) return;
    const f = plotFrame(v, s);
    const u = Math.max(0, Math.min(1, (e.offsetX - f.left) / f.pw));
    const w = Math.max(0, Math.min(1, (f.top + f.ph - e.offsetY) / f.ph));
    setS((prev) => {
      const h = [...prev.h] as Handles;
      h[i] = [u, w];
      // the two points must stay apart, or the slope is undefined
      if (Math.abs(h[0][0] - h[1][0]) < 0.04) return prev;
      return { ...prev, h };
    });
  };
  const onPointerUp = () => {
    if (drag.current !== null) setLive(`השיפוע של הסרגל ${num(ruler.slope)} ${su}.`);
    drag.current = null;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!s.showRuler) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      const next = s.selected === 0 ? 1 : 0;
      setS({ ...s, selected: next });
      setLive(`נבחרה הנקודה ${next + 1} על הסרגל.`);
      return;
    }
    const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const dd = dirs[e.key];
    if (!dd) return;
    e.preventDefault();
    const i = s.selected ?? 0;
    const step = e.shiftKey ? 0.05 : 0.01;
    const h = [...s.h] as Handles;
    h[i] = [Math.max(0, Math.min(1, h[i][0] + dd[0] * step)), Math.max(0, Math.min(1, h[i][1] + dd[1] * step))];
    if (Math.abs(h[0][0] - h[1][0]) < 0.04) return;
    const next = { ...s, selected: i, h };
    setS(next);
    const [a, b] = rulerPoints(next);
    setLive(`השיפוע של הסרגל ${num(lineThrough(a, b).slope)} ${su}.`);
  };

  const xs = xSym(meta.x, s.t);
  const describe = () =>
    `${meta.title}. על הציר האופקי ${xs}, ועל האנכי ${meta.y.sym}. ${straight ? 'הנקודות על קו ישר.' : 'הנקודות על קו עקום.'}` +
    (s.drop.length ? ` ${s.drop.length === 1 ? 'נקודה אחת הוצאה' : `${s.drop.length} נקודות הוצאו`} מקו המגמה.` : '');
  const pt = (q: [number, number]) => `(${num(q[0])}, ${num(q[1])})`;

  return (
    <SimShell
      fig={props.id}
      label={`איור חי: גרף של מדידות. ${describe()} ${s.showRuler ? 'גררו את שתי הנקודות של הסרגל; במקלדת: רווח בוחר נקודה, חיצים מזיזים.' : ''}`}
      canvasRef={canvasRef}
      aspect={ASPECT}
      live={live}
      tasks={tasks}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      cursor={s.showRuler || props.pick ? 'pointer' : 'default'}
      readout={
        <>
          <span>{meta.title}</span>
          {props.roles && (
            <span>
              משתנה בלתי תלוי (קבעו אותו, ציר אופקי): {meta.x.he} <bdi dir="ltr">{meta.x.sym}</bdi>. משתנה תלוי (מדדו אותו, ציר אנכי): {meta.y.he}{' '}
              <bdi dir="ltr">{meta.y.sym}</bdi>.
            </span>
          )}
          {s.showRuler && (
            <span>
              הסרגל עובר דרך <bdi dir="ltr">{pt(p1)}</bdi> ודרך <bdi dir="ltr">{pt(p2)}</bdi>. השיפוע שלו{' '}
              <b class="q">
                <bdi dir="ltr">
                  Δy/Δx = {num(ruler.slope)} {su}
                </bdi>
              </b>
              , והוא חותך את הציר האנכי ב־
              <bdi dir="ltr">
                {num(ruler.intercept)} {meta.y.unit}
              </bdi>
              .
            </span>
          )}
          {s.showFit && (
            <span>
              קו המגמה: שיפוע{' '}
              <b class="q">
                <bdi dir="ltr">
                  {num(fit.slope)} {su}
                  {simpler ? ` = ${num(fit.slope)} ${simpler}` : ''}
                </bdi>
              </b>
              , חיתוך עם הציר האנכי{' '}
              <b class="q">
                <bdi dir="ltr">
                  {num(fit.intercept)} {meta.y.unit}
                </bdi>
              </b>
              {props.pick ? `, מתוך ${d.x.length - s.drop.length} נקודות` : ''}.
            </span>
          )}
        </>
      }
      controls={
        <>
          {offered.length > 1 && (
            <div class="group" role="group" aria-label="איזה ניסוי">
              {offered.map((k) => (
                <Toggle key={k} label={SETS[k].chip} on={s.set === k} onChange={() => setS({ ...s, set: k, t: 'x', drop: [], selected: null })} />
              ))}
            </div>
          )}
          {props.choose !== false && (
            <div class="group" role="group" aria-label="מה על הציר האופקי">
              <span class="hint">על הציר האופקי:</span>
              {ALL.filter(usable).map((t) => (
                <Toggle
                  key={t}
                  label={<bdi dir="ltr">{xSym(meta.x, t)}</bdi>}
                  on={s.t === t}
                  onChange={() => {
                    setS({ ...s, t });
                    checkChoice(s.set, t, s.drop);
                    setLive(`על הציר האופקי ${xSym(meta.x, t)}. ${t === d.linear ? 'הנקודות על קו ישר.' : 'הנקודות על קו עקום.'}`);
                  }}
                />
              ))}
            </div>
          )}
          <div class="group" role="group" aria-label="קווים">
            <Toggle label="סרגל" on={s.showRuler} swatch="var(--equip)" onChange={(v) => setS({ ...s, showRuler: v })} />
            <Toggle label="קו מגמה" on={s.showFit} swatch="var(--accent)" onChange={(v) => setS({ ...s, showFit: v })} />
            <Toggle label="מרחקים מהקו" on={s.showGaps} swatch="var(--hand)" onChange={(v) => setS({ ...s, showGaps: v })} />
          </div>
          {props.pick && (
            <div class="group" role="group" aria-label="אילו נקודות בקו המגמה">
              <span class="hint">בקו המגמה:</span>
              {d.x.map((_, i) => (
                <Toggle key={i} label={`נקודה ${i + 1}`} on={!s.drop.includes(i)} onChange={() => toggleDrop(i)} />
              ))}
            </div>
          )}
          <div style={{ width: '100%', overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: '0.82rem', fontVariantNumeric: 'tabular-nums', direction: 'ltr', margin: '0 auto' }}>
              <caption style={{ direction: 'rtl', color: 'var(--ink-2)', paddingBottom: '4px' }}>טבלת המדידות</caption>
              <tbody>
                {[
                  { head: axisTitle(meta.x.sym, meta.x.unit), vals: d.x.map((v) => v.toFixed(meta.xDigits)) },
                  { head: axisTitle(meta.y.sym, meta.y.unit), vals: d.y.map((v) => v.toFixed(meta.yDigits)) },
                  ...(s.t === 'x' ? [] : [{ head: axisTitle(xs, xUnit(meta.x, s.t)), vals: X.map((v) => num(v)) }]),
                ].map((r) => (
                  <tr key={r.head}>
                    <th scope="row" style={{ padding: '3px 8px', borderBottom: '1px solid var(--rule)', color: 'var(--ink-2)', whiteSpace: 'nowrap' }}>
                      {r.head}
                    </th>
                    {r.vals.map((v, i) => (
                      <td
                        key={i}
                        style={{
                          padding: '3px 8px',
                          borderBottom: '1px solid var(--rule)',
                          textAlign: 'center',
                          textDecoration: s.drop.includes(i) ? 'line-through' : 'none',
                        }}
                      >
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      }
    />
  );
}

function axes(ctx: CanvasRenderingContext2D, f: ReturnType<typeof plotFrame>, p: Palette, xs: string, xu: string, y: Axis) {
  ctx.save();
  ctx.strokeStyle = p.rule;
  ctx.lineWidth = 1;
  ctx.font = `${f.narrow ? 11 : 12}px ${p.fontUi}`;
  ctx.fillStyle = p.ink2;
  ctx.direction = 'ltr';
  for (let x = 0; x <= f.xmax + 1e-9 * f.xmax; x += f.xStep) {
    const X = f.sx(x);
    ctx.beginPath();
    ctx.moveTo(X, f.top);
    ctx.lineTo(X, f.top + f.ph);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(num(x), X, f.top + f.ph + 5);
  }
  for (let v = 0; v <= f.ymax + 1e-9 * f.ymax; v += f.yStep) {
    const Y = f.sy(v);
    ctx.beginPath();
    ctx.moveTo(f.left, Y);
    ctx.lineTo(f.left + f.pw, Y);
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(num(v), f.left - 6, Y);
  }
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(f.left, f.top - 8);
  ctx.lineTo(f.left, f.top + f.ph);
  ctx.lineTo(f.left + f.pw + 6, f.top + f.ph);
  ctx.stroke();
  ctx.font = `italic 600 ${f.narrow ? 12 : 14}px ${p.fontUi}`;
  ctx.fillStyle = p.ink;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(axisTitle(xs, xu), f.left + f.pw, f.top + f.ph + (f.narrow ? 38 : 42));
  ctx.textAlign = 'left';
  ctx.fillText(axisTitle(y.sym, y.unit), f.left + 6, f.top - 12);
  ctx.restore();
}

function handle(ctx: CanvasRenderingContext2D, x: number, y: number, p: Palette, selected: boolean) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, HANDLE_PX, 0, Math.PI * 2);
  ctx.fillStyle = withAlpha(p.equip, 0.18);
  ctx.fill();
  ctx.lineWidth = selected ? 2.8 : 1.6;
  ctx.strokeStyle = selected ? p.ink : p.equip;
  ctx.stroke();
  ctx.restore();
}
