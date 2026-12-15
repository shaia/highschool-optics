/**
 * The image of a point in a plane mirror (lesson 2.2). Units are centimetres; a vertical mirror stands on
 * x = 0 from y = −24 to y = 24 and reflects toward +x. The object point P is in front of it.
 *
 *  - `rays: 'fan'`: rays leave P toward the whole mirror and reflect; with `ext` their backward extensions
 *    (dotted) all meet at the image P′ (physics/point-image fanRays, extensionsMeet).
 *  - `rays: 'two'`: only the rays that hit the mirror at the heights `hits`, each with its normal and the
 *    angles θ₁, θ₁′: the two-ray construction. The last hit point can be dragged along the mirror.
 *  - `eye`: an eye the student drags; the one ray that enters it is drawn bold (physics/point-image rayToEye),
 *    and the caption under it says whether it sees P′, so the state is never colour-only.
 *  - `proof: 0…4`: the congruent-triangles proof that d′ = d, built stage by stage: the ray through A and
 *    its normal (0), the extension and the normal through P (1), the angles 90° − θ₁ at A (2), the two
 *    triangles with d and d′ (3), the conclusion (4). A is dragged along the mirror and d′ never changes.
 *  - `screen: x`: a screen parallel to the mirror. Behind the mirror it stays dark, even at P′
 *    (litByReflection); beyond the object the reflected light is a patch that grows with the distance
 *    (reflectedPatch), never a point. In this mode P is a small lamp shaded so it shines only at the mirror.
 *
 * Steps drive it with { p: [x, y], eye: [x, y] | null, rays, ext, image, hits, proof, screen }.
 * Pointer: drag P, the eye, the hit point or the screen, whichever is nearest. Keyboard: the arrows move
 * the selected item; Space or Enter selects the next item.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { imageOfPoint, type Mirror } from '~/physics/mirror';
import {
  extensionOnNormal,
  fanRays,
  footOfNormal,
  imageDistance,
  incidenceDeg,
  objectDistance,
  rayToEye,
  reflectedPatch,
  reflectedRay,
} from '~/physics/point-image';
import { dist, type Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { angleArc, extension, eyeGlyph, mirrorGlyph, normalLine, pointMark, ray, type Pt } from './core/optics';
import SimShell, { Toggle, type TaskDef } from './core/SimShell';
import { label, ltr, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  'see-image': 'גררו את העין למקום שממנו היא רואה את הדמות P′.',
  'two-places': 'מצאו שני מקומות רחוקים זה מזה שמהם העין רואה את P′. האם P′ זזה?',
  'blind-spot': 'מצאו מקום מול המראה שממנו העין לא רואה את P′.',
  'move-object': 'קרבו את P אל המראה. מה קורה ל־P′?',
  'any-ray': 'גררו את נקודת הפגיעה A לאורך המראה. האם d′ משתנה?',
  'screen-at-image': 'הזיזו את המסך בדיוק אל המקום של P′, מאחורי המראה. מה רואים עליו?',
  'screen-far': 'הרחיקו את המסך מהמראה, אל מעבר ל־P. מה קורה לכתם האור?',
};

/** world window [cm] */
const X0 = -55;
const X1 = 75;
const Y = 32;
const OX = (X0 + X1) / 2;
const HALF = 24;
const MIRROR: Mirror = { a: [0, HALF], b: [0, -HALF] };

type Rays = 'fan' | 'two' | 'none';
type Handle = 'obj' | 'eye' | 'hit' | 'screen';

interface State {
  p: Vec2;
  eye: Vec2 | null;
  rays: Rays;
  ext: boolean;
  image: boolean;
  /** heights on the mirror of the rays of the two-ray construction; hits[0] is A in the proof */
  hits: number[];
  /** −1: no proof; 0…4 the stage */
  proof: number;
  /** x of a screen parallel to the mirror, or null */
  screen: number | null;
}

