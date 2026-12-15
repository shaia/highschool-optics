/**
 * A long rope whose left end a hand moves up and down, periodically (lesson 2.5). The hand sets the
 * frequency f; the rope (the medium) sets the wave speed v; the wavelength follows, λ = v/f. The amplitude A
 * changes how high the hand goes and nothing else.
 *
 * A bead tied to the rope shows one point of the medium: it only moves up and down, once per period. A
 * measurement ("start the stopwatch when a crest reaches the bead") marks that crest with a flag and starts
 * a stopwatch: after one period the bead has made one full oscillation, the next crest has reached it, and
 * the marked crest has moved exactly one wavelength. That is v = λ/T = fλ, and the readouts compare fλ with
 * the speed measured as distance over time.
 *
 * Time runs in real seconds. Play/pause, a step button (⅛ of a period) and "one period" (plays exactly T and
 * stops); with reduced motion the figure stays still and the two buttons jump the clock instead.
 * The student drags the bead along the rope (or ←/→), changes f with ↑/↓, plays with the space bar and steps
 * with the period key.
 *
 * Physics from physics/periodic-wave (ropeAt, crestsOn, crestX, nextCrestAt, oscillationsIn) and
 * physics/wave-basics (wavelength, period, waveSpeed).
 * Steps drive it with { f, v, A, t, play, watch, run1, lambda, bead }: `watch` starts a measurement, `run1`
 * then plays exactly one period.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { crestX, crestsOn, nextCrestAt, oscillationsIn, ropeAt } from '~/physics/periodic-wave';
import { period, waveSpeed, wavelength } from '~/physics/wave-basics';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

/** rope length [m] and the world window around it */
const L = 4;
const X0 = -0.5;
const X1 = 4.25;
const Y0 = -1.06;
const Y1 = 0.92;
const WW = X1 - X0;
const WH = Y1 - Y0;

const F_MIN = 0.5;
const F_MAX = 2.5;
const V_MIN = 1;
const V_MAX = 3;
const A_MIN = 0.05;
const A_MAX = 0.3;

const TASK_LABEL: Record<string, string> = {
  'one-period': 'התחילו מדידה והריצו מחזור אחד בדיוק. כמה זז הרכס המסומן?',
  measure: 'מדדו שני מחזורים שלמים. כמה אורכי גל עבר הרכס המסומן, וכמה תנודות עשה החרוז?',
  'double-f': 'הכפילו את התדירות. מה קרה לאורך הגל, ומה קרה למהירות הגל?',
  amplitude: 'שנו את המשרעת לפחות פי שניים. האם אורך הגל השתנה?',
  medium: 'שנו את מהירות הגל בחבל בלי לגעת בתדירות. מה קרה לאורך הגל?',
};

interface Watch {
  /** stopwatch start [s]: the moment the marked crest was at the bead */
  t0: number;
  /** index of the marked crest */
  k: number;
  /** where the bead was when the watch started */
  x0: number;
}

interface State {
  t: number;
  f: number;
  v: number;
  A: number;
  bead: number;
  playing: boolean;
  /** stop the clock at this time (the "one period" button) */
  until: number | null;
  watch: Watch | null;
  lambda: boolean;
}

