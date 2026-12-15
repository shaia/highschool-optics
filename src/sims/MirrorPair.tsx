/**
 * Two mirrors of lesson 3.5, in two modes. Units are centimetres.
 *
 * `wedge`: two mirrors hinged at the origin at angle θ (mirror 1 along +x, mirror 2 at θ). A point object
 * stands between them; every image (physics/mirror imagesInTwoMirrors) is drawn as a dashed ring named by
 * the order of reflections that makes it ("1", "2", "12", "121"…, physics/mirror-pair lightChains), two
 * names when two orders land on the same point ("12=21" at 90°). The student picks an image and drags an
 * eye: the actual ray from the object through the mirrors to the eye is drawn (sightPath), with the dotted
 * extension of its last leg back to the image, or the figure says that from here the eye does not see it.
 * The dashed circle through the object about the hinge shows that every image lies on it.
 *
 * `parallel`: two vertical mirrors facing each other, gap L. The images run along a line, at 2kL ± a.
 *
 * Drag the object, the eye, or mirror 2 (θ, or the gap L); click an image to pick it. Keyboard: o / e / m
 * choose what the arrows move, n / p pick the next or previous image.
 *
 * Steps drive it with { theta, obj, eye, pick, circle, gap }. In `wedge` mode obj is [r, φ°] about the hinge,
 * in `parallel` mode [x, y].
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { frontNormal, imageCount, imagesInTwoMirrors, type Mirror } from '~/physics/mirror';
import { chainName, lightChains, parallelPair, sightPath, wedge } from '~/physics/mirror-pair';
import { dist, type Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { extension, eyeGlyph, mirrorGlyph, normalLine, pointMark, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  ninety: 'כוונו את הזווית בין המראות ל־90°. כמה דמויות יש?',
  'see-double': 'בחרו דמות שנוצרת משתי החזרות, והזיזו את העין עד שהיא רואה אותה.',
  sixty: 'כוונו את הזווית ל־60°, וספרו את הדמויות.',
  bisector: 'בזווית 72°, הזיזו את העצם עד שיהיו בדיוק 4 דמויות. איפה העצם עומד?',
  'see-third': 'בחרו דמות שנוצרת משלוש החזרות, ומצאו מקום שממנו העין רואה אותה.',
  gap: 'שנו את המרחק בין המראות. מה קורה למרחקים בין הדמויות?',
};

type Mode = 'wedge' | 'parallel';
type Handle = 'obj' | 'eye' | 'mirror';

interface State {
  theta: number;
  /** wedge: [r, φ°] about the hinge; parallel: [x, y] */
  obj: Vec2;
  eye: Vec2;
  /** the picked image, by name ("12"); '' for none */
  pick: string;
  circle: boolean;
  gap: number;
}

export interface MirrorPairProps {
  id: string;
  mode?: Mode;
  theta?: number;
  obj?: [number, number];
  eye?: [number, number];
  pick?: string;
  circle?: boolean;
  gap?: number;
  tasks?: string[];
}

/* world windows [cm] */
const W_MIRROR = 12.5;
const W_HALF_W = 17;
const W_HALF_H = 12.75;
const P_HALF = 4.5;
const P_X0 = -22;
const P_X1 = 30;
const P_HALF_H = 13;
const MAX_ORDER_WEDGE = 12;
const MAX_ORDER_PARALLEL = 4;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const half = (x: number) => Math.round(x * 2) / 2;
const rad = (d: number) => (d * Math.PI) / 180;
const fmt = (x: number, d = 1) => (Math.abs(x) < 0.05 ? '0' : x.toFixed(d).replace(/\.0$/, '').replace('-', MINUS));
const isVec = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number');
const polar = (r: number, d: number): Vec2 => [r * Math.cos(rad(d)), r * Math.sin(rad(d))];

