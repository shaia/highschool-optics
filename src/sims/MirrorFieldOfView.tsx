/**
 * The field of view in a plane mirror, lesson 3.4: a top view of a room. A mirror hangs on the front wall
 * (y = 0, its face toward the room); the back wall is at distance D. The student drags the eye (or the
 * objects in the room) with the pointer, or moves the eye with the arrow keys.
 *
 *  - The field (physics/mirror-field fieldRegion) is shaded: the region between the two rays that start at
 *    the eye's image E′ and pass through the mirror's ends. `construction` adds E′, the dotted lines from it
 *    to the ends, and the equal distances of E and E′ from the mirror.
 *  - `edges` draws the two limiting rays: light that hits the mirror exactly at an end and reflects into the
 *    eye. Every ray that reaches the eye through the mirror lies between them.
 *  - Objects (labelled dots) are ringed and listed under the figure when the eye sees them
 *    (mirror seesInMirror), so "seen" is never colour-only; `paths` draws, for each seen object, its
 *    image and the light path object → mirror → eye.
 *  - `wall` marks on the back wall the stretch the eye sees and its width (mirror-field seenSpan,
 *    w(d + D)/d).
 *  - `ref` keeps the field of an earlier eye position as a dashed outline, to compare when the eye moves.
 *
 * Steps drive it with { eye: [x, y], w, wall, construction, edges, objects, paths, ref: [x, y] | null }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imageOfPoint, reflectionPoint, seesInMirror, type Mirror } from '~/physics/mirror';
import { eyeDistance, fieldAngleDeg, fieldRegion, seenSpan } from '~/physics/mirror-field';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { scaleBar, withAlpha } from './core/ink';
import { extension, eyeGlyph, mirrorGlyph, pointMark, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, MINUS } from './core/text';

interface RoomObject {
  id: string;
  name: string;
  p: Vec2;
}

/** the room's furniture and people [m], away from the top-right corner where the figure's buttons are */
const OBJECTS: RoomObject[] = [
  { id: 'A', name: 'דנה', p: [-2.8, 1.2] },
  { id: 'B', name: 'כיסא', p: [-1.0, 3.0] },
  { id: 'C', name: 'מנורה', p: [1.4, 3.2] },
  { id: 'D', name: 'יואב', p: [3.0, 1.5] },
  // not 'E': that letter is the eye's
  { id: 'F', name: 'עציץ', p: [-3.6, 3.3] },
];

/** half the room's width [m] */
const HALF = 4.5;

const fmt = (x: number, d = 2) => {
  const r = Number(x.toFixed(d));
  return Math.abs(r) < 10 ** -d / 2 ? '0' : String(r).replace('-', MINUS);
};
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r2 = (x: number) => Math.round(x * 20) / 20;
const isVec = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number');

interface State {
  eye: Vec2;
  w: number;
  wall: boolean;
  construction: boolean;
  edges: boolean;
  objects: boolean;
  paths: boolean;
  ref: Vec2 | null;
  /** positions of the objects (the student may drag them) */
  obj: Vec2[];
}

export interface MirrorFieldOfViewProps {
  id: string;
  /** distance of the back wall from the mirror [m] */
  D?: number;
  eye?: [number, number];
  /** mirror width [m] */
  w?: number;
  wall?: boolean;
  construction?: boolean;
  edges?: boolean;
  objects?: boolean;
  paths?: boolean;
  ref?: [number, number] | null;
  tasks?: string[];
}

