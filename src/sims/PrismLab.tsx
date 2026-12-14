/**
 * The prism bench of lesson 3.5: one monochromatic laser ray through a triangular glass prism (apex up).
 *
 * The ray is traced with traceRay through prismPoly (physics/prism-data prismBench); the readouts are the
 * analytic angles of physics/refraction prism(). At both faces the normal is drawn and the angles i₁, r₁
 * (first face) and r₂, i₂ (second face) are marked with arcs. Optional layers:
 *
 *  - `construct`: the two normals continued into the prism until they meet. The quadrilateral they make with
 *    the apex has right angles at the faces, so the angle where they meet is 180° − A; in the triangle they
 *    make with the ray inside, r₁ + r₂ = A.
 *  - `dev`: the incident ray continued forward and the emerging ray continued backward, and the deviation δ
 *    between them.
 *  - `graph` (a figure prop): a live graph of δ against i₁, with its minimum and the band of incidence
 *    angles for which the ray is totally reflected at the second face.
 *  - `crit` (a figure prop): the critical angle and the smallest incidence that still lets the ray out.
 *
 * The laser is dragged around the hit point, or turned with the arrow keys. Steps drive it with
 * { i1, A, n, construct, dev } (angles in degrees).
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { limitIncidence, lineMeet, minDeviationIncidence, prismBench } from '~/physics/prism-data';
import { criticalAngle, deg, minDeviation, prism, rad } from '~/physics/refraction';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { withAlpha } from './core/ink';
import { angleArc, extension, indexTint, laser, medium, normalLine, ray, type Pt } from './core/optics';
import { drawAxes, drawCurve, drawMarker, insetBox, makePlot } from './core/plot';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const TASK_LABEL: Record<string, string> = {
  base: 'שנו את זווית הפגיעה לשלושה ערכים שונים. לאיזה צד נוטה הקרן היוצאת בכל פעם?',
  sum: 'שנו את זווית הפגיעה לשלושה ערכים שונים, ובכל פעם קראו את r₁ ואת r₂. מה נשאר קבוע?',
  apex: 'שנו את זווית הראש, ובדקו שהזווית שבה האנכים נפגשים היא תמיד 180° − A.',
  min: 'מצאו את זווית הפגיעה שבה זווית ההסחה הכי קטנה. איך עוברת הקרן בתוך המנסרה?',
  index: 'הגדילו את מקדם השבירה של המנסרה. מה קורה לזווית ההסחה?',
  tir: 'הקטינו את זווית הפגיעה עד שהקרן לא יוצאת מהפאה השנייה.',
  limit: 'מצאו את זווית הפגיעה הקטנה ביותר שבה הקרן עוד יוצאת מהפאה השנייה.',
  none: 'הגדילו את זווית הראש עד שאף קרן לא יוצאת מהפאה השנייה, בשום זווית פגיעה.',
};

interface State {
  /** incidence at the first face [deg], toward the base */
  i1: number;
  /** apex angle [deg] */
  A: number;
  n: number;
  construct: boolean;
  dev: boolean;
}

export interface PrismLabProps {
  id: string;
  i1?: number;
  A?: number;
  n?: number;
  construct?: boolean;
  dev?: boolean;
  /** draw the graph of δ against i₁ beside the prism */
  graph?: boolean;
  /** show the critical angle and the limit of emergence under the figure */
  crit?: boolean;
  /** let the student change the apex angle (default true) and the index (default false) */
  pickA?: boolean;
  pickN?: boolean;
  tasks?: string[];
}

const I_MAX = 85;
const A_MIN = 20;
const A_MAX = 80;

const initial = (p: PrismLabProps): State => ({
  i1: p.i1 ?? 40,
  A: p.A ?? 60,
  n: p.n ?? 1.5,
  construct: p.construct ?? false,
  dev: p.dev ?? false,
});

const clampI = (a: number) => Math.max(0, Math.min(I_MAX, Math.round(a)));
const clampA = (a: number) => Math.max(A_MIN, Math.min(A_MAX, Math.round(a)));
const clampN = (n: number) => Math.max(1.2, Math.min(2, Math.round(n * 100) / 100));
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0$/, '');
const fmtDeg = (r: number) => `${fmt(deg(r))}°`;

/** screen angle (canvas, y down) of a world direction */
const scrAng = (v: Vec2) => Math.atan2(-v[1], v[0]);
const neg = (v: Vec2): Vec2 => [-v[0], -v[1]];

