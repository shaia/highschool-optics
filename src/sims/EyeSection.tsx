/**
 * The eye in cross-section (lesson 1.1). Light from a tree (or any object) enters through the cornea and the
 * pupil; the cornea bends the rays most of the way and the lens finishes the job, so all the rays from one
 * point of the object meet at one point of the retina. Rays from the top of the object meet low on the
 * retina: the image there is small and upside down. The retina's cells turn the light into signals that the
 * optic nerve carries to the brain.
 *
 * The object is drawn closer and smaller than it really is, along the same lines of sight (the angles are
 * true, the distances are not). The student moves it (drag, or the arrow keys), switches the lens off to see
 * the rays miss each other on the retina (a blurred patch), and lights up each part of the eye.
 * Physics: retinaImageSize, retinaPoint, eyeRay, EYE_SKETCH (physics/seeing). No lens maths: that is chapter 5.
 * Steps drive it with { u, h, lens, part: 'cornea' | 'lens' | 'retina' | 'nerve' | null, signals }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { EYE_SKETCH, eyeRay, retinaImageSize, retinaPoint } from '~/physics/seeing';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { objectArrow, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

type Part = 'cornea' | 'lens' | 'retina' | 'nerve';
const PARTS: Part[] = ['cornea', 'lens', 'retina', 'nerve'];
const PART_HE: Record<Part, string> = { cornea: 'קרנית', lens: 'עדשה', retina: 'רשתית', nerve: 'עצב הראייה' };
const PART_WHAT: Record<Part, string> = {
  cornea: 'הקרנית: השכבה השקופה שבחזית העין. היא מכופפת את הקרניים יותר מכל חלק אחר.',
  lens: 'העדשה: גוף שקוף וגמיש מאחורי האישון. היא משלימה את הכיפוף, כך שהקרניים נפגשות בדיוק על הרשתית.',
  retina: 'הרשתית: שכבת תאים בדופן האחורית של העין. התאים הופכים את האור לאותות חשמליים.',
  nerve: 'עצב הראייה: מוביל את האותות מהרשתית אל המוח.',
};

const TASK_LABEL: Record<string, string> = {
  far: 'הרחיקו את העץ ליותר מ־20 מטר. מה קרה לתמונה על הרשתית?',
  'no-lens': 'כבו את העדשה. האם הקרניים מנקודה אחת עדיין נפגשות על הרשתית?',
  parts: 'עברו על ארבעת החלקים של העין, אחד אחרי השני.',
};

/** world window [mm] */
const X0 = -44;
const X1 = 34;
const W = X1 - X0;
const H = 40;
const PUPIL = 2;
const ENTRIES = [-1.6, 0, 1.6];
/** the drawn object stays inside ±TIP_MAX mm */
const TIP_MAX = 15;
const OBJ_X = -40;

interface State {
  /** distance [m] and height [m] of the object */
  u: number;
  h: number;
  lens: boolean;
  part: Part | null;
  signals: boolean;
}

