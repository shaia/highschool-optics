/**
 * A periodic wave on a squared rope, and what can be read from it (lesson 7.3).
 *
 * The rope runs from 0 to 24 cm on a grid of 1 cm squares; a sinusoidal wave (by default A = 2 cm, λ = 8 cm,
 * T = 4 s, so v = 2 cm/s, and at t = 0 a crest at x = 2 cm) moves along it to the right or to the left.
 * Below the rope (except in `later`) is the displacement–time graph of marked points, one square = 0.5 s × 1 cm.
 * Modes:
 *
 *  - `later`: the snapshot at t (solid) and the snapshot Δt later (dashed); Δt in steps of T/8. One crest is
 *    tracked with an arrow of length v·Δt; the readouts say how much of the shift shows (v·Δt modulo λ);
 *  - `history`: the snapshot with a marked point P (dragged), an optional "ghost" (the rope a moment later,
 *    dashed), the point just behind P, P's velocity arrow, and P's displacement–time graph drawn as time runs;
 *  - `reverse`: P's displacement–time graph is given whole; the rope at t is built from it alone
 *    (y(x, t) = y_P(t − dir·(x − x_P)/v)) and dashed; "reveal" draws the real rope on top;
 *  - `phase`: two points P and Q (dragged), both displacement–time graphs, Δx, Δx/λ, Δφ = 2πΔx/λ, the time lag
 *    Δx/v and which point leads.
 *
 * Time runs at real speed with requestAnimationFrame; with reduced motion "play" advances in still steps of 0.5 s.
 *
 * Physics from physics/harmonic (harmonic, displacementAt, snapshotAt, featuresAt, motionAt, particleVelocityAt,
 * speedOf) and physics/periodic-graphs (pictureShift, historyFeaturesAt, behind, fromHistory, leadOf). Steps drive
 * it with { t, dt, P, Q, dir, ghost, behind, reveal, whole, play }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { displacementAt, featuresAt, harmonic, motionAt, particleVelocityAt, speedOf, type Harmonic } from '~/physics/harmonic';
import { behind, fromHistory, historyFeaturesAt, leadOf, pictureShift } from '~/physics/periodic-graphs';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { drawAxes, insetBox, makePlot, type Plot } from './core/plot';
import { fromPx, grid, rope, squareFrame, toPx, travelArrow, velocityArrow, type RopeFrame } from './core/rope';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

/** the rope: 0 … 24 cm, one square = 1 cm */
const L = 24;
/** the time graph: 0 … 8 s, one square = 0.5 s */
const T_MAX = 8;
const STEP = 0.5;
/** the ghost: the rope this much later, as a fraction of a period */
const GHOST = 1 / 16;
const N = 24 * 12;

type Mode = 'later' | 'history' | 'reverse' | 'phase';

const TASK_LABEL: Record<string, string> = {
  quarter: 'קבעו Δt של רבע זמן מחזור, ובדקו בכמה משבצות זז הרכס.',
  half: 'קבעו Δt של חצי זמן מחזור. במה התמונה המאוחרת שונה מהמוקדמת?',
  whole: 'קבעו Δt של זמן מחזור שלם. למה התמונות מתלכדות?',
  left: 'הפכו את כיוון ההתקדמות, ובדקו לאן זזה התמונה המאוחרת.',
  rising: 'הזיזו את P לנקודה על קו המנוחה שעולה ברגע הזה.',
  top: 'הזיזו את P לרכס. מה המהירות שלו ברגע הזה?',
  run: 'הריצו את הזמן לפחות זמן מחזור שלם, וקראו את הגרף של P.',
  flip: 'הפכו את כיוון ההתקדמות. מה קרה לכיוון התנועה של P ולגרף שלו?',
  reveal: 'בנו את החבל מהגרף, ואז הציגו את החבל האמיתי ובדקו.',
  later: 'הזיזו את הזמן לרגע אחר, וודאו שהבנייה עדיין מתלכדת עם החבל.',
  opposite: 'הזיזו את Q כך ש־P ו־Q יהיו תמיד בהעתקים מנוגדים.',
  inphase: 'הזיזו את Q כך ששני הגרפים יתלכדו, בלי ש־Q תהיה על P.',
  lead: 'הזיזו את Q כך שהיא תפגר אחרי P ברבע זמן מחזור.',
  far: 'הרחיקו את Q מ־P ביותר מאורך גל אחד. מה נשאר מהפרש המופע בגרפים?',
};

interface State {
  dir: 1 | -1;
  t: number;
  /** the later picture: Δt after t */
  dt: number;
  xP: number;
  xQ: number;
  ghost: boolean;
  showBehind: boolean;
  reveal: boolean;
  /** history: draw P's whole graph faintly ahead of time */
  whole: boolean;
  /** the wave's phase at x = 0, t = 0; flipping the direction keeps the current picture */
  phi: number;
  playing: boolean;
}