export default function MirrorFieldOfView(props: MirrorFieldOfViewProps) {
  const D = props.D ?? 4;
  /** the world window: the room in front of the mirror, and as much behind it as the eye's image needs */
  const Y1 = D + 0.45;
  const Y0 = -(D - 0.1);
  const clampEye = (e: Vec2): Vec2 => [clamp(r2(e[0]), -HALF + 0.3, HALF - 0.3), clamp(r2(e[1]), 0.25, D - 0.3)];
  const clampObj = (e: Vec2): Vec2 => [clamp(r2(e[0]), -HALF + 0.3, HALF - 0.3), clamp(r2(e[1]), 0.2, D - 0.15)];
  const clampW = (w: number) => clamp(Math.round(w * 10) / 10, 0.4, 2.4);

  const initial = (): State => ({
    eye: clampEye(props.eye ?? [1, 1.6]),
    w: clampW(props.w ?? 1),
    wall: props.wall ?? false,
    construction: props.construction ?? true,
    edges: props.edges ?? true,
    objects: props.objects ?? true,
    paths: props.paths ?? false,
    ref: props.ref ?? null,
    obj: OBJECTS.map((o) => o.p),
  });
  const [s, setS] = useState<State>(initial);
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState<number | null>(null); // −1 the eye, i ≥ 0 an object
  const drag = useRef<number | null>(null);

  const TASK_LABEL: Record<string, string> = {
    'see-B': 'מצאו מקום שממנו העין רואה במראה את הכיסא B.',
    'see-D': 'מצאו מקום שממנו העין רואה במראה את יואב (D).',
    three: 'מצאו מקום שממנו העין רואה שלושה עצמים לפחות בבת אחת.',
    none: 'מצאו מקום שממנו העין לא רואה במראה אף אחד מהעצמים.',
    beside: 'עמדו לצד המראה, לא מולה, ומצאו מקום שממנו עדיין רואים בה עצם.',
    closer: 'התקרבו למראה עד ששדה הראייה נפתח בזווית של 90° לפחות.',
    'width-3': `הציבו את העין כך שרוחב הקטע שהיא רואה על הקיר האחורי יהיה 3 מ' בדיוק.`,
    side: 'שמרו מצב להשוואה, וזוזו לצד לפחות מטר בלי להתקרב ובלי להתרחק. לאן זז הקטע על הקיר?',
  };
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          ...prev,
          eye: isVec(st.eye) ? clampEye(st.eye) : prev.eye,
          w: typeof st.w === 'number' ? clampW(st.w) : prev.w,
          wall: typeof st.wall === 'boolean' ? st.wall : prev.wall,
          construction: typeof st.construction === 'boolean' ? st.construction : prev.construction,
          edges: typeof st.edges === 'boolean' ? st.edges : prev.edges,
          objects: typeof st.objects === 'boolean' ? st.objects : prev.objects,
          paths: typeof st.paths === 'boolean' ? st.paths : prev.paths,
          ref: st.ref === null ? null : isVec(st.ref) ? clampEye(st.ref) : prev.ref,
          obj: OBJECTS.map((o) => o.p),
        }));
      }),
    [props.id],
  );

  /* ---- physics */
  const mirrorOf = (w: number): Mirror => ({ a: [-w / 2, 0], b: [w / 2, 0] });
  const m = mirrorOf(s.w);
  const d = eyeDistance(s.eye, m);
  const angle = fieldAngleDeg(s.eye, m);
  const span = seenSpan(s.eye, m, D);
  const seen = s.obj.map((p) => seesInMirror(s.eye, p, m));
  const nSeen = seen.filter(Boolean).length;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.objects) {
      OBJECTS.forEach((o, i) => seen[i] && mark(`see-${o.id}`));
      if (nSeen >= 3) mark('three');
      if (nSeen === 0) mark('none');
      if (Math.abs(s.eye[0]) > s.w / 2 + 0.2 && nSeen > 0) mark('beside');
    }
    if (angle >= 90) mark('closer');
    if (s.wall && span && Math.abs(span.width - 3) < 0.05) mark('width-3');
    if (s.ref && Math.abs(s.ref[1] - s.eye[1]) < 0.06 && Math.abs(s.ref[0] - s.eye[0]) >= 1) mark('side');
  }, [s, nSeen, angle, span, props.id, props.tasks]);

  const viewOf = (view: View): View => ({
    ...view,
    ox: 0,
    oy: (Y0 + Y1) / 2,
    ppm: Math.min(view.w / (2 * HALF), view.h / (Y1 - Y0)),
  });

  /** where a ray from e along u leaves the box [−HALF, HALF] × [y0, y1] */
  const toBox = (e: Vec2, u: Vec2, y0: number, y1: number): Vec2 => {
    let t = 1e3;
    if (u[0] > 1e-9) t = Math.min(t, (HALF - e[0]) / u[0]);
    if (u[0] < -1e-9) t = Math.min(t, (-HALF - e[0]) / u[0]);
    if (u[1] > 1e-9) t = Math.min(t, (y1 - e[1]) / u[1]);
    if (u[1] < -1e-9) t = Math.min(t, (y0 - e[1]) / u[1]);
    return [e[0] + u[0] * t, e[1] + u[1] * t];
  };

  const describe = (st: State) => {
    const mm = mirrorOf(st.w);
    const dd = eyeDistance(st.eye, mm);
    const side = Math.abs(st.eye[0]) < 0.025 ? 'מול מרכז המראה' : `${fmt(Math.abs(st.eye[0]))} מ' ${st.eye[0] > 0 ? 'ימינה' : 'שמאלה'} ממרכז המראה`;
    const names = OBJECTS.filter((_, i) => seesInMirror(st.eye, st.obj[i], mm)).map((o) => `${o.name} (${o.id})`);
    const objs = st.objects ? (names.length ? ` העין רואה במראה: ${names.join(', ')}.` : ' העין לא רואה במראה אף עצם.') : '';
    const sp = seenSpan(st.eye, mm, D);
    const wall = st.wall && sp ? ` על הקיר האחורי היא רואה קטע ברוחב ${fmt(sp.width)} מ'.` : '';
    return `העין במרחק ${fmt(dd)} מ' מהמראה, ${side}. שדה הראייה נפתח בזווית ${fmt(fieldAngleDeg(st.eye, mm), 0)} מעלות.${objs}${wall}`;
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const yTop = s.wall ? D : Y1;

    // behind the mirror: only images live there
    const wl = S([-HALF, 0]);
    const wr = S([HALF, Y0]);
    ctx.save();
    ctx.fillStyle = withAlpha(p.ink3, 0.09);
    ctx.fillRect(wl[0], wl[1], wr[0] - wl[0], wr[1] - wl[1]);
    ctx.restore();
    label(ctx, p, 'מאחורי הקיר: רק דמויות', S([-HALF + 0.15, 0])[0], S([0, -0.3])[1], { color: p.ink3, size: 12, align: 'left' });

    // the front wall, and the back wall
    const wallLine = (y: number) => {
      const a = S([-HALF, y]);
      const b = S([HALF, y]);
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.restore();
    };
    wallLine(0);
    if (s.wall) {
      wallLine(D);
      label(ctx, p, 'הקיר האחורי', S([-HALF + 0.15, D])[0], S([0, D])[1] - 9, { color: p.ink2, size: 12, align: 'left' });
    }

    // the room, as a clip for the fields
    const clipRoom = () => {
      const a = S([-HALF, yTop]);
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

    // an earlier field, for comparison
    if (s.ref) {
      ctx.save();
      clipRoom();
      fieldPath(s.ref);
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 5]);
      ctx.stroke();
      ctx.restore();
      const r = S(s.ref);
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(r[0], r[1], 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'קודם', r[0], r[1] + 20, { color: p.ink2, size: 12 });
      if (s.wall) {
        const sp0 = seenSpan(s.ref, m, D);
        if (sp0) {
          const a = S([clamp(sp0.from, -HALF, HALF), D]);
          const b = S([clamp(sp0.to, -HALF, HALF), D]);
          ctx.save();
          ctx.strokeStyle = p.ink2;
          ctx.lineWidth = 4;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(a[0], a[1] - 6);
          ctx.lineTo(b[0], b[1] - 6);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // the field
    const apex = imageOfPoint(s.eye, m);
    ctx.save();
    clipRoom();
    fieldPath(s.eye);
    ctx.fillStyle = withAlpha(p.accent, 0.14);
    ctx.fill();
    ctx.strokeStyle = withAlpha(p.accent, 0.85);
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.restore();
    const mid = S([0, Math.min(yTop - 0.35, 1 + 0.5 * d)]);
    if (s.ref === null) label(ctx, p, 'שדה הראייה', clamp(mid[0], 70, view.w - 150), mid[1], { color: p.accent, size: 13, weight: 700 });

    // E′ and the construction lines behind the mirror
    const E = S(s.eye);
    const E1 = S(apex);
    if (s.construction) {
      extension(ctx, E1, S(m.a), p.accent);
      extension(ctx, E1, S(m.b), p.accent);
      ctx.save();
      ctx.strokeStyle = p.normal;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(E[0], E[1]);
      ctx.lineTo(E1[0], E1[1]);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, `d = ${fmt(d)} m`, E[0] + 12, (E[1] + S([s.eye[0], 0])[1]) / 2, { color: p.ink2, size: 12, align: 'left' }, false);
      label(ctx, p, `d = ${fmt(d)} m`, E1[0] + 12, (E1[1] + S([s.eye[0], 0])[1]) / 2, { color: p.ink2, size: 12, align: 'left' }, false);
      pointMark(ctx, p, E1, 'image', 'E′');
    }

    // the two limiting rays: from the far edge of the field to a mirror end, and on into the eye
    if (s.edges) {
      for (const end of [m.a, m.b]) {
        const u0 = [end[0] - apex[0], end[1] - apex[1]];
        const L = Math.hypot(u0[0], u0[1]);
        const u: Vec2 = [u0[0] / L, u0[1] / L];
        const far = toBox(end, u, 0, yTop);
        ray(ctx, S(far), S(end), { color: p.ray, width: 2, every: 110 });
        ray(ctx, S(end), E, { color: p.rayRefl, width: 2, every: 80 });
      }
    }

    // the stretch of the back wall that the eye sees
    if (s.wall && span) {
      const a = S([clamp(span.from, -HALF, HALF), D]);
      const b = S([clamp(span.to, -HALF, HALF), D]);
      ctx.save();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 6;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.lineWidth = 2;
      for (const q of [a, b]) {
        ctx.beginPath();
        ctx.moveTo(q[0], q[1] - 8);
        ctx.lineTo(q[0], q[1] + 8);
        ctx.stroke();
      }
      ctx.restore();
      const cut = span.from < -HALF || span.to > HALF ? ' (חלקו מחוץ לאיור)' : '';
      // under the wall, unless the eye stands there: then beside the eye, on the side away from it
      const lx = clamp((a[0] + b[0]) / 2, 120, view.w - 120);
      const Es = S(s.eye);
      const clash = Math.abs(Es[1] - (a[1] + 18)) < 34 && Math.abs(Es[0] - lx) < 110;
      label(ctx, p, `רואים ${fmt(span.width)} מ' מהקיר${cut}`, clash ? Es[0] + (Es[0] < view.w / 2 ? 30 : -30) : lx, clash ? Es[1] + 30 : a[1] + 18, {
        color: p.accent,
        size: 13,
        weight: 700,
        align: clash ? (Es[0] < view.w / 2 ? 'left' : 'right') : 'center',
      });
    }

    // objects, their images and light paths
    if (s.objects) {
      OBJECTS.forEach((o, i) => {
        const P = s.obj[i];
        const at = S(P);
        if (seen[i] && s.paths) {
          const R = reflectionPoint(s.eye, P, m);
          if (R) {
            const P1 = imageOfPoint(P, m);
            ray(ctx, at, S(R), { color: p.ray, width: 1.6, every: 70, power: 0.7 });
            ray(ctx, S(R), E, { color: p.rayRefl, width: 1.6, every: 70, power: 0.7 });
            extension(ctx, S(R), S(P1), p.rayRefl);
            pointMark(ctx, p, S(P1), 'image', `${o.id}′`);
          }
        }
        if (seen[i]) {
          ctx.save();
          ctx.strokeStyle = p.accent;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(at[0], at[1], 11, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        pointMark(ctx, p, at, 'object', undefined, focused === i);
        label(ctx, p, `${o.name} ${o.id}`, at[0], at[1] - 19, { color: seen[i] ? p.accent : p.ink, size: 12, weight: seen[i] ? 700 : 600 });
      });
    }

    // the mirror on top of the wall, the eye
    mirrorGlyph(ctx, p, S(m.a), S(m.b), 0, -1);
    const toMirror = Math.atan2(S([0, 0])[1] - E[1], S([0, 0])[0] - E[0]);
    eyeGlyph(ctx, p, E, toMirror, focused === -1);
    label(ctx, p, 'E', E[0] - 24, E[1] + 16, { color: p.ink, size: 13, weight: 700 }, false);

    scaleBar(ctx, V, p, 1, `1 מ'`);
    if (s.objects) label(ctx, p, `רואה ${nSeen} מתוך ${OBJECTS.length} עצמים`, view.w - 14, view.h - 16, { color: p.ink, size: 13, align: 'right', weight: 700 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 2 * HALF, worldHeight: Y1 - Y0, animate: false });
  useEffect(invalidate, [s, focused]);

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v) return;
    const V = viewOf(v);
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    if (phase === 'down') {
      const away = (q: Vec2) => {
        const at = toScreen(V, q[0], q[1]);
        return Math.hypot(at[0] - sx, at[1] - sy);
      };
      const cand: [number, number][] = [[-1, away(s.eye)]];
      if (s.objects) s.obj.forEach((q, i) => cand.push([i, away(q)]));
      cand.sort((x, y) => x[1] - y[1]);
      drag.current = cand[0][1] < 48 ? cand[0][0] : -1;
      setFocused(drag.current);
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current !== null) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (drag.current === null) return;
    const w = toWorld(V, sx, sy) as Vec2;
    const k = drag.current;
    if (k === -1) setS((prev) => ({ ...prev, eye: clampEye(w) }));
    else setS((prev) => ({ ...prev, obj: prev.obj.map((q, i) => (i === k ? clampObj(w) : q)) }));
  };

  const onKey = (e: KeyboardEvent) => {
    const st = e.shiftKey ? 0.5 : 0.1;
    const dir: Record<string, Vec2> = { ArrowUp: [0, st], ArrowDown: [0, -st], ArrowLeft: [-st, 0], ArrowRight: [st, 0] };
    if (!dir[e.key]) return;
    e.preventDefault();
    const next = { ...s, eye: clampEye([s.eye[0] + dir[e.key][0], s.eye[1] + dir[e.key][1]]) };
    setFocused(-1);
    setS(next);
    setLive(describe(next));
  };

  return (
    <SimShell
      fig={props.id}
      label={`מבט מלמעלה על חדר. על הקיר הקדמי תלויה מראה ברוחב ${fmt(s.w, 1)} מ'. ${describe(s)} האזור המוצלל הוא שדה הראייה: מה שנמצא בו, העין רואה במראה.`}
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
        setS(initial());
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            מרחק העין מהמראה: <b class="q">d = {fmt(d)} מ'</b>
          </span>
          <span>
            הזזה לצד: <b class="q"><bdi dir="ltr">{fmt(s.eye[0])}</bdi> מ'</b>
          </span>
          <span>
            זווית שדה הראייה: <b class="q">{fmt(angle, 0)}°</b>
          </span>
          {s.wall && span && (
            <span>
              על הקיר (<bdi dir="ltr">D = {fmt(D)} m</bdi>): <b class="q">{fmt(span.width)} מ'</b>, מ־<bdi dir="ltr">{fmt(span.from)}</bdi> עד <bdi dir="ltr">{fmt(span.to)}</bdi>
            </span>
          )}
          {s.objects && (
            <span>
              העין רואה: <b class="q">{nSeen ? OBJECTS.filter((_, i) => seen[i]).map((o) => `${o.name} (${o.id})`).join(', ') : 'אף עצם'}</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <Slider label="רוחב המראה" min={0.4} max={2.4} step={0.1} value={s.w} format={(v) => `${fmt(v, 1)} מ'`} onChange={(v) => setS({ ...s, w: clampW(v) })} />
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="בנייה: הדמות E′" on={s.construction} onChange={(v) => setS({ ...s, construction: v })} />
            <Toggle label="קרני השוליים" on={s.edges} onChange={(v) => setS({ ...s, edges: v })} />
            <Toggle label="עצמים" on={s.objects} onChange={(v) => setS({ ...s, objects: v })} />
            <Toggle label="מסלולי האור מהעצמים" on={s.paths} onChange={(v) => setS({ ...s, paths: v })} />
            <Toggle label="הקיר האחורי" on={s.wall} onChange={(v) => setS({ ...s, wall: v })} />
          </div>
          <div class="group" role="group" aria-label="השוואה">
            <Toggle
              label={s.ref ? 'מחקו את המצב השמור' : 'שמרו מצב להשוואה'}
              on={s.ref !== null}
              onChange={(v) => {
                setS({ ...s, ref: v ? s.eye : null });
                setLive(v ? 'המצב נשמר: שדה הראייה הנוכחי מסומן בקו מקווקו.' : 'המצב השמור נמחק.');
              }}
            />
          </div>
          <p class="hint">גררו את העין או את העצמים. במקלדת: החצים מזיזים את העין (עם Shift, בצעדים גדולים).</p>
        </>
      }
    />
  );
}
