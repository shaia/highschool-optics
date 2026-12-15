/**
 * The critical-angle bench of lesson 4.4: a half-disc block with a laser aimed at the centre of its flat
 * face.
 *
 * From the block side the beam crosses the round face along a radius, so it does not bend there; the only
 * boundary that bends it is the flat face, from the block into air. As the incidence angle grows the
 * refracted ray swings toward the surface and fades while the reflected ray brightens (Fresnel, from
 * physics/refraction); past the critical angle the refracted ray is gone and all the light is reflected.
 * From the air side the same face never reflects totally: the refracted ray stops at the critical angle.
 * An inset graph tracks both shares against the incidence angle, with the critical angle marked.
 *
 * Steps drive it with { angle, from: 'block' | 'air', medium: 'glass' | 'water' | 'diamond' }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { criticalAngle, deg, rad, reflectance, snell } from '~/physics/refraction';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo } from './core/canvas';
import { angleArc, indexTint, laser, medium, normalLine, ray } from './core/optics';
import { drawAxes, drawCurve, drawMarker, makePlot } from './core/plot';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

export const BLOCKS = {
  water: { he: 'מים', n: 1.33 },
  glass: { he: 'זכוכית', n: 1.5 },
  diamond: { he: 'יהלום', n: 2.42 },
} as const;
export type BlockId = keyof typeof BLOCKS;
const BLOCK_IDS = Object.keys(BLOCKS) as BlockId[];

type From = 'block' | 'air';

const TASK_LABEL: Record<string, string> = {
  critical: 'כוונו את הלייזר כך שהקרן השבורה תנוע צמוד לפני הגוש (השתמשו בחצים עם Shift לצעדים של עשירית מעלה).',
  total: 'הגדילו את זווית הפגיעה עד שלא תהיה קרן שבורה בכלל.',
  'from-air': 'שלחו את האור מהאוויר בזווית פגיעה של 80° לפחות. האם יש החזרה מלאה?',
  diamond: 'בחרו יהלום, ומצאו זווית פגיעה קטנה מ־40° שבה האור כבר מוחזר כולו.',
};

interface State {
  /** incidence angle at the flat face [deg], 0–89 */
  angle: number;
  from: From;
  medium: BlockId;
}

export interface CriticalAngleProps {
  id: string;
  angle?: number;
  from?: From;
  medium?: BlockId;
  /** let the student pick the material of the block */
  pickMedium?: boolean;
  tasks?: string[];
}

const initial = (p: CriticalAngleProps): State => ({ angle: p.angle ?? 20, from: p.from ?? 'block', medium: p.medium ?? 'glass' });
const clampAngle = (a: number) => Math.max(0, Math.min(89, Math.round(a * 10) / 10));
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0$/, '');
const isBlock = (x: unknown): x is BlockId => typeof x === 'string' && x in BLOCKS;

/** world geometry [m of figure space]: the centre of the flat face, the block radius, the laser radius */
const O: Vec2 = [-0.62, 0.16];
const BLOCK_R = 0.56;
const LASER_R = 0.74;
const OUT_R = 0.82;

