/**
 * Reflect, absorb, transmit (lesson 1.1). A beam from a torch falls on a slab of one material, seen from the
 * side. Three things happen to its light at once: part is reflected (one arrow for a smooth surface, a fan
 * for a rough one), part is absorbed and warms the slab, part is transmitted (straight on through clear
 * glass, scattered through frosted glass). Arrow widths follow the shares; a stacked bar on the right shows
 * the three shares of 100 % with their names and numbers, so nothing is colour-only.
 *
 * The student picks the material, the power of the beam, and (for glass) up to three panes one behind the
 * other. Physics: SURFACES, split, layers, clarity (physics/seeing).
 * Steps drive it with { material, panes, power }.
 */

import { useEffect, useState } from 'preact/hooks';
import { SURFACES, clarity, layers, split, type Material } from '~/physics/seeing';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { medium, opaqueBody, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

const TASK_LABEL: Record<string, string> = {
  opaque: 'מצאו חומר שלא מעביר אור בכלל. מה קורה לאור שלא מוחזר ממנו?',
  black: 'מצאו את החומר שבולע הכי הרבה מהאור.',
  panes: 'בחרו זכוכית שקופה, ושימו שלוש שמשות זו אחרי זו. כמה אור עובר?',
  frosted: 'השוו זכוכית שקופה לזכוכית עמומה. במה הן שונות?',
};

const MATERIALS: Material[] = ['mirror', 'white', 'black', 'red', 'glass', 'frosted'];
const MAT_HE: Record<Material, string> = {
  mirror: 'מראה',
  white: 'דף לבן',
  black: 'בד שחור',
  red: 'חולצה אדומה',
  glass: 'זכוכית שקופה',
  frosted: 'זכוכית עמומה',
};
const CLARITY_HE = { transparent: 'שקוף', translucent: 'עמום', opaque: 'אטום' } as const;

/** world window [m, arbitrary units of the drawing] */
const W = 6.4;
const H = 3.6;
/** the slab: top face at y = 0 */
const SX0 = -3.0;
const SX1 = 0.6;
const THICK = 0.22;
const GAP = 0.16;
const HIT: Vec2 = [-1.2, 0];
const THETA = (35 * Math.PI) / 180;
const LEN = 1.45;
/** the bar */
const BX = 1.4;
const BW = 0.55;
const BY0 = -1.25;
const BY1 = 1.25;

interface State {
  material: Material;
  panes: number;
  /** power of the beam [W] */
  power: number;
}

export interface SurfaceLightProps {
  id: string;
  material?: Material;
  panes?: number;
  power?: number;
  tasks?: string[];
}

const isMat = (x: unknown): x is Material => typeof x === 'string' && (MATERIALS as string[]).includes(x);
const clampPanes = (n: number) => Math.max(1, Math.min(3, Math.round(n)));
const clampPower = (P: number) => Math.max(10, Math.min(200, Math.round(P / 10) * 10));
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
const watts = (x: number) => `${Math.round(x * 10) / 10} W`;

const initial = (p: SurfaceLightProps): State => ({
  material: isMat(p.material) ? p.material : 'white',
  panes: clampPanes(p.panes ?? 1),
  power: clampPower(p.power ?? 100),
});

export default function SurfaceLight(props: SurfaceLightProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          material: isMat(st.material) ? st.material : prev.material,
          panes: typeof st.panes === 'number' ? clampPanes(st.panes) : prev.panes,
          power: typeof st.power === 'number' ? clampPower(st.power) : prev.power,
        }));
      }),
    [props.id],
  );

  /* ---- physics */
  const surf = SURFACES[s.material];
  const kind = clarity(surf);
  const panes = kind === 'opaque' ? 1 : s.panes;
  const f = layers(surf, panes);
  const P = split(s.power, f);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (kind === 'opaque') mark('opaque');
    if (s.material === 'black') mark('black');
    if (s.material === 'glass' && panes === 3) mark('panes');
    if (s.material === 'frosted') mark('frosted');
  }, [s]);

  const view = (v: View): View => ({ ...v, ox: 0, oy: 0, ppm: Math.min(v.w / W, v.h / H) });

  const draw = ({ ctx, view: v0, palette: p }: FrameInfo) => {
    const V = view(v0);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const dirIn: Vec2 = [Math.sin(THETA), -Math.cos(THETA)];
    const from: Vec2 = [HIT[0] - dirIn[0] * LEN, HIT[1] - dirIn[1] * LEN];
    const bottom = -(panes * THICK + (panes - 1) * GAP);

    // the slab (or the panes)
    for (let k = 0; k < panes; k++) {
      const y0 = -k * (THICK + GAP);
      const box = [S([SX0, y0]), S([SX1, y0]), S([SX1, y0 - THICK]), S([SX0, y0 - THICK])];
      if (kind === 'opaque') {
        if (s.material === 'mirror' || s.material === 'white') medium(ctx, box, s.material === 'white' ? p.paper : withAlpha(p.ink3, 0.35), p.ink);
        else opaqueBody(ctx, p, box);
        if (s.material === 'red') {
          // a red shirt: label the cloth, not only colour it
          ctx.save();
          ctx.strokeStyle = withAlpha(p.neg, 0.9);
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(box[0][0], box[0][1] + 2);
          ctx.lineTo(box[1][0], box[1][1] + 2);
          ctx.stroke();
          ctx.restore();
        }
      } else {
        medium(ctx, box, withAlpha(p.glassFill, kind === 'translucent' ? 0.95 : 0.5), p.ink2);
        if (kind === 'translucent') {
          ctx.save();
          ctx.fillStyle = p.ink2;
          for (let x = SX0 + 0.08; x < SX1; x += 0.13) {
            const q = S([x, y0 - THICK * (0.3 + 0.4 * ((Math.round(x * 100) % 3) / 2))]);
            ctx.beginPath();
            ctx.arc(q[0], q[1], 1.2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }
    }
    const sl = S([SX0 + 0.1, bottom - 0.2]);
    label(ctx, p, `${MAT_HE[s.material]}${panes > 1 ? ` (${panes} שמשות)` : ''}: ${CLARITY_HE[kind]}`, sl[0], sl[1], { color: p.ink, size: 13, weight: 700, align: 'left' });

    // the torch and the incident beam
    const T = S(from);
    ray(ctx, T, S(HIT), { color: p.ray, width: 6, every: 70, power: 1 });
    label(ctx, p, `פנס: ${ltr(watts(s.power))}`, T[0] + 4, T[1] - 16, { color: p.ink, size: 12, weight: 700 });

    // reflected light
    const R = f.reflect;
    if (R > 0.001) {
      if (surf.reflection === 'regular') {
        const out: Vec2 = [HIT[0] + dirIn[0] * LEN, HIT[1] - dirIn[1] * LEN];
        ray(ctx, S(HIT), S(out), { color: p.rayRefl, width: 6, every: 70, power: R });
      } else {
        for (let k = 0; k < 7; k++) {
          const a = Math.PI * (0.12 + (0.76 * k) / 6);
          const out: Vec2 = [HIT[0] + Math.cos(a) * LEN * 0.75, HIT[1] + Math.sin(a) * LEN * 0.75];
          ray(ctx, S(HIT), S(out), { color: p.rayRefl, width: 4, every: 0, power: R / 3 });
        }
      }
      const rl = S([HIT[0] + 0.9, 1.35]);
      label(ctx, p, `מוחזר ${ltr(pct(R))}`, rl[0], rl[1], { color: p.ink, size: 12, weight: 700 });
    }

    // absorbed light: it warms the slab
    const A = f.absorb;
    const hs = S([HIT[0] - 0.5, -THICK / 2]);
    ctx.save();
    ctx.strokeStyle = withAlpha(p.neg, 0.3 + 0.7 * A);
    ctx.lineWidth = 1.4 + 2 * A;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let i = 0; i <= 16; i++) {
        const x = hs[0] + k * 16 + i * 1.2;
        const y = hs[1] - 6 - i * 1.5 + Math.sin(i * 0.9) * 2.5;
        if (i === 0) ctx.moveTo(x, y + 12);
        else ctx.lineTo(x + Math.sin(i * 0.8) * 2, y + 12);
      }
      ctx.stroke();
    }
    ctx.restore();
    const al = S([SX0 + 0.1, 0.32]);
    label(ctx, p, `נבלע ומחמם ${ltr(pct(A))}`, al[0], al[1], { color: p.ink, size: 12, weight: 700, align: 'left' });

    // transmitted light
    const Tf = f.transmit;
    if (Tf > 0.001) {
      // where the beam leaves the back face (drawn straight: the small sideways shift in glass is chapter 4)
      const s0: Vec2 = [HIT[0] + (dirIn[0] * bottom) / dirIn[1], bottom];
      if (surf.transmission === 'clear') {
        const out: Vec2 = [s0[0] + dirIn[0] * 0.9, s0[1] + dirIn[1] * 0.9];
        ray(ctx, S(HIT), S(s0), { color: p.rayTrans, width: 6, every: 0, power: Tf, dash: [3, 4] });
        ray(ctx, S(s0), S(out), { color: p.rayTrans, width: 6, every: 60, power: Tf });
      } else {
        for (let k = 0; k < 7; k++) {
          const a = -Math.PI * (0.12 + (0.76 * k) / 6);
          const out: Vec2 = [s0[0] + Math.cos(a) * 0.8, s0[1] + Math.sin(a) * 0.8];
          ray(ctx, S(s0), S(out), { color: p.rayTrans, width: 4, every: 0, power: Tf / 3 });
        }
      }
      const tl = S([s0[0] + 1.0, bottom - 0.65]);
      label(ctx, p, `עובר ${ltr(pct(Tf))}`, tl[0], tl[1], { color: p.ink, size: 12, weight: 700 });
    }

    // the stacked bar: reflected on top, absorbed in the middle, transmitted at the bottom
    const seg = (y0: number, y1: number, kind2: 'r' | 'a' | 't', text: string) => {
      if (y1 - y0 < 1e-4) return;
      const q0 = S([BX, y1]);
      const q1 = S([BX + BW, y0]);
      const color = kind2 === 'r' ? p.rayRefl : kind2 === 'a' ? p.neg : p.rayTrans;
      ctx.save();
      ctx.fillStyle = withAlpha(color, 0.3);
      ctx.fillRect(q0[0], q0[1], q1[0] - q0[0], q1[1] - q0[1]);
      // a pattern per share, so the bar reads without colour: / for reflected, dots for absorbed, − for transmitted
      ctx.beginPath();
      ctx.rect(q0[0], q0[1], q1[0] - q0[0], q1[1] - q0[1]);
      ctx.clip();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.2;
      if (kind2 === 'r') {
        for (let x = q0[0] - 80; x < q1[0]; x += 8) {
          ctx.beginPath();
          ctx.moveTo(x, q1[1]);
          ctx.lineTo(x + 80, q1[1] - 80);
          ctx.stroke();
        }
      } else if (kind2 === 'a') {
        for (let y = q0[1] + 4; y < q1[1]; y += 7) for (let x = q0[0] + 4; x < q1[0]; x += 7) ctx.fillRect(x, y, 1.8, 1.8);
      } else {
        for (let y = q0[1] + 4; y < q1[1]; y += 6) {
          ctx.beginPath();
          ctx.moveTo(q0[0], y);
          ctx.lineTo(q1[0], y);
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(q0[0], q0[1], q1[0] - q0[0], q1[1] - q0[1]);
      ctx.restore();
      const mid = S([BX + BW + 0.1, (y0 + y1) / 2]);
      if (q1[1] - q0[1] > 9) label(ctx, p, text, mid[0], mid[1], { color: p.ink, size: 12, weight: 700, align: 'left' });
    };
    const span = BY1 - BY0;
    const yT = BY0 + Tf * span;
    const yA = yT + A * span;
    seg(BY0, yT, 't', `עובר ${ltr(pct(Tf))}`);
    seg(yT, yA, 'a', `נבלע ${ltr(pct(A))}`);
    seg(yA, BY1, 'r', `מוחזר ${ltr(pct(R))}`);
    const top = S([BX + BW / 2, BY0 - 0.22]);
    label(ctx, p, 'סך הכול: 100%', top[0], top[1], { color: p.ink2, size: 12, weight: 700 });
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: W, worldHeight: H, animate: false });
  useEffect(invalidate, [s]);

  const describe = (st: State) => {
    const sf = SURFACES[st.material];
    const k = clarity(sf);
    const n = k === 'opaque' ? 1 : st.panes;
    const ff = layers(sf, n);
    return `${MAT_HE[st.material]}${n > 1 ? `, ${n} שמשות` : ''}: ${CLARITY_HE[k]}. מוחזר ${pct(ff.reflect)}, נבלע ${pct(ff.absorb)}, עובר ${pct(ff.transmit)}.`;
  };
  const set = (next: State) => {
    setS(next);
    setLive(describe(next));
  };

  const onKey = (e: KeyboardEvent) => {
    const i = MATERIALS.indexOf(s.material);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const j = (i + (e.key === 'ArrowRight' ? 1 : MATERIALS.length - 1)) % MATERIALS.length;
      set({ ...s, material: MATERIALS[j] });
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      set({ ...s, panes: clampPanes(s.panes + (e.key === 'ArrowUp' ? 1 : -1)) });
    }
  };

  return (
    <SimShell
      fig={props.id}
      label={`אלומת אור בהספק ${s.power} וואט פוגעת ב${describe(s)} ${surf.reflection === 'regular' ? 'האור המוחזר יוצא לכיוון אחד.' : 'האור המוחזר מתפזר לכל הכיוונים.'} ${kind === 'transparent' ? 'האור שעובר ממשיך ישר.' : kind === 'translucent' ? 'האור שעובר מתפזר.' : ''}`}
      canvasRef={canvasRef}
      aspect={W / H}
      live={live}
      tasks={tasks}
      onKeyDown={onKey}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            החומר: <b class="q">{MAT_HE[s.material]} ({CLARITY_HE[kind]})</b>
          </span>
          <span>
            מוחזר: <b class="q"><bdi dir="ltr">{pct(f.reflect)} = {watts(P.reflected)}</bdi></b>
          </span>
          <span>
            נבלע: <b class="q"><bdi dir="ltr">{pct(f.absorb)} = {watts(P.absorbed)}</bdi></b>
          </span>
          <span>
            עובר: <b class="q"><bdi dir="ltr">{pct(f.transmit)} = {watts(P.transmitted)}</bdi></b>
          </span>
          <span>
            ההחזרה: <b class="q">{surf.reflection === 'regular' ? 'סדירה, לכיוון אחד' : 'מפוזרת, לכל הכיוונים'}</b>
          </span>
          {s.material === 'red' && (
            <span>
              <b class="q">את האור האדום היא מחזירה, ואת רוב שאר הצבעים בולעת.</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="החומר">
            {MATERIALS.map((m) => (
              <Toggle key={m} label={MAT_HE[m]} on={s.material === m} onChange={() => set({ ...s, material: m })} />
            ))}
          </div>
          <Slider label="הספק האלומה" min={10} max={200} step={10} value={s.power} format={(v) => `${v} W`} onChange={(v) => set({ ...s, power: clampPower(v) })} />
          {kind !== 'opaque' && (
            <Slider label="מספר השמשות" min={1} max={3} step={1} value={s.panes} format={(v) => `${v}`} onChange={(v) => set({ ...s, panes: clampPanes(v) })} />
          )}
          <p class="hint">במקלדת: חץ ימינה ושמאלה מחליף חומר, חץ למעלה ולמטה משנה את מספר השמשות.</p>
        </>
      }
    />
  );
}