export default function PrismLab(props: PrismLabProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const visited = useRef(new Set<number>());
  const graph = props.graph === true;
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          i1: typeof st.i1 === 'number' ? clampI(st.i1) : prev.i1,
          A: typeof st.A === 'number' ? clampA(st.A) : prev.A,
          n: typeof st.n === 'number' ? clampN(st.n) : prev.n,
          construct: typeof st.construct === 'boolean' ? st.construct : prev.construct,
          dev: typeof st.dev === 'boolean' ? st.dev : prev.dev,
        }));
      }),
    [props.id],
  );

  /* ---- the physics of the current state */
  const A = rad(s.A);
  const i1 = rad(s.i1);
  const bench = prismBench(A, s.n, i1);
  const path = prism(A, s.n, i1);
  const emerges = bench.emerges && path.i2 !== null;
  const crit = criticalAngle(s.n, 1);
  const lim = limitIncidence(A, s.n);
  const dmin = minDeviation(A, s.n);
  const iMin = minDeviationIncidence(A, s.n);
  const noneOut = lim === null || deg(lim) > I_MAX;

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    const init = initial(props);
    if (emerges) visited.current.add(Math.round(s.i1 / 5));
    if (visited.current.size >= 3) {
      mark('sum');
      mark('base');
    }
    if (s.A !== init.A) mark('apex');
    if (emerges && Number.isFinite(iMin) && Math.abs(s.i1 - deg(iMin)) <= 1) mark('min');
    if (s.n >= init.n + 0.15) mark('index');
    if (bench.face2 === 'second' && !emerges) mark('tir');
    if (emerges && lim !== null && s.i1 - deg(lim) < 1) mark('limit');
    if (noneOut) mark('none');
  }, [s, props.id, props.tasks]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    // the prism takes the whole figure, or its left half when the graph is on
    const regionW = graph ? w * 0.5 : w;
    const k = Math.min(regionW / 2.6, h / 1.95);
    const cx = regionW / 2;
    const cy = h / 2 + (graph ? 0 : 6);
    const S = (q: Vec2): Pt => [cx + q[0] * k, cy - q[1] * k];

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, regionW, h);
    ctx.clip();
    drawPrism(ctx, p, S, k);
    ctx.restore();

    // corner labels: top-left (the top-right corner belongs to the reset and fullscreen buttons)
    label(ctx, p, `n = ${s.n.toFixed(2)}`, 14, 18, { color: p.ink2, size: 12, align: 'left', weight: 600 }, false);
    label(ctx, p, `A = ${s.A}°`, 14, 36, { color: p.ink2, size: 12, align: 'left', weight: 600 }, false);
    label(ctx, p, 'אוויר', 14, h - 16, { color: p.ink3, size: 12, align: 'left' });
    if (graph) drawGraph(ctx, p, { x: regionW + 6, y: 40, w: w - regionW - 12, h: h - 46 });
  };

  const drawPrism = (ctx: CanvasRenderingContext2D, p: Palette, S: (q: Vec2) => Pt, k: number) => {
    const b = bench;
    const [bl, br, apex] = b.poly;
    medium(ctx, b.poly.map(S), indexTint(p.glassFill, s.n), p.ink2);
    // the base and the apex angle
    label(ctx, p, 'בסיס', S([0, bl[1]])[0], S([0, bl[1]])[1] + 14, { color: p.ink3, size: 12 });
    const ap = S(apex);
    angleArc(ctx, p, ap, scrAng([bl[0] - apex[0], bl[1] - apex[1]]), scrAng([br[0] - apex[0], br[1] - apex[1]]), 22, p.ink2, 'A');

    const H1 = S(b.hit1);
    const H2 = b.hit2 ? S(b.hit2) : null;
    const nlen = 0.36 * k;
    const n1s: Pt = [b.normal1[0], -b.normal1[1]];
    const n2s: Pt = [b.normal2[0], -b.normal2[1]];

    // the construction: the normals continued inside until they meet
    const N = b.hit2 ? lineMeet(b.hit1, neg(b.normal1), b.hit2, neg(b.normal2)) : null;
    if (s.construct && H2 && N && b.face2 === 'second') {
      const Ns = S(N);
      ctx.save();
      ctx.fillStyle = withAlpha(p.accent, 0.1);
      ctx.beginPath();
      ctx.moveTo(ap[0], ap[1]);
      ctx.lineTo(H1[0], H1[1]);
      ctx.lineTo(Ns[0], Ns[1]);
      ctx.lineTo(H2[0], H2[1]);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = withAlpha(p.rayTrans, 0.16);
      ctx.beginPath();
      ctx.moveTo(H1[0], H1[1]);
      ctx.lineTo(Ns[0], Ns[1]);
      ctx.lineTo(H2[0], H2[1]);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = p.normal;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(H1[0], H1[1]);
      ctx.lineTo(Ns[0], Ns[1]);
      ctx.lineTo(H2[0], H2[1]);
      ctx.stroke();
      ctx.restore();
      rightAngle(ctx, p, H1, [apex[0] - b.hit1[0], apex[1] - b.hit1[1]], neg(b.normal1));
      rightAngle(ctx, p, H2, [apex[0] - b.hit2![0], apex[1] - b.hit2![1]], neg(b.normal2));
      angleArc(ctx, p, Ns, scrAng([b.hit1[0] - N[0], b.hit1[1] - N[1]]), scrAng([b.hit2![0] - N[0], b.hit2![1] - N[1]]), 18, p.accent);
      label(ctx, p, '180° − A', Ns[0], Ns[1] + 26, { color: p.accent, size: 13, weight: 700 }, false);
    }

    // the normals at both faces
    normalLine(ctx, p, H1, n1s[0], n1s[1], nlen);
    if (H2) normalLine(ctx, p, H2, n2s[0], n2s[1], nlen);

    // the deviation: incident ray continued forward, emerging ray continued backward
    let M: Vec2 | null = null;
    if (s.dev && emerges && b.hit2 && b.outDir) {
      M = lineMeet(b.hit1, b.dir, b.hit2, b.outDir);
      if (M) {
        const past: Vec2 = [M[0] + b.dir[0] * 0.38, M[1] + b.dir[1] * 0.38];
        extension(ctx, H1, S(past), p.ink2);
        extension(ctx, S(b.hit2), S(M), p.ink2);
      }
    }

    // the ray itself, every segment with its share of the power
    for (const seg of b.segments) {
      const color = seg.depth === 0 ? p.ray : seg.kind === 'reflected' ? p.rayRefl : p.rayTrans;
      ray(ctx, S(seg.a), S(seg.b), { color, power: seg.power, every: 80 });
    }
    laser(ctx, p, S(b.source), scrAng(b.dir), focused);

    // angle arcs, each measured from the normal on its own side of the face
    const toSource = scrAng(neg(b.dir));
    if (s.i1 >= 2) angleArc(ctx, p, H1, scrAng(b.normal1), toSource, 40, p.ray, 'i₁');
    if (H2 && b.hit2) {
      const inDir: Vec2 = [b.hit2[0] - b.hit1[0], b.hit2[1] - b.hit1[1]];
      if (!graph && deg(Math.abs(path.r1)) >= 2) angleArc(ctx, p, H1, scrAng(neg(b.normal1)), scrAng(inDir), 30, p.rayTrans, 'r₁');
      if (!graph && deg(Math.abs(path.r2)) >= 2) angleArc(ctx, p, H2, scrAng(neg(b.normal2)), scrAng(neg(inDir)), 30, p.rayTrans, 'r₂');
      if (emerges && b.outDir && path.i2 !== null && deg(Math.abs(path.i2)) >= 2) {
        angleArc(ctx, p, H2, scrAng(b.normal2), scrAng(b.outDir), 40, p.rayTrans, 'i₂');
      }
      if (!emerges && b.face2 === 'second') {
        const at = S([b.hit2[0] + b.normal2[0] * 0.2, b.hit2[1] + b.normal2[1] * 0.2 + 0.06]);
        label(ctx, p, 'החזרה מלאה', at[0], at[1], { color: p.rayRefl, size: 13, weight: 700 });
      }
    }
    if (M && b.outDir) {
      const Ms = S(M);
      angleArc(ctx, p, Ms, scrAng(b.dir), scrAng(b.outDir), 34, p.accent, 'δ');
    }
  };

  /** A small square at a right angle between two world directions. */
  const rightAngle = (ctx: CanvasRenderingContext2D, p: Palette, at: Pt, u: Vec2, v: Vec2) => {
    const su = Math.hypot(u[0], u[1]);
    const sv = Math.hypot(v[0], v[1]);
    const a: Pt = [(u[0] / su) * 9, (-u[1] / su) * 9];
    const c: Pt = [(v[0] / sv) * 9, (-v[1] / sv) * 9];
    ctx.save();
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(at[0] + a[0], at[1] + a[1]);
    ctx.lineTo(at[0] + a[0] + c[0], at[1] + a[1] + c[1]);
    ctx.lineTo(at[0] + c[0], at[1] + c[1]);
    ctx.stroke();
    ctx.restore();
  };

  const drawGraph = (ctx: CanvasRenderingContext2D, p: Palette, outer: { x: number; y: number; w: number; h: number }) => {
    const dev = (x: number) => prism(A, s.n, rad(x)).deviation;
    const limDeg = lim === null ? 90 : Math.max(0, deg(lim));
    let lo = Infinity;
    let hi = -Infinity;
    for (let x = limDeg + 0.05; x <= 90; x += 0.5) {
      const d = dev(Math.min(x, 89.99));
      if (d === null) continue;
      lo = Math.min(lo, deg(d));
      hi = Math.max(hi, deg(d));
    }
    if (!Number.isFinite(lo)) {
      lo = 0;
      hi = 90;
    }
    const yMin = Math.max(0, Math.floor((lo - 5) / 10) * 10);
    const yMax = Math.ceil((hi + 1) / 10) * 10;
    const box = insetBox(outer, { l: 50, r: 8, t: 4, b: 42 });
    const plot = makePlot(
      box,
      { min: 0, max: 90, label: 'זווית הפגיעה i₁ (מעלות)', ticks: [0, 15, 30, 45, 60, 75, 90], format: (v) => `${v}` },
      { min: yMin, max: yMax, label: 'זווית ההסחה δ (מעלות)', format: (v) => `${v}` },
    );
    // the band where the ray does not leave through the second face
    if (limDeg > 0) {
      const x1 = plot.px(Math.min(90, limDeg));
      ctx.save();
      ctx.fillStyle = withAlpha(p.rayRefl, 0.14);
      ctx.fillRect(box.x, box.y, x1 - box.x, box.h);
      ctx.restore();
      if (x1 - box.x > 54) label(ctx, p, 'אין יציאה', (box.x + x1) / 2, box.y + 14, { color: p.rayRefl, size: 12, weight: 700 });
    }
    drawAxes(ctx, plot, p);
    if (lim === null) {
      label(ctx, p, 'אף קרן לא יוצאת', box.x + box.w / 2, box.y + box.h / 2, { color: p.rayRefl, size: 13, weight: 700 });
      return;
    }
    drawCurve(ctx, plot, (x) => {
      const d = x >= 89.99 ? dev(89.99) : dev(x);
      return d === null ? NaN : deg(d);
    }, { color: p.accent, samples: 240 });
    if (Number.isFinite(dmin)) {
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(box.x, plot.py(deg(dmin)));
      ctx.lineTo(box.x + box.w, plot.py(deg(dmin)));
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'δmin', box.x + box.w - 22, plot.py(deg(dmin)) + 11, { color: p.ink2, size: 12, weight: 600 }, false);
    }
    if (emerges && path.deviation !== null) drawMarker(ctx, plot, s.i1, deg(path.deviation), p.rayTrans, { guides: true });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 2.6, worldHeight: 1.95, animate: false });
  useEffect(invalidate, [s, focused]);

  const setI = (a: number) => setS((prev) => ({ ...prev, i1: clampI(a) }));

  const describe = (st: State) => {
    const pth = prism(rad(st.A), st.n, rad(st.i1));
    if (pth.i2 === null) return `זווית הפגיעה ${st.i1} מעלות. בפאה השנייה זווית הפגיעה ${fmt(deg(pth.r2))} מעלות, והקרן מוחזרת שם החזרה מלאה.`;
    return `זווית הפגיעה ${st.i1} מעלות. הקרן יוצאת מהפאה השנייה בזווית ${fmt(deg(pth.i2))} מעלות, וזווית ההסחה ${fmt(deg(pth.deviation!))} מעלות.`;
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const regionW = graph ? v.w * 0.5 : v.w;
    if (phase === 'down') {
      if (sx > regionW) return;
      drag.current = true;
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = false;
      return;
    }
    if (!drag.current) return;
    const k = Math.min(regionW / 2.6, v.h / 1.95);
    const wx = (sx - regionW / 2) / k;
    const wy = -(sy - v.h / 2 - (graph ? 0 : 6)) / k;
    // the laser sits where the pointer is: the ray runs from it to the hit point
    const d: Vec2 = [bench.hit1[0] - wx, bench.hit1[1] - wy];
    const inward = neg(bench.normal1);
    const ang = Math.atan2(inward[0] * d[1] - inward[1] * d[0], inward[0] * d[0] + inward[1] * d[1]);
    setI(deg(ang));
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') setI(s.i1 + step);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') setI(s.i1 - step);
    else return;
    e.preventDefault();
  };

  const desc = `מנסרת זכוכית משולשת באוויר, זווית הראש ${s.A} מעלות ומקדם השבירה ${s.n.toFixed(2)}. ${describe(s)}${s.construct ? ' האנכים לשתי הפאות ממשיכים לתוך המנסרה ונפגשים בזווית של 180 מעלות פחות זווית הראש.' : ''}${graph ? ` בגרף: זווית ההסחה כפונקציה של זווית הפגיעה, עם מינימום של ${fmt(deg(dmin))} מעלות.` : ''}`;

  return (
    <SimShell
      fig={props.id}
      label={desc}
      canvasRef={canvasRef}
      aspect={graph ? 1.6 : 4 / 3}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => {
        setFocused(true);
        onPointer(e, 'down');
      }}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        visited.current.clear();
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            <b class="q">i₁ = {s.i1}°</b>
          </span>
          <span>
            <b class="q">r₁ = {fmtDeg(path.r1)}</b>
          </span>
          <span>
            <b class="q">r₂ = {fmtDeg(path.r2)}</b>
          </span>
          <span>
            <b class="q">i₂ = {path.i2 === null ? '—' : fmtDeg(path.i2)}</b>
            {path.i2 === null && ' (החזרה מלאה)'}
          </span>
          <span>
            <b class="q">
              r₁ + r₂ = {fmtDeg(path.r1 + path.r2)}
            </b>
          </span>
          <span>
            <b class="q">δ = {path.deviation === null ? '—' : fmtDeg(path.deviation)}</b>
          </span>
          {props.crit && crit !== null && (
            <>
              <span>
                זווית הגבול: <b class="q">θc = {fmtDeg(crit)}</b>
              </span>
              <span>
                הקרן יוצאת כש־<b class="q">{noneOut ? 'אף זווית' : lim! <= 0 ? 'i₁ ≥ 0°' : `i₁ ≥ ${fmtDeg(lim!)}`}</b>
              </span>
            </>
          )}
        </>
      }
      controls={
        <>
          <Slider
            label="זווית הפגיעה i₁"
            min={0}
            max={I_MAX}
            step={1}
            value={s.i1}
            format={(v) => `${v}°`}
            onChange={(v) => {
              setI(v);
              setLive(describe({ ...s, i1: clampI(v) }));
            }}
          />
          {props.pickA !== false && (
            <Slider
              label="זווית הראש A"
              min={A_MIN}
              max={A_MAX}
              step={1}
              value={s.A}
              format={(v) => `${v}°`}
              onChange={(v) => {
                const st = { ...s, A: clampA(v) };
                setS(st);
                setLive(`זווית הראש ${st.A} מעלות. ${describe(st)}`);
              }}
            />
          )}
          {props.pickN && (
            <Slider
              label="מקדם השבירה n"
              min={1.2}
              max={2}
              step={0.01}
              value={s.n}
              format={(v) => v.toFixed(2)}
              onChange={(v) => {
                const st = { ...s, n: clampN(v) };
                setS(st);
                setLive(`מקדם השבירה ${st.n.toFixed(2)}. ${describe(st)}`);
              }}
            />
          )}
          <div class="group" role="group" aria-label="שכבות באיור">
            <Toggle label="האנכים נפגשים" on={s.construct} onChange={(on) => setS({ ...s, construct: on })} />
            <Toggle label="זווית ההסחה" on={s.dev} onChange={(on) => setS({ ...s, dev: on })} />
          </div>
          <p class="hint">גררו את הלייזר, או בחרו את האיור והשתמשו בחצים (עם Shift: בקפיצות של 10°).</p>
        </>
      }
    />
  );
}
