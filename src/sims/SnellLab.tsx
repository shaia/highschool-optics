/**
 * The semicircular-block experiment of lesson 4.2, with its graph.
 *
 * Left: a laser on a protractor ring is aimed at the centre of the flat face of a half-disc block. The ray
 * that enters travels along a radius, so it leaves the round side along the normal and is not bent again:
 * the protractor reads θ₂ directly. The light can also be sent in through the round side (side 'curved'),
 * and "send it back" turns the laser around onto the refracted ray, with the forward path left dashed
 * behind it: the reversed ray retraces it.
 *
 * Right: every saved reading becomes a point of sin θ₂ against sin θ₁, with the least-squares line through
 * the origin and the index from its slope. A careless reading (±4°) can be saved on purpose.
 *
 * Physics: physics/refraction (snell, reflectance) and physics/snell-data (readings, fit, reversal).
 * Steps drive it with { material, angle, side, preset: 'demo' | 'demo-noisy' | 'clear', ghost }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { deg, N, rad, reflectance, snell } from '~/physics/refraction';
import { fitThroughOrigin, indexFromSlope, measuredTheta2, sinPoints, type Reading } from '~/physics/snell-data';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo } from './core/canvas';
import { withAlpha } from './core/ink';
import { angleArc, indexTint, laser, medium, normalLine, ray, type Pt } from './core/optics';
import { drawAxes, drawCurve, insetBox, makePlot } from './core/plot';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';
import './snell-lab.css';

export const BLOCKS = {
  perspex: { he: 'פרספקס', n: N.perspex },
  glass: { he: 'זכוכית', n: N.glass },
  water: { he: 'מים', n: N.water },
  unknown: { he: 'חומר לא ידוע', n: 1.6 },
} as const;
export type BlockId = keyof typeof BLOCKS;
const BLOCK_IDS = Object.keys(BLOCKS) as BlockId[];

type Side = 'flat' | 'curved';

/** the error of a careless reading of θ₂ [deg] */
const CARELESS_DEG = 4;
const MAX_POINTS = 12;

const TASK_LABEL: Record<string, string> = {
  save3: 'שמרו לפחות שלוש מדידות בזוויות פגיעה שונות.',
  zero: 'כוונו את הלייזר לזווית פגיעה 0. האם הקרן נשברת?',
  fit: 'מדדו לפחות חמש נקודות לחומר הלא ידוע, וקראו את מקדם השבירה מהשיפוע.',
  outlier: 'שמרו מדידה אחת בקריאה לא זהירה, ואז מחקו אותה. מה קרה לשיפוע?',
  reverse: 'לחצו "שלחו את האור בחזרה" ובדקו לאן יוצאת הקרן.',
  'reverse-new': 'גם בלי הכפתור: הכניסו את האור דרך הצד המעוגל בזווית 30° וקראו את זווית היציאה לאוויר.',
};

interface Point extends Reading {
  careless: boolean;
  /** saved by the student, not loaded by a step */
  own: boolean;
}

interface State {
  material: BlockId;
  /** the angle of the laser to the normal [deg]: in air for side 'flat', inside the block for 'curved' */
  angle: number;
  side: Side;
  careless: boolean;
  points: Point[];
  /** the forward path left behind when the light is sent back: the incidence angle in air [deg] */
  ghost: number | null;
}

export interface SnellLabProps {
  id: string;
  material?: BlockId;
  angle?: number;
  side?: Side;
  /** let the student pick the block */
  pickMaterial?: boolean;
  /** show the "careless reading" switch */
  noise?: boolean;
  /** start with the demo readings */
  preset?: 'demo' | 'demo-noisy';
  tasks?: string[];
}

const isBlock = (x: unknown): x is BlockId => typeof x === 'string' && x in BLOCKS;
const clampAngle = (a: number) => Math.max(0, Math.min(85, a));
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0+$/, '');

/** Readings a careful student takes at 10°, 20°, …, 80°; 'demo-noisy' misreads the one at 50°. */
function demo(material: BlockId, noisy: boolean): Point[] {
  const n = BLOCKS[material].n;
  return [10, 20, 30, 40, 50, 60, 70, 80].map((a) => {
    const careless = noisy && a === 50;
    return { th1: rad(a), th2: measuredTheta2(1, n, rad(a), careless ? CARELESS_DEG : 0)!, careless, own: false };
  });
}

const initial = (p: SnellLabProps): State => {
  const material = p.material ?? 'perspex';
  return {
    material,
    angle: p.angle ?? 30,
    side: p.side ?? 'flat',
    careless: false,
    points: p.preset ? demo(material, p.preset === 'demo-noisy') : [],
    ghost: null,
  };
};

