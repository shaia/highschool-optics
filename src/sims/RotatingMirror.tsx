/**
 * The turning mirror of lesson 2.5, in two modes. Units are centimetres.
 *
 * `lever` (optical lever): a fixed laser shines along +x on a mirror at 45° that sends the beam straight
 * down to a scale D below. The student turns the mirror by α (drag it, or ←/→): the normal turns by α, the
 * reflected beam by 2α (physics/mirror reflectDir, rotateMirror, rotationDeg) and the spot moves D·tan 2α
 * along the scale (physics/mirror-pair leverShift). The ray of α = 0 stays as a dashed ghost with the 2α arc.
 * The laser itself can be turned by β instead (↑/↓, or drag it): the reflected beam then turns β the other way.
 *
 * `pair`: two mirrors hinged at angle θ. A laser sends a ray to mirror 1 at incidence θ₁; it reflects to
 * mirror 2 (incidence γ = θ − θ₁) and leaves (physics/mirror traceMirrors). A dashed copy of the incoming
 * direction at the second hit shows the angle between the rays, 360° − 2θ (or 2θ the other way), whatever
 * θ₁, and whatever the turn of the pair as a whole.
 *
 * Steps drive it with { alpha, beta } (lever) or { theta, inc, turn } (pair).
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { deviationDeg, frontNormal, hitMirror, incidenceAngle, reflectDir, rotateMirror, rotationDeg, traceMirrors, twoMirrorDeviationDeg, type Mirror } from '~/physics/mirror';
import { leverShift, raysAngleDeg, secondIncidenceDeg, wedge } from '~/physics/mirror-pair';
import { norm, sub, type Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { angleArc, laser, mirrorGlyph, normalLine, ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr, MINUS } from './core/text';

const TASK_LABEL: Record<string, string> = {
  double: 'סובבו את המראה ב־10°. בכמה הסתובבה הקרן המוחזרת?',
  laser: 'החזירו את המראה למקום, וסובבו את הלייזר במקומה. לאן הסתובבה הקרן המוחזרת, ובכמה?',
  corner: 'כוונו את הזווית בין המראות ל־90°. לאן יוצאת הקרן?',
  'any-angle': 'בזווית 90°, שנו את זווית הפגיעה θ₁ לפחות ב־20°. האם הכיוון של הקרן היוצאת השתנה ביחס לקרן הפוגעת?',
  'turn-pair': 'סובבו את זוג המראות כולו. מה קרה לזווית בין הקרן הפוגעת לקרן היוצאת?',
};

type Mode = 'lever' | 'pair';

interface State {
  /** lever: the mirror's turn [deg], counter-clockwise positive */
  alpha: number;
  /** lever: the laser's turn [deg] */
  beta: number;
  /** pair: angle between the mirrors [deg] */
  theta: number;
  /** pair: incidence on mirror 1 [deg] */
  inc: number;
  /** pair: turn of the whole pair from the symmetric position [deg] */
  turn: number;
}