export default function CriticalAngle(props: CriticalAngleProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          angle: typeof st.angle === 'number' ? clampAngle(st.angle) : prev.angle,
          from: st.from === 'block' || st.from === 'air' ? st.from : prev.from,
          medium: isBlock(st.medium) ? st.medium : prev.medium,
        }));
      }),
    [props.id],
  );

  /* ---- physics of the current state */
  const nB = BLOCKS[s.medium].n;
  const n1 = s.from === 'block' ? nB : 1;
  const n2 = s.from === 'block' ? 1 : nB;
  const th1 = rad(s.angle);
  const th2 = snell(n1, n2, th1);
  const R = reflectance(n1, n2, th1);
  const crit = criticalAngle(n1, n2);
  const critDeg = crit === null ? null : deg(crit);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (critDeg !== null && Math.abs(s.angle - critDeg) <= 0.5 && th2 !== null) mark('critical');
    if (critDeg !== null && s.angle >= critDeg + 2) mark('total');
    if (s.from === 'air' && s.angle >= 80) mark('from-air');
    if (s.medium === 'diamond' && s.from === 'block' && th2 === null && s.angle < 40) mark('diamond');
  }, [s, props.id, props.tasks, critDeg, th2]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (x: number, y: number) => toScreen(view, x, y);
    const at = (dx: number, dy: number) => S(O[0] + dx, O[1] + dy);
    // air everywhere, then the half-disc with its flat face up
    ctx.fillStyle = indexTint(p.glassFill, 1);
    ctx.fillRect(0, 0, view.w, view.h);
    const disc: (readonly [number, number])[] = [];
    for (let i = 0; i <= 90; i++) {
      const a = Math.PI + (Math.PI * i) / 90;
      disc.push(at(BLOCK_R * Math.cos(a), BLOCK_R * Math.sin(a)));
    }
    medium(ctx, disc, indexTint(s.medium === 'water' ? p.water : p.glassFill, nB), p.ink2);
    const Os = at(0, 0);
    normalLine(ctx, p, Os, 0, 1, BLOCK_R * view.ppm * 1.15);

    const up = s.from === 'block' ? -1 : 1; // the side the laser is on: below (block) or above (air)
    const Lw: Vec2 = [-LASER_R * Math.sin(th1), up * LASER_R * Math.cos(th1)];
    const Lpt = at(Lw[0], Lw[1]);
    ray(ctx, Lpt, Os, { color: p.ray, power: 1 });
    const reflPt = at(OUT_R * Math.sin(th1), up * OUT_R * Math.cos(th1));
    ray(ctx, Os, reflPt, { color: p.rayRefl, power: R });
    let transPt: readonly [number, number] | null = null;
    if (th2 !== null) {
      transPt = at(OUT_R * Math.sin(th2), -up * OUT_R * Math.cos(th2));
      ray(ctx, Os, transPt, { color: p.rayTrans, power: 1 - R });
    }
    laser(ctx, p, Lpt, Math.atan2(Os[1] - Lpt[1], Os[0] - Lpt[0]), focused);

    // angle arcs from the normal
    if (s.angle >= 2) {
      const nIn = up < 0 ? Math.PI / 2 : -Math.PI / 2;
      const ang = (pt: readonly [number, number]) => Math.atan2(pt[1] - Os[1], pt[0] - Os[0]);
      angleArc(ctx, p, Os, nIn, ang(Lpt), 44, p.ray, 'θ₁');
      if (transPt && deg(th2!) >= 2) angleArc(ctx, p, Os, -nIn, ang(transPt), 44, p.rayTrans, 'θ₂');
    }
    if (th2 === null) label(ctx, p, 'אין קרן שבורה', at(0.3, 0.1)[0], at(0.3, 0.1)[1], { color: p.ink2, size: 13 });

    // medium names: top-left (air) and bottom-left (block); the top-right corner holds the buttons
    label(ctx, p, 'אוויר', 14, 18, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, 'n = 1.00', 14, 36, { color: p.ink2, size: 12, align: 'left', weight: 500 }, false);
    label(ctx, p, BLOCKS[s.medium].he, 14, view.h - 34, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, `n = ${nB.toFixed(2)}`, 14, view.h - 16, { color: p.ink2, size: 12, align: 'left', weight: 500 }, false);

    // inset graph: the share of the light reflected and refracted at the flat face against θ₁
    const left = Math.max(at(0.98, 0)[0], view.w * 0.6);
    const box = { x: left, y: view.h * 0.3, w: view.w - left - 18, h: view.h * 0.52 };
    if (box.w < 80) return;
    const plot = makePlot(
      box,
      { min: 0, max: 90, ticks: [0, 30, 60, 90], label: 'θ₁ (°)' },
      { min: 0, max: 100, ticks: [0, 50, 100], label: 'אחוז מהאור' },
    );
    drawAxes(ctx, plot, p);
    const Rf = (a: number) => 100 * reflectance(n1, n2, rad(a));
    drawCurve(ctx, plot, Rf, { color: p.rayRefl, width: 2.2 });
    drawCurve(ctx, plot, (a) => 100 - Rf(a), { color: p.rayTrans, width: 2.2, dash: [6, 4] });
    if (critDeg !== null) {
      const x = plot.px(critDeg);
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(x, box.y);
      ctx.lineTo(x, box.y + box.h);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'θc', x, box.y - 9, { color: p.ink, size: 12, weight: 700 }, false);
    }
    drawMarker(ctx, plot, s.angle, 100 * R, p.rayRefl, { radius: 4.5 });
    drawMarker(ctx, plot, s.angle, 100 * (1 - R), p.rayTrans, { radius: 4.5 });
    // the legend sits mid-height on the left, where neither curve runs at small angles
    label(ctx, p, 'מוחזר (רציף)', box.x + 8, plot.py(62), { color: p.rayRefl, size: 12, align: 'left' });
    label(ctx, p, 'עובר (מקווקו)', box.x + 8, plot.py(44), { color: p.rayTrans, size: 12, align: 'left' });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 2.8, worldHeight: 1.75, animate: false });
  useEffect(invalidate, [s, focused]);

  const setAngle = (a: number) => setS((prev) => ({ ...prev, angle: clampAngle(a) }));

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const [wx, wy] = toWorld(v, e.clientX - r.left, e.clientY - r.top);
    if (phase === 'down') {
      drag.current = true;
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      drag.current = false;
      setLive(`זווית הפגיעה ${fmt(s.angle)} מעלות.`);
      return;
    }
    if (!drag.current) return;
    const up = s.from === 'block' ? -1 : 1;
    const along = Math.max(0.02, (wy - O[1]) * up);
    setAngle(deg(Math.atan2(Math.max(0, -(wx - O[0])), along)));
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') setAngle(s.angle + step);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') setAngle(s.angle - step);
    else return;
    e.preventDefault();
  };

  const where = s.from === 'block' ? `מתוך ה${BLOCKS[s.medium].he} אל האוויר` : `מהאוויר אל ה${BLOCKS[s.medium].he}`;
  const desc =
    th2 === null
      ? 'אין קרן שבורה: כל האור מוחזר לתוך הגוש.'
      : `הקרן השבורה יוצאת בזווית ${fmt(deg(th2))} מעלות מהאנך ונושאת ${fmt((1 - R) * 100)} אחוזים מהאור. הקרן המוחזרת נושאת ${fmt(R * 100)} אחוזים.`;
  return (
    <SimShell
      fig={props.id}
      label={`גוש בצורת חצי עיגול עשוי ${BLOCKS[s.medium].he}. אלומה פוגעת במרכז הפאה הישרה ${where}, בזווית פגיעה ${fmt(s.angle)} מעלות. ${desc} ${critDeg === null ? 'בכיוון הזה אין זווית גבול.' : `זווית הגבול ${fmt(critDeg)} מעלות.`}`}
      canvasRef={canvasRef}
      aspect={1.6}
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
            זווית הגבול: <b class="q">{critDeg === null ? 'אין' : `θc = ${fmt(critDeg)}°`}</b>
          </span>
          <span>
            מוחזר: <b class="q">{fmt(R * 100)}%</b>
          </span>
          <span>
            עובר: <b class="q">{fmt((1 - R) * 100)}%</b>
          </span>
        </>
      }
      controls={
        <>
          <Slider
            label="זווית הפגיעה"
            min={0}
            max={89}
            step={0.1}
            value={s.angle}
            format={(v) => `${fmt(v)}°`}
            onChange={(v) => {
              setAngle(v);
              setLive(`זווית הפגיעה ${fmt(v)} מעלות.`);
            }}
          />
          <div class="group" role="group" aria-label="מאיזה צד מגיע האור">
            <Toggle label="האור מתוך הגוש" on={s.from === 'block'} onChange={() => setS({ ...s, from: 'block' })} />
            <Toggle label="האור מהאוויר" on={s.from === 'air'} onChange={() => setS({ ...s, from: 'air' })} />
          </div>
          {props.pickMedium !== false && (
            <div class="group" role="group" aria-label="החומר של הגוש">
              <span class="group-label">הגוש:</span>
              {BLOCK_IDS.map((m) => (
                <Toggle
                  key={m}
                  label={BLOCKS[m].he}
                  on={s.medium === m}
                  onChange={() => {
                    setS({ ...s, medium: m });
                    const c = criticalAngle(BLOCKS[m].n, 1)!;
                    setLive(`גוש ${BLOCKS[m].he}, מקדם שבירה ${BLOCKS[m].n}, זווית גבול ${fmt(deg(c))} מעלות.`);
                  }}
                />
              ))}
            </div>
          )}
        </>
      }
    />
  );
}
