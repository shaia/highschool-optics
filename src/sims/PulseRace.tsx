/**
 * Races of pulses (lesson 2.2), in three modes.
 *
 * `race`: two ropes, six metres each, one above the other. Each has its own tension, its own weight (a light
 * spring or a heavy rope) and its own pulse size; both pulses leave together and the arrival time of each is
 * written at the far end. Two sizes on equal ropes arrive together; a tighter or lighter rope wins.
 *
 * `meet`: one rope, a pulse sent from each end, the right one `delay` seconds later. The meeting point is
 * marked on the rope, and a small position–time graph shows the two pulses as two lines that cross there.
 *
 * `quake`: an earthquake sends a P wave (about 6 km/s) and an S wave (about 3.5 km/s) to a station D km
 * away. The station's record shows the two arrivals; the gap between them gives the distance.
 *
 * Time runs in slow motion on the ropes and fast forward for the earthquake. With reduced motion the figure
 * shows still frames and the "step" button advances the clock.
 *
 * Physics from physics/wave-speed (ropeSpeed, headOnMeet, QUAKE, quakeDistance), physics/wave-basics
 * (pulseAt). Steps drive it with { mode, a, b, tension, heavy, delay, ampA, ampB, dist, play }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { pulseAt } from '~/physics/wave-basics';
import { QUAKE, headOnMeet, quakeDistance, ropeSpeed } from '~/physics/wave-speed';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { withAlpha } from './core/ink';
import { drawAxes, insetBox, makePlot } from './core/plot';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

type Mode = 'race' | 'meet' | 'quake';

const L = 6;
const W = 0.3;
/** simulated seconds per real second: slow motion on the ropes, fast forward for the earthquake */
const RATE: Record<Mode, number> = { race: 0.5, meet: 0.5, quake: 8 };
const STEP: Record<Mode, number> = { race: 0.1, meet: 0.1, quake: 2 };
const T0 = -0.3;
/** the ground strip of the earthquake mode spans this many km */
const MAX_KM = 200;

const TASK_LABEL: Record<string, string> = {
  size: 'שני החבלים זהים, והפולס באחד גבוה לפחות פי שניים. הריצו עד הסוף: מי הגיע ראשון?',
  tie: 'קבעו חבל כבד במסלול אחד וקפיץ קל בשני, ומצאו מתיחות שבה שני הפולסים מגיעים יחד.',
  middle: 'שלחו את שני הפולסים יחד. איפה הם נפגשים?',
  'off-centre': 'השהו את הפולס הימני בחצי שנייה לפחות. לאן זזה נקודת המפגש?',
  ten: 'קבעו מרחק שבו הגל S מגיע 10 שניות אחרי הגל P, והריצו עד הסוף.',
};

interface Lane {
  tension: number;
  heavy: boolean;
  amp: number;
}

interface State {
  mode: Mode;
  a: Lane;
  b: Lane;
  /** meet: the right pulse leaves this much later [s] */
  delay: number;
  /** meet: sizes of the left and right pulses [m] */
  ampA: number;
  ampB: number;
  /** quake: distance to the station [km] */
  dist: number;
  t: number;
  playing: boolean;
}