export interface MirrorImagePointProps {
  id: string;
  p?: [number, number];
  eye?: [number, number] | null;
  rays?: Rays;
  ext?: boolean;
  image?: boolean;
  hits?: number[];
  proof?: number;
  screen?: number | null;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r1 = (x: number) => Math.round(x);
const clampP = (q: Vec2): Vec2 => [clamp(r1(q[0]), 5, X1 - 8), clamp(r1(q[1]), -Y + 4, Y - 6)];
const clampEye = (q: Vec2): Vec2 => [clamp(r1(q[0]), 4, X1 - 4), clamp(r1(q[1]), -Y + 4, Y - 8)];
const clampHit = (y: number) => clamp(r1(y), -HALF + 1, HALF - 1);
const fmt = (x: number, d = 1) => (Math.abs(x) < 0.05 ? '0' : x.toFixed(d).replace(/\.0$/, '').replace('-', MINUS));
const isVec = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number');
const isRays = (x: unknown): x is Rays => x === 'fan' || x === 'two' || x === 'none';

/** a screen sits behind the mirror, or in front beyond the object (between them it would hide the mirror from P) */
function clampScreen(x: number, p: Vec2): number {
  const v = r1(x);
  if (v < 0) return clamp(v, X0 + 3, -3);
  return clamp(Math.max(v, p[0] + 5), p[0] + 5, X1 - 3);
}

const initial = (pr: MirrorImagePointProps): State => ({
  p: clampP(pr.p ?? [28, 6]),
  eye: pr.eye === null ? null : pr.eye ? clampEye(pr.eye) : null,
  rays: pr.rays ?? 'fan',
  ext: pr.ext ?? false,
  image: pr.image ?? false,
  hits: (pr.hits ?? [16]).map(clampHit),
  proof: pr.proof ?? -1,
  screen: pr.screen ?? null,
});

/** where a ray from o along unit d leaves the world box, or stops at a screen in front of the mirror */
function toEdge(o: Vec2, d: Vec2, screen: number | null): Vec2 {
  const ts: number[] = [];
  if (d[0] > 1e-9) ts.push(((screen !== null && screen > 0 && screen > o[0] ? screen : X1) - o[0]) / d[0]);
  if (d[0] < -1e-9) ts.push((X0 - o[0]) / d[0]);
  if (d[1] > 1e-9) ts.push((Y - o[1]) / d[1]);
  if (d[1] < -1e-9) ts.push((-Y - o[1]) / d[1]);
  const t = Math.min(...ts.filter((x) => x > 0));
  return [o[0] + d[0] * t, o[1] + d[1] * t];
}

/** screen angle (y down) of the world direction from a to b */
const sAng = (a: Vec2, b: Vec2) => Math.atan2(-(b[1] - a[1]), b[0] - a[0]);

export default function MirrorImagePoint(props: MirrorImagePointProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [sel, setSel] = useState<Handle>('obj');
  const [focused, setFocused] = useState<Handle | null>(null);
  const drag = useRef<Handle | null>(null);
  const seenFrom = useRef<Vec2[]>([]);
  /** the items the student moved (steps move them too, and must not tick the tasks) */
  const userMoved = useRef<Set<Handle>>(new Set());
  /** where the student's last drag of the hit point started */
  const hitFrom = useRef<number | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => {
          const p = isVec(st.p) ? clampP(st.p) : prev.p;
          return {
            p,
            eye: st.eye === null ? null : isVec(st.eye) ? clampEye(st.eye) : prev.eye,
            rays: isRays(st.rays) ? st.rays : prev.rays,
            ext: typeof st.ext === 'boolean' ? st.ext : prev.ext,
            image: typeof st.image === 'boolean' ? st.image : prev.image,
            hits: Array.isArray(st.hits) && st.hits.every((v) => typeof v === 'number') ? (st.hits as number[]).map(clampHit) : prev.hits,
            proof: typeof st.proof === 'number' ? clamp(Math.round(st.proof), -1, 4) : prev.proof,
            screen: st.screen === null ? null : typeof st.screen === 'number' ? clampScreen(st.screen, p) : prev.screen,
          };
        });
      }),
    [props.id],
  );

  /* ---- physics of the current state */
  const P = s.p;
  const Pi = imageOfPoint(P, MIRROR);
  const d = objectDistance(P, MIRROR);
  const di = imageDistance(P, MIRROR);
  const toEye = s.eye ? rayToEye(P, MIRROR, s.eye) : null;
  const A: Vec2 = [0, s.hits[0] ?? 16];
  const proofOn = s.proof >= 0;
  const onNormal = proofOn ? extensionOnNormal(P, MIRROR, A) : null;
  const patch = s.screen !== null && s.screen > 0 ? reflectedPatch(P, MIRROR, [s.screen, 0], [0, 1]) : null;
  const lastHit = s.hits[s.hits.length - 1];
  const handles: Handle[] = ['obj', ...(s.eye ? (['eye'] as const) : []), ...(s.rays === 'two' || proofOn ? (['hit'] as const) : []), ...(s.screen !== null ? (['screen'] as const) : [])];

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    const init = initial(props);
    const moved = userMoved.current;
    if (s.eye && moved.has('eye')) {
      if (toEye) {
        mark('see-image');
        if (!seenFrom.current.some((q) => dist(q, s.eye!) < 3)) seenFrom.current = [...seenFrom.current.slice(-20), s.eye];
        if (seenFrom.current.some((q) => dist(q, s.eye!) > 25)) mark('two-places');
      } else mark('blind-spot');
    }
    if (moved.has('obj') && s.p[0] < init.p[0] - 6) mark('move-object');
    if ((s.rays === 'two' || proofOn) && hitFrom.current !== null && Math.abs(lastHit - hitFrom.current) > 12) mark('any-ray');
    if (moved.has('screen') && s.screen !== null && Math.abs(s.screen - Pi[0]) < 1.5) mark('screen-at-image');
    if (moved.has('screen') && patch && patch.length > 140) mark('screen-far');
  }, [s, toEye, patch, Pi[0], lastHit, proofOn, props.id, props.tasks]);

  const viewOf = (view: View): View => ({ ...view, ox: OX, oy: 0, ppm: Math.min(view.w / (X1 - X0), view.h / (2 * Y)) });

  const status = () => {
    if (s.screen !== null) return s.screen < 0 ? 'על המסך: חושך, אין אור' : 'על המסך: כתם אור רחב, לא נקודה';
    if (s.eye) return toEye ? 'העין רואה את P′' : 'העין לא רואה את P′';
    if (proofOn) return s.proof >= 4 ? ltr('d′ = d') : 'ההוכחה: שלב אחר שלב';
    return s.image ? 'ההמשכים לאחור נפגשים ב־P′' : 'קרניים יוצאות מ־P';
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const px = V.ppm;

    // the two sides of the mirror
    ctx.save();
    ctx.fillStyle = withAlpha(p.ink3, 0.07);
    const back = S([X0, Y]);
    ctx.fillRect(back[0], back[1], S([0, 0])[0] - back[0], view.h);
    ctx.restore();
    label(ctx, p, 'מאחורי המראה', S([X0 / 2, 0])[0], S([0, Y - 3])[1], { color: p.ink2, size: 12, weight: 600 });
    label(ctx, p, 'לפני המראה', S([24, 0])[0], S([0, Y - 3])[1], { color: p.ink2, size: 12, weight: 600 });

    const showImage = s.image || s.ext || s.proof >= 1;

    // the normal through P, from P to P′, with d and d′ (not during the proof, which builds it itself)
    if (showImage && !proofOn) {
      const N = footOfNormal(P, MIRROR);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.ink3, 0.8);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(...S(P));
      ctx.lineTo(...S(Pi));
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'd', S([(P[0] + N[0]) / 2, 0])[0], S(N)[1] - 11, { color: p.ink2, size: 13, weight: 700, italic: true }, false);
      label(ctx, p, "d′", S([(Pi[0] + N[0]) / 2, 0])[0], S(N)[1] - 11, { color: p.accent, size: 13, weight: 700, italic: true }, false);
    }

    // the screen (drawn under the rays so light ends on it)
    if (s.screen !== null) drawScreen(ctx, p, S);

    /* ---- rays */
    const oneRay = (hit: Vec2, o: { width?: number; ext?: boolean; arcs?: boolean; power?: number }) => {
      const r = reflectedRay(P, MIRROR, hit);
      if (!r) return;
      const end = toEdge(hit, r.dir, s.screen);
      ray(ctx, S(P), S(hit), { color: p.ray, width: o.width ?? 1.6, every: 70, power: o.power ?? 0.7 });
      ray(ctx, S(hit), S(end), { color: p.rayRefl, width: o.width ?? 1.6, every: 80, power: o.power ?? 0.7 });
      if (o.ext) extension(ctx, S(hit), S(Pi), p.rayRefl);
      if (o.arcs && Math.abs(hit[1] - P[1]) > 0.5) {
        const h = S(hit);
        normalLine(ctx, p, h, 1, 0, 9 * Math.max(4, px * 0.9));
        angleArc(ctx, p, h, 0, sAng(hit, P), 30, p.ray, 'θ₁');
        angleArc(ctx, p, h, 0, sAng(hit, end), 44, p.rayRefl, 'θ₁′');
      }
    };

    if (proofOn) drawProof(ctx, p, S, oneRay);
    else if (s.rays === 'fan') for (const r of fanRays(P, MIRROR, 9)) oneRay(r.hit, { ext: s.ext });
    else if (s.rays === 'two') s.hits.forEach((y) => oneRay([0, y], { ext: s.ext, arcs: true, power: 1, width: 2 }));

    // the ray that enters the eye
    if (s.eye && toEye) {
      ray(ctx, S(P), S(toEye.hit), { color: p.ray, width: 2.8, every: 60 });
      ray(ctx, S(toEye.hit), S(s.eye), { color: p.rayRefl, width: 2.8, every: 60 });
      if (s.ext || s.image) extension(ctx, S(toEye.hit), S(Pi), p.rayRefl);
    }

    mirrorGlyph(ctx, p, S(MIRROR.a), S(MIRROR.b), 1, 0);

    // the hit point that can be dragged
    if (s.rays === 'two' || proofOn) {
      const h = S([0, proofOn ? A[1] : lastHit]);
      ctx.save();
      ctx.strokeStyle = focused === 'hit' ? p.accent : p.ink;
      ctx.lineWidth = focused === 'hit' ? 2.6 : 1.6;
      ctx.beginPath();
      ctx.arc(h[0], h[1], 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (proofOn) label(ctx, p, 'A', h[0] - 16, h[1] - 12, { color: p.ink, size: 13, weight: 700 }, false);
    }

    // object and image
    pointMark(ctx, p, S(P), 'object', 'P', focused === 'obj');
    if (showImage) pointMark(ctx, p, S(Pi), 'image', 'P′');

    if (s.eye) {
      const e = S(s.eye);
      const look = toEye ? sAng(s.eye, toEye.hit) : Math.PI;
      eyeGlyph(ctx, p, e, look, focused === 'eye');
      label(ctx, p, toEye ? 'רואה את P′' : 'לא רואה את P′', e[0], e[1] + 26, { color: toEye ? p.accent : p.ink2, size: 12, weight: 700 });
    }

    label(ctx, p, status(), 14, view.h - 16, { color: p.ink, size: 13, align: 'left', weight: 700 });
  };

  const drawProof = (ctx: CanvasRenderingContext2D, p: Palette, S: (q: Vec2) => Pt, oneRay: (hit: Vec2, o: { ext?: boolean; arcs?: boolean; power?: number; width?: number }) => void) => {
    const N = footOfNormal(P, MIRROR);
    const k = s.proof;
    const far = Math.abs(A[1] - N[1]) > 2;
    // stage 3: the two triangles, tinted
    if (k >= 3 && far) {
      const tri = (q: Vec2, fill: string) => {
        ctx.save();
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(...S(q));
        ctx.lineTo(...S(N));
        ctx.lineTo(...S(A));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      tri(P, withAlpha(p.ray, 0.16));
      tri(Pi, withAlpha(p.accent, 0.16));
    }
    // stage 1: the normal through P, continued behind the mirror, and the right angle at N
    if (k >= 1) {
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1.3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(...S([P[0] + 6, P[1]]));
      ctx.lineTo(...S([Pi[0] - 8, Pi[1]]));
      ctx.stroke();
      ctx.restore();
      const n = S(N);
      const up = A[1] >= N[1] ? -1 : 1;
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(n[0] + 9, n[1]);
      ctx.lineTo(n[0] + 9, n[1] + up * 9);
      ctx.lineTo(n[0], n[1] + up * 9);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'N', n[0] - 12, n[1] - up * 13, { color: p.ink, size: 13, weight: 700 }, false);
    }
    oneRay(A, { ext: k >= 1, arcs: k <= 1, power: 1, width: 2.2 });
    // stage 2: the angles between the mirror and the rays at A, equal on both sides
    if (k >= 2 && far) {
      const a = S(A);
      const toN = sAng(A, N);
      angleArc(ctx, p, a, toN, sAng(A, P), 34, p.ray, ltr('90°−θ₁'));
      angleArc(ctx, p, a, toN, sAng(A, Pi), 24, p.accent);
      const mid = (toN + sAng(A, Pi)) / 2;
      label(ctx, p, ltr('90°−θ₁'), a[0] + Math.cos(mid) * 58, a[1] + Math.sin(mid) * 58, { color: p.accent, size: 13, weight: 700 }, false);
    }
    if (k >= 3) {
      const n = S(N);
      const dy = A[1] >= N[1] ? 16 : -16;
      label(ctx, p, 'd', (S(P)[0] + n[0]) / 2, n[1] + dy, { color: p.ink, size: 14, weight: 700, italic: true }, false);
      label(ctx, p, "d′", (S(Pi)[0] + n[0]) / 2, n[1] + dy, { color: p.accent, size: 14, weight: 700, italic: true }, false);
    }
    if (k >= 4 && onNormal) {
      const n = S(N);
      label(ctx, p, ltr('d′ = d'), n[0], n[1] + (A[1] >= N[1] ? 40 : -40), { color: p.accent, size: 15, weight: 800 }, false);
    }
  };

  const drawScreen = (ctx: CanvasRenderingContext2D, p: Palette, S: (q: Vec2) => Pt) => {
    const x = s.screen!;
    const top = S([x, Y - 7]);
    // stop above the status caption drawn along the bottom edge
    const bot = S([x, -Y + 7]);
    const on = focused === 'screen';
    ctx.save();
    ctx.strokeStyle = on ? p.accent : p.ink;
    ctx.lineWidth = on ? 6 : 5;
    ctx.beginPath();
    ctx.moveTo(top[0], top[1]);
    ctx.lineTo(bot[0], bot[1]);
    ctx.stroke();
    ctx.restore();
    if (patch) {
      const ys = patch.ends.map((q) => clamp(q[1], -Y + 3, Y - 7));
      const lo = S([x, Math.min(...ys)]);
      const hi = S([x, Math.max(...ys)]);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.rayRefl, 0.75);
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(lo[0] - 6, lo[1]);
      ctx.lineTo(hi[0] - 6, hi[1]);
      ctx.stroke();
      ctx.restore();
    }
    // beside the screen, below the region headers and above the status caption
    label(ctx, p, 'מסך', top[0] + 9, top[1] + 30, { color: p.ink, size: 12, weight: 700, align: 'left' });
    if (x < 0) label(ctx, p, 'אין כאן אור', top[0] + 9, bot[1] - 44, { color: p.ink2, size: 12, weight: 700, align: 'left' });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: X1 - X0, worldHeight: 2 * Y, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) => {
    const Q = imageOfPoint(st.p, MIRROR);
    const parts = [`הנקודה P נמצאת ${fmt(objectDistance(st.p, MIRROR))} ס"מ לפני המראה. הדמות P′ נמצאת ${fmt(-Q[0])} ס"מ מאחורי המראה, על האנך שעובר דרך P.`];
    if (st.eye) {
      const r = rayToEye(st.p, MIRROR, st.eye);
      parts.push(r ? `העין רואה את P′: הקרן שנכנסת אליה פוגעת במראה בזווית פגיעה של ${fmt(r.incidenceDeg)} מעלות.` : 'העין לא רואה את P′: אף קרן מוחזרת לא מגיעה אליה.');
    }
    if (st.proof >= 0) parts.push(`ההוכחה בשלב ${st.proof + 1} מתוך 5. נקודת הפגיעה A בגובה ${fmt(st.hits[0] - st.p[1])} ס"מ מהאנך.`);
    if (st.screen !== null) {
      if (st.screen < 0) parts.push(`מסך ${fmt(-st.screen)} ס"מ מאחורי המראה: לא מגיע אליו אור.`);
      else {
        const pt = reflectedPatch(st.p, MIRROR, [st.screen, 0], [0, 1]);
        parts.push(`מסך ${fmt(st.screen)} ס"מ לפני המראה: האור המוחזר יוצר עליו כתם באורך ${pt ? fmt(pt.length) : '0'} ס"מ.`);
      }
    }
    return parts.join(' ');
  };

  const moveHandle = (h: Handle, w: Vec2, prev: State): State => {
    if (h === 'obj') {
      const p = clampP(w);
      return { ...prev, p, screen: prev.screen !== null ? clampScreen(prev.screen, p) : null };
    }
    if (h === 'eye') return { ...prev, eye: clampEye(w) };
    if (h === 'hit') {
      const hits = [...prev.hits];
      const i = prev.proof >= 0 ? 0 : hits.length - 1;
      hits[i] = clampHit(w[1]);
      return { ...prev, hits };
    }
    return { ...prev, screen: clampScreen(w[0], prev.p) };
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v) return;
    const V = viewOf(v);
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const w = toWorld(V, sx, sy) as Vec2;
    if (phase === 'down') {
      const near = (q: Vec2) => {
        const t = toScreen(V, q[0], q[1]);
        return Math.hypot(t[0] - sx, t[1] - sy);
      };
      const dists: [Handle, number][] = handles.map((h) => [
        h,
        h === 'obj' ? near(s.p) : h === 'eye' ? near(s.eye!) : h === 'hit' ? near([0, proofOn ? A[1] : lastHit]) : Math.abs(toScreen(V, s.screen!, 0)[0] - sx),
      ]);
      dists.sort((a, b) => a[1] - b[1]);
      if (dists[0][1] > 70) return;
      drag.current = dists[0][0];
      if (dists[0][0] === 'hit') hitFrom.current = proofOn ? A[1] : lastHit;
      setSel(dists[0][0]);
      setFocused(dists[0][0]);
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    const h = drag.current;
    if (h) {
      userMoved.current.add(h);
      setS((prev) => moveHandle(h, w, prev));
    }
  };

  const handleName: Record<Handle, string> = { obj: 'הנקודה P', eye: 'העין', hit: 'נקודת הפגיעה', screen: 'המסך' };
  const current: Handle = handles.includes(sel) ? sel : 'obj';

  const onKey = (e: KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      const next = handles[(handles.indexOf(current) + 1) % handles.length];
      setSel(next);
      setFocused(next);
      setLive(`נבחר: ${handleName[next]}.`);
      return;
    }
    const step = e.shiftKey ? 5 : 1;
    const dirs: Record<string, Vec2> = { ArrowUp: [0, step], ArrowDown: [0, -step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
    const dv = dirs[e.key];
    if (!dv) return;
    e.preventDefault();
    const at: Vec2 =
      current === 'obj' ? s.p : current === 'eye' ? s.eye! : current === 'hit' ? [0, proofOn ? A[1] : lastHit] : [s.screen!, 0];
    const target: Vec2 = current === 'screen' && s.screen! > 0 && at[0] + dv[0] < s.p[0] + 5 ? [-3, 0] : current === 'screen' && s.screen! < 0 && at[0] + dv[0] > -3 ? [s.p[0] + 5, 0] : [at[0] + dv[0], at[1] + dv[1]];
    if (current === 'hit' && hitFrom.current === null) hitFrom.current = at[1];
    userMoved.current.add(current);
    const next = moveHandle(current, target, s);
    setFocused(current);
    setS(next);
    setLive(describe(next));
  };

  return (
    <SimShell
      fig={props.id}
      label={`מראה מישורית אנכית שאורכה ${2 * HALF} ס"מ. ${describe(s)}`}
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
        seenFrom.current = [];
        userMoved.current = new Set();
        hitFrom.current = null;
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            מרחק העצם: <b class="q"><bdi dir="ltr">d = {fmt(d)}</bdi> ס"מ</b>
          </span>
          <span>
            מרחק הדמות: <b class="q"><bdi dir="ltr">d′ = {fmt(di)}</bdi> ס"מ</b>
          </span>
          <span>
            מ־P עד P′: <b class="q"><bdi dir="ltr">{fmt(2 * d)}</bdi> ס"מ</b>
          </span>
          {s.eye && (
            <span>
              הקרן שנכנסת לעין: <b class="q">{toEye ? <bdi dir="ltr">θ₁ = θ₁′ = {fmt(toEye.incidenceDeg)}°</bdi> : 'אין'}</b>
            </span>
          )}
          {s.eye && toEye && (
            <span>
              אורך המסלול מ־P דרך המראה לעין: <b class="q"><bdi dir="ltr">{fmt(toEye.path)}</bdi> ס"מ</b> (כמו P′ עד העין)
            </span>
          )}
          {(s.rays === 'two' || proofOn) && !s.eye && (
            <span>
              {proofOn ? 'בנקודה A' : 'בקרן האחרונה'}: <b class="q"><bdi dir="ltr">θ₁ = θ₁′ = {fmt(incidenceDeg(P, MIRROR, [0, proofOn ? A[1] : lastHit]))}°</bdi></b>
            </span>
          )}
          {s.screen !== null && (
            <span>
              על המסך: <b class="q">{s.screen < 0 ? 'אין אור' : patch ? <>כתם באורך <bdi dir="ltr">{fmt(patch.length)}</bdi> ס"מ</> : 'אין אור'}</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="המשכים לאחור" on={s.ext} onChange={(v) => setS({ ...s, ext: v })} />
            <Toggle label="הדמות P′" on={s.image} onChange={(v) => setS({ ...s, image: v })} />
            {!proofOn && s.screen === null && (
              <>
                <Toggle label="מניפת קרניים" on={s.rays === 'fan'} onChange={() => setS({ ...s, rays: 'fan' })} />
                <Toggle label="שתי קרניים" on={s.rays === 'two'} onChange={() => setS({ ...s, rays: 'two', hits: s.hits.length >= 2 ? s.hits : [s.p[1], clampHit(s.p[1] + 14)] })} />
                <Toggle label="עין" on={!!s.eye} onChange={(v) => setS({ ...s, eye: v ? clampEye([60, -14]) : null })} />
              </>
            )}
          </div>
          {handles.length > 1 && (
            <div class="group" role="group" aria-label="מה מזיזים במקלדת">
              <span class="group-label">מזיזים:</span>
              {handles.map((h) => (
                <Toggle
                  key={h}
                  label={handleName[h]}
                  on={current === h}
                  onChange={() => {
                    setSel(h);
                    setFocused(h);
                  }}
                />
              ))}
            </div>
          )}
          <p class="hint">גררו את {handles.map((h) => handleName[h]).join(', ')}. במקלדת: החצים מזיזים את הפריט הנבחר, ורווח בוחר את הפריט הבא.</p>
        </>
      }
    />
  );
}