export interface RotatingMirrorProps {
  id: string;
  mode?: Mode;
  alpha?: number;
  beta?: number;
  theta?: number;
  inc?: number;
  turn?: number;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const half = (x: number) => Math.round(x * 2) / 2;
const rad = (d: number) => (d * Math.PI) / 180;
const fmt = (x: number, d = 1) => (Math.abs(x) < 0.05 ? '0' : x.toFixed(d).replace(/\.0$/, '').replace('-', MINUS));

const clampAlpha = (a: number) => clamp(half(a), -12, 12);
const clampBeta = (b: number) => clamp(half(b), -10, 10);
const clampTheta = (t: number) => clamp(Math.round(t), 30, 150);
const clampInc = (i: number) => clamp(Math.round(i), 5, 85);
const clampTurn = (t: number) => clamp(Math.round(t), -30, 30);

const initial = (p: RotatingMirrorProps): State => ({
  alpha: clampAlpha(p.alpha ?? 0),
  beta: clampBeta(p.beta ?? 0),
  theta: clampTheta(p.theta ?? 90),
  inc: clampInc(p.inc ?? 30),
  turn: clampTurn(p.turn ?? 0),
});

/* ---- lever geometry [cm]: mirror centre O, laser to the left, scale D below */
const O: Vec2 = [0, 25];
const D = 85;
const M_HALF = 12;
const LASER_R = 78;
const SCALE_Y = O[1] - D;
const SCALE_HALF = 45;
/** the mirror at α = 0: at 45°, its face looking down-left (left of a → b) */
const M0: Mirror = { a: [O[0] + M_HALF * Math.SQRT1_2, O[1] - M_HALF * Math.SQRT1_2], b: [O[0] - M_HALF * Math.SQRT1_2, O[1] + M_HALF * Math.SQRT1_2] };
const L_X0 = -94;
const L_X1 = 62;
const L_Y0 = -74;
const L_Y1 = 43;

/* ---- pair geometry [cm] */
const HINGE: Vec2 = [0, -46];
const PM_LEN = 78;
const HIT_S = 42;
const P_X0 = -80;
const P_X1 = 80;
const P_Y0 = -58;
const P_Y1 = 62;

export default function RotatingMirror(props: RotatingMirrorProps) {
  const mode: Mode = props.mode ?? 'lever';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [handle, setHandle] = useState<'mirror' | 'laser' | null>(null);
  const drag = useRef<'mirror' | 'laser' | 'mirror2' | null>(null);
  const startInc = useRef(s.inc);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          alpha: typeof st.alpha === 'number' ? clampAlpha(st.alpha) : prev.alpha,
          beta: typeof st.beta === 'number' ? clampBeta(st.beta) : prev.beta,
          theta: typeof st.theta === 'number' ? clampTheta(st.theta) : prev.theta,
          inc: typeof st.inc === 'number' ? clampInc(st.inc) : prev.inc,
          turn: typeof st.turn === 'number' ? clampTurn(st.turn) : prev.turn,
        }));
      }),
    [props.id],
  );

  /* ---- lever physics */
  const lever = (st: State) => {
    const mirror = rotateMirror(M0, rad(st.alpha), O);
    const dIn: Vec2 = [Math.cos(rad(st.beta)), Math.sin(rad(st.beta))];
    const r0 = reflectDir([1, 0], M0);
    const r = reflectDir(dIn, mirror);
    const turned = rotationDeg(r0, r);
    // where the reflected beam meets the scale (a horizontal line D below O)
    const spotX = r[1] < -1e-9 ? O[0] + ((SCALE_Y - O[1]) / r[1]) * r[0] : null;
    const th1 = (incidenceAngle(dIn, mirror) * 180) / Math.PI;
    return { mirror, dIn, r0, r, turned, spotX, th1 };
  };

  /* ---- pair physics */
  const pair = (st: State) => {
    const base = 90 - st.theta / 2 + st.turn;
    const m = wedge(st.theta, PM_LEN, HINGE, base);
    const u: Vec2 = [Math.cos(rad(base)), Math.sin(rad(base))];
    const n = frontNormal(m[0]);
    const hit: Vec2 = [HINGE[0] + u[0] * HIT_S, HINGE[1] + u[1] * HIT_S];
    // incoming: toward mirror 1 at θ₁ from its normal, moving toward the hinge side
    const d = norm([-n[0] * Math.cos(rad(st.inc)) - u[0] * Math.sin(rad(st.inc)), -n[1] * Math.cos(rad(st.inc)) - u[1] * Math.sin(rad(st.inc))]);
    // the laser stays inside the wedge: back along the beam, but not past mirror 2
    const behind = hitMirror(hit, [-d[0], -d[1]], m[1]);
    const back = behind ? Math.min(46, behind.t * 0.8) : 46;
    const start: Vec2 = [hit[0] - d[0] * back, hit[1] - d[1] * back];
    const tr = traceMirrors(start, d, m, { maxBounces: 2, length: 70, oneSided: true });
    const both = tr.hits.length === 2 && tr.hits[0] === 0 && tr.hits[1] === 1;
    const gamma = both ? (incidenceAngle(sub(tr.points[2], tr.points[1]), m[1]) * 180) / Math.PI : null;
    return { m, start, d, tr, both, gamma, base };
  };

  const L = lever(s);
  const Pr = pair(s);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (mode === 'lever') {
      if (Math.abs(s.alpha) >= 10 && s.beta === 0) mark('double');
      if (s.alpha === 0 && Math.abs(s.beta) >= 3) mark('laser');
    } else {
      if (s.theta === 90 && Pr.both) mark('corner');
      if (s.theta === 90 && Pr.both && Math.abs(s.inc - startInc.current) >= 20) mark('any-angle');
      if (s.turn !== 0 && Pr.both) mark('turn-pair');
    }
  }, [s, mode, Pr.both, props.id, props.tasks]);

  useEffect(() => {
    if (s.theta !== 90) startInc.current = s.inc;
  }, [s.theta, s.inc]);

  const viewOf = (view: View): View =>
    mode === 'lever'
      ? { ...view, ox: (L_X0 + L_X1) / 2, oy: (L_Y0 + L_Y1) / 2, ppm: Math.min(view.w / (L_X1 - L_X0), view.h / (L_Y1 - L_Y0)) }
      : { ...view, ox: (P_X0 + P_X1) / 2, oy: (P_Y0 + P_Y1) / 2, ppm: Math.min(view.w / (P_X1 - P_X0), view.h / (P_Y1 - P_Y0)) };

  const describe = (st: State) => {
    if (mode === 'lever') {
      const l = lever(st);
      return `מראה מסובבת ב־${fmt(st.alpha)} מעלות${st.beta !== 0 ? ` והלייזר מסובב ב־${fmt(st.beta)} מעלות` : ''}. הקרן המוחזרת הסתובבה ב־${fmt(l.turned)} מעלות, והכתם על הסרגל ${l.spotX === null ? 'יצא מהסרגל' : `זז ${fmt(l.spotX)} ס"מ`}.`;
    }
    const q = pair(st);
    return q.both
      ? `שתי מראות בזווית ${st.theta} מעלות. הקרן פוגעת במראה 1 בזווית ${st.inc} מעלות ובמראה 2 בזווית ${fmt(q.gamma!)} מעלות. אחרי שתי ההחזרות היא הסתובבה ב־${twoMirrorDeviationDeg(st.theta)} מעלות: בין הקרן היוצאת לפוגעת יש ${raysAngleDeg(st.theta)} מעלות.`
      : `שתי מראות בזווית ${st.theta} מעלות. בזווית פגיעה ${st.inc} מעלות הקרן לא מגיעה למראה 2.`;
  };

  /* ---- drawing */
  const drawLever = ({ ctx, palette: p }: FrameInfo, V: View) => {
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const Os = S(O);
    // the scale: a ruler with ticks every 5 cm, numbers every 10 cm
    const a = S([O[0] - SCALE_HALF, SCALE_Y]);
    const b = S([O[0] + SCALE_HALF, SCALE_Y]);
    ctx.save();
    ctx.fillStyle = withAlpha(p.paper2, 0.9);
    ctx.fillRect(a[0], a[1], b[0] - a[0], 10);
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(a[0], a[1], b[0] - a[0], 10);
    for (let x = -SCALE_HALF; x <= SCALE_HALF + 1e-9; x += 5) {
      const t = S([O[0] + x, SCALE_Y]);
      ctx.beginPath();
      ctx.moveTo(t[0], t[1]);
      ctx.lineTo(t[0], t[1] + (x % 10 === 0 ? 10 : 5));
      ctx.stroke();
      if (x % 20 === 0) label(ctx, p, x < 0 ? `${MINUS}${-x}` : `${x}`, t[0], t[1] + 22, { color: p.ink2, size: 11, weight: 600 }, false);
    }
    ctx.restore();
    label(ctx, p, 'סרגל (ס"מ)', a[0], a[1] + 40, { color: p.ink2, size: 12, align: 'left' });

    // the ghost of α = 0: the old normal and the old reflected beam, dashed
    const n0 = frontNormal(M0);
    const ghostEnd = S([O[0], SCALE_Y]);
    ctx.save();
    ctx.strokeStyle = withAlpha(p.ink3, 0.9);
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(Os[0], Os[1]);
    ctx.lineTo(ghostEnd[0], ghostEnd[1]);
    ctx.stroke();
    ctx.restore();
    if (s.alpha !== 0) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      mirrorGlyph(ctx, p, S(M0.a), S(M0.b), n0[0], -n0[1]);
      ctx.restore();
    }

    // the laser, the incident ray, the reflected ray to the scale
    const Lw: Vec2 = [O[0] - L.dIn[0] * LASER_R, O[1] - L.dIn[1] * LASER_R];
    const Ls = S(Lw);
    ray(ctx, Ls, Os, { color: p.ray, every: 110 });
    const endW: Vec2 = L.spotX !== null && Math.abs(L.spotX - O[0]) <= SCALE_HALF + 30 ? [L.spotX, SCALE_Y] : [O[0] + L.r[0] * 90, O[1] + L.r[1] * 90];
    ray(ctx, Os, S(endW), { color: p.rayRefl, every: 110 });
    laser(ctx, p, Ls, Math.atan2(Os[1] - Ls[1], Os[0] - Ls[0]), handle === 'laser');

    // the mirror and its normal
    const n = frontNormal(L.mirror);
    normalLine(ctx, p, Os, n[0], -n[1], 70);
    mirrorGlyph(ctx, p, S(L.mirror.a), S(L.mirror.b), n[0], -n[1], handle === 'mirror');

    // the spot
    if (L.spotX !== null && Math.abs(L.spotX - O[0]) <= SCALE_HALF) {
      const sp = S([L.spotX, SCALE_Y]);
      ctx.save();
      ctx.fillStyle = p.rayRefl;
      ctx.beginPath();
      ctx.arc(sp[0], sp[1], 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    // arcs: α between the old and new normal (on the far side of the incident ray), 2α between the old and new beam
    const ang = (v: Vec2) => Math.atan2(-v[1], v[0]);
    if (Math.abs(s.alpha) >= 1) angleArc(ctx, p, Os, ang(n0), ang(n), 58, p.ink2, 'α');
    if (Math.abs(L.turned) >= 1) angleArc(ctx, p, Os, ang(L.r0), ang(L.r), 112, p.rayRefl, Math.abs(s.beta) < 1e-9 ? '2α' : `${fmt(L.turned)}°`);
    if (Math.abs(s.beta) >= 1) angleArc(ctx, p, Os, Math.PI, ang([-L.dIn[0], -L.dIn[1]]), 90, p.ray, 'β');
  };

  const drawPair = ({ ctx, view, palette: p }: FrameInfo, V: View) => {
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);
    const { m, start, d, tr, both, base } = Pr;
    m.forEach((mi, i) => {
      const n = frontNormal(mi);
      mirrorGlyph(ctx, p, S(mi.a), S(mi.b), n[0], -n[1], drag.current === 'mirror2' && i === 1);
      const far = i === 0 ? mi.b : mi.a;
      // behind the far end, pushed off the line by about half the label's width when the mirror is steep
      const e = S(far);
      const off = 14 + 26 * Math.abs(n[0]);
      label(ctx, p, `מראה ${i + 1}`, e[0] - n[0] * off, Math.max(14, Math.min(view.h - 30, e[1] + n[1] * off)), { color: p.ink2, size: 12, weight: 700 });
    });
    const H = S(HINGE);
    // θ at the hinge (screen angles: y down)
    angleArc(ctx, p, H, -rad(base), -rad(base + s.theta), 30, p.ink2, 'θ');

    // the ray
    for (let k = 0; k + 1 < tr.points.length; k++) {
      ray(ctx, S(tr.points[k]), S(tr.points[k + 1]), { color: k === 0 ? p.ray : p.rayRefl, every: 90 });
    }
    const Ls = S(start);
    const H1 = S(tr.points[1]);
    laser(ctx, p, Ls, Math.atan2(H1[1] - Ls[1], H1[0] - Ls[0]), handle === 'laser');
    const ang = (v: Vec2) => Math.atan2(-v[1], v[0]);
    // normals and the angles of incidence at both hits
    if (tr.hits[0] === 0) {
      const n = frontNormal(m[0]);
      normalLine(ctx, p, H1, n[0], -n[1], 44);
      angleArc(ctx, p, H1, ang(n), ang([-d[0], -d[1]]), 34, p.ray, 'θ₁');
      const out1 = sub(tr.points[2], tr.points[1]);
      angleArc(ctx, p, H1, ang(n), ang(out1), 24, p.rayRefl, "θ₁'");
    }
    if (both) {
      const H2 = S(tr.points[2]);
      const n = frontNormal(m[1]);
      normalLine(ctx, p, H2, n[0], -n[1], 44);
      const in2 = sub(tr.points[1], tr.points[2]);
      angleArc(ctx, p, H2, ang(n), ang(in2), 34, p.rayRefl, 'γ');
      angleArc(ctx, p, H2, ang(n), ang(tr.out), 24, p.rayRefl, "γ'");
      // a dashed copy of the incoming direction at the second hit, and the angle between the rays
      const ghost = S([tr.points[2][0] + d[0] * 30, tr.points[2][1] + d[1] * 30]);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.ray, 0.8);
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(H2[0], H2[1]);
      ctx.lineTo(ghost[0], ghost[1]);
      ctx.stroke();
      ctx.restore();
      angleArc(ctx, p, H2, ang(d), ang(tr.out), 62, p.accent, `${fmt(deviationDeg(d, tr.out), 0)}°`);
    }
    const msg = both ? (s.theta === 90 ? 'הקרן חוזרת במקביל לקרן הפוגעת' : '') : 'הקרן לא מגיעה למראה 2';
    if (msg) label(ctx, p, msg, 14, view.h - 16, { color: p.ink, size: 13, align: 'left', weight: 700 });
  };

  const draw = (f: FrameInfo) => {
    const V = viewOf(f.view);
    if (mode === 'lever') drawLever(f, V);
    else drawPair(f, V);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, {
    worldWidth: mode === 'lever' ? L_X1 - L_X0 : P_X1 - P_X0,
    worldHeight: mode === 'lever' ? L_Y1 - L_Y0 : P_Y1 - P_Y0,
    animate: false,
  });
  useEffect(invalidate, [s, handle, mode]);

  /* ---- interaction */
  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v) return;
    const V = viewOf(v);
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const w = toWorld(V, sx, sy) as Vec2;
    if (phase === 'down') {
      const scr = (q: Vec2) => toScreen(V, q[0], q[1]);
      const dTo = (q: Vec2) => {
        const [qx, qy] = scr(q);
        return Math.hypot(qx - sx, qy - sy);
      };
      if (mode === 'lever') {
        const laserW: Vec2 = [O[0] - L.dIn[0] * LASER_R, O[1] - L.dIn[1] * LASER_R];
        drag.current = dTo(laserW) < 40 ? 'laser' : 'mirror';
      } else {
        const end2 = Pr.m[1].a;
        drag.current = dTo(Pr.start) < 40 ? 'laser' : dTo(end2) < 60 || dTo([(end2[0] + HINGE[0]) / 2, (end2[1] + HINGE[1]) / 2]) < 40 ? 'mirror2' : 'laser';
      }
      setHandle(drag.current === 'laser' ? 'laser' : 'mirror');
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (!drag.current) return;
    if (mode === 'lever') {
      const a = (Math.atan2(w[1] - O[1], w[0] - O[0]) * 180) / Math.PI;
      if (drag.current === 'laser') {
        // the laser sits on the far side of its beam: direction from O to the pointer is the beam reversed
        setS((prev) => ({ ...prev, beta: clampBeta(a > 0 ? a - 180 : a + 180) }));
      } else {
        // the pointer on the mirror's line: 135° (upper end) or −45° (lower end) at α = 0
        const along = a > 45 || a < -135 ? a - 135 : a + 45;
        const wrapped = ((along + 540) % 360) - 180;
        setS((prev) => ({ ...prev, alpha: clampAlpha(wrapped) }));
      }
    } else if (drag.current === 'mirror2') {
      const a = (Math.atan2(w[1] - HINGE[1], w[0] - HINGE[0]) * 180) / Math.PI;
      // mirror 2 lies at base + θ, with base = 90 − θ/2 + turn: θ = 2(a − 90 − turn)
      setS((prev) => ({ ...prev, theta: clampTheta(2 * (a - 90 - prev.turn)) }));
    } else {
      // the laser: its direction to the first hit sets θ₁
      setS((prev) => {
        const q = pair(prev);
        const hit = q.tr.points[1] ?? [HINGE[0] + Math.cos(rad(q.base)) * HIT_S, HINGE[1] + Math.sin(rad(q.base)) * HIT_S];
        const toPtr = norm(sub(w, hit));
        const n = frontNormal(q.m[0]);
        const u: Vec2 = [Math.cos(rad(q.base)), Math.sin(rad(q.base))];
        const i1 = (Math.atan2(toPtr[0] * u[0] + toPtr[1] * u[1], toPtr[0] * n[0] + toPtr[1] * n[1]) * 180) / Math.PI;
        return { ...prev, inc: clampInc(i1) };
      });
    }
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : mode === 'lever' ? 0.5 : 1;
    let next = s;
    if (mode === 'lever') {
      if (e.key === 'ArrowLeft') next = { ...s, alpha: clampAlpha(s.alpha + step) };
      else if (e.key === 'ArrowRight') next = { ...s, alpha: clampAlpha(s.alpha - step) };
      else if (e.key === 'ArrowUp') next = { ...s, beta: clampBeta(s.beta + step) };
      else if (e.key === 'ArrowDown') next = { ...s, beta: clampBeta(s.beta - step) };
      else return;
      setHandle(e.key === 'ArrowUp' || e.key === 'ArrowDown' ? 'laser' : 'mirror');
    } else {
      if (e.key === 'ArrowLeft') next = { ...s, inc: clampInc(s.inc + step) };
      else if (e.key === 'ArrowRight') next = { ...s, inc: clampInc(s.inc - step) };
      else if (e.key === 'ArrowUp') next = { ...s, theta: clampTheta(s.theta + step) };
      else if (e.key === 'ArrowDown') next = { ...s, theta: clampTheta(s.theta - step) };
      else if (e.key === 'PageUp') next = { ...s, turn: clampTurn(s.turn + step) };
      else if (e.key === 'PageDown') next = { ...s, turn: clampTurn(s.turn - step) };
      else return;
      setHandle(e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? 'laser' : 'mirror');
    }
    e.preventDefault();
    setS(next);
    setLive(describe(next));
  };

  const readout =
    mode === 'lever' ? (
      <>
        <span>
          המראה: <b class="q">α = {fmt(s.alpha)}°</b>
        </span>
        <span>
          הלייזר: <b class="q">β = {fmt(s.beta)}°</b>
        </span>
        <span>
          <b class="q">θ₁ = θ₁′ = {fmt(L.th1)}°</b>
        </span>
        <span>
          הקרן המוחזרת הסתובבה ב־<b class="q"><bdi dir="ltr">{fmt(L.turned)}°</bdi></b>
        </span>
        <span>
          <b class="q">D = {D} ס"מ</b>
        </span>
        <span>
          הכתם זז: <b class="q">{L.spotX === null || Math.abs(L.spotX - O[0]) > SCALE_HALF ? 'יצא מהסרגל' : <bdi dir="ltr">{fmt(L.spotX - O[0])} ס"מ</bdi>}</b>
          {s.beta === 0 && (
            <>
              {' '}
              (D·tan 2α = <bdi dir="ltr">{fmt(leverShift(D, s.alpha))}</bdi>)
            </>
          )}
        </span>
      </>
    ) : (
      <>
        <span>
          <b class="q">θ = {s.theta}°</b>
        </span>
        <span>
          <b class="q">θ₁ = {s.inc}°</b>
        </span>
        <span>
          <b class="q">γ = {Pr.gamma === null ? '—' : `${fmt(Pr.gamma)}°`}</b> (θ − θ₁ = <bdi dir="ltr">{fmt(secondIncidenceDeg(s.theta, s.inc))}°</bdi>)
        </span>
        <span>
          ההסחה: <b class="q">δ = 360° − 2θ = {twoMirrorDeviationDeg(s.theta)}°</b>
        </span>
        <span>
          בין הקרן היוצאת לפוגעת: <b class="q">{Pr.both ? `${fmt(deviationDeg(Pr.d, Pr.tr.out), 1)}°` : '—'}</b>
        </span>
        <span>
          סיבוב הזוג: <b class="q"><bdi dir="ltr">{fmt(s.turn)}°</bdi></b>
        </span>
      </>
    );

  return (
    <SimShell
      fig={props.id}
      label={describe(s)}
      canvasRef={canvasRef}
      aspect={mode === 'lever' ? (L_X1 - L_X0) / (L_Y1 - L_Y0) : (P_X1 - P_X0) / (P_Y1 - P_Y0)}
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
        mode === 'lever' ? (
          <>
            <Slider label="סיבוב המראה α" min={-12} max={12} step={0.5} value={s.alpha} format={(v) => ltr(`${fmt(v)}°`)} onChange={(v) => setS({ ...s, alpha: clampAlpha(v) })} />
            <Slider label="סיבוב הלייזר β" min={-10} max={10} step={0.5} value={s.beta} format={(v) => ltr(`${fmt(v)}°`)} onChange={(v) => setS({ ...s, beta: clampBeta(v) })} />
            <p class="hint">גררו את המראה כדי לסובב אותה, או את הלייזר. במקלדת: ←/→ מסובבים את המראה, ↑/↓ את הלייזר, Shift לצעד גדול.</p>
          </>
        ) : (
          <>
            <Slider label="הזווית בין המראות θ" min={30} max={150} step={1} value={s.theta} format={(v) => `${v}°`} onChange={(v) => setS({ ...s, theta: clampTheta(v) })} />
            <Slider label="זווית הפגיעה במראה 1, θ₁" min={5} max={85} step={1} value={s.inc} format={(v) => `${v}°`} onChange={(v) => setS({ ...s, inc: clampInc(v) })} />
            <Slider label="סיבוב הזוג כולו" min={-30} max={30} step={1} value={s.turn} format={(v) => ltr(`${fmt(v)}°`)} onChange={(v) => setS({ ...s, turn: clampTurn(v) })} />
            <div class="group" role="group" aria-label="זוויות מוכנות">
              {[120, 90, 60, 45].map((t) => (
                <Toggle key={t} label={`${t}°`} on={s.theta === t} onChange={() => setS({ ...s, theta: t })} />
              ))}
            </div>
            <p class="hint">גררו את הלייזר כדי לשנות את θ₁, ואת מראה 2 כדי לשנות את θ. במקלדת: ←/→ משנים את θ₁, ↑/↓ את θ, PageUp/PageDown מסובבים את הזוג.</p>
          </>
        )
      }
    />
  );
}