export interface PulseRaceProps {
  id: string;
  mode?: Mode;
  a?: Partial<Lane>;
  b?: Partial<Lane>;
  delay?: number;
  ampA?: number;
  ampB?: number;
  dist?: number;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r2 = (x: number) => Math.round(x * 100) / 100;
const cT = (x: number) => clamp(Math.round(x), 2, 16);
const cA = (x: number) => clamp(r2(x), 0.1, 0.5);
const cD = (x: number) => clamp(Math.round(x * 10) / 10, 0, 1.5);
const cKm = (x: number) => clamp(Math.round(x / 2) * 2, 20, 200);
const fmt = (x: number, d = 2) => x.toFixed(d);
const lane = (l: Partial<Lane> | undefined, def: Lane): Lane => ({
  tension: cT(l?.tension ?? def.tension),
  heavy: l?.heavy ?? def.heavy,
  amp: cA(l?.amp ?? def.amp),
});

const DEF_A: Lane = { tension: 9, heavy: false, amp: 0.35 };
const DEF_B: Lane = { tension: 9, heavy: false, amp: 0.15 };

const initial = (p: PulseRaceProps): State => ({
  mode: p.mode ?? 'race',
  a: lane(p.a, DEF_A),
  b: lane(p.b, DEF_B),
  delay: cD(p.delay ?? 0),
  ampA: cA(p.ampA ?? 0.3),
  ampB: cA(p.ampB ?? 0.3),
  dist: cKm(p.dist ?? 84),
  t: 0,
  playing: false,
});

const vOf = (l: Lane) => ropeSpeed(l.tension, l.heavy);
/** the meet mode uses lane a's medium for the whole rope */
const meetOf = (s: State) => headOnMeet(L, vOf(s.a), vOf(s.a), s.delay);
const quakeTimes = (s: State) => ({ p: (s.dist * 1000) / QUAKE.p, s: (s.dist * 1000) / QUAKE.s });

function tEnd(s: State): number {
  if (s.mode === 'race') return Math.max(L / vOf(s.a), L / vOf(s.b)) + 0.1;
  if (s.mode === 'meet') return s.delay + L / vOf(s.a) + 0.1;
  return quakeTimes(s).s + 2;
}
const tStart = (s: State) => (s.mode === 'quake' ? 0 : T0);

export default function PulseRace(props: PulseRaceProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef<'a' | 'b' | 'station' | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const mode = st.mode === 'race' || st.mode === 'meet' || st.mode === 'quake' ? st.mode : prev.mode;
          let next: State = {
            ...prev,
            mode,
            a: typeof st.a === 'object' && st.a ? lane(st.a as Partial<Lane>, prev.a) : prev.a,
            b: typeof st.b === 'object' && st.b ? lane(st.b as Partial<Lane>, prev.b) : prev.b,
            delay: typeof st.delay === 'number' ? cD(st.delay) : prev.delay,
            ampA: typeof st.ampA === 'number' ? cA(st.ampA) : prev.ampA,
            ampB: typeof st.ampB === 'number' ? cA(st.ampB) : prev.ampB,
            dist: typeof st.dist === 'number' ? cKm(st.dist) : prev.dist,
            playing: false,
          };
          next = { ...next, t: mode === 'quake' ? 0 : T0 };
          if (st.play === true) next = motionAllowed() ? { ...next, playing: true } : { ...next, t: tEnd(next) };
          if (typeof st.t === 'number') next = { ...next, t: st.t };
          return next;
        }),
      ),
    [props.id],
  );

  useEffect(() => {
    if (!s.playing) return;
    if (!motionAllowed()) {
      setS((prev) => ({ ...prev, playing: false }));
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      setS((prev) => {
        if (!prev.playing) return prev;
        const t = Math.min(tEnd(prev), prev.t + dt * RATE[prev.mode]);
        return { ...prev, t, playing: t < tEnd(prev) };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  const finished = s.t >= tEnd(s) - 1e-9;
  const meet = meetOf(s);
  const qt = quakeTimes(s);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.mode === 'race' && finished) {
      const same = s.a.tension === s.b.tension && s.a.heavy === s.b.heavy;
      if (same && Math.max(s.a.amp, s.b.amp) >= 2 * Math.min(s.a.amp, s.b.amp) - 1e-9) mark('size');
      if (s.a.heavy !== s.b.heavy && Math.abs(vOf(s.a) - vOf(s.b)) < 1e-9) mark('tie');
    }
    if (s.mode === 'meet' && meet && s.t >= meet.t) {
      if (s.delay === 0) mark('middle');
      if (s.delay >= 0.5) mark('off-centre');
    }
    if (s.mode === 'quake' && finished && Math.abs(qt.s - qt.p - 10) < 0.15) mark('ten');
  }, [s, finished, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */
  const geo = (w: number) => {
    const left = 70;
    const right = w - 74;
    return { left, right, ppm: (right - left) / L };
  };

  const ropeLine = (ctx: CanvasRenderingContext2D, p: Palette, X: (x: number) => number, base: number, ppm: number, y: (x: number) => number, heavy: boolean) => {
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = heavy ? 6 : 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 240; i++) {
      const x = (L * i) / 240;
      const sx = X(x);
      const sy = base - y(x) * ppm;
      if (i) ctx.lineTo(sx, sy);
      else ctx.moveTo(sx, sy);
    }
    ctx.stroke();
    ctx.restore();
  };

  const hand = (ctx: CanvasRenderingContext2D, p: Palette, x: number, y: number) => {
    ctx.save();
    ctx.fillStyle = p.hand || p.ink2;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const finishLine = (ctx: CanvasRenderingContext2D, p: Palette, x: number, y0: number, y1: number) => {
    ctx.save();
    ctx.strokeStyle = p.ink3;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
    ctx.stroke();
    ctx.restore();
  };

  const drawRace = (ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette) => {
    const { left, right, ppm } = geo(w);
    const X = (x: number) => left + x * ppm;
    const lanes: [Lane, string][] = [
      [s.a, 'חבל א'],
      [s.b, 'חבל ב'],
    ];
    label(ctx, p, `${ltr(`t = ${fmt(Math.max(0, s.t))} s`)}`, 14, 20, { color: p.ink, size: 14, weight: 700, align: 'left' }, false);
    label(ctx, p, 'הילוך איטי', 14, 40, { color: p.ink3, size: 11, weight: 500, align: 'left' });
    finishLine(ctx, p, X(L), 52, h - 24);
    lanes.forEach(([l, name], i) => {
      const top = 52 + i * ((h - 76) / 2);
      const laneH = (h - 76) / 2;
      const base = top + laneH * 0.62;
      const v = vOf(l);
      const y = (x: number) => (x <= L ? pulseAt(x, s.t, l.amp, W, 0, v) : 0);
      ctx.fillStyle = withAlpha(p.ink3, 0.06);
      ctx.fillRect(left - 10, top + 4, right - left + 20, laneH - 8);
      ropeLine(ctx, p, X, base, ppm, y, l.heavy);
      hand(ctx, p, X(0), base - y(0) * ppm);
      label(ctx, p, name, left / 2, base - 10, { color: p.ink, size: 13, weight: 700 });
      label(ctx, p, l.heavy ? 'כבד' : 'קל', left / 2, base + 8, { color: p.ink2, size: 11, weight: 600 });
      label(ctx, p, `${l.tension} N`, left / 2, base + 24, { color: p.ink2, size: 11, weight: 500 }, false);
      const arrive = L / v;
      if (s.t >= arrive) label(ctx, p, `${fmt(arrive)} s`, right + 38, base, { color: p.accent, size: 13, weight: 700 }, false);
    });
  };

  const drawMeet = (ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette) => {
    const { left, ppm } = geo(w);
    const X = (x: number) => left + x * ppm;
    const v = vOf(s.a);
    const sceneH = h * 0.42;
    const base = sceneH * 0.62;
    const y = (x: number) => pulseAt(x, s.t, s.ampA, W, 0, v) + pulseAt(x, s.t - s.delay, s.ampB, W, L, -v);
    label(ctx, p, `${ltr(`t = ${fmt(Math.max(0, s.t))} s`)}`, 14, 20, { color: p.ink, size: 14, weight: 700, align: 'left' }, false);
    label(ctx, p, 'הילוך איטי', 14, 40, { color: p.ink3, size: 11, weight: 500, align: 'left' });
    // ruler
    const rulerY = base + 40;
    for (let m = 0; m <= L; m++) {
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.beginPath();
      ctx.moveTo(X(m), rulerY - 6);
      ctx.lineTo(X(m), rulerY);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, `${m}`, X(m), rulerY + 10, { color: p.ink2, size: 11, weight: 500 }, false);
    }
    label(ctx, p, 'm', X(L) + 16, rulerY + 10, { color: p.ink2, size: 11, weight: 500 }, false);
    ropeLine(ctx, p, X, base, ppm, y, s.a.heavy);
    hand(ctx, p, X(0), base - y(0) * ppm);
    hand(ctx, p, X(L), base - y(L) * ppm);
    label(ctx, p, 'שמאל', X(0), base + 22, { color: p.ink2, size: 11, weight: 600 });
    label(ctx, p, 'ימין', X(L), base + 22, { color: p.ink2, size: 11, weight: 600 });
    if (meet && s.t >= meet.t) {
      ctx.save();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(X(meet.x), base - 0.75 * ppm);
      ctx.lineTo(X(meet.x), rulerY);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, `נפגשו: ${ltr(`x = ${fmt(meet.x, 1)} m`)}`, X(meet.x), base - 0.75 * ppm - 10, { color: p.accent, size: 12, weight: 700 });
    }
    // position–time graph of the two pulses
    const outer = { x: 0, y: sceneH + 4, w, h: h - sceneH - 4 };
    const tMax = Math.max(2.5, s.delay + L / v);
    const plot = makePlot(insetBox(outer, { l: 58, r: 24, t: 14, b: 44 }), { min: 0, max: tMax, label: 'הזמן t (s)' }, { min: 0, max: L, label: 'המקום x (m)' });
    drawAxes(ctx, plot, p);
    const tNow = clamp(s.t, 0, tMax);
    const seg = (x0: number, vv: number, t0: number, color: string, dash: number[]) => {
      const tA = t0;
      const tB = Math.min(tNow, t0 + L / v);
      if (tB <= tA) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(plot.px(tA), plot.py(x0));
      ctx.lineTo(plot.px(tB), plot.py(x0 + vv * (tB - t0)));
      ctx.stroke();
      ctx.restore();
    };
    seg(0, v, 0, p.ray, []);
    seg(L, -v, s.delay, p.rayRefl, [7, 4]);
    // which line is which, in words as well as in colour and dash
    if (tNow > 0.4) {
      const ta = Math.min(tNow, L / v) * 0.35;
      label(ctx, p, 'הפולס השמאלי', plot.px(ta) + 8, plot.py(v * ta) - 14, { color: p.ray, size: 11, weight: 700, align: 'left' });
    }
    if (tNow > s.delay + 0.4) {
      const tb = s.delay + Math.min(tNow - s.delay, L / v) * 0.35;
      label(ctx, p, 'הפולס הימני (מקווקו)', plot.px(tb) + 8, plot.py(L - v * (tb - s.delay)) + 14, { color: p.rayRefl, size: 11, weight: 700, align: 'left' });
    }
    if (meet && s.t >= meet.t) {
      ctx.save();
      ctx.fillStyle = p.accent;
      ctx.beginPath();
      ctx.arc(plot.px(meet.t), plot.py(meet.x), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  const drawQuake = (ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette) => {
    const left = 60;
    const right = w - 70;
    const X = (km: number) => left + (km / MAX_KM) * (right - left);
    const groundTop = 70;
    const groundH = h * 0.36;
    label(ctx, p, `${ltr(`t = ${fmt(s.t, 1)} s`)}`, 14, 20, { color: p.ink, size: 14, weight: 700, align: 'left' }, false);
    label(ctx, p, 'הרצה מהירה', 14, 40, { color: p.ink3, size: 11, weight: 500, align: 'left' });
    ctx.fillStyle = withAlpha(p.ink3, 0.12);
    ctx.fillRect(left, groundTop, right - left, groundH);
    // the focus: a star-like burst at the left
    ctx.save();
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const r = k % 2 ? 5 : 11;
      const a = (Math.PI * k) / 5;
      ctx.lineTo(left + r * Math.cos(a), groundTop + groundH / 2 + r * Math.sin(a));
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    label(ctx, p, 'מוקד הרעידה', left + 4, groundTop + groundH + 16, { color: p.ink2, size: 11, weight: 600, align: 'left' });
    // the station
    ctx.save();
    ctx.fillStyle = p.ink;
    ctx.fillRect(X(s.dist) - 7, groundTop - 18, 14, 18);
    ctx.restore();
    // under the ground strip: the top-right corner belongs to the reset and fullscreen buttons
    label(ctx, p, `תחנה, ${ltr(`${s.dist} km`)}`, clamp(X(s.dist), left + 120, right), groundTop + groundH + 16, { color: p.ink, size: 12, weight: 700 });
    // the two fronts: P (compressions, longitudinal) and S (a sideways bump, transverse)
    const pKm = Math.min(s.dist, (QUAKE.p * s.t) / 1000);
    const sKm = Math.min(s.dist, (QUAKE.s * s.t) / 1000);
    const yP = groundTop + groundH * 0.3;
    const yS = groundTop + groundH * 0.72;
    if (s.t > 0) {
      ctx.save();
      ctx.strokeStyle = p.ray;
      ctx.lineWidth = 2;
      for (let k = 0; k < 4; k++) {
        const x = X(pKm) - k * 5;
        if (x < left) break;
        ctx.beginPath();
        ctx.moveTo(x, yP - 12);
        ctx.lineTo(x, yP + 12);
        ctx.stroke();
      }
      ctx.strokeStyle = p.rayRefl;
      ctx.beginPath();
      for (let k = -12; k <= 0; k++) {
        const x = X(sKm) + k * 2;
        if (x < left) continue;
        const yy = yS - 10 * Math.exp(-(((k + 6) / 3.5) ** 2));
        if (k === -12) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
      ctx.restore();
    }
    label(ctx, p, 'P', Math.max(left + 10, X(pKm) + 12), yP, { color: p.ray, size: 13, weight: 700 }, false);
    label(ctx, p, 'S', Math.max(left + 10, X(sKm) + 12), yS, { color: p.rayRefl, size: 13, weight: 700 }, false);
    // the station's record: a time line with the two arrivals
    const outer = { x: 0, y: groundTop + groundH + 26, w, h: h - groundTop - groundH - 26 };
    const tMax = Math.max(10, Math.ceil(qt.s / 10) * 10 + 5);
    const plot = makePlot(insetBox(outer, { l: 30, r: 24, t: 20, b: 44 }), { min: 0, max: tMax, label: 'הזמן מהרעידה t (s)' }, { min: -1, max: 1, ticks: [] });
    drawAxes(ctx, plot, p, { grid: false });
    label(ctx, p, 'רישום הסייסמוגרף בתחנה', plot.box.x + plot.box.w / 2, plot.box.y - 8, { color: p.ink2, size: 11, weight: 600 });
    // the trace: quiet, then shaking after each arrival (bigger for S)
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.box.x, plot.box.y, plot.box.w, plot.box.h);
    ctx.clip();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    const tNow = Math.min(s.t, tMax);
    for (let i = 0; i <= 600; i++) {
      const t = (tMax * i) / 600;
      if (t > tNow) break;
      let a = 0;
      if (t >= qt.p) a += 0.25 * Math.exp(-(t - qt.p) / 6);
      if (t >= qt.s) a += 0.7 * Math.exp(-(t - qt.s) / 8);
      const yy = a * Math.sin(t * 9.1) * Math.sin(t * 3.3 + 1);
      if (i) ctx.lineTo(plot.px(t), plot.py(yy));
      else ctx.moveTo(plot.px(t), plot.py(yy));
    }
    ctx.stroke();
    ctx.restore();
    if (s.t >= qt.p) label(ctx, p, 'P', plot.px(qt.p), plot.box.y + 8, { color: p.ray, size: 12, weight: 700 }, false);
    if (s.t >= qt.s) {
      label(ctx, p, 'S', plot.px(qt.s), plot.box.y + 8, { color: p.rayRefl, size: 12, weight: 700 }, false);
      const yy = plot.box.y + plot.box.h - 8;
      ctx.save();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(plot.px(qt.p), yy);
      ctx.lineTo(plot.px(qt.s), yy);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, `${ltr(`Δt = ${fmt(qt.s - qt.p, 1)} s`)}`, (plot.px(qt.p) + plot.px(qt.s)) / 2, yy - 10, { color: p.accent, size: 12, weight: 700 }, false);
    }
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    if (s.mode === 'race') drawRace(ctx, view.w, view.h, p);
    else if (s.mode === 'meet') drawMeet(ctx, view.w, view.h, p);
    else drawQuake(ctx, view.w, view.h, p);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  /* ---------------------------------------------------------------- controls */
  const start = () => {
    cancelAnimationFrame(raf.current);
    const t0 = finished || s.t <= tStart(s) ? tStart(s) : s.t;
    if (!motionAllowed()) {
      setS({ ...s, t: t0, playing: false });
      setLive('תנועה מופחתת: לחצו על "צעד" כדי לקדם את השעון.');
      return;
    }
    setS({ ...s, t: t0, playing: true });
    setLive('יצאו לדרך.');
  };
  const step = () => setS((prev) => ({ ...prev, playing: false, t: Math.min(tEnd(prev), (prev.t >= tEnd(prev) - 1e-9 ? tStart(prev) : prev.t) + STEP[prev.mode]) }));
  const togglePlay = () => {
    if (s.playing) {
      setS({ ...s, playing: false });
      setLive('נעצר.');
    } else if (!motionAllowed() && s.t > tStart(s) && !finished) step();
    else start();
  };
  /** changing a setting restarts the race from the start line */
  const set = (patch: Partial<State>, say: string) => {
    cancelAnimationFrame(raf.current);
    const next = { ...s, ...patch, playing: false };
    setS({ ...next, t: tStart(next) });
    setLive(say);
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const rect = c.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const { left, right, ppm } = geo(v.w);
    if (phase === 'down') {
      if (s.mode === 'quake') {
        if (sy < 70 + v.h * 0.36 + 20) drag.current = 'station';
      } else if (s.mode === 'race') {
        if (Math.abs(sx - left) < 50) drag.current = sy < 52 + (v.h - 76) / 2 ? 'a' : 'b';
      } else if (sy < v.h * 0.42) {
        if (Math.abs(sx - left) < 50) drag.current = 'a';
        else if (Math.abs(sx - right) < 50) drag.current = 'b';
      }
      if (drag.current) c.setPointerCapture(e.pointerId);
      return;
    }
    if (phase === 'up') {
      drag.current = null;
      return;
    }
    const which = drag.current;
    if (!which) return;
    if (which === 'station') {
      const km = cKm((MAX_KM * (sx - 60)) / Math.max(1, v.w - 130));
      set({ dist: km }, `התחנה במרחק ${km} קילומטרים.`);
      return;
    }
    if (s.mode === 'race') {
      const i = which === 'a' ? 0 : 1;
      const top = 52 + i * ((v.h - 76) / 2);
      const base = top + ((v.h - 76) / 2) * 0.62;
      const amp = cA((base - sy) / ppm);
      set(which === 'a' ? { a: { ...s.a, amp } } : { b: { ...s.b, amp } }, `גובה הפולס ב${which === 'a' ? 'חבל א' : 'חבל ב'}: ${Math.round(amp * 100)} סנטימטרים.`);
    } else {
      const base = v.h * 0.42 * 0.62;
      const amp = cA((base - sy) / ppm);
      set(which === 'a' ? { ampA: amp } : { ampB: amp }, `גובה הפולס ${which === 'a' ? 'השמאלי' : 'הימני'}: ${Math.round(amp * 100)} סנטימטרים.`);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') togglePlay();
    else if (s.mode === 'quake' && (e.key === 'ArrowRight' || e.key === 'ArrowUp')) set({ dist: cKm(s.dist + 2) }, `התחנה במרחק ${cKm(s.dist + 2)} קילומטרים.`);
    else if (s.mode === 'quake' && (e.key === 'ArrowLeft' || e.key === 'ArrowDown')) set({ dist: cKm(s.dist - 2) }, `התחנה במרחק ${cKm(s.dist - 2)} קילומטרים.`);
    else if (s.mode === 'meet' && e.key === 'ArrowRight') set({ delay: cD(s.delay + 0.1) }, `ההשהיה ${fmt(cD(s.delay + 0.1), 1)} שניות.`);
    else if (s.mode === 'meet' && e.key === 'ArrowLeft') set({ delay: cD(s.delay - 0.1) }, `ההשהיה ${fmt(cD(s.delay - 0.1), 1)} שניות.`);
    else if (s.mode !== 'quake' && (e.key === 'PageUp' || e.key === 'PageDown')) {
      const d = e.key === 'PageUp' ? 1 : -1;
      if (s.mode === 'race' && e.shiftKey) set({ b: { ...s.b, tension: cT(s.b.tension + d) } }, `מתיחות חבל ב: ${cT(s.b.tension + d)} ניוטון.`);
      else set({ a: { ...s.a, tension: cT(s.a.tension + d) } }, `מתיחות${s.mode === 'race' ? ' חבל א' : ''}: ${cT(s.a.tension + d)} ניוטון.`);
    } else if (s.mode === 'race' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const d = e.key === 'ArrowUp' ? 0.05 : -0.05;
      if (e.shiftKey) set({ b: { ...s.b, amp: cA(s.b.amp + d) } }, `גובה הפולס בחבל ב: ${Math.round(cA(s.b.amp + d) * 100)} סנטימטרים.`);
      else set({ a: { ...s.a, amp: cA(s.a.amp + d) } }, `גובה הפולס בחבל א: ${Math.round(cA(s.a.amp + d) * 100)} סנטימטרים.`);
    } else if (s.mode === 'meet' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const d = e.key === 'ArrowUp' ? 0.05 : -0.05;
      set({ ampA: cA(s.ampA + d) }, `גובה הפולס השמאלי: ${Math.round(cA(s.ampA + d) * 100)} סנטימטרים.`);
    } else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const laneControls = (key: 'a' | 'b', name: string) => {
    const l = s[key];
    return (
      <div class="group" role="group" aria-label={name}>
        <span class="group-label">{name}</span>
        <Slider label="מתיחות" min={2} max={16} step={1} value={l.tension} format={(v) => `${v} N`} onChange={(v) => set({ [key]: { ...l, tension: cT(v) } } as Partial<State>, `${name}: מתיחות ${cT(v)} ניוטון.`)} />
        <Slider label="גובה הפולס" min={0.1} max={0.5} step={0.05} value={l.amp} format={(v) => `${Math.round(v * 100)} cm`} onChange={(v) => set({ [key]: { ...l, amp: cA(v) } } as Partial<State>, `${name}: גובה ${Math.round(cA(v) * 100)} סנטימטרים.`)} />
        <Toggle label="חבל כבד" on={l.heavy} onChange={(v) => set({ [key]: { ...l, heavy: v } } as Partial<State>, `${name}: ${v ? 'חבל כבד' : 'קפיץ קל'}.`)} />
      </div>
    );
  };

  const playLabel = s.playing ? 'עצירה' : finished ? 'מההתחלה' : s.t > tStart(s) ? 'המשך' : 'יציאה לדרך';
  const timeControls = (
    <div class="group" role="group" aria-label="הזמן">
      <Toggle label={playLabel} on={s.playing} onChange={togglePlay} />
      <button type="button" class="toggle" onClick={step}>
        צעד של <bdi dir="ltr">{STEP[s.mode]} s</bdi>
      </button>
    </div>
  );

  let labelText = '';
  let readout = null;
  let controls = null;
  if (s.mode === 'race') {
    const ta = L / vOf(s.a);
    const tb = L / vOf(s.b);
    labelText = `שני חבלים באורך ${L} מטרים. בחבל א: ${s.a.heavy ? 'חבל כבד' : 'קפיץ קל'}, מתיחות ${s.a.tension} ניוטון, פולס בגובה ${Math.round(s.a.amp * 100)} סנטימטרים. בחבל ב: ${s.b.heavy ? 'חבל כבד' : 'קפיץ קל'}, מתיחות ${s.b.tension} ניוטון, פולס בגובה ${Math.round(s.b.amp * 100)} סנטימטרים.${
      finished ? ` הפולס בחבל א הגיע אחרי ${fmt(ta)} שניות ובחבל ב אחרי ${fmt(tb)} שניות.` : ` הזמן ${fmt(Math.max(0, s.t))} שניות.`
    }`;
    readout = (
      <>
        <span>
          <b class="q">t = {fmt(Math.max(0, s.t))} s</b>
        </span>
        <span>
          חבל א הגיע אחרי: <b class="q">{s.t >= ta ? `${fmt(ta)} s` : '?'}</b>
        </span>
        <span>
          חבל ב הגיע אחרי: <b class="q">{s.t >= tb ? `${fmt(tb)} s` : '?'}</b>
        </span>
      </>
    );
    controls = (
      <>
        {timeControls}
        {laneControls('a', 'חבל א')}
        {laneControls('b', 'חבל ב')}
        <p class="hint">גררו יד למעלה כדי לשנות את גובה הפולס. במקלדת: חץ למעלה ולמטה (עם Shift לחבל ב) משנים את הגובה, PageUp ו־PageDown את המתיחות, רווח או Enter מזניקים ועוצרים.</p>
      </>
    );
  } else if (s.mode === 'meet') {
    labelText = `חבל אחד באורך ${L} מטרים, ${s.a.heavy ? 'כבד' : 'קל'}, במתיחות ${s.a.tension} ניוטון. פולס יוצא מהקצה השמאלי, ופולס שני יוצא מהקצה הימני ${fmt(s.delay, 1)} שניות אחריו.${
      meet ? ` הן נפגשות אחרי ${fmt(meet.t)} שניות, ${fmt(meet.x, 2)} מטרים מהקצה השמאלי.` : ''
    } בגרף המקום־זמן כל פולס הוא קו, והמפגש הוא נקודת החיתוך.`;
    readout = (
      <>
        <span>
          <b class="q">t = {fmt(Math.max(0, s.t))} s</b>
        </span>
        <span>
          מפגש: <b class="q">{meet && s.t >= meet.t ? `t = ${fmt(meet.t)} s, x = ${fmt(meet.x)} m` : '?'}</b>
        </span>
      </>
    );
    controls = (
      <>
        {timeControls}
        <Slider label="ההשהיה של הפולס הימני" min={0} max={1.5} step={0.1} value={s.delay} format={(v) => `${fmt(v, 1)} s`} onChange={(v) => set({ delay: cD(v) }, `ההשהיה ${fmt(cD(v), 1)} שניות.`)} />
        <Slider label="מתיחות" min={2} max={16} step={1} value={s.a.tension} format={(v) => `${v} N`} onChange={(v) => set({ a: { ...s.a, tension: cT(v) } }, `מתיחות ${cT(v)} ניוטון.`)} />
        <Slider label="גובה הפולס השמאלי" min={0.1} max={0.5} step={0.05} value={s.ampA} format={(v) => `${Math.round(v * 100)} cm`} onChange={(v) => set({ ampA: cA(v) }, `גובה הפולס השמאלי ${Math.round(cA(v) * 100)} סנטימטרים.`)} />
        <Slider label="גובה הפולס הימני" min={0.1} max={0.5} step={0.05} value={s.ampB} format={(v) => `${Math.round(v * 100)} cm`} onChange={(v) => set({ ampB: cA(v) }, `גובה הפולס הימני ${Math.round(cA(v) * 100)} סנטימטרים.`)} />
        <Toggle label="חבל כבד" on={s.a.heavy} onChange={(v) => set({ a: { ...s.a, heavy: v } }, v ? 'חבל כבד.' : 'קפיץ קל.')} />
        <p class="hint">גררו יד למעלה כדי לשנות את גובה הפולס שלה. במקלדת: חץ ימינה ושמאלה משנים את ההשהיה, חץ למעלה ולמטה את הפולס השמאלי, PageUp ו־PageDown את המתיחות, רווח או Enter מזניקים ועוצרים.</p>
      </>
    );
  } else {
    const gap = qt.s - qt.p;
    labelText = `רעידת אדמה במרחק ${s.dist} קילומטרים מתחנה. הגל P מגיע אחרי ${fmt(qt.p, 1)} שניות והגל S אחרי ${fmt(qt.s, 1)} שניות, ${fmt(gap, 1)} שניות אחריו. הזמן ${fmt(s.t, 1)} שניות.`;
    readout = (
      <>
        <span>
          <b class="q">t = {fmt(s.t, 1)} s</b>
        </span>
        <span>
          P מגיע: <b class="q">{s.t >= qt.p ? `${fmt(qt.p, 1)} s` : '?'}</b>
        </span>
        <span>
          S מגיע: <b class="q">{s.t >= qt.s ? `${fmt(qt.s, 1)} s` : '?'}</b>
        </span>
        <span>
          הפרש: <b class="q">{s.t >= qt.s ? `Δt = ${fmt(gap, 1)} s` : '?'}</b>
        </span>
        <span>
          מרחק מההפרש: <b class="q">{s.t >= qt.s ? `${fmt(quakeDistance(gap) / 1000, 0)} km` : '?'}</b>
        </span>
      </>
    );
    controls = (
      <>
        {timeControls}
        <Slider label="המרחק מהמוקד לתחנה" min={20} max={200} step={2} value={s.dist} format={(v) => `${v} km`} onChange={(v) => set({ dist: cKm(v) }, `התחנה במרחק ${cKm(v)} קילומטרים.`)} />
        <p class="hint">גררו את התחנה, או השתמשו בחצים, כדי לשנות את המרחק. רווח או Enter מריצים ועוצרים. מהירויות טיפוסיות בקרום כדור הארץ: P בערך <bdi dir="ltr">6 km/s</bdi>, S בערך <bdi dir="ltr">3.5 km/s</bdi>.</p>
      </>
    );
  }

  return (
    <SimShell
      fig={props.id}
      label={labelText}
      canvasRef={canvasRef}
      aspect={s.mode === 'race' ? 1.6 : 1.1}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={reset}
      readout={readout}
      controls={controls}
    />
  );
}