export interface EyeSectionProps {
  id: string;
  u?: number;
  h?: number;
  lens?: boolean;
  part?: Part | null;
  signals?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const clampU = (u: number) => clamp(Math.round(u * 2) / 2, 1, 50);
const clampH = (h: number) => clamp(Math.round(h * 10) / 10, 0.5, 10);
const mm = (x: number) => (x >= 10 ? x.toFixed(0) : x >= 1 ? x.toFixed(1) : x.toFixed(2));

const initial = (p: EyeSectionProps): State => ({
  u: clampU(p.u ?? 10),
  h: clampH(p.h ?? 4),
  lens: p.lens ?? true,
  part: p.part ?? null,
  signals: p.signals ?? false,
});

export default function EyeSection(props: EyeSectionProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef<{ x: number; y: number; u: number; h: number } | null>(null);
  const seenParts = useRef(new Set<Part>());
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          u: typeof st.u === 'number' ? clampU(st.u) : prev.u,
          h: typeof st.h === 'number' ? clampH(st.h) : prev.h,
          lens: typeof st.lens === 'boolean' ? st.lens : prev.lens,
          part: st.part === null || (typeof st.part === 'string' && (PARTS as string[]).includes(st.part)) ? (st.part as Part | null) : prev.part,
          signals: typeof st.signals === 'boolean' ? st.signals : prev.signals,
        }));
      }),
    [props.id],
  );

  /* ---- physics */
  const alpha = s.h / s.u;
  const img = retinaImageSize(s.h, s.u) * 1000; // mm
  const top = retinaPoint(alpha);
  const base = retinaPoint(0);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.u > 20) mark('far');
    if (!s.lens) mark('no-lens');
    if (s.part) seenParts.current.add(s.part);
    if (seenParts.current.size === PARTS.length) mark('parts');
  }, [s]);

  const view = (v: View): View => ({ ...v, ox: (X0 + X1) / 2, oy: 0, ppm: Math.min(v.w / W, v.h / H) });

  const draw = ({ ctx, view: v0, palette: p }: FrameInfo) => {
    const V = view(v0);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const e = EYE_SKETCH;
    const hi = (part: Part) => s.part === part;
    const C = S([e.centre, 0]);
    const k = V.ppm;

    // the axis
    ctx.save();
    ctx.strokeStyle = withAlpha(p.ink3, 0.6);
    ctx.setLineDash([10, 4, 2, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(S([X0 + 1, 0])[0], C[1]);
    ctx.lineTo(S([e.retina + 1, 0])[0], C[1]);
    ctx.stroke();
    ctx.restore();

    // the eyeball, the retina on the inside of its back, the optic nerve
    ctx.save();
    ctx.fillStyle = withAlpha(p.glassFill, 0.25);
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(C[0], C[1], e.ball * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = hi('retina') ? p.accent : p.neg;
    ctx.lineWidth = hi('retina') ? 5 : 3;
    ctx.beginPath();
    ctx.arc(C[0], C[1], e.retinaR * k, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    ctx.restore();
    const n0 = S([e.retina - 0.5, -1.5]);
    const n1 = S([X1 - 3, -6]);
    ctx.save();
    ctx.strokeStyle = hi('nerve') ? p.accent : p.ink2;
    ctx.lineWidth = hi('nerve') ? 9 : 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(n0[0], n0[1]);
    ctx.quadraticCurveTo(S([e.retina + 4, -2])[0], S([e.retina + 4, -2])[1], n1[0], n1[1]);
    ctx.stroke();
    ctx.restore();

    // the cornea: a clear cap in front
    ctx.save();
    ctx.strokeStyle = hi('cornea') ? p.accent : p.ink;
    ctx.lineWidth = hi('cornea') ? 4 : 2.4;
    ctx.fillStyle = withAlpha(p.glassFill, 0.6);
    const rc = 7.8;
    const cc = S([rc, 0]);
    const span = Math.asin(6 / rc);
    ctx.beginPath();
    ctx.arc(cc[0], cc[1], rc * k, Math.PI - span, Math.PI + span);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // the iris with the pupil between its halves
    for (const sgn of [1, -1]) {
      const a = S([3.2, sgn * PUPIL]);
      const b = S([3.2, sgn * 6.2]);
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.restore();
    }

    // the lens
    const Lc = S([e.lens, 0]);
    ctx.save();
    ctx.setLineDash(s.lens ? [] : [4, 4]);
    ctx.strokeStyle = hi('lens') ? p.accent : p.ink;
    ctx.lineWidth = hi('lens') ? 4 : 2;
    ctx.fillStyle = s.lens ? withAlpha(p.glassFill, 0.85) : 'transparent';
    ctx.beginPath();
    ctx.ellipse(Lc[0], Lc[1], 1.9 * k, 4.6 * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // the object, drawn closer along the same lines of sight
    const D = Math.min(e.nodal - OBJ_X, TIP_MAX / alpha);
    const xo = e.nodal - D;
    const tip: Vec2 = [xo, alpha * D];
    objectArrow(ctx, p, S([xo, 0]), S(tip), 'object', focused);
    const tl = S([xo, alpha * D + 2.2]);
    label(ctx, p, 'עץ (לא בקנה מידה)', tl[0] + 6, tl[1], { color: p.ink2, size: 12, weight: 700 });

    // rays from the top and from the foot of the object
    const fromPoint = (a: number, from: Vec2, power: number) => {
      for (const y of ENTRIES) {
        const [P0, P1, P2] = eyeRay(a, y, s.lens);
        const c0 = [P0[0] - 0.15, P0[1]] as Vec2;
        ray(ctx, S(from), S(c0), { color: p.ray, width: 1.8, every: 120, power });
        ray(ctx, S(c0), S(P1), { color: p.rayTrans, width: 1.8, every: 0, power });
        ray(ctx, S(P1), S(P2), { color: p.rayTrans, width: 1.8, every: 60, power });
      }
    };
    fromPoint(alpha, tip, 1);
    fromPoint(0, [xo, 0], 0.35);

    // the image on the retina: a small inverted arrow (or a blurred patch without the lens)
    if (s.lens) {
      objectArrow(ctx, p, S(base), S(top), 'real');
      const il = S([top[0] - 4, top[1] - 1.8]);
      label(ctx, p, 'תמונה הפוכה', il[0], il[1], { color: p.accent, size: 12, weight: 700 });
    } else {
      const ys = ENTRIES.map((y) => eyeRay(alpha, y, false)[2]);
      const a = S(ys[0]);
      const b = S(ys[ys.length - 1]);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.accent, 0.5);
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.restore();
      const il = S([top[0] - 4, top[1] - 2.2]);
      label(ctx, p, 'כתם מטושטש', il[0], il[1], { color: p.accent, size: 12, weight: 700 });
    }

    // signals to the brain
    if (s.signals) {
      for (let i = 0; i < 3; i++) {
        const t0 = 0.2 + i * 0.27;
        const q0 = [n0[0] + (n1[0] - n0[0]) * t0, n0[1] + (n1[1] - n0[1]) * t0 - 9];
        const q1 = [n0[0] + (n1[0] - n0[0]) * (t0 + 0.18), n0[1] + (n1[1] - n0[1]) * (t0 + 0.18) - 9];
        arrow(ctx, q0[0], q0[1], q1[0], q1[1], { color: p.accent, width: 2, head: 8 });
      }
      label(ctx, p, 'אותות אל המוח', n1[0] - 18, n1[1] + 18, { color: p.accent, size: 12, weight: 700 });
    }

    // part names, away from the top-right corner
    const tag = (part: Part, at: Vec2) => {
      const q = S(at);
      label(ctx, p, PART_HE[part], q[0], q[1], { color: hi(part) ? p.accent : p.ink2, size: 12, weight: 700 });
    };
    tag('cornea', [-1.5, -8.5]);
    tag('lens', [e.lens + 0.5, -7.2]);
    tag('retina', [e.centre + 7, 10.2]);
    tag('nerve', [X1 - 6, -9.8]);

    label(ctx, p, s.part ? PART_WHAT[s.part] : s.lens ? 'הקרניים מכל נקודה בעץ נפגשות בנקודה אחת על הרשתית' : 'בלי העדשה הקרניים לא נפגשות על הרשתית: התמונה מטושטשת', 14, v0.h - 14, { color: p.ink, size: 12, weight: 700, align: 'left' });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: W, worldHeight: H, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) =>
    `עץ בגובה ${st.h} מטר במרחק ${st.u} מטר. ${st.lens ? `התמונה על הרשתית הפוכה, וגובהה ${mm(retinaImageSize(st.h, st.u) * 1000)} מילימטר.` : 'בלי העדשה הקרניים מכל נקודה לא נפגשות על הרשתית, והתמונה מטושטשת.'}`;
  const set = (next: State) => {
    setS(next);
    setLive(describe(next));
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const w = toWorld(view(v), e.clientX - r.left, e.clientY - r.top);
    if (phase === 'down') {
      if (w[0] > 0) return;
      drag.current = { x: w[0], y: w[1], u: s.u, h: s.h };
      setFocused(true);
      c.setPointerCapture(e.pointerId);
      return;
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    const d = drag.current;
    if (!d) return;
    // left: farther (each 10 mm doubles the distance); up: taller
    const u = clampU(d.u * 2 ** ((d.x - w[0]) / 10));
    const h = clampH(d.h * 2 ** ((w[1] - d.y) / 8));
    setS((prev) => ({ ...prev, u, h }));
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    let next: State | null = null;
    if (e.key === 'ArrowLeft') next = { ...s, u: clampU(s.u + step) };
    if (e.key === 'ArrowRight') next = { ...s, u: clampU(s.u - step) };
    if (e.key === 'ArrowUp') next = { ...s, h: clampH(s.h + (e.shiftKey ? 1 : 0.5)) };
    if (e.key === 'ArrowDown') next = { ...s, h: clampH(s.h - (e.shiftKey ? 1 : 0.5)) };
    if (!next) return;
    e.preventDefault();
    setFocused(true);
    set(next);
  };

  return (
    <SimShell
      fig={props.id}
      label={`חתך של העין. אור מעץ נכנס דרך הקרנית והאישון, עובר בעדשה ומגיע לרשתית. ${describe(s)}${s.part ? ` ${PART_WHAT[s.part]}` : ''}`}
      canvasRef={canvasRef}
      aspect={W / H}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        seenParts.current.clear();
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            המרחק לעץ: <b class="q"><bdi dir="ltr">{s.u} m</bdi></b>
          </span>
          <span>
            גובה העץ: <b class="q"><bdi dir="ltr">{s.h} m</bdi></b>
          </span>
          <span>
            גובה התמונה על הרשתית: <b class="q">{s.lens ? <bdi dir="ltr">{mm(img)} mm</bdi> : 'אין תמונה חדה'}</b>
          </span>
          <span>
            התמונה: <b class="q">{s.lens ? 'הפוכה וקטנה מאוד' : 'כתם מטושטש'}</b>
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="חלקי העין">
            {PARTS.map((pt) => (
              <Toggle key={pt} label={PART_HE[pt]} on={s.part === pt} onChange={(v) => set({ ...s, part: v ? pt : null })} />
            ))}
          </div>
          <div class="group" role="group" aria-label="העדשה והאותות">
            <Toggle label="עם עדשה" on={s.lens} onChange={(v) => set({ ...s, lens: v })} />
            <Toggle label="אותות אל המוח" on={s.signals} onChange={(v) => set({ ...s, signals: v })} />
          </div>
          <Slider label="המרחק לעץ" min={1} max={50} step={0.5} value={s.u} format={(v) => `${v} m`} onChange={(v) => set({ ...s, u: clampU(v) })} />
          <Slider label="גובה העץ" min={0.5} max={10} step={0.1} value={s.h} format={(v) => `${v} m`} onChange={(v) => set({ ...s, h: clampH(v) })} />
          <p class="hint">גררו את העץ: שמאלה מרחיק, למעלה מגביה. במקלדת: חצים ימינה ושמאלה משנים את המרחק, למעלה ולמטה את הגובה.</p>
        </>
      }
    />
  );
}

