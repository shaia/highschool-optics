/**
 * "Line them up" (lesson 1.2): a small lamp, three cards with a small hole each, and an eye. Light reaches
 * the eye only when the lamp, the three holes and the eye lie on one straight line.
 *
 * The figure draws the light that actually gets through: the lamp lights the face of card 1; through hole 1
 * a narrow cone goes on to card 2, and so on (physics/rays-beams slopesThroughHoles). If what is left after
 * card 3 reaches the pupil, one ray is drawn into the eye, the iris fills and a caption says so; otherwise the
 * caption says it does not, so the state is never colour-only. `thread` adds a taut thread from the lamp to the
 * eye: the straight line the holes must sit on. The student drags a card (up or down) or the eye; with the
 * keyboard 1, 2, 3 and 4 pick a card or the eye, and the arrows move it.
 *
 * Steps drive it with { holes: [y1, y2, y3], eye, thread }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { firstBlocking, slopesThroughHoles, type Hole } from '~/physics/rays-beams';
import type { Interval } from '~/physics/light-basics';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { extension, lampGlyph, opaqueBody, ray, type Pt } from './core/optics';
import SimShell, { Toggle, type TaskDef } from './core/SimShell';
import { label, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  through: 'הזיזו את הכרטיסים עד שאור מהנורה מגיע לעין.',
  block: 'עכשיו הזיזו כרטיס אחד מעט, עד שהאור כבר לא מגיע לעין. איזה כרטיס עוצר אותו?',
  slant: 'הזיזו את העין 4 ס"מ לפחות למעלה או למטה, וסדרו את החורים כך שהעין תראה שוב את הנורה.',
};

/** world window [cm] */
const X0 = -8;
const X1 = 96;
const Y = 17;
const CARD_X = [20, 40, 60] as const;
const CARD_H = 13;
const HOLE_R = 0.9;
const EYE_X = 86;
const PUPIL = 0.7;
const LAMP: Vec2 = [0, 0];

type Pick = 0 | 1 | 2 | 'eye';

interface State {
  holes: [number, number, number];
  eye: number;
  thread: boolean;
}