export interface PhaseShiftProps {
  id: string;
  mode?: Mode;
  A?: number;
  lambda?: number;
  T?: number;
  dir?: 1 | -1;
  /** phase at x = 0, t = 0 [rad]; π puts a crest at λ/4 when the wave moves right */
  phi0?: number;
  t?: number;
  dt?: number;
  P?: number;
  Q?: number;
  ghost?: boolean;
  behind?: boolean;
  reveal?: boolean;
  whole?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const cX = (x: number) => clamp(Math.round(x), 0, L);
const cT = (x: number) => clamp(Math.round(x * 10) / 10, 0, T_MAX);
const cDt = (x: number) => clamp(Math.round(x * 2) / 2, 0, T_MAX);
/** a number for the readout: at most two decimals, no trailing zeros, U+2212 minus */
const fmt = (x: number) => {
  const r = Math.round(x * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toString().replace('-', '−');
};
/** k·π as a fraction: 0, π/4, π/2, 3π/4, π, 5π/4 … */
function piText(k: number): string {
  if (Math.abs(k) < 1e-9) return '0';
  for (const d of [1, 2, 4, 8]) {
    const n = Math.round(k * d);
    if (Math.abs(n / d - k) < 1e-9) {
      const num = n === 1 ? 'π' : `${n}π`;
      return d === 1 ? num : `${num}/${d}`;
    }
  }
  return `${fmt(k)}π`;
}
/** a fraction of a period: 1/4, 1/2, 3/4, 1¼ … */
function cycleText(c: number): string {
  if (Math.abs(c) < 1e-9) return '0';
  for (const d of [1, 2, 4, 8]) {
    const n = Math.round(c * d);
    if (Math.abs(n / d - c) < 1e-9) return d === 1 ? `${n}` : `${n}/${d}`;
  }
  return fmt(c);
}

/** the phase that draws the default picture at t = 0 for a wave moving in dir: φL = π − φ0 mirrors the snapshot */
const phiFor = (dir: 1 | -1, phi0: number) => (dir === 1 ? phi0 : Math.PI - phi0);

const initial = (p: PhaseShiftProps): State => ({
  dir: p.dir ?? 1,
  phi: phiFor(p.dir ?? 1, p.phi0 ?? Math.PI),
  t: cT(p.t ?? 0),
  dt: cDt(p.dt ?? 1),
  xP: cX(p.P ?? 8),
  xQ: cX(p.Q ?? 10),
  ghost: p.ghost ?? false,
  showBehind: p.behind ?? false,
  reveal: p.reveal ?? (p.mode ?? 'later') === 'later',
  whole: p.whole ?? false,
  playing: false,
});

const MOTION_HE = { up: 'עולה', down: 'יורדת', rest: 'נעצרת לרגע' } as const;

export default function PhaseShift(props: PhaseShiftProps) {
  const mode: Mode = props.mode ?? 'later';
  const A = props.A ?? 2;
  const lambda = props.lambda ?? 8;
  const T = props.T ?? 4;
  const phi0 = props.phi0 ?? Math.PI;
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef<'P' | 'Q' | 't' | null>(null);
  const runFrom = useRef<number | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));
  const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);

  const waveOf = (dir: 1 | -1, phi: number): Harmonic => harmonic(A, lambda, T, dir, phi);
  const w = waveOf(s.dir, s.phi);
  const v = speedOf(w);

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const dir = st.dir === 1 || st.dir === -1 ? st.dir : prev.dir;
          const next: State = {
            ...prev,
            dir,
            // a step names the picture at t = 0, so a step that sets the direction starts from the default picture
            phi: st.dir === 1 || st.dir === -1 ? phiFor(dir, phi0) : prev.phi,
            t: typeof st.t === 'number' ? cT(st.t) : prev.t,
            dt: typeof st.dt === 'number' ? cDt(st.dt) : prev.dt,
            xP: typeof st.P === 'number' ? cX(st.P) : prev.xP,
            xQ: typeof st.Q === 'number' ? cX(st.Q) : prev.xQ,
            ghost: typeof st.ghost === 'boolean' ? st.ghost : prev.ghost,
            showBehind: typeof st.behind === 'boolean' ? st.behind : prev.showBehind,
            reveal: typeof st.reveal === 'boolean' ? st.reveal : prev.reveal,
            whole: typeof st.whole === 'boolean' ? st.whole : prev.whole,
            playing: false,
          };
          if (st.play === true) {
            // from the start; with reduced motion, a still frame one period later
            if (motionAllowed()) {
              runFrom.current = 0;
              return { ...next, t: 0, playing: true };
            }
            return { ...next, t: cT(T) };
          }
          return next;
        }),
      ),
    [props.id],
  );

  // the clock
  useEffect(() => {
    if (!s.playing) return;
    if (!motionAllowed()) {
      setS((prev) => ({ ...prev, playing: false }));
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const step = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      setS((prev) => {
        if (!prev.playing) return prev;
        const t = prev.t + step;
        return t >= T_MAX ? { ...prev, t: T_MAX, playing: false } : { ...prev, t };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  /* ---- the physics of the current state */
  const yAt = (x: number, t: number) => displacementAt(w, x, t);
  const yP = yAt(s.xP, s.t);
  const yQ = yAt(s.xQ, s.t);
  const moveP = motionAt(w, s.xP, s.t);
  const shift = pictureShift(w, s.dt);
  const crestsNow = featuresAt(w, s.t, 0, L).filter((f) => f.kind === 'crest');
  const pHist = historyFeaturesAt(w, s.xP, 0, T_MAX);
  const nextTop = pHist.find((f) => f.kind === 'top' && f.t > s.t + 1e-9);
  const xBehind = behind(w, s.xP, 1);
  const lead = leadOf(w, s.xP, s.xQ);

  // tasks
  useEffect(() => {
    if (mode === 'later') {
      if (s.dt === T / 4) mark('quarter');
      if (s.dt === T / 2) mark('half');
      if (s.dt > 0 && shift.visible === 0) mark('whole');
      if (s.dir === -1 && s.dt > 0) mark('left');
    }
    if (mode === 'history') {
      if (Math.abs(yP) < 1e-9 && moveP === 'up') mark('rising');
      if (Math.abs(yP - A) < 1e-9) mark('top');
      if (runFrom.current !== null && s.t - runFrom.current >= T - 1e-9) mark('run');
      if (s.dir !== (props.dir ?? 1)) mark('flip');
    }
    if (mode === 'reverse' && s.reveal) {
      mark('reveal');
      if (Math.abs(s.t - (props.t ?? 0)) >= 1) mark('later');
      if (s.dir !== (props.dir ?? 1)) mark('flip');
    }
    if (mode === 'phase') {
      if (lead.relation === 'opposite') mark('opposite');
      if (lead.relation === 'in-phase' && lead.dx > 0) mark('inphase');
      if (lead.leader === 'a' && Math.abs(lead.reduced - 0.25) < 1e-9) mark('lead');
      if (lead.cycles > 1 && lead.relation === 'other') mark('far');
    }
  }, [s]);

  /* ---- drawing */
  const layout = (wd: number, h: number) => {
    const topH = mode === 'later' ? h : h * 0.5;
    const box = { left: 34, top: 30, width: wd - 34 - 14, height: topH - 30 - 22 };
    const f = squareFrame(box, 0, L, A + 1.2);
    return { topH, f };
  };
  const graphBox = (wd: number, h: number, topH: number) => insetBox({ x: 0, y: topH + 4, w: wd, h: h - topH - 4 }, { l: 56, r: 16, t: 12, b: 42 });

  const curve = (t: number, y: (x: number, t: number) => number = yAt): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const x = (L * i) / N;
      out.push([x, y(x, t)]);
    }
    return out;
  };

  const dot = (ctx: CanvasRenderingContext2D, pal: Palette, px: number, py: number, color: string, r = 6.5) => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.paper;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  };
  const vline = (ctx: CanvasRenderingContext2D, f: RopeFrame, x: number, color: string) => {
    const [px] = toPx(f, x, 0);
    ctx.save();
    ctx.strokeStyle = withAlpha(color, 0.7);
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px, f.top);
    ctx.lineTo(px, f.top + f.height);
    ctx.stroke();
    ctx.restore();
  };

  const drawRopePanel = (ctx: CanvasRenderingContext2D, pal: Palette, f: RopeFrame) => {
    grid(ctx, pal, f, 1);
    for (let x = 0; x < L; x += 2) label(ctx, pal, `${x}`, toPx(f, x, 0)[0], f.top + f.height + 10, { color: pal.ink3, size: 10, weight: 500 }, false);
    for (let y = -Math.floor(A + 1); y <= Math.floor(A + 1); y++)
      label(ctx, pal, `${y}`.replace('-', '−'), f.left - 8, toPx(f, 0, y)[1], { color: pal.ink3, size: 10, weight: 500, align: 'right' }, false);
    label(ctx, pal, 'x (cm)', f.left + f.width - 2, f.top + f.height + 10, { color: pal.ink3, size: 10, weight: 600, align: 'right' }, false);
    label(ctx, pal, 'y (cm)', f.left + 4, f.top + 8, { color: pal.ink3, size: 10, weight: 600, align: 'left' }, false);

    if (mode === 'later') {
      // the later picture first (dashed), then the earlier one on top
      if (s.reveal) rope(ctx, pal, f, curve(s.t + s.dt), { color: pal.ray, width: 2.6, dash: [8, 5] });
      rope(ctx, pal, f, curve(s.t), { width: 3 });
      // track one crest: the first crest of the early picture whose later place is still on the rope
      const k = crestsNow.find((c) => c.x + shift.shift >= 0 && c.x + shift.shift <= L) ?? crestsNow[0];
      if (k && s.reveal) {
        const x1 = k.x + shift.shift;
        const ya = A + 0.95;
        const [ax, ay] = toPx(f, k.x, ya);
        const [bx] = toPx(f, x1, ya);
        label(ctx, pal, 'K', toPx(f, k.x, A)[0] - 11, toPx(f, k.x, A)[1] - 9, { color: pal.ink, size: 12, weight: 700 }, false);
        if (x1 >= 0 && x1 <= L) {
          label(ctx, pal, "K'", toPx(f, x1, A)[0] + 12, toPx(f, x1, A)[1] - 9, { color: pal.ray, size: 12, weight: 700 }, false);
          if (Math.abs(bx - ax) > 4) {
            arrow(ctx, ax, ay, bx, ay, { color: pal.ray, width: 2, head: 8 });
            label(ctx, pal, `vΔt = ${fmt(Math.abs(shift.shift))} cm`, (ax + bx) / 2, ay - 11, { color: pal.ray, size: 11, weight: 700, bg: pal.paper }, false);
          }
        }
      }
      // P on both pictures: it moves only up and down
      vline(ctx, f, s.xP, pal.accent);
      if (s.reveal) {
        const [qx, qy] = toPx(f, s.xP, yAt(s.xP, s.t + s.dt));
        ctx.save();
        ctx.strokeStyle = pal.ray;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(qx, qy, 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const [px, py] = toPx(f, s.xP, yP);
      dot(ctx, pal, px, py, pal.accent);
      label(ctx, pal, 'P', px + (s.xP > L - 2 ? -12 : 12), mode === 'later' ? f.top + f.height - 10 : f.top + 10, { color: pal.accent, size: 13, weight: 700 }, false);
    } else if (mode === 'reverse') {
      // the rope built from P's graph alone, dashed; the real rope on top when revealed
      const yHist = (t: number) => yAt(s.xP, t);
      rope(ctx, pal, f, curve(s.t, (x, t) => fromHistory(yHist, s.xP, v, s.dir, x, t)), { color: pal.ray, width: 2.6, dash: [8, 5] });
      if (s.reveal) rope(ctx, pal, f, curve(s.t), { width: 2, alpha: 0.75 });
      for (const c of featuresAt(w, s.t, 0, L)) {
        if (c.kind !== 'crest' && c.kind !== 'trough') continue;
        const [cx, cy] = toPx(f, c.x, c.kind === 'crest' ? A : -A);
        ctx.save();
        ctx.fillStyle = pal.ray;
        ctx.beginPath();
        ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      vline(ctx, f, s.xP, pal.accent);
      const [px, py] = toPx(f, s.xP, yP);
      dot(ctx, pal, px, py, pal.accent);
      label(ctx, pal, 'P', px + (s.xP > L - 2 ? -12 : 12), f.top + 10, { color: pal.accent, size: 13, weight: 700 }, false);
    } else {
      if (mode === 'history' && s.ghost) rope(ctx, pal, f, curve(s.t + GHOST * T), { color: pal.ray, width: 2.2, dash: [6, 5] });
      rope(ctx, pal, f, curve(s.t), { width: 3 });
      if (mode === 'history' && s.showBehind && xBehind >= 0 && xBehind <= L) {
        const [bx, by] = toPx(f, xBehind, yAt(xBehind, s.t));
        dot(ctx, pal, bx, by, pal.ink2, 4.5);
        label(ctx, pal, 'B', bx, by + (yAt(xBehind, s.t) >= 0 ? 14 : -14), { color: pal.ink2, size: 12, weight: 700 }, false);
      }
      vline(ctx, f, s.xP, pal.accent);
      const [px, py] = toPx(f, s.xP, yP);
      if (mode === 'history') velocityArrow(ctx, pal, f, s.xP, yP, particleVelocityAt(w, s.xP, s.t), 9);
      dot(ctx, pal, px, py, pal.accent);
      label(ctx, pal, 'P', px + (s.xP > L - 2 ? -12 : 12), f.top + 10, { color: pal.accent, size: 13, weight: 700 }, false);
      if (mode === 'phase') {
        vline(ctx, f, s.xQ, pal.ray);
        const [qx, qy] = toPx(f, s.xQ, yQ);
        dot(ctx, pal, qx, qy, pal.ray, 6);
        label(ctx, pal, 'Q', qx + (s.xQ > L - 2 ? -12 : 12), f.top + 10, { color: pal.ray, size: 13, weight: 700 }, false);
        // Δx between them, along the bottom of the rope panel
        if (s.xQ !== s.xP) {
          const yy = f.top + 34;
          const a = toPx(f, s.xP, 0)[0];
          const b = toPx(f, s.xQ, 0)[0];
          arrow(ctx, (a + b) / 2, yy, a, yy, { color: pal.ink2, width: 1.5, head: 7 });
          arrow(ctx, (a + b) / 2, yy, b, yy, { color: pal.ink2, width: 1.5, head: 7 });
          label(ctx, pal, `Δx = ${fmt(lead.dx)} cm`, (a + b) / 2, yy - 11, { color: pal.ink2, size: 11, weight: 700, bg: pal.paper }, false);
        }
      }
    }

    // the direction of travel, bottom right of the rope (the top-right corner belongs to the reset button)
    travelArrow(ctx, pal, f, s.dir === 1 ? L - 4.5 : L - 1.5, -(A + 1.5), s.dir, 3, `v = ${fmt(v)} cm/s`);
    label(ctx, pal, `t = ${fmt(s.t)} s`, 8, 12, { color: pal.ink, size: 13, weight: 700, align: 'left' }, false);
    if (mode === 'later') label(ctx, pal, `Δt = ${fmt(s.dt)} s`, 96, 12, { color: pal.ray, size: 13, weight: 700, align: 'left' }, false);
  };

  const drawGraph = (ctx: CanvasRenderingContext2D, pal: Palette, plot: Plot) => {
    const { box } = plot;
    // half-second columns: one square of the time graph
    ctx.save();
    ctx.strokeStyle = withAlpha(pal.rule, 0.6);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let t = 0.5; t < T_MAX; t += 1) {
      ctx.moveTo(Math.round(plot.px(t)) + 0.5, box.y);
      ctx.lineTo(Math.round(plot.px(t)) + 0.5, box.y + box.h);
    }
    ctx.stroke();
    ctx.restore();
    drawAxes(ctx, plot, pal);
    const stroke = (x: number, until: number, color: string, width: number, dash: number[] = [], alpha = 1) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(box.x, box.y - 2, box.w, box.h + 4);
      ctx.clip();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.setLineDash(dash);
      ctx.beginPath();
      const n = Math.max(2, Math.ceil((until / T) * 48));
      for (let i = 0; i <= n; i++) {
        const t = (until * i) / n;
        const [gx, gy] = [plot.px(t), plot.py(yAt(x, t))];
        if (i === 0) ctx.moveTo(gx, gy);
        else ctx.lineTo(gx, gy);
      }
      ctx.stroke();
      ctx.restore();
    };
    const clock = () => {
      ctx.save();
      ctx.strokeStyle = withAlpha(pal.ink3, 0.7);
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(plot.px(s.t), box.y);
      ctx.lineTo(plot.px(s.t), box.y + box.h);
      ctx.stroke();
      ctx.restore();
    };

    if (mode === 'history') {
      if (s.whole) stroke(s.xP, T_MAX, pal.accent, 1.6, [4, 4], 0.5);
      stroke(s.xP, s.t, pal.accent, 2.8);
      clock();
    } else if (mode === 'reverse') {
      stroke(s.xP, T_MAX, pal.ink, 2.6);
      clock();
    } else if (mode === 'phase') {
      stroke(s.xP, T_MAX, pal.accent, 2.6);
      stroke(s.xQ, T_MAX, pal.ray, 2.4, [7, 5]);
      clock();
      // the lag: from a top of the leader to the next top of the other one
      if (lead.leader !== 'none' && lead.relation !== 'in-phase') {
        const xLead = lead.leader === 'a' ? s.xP : s.xQ;
        const xLag = lead.leader === 'a' ? s.xQ : s.xP;
        const tops = historyFeaturesAt(w, xLead, 0, T_MAX).filter((f) => f.kind === 'top');
        const lagTops = historyFeaturesAt(w, xLag, 0, T_MAX).filter((f) => f.kind === 'top');
        const t0 = tops[0]?.t;
        const t1 = t0 === undefined ? undefined : lagTops.find((f) => f.t > t0 + 1e-9)?.t;
        if (t0 !== undefined && t1 !== undefined) {
          const yy = plot.py(A + 0.55);
          arrow(ctx, plot.px(t0), yy, plot.px(t1), yy, { color: pal.ink2, width: 1.6, head: 7 });
          label(ctx, pal, `${fmt(t1 - t0)} s`, (plot.px(t0) + plot.px(t1)) / 2, yy - 10, { color: pal.ink2, size: 11, weight: 700, bg: pal.paper }, false);
        }
      }
    }
    const marker = (y: number, color: string) => {
      ctx.save();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(plot.px(s.t), plot.py(y), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    marker(yP, pal.accent);
    if (mode === 'phase') marker(yQ, pal.ray);
  };

  const draw = ({ ctx, view, palette: pal }: FrameInfo) => {
    const { w: wd, h } = view;
    const { topH, f } = layout(wd, h);
    drawRopePanel(ctx, pal, f);
    if (mode === 'later') return;
    const yName = mode === 'phase' ? 'ההעתק y (cm)' : 'ההעתק של P, y (cm)';
    const ticks: number[] = [];
    for (let y = -Math.ceil(A + 1); y <= Math.ceil(A + 1); y++) ticks.push(y);
    const plot = makePlot(
      graphBox(wd, h, topH),
      { min: 0, max: T_MAX, label: 'הזמן t (s)', ticks: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
      { min: -(A + 1.2), max: A + 1.2, label: yName, ticks, format: (y) => `${y}`.replace('-', '−') },
    );
    drawGraph(ctx, pal, plot);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s, mode]);

  /* ---- interaction */
  const set = (patch: Partial<State>, msg?: string) => {
    setS((prev) => ({ ...prev, ...patch }));
    if (msg) setLive(msg);
  };
  const setDir = (dir: 1 | -1) => {
    if (dir === s.dir) return;
    cancelAnimationFrame(raf.current);
    // reverse: P's graph is the given, so keep it (φ' = φ + (dir' − dir)·2πx_P/λ); otherwise keep the picture at the
    // current moment (the mirrored wave needs φ' = π − 4πt/T − φ)
    const phi = mode === 'reverse' ? s.phi + ((dir - s.dir) * 2 * Math.PI * s.xP) / lambda : Math.PI - (4 * Math.PI * s.t) / T - s.phi;
    const kept = mode === 'reverse' ? 'הגרף של P לא השתנה, והחבל הבנוי התהפך.' : 'הצילום ברגע הזה לא השתנה.';
    set({ dir, phi, playing: false }, `${dir === 1 ? 'הגל נע עכשיו ימינה.' : 'הגל נע עכשיו שמאלה.'} ${kept}`);
  };
  const togglePlay = () => {
    if (!motionAllowed()) {
      set({ t: cT((s.t >= T_MAX ? 0 : s.t) + STEP) }, say({ ...s, t: cT((s.t >= T_MAX ? 0 : s.t) + STEP) }));
      return;
    }
    if (s.playing) return set({ playing: false }, 'נעצר.');
    const t = s.t >= T_MAX ? 0 : s.t;
    runFrom.current = t;
    set({ playing: true, t }, 'הזמן רץ.');
  };
  const say = (st: State) => {
    const ww = waveOf(st.dir, st.phi);
    const y = displacementAt(ww, st.xP, st.t);
    const base = `בזמן ${fmt(st.t)} שניות, P ב־${st.xP} סנטימטרים, ההעתק שלה ${fmt(y)} סנטימטרים, והיא ${MOTION_HE[motionAt(ww, st.xP, st.t)]}.`;
    if (mode === 'phase') {
      const l = leadOf(ww, st.xP, st.xQ);
      return `${base} Q ב־${st.xQ} סנטימטרים. המרחק ביניהן ${fmt(l.dx)} סנטימטרים, ${cycleText(l.cycles)} אורך גל.`;
    }
    if (mode === 'later') return `Δt = ${fmt(st.dt)} שניות: התמונה המאוחרת מוזזת ${fmt(speedOf(ww) * st.dt)} סנטימטרים.`;
    return base;
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const vw = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!vw) return;
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const { topH, f } = layout(vw.w, vw.h);
    if (phase === 'down') {
      if (sy < topH || mode === 'later') {
        const [x] = fromPx(f, sx, sy);
        drag.current = mode === 'phase' && Math.abs(x - s.xQ) < Math.abs(x - s.xP) ? 'Q' : 'P';
      } else drag.current = 't';
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      if (drag.current) setLive(say(s));
      drag.current = null;
      return;
    }
    if (!drag.current) return;
    if (drag.current === 'P' || drag.current === 'Q') {
      const [x] = fromPx(f, sx, sy);
      const key = drag.current === 'P' ? 'xP' : 'xQ';
      setS((prev) => ({ ...prev, [key]: cX(x) }));
    } else {
      const g = graphBox(vw.w, vw.h, topH);
      const t = ((sx - g.x) / g.w) * T_MAX;
      setS((prev) => ({ ...prev, t: cT(t), playing: false }));
    }
  };

  const onKey = (e: KeyboardEvent) => {
    const q = mode === 'phase' && e.shiftKey;
    const key = q ? 'xQ' : 'xP';
    const cur = q ? s.xQ : s.xP;
    if (e.key === 'ArrowRight') set({ [key]: cX(cur + 1) }, say({ ...s, [key]: cX(cur + 1) }));
    else if (e.key === 'ArrowLeft') set({ [key]: cX(cur - 1) }, say({ ...s, [key]: cX(cur - 1) }));
    else if (e.key === 'ArrowUp' && mode === 'later') set({ dt: cDt(s.dt + STEP) }, say({ ...s, dt: cDt(s.dt + STEP) }));
    else if (e.key === 'ArrowDown' && mode === 'later') set({ dt: cDt(s.dt - STEP) }, say({ ...s, dt: cDt(s.dt - STEP) }));
    else if (e.key === 'ArrowUp') set({ t: cT(s.t + STEP), playing: false }, say({ ...s, t: cT(s.t + STEP) }));
    else if (e.key === 'ArrowDown') set({ t: cT(s.t - STEP), playing: false }, say({ ...s, t: cT(s.t - STEP) }));
    else if (e.key === 'd' || e.key === 'D') setDir(s.dir === 1 ? -1 : 1);
    else if (e.key === ' ' || e.key === 'Enter') togglePlay();
    else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    runFrom.current = null;
    setS(initial(props));
    setLive('האיור אופס.');
  };

  /* ---- words */
  const dirHe = s.dir === 1 ? 'ימינה' : 'שמאלה';
  const crestList = crestsNow.map((c) => fmt(c.x)).join(', ');
  const base =
    `חבל על רשת של משבצות בנות סנטימטר אחד. גל מחזורי במשרעת ${fmt(A)} סנטימטרים, אורך גל ${fmt(lambda)} סנטימטרים וזמן מחזור ${fmt(T)} שניות נע ${dirHe} במהירות ${fmt(v)} סנטימטרים לשנייה. ` +
    `ברגע t = ${fmt(s.t)} שניות הרכסים נמצאים ב־x = ${crestList} סנטימטרים.`;
  const desc =
    mode === 'later'
      ? `${base} בקו מקווקו: החבל ${fmt(s.dt)} שניות מאוחר יותר, מוזז ${fmt(Math.abs(shift.shift))} סנטימטרים ${dirHe}, שהם ${cycleText(shift.shift / lambda * s.dir)} אורך גל. הנקודה P ב־x = ${s.xP}: ההעתק שלה ${fmt(yP)} ואחר כך ${fmt(yAt(s.xP, s.t + s.dt))} סנטימטרים.`
      : mode === 'history'
        ? `${base} הנקודה P ב־x = ${s.xP}, ההעתק שלה ${fmt(yP)} סנטימטרים, והיא ${MOTION_HE[moveP]}. למטה: גרף העתק־זמן של P עד הרגע הזה.`
        : mode === 'reverse'
          ? `למטה: גרף העתק־זמן של הנקודה P שב־x = ${s.xP} סנטימטרים, עם זמן מחזור ${fmt(T)} שניות ומשרעת ${fmt(A)} סנטימטרים. הגל נע ${dirHe} במהירות ${fmt(v)} סנטימטרים לשנייה. למעלה בקו מקווקו: החבל ברגע t = ${fmt(s.t)} שניות שנבנה מהגרף, עם רכסים ב־x = ${crestList}${s.reveal ? '. החבל האמיתי מוצג ומתלכד איתו' : ''}.`
          : `${base} P ב־x = ${s.xP} ו־Q ב־x = ${s.xQ}, במרחק ${fmt(lead.dx)} סנטימטרים, ${cycleText(lead.cycles)} אורך גל. הפרש המופע ${piText(2 * lead.cycles)} רדיאנים. למטה: הגרפים של שתיהן, ${lead.relation === 'in-phase' ? 'מתלכדים' : lead.relation === 'opposite' ? 'הפוכים זה לזה' : `האחד מוזז ${fmt(lead.reduced * T)} שניות מהשני`}.`;

  const leaderHe = lead.leader === 'none' ? '—' : lead.leader === 'a' ? 'P (הגל מגיע אליה ראשונה)' : 'Q (הגל מגיע אליה ראשונה)';
  const relationHe = lead.relation === 'in-phase' ? 'באותו מופע' : lead.relation === 'opposite' ? 'במופע מנוגד' : 'לא זה ולא זה';

  return (
    <SimShell
      fig={props.id}
      label={desc}
      canvasRef={canvasRef}
      aspect={mode === 'later' ? 2.3 : 1.15}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={reset}
      readout={
        <>
          <span>
            <b class="q">
              λ = {fmt(lambda)} cm, T = {fmt(T)} s, v = λ/T = {fmt(v)} cm/s
            </b>
          </span>
          {mode === 'later' && (
            <>
              <span>
                <b class="q">
                  Δt = {fmt(s.dt)} s = {cycleText(shift.cycles)} T
                </b>
              </span>
              <span>
                הזזה: <b class="q">vΔt = {fmt(Math.abs(shift.shift))} cm = {cycleText(Math.abs(shift.shift) / lambda)} λ</b>
              </span>
              <span>
                מה שרואים בתמונה: <b class="q">{fmt(shift.visible)} cm</b> {dirHe}
              </span>
              <span>
                P: <b class="q">y = {fmt(yP)} cm</b> ← <b class="q">y = {fmt(yAt(s.xP, s.t + s.dt))} cm</b>
              </span>
            </>
          )}
          {(mode === 'history' || mode === 'reverse') && (
            <>
              <span>
                <b class="q">t = {fmt(s.t)} s</b>
              </span>
              <span>
                P: <b class="q">x = {s.xP} cm</b>, <b class="q">y = {fmt(yP)} cm</b>, {MOTION_HE[moveP]}
              </span>
              {mode === 'history' && (
                <span>
                  השיא הבא של P: <b class="q">{nextTop ? `t = ${fmt(nextTop.t)} s` : 'אחרי t = 8 s'}</b>
                </span>
              )}
              {mode === 'history' && s.showBehind && (
                <span>
                  הנקודה שמאחור B: <b class="q">x = {fmt(xBehind)} cm</b>, <b class="q">y = {fmt(yAt(xBehind, s.t))} cm</b>
                </span>
              )}
              {mode === 'reverse' && (
                <span>
                  רכסים בחבל הבנוי: <b class="q">x = {crestList || '—'} cm</b>
                </span>
              )}
            </>
          )}
          {mode === 'phase' && (
            <>
              <span>
                <b class="q">t = {fmt(s.t)} s</b>
              </span>
              <span>
                <b class="q">
                  Δx = {fmt(lead.dx)} cm = {cycleText(lead.cycles)} λ
                </b>
              </span>
              <span>
                <b class="q">Δφ = 2πΔx/λ = {piText(2 * lead.cycles)} rad</b>
              </span>
              <span>
                פיגור בזמן: <b class="q">Δx/v = {fmt(lead.lag)} s</b>
              </span>
              <span>
                מקדימה: <b class="q">{leaderHe}</b>
              </span>
              <span>
                P ו־Q: <b class="q">{relationHe}</b>
              </span>
              <span>בגרף: P בקו מלא, Q בקו מקווקו</span>
            </>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="הזמן">
            <Toggle label={motionAllowed() ? (s.playing ? 'עצירה' : 'הפעלה') : 'צעד'} on={s.playing} onChange={togglePlay} />
            <button type="button" class="toggle" onClick={() => set({ t: cT(s.t + STEP), playing: false }, say({ ...s, t: cT(s.t + STEP) }))}>
              צעד של <bdi dir="ltr">0.5 s</bdi>
            </button>
            <button type="button" class="toggle" onClick={() => set({ t: 0, playing: false }, 'הזמן חזר לאפס.')}>
              לרגע <bdi dir="ltr">t = 0</bdi>
            </button>
          </div>
          <Slider label="הזמן" min={0} max={T_MAX} step={0.1} value={s.t} format={(x) => `${fmt(x)} s`} onChange={(x) => set({ t: cT(x), playing: false })} />
          {mode === 'later' && (
            <Slider label="כמה מאוחר יותר" min={0} max={T_MAX} step={STEP} value={s.dt} format={(x) => `Δt = ${fmt(x)} s`} onChange={(x) => set({ dt: cDt(x) }, say({ ...s, dt: cDt(x) }))} />
          )}
          <Slider label="המקום של P" min={0} max={L} step={1} value={s.xP} format={(x) => `${x} cm`} onChange={(x) => set({ xP: cX(x) }, say({ ...s, xP: cX(x) }))} />
          {mode === 'phase' && (
            <Slider label="המקום של Q" min={0} max={L} step={1} value={s.xQ} format={(x) => `${x} cm`} onChange={(x) => set({ xQ: cX(x) }, say({ ...s, xQ: cX(x) }))} />
          )}
          <div class="group" role="group" aria-label="כיוון ההתקדמות">
            <span class="group-label">הגל נע:</span>
            <Toggle label="ימינה" on={s.dir === 1} onChange={() => setDir(1)} />
            <Toggle label="שמאלה" on={s.dir === -1} onChange={() => setDir(-1)} />
          </div>
          <div class="group" role="group" aria-label="תצוגה">
            {mode === 'later' && (
              <Toggle label="הצגת התמונה המאוחרת" on={s.reveal} onChange={(x) => set({ reveal: x }, x ? 'התמונה המאוחרת מוצגת בקו מקווקו.' : 'התמונה המאוחרת מוסתרת.')} />
            )}
            {mode === 'history' && (
              <>
                <Toggle label="רוח: החבל רגע אחר כך" on={s.ghost} onChange={(x) => set({ ghost: x }, x ? 'בקו מקווקו: החבל שישית־עשרה של זמן מחזור מאוחר יותר.' : 'הרוח מוסתרת.')} />
                <Toggle label="הנקודה שמאחורי P" on={s.showBehind} onChange={(x) => set({ showBehind: x })} />
                <Toggle label="הגרף כולו" on={s.whole} onChange={(x) => set({ whole: x })} />
              </>
            )}
            {mode === 'reverse' && <Toggle label="הצגת החבל האמיתי" on={s.reveal} onChange={(x) => set({ reveal: x }, x ? 'החבל האמיתי מוצג.' : 'החבל האמיתי מוסתר.')} />}
          </div>
          <p class="hint">
            {mode === 'phase' ? 'גררו את P או את Q לאורך החבל' : 'גררו את P לאורך החבל'}
            {mode === 'later' ? '' : ', או גררו על הגרף כדי לשנות את הזמן'}. במקלדת: חץ ימינה ושמאלה מזיזים את P
            {mode === 'phase' ? ' (עם Shift: את Q)' : ''}, חץ למעלה ולמטה משנים את {mode === 'later' ? 'Δt' : 'הזמן'} בחצי שנייה, D מחליף את כיוון ההתקדמות, רווח מפעיל ועוצר. כשהתנועה מופחתת, הכפתור מקדם את הזמן בצעדים.
          </p>
        </>
      }
    />
  );
}