export interface PeriodicRopeProps {
  id: string;
  f?: number;
  v?: number;
  A?: number;
  t?: number;
  bead?: number;
  lambda?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
const fmt = (x: number, d = 2) => x.toFixed(d);

const initial = (p: PeriodicRopeProps): State => ({
  t: p.t ?? 6,
  f: clamp(p.f ?? 1, F_MIN, F_MAX),
  v: clamp(p.v ?? 1.6, V_MIN, V_MAX),
  A: clamp(p.A ?? 0.18, A_MIN, A_MAX),
  bead: clamp(p.bead ?? 1.2, 0.2, L - 0.2),
  playing: false,
  until: null,
  watch: null,
  lambda: p.lambda ?? true,
});

/** start a measurement: jump to the next moment a crest is at the bead, mark it, zero the stopwatch */
function startWatch(s: State): State {
  const lam = wavelength(s.v, s.f);
  const { k, time } = nextCrestAt(s.bead, s.t, s.f, lam);
  return { ...s, t: time, watch: { t0: time, k, x0: s.bead } };
}

export default function PeriodicRope(props: PeriodicRopeProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const raf = useRef(0);
  const start = useRef(initial(props));
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  const lam = wavelength(s.v, s.f);
  const T = period(s.f);
  const dt = s.watch ? s.t - s.watch.t0 : 0;
  const markedX = s.watch ? crestX(s.watch.k, s.t, s.f, lam) : null;
  const travelled = s.watch && markedX !== null ? markedX - s.watch.x0 : 0;

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          let next: State = {
            ...prev,
            f: typeof st.f === 'number' ? clamp(st.f, F_MIN, F_MAX) : prev.f,
            v: typeof st.v === 'number' ? clamp(st.v, V_MIN, V_MAX) : prev.v,
            A: typeof st.A === 'number' ? clamp(st.A, A_MIN, A_MAX) : prev.A,
            t: typeof st.t === 'number' ? Math.max(0, st.t) : prev.t,
            bead: typeof st.bead === 'number' ? clamp(st.bead, 0.2, L - 0.2) : prev.bead,
            lambda: typeof st.lambda === 'boolean' ? st.lambda : prev.lambda,
            playing: st.play === true && motionAllowed(),
            until: null,
            watch: null,
          };
          // a still reader gets a rope already full of waves instead of the first moments of the motion
          if (st.play === true && !motionAllowed() && next.t < 5) next.t = 5;
          if (st.watch === true) next = startWatch(next);
          // { run1: true } plays exactly one period from the start of the measurement (a jump when still)
          if (st.run1 === true) {
            const T1 = period(next.f);
            next = motionAllowed() ? { ...next, playing: true, until: next.t + T1 } : { ...next, t: next.t + T1 };
          }
          return next;
        }),
      ),
    [props.id],
  );

  // the clock: real seconds while playing, stopping at `until` when set
  useEffect(() => {
    if (!s.playing) return;
    if (!motionAllowed()) {
      setS((prev) => ({ ...prev, playing: false, t: prev.until ?? prev.t, until: null }));
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const step = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      setS((prev) => {
        if (!prev.playing) return prev;
        const t = prev.t + step;
        if (prev.until !== null && t >= prev.until) return { ...prev, t: prev.until, playing: false, until: null };
        return { ...prev, t };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (s.watch && dt >= T - 1e-6) mark('one-period');
    if (s.watch && dt >= 2 * T - 1e-6) mark('measure');
    if (Math.abs(s.f - 2 * start.current.f) < 0.05) mark('double-f');
    if (s.A >= 2 * start.current.A - 1e-6 || s.A <= start.current.A / 2 + 1e-6) mark('amplitude');
    if (Math.abs(s.v - start.current.v) >= 0.5 - 1e-6 && Math.abs(s.f - start.current.f) < 1e-6) mark('medium');
  }, [s, dt, T, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */
  const fit = (v: View): View => ({ ...v, ox: (X0 + X1) / 2, oy: (Y0 + Y1) / 2, ppm: Math.min(v.w / WW, v.h / WH) });

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = fit(view);
    const S = (x: number, y: number) => toScreen(V, x, y);
    const y = (x: number) => ropeAt(x, s.t, s.A, lam, s.f);

    // the rest line and the ruler
    ctx.save();
    ctx.strokeStyle = p.rule;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(...S(0, 0));
    ctx.lineTo(...S(L, 0));
    ctx.stroke();
    ctx.setLineDash([]);
    const yr = -0.84;
    ctx.strokeStyle = p.ink3;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(...S(0, yr));
    ctx.lineTo(...S(L, yr));
    for (let m = 0; m <= L + 1e-9; m += 0.5) {
      const [sx, sy] = S(m, yr);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx, sy - (Number.isInteger(m) ? 8 : 4));
    }
    ctx.stroke();
    ctx.restore();
    for (let m = 0; m <= L; m++) {
      const [sx, sy] = S(m, yr);
      label(ctx, p, `${m} m`, sx, sy + 12, { color: p.ink3, size: 11, weight: 500 }, false);
    }

    // the bead's track: it only moves up and down
    const [bx] = S(s.bead, 0);
    ctx.save();
    ctx.strokeStyle = withAlpha(p.accent, 0.5);
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(bx, S(0, s.A + 0.04)[1]);
    ctx.lineTo(bx, S(0, -s.A - 0.04)[1]);
    ctx.stroke();
    ctx.restore();

    // the rope
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const N = 360;
    for (let i = 0; i <= N; i++) {
      const x = (L * i) / N;
      const [sx, sy] = S(x, y(x));
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.restore();

    // the hand: a block on a vertical track, with its range ±A
    const [hx, hy] = S(0, y(0));
    ctx.save();
    ctx.strokeStyle = p.ink3;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx - 14, S(0, s.A)[1]);
    ctx.lineTo(hx - 4, S(0, s.A)[1]);
    ctx.moveTo(hx - 14, S(0, -s.A)[1]);
    ctx.lineTo(hx - 4, S(0, -s.A)[1]);
    ctx.moveTo(hx - 9, S(0, s.A)[1]);
    ctx.lineTo(hx - 9, S(0, -s.A)[1]);
    ctx.stroke();
    ctx.fillStyle = p.hand || p.ink2;
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(hx - 30, hy - 11, 30, 22, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'היד', hx - 15, S(0, -s.A)[1] + 20, { color: p.ink2, size: 12 });
    label(ctx, p, 'A', hx - 22, S(0, s.A / 2)[1], { color: p.ink2, size: 12, italic: true }, false);

    // the wavelength: between two neighbouring crests, under the rope
    const crests = crestsOn(L, s.t, s.f, lam);
    if (s.lambda && crests.length >= 2) {
      let best = 0;
      for (let i = 0; i + 1 < crests.length; i++) {
        const mid = (crests[i].x + crests[i + 1].x) / 2;
        if (Math.abs(mid - 1.6) < Math.abs((crests[best].x + crests[best + 1].x) / 2 - 1.6)) best = i;
      }
      const [a, b] = [crests[best].x, crests[best + 1].x];
      const yb = -s.A - 0.3;
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      for (const x of [a, b]) {
        ctx.moveTo(...S(x, s.A));
        ctx.lineTo(...S(x, yb - 0.04));
      }
      ctx.stroke();
      ctx.restore();
      const [ax, ay] = S(a, yb);
      const [cx] = S(b, yb);
      arrow(ctx, (ax + cx) / 2, ay, ax, ay, { color: p.ink, width: 1.6, head: 8 });
      arrow(ctx, (ax + cx) / 2, ay, cx, ay, { color: p.ink, width: 1.6, head: 8 });
      label(ctx, p, `λ = ${fmt(lam)} m`, (ax + cx) / 2, ay + 13, { color: p.ink, size: 12, weight: 700 }, false);
    }

    // the marked crest: a flag above it, and the distance it moved since the stopwatch started
    if (s.watch && markedX !== null) {
      if (markedX <= L) {
        const [mx, my] = S(markedX, y(markedX));
        const [x0s] = S(s.watch.x0, 0);
        const ya = S(0, s.A + 0.12)[1];
        if (mx - x0s > 6) arrow(ctx, x0s, ya, mx, ya, { color: p.accent, width: 2, head: 8 });
        ctx.save();
        ctx.fillStyle = p.accent;
        ctx.beginPath();
        ctx.moveTo(mx, my - 6);
        ctx.lineTo(mx - 7, my - 18);
        ctx.lineTo(mx + 7, my - 18);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        label(ctx, p, 'רכס מסומן', mx, S(0, s.A + 0.26)[1], { color: p.accent, size: 12, weight: 700 });
      } else {
        label(ctx, p, 'הרכס המסומן יצא מהחבל', S(2, 0)[0], S(0, s.A + 0.26)[1], { color: p.accent, size: 12, weight: 700 });
      }
    }

    // the bead
    const [, by] = S(s.bead, y(s.bead));
    ctx.save();
    ctx.fillStyle = p.accent;
    ctx.strokeStyle = focused ? p.ink : p.paper;
    ctx.lineWidth = focused ? 3 : 2;
    ctx.beginPath();
    ctx.arc(bx, by, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'חרוז', bx, S(0, -s.A - 0.13)[1], { color: p.accent, size: 12, weight: 700 });

    // the stopwatch, top left (the reset and fullscreen buttons are top right)
    const [tx, ty] = S(X0 + 0.08, Y1 - 0.1);
    const watchText = s.watch ? `⏱ ${ltr(`Δt = ${fmt(dt)} s`)}` : `⏱ ${ltr('Δt = —')}`;
    label(ctx, p, watchText, tx, ty, { color: p.ink, size: 13, weight: 700, align: 'left' }, false);
    if (s.watch) label(ctx, p, ltr(`= ${fmt(dt / T)} T`), tx, ty + 18, { color: p.ink2, size: 12, weight: 600, align: 'left' }, false);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: WW, worldHeight: WH, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) =>
    `התדירות ${fmt(st.f, 1)} הרץ, מהירות הגל ${fmt(st.v, 1)} מטר לשנייה, אורך הגל ${fmt(wavelength(st.v, st.f))} מטר.`;

  /** change f, v or A: the old measurement no longer holds */
  const setWave = (patch: Partial<State>) => {
    const next = { ...s, ...patch, watch: null, until: null };
    setS(next);
    setLive(describe(next));
  };

  const play = () => {
    if (s.playing) {
      setS({ ...s, playing: false, until: null });
      setLive('הגל נעצר.');
      return;
    }
    if (!motionAllowed()) {
      setLive('התנועה כבויה בהגדרות. השתמשו בכפתור "צעד" או "מחזור אחד".');
      return;
    }
    setS({ ...s, playing: true, until: null });
    setLive('הגל נע.');
  };

  const stepBy = (frac: number) => {
    setS({ ...s, t: s.t + frac * T, playing: false, until: null });
    setLive(`הזמן התקדם ב־${frac === 1 ? 'מחזור אחד' : 'שמינית מחזור'}.`);
  };

  const onePeriod = () => {
    if (!motionAllowed()) {
      stepBy(1);
      return;
    }
    setS({ ...s, playing: true, until: s.t + T });
    setLive('הגל נע במשך מחזור אחד.');
  };

  const measure = () => {
    const next = startWatch({ ...s, playing: false, until: null });
    setS(next);
    setLive(`רכס הגיע אל החרוז, סומן, והשעון התחיל. בעוד מחזור אחד, ${fmt(T)} שניות, הרכס המסומן יהיה במרחק אורך גל אחד מהחרוז.`);
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const [wx] = toWorld(fit(v), e.clientX - r.left, e.clientY - r.top);
    if (phase === 'up') {
      if (drag.current) setLive(`החרוז במרחק ${fmt(s.bead)} מטר מהיד.`);
      drag.current = false;
      return;
    }
    if (phase === 'down') {
      const [bxs] = toScreen(fit(v), s.bead, 0);
      if (Math.abs(bxs - (e.clientX - r.left)) > 30) return;
      drag.current = true;
      setFocused(true);
      c.setPointerCapture(e.pointerId);
    }
    if (!drag.current) return;
    setS((prev) => ({ ...prev, bead: r2(clamp(wx, 0.2, L - 0.2)), watch: null }));
  };

  const onKey = (e: KeyboardEvent) => {
    const big = e.shiftKey;
    if (e.key === 'ArrowLeft') setS({ ...s, bead: r2(clamp(s.bead - (big ? 0.25 : 0.05), 0.2, L - 0.2)), watch: null });
    else if (e.key === 'ArrowRight') setS({ ...s, bead: r2(clamp(s.bead + (big ? 0.25 : 0.05), 0.2, L - 0.2)), watch: null });
    else if (e.key === 'ArrowUp') setWave({ f: r1(clamp(s.f + 0.1, F_MIN, F_MAX)) });
    else if (e.key === 'ArrowDown') setWave({ f: r1(clamp(s.f - 0.1, F_MIN, F_MAX)) });
    else if (e.key === ' ') play();
    else if (e.key === '.') stepBy(1 / 8);
    else return;
    setFocused(true);
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const n = oscillationsIn(dt, s.f);
  return (
    <SimShell
      fig={props.id}
      label={`יד מניעה קצה של חבל למעלה ולמטה ${fmt(s.f, 1)} פעמים בשנייה, במשרעת ${Math.round(s.A * 100)} סנטימטר. לאורך החבל נע גל מחזורי במהירות ${fmt(s.v, 1)} מטר לשנייה. זמן המחזור ${fmt(T)} שניות, והמרחק בין שני רכסים שכנים, אורך הגל, ${fmt(lam)} מטר. חרוז קשור לחבל במרחק ${fmt(s.bead)} מטר מהיד, והוא נע רק למעלה ולמטה.${s.watch ? ` מאז שהרכס המסומן עבר בחרוז עברו ${fmt(dt)} שניות, ${fmt(n)} מחזורים, והרכס התקדם ${fmt(travelled)} מטר.` : ''}`}
      canvasRef={canvasRef}
      aspect={WW / WH}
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
            זמן מחזור: <b class="q"><bdi dir="ltr">T = {fmt(T)} s</bdi></b>
          </span>
          <span>
            תדירות: <b class="q"><bdi dir="ltr">f = {fmt(s.f, 1)} Hz</bdi></b>
          </span>
          <span>
            אורך גל: <b class="q"><bdi dir="ltr">λ = {fmt(lam)} m</bdi></b>
          </span>
          <span>
            <b class="q"><bdi dir="ltr">f·λ = {fmt(waveSpeed(s.f, lam))} m/s</bdi></b>
          </span>
          <span>
            מהירות הגל בחבל: <b class="q"><bdi dir="ltr">v = {fmt(s.v)} m/s</bdi></b>
          </span>
          <span>
            החרוז עשה: <b class="q">{s.watch ? <bdi dir="ltr">{fmt(n)}</bdi> : '—'}</b> תנודות
          </span>
          <span>
            הרכס המסומן עבר:{' '}
            <b class="q">{s.watch ? <bdi dir="ltr">{fmt(travelled)} m = {fmt(travelled / lam)} λ</bdi> : '—'}</b>
          </span>
          <span>
            נמדד:{' '}
            <b class="q">{s.watch && dt > 1e-6 ? <bdi dir="ltr">d / Δt = {fmt(travelled / dt)} m/s</bdi> : '—'}</b>
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="הזמן">
            <Toggle label={s.playing ? 'עצירה' : 'הפעלה'} on={s.playing} onChange={play} />
            <button type="button" class="toggle" onClick={() => stepBy(1 / 8)}>
              צעד (⅛ מחזור)
            </button>
            <button type="button" class="toggle" onClick={onePeriod}>
              מחזור אחד
            </button>
            <button type="button" class="toggle" onClick={measure}>
              מדידה: רכס בחרוז, שעון מתחיל
            </button>
          </div>
          <Slider label="תדירות היד" min={F_MIN} max={F_MAX} step={0.1} value={s.f} format={(f) => `${fmt(f, 1)} Hz`} onChange={(f) => setWave({ f: r1(f) })} />
          <Slider label="מהירות הגל בחבל (התווך)" min={V_MIN} max={V_MAX} step={0.1} value={s.v} format={(v) => `${fmt(v, 1)} m/s`} onChange={(v) => setWave({ v: r1(v) })} />
          <Slider label="משרעת" min={A_MIN} max={A_MAX} step={0.01} value={s.A} format={(a) => `${Math.round(a * 100)} cm`} onChange={(a) => setWave({ A: r2(a) })} />
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="סימון אורך הגל" on={s.lambda} onChange={(on) => setS({ ...s, lambda: on })} />
          </div>
          <p class="hint">גררו את החרוז לאורך החבל. במקלדת: חץ ימינה ושמאלה מזיזים את החרוז, חץ למעלה ולמטה משנים את התדירות, רווח מפעיל ועוצר, ונקודה מקדמת שמינית מחזור.</p>
        </>
      }
    />
  );
}
