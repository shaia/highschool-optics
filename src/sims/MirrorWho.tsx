/**
 * Who sees whom in a wall mirror, lesson 2.4: a top view of a room with two people, A and B (and, with
 * `C`, a third). Each person is an eye and an object at once. The student drags them with the pointer,
 * or picks one with the keys A / B / C (or 1 / 2 / 3) and moves it with the arrows.
 *
 *  - `fieldA` shades A's field of view (from A′ through the mirror's ends); `fieldB` hatches B's, so the
 *    two differ by more than colour. Whenever B is inside A's field, A is inside B's field.
 *  - When the two see each other, the light path between them is drawn through its reflection point, with
 *    chevrons in the direction `dir` (from B to A's eye, or from A to B's eye): the same path either way
 *    (physics/mirror-field seeEachOther; the light path is reversible).
 *  - `images` adds A′ and B′ and the dotted lines of sight to them.
 *  - The readout lists every pair (and whether each person sees their own eye).
 *
 * Steps drive it with { A: [x, y], B: [x, y], C: [x, y] | null, w, fieldA, fieldB, dir, images }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imageOfPoint, reflectionPoint, seesInMirror, type Mirror } from '~/physics/mirror';
import { fieldRegion, seeEachOther } from '~/physics/mirror-field';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { scaleBar, withAlpha } from './core/ink';
import { extension, eyeGlyph, mirrorGlyph, pointMark, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, MINUS } from './core/text';

const HALF = 4;
const Y1 = 4.4;
const Y0 = -3.5;
const NAMES = ['A', 'B', 'C'] as const;

const TASK_LABEL: Record<string, string> = {
  mutual: 'הזיזו את A ואת B עד שהם רואים זה את זה במראה.',
  not: 'הציבו את A מול המראה, ומצאו מקום ל־B שממנו הם לא רואים זה את זה.',
  beside: 'מצאו מצב שבו A ו־B עומדים שניהם לצד המראה, לא מולה, ורואים זה את זה.',
  edge: 'הזיזו את B עד שהאור ביניהם מוחזר בדיוק בקצה המראה: B על גבול שדה הראייה של A.',
  three: 'הציבו את שלושתם כך שכל אחד רואה במראה את שני האחרים.',
};

const fmt = (x: number, d = 2) => {
  const r = Number(x.toFixed(d));
  return Math.abs(r) < 10 ** -d / 2 ? '0' : String(r).replace('-', MINUS);
};
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r2 = (x: number) => Math.round(x * 20) / 20;
const isVec = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number');
const clampP = (e: Vec2): Vec2 => [clamp(r2(e[0]), -HALF + 0.3, HALF - 0.3), clamp(r2(e[1]), 0.2, 3.3)];
const clampW = (w: number) => clamp(Math.round(w * 10) / 10, 0.4, 2.4);

type Dir = 'AtoB' | 'BtoA';

interface State {
  pos: (Vec2 | null)[];
  w: number;
  fieldA: boolean;
  fieldB: boolean;
  dir: Dir;
  images: boolean;
}

export interface MirrorWhoProps {
  id: string;
  A?: [number, number];
  B?: [number, number];
  /** a third person, or none */
  C?: [number, number] | null;
  w?: number;
  fieldA?: boolean;
  fieldB?: boolean;
  dir?: Dir;
  images?: boolean;
  tasks?: string[];
}

const initial = (p: MirrorWhoProps): State => ({
  pos: [clampP(p.A ?? [-2, 1.5]), clampP(p.B ?? [1.8, 2.6]), p.C ? clampP(p.C) : null],
  w: clampW(p.w ?? 1),
  fieldA: p.fieldA ?? true,
  fieldB: p.fieldB ?? false,
  dir: p.dir ?? 'BtoA',
  images: p.images ?? false,
});