export interface HoleCardsProps {
  id: string;
  holes?: [number, number, number];
  eye?: number;
  thread?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const half = (x: number) => Math.round(x * 2) / 2;
const clampY = (y: number) => clamp(half(y), -CARD_H + 2, CARD_H - 2);
const clampEye = (y: number) => clamp(half(y), -Y + 3, Y - 3);
const fmt = (x: number) => (Math.abs(x) < 0.05 ? '0' : x.toFixed(1).replace(/\.0$/, '').replace('-', MINUS));
const isTriple = (x: unknown): x is [number, number, number] => Array.isArray(x) && x.length === 3 && x.every((v) => typeof v === 'number');

const initial = (p: HoleCardsProps): State => ({
  holes: p.holes ?? [0, 3, -2],
  eye: p.eye ?? 0,
  thread: p.thread ?? false,
});

const holesOf = (st: State): Hole[] => CARD_X.map((x, i) => ({ x, y: st.holes[i], r: HOLE_R }));

const NAMES = ['כרטיס 1', 'כרטיס 2', 'כרטיס 3'];

export default function HoleCards(props: HoleCardsProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [pick, setPick] = useState<Pick | null>(null);
  const drag = useRef<Pick | null>(null);
  const wasThrough = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          holes: isTriple(st.holes) ? (st.holes.map(clampY) as [number, number, number]) : prev.holes,
          eye: typeof st.eye === 'number' ? clampEye(st.eye) : prev.eye,
          thread: typeof st.thread === 'boolean' ? st.thread : prev.thread,
        }));
      }),
    [props.id],
  );

  /* ---- physics */
  const holes = holesOf(s);
  const eyePt: Vec2 = [EYE_X, s.eye];
  const toEye = slopesThroughHoles(LAMP, [...holes, { x: EYE_X, y: s.eye, r: PUPIL }]);
  const through = toEye !== null;
  const blocker = firstBlocking(LAMP, eyePt, holes);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (through) {
      mark('through');
      wasThrough.current = true;
      if (Math.abs(s.eye) >= 4) mark('slant');
    } else if (wasThrough.current) mark('block');
  }, [through, s.eye, props.id, props.tasks]);

  const viewOf = (view: View): View => ({ ...view, ox: (X0 + X1) / 2, oy: 0, ppm: Math.min(view.w / (X1 - X0), view.h / (2 * Y)) });

  const status = (st: State) => {
    const k = slopesThroughHoles(LAMP, [...holesOf(st), { x: EYE_X, y: st.eye, r: PUPIL }]);
    if (k) return 'האור מגיע לעין: העין רואה את הנורה';
    const b = firstBlocking(LAMP, [EYE_X, st.eye], holesOf(st));
    return `האור לא מגיע לעין${b >= 0 ? `: ${NAMES[b]} עוצר את הקו הישר` : ''}`;
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);

    // the table
    const t0 = S([X0 + 1, -CARD_H - 0.6]);
    const t1 = S([X1 - 1, -CARD_H - 0.6]);
    ctx.save();
    ctx.strokeStyle = p.rule;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(t0[0], t0[1]);
    ctx.lineTo(t1[0], t1[1]);
    ctx.stroke();
    ctx.restore();

    const wedge = (xa: number, xb: number, k: Interval, alpha: number) => {
      const pts = [S([xa, k[0] * xa]), S([xb, k[0] * xb]), S([xb, k[1] * xb]), S([xa, k[1] * xa])];
      ctx.save();
      ctx.fillStyle = withAlpha(p.ray, alpha);
      ctx.beginPath();
      pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    // light from the lamp onto the face of card 1, then what passes each hole
    wedge(0.5, CARD_X[0], [-CARD_H / CARD_X[0], CARD_H / CARD_X[0]], 0.1);
    let k: Interval | null = [-Infinity, Infinity];
    for (let i = 0; i < 3 && k; i++) {
      const h = holes[i];
      const lo: number = Math.max(k[0], (h.y - h.r) / h.x);
      const hi: number = Math.min(k[1], (h.y + h.r) / h.x);
      k = lo <= hi ? [lo, hi] : null;
      if (k) {
        const xb = i < 2 ? CARD_X[i + 1] : X1 - 1;
        wedge(h.x, xb, k, 0.35);
        // the edges of the narrow beam, so it reads without colour
        for (const kk of k) ray(ctx, S([h.x, kk * h.x]), S([xb, kk * xb]), { color: p.ray, width: 1, every: 0, power: 0.5 });
      }
    }

    // the cards: solid, with a gap at the hole
    CARD_X.forEach((x, i) => {
      const y = s.holes[i];
      const w = 0.7;
      const focusedCard = pick === i;
      opaqueBody(ctx, p, [S([x - w, -CARD_H]), S([x + w, -CARD_H]), S([x + w, y - HOLE_R]), S([x - w, y - HOLE_R])], focusedCard);
      opaqueBody(ctx, p, [S([x - w, y + HOLE_R]), S([x + w, y + HOLE_R]), S([x + w, CARD_H]), S([x - w, CARD_H])], focusedCard);
      const b = S([x, CARD_H + 1.8]);
      label(ctx, p, String(i + 1), b[0], b[1], { color: focusedCard ? p.accent : p.ink, size: 14, weight: 700 }, false);
    });

    // the thread: the straight line from the lamp to the eye
    if (s.thread) {
      extension(ctx, S(LAMP), S(eyePt), p.ink2);
      const m = S([10, s.eye * (10 / EYE_X)]);
      label(ctx, p, 'חוט מתוח', m[0], m[1] - 12, { color: p.ink2, size: 12, weight: 700 });
    }

    // the ray that reaches the eye
    if (toEye) {
      const km = (toEye[0] + toEye[1]) / 2;
      ray(ctx, S(LAMP), S([EYE_X - 2, km * (EYE_X - 2)]), { color: p.ray, width: 2.6, every: 70 });
    } else if (s.thread && blocker >= 0) {
      const xb = CARD_X[blocker];
      const q = S([xb, s.eye * (xb / EYE_X)]);
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(q[0] - 6, q[1] - 6);
      ctx.lineTo(q[0] + 6, q[1] + 6);
      ctx.moveTo(q[0] + 6, q[1] - 6);
      ctx.lineTo(q[0] - 6, q[1] + 6);
      ctx.stroke();
      ctx.restore();
    }

    lampGlyph(ctx, p, S(LAMP));
    const lb = S([0, -4]);
    label(ctx, p, 'נורה קטנה', lb[0], lb[1], { color: p.ink, size: 12, weight: 700 });
    drawEye(ctx, p, S(eyePt), through, pick === 'eye');
    label(ctx, p, status(s), 14, view.h - 16, { color: through ? p.accent : p.ink, size: 13, align: 'left', weight: 700 });
  };

  const drawEye = (ctx: CanvasRenderingContext2D, p: Palette, at: Pt, sees: boolean, focused: boolean) => {
    // an eye looking left, toward the lamp; the iris fills when light reaches it
    ctx.save();
    ctx.translate(at[0], at[1]);
    ctx.strokeStyle = focused ? p.accent : p.ink;
    ctx.lineWidth = focused ? 3 : 2;
    ctx.fillStyle = p.paper;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.quadraticCurveTo(2, -13, 16, 0);
    ctx.quadraticCurveTo(2, 13, -14, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = sees ? p.ray : p.paper2;
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(-5, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    label(ctx, p, sees ? 'רואה' : 'לא רואה', at[0], at[1] + 24, { color: sees ? p.accent : p.ink2, size: 12, weight: 700 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * Y, animate: false });
  useEffect(invalidate, [s, pick]);

  const describe = (st: State) =>
    `החורים בגובה ${st.holes.map(fmt).join(', ')} ס"מ, והעין בגובה ${fmt(st.eye)} ס"מ. ${status(st)}.`;

  const move = (what: Pick, y: number, prev: State): State => {
    if (what === 'eye') return { ...prev, eye: clampEye(y) };
    const h = [...prev.holes] as [number, number, number];
    h[what] = clampY(y);
    return { ...prev, holes: h };
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v) return;
    const V = viewOf(v);
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const w = toWorld(V, e.clientX - r.left, e.clientY - r.top);
    if (phase === 'down') {
      const options: [Pick, number][] = [
        ...CARD_X.map((x, i): [Pick, number] => [i as Pick, Math.abs(w[0] - x)]),
        ['eye', Math.hypot(w[0] - EYE_X, w[1] - s.eye) * 0.7],
      ];
      options.sort((a, b) => a[1] - b[1]);
      if (options[0][1] > 8) return;
      drag.current = options[0][0];
      setPick(drag.current);
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current !== null) setLive(describe(s));
      drag.current = null;
      return;
    }
    const d = drag.current;
    if (d !== null) setS((prev) => move(d, w[1], prev));
  };

  const onKey = (e: KeyboardEvent) => {
    const keys: Record<string, Pick> = { '1': 0, '2': 1, '3': 2, '4': 'eye' };
    if (e.key in keys) {
      setPick(keys[e.key]);
      setLive(`נבחר ${keys[e.key] === 'eye' ? 'העין' : NAMES[keys[e.key] as number]}. החצים מזיזים למעלה ולמטה.`);
      return;
    }
    const step = e.shiftKey ? 2 : 0.5;
    const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
    if (!dy) return;
    e.preventDefault();
    const what = pick ?? 1;
    const cur = what === 'eye' ? s.eye : s.holes[what];
    const next = move(what, cur + dy, s);
    setPick(what);
    setS(next);
    setLive(describe(next));
  };

  return (
    <SimShell
      fig={props.id}
      label={`נורה קטנה, שלושה כרטיסים עם חור קטן בכל אחד, ועין. ${describe(s)}`}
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
        wasThrough.current = false;
        setLive('האיור אופס.');
      }}
      readout={
        <>
          {s.holes.map((y, i) => (
            <span key={i}>
              חור {i + 1}: <b class="q"><bdi dir="ltr">{fmt(y)} cm</bdi></b>
            </span>
          ))}
          <span>
            העין: <b class="q"><bdi dir="ltr">{fmt(s.eye)} cm</bdi></b>
          </span>
          <span>
            <b>{through ? 'האור מגיע לעין' : blocker >= 0 ? `האור לא מגיע לעין (${NAMES[blocker]} עוצר)` : 'האור לא מגיע לעין'}</b>
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="מה מזיזים">
            {[0, 1, 2].map((i) => (
              <Toggle key={i} label={NAMES[i]} on={pick === i} onChange={() => setPick(i as Pick)} />
            ))}
            <Toggle label="עין" on={pick === 'eye'} onChange={() => setPick('eye')} />
          </div>
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="חוט מתוח מהנורה לעין" on={s.thread} onChange={(v) => setS({ ...s, thread: v })} />
          </div>
          <p class="hint">גררו כרטיס או את העין למעלה ולמטה. במקלדת: 1, 2, 3 בוחרים כרטיס, 4 בוחר את העין, והחצים מזיזים.</p>
        </>
      }
    />
  );
}