const clampTheta = (t: number) => clamp(Math.round(t), 30, 180);
const clampGap = (g: number) => clamp(half(g), 4, 14);
const clampObjWedge = (o: Vec2, theta: number): Vec2 => [clamp(half(o[0]), 3, 10), clamp(Math.round(o[1]), 2, theta - 2)];
const clampObjPar = (o: Vec2, gap: number): Vec2 => [clamp(half(o[0]), 0.5, gap - 0.5), clamp(half(o[1]), -P_HALF + 0.5, P_HALF - 0.5)];
const clampEye = (e: Vec2, mode: Mode, gap: number): Vec2 =>
  mode === 'wedge'
    ? [clamp(half(e[0]), -W_HALF_W + 1.5, W_HALF_W - 1.5), clamp(half(e[1]), -W_HALF_H + 1.5, W_HALF_H - 1.5)]
    : [clamp(half(e[0]), 0.5, gap - 0.5), clamp(half(e[1]), -P_HALF_H + 1.5, P_HALF_H - 1.5)];

const initial = (p: MirrorPairProps): State => {
  const mode = p.mode ?? 'wedge';
  const theta = clampTheta(p.theta ?? 90);
  const gap = clampGap(p.gap ?? 8);
  return {
    theta,
    gap,
    obj: mode === 'wedge' ? clampObjWedge(p.obj ?? [6, Math.round(theta * 0.35)], theta) : clampObjPar(p.obj ?? [2.5, 0], gap),
    eye: clampEye(p.eye ?? (mode === 'wedge' ? [9, 8] : [5.5, 2.5]), mode, gap),
    pick: p.pick ?? '',
    circle: p.circle ?? false,
  };
};

interface Img {
  point: Vec2;
  chains: number[][];
  /** "12", or "12=21" when two orders give the same point */
  name: string;
  order: number;
}