export default function MirrorWho(props: MirrorWhoProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [sel, setSel] = useState(0);
  const [focused, setFocused] = useState<number | null>(null);
  const drag = useRef<number | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          pos: [
            isVec(st.A) ? clampP(st.A) : prev.pos[0],
            isVec(st.B) ? clampP(st.B) : prev.pos[1],
            st.C === null ? null : isVec(st.C) ? clampP(st.C) : prev.pos[2],
          ],
          w: typeof st.w === 'number' ? clampW(st.w) : prev.w,
          fieldA: typeof st.fieldA === 'boolean' ? st.fieldA : prev.fieldA,
          fieldB: typeof st.fieldB === 'boolean' ? st.fieldB : prev.fieldB,
          dir: st.dir === 'AtoB' || st.dir === 'BtoA' ? st.dir : prev.dir,
          images: typeof st.images === 'boolean' ? st.images : prev.images,
        }));
      }),
    [props.id],
  );

  /* ---- physics */
  const m: Mirror = { a: [-s.w / 2, 0], b: [s.w / 2, 0] };
  const [A, B, C] = s.pos as [Vec2, Vec2, Vec2 | null];
  const ab = seeEachOther(A, B, m);
  const pairs: [number, number, boolean][] = [[0, 1, ab]];
  if (C) pairs.push([0, 2, seeEachOther(A, C, m)], [1, 2, seeEachOther(B, C, m)]);
  const self = s.pos.map((q) => (q ? seesInMirror(q, q, m) : false));
  const inFrontStrip = (q: Vec2) => Math.abs(q[0]) < s.w / 2;
  const R = ab ? reflectionPoint(A, B, m) : null;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (ab) mark('mutual');
    if (!ab && inFrontStrip(A)) mark('not');
    if (ab && !inFrontStrip(A) && !inFrontStrip(B)) mark('beside');
    if (R && Math.abs(Math.abs(R[0]) - s.w / 2) < 0.04) mark('edge');
    if (C && pairs.every((q) => q[2])) mark('three');
  }, [s, ab, props.id, props.tasks]);

  const viewOf = (view: View): View => ({ ...view, ox: 0, oy: (Y0 + Y1) / 2, ppm: Math.min(view.w / (2 * HALF), view.h / (Y1 - Y0)) });

  const pairText = (st: State) => {
    const mm: Mirror = { a: [-st.w / 2, 0], b: [st.w / 2, 0] };
    const ps = st.pos;
    const out: string[] = [];
    const say = (i: number, j: number) => {
      const yes = seeEachOther(ps[i]!, ps[j]!, mm);
      out.push(yes ? `${NAMES[i]} ו־${NAMES[j]} רואים זה את זה במראה` : `${NAMES[i]} ו־${NAMES[j]} לא רואים זה את זה במראה`);
    };
    say(0, 1);
    if (ps[2]) {
      say(0, 2);
      say(1, 2);
    }
    return `${out.join('; ')}.`;
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);

    const wl = S([-HALF, 0]);
    const wr = S([HALF, Y0]);
    ctx.save();
    ctx.fillStyle = withAlpha(p.ink3, 0.09);
    ctx.fillRect(wl[0], wl[1], wr[0] - wl[0], wr[1] - wl[1]);
    const a0 = S([-HALF, 0]);
    const b0 = S([HALF, 0]);
    ctx.strokeStyle = p.ink3;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a0[0], a0[1]);
    ctx.lineTo(b0[0], b0[1]);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'מאחורי הקיר: רק דמויות', S([-HALF + 0.15, 0])[0], S([0, -0.3])[1], { color: p.ink3, size: 12, align: 'left' });

    const clipRoom = () => {
      const a = S([-HALF, Y1]);
      const b = S([HALF, 0]);
      ctx.beginPath();
      ctx.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      ctx.clip();
    };
    const fieldPath = (eye: Vec2) => {
      const q = fieldRegion(eye, m, 40).map(S);
      ctx.beginPath();
      q.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
      ctx.closePath();
    };

    if (s.fieldA) {
      ctx.save();
      clipRoom();
      fieldPath(A);
      ctx.fillStyle = withAlpha(p.accent, 0.14);
      ctx.fill();
      ctx.strokeStyle = withAlpha(p.accent, 0.85);
      ctx.lineWidth = 1.4;
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.restore();
    }
    if (s.fieldB) {
      // hatched, so B's field differs from A's by pattern, not only colour
      ctx.save();
      clipRoom();
      fieldPath(B);
      ctx.clip();
      ctx.strokeStyle = withAlpha(p.ink2, 0.35);
      ctx.lineWidth = 1;
      for (let x = -view.h; x < view.w; x += 12) {
        ctx.beginPath();
        ctx.moveTo(x, view.h);
        ctx.lineTo(x + view.h, 0);
        ctx.stroke();
      }
      ctx.restore();
      ctx.save();
      clipRoom();
      fieldPath(B);
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([2, 4]);
      ctx.stroke();
      ctx.restore();
    }

    // images and lines of sight
    const A1 = imageOfPoint(A, m);
    const B1 = imageOfPoint(B, m);
    if (s.images) {
      pointMark(ctx, p, S(A1), 'image', 'A′');
      pointMark(ctx, p, S(B1), 'image', 'B′');
    }
    if (R) {
      const from = s.dir === 'BtoA' ? B : A;
      const to = s.dir === 'BtoA' ? A : B;
      ray(ctx, S(from), S(R), { color: p.ray, width: 2.6, every: 70 });
      ray(ctx, S(R), S(to), { color: p.rayRefl, width: 2.6, every: 70 });
      if (s.images) {
        // the eye that receives the light sees the other along the line to its image
        extension(ctx, S(R), S(s.dir === 'BtoA' ? B1 : A1), p.rayRefl);
      }
    }

    mirrorGlyph(ctx, p, S(m.a), S(m.b), 0, -1);
    const centre = S([0, 0]);
    s.pos.forEach((q, i) => {
      if (!q) return;
      const at = S(q);
      eyeGlyph(ctx, p, at, Math.atan2(centre[1] - at[1], centre[0] - at[0]), focused === i);
      label(ctx, p, NAMES[i], at[0], at[1] - 22, { color: focused === i ? p.accent : p.ink, size: 15, weight: 700 }, false);
    });

    scaleBar(ctx, V, p, 1, `1 מ'`);
    const status = ab ? 'A ו־B רואים זה את זה' : 'A ו־B לא רואים זה את זה';
    label(ctx, p, status, view.w - 14, view.h - 16, { color: ab ? p.accent : p.ink, size: 13, align: 'right', weight: 700 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 2 * HALF, worldHeight: Y1 - Y0, animate: false });
  useEffect(invalidate, [s, focused, sel]);

  const move = (i: number, q: Vec2) => setS((prev) => ({ ...prev, pos: prev.pos.map((x, k) => (k === i ? clampP(q) : x)) }));

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v) return;
    const V = viewOf(v);
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    if (phase === 'down') {
      let best = -1;
      let bd = 56;
      s.pos.forEach((q, i) => {
        if (!q) return;
        const at = toScreen(V, q[0], q[1]);
        const dd = Math.hypot(at[0] - sx, at[1] - sy);
        if (dd < bd) {
          bd = dd;
          best = i;
        }
      });
      drag.current = best >= 0 ? best : null;
      if (best >= 0) {
        setSel(best);
        setFocused(best);
      }
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current !== null) setLive(pairText(s));
      drag.current = null;
      return;
    }
    if (drag.current === null) return;
    move(drag.current, toWorld(V, sx, sy) as Vec2);
  };

  const onKey = (e: KeyboardEvent) => {
    const pick: Record<string, number> = { a: 0, A: 0, '1': 0, b: 1, B: 1, '2': 1, c: 2, C: 2, '3': 2 };
    if (e.key in pick) {
      const i = pick[e.key];
      if (s.pos[i]) {
        setSel(i);
        setFocused(i);
        setLive(`נבחר ${NAMES[i]}.`);
      }
      return;
    }
    const st = e.shiftKey ? 0.5 : 0.1;
    const dir: Record<string, Vec2> = { ArrowUp: [0, st], ArrowDown: [0, -st], ArrowLeft: [-st, 0], ArrowRight: [st, 0] };
    if (!dir[e.key]) return;
    e.preventDefault();
    const q = s.pos[sel]!;
    const next = { ...s, pos: s.pos.map((x, k) => (k === sel ? clampP([q[0] + dir[e.key][0], q[1] + dir[e.key][1]]) : x)) };
    setFocused(sel);
    setS(next);
    setLive(pairText(next));
  };

  const where = (q: Vec2) => `${fmt(q[1])} מ' מהקיר, ${inFrontStrip(q) ? 'מול המראה' : 'לצד המראה'}`;

  return (
    <SimShell
      fig={props.id}
      label={`מבט מלמעלה על חדר עם מראה ברוחב ${fmt(s.w, 1)} מ' על הקיר. A עומד ${where(A)}; B עומד ${where(B)}${C ? `; C עומד ${where(C)}` : ''}. ${pairText(s)}`}
      canvasRef={canvasRef}
      aspect={(2 * HALF) / (Y1 - Y0)}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          {pairs.map(([i, j, yes]) => (
            <span key={`${i}${j}`}>
              {NAMES[i]}–{NAMES[j]}: <b class="q">{yes ? 'רואים זה את זה' : 'לא רואים'}</b>
            </span>
          ))}
          {R && (
            <span>
              נקודת ההחזרה: <b class="q"><bdi dir="ltr">{fmt(R[0])}</bdi> מ' ממרכז המראה</b>
            </span>
          )}
          <span>
            רואים את העין של עצמם במראה:{' '}
            <b class="q">
              {s.pos
                .map((q, i) => (q ? `${NAMES[i]} ${self[i] ? 'כן' : 'לא'}` : ''))
                .filter(Boolean)
                .join(', ')}
            </b>
          </span>
        </>
      }
      controls={
        <>
          <Slider label="רוחב המראה" min={0.4} max={2.4} step={0.1} value={s.w} format={(v) => `${fmt(v, 1)} מ'`} onChange={(v) => setS({ ...s, w: clampW(v) })} />
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="שדה הראייה של A" on={s.fieldA} onChange={(v) => setS({ ...s, fieldA: v })} />
            <Toggle label="שדה הראייה של B (בפסים)" on={s.fieldB} onChange={(v) => setS({ ...s, fieldB: v })} />
            <Toggle label="דמויות" on={s.images} onChange={(v) => setS({ ...s, images: v })} />
            <Toggle
              label={s.dir === 'BtoA' ? 'האור: מ־B אל A' : 'האור: מ־A אל B'}
              on={s.dir === 'AtoB'}
              onChange={() => {
                const dir: Dir = s.dir === 'BtoA' ? 'AtoB' : 'BtoA';
                setS({ ...s, dir });
                setLive(dir === 'AtoB' ? 'האור נשלח מ־A אל העין של B, באותו מסלול.' : 'האור נשלח מ־B אל העין של A.');
              }}
            />
          </div>
          <p class="hint">גררו את האנשים. במקלדת: A, B או C בוחרים אדם, והחצים מזיזים אותו.</p>
        </>
      }
    />
  );
}