export default function SnellLab(props: SnellLabProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const removedCareless = useRef(false);
  /** the tasks count what the student did, not what a step set */
  const pressedBack = useRef(false);
  const userMoved = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        userMoved.current = false;
        setS((prev) => {
          const material = isBlock(st.material) ? st.material : prev.material;
          let points = prev.points;
          if (st.preset === 'demo' || st.preset === 'demo-noisy') points = demo(material, st.preset === 'demo-noisy');
          else if (st.preset === 'clear' || material !== prev.material) points = [];
          const side = st.side === 'flat' || st.side === 'curved' ? st.side : prev.side;
          const angle = typeof st.angle === 'number' ? clampAngle(st.angle) : prev.angle;
          // { ghost: θ1 } shows the forward path at θ1 and sends the light back along its refracted ray
          if (typeof st.ghost === 'number') {
            const t2 = snell(1, BLOCKS[material].n, rad(st.ghost));
            return { ...prev, material, points, side: 'curved', angle: t2 === null ? angle : deg(t2), ghost: st.ghost };
          }
          return { ...prev, material, points, side, angle, ghost: null };
        });
      }),
    [props.id],
  );

  /* ---- the physics of the current state */
  const n = BLOCKS[s.material].n;
  const nIn = s.side === 'flat' ? 1 : n;
  const nOut = s.side === 'flat' ? n : 1;
  const th1 = rad(s.angle);
  const th2 = snell(nIn, nOut, th1);
  const R = reflectance(nIn, nOut, th1);
  const fitted = s.points.length >= 2 ? fitThroughOrigin(sinPoints(s.points)) : NaN;
  const nFit = indexFromSlope(fitted);
  const hidden = s.material === 'unknown';

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    const own = s.points.filter((q) => q.own);
    if (new Set(own.map((q) => Math.round(deg(q.th1)))).size >= 3) mark('save3');
    if (userMoved.current && s.side === 'flat' && s.angle === 0) mark('zero');
    if (s.material === 'unknown' && own.length >= 5) mark('fit');
    if (removedCareless.current) mark('outlier');
    if (pressedBack.current && s.ghost !== null && s.side === 'curved') mark('reverse');
    if (userMoved.current && s.ghost === null && s.side === 'curved' && Math.abs(s.angle - 30) < 0.01) mark('reverse-new');
  }, [s, props.id, props.tasks]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    /* ------------------------------------------------ the bench (left part) */
    const benchW = w * 0.54;
    // sized so the laser body (34 px long) stays inside the stage at 0° from either side
    const O: Pt = [benchW * 0.5, h * 0.5];
    const Rb = Math.min(h * 0.27, benchW * 0.36);
    const Rp = Rb * 1.16;
    const Rl = Rp + 18;
    const at = (r: number, a: number, down: boolean): Pt => [O[0] + r * Math.sin(a), O[1] + (down ? 1 : -1) * r * Math.cos(a)];

    // protractor ring: ticks every 5°, numbers every 30°, measured from the normal above and below
    ctx.save();
    ctx.strokeStyle = p.ink3;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(O[0], O[1], Rp, 0, Math.PI * 2);
    ctx.stroke();
    for (let k = 0; k < 72; k++) {
      const a = (k * Math.PI) / 36;
      const len = k % 6 === 0 ? 10 : k % 2 === 0 ? 6 : 3;
      ctx.beginPath();
      ctx.moveTo(O[0] + Rp * Math.sin(a), O[1] - Rp * Math.cos(a));
      ctx.lineTo(O[0] + (Rp - len) * Math.sin(a), O[1] - (Rp - len) * Math.cos(a));
      ctx.stroke();
    }
    ctx.restore();
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      const fromNormal = Math.round(deg(Math.min(a % Math.PI, Math.PI - (a % Math.PI))));
      const lx = O[0] + (Rp + 13) * Math.sin(a);
      const ly = O[1] - (Rp + 13) * Math.cos(a);
      label(ctx, p, `${fromNormal}°`, lx, ly, { color: p.ink3, size: 10, weight: 500 }, false);
    }

    // the block: a half disc below the flat face
    const disc: Pt[] = [];
    for (let i = 0; i <= 90; i++) {
      const a = Math.PI + (Math.PI * i) / 90;
      disc.push([O[0] + Rb * Math.cos(a), O[1] - Rb * Math.sin(a)]);
    }
    medium(ctx, disc, indexTint(s.material === 'water' ? p.water : p.glassFill, n), p.ink2);
    normalLine(ctx, p, O, 0, 1, Rp + 4);

    // the dashed forward path left behind when the light was sent back
    if (s.ghost !== null && s.side === 'curved') {
      const g1 = rad(s.ghost);
      const g2 = snell(1, n, g1);
      ctx.save();
      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = withAlpha(p.ink2, 0.8);
      ctx.lineWidth = 6;
      ctx.globalAlpha = 0.35;
      const a = at(Rl, -g1, false);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(O[0], O[1]);
      if (g2 !== null) {
        const b = at(Rp + 18, g2, true);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
      ctx.restore();
    }

    let L: Pt;
    let outEnd: Pt | null = null;
    let reflEnd: Pt;
    if (s.side === 'flat') {
      // laser above, on the left; the refracted ray runs down a radius and leaves the round side unbent
      L = at(Rl, -th1, false);
      ray(ctx, L, O, { color: p.ray, power: 1 });
      reflEnd = at(Rp - 6, th1, false);
      ray(ctx, O, reflEnd, { color: p.rayRefl, power: R });
      if (th2 !== null) {
        outEnd = at(Rp + 18, th2, true);
        ray(ctx, O, outEnd, { color: p.rayTrans, power: 1 - R, every: 70 });
      }
    } else {
      // laser below, on the right; the ray enters the round side along a radius and meets the flat face at O
      L = at(Rl, th1, true);
      ray(ctx, L, O, { color: p.ray, power: 1, every: 70 });
      reflEnd = at(Rb - 4, -th1, true);
      ray(ctx, O, reflEnd, { color: p.rayRefl, power: R });
      if (th2 !== null) {
        outEnd = at(Rp + 18, -th2, false);
        ray(ctx, O, outEnd, { color: p.rayTrans, power: 1 - R });
      }
    }
    laser(ctx, p, L, Math.atan2(O[1] - L[1], O[0] - L[0]), focused);

    if (s.angle >= 2) {
      const up = -Math.PI / 2;
      const down = Math.PI / 2;
      const ang = (pt: Pt) => Math.atan2(pt[1] - O[1], pt[0] - O[0]);
      if (s.side === 'flat') {
        angleArc(ctx, p, O, up, ang(L), 40, p.ray, 'θ₁');
        if (outEnd) angleArc(ctx, p, O, down, ang(outEnd), 52, p.rayTrans, 'θ₂');
      } else {
        angleArc(ctx, p, O, down, ang(L), 52, p.ray, 'θ₁');
        if (outEnd) angleArc(ctx, p, O, up, ang(outEnd), 40, p.rayTrans, 'θ₂');
      }
    }
    // names, bottom-left of the bench (the top-right corner belongs to the reset and fullscreen buttons)
    label(ctx, p, 'אוויר', 12, 18, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, BLOCKS[s.material].he, 12, h - 34, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, hidden ? 'n = ?' : `n = ${n.toFixed(2)}`, 12, h - 16, { color: p.ink2, size: 12, align: 'left', weight: 500 }, false);
    if (th2 === null) label(ctx, p, 'אין קרן שבורה: כל האור מוחזר', O[0], 16, { color: p.accent, size: 12 });

    /* ------------------------------------------------ the graph (right part) */
    const outer = { x: benchW, y: 0, w: w - benchW, h };
    const box = insetBox(outer, { l: 58, r: 16, t: 50, b: 50 });
    const side = Math.min(box.w, box.h);
    const sq = { x: box.x + (box.w - side) / 2, y: box.y + (box.h - side) / 2, w: side, h: side };
    const ticks = [0, 0.25, 0.5, 0.75, 1];
    const f2 = (v: number) => (v === 0 ? '0' : v === 1 ? '1' : v.toFixed(2));
    const plot = makePlot(sq, { min: 0, max: 1, ticks, format: f2, label: 'sin θ₁' }, { min: 0, max: 1, ticks, format: f2, label: 'sin θ₂' });
    drawAxes(ctx, plot, p);
    if (Number.isFinite(fitted)) {
      drawCurve(ctx, plot, (x) => fitted * x, { color: p.ink2, width: 1.8, dash: [7, 5] });
      label(ctx, p, `שיפוע ${fitted.toFixed(3)}`, sq.x + sq.w - 6, plot.py(0.06), { color: p.ink2, size: 12, align: 'right' });
    }
    for (const q of s.points) {
      const x = plot.px(Math.sin(q.th1));
      const y = plot.py(Math.sin(q.th2));
      ctx.save();
      if (q.careless) {
        // a careless reading is a hollow square: shape, not colour, tells it apart
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 2;
        ctx.strokeRect(x - 5, y - 5, 10, 10);
      } else {
        ctx.fillStyle = p.accent;
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // the reading the laser gives now, before it is saved: a hollow ring
    if (s.side === 'flat' && th2 !== null) {
      ctx.save();
      ctx.strokeStyle = p.rayTrans;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(plot.px(Math.sin(th1)), plot.py(Math.sin(th2)), 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (s.points.length === 0) label(ctx, p, 'שמרו מדידה כדי להוסיף נקודה', sq.x + sq.w / 2, sq.y + sq.h * 0.3, { color: p.ink3, size: 12 });
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s, focused]);

  const setAngle = (a: number, say = false) => {
    const angle = clampAngle(Math.round(a));
    userMoved.current = true;
    setS((prev) => ({ ...prev, angle, ghost: null }));
    if (say) setLive(`הזווית ${angle} מעלות.`);
  };

  const save = () => {
    if (s.side !== 'flat') {
      setLive('מדידות לגרף נשמרות כשהאור נכנס דרך הפאה השטוחה.');
      return;
    }
    if (s.points.length >= MAX_POINTS) {
      setLive('הטבלה מלאה. מחקו מדידה כדי להוסיף.');
      return;
    }
    const t2 = measuredTheta2(1, n, th1, s.careless ? CARELESS_DEG : 0);
    if (t2 === null) return;
    const pt: Point = { th1, th2: t2, careless: s.careless, own: true };
    setS({ ...s, points: [...s.points, pt], careless: false });
    setLive(`נשמרה מדידה: זווית פגיעה ${fmt(s.angle)}, זווית שבירה ${fmt(deg(t2))} מעלות${s.careless ? ', בקריאה לא זהירה' : ''}.`);
  };

  const removeLast = () => {
    const last = s.points.at(-1);
    if (!last) return;
    if (last.careless) removedCareless.current = true;
    setS({ ...s, points: s.points.slice(0, -1) });
    setLive('המדידה האחרונה נמחקה.');
  };

  const sendBack = () => {
    if (s.side !== 'flat' || th2 === null) return;
    pressedBack.current = true;
    setS({ ...s, side: 'curved', angle: deg(th2), ghost: s.angle });
    setLive(`האור נשלח בחזרה לאורך הקרן השבורה, בזווית ${fmt(deg(th2))} מעלות בתוך הגוש. הוא יוצא לאוויר בזווית ${fmt(s.angle)} מעלות, בדיוק במסלול שממנו הגיע.`);
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') setAngle(s.angle + step, true);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') setAngle(s.angle - step, true);
    else if (e.key === 'Enter' || e.key === ' ') save();
    else return;
    e.preventDefault();
  };

  const where = s.side === 'flat' ? 'מהאוויר דרך הפאה השטוחה' : 'מתוך הגוש, דרך הצד המעוגל';
  const desc =
    th2 === null
      ? 'אין קרן שבורה: כל האור מוחזר בפאה השטוחה.'
      : `הקרן השבורה יוצאת בזווית ${fmt(deg(th2))} מעלות מהאנך${s.ghost !== null && s.side === 'curved' ? `, בדיוק לאורך המסלול המקווקו של הקרן המקורית, שהגיעה בזווית ${fmt(s.ghost)} מעלות` : ''}.`;
  const graphDesc = s.points.length ? ` בגרף ${s.points.length} נקודות${Number.isFinite(fitted) ? `, והשיפוע של הקו המתאים ${fitted.toFixed(3)}` : ''}.` : '';

  return (
    <SimShell
      fig={props.id}
      label={`גוש ${BLOCKS[s.material].he} בצורת חצי עיגול על מד זווית. אלומת לייזר מגיעה ${where} אל מרכז הפאה השטוחה, בזווית ${fmt(s.angle)} מעלות מהאנך. ${desc}${graphDesc}`}
      canvasRef={canvasRef}
      aspect={1.75}
      live={live}
      tasks={tasks}
      onKeyDown={onKey}
      onPointerDown={() => setFocused(true)}
      onReset={() => {
        removedCareless.current = false;
        pressedBack.current = false;
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            <b class="q">θ₁ = {fmt(s.angle)}°</b>
          </span>
          <span>
            <b class="q">θ₂ = {th2 === null ? '—' : `${fmt(deg(th2))}°`}</b>
          </span>
          <span>
            <b class="q">
              n<sub>1</sub> = {hidden && s.side === 'curved' ? '?' : nIn.toFixed(2)}, n<sub>2</sub> = {hidden && s.side === 'flat' ? '?' : nOut.toFixed(2)}
            </b>
          </span>
          {Number.isFinite(fitted) && (
            <span>
              שיפוע: <b class="q">{fitted.toFixed(3)}</b>, ולכן <b class="q" dir="ltr">n = 1/{fitted.toFixed(3)} = {nFit.toFixed(2)}</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <Slider
            label={s.side === 'flat' ? 'זווית הפגיעה באוויר' : 'זווית הפגיעה בתוך הגוש'}
            min={0}
            max={85}
            step={1}
            value={s.angle}
            format={(v) => `${fmt(v)}°`}
            onChange={(v) => setAngle(v, true)}
          />
          <div class="group" role="group" aria-label="מאיזה צד נכנס האור">
            <Toggle
              label="האור נכנס דרך הפאה השטוחה"
              on={s.side === 'flat'}
              onChange={() => {
                userMoved.current = true;
                setS({ ...s, side: 'flat', ghost: null });
              }}
            />
            <Toggle
              label="האור נכנס דרך הצד המעוגל"
              on={s.side === 'curved'}
              onChange={() => {
                userMoved.current = true;
                setS({ ...s, side: 'curved', ghost: null });
              }}
            />
          </div>
          {props.pickMaterial !== false && (
            <div class="group" role="group" aria-label="החומר של הגוש">
              <span class="group-label">הגוש:</span>
              {BLOCK_IDS.map((m) => (
                <Toggle
                  key={m}
                  label={BLOCKS[m].he}
                  on={s.material === m}
                  onChange={() => {
                    if (m !== s.material) setS({ ...s, material: m, points: [], ghost: null });
                    setLive(`הגוש עכשיו מ${BLOCKS[m].he}. הטבלה רוקנה.`);
                  }}
                />
              ))}
            </div>
          )}
          <div class="group" role="group" aria-label="מדידות">
            <button type="button" class="toggle" onClick={save} disabled={s.side !== 'flat' || th2 === null}>
              שמירת מדידה
            </button>
            <button type="button" class="toggle" onClick={removeLast} disabled={s.points.length === 0}>
              מחיקת המדידה האחרונה
            </button>
            <button
              type="button"
              class="toggle"
              onClick={() => {
                setS({ ...s, points: [] });
                setLive('הטבלה רוקנה.');
              }}
              disabled={s.points.length === 0}
            >
              ניקוי הטבלה
            </button>
            <button type="button" class="toggle" onClick={sendBack} disabled={s.side !== 'flat' || th2 === null || s.angle === 0}>
              שלחו את האור בחזרה
            </button>
          </div>
          {props.noise && (
            <Toggle
              label="המדידה הבאה: קריאה לא זהירה"
              on={s.careless}
              onChange={(v) => {
                setS({ ...s, careless: v });
                setLive(v ? `המדידה הבאה תיקרא בשגיאה של ${CARELESS_DEG} מעלות.` : 'המדידה הבאה תיקרא בזהירות.');
              }}
            />
          )}
          {s.points.length > 0 && (
            <table class="snell-table">
              <caption>המדידות (θ₂ נקראת במד הזווית בדיוק של חצי מעלה)</caption>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">θ₁</th>
                  <th scope="col">θ₂</th>
                  <th scope="col">sin θ₁</th>
                  <th scope="col">sin θ₂</th>
                  <th scope="col">θ₁ / θ₂</th>
                  <th scope="col">sin θ₁ / sin θ₂</th>
                </tr>
              </thead>
              <tbody>
                {s.points.map((q, i) => (
                  <tr key={i} class={q.careless ? 'careless' : ''}>
                    <td>
                      {i + 1}
                      {q.careless ? ' *' : ''}
                    </td>
                    <td>{fmt(deg(q.th1))}°</td>
                    <td>{fmt(deg(q.th2))}°</td>
                    <td>{Math.sin(q.th1).toFixed(3)}</td>
                    <td>{Math.sin(q.th2).toFixed(3)}</td>
                    <td>{q.th2 > 0 ? (q.th1 / q.th2).toFixed(2) : '—'}</td>
                    <td>{q.th2 > 0 ? (Math.sin(q.th1) / Math.sin(q.th2)).toFixed(2) : '—'}</td>
                  </tr>
                ))}
              </tbody>
              {s.points.some((q) => q.careless) && (
                <tfoot>
                  <tr>
                    <td colSpan={7}>* קריאה לא זהירה (ריבוע חלול בגרף)</td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}
        </>
      }
    />
  );
}