export default function MirrorPair(props: MirrorPairProps) {
  const mode: Mode = props.mode ?? 'wedge';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [handle, setHandle] = useState<Handle | null>(null);
  const drag = useRef<Handle | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => {
          const theta = typeof st.theta === 'number' ? clampTheta(st.theta) : prev.theta;
          const gap = typeof st.gap === 'number' ? clampGap(st.gap) : prev.gap;
          const obj = isVec(st.obj) ? st.obj : prev.obj;
          return {
            theta,
            gap,
            obj: mode === 'wedge' ? clampObjWedge(obj, theta) : clampObjPar(obj, gap),
            eye: clampEye(isVec(st.eye) ? st.eye : prev.eye, mode, gap),
            pick: typeof st.pick === 'string' ? st.pick : prev.pick,
            circle: typeof st.circle === 'boolean' ? st.circle : prev.circle,
          };
        });
      }),
    [props.id, mode],
  );

  /* ---- physics of the current state */
  const mirrors = (st: State): [Mirror, Mirror] => (mode === 'wedge' ? wedge(st.theta, W_MIRROR) : parallelPair(st.gap, P_HALF));
  const objPoint = (st: State): Vec2 => (mode === 'wedge' ? polar(st.obj[0], st.obj[1]) : st.obj);
  const imagesOf = (st: State): Img[] => {
    const m = mirrors(st);
    const P = objPoint(st);
    return imagesInTwoMirrors(P, m, mode === 'wedge' ? MAX_ORDER_WEDGE : MAX_ORDER_PARALLEL)
      .map((im) => {
        const chains = lightChains(P, im, m);
        return { point: im.point, chains, name: chains.map(chainName).join('='), order: im.order.length };
      })
      .filter((im) => im.chains.length > 0)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  };
  const findPick = (imgs: Img[], name: string) => imgs.find((im) => name !== '' && im.name.split('=').includes(name.split('=')[0]));
  /** the ray by which the eye sees image im, with the chain it follows, or null */
  const sightOf = (st: State, im: Img | undefined): { path: Vec2[]; chain: number[] } | null => {
    if (!im) return null;
    const m = mirrors(st);
    for (const chain of im.chains) {
      const path = sightPath(objPoint(st), chain, m, st.eye);
      if (path) return { path, chain };
    }
    return null;
  };

  const m = mirrors(s);
  const P = objPoint(s);
  const imgs = imagesOf(s);
  const picked = findPick(imgs, s.pick);
  const sight = sightOf(s, picked);
  const path = sight?.path ?? null;
  const formula = mode === 'wedge' ? imageCount(s.theta, Math.abs(s.obj[1] - s.theta / 2) < 1e-9) : null;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (mode === 'wedge') {
      if (s.theta === 90) mark('ninety');
      if (s.theta === 60) mark('sixty');
      if (s.theta === 72 && imgs.length === 4) mark('bisector');
      if (picked && picked.order >= 2 && path) mark('see-double');
    } else {
      if (picked && picked.order >= 3 && path) mark('see-third');
      if (s.gap !== initial(props).gap) mark('gap');
    }
  }, [s, imgs.length, picked, path, props.id, props.tasks, mode]);

  const viewOf = (view: View): View =>
    mode === 'wedge'
      ? { ...view, ox: 0, oy: 0, ppm: Math.min(view.w / (2 * W_HALF_W), view.h / (2 * W_HALF_H)) }
      : { ...view, ox: (P_X0 + P_X1) / 2, oy: 0, ppm: Math.min(view.w / (P_X1 - P_X0), view.h / (2 * P_HALF_H)) };

  const describe = (st: State) => {
    const list = imagesOf(st);
    const pk = findPick(list, st.pick);
    const seen = sightOf(st, pk);
    const setup =
      mode === 'wedge'
        ? `שתי מראות בזווית ${st.theta} מעלות. העצם במרחק ${fmt(st.obj[0])} ס"מ מהציר, בזווית ${st.obj[1]} מעלות ממראה 1. יש ${list.length} דמויות, כולן על מעגל סביב הציר.`
        : `שתי מראות מקבילות במרחק ${fmt(st.gap)} ס"מ זו מזו. העצם ${fmt(st.obj[0])} ס"מ לפני מראה 1. רואים ${list.length} דמויות עד ארבע החזרות, ויש עוד אינסוף רחוקות יותר.`;
    const pickTxt = pk
      ? `נבחרה דמות ${pk.name}, מ־${pk.order} ${pk.order === 1 ? 'החזרה אחת' : 'החזרות'}: ${seen ? 'העין רואה אותה' : 'מהמקום הזה העין לא רואה אותה'}.`
      : 'לא נבחרה דמות.';
    return `${setup} ${pickTxt}`;
  };

  /* ---- drawing */
  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = viewOf(view);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);

    // the circle on which every image of a wedge lies
    if (mode === 'wedge' && s.circle) {
      const c = S([0, 0]);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.ink3, 0.8);
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.arc(c[0], c[1], s.obj[0] * V.ppm, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (mode === 'parallel') {
      // the line of the images
      const a = S([P_X0, P[1]]);
      const b = S([P_X1, P[1]]);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.ink3, 0.6);
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.restore();
    }

    // the ray from the object to the eye for the picked image
    if (sight) {
      const { path: pts, chain } = sight;
      for (let k = 0; k + 1 < pts.length; k++) {
        ray(ctx, S(pts[k]), S(pts[k + 1]), { color: k === 0 ? p.ray : p.rayRefl, width: 2.4, every: 70 });
      }
      // the normal at every reflection point: equal angles on both sides of it
      chain.forEach((j, k) => {
        const n = frontNormal(m[j]);
        normalLine(ctx, p, S(pts[k + 1]), n[0], -n[1], 26);
      });
      if (picked) extension(ctx, S(pts[pts.length - 2]), S(picked.point), p.rayRefl);
    }

    // mirrors with their names, written behind them
    m.forEach((mi, i) => {
      const n = frontNormal(mi);
      mirrorGlyph(ctx, p, S(mi.a), S(mi.b), n[0], -n[1], handle === 'mirror' && i === 1);
      const far = mode === 'wedge' ? (i === 0 ? mi.b : mi.a) : i === 0 ? mi.b : mi.a;
      // behind the far end, pushed off the line by about half the label's width when the mirror is upright
      const e = S(far);
      const off = 14 + 26 * Math.abs(n[0]);
      label(ctx, p, `מראה ${i + 1}`, e[0] - n[0] * off, clamp(e[1] + n[1] * off, 14, view.h - 30), { color: p.ink2, size: 12, weight: 700 });
    });
    if (mode === 'wedge') {
      // θ at the hinge
      const c = S([0, 0]);
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(c[0], c[1], 24, 0, -rad(s.theta), true);
      ctx.stroke();
      ctx.restore();
      const mid = rad(s.theta / 2);
      label(ctx, p, 'θ', c[0] + Math.cos(mid) * 36, c[1] - Math.sin(mid) * 36, { color: p.ink2, size: 14, weight: 700 }, false);
    }

    // images, then the object and the eye on top
    for (const im of imgs) {
      const at = S(im.point);
      if (at[0] < -10 || at[0] > view.w + 10 || at[1] < -10 || at[1] > view.h + 10) continue;
      const isPick = picked === im;
      pointMark(ctx, p, at, 'image');
      if (isPick) {
        ctx.save();
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(at[0], at[1], 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      label(ctx, p, im.name, at[0] + 4, at[1] - 17, { color: p.accent, size: isPick ? 14 : 12, weight: 700 }, false);
    }
    pointMark(ctx, p, S(P), 'object', 'P', handle === 'obj');
    const lookAt = path ? path[path.length - 2] : mode === 'wedge' ? ([0, 0] as Vec2) : ([0, s.eye[1]] as Vec2);
    const E = S(s.eye);
    const L = S(lookAt);
    eyeGlyph(ctx, p, E, Math.atan2(L[1] - E[1], L[0] - E[0]), handle === 'eye');

    const status = !picked ? 'בחרו דמות: לחצו עליה' : path ? `העין רואה את דמות ${ltr(picked.name)}` : `מכאן העין לא רואה את דמות ${ltr(picked.name)}`;
    label(ctx, p, status, 14, view.h - 16, { color: p.ink, size: 13, align: 'left', weight: 700 });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, {
    worldWidth: mode === 'wedge' ? 2 * W_HALF_W : P_X1 - P_X0,
    worldHeight: mode === 'wedge' ? 2 * W_HALF_H : 2 * P_HALF_H,
    animate: false,
  });
  useEffect(invalidate, [s, handle, mode]);

  /* ---- interaction */
  const setTheta = (st: State, t: number): State => {
    const theta = clampTheta(t);
    return { ...st, theta, obj: clampObjWedge(st.obj, theta) };
  };
  const setGap = (st: State, g: number): State => {
    const gap = clampGap(Math.max(g, st.obj[0] + 0.5, st.eye[0] + 0.5));
    return { ...st, gap };
  };
  const moveObj = (st: State, w: Vec2): State => {
    if (mode === 'parallel') return { ...st, obj: clampObjPar(w, st.gap) };
    const r = Math.hypot(w[0], w[1]);
    const phi = (Math.atan2(w[1], w[0]) * 180) / Math.PI;
    return { ...st, obj: clampObjWedge([r, phi < -90 ? phi + 360 : phi], st.theta) };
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
        const [qx, qy] = toScreen(V, q[0], q[1]);
        return Math.hypot(qx - sx, qy - sy);
      };
      const segDist = (mm: Mirror) => {
        const a = toScreen(V, mm.a[0], mm.a[1]);
        const b = toScreen(V, mm.b[0], mm.b[1]);
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const t = clamp(((sx - a[0]) * dx + (sy - a[1]) * dy) / (dx * dx + dy * dy), 0, 1);
        return Math.hypot(a[0] + t * dx - sx, a[1] + t * dy - sy);
      };
      const cands: [Handle | 'img', number][] = [
        ['obj', near(P)],
        ['eye', near(s.eye)],
        ['mirror', segDist(m[1]) + 4],
      ];
      const hitImg = imgs.map((im) => [im, near(im.point)] as const).sort((a, b) => a[1] - b[1])[0];
      if (hitImg) cands.push(['img', hitImg[1] + 2]);
      cands.sort((a, b) => a[1] - b[1]);
      const [what, d] = cands[0];
      if (d > 28) return;
      if (what === 'img') {
        const next = { ...s, pick: hitImg[0].name.split('=')[0] };
        setS(next);
        setLive(describe(next));
        return;
      }
      drag.current = what;
      setHandle(what);
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (!drag.current) return;
    if (drag.current === 'obj') setS((prev) => moveObj(prev, w));
    else if (drag.current === 'eye') setS((prev) => ({ ...prev, eye: clampEye(w, mode, prev.gap) }));
    else if (mode === 'wedge') {
      let a = (Math.atan2(w[1], w[0]) * 180) / Math.PI;
      if (a < -90) a += 360;
      setS((prev) => setTheta(prev, a));
    } else setS((prev) => setGap(prev, w[0]));
  };

  const cyclePick = (dir: 1 | -1) => {
    if (imgs.length === 0) return;
    const i = picked ? imgs.indexOf(picked) : -1;
    const next = imgs[(i + dir + imgs.length) % imgs.length];
    const st = { ...s, pick: next.name.split('=')[0] };
    setS(st);
    setLive(describe(st));
  };

  const onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (k === 'o' || k === 'e' || k === 'm') {
      setHandle(k === 'o' ? 'obj' : k === 'e' ? 'eye' : 'mirror');
      setLive(k === 'o' ? 'החצים מזיזים את העצם.' : k === 'e' ? 'החצים מזיזים את העין.' : mode === 'wedge' ? 'החצים משנים את הזווית בין המראות.' : 'החצים משנים את המרחק בין המראות.');
      e.preventDefault();
      return;
    }
    if (k === 'n' || k === 'p') {
      cyclePick(k === 'n' ? 1 : -1);
      e.preventDefault();
      return;
    }
    const dirs: Record<string, Vec2> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const d = dirs[e.key];
    if (!d) return;
    e.preventDefault();
    const h = handle ?? 'eye';
    if (!handle) setHandle('eye');
    let next = s;
    if (h === 'eye') {
      const step = e.shiftKey ? 2 : 0.5;
      next = { ...s, eye: clampEye([s.eye[0] + d[0] * step, s.eye[1] + d[1] * step], mode, s.gap) };
    } else if (h === 'obj') {
      if (mode === 'wedge') next = { ...s, obj: clampObjWedge([s.obj[0] + d[1] * 0.5, s.obj[1] - d[0] * (e.shiftKey ? 5 : 1)], s.theta) };
      else next = { ...s, obj: clampObjPar([s.obj[0] + d[0] * 0.5, s.obj[1] + d[1] * 0.5], s.gap) };
    } else {
      const delta = d[0] !== 0 ? -d[0] : d[1];
      next = mode === 'wedge' ? setTheta(s, s.theta + delta * (e.shiftKey ? 5 : 1)) : setGap(s, s.gap + delta * 0.5);
    }
    setS(next);
    setLive(describe(next));
  };

  /* ---- readouts and controls */
  const pickSeen = picked ? (path ? 'רואה' : 'לא רואה') : '—';
  const readout =
    mode === 'wedge' ? (
      <>
        <span>
          <b class="q">θ = {s.theta}°</b>
        </span>
        <span>
          <b class="q">360°/θ = {fmt(360 / s.theta, 2)}</b>
        </span>
        <span>
          דמויות: <b class="q">{imgs.length}</b>
        </span>
        <span>
          לפי הנוסחה: <b class="q">{formula === null ? 'אין מספר שלם, תלוי במקום העצם' : formula}</b>
        </span>
        <span>
          מרחק העצם מהציר: <b class="q">{fmt(s.obj[0])} ס"מ</b>
        </span>
        <span>
          דמות נבחרת:{' '}
          <b class="q">
            {picked ? (
              <>
                <bdi dir="ltr">{picked.name}</bdi>, {picked.order} החזרות, {fmt(dist(picked.point, [0, 0]))} ס"מ מהציר
              </>
            ) : (
              '—'
            )}
          </b>
        </span>
        <span>
          העין: <b class="q">{pickSeen}</b>
        </span>
      </>
    ) : (
      <>
        <span>
          <b class="q">L = {fmt(s.gap)} ס"מ</b>
        </span>
        <span>
          <b class="q">a = {fmt(s.obj[0])} ס"מ</b> (העצם ממראה 1)
        </span>
        <span>
          דמות נבחרת:{' '}
          <b class="q">
            {picked ? (
              <>
                <bdi dir="ltr">{picked.name}</bdi>, {fmt(Math.abs(picked.point[0] - (picked.point[0] < 0 ? 0 : s.gap)))} ס"מ מאחורי מראה {picked.point[0] < 0 ? 1 : 2}, {fmt(dist(picked.point, P))} ס"מ מהעצם
              </>
            ) : (
              '—'
            )}
          </b>
        </span>
        <span>
          העין: <b class="q">{pickSeen}</b>
        </span>
      </>
    );

  return (
    <SimShell
      fig={props.id}
      label={describe(s)}
      canvasRef={canvasRef}
      aspect={mode === 'wedge' ? W_HALF_W / W_HALF_H : (P_X1 - P_X0) / (2 * P_HALF_H)}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        setHandle(null);
        setLive('האיור אופס.');
      }}
      readout={readout}
      controls={
        <>
          {mode === 'wedge' ? (
            <>
              <Slider label="הזווית בין המראות θ" min={30} max={180} step={1} value={s.theta} format={(v) => `${v}°`} onChange={(v) => setS(setTheta(s, v))} />
              <div class="group" role="group" aria-label="זוויות מוכנות">
                {[120, 90, 72, 60, 45].map((t) => (
                  <Toggle key={t} label={`${t}°`} on={s.theta === t} onChange={() => setS(setTheta(s, t))} />
                ))}
                <Toggle label="העצם על חוצה הזווית" on={Math.abs(s.obj[1] - s.theta / 2) < 1e-9} onChange={() => setS({ ...s, obj: clampObjWedge([s.obj[0], s.theta / 2], s.theta) })} />
                <Toggle label="המעגל" on={s.circle} onChange={(v) => setS({ ...s, circle: v })} />
              </div>
            </>
          ) : (
            <Slider label="המרחק בין המראות L" min={4} max={14} step={0.5} value={s.gap} format={(v) => `${fmt(v)} ס"מ`} onChange={(v) => setS(setGap(s, v))} />
          )}
          <div class="group" role="group" aria-label="בחירת דמות">
            <span class="group-label">דמות:</span>
            {imgs.slice(0, 14).map((im) => (
              <Toggle key={im.name} label={<bdi dir="ltr">{im.name}</bdi>} on={picked === im} onChange={() => setS({ ...s, pick: im.name.split('=')[0] })} />
            ))}
          </div>
          <p class="hint">
            גררו את העצם, את העין או את מראה 2, ולחצו על דמות כדי לבחור אותה. במקלדת: o, e, m בוחרים מה החצים מזיזים (עצם, עין, מראה), ו־n, p עוברים בין הדמויות. השם של דמות הוא סדר
            המראות שהאור פוגע בהן בדרך מהעצם לעין.
          </p>
        </>
      }
    />
  );
}
