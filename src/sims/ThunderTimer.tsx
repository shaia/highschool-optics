/**
 * Two signals that leave one place together and arrive apart (lesson 2.3), in two modes.
 *
 * `storm`: lightning strikes a draggable distance away. Its light reaches the observer after a few millionths
 * of a second; the thunder's front, a half-circle growing at 340 m/s, crawls toward them. A stopwatch starts at
 * the flash and stops at the thunder; the readouts turn the gap into a distance by the rule of thumb (3 s per
 * km) and exactly. With `hidden` the distance is kept secret: the student times a new strike, estimates the
 * distance with a slider, and then reveals the true value.
 *
 * `rail`: a worker strikes a steel rail a draggable distance away; the listener has an ear on the rail. The
 * blow arrives twice: through the steel (5000 m/s) and through the air (340 m/s). The gap gives the distance;
 * here the faster signal cannot be neglected the way light can.
 *
 * Time runs in real seconds (the storm can run 5 times faster); with reduced motion, play jumps to the still
 * frame after both arrivals and the step button and the time slider move on.
 * Physics from physics/sound (arrivals, thunderRuleKm) and physics/kinematics (distanceFromDelay…).
 *
 * Steps drive it with { d, t, play, hidden, reveal }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { distanceFromDelay, distanceFromDelayApprox } from '~/physics/kinematics';
import { C } from '~/physics/light-basics';
import { arrivals, thunderRuleKm } from '~/physics/sound';
import { SOUND } from '~/physics/wave-basics';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo } from './core/canvas';
import { withAlpha } from './core/ink';
import { eyeGlyph, ray } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

type Mode = 'storm' | 'rail';

const TASK_LABEL: Record<string, string> = {
  measure: 'הפעילו את הסופה ומדדו בשעון העצר את הזמן בין הברק לרעם.',
  far: 'הרחיקו את הברק ל־5 ק"מ לפחות ומדדו שוב. כמה שניות עברו?',
  estimate: 'הסתירו את המרחק, הפעילו ברק חדש, העריכו את המרחק לפי שעון העצר ובדקו: האם טעיתם בפחות מ־10%?',
  'two-bangs': 'הפעילו את המכה ומדדו את הזמן בין שתי המכות שהאוזן שומעת.',
  km: 'הרחיקו את הפועל לקילומטר לפחות. כמה זמן עובר בין שתי המכות?',
};

const SPEC: Record<Mode, { min: number; max: number; step: number; slow: number; fast: number }> = {
  storm: { min: 200, max: 6000, step: 100, slow: SOUND.air, fast: C },
  rail: { min: 50, max: 2000, step: 10, slow: SOUND.air, fast: SOUND.steel },
};

interface State {
  /** distance to the event [m] */
  d: number;
  /** time since the event [s] */
  t: number;
  playing: boolean;
  /** run 5 times faster (storm) */
  quick: boolean;
  /** keep the distance secret (storm) */
  hidden: boolean;
  /** the student's estimate [km] */
  estimate: number;
  reveal: boolean;
}

export interface ThunderTimerProps {
  id: string;
  mode?: Mode;
  d?: number;
  hidden?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const fmt = (x: number, d = 1) => x.toFixed(d);

const initial = (p: ThunderTimerProps): State => {
  const sp = SPEC[p.mode ?? 'storm'];
  return { d: clamp(p.d ?? (p.mode === 'rail' ? 850 : 2000), sp.min, sp.max), t: 0, playing: false, quick: false, hidden: p.hidden ?? false, estimate: 1, reveal: false };
};

export default function ThunderTimer(props: ThunderTimerProps) {
  const mode: Mode = props.mode ?? 'storm';
  const sp = SPEC[mode];
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  const A = arrivals(s.d, sp.slow, sp.fast);
  const tMax = A.slow + 0.6;
  /** the stopwatch: starts at the first arrival, stops at the second */
  const watch = s.t < A.fast ? 0 : Math.min(s.t, A.slow) - A.fast;
  const done = s.t >= A.slow;
  const secret = mode === 'storm' && s.hidden && !s.reveal;

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => ({
          ...prev,
          d: typeof st.d === 'number' ? clamp(st.d, sp.min, sp.max) : prev.d,
          t: typeof st.t === 'number' ? st.t : 0,
          hidden: typeof st.hidden === 'boolean' ? st.hidden : prev.hidden,
          reveal: typeof st.reveal === 'boolean' ? st.reveal : prev.reveal,
          playing: st.play === true,
        })),
      ),
    [props.id, sp.min, sp.max],
  );

  // the clock
  useEffect(() => {
    if (!s.playing) return;
    if (!motionAllowed()) {
      setS((prev) => ({ ...prev, t: arrivals(prev.d, sp.slow, sp.fast).slow + 0.6, playing: false }));
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setS((prev) => {
        const end = arrivals(prev.d, sp.slow, sp.fast).slow + 0.6;
        const t = Math.min(end, prev.t + dt * (prev.quick ? 5 : 1));
        return { ...prev, t, playing: t < end };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing, sp.slow, sp.fast]);

  // tasks
  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (!done) return;
    if (mode === 'storm') {
      mark('measure');
      if (s.d >= 5000) mark('far');
      if (s.hidden && s.reveal && Math.abs(s.estimate * 1000 - s.d) / s.d < 0.1) mark('estimate');
    } else {
      mark('two-bangs');
      if (s.d >= 1000) mark('km');
    }
  }, [s, done, mode, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */
  const layout = (w: number, h: number) => {
    const x0 = 86;
    const x1 = w - 36;
    const ground = h * 0.74;
    return { x0, x1, ground, px: (m: number) => x0 + ((x1 - x0) * m) / sp.max };
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const { x0, x1, ground, px } = layout(w, h);
    const ex = px(s.d);

    // the ground
    ctx.fillStyle = withAlpha(p.ink3, 0.18);
    ctx.fillRect(0, ground, w, h - ground);
    ctx.fillStyle = p.ink2;
    ctx.fillRect(0, ground - 1, w, 2);

    // distance ticks (hidden while the distance is secret)
    const tickStep = mode === 'storm' ? 1000 : 500;
    for (let m = 0; m <= sp.max; m += tickStep) {
      ctx.fillStyle = p.ink3;
      ctx.fillRect(px(m) - 0.5, ground + 4, 1, 6);
      if (!secret) label(ctx, p, mode === 'storm' ? `${m / 1000} km` : `${m} m`, px(m), ground + 20, { color: p.ink3, size: 11, weight: 500 }, false);
    }

    // the rail
    if (mode === 'rail') {
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x0 - 30, ground - 4);
      ctx.lineTo(x1 + 20, ground - 4);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'מסילת פלדה', (x0 + x1) / 2, ground + 40, { color: p.ink2, size: 12 });
    }

    // the observer: a figure at the left, with the eye and the ear marked
    {
      const ox = 46;
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      if (mode === 'storm') {
        ctx.arc(ox, ground - 62, 10, 0, Math.PI * 2);
        ctx.moveTo(ox, ground - 52);
        ctx.lineTo(ox, ground - 22);
        ctx.lineTo(ox - 9, ground);
        ctx.moveTo(ox, ground - 22);
        ctx.lineTo(ox + 9, ground);
        ctx.moveTo(ox - 12, ground - 42);
        ctx.lineTo(ox + 12, ground - 42);
      } else {
        // kneeling, the head down at the rail
        ctx.arc(ox + 14, ground - 14, 9, 0, Math.PI * 2);
        ctx.moveTo(ox + 5, ground - 18);
        ctx.lineTo(ox - 18, ground - 30);
        ctx.lineTo(ox - 26, ground);
        ctx.moveTo(ox - 18, ground - 30);
        ctx.lineTo(ox - 4, ground);
      }
      ctx.stroke();
      ctx.restore();
      if (mode === 'storm') eyeGlyph(ctx, p, [ox + 2, ground - 64], 0);
      label(ctx, p, 'אתם', ox, ground + 40, { color: p.ink, size: 12, weight: 700 });
    }

    // the event
    if (mode === 'storm') {
      const cy = h * 0.3;
      ctx.save();
      ctx.fillStyle = withAlpha(p.ink3, 0.55);
      for (const [dx, dy, r] of [
        [-22, 4, 16],
        [0, -6, 20],
        [22, 4, 16],
        [0, 8, 16],
      ] as const) {
        ctx.beginPath();
        ctx.arc(ex + dx, cy + dy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      // the bolt: bright during the first quarter second, then a faint mark of where it was
      const flash = s.t > 0 && s.t < 0.25;
      ctx.save();
      ctx.strokeStyle = flash ? p.ray : withAlpha(p.ray, 0.35);
      ctx.lineWidth = flash ? 4 : 2;
      ctx.setLineDash(flash || s.t === 0 ? [] : [5, 4]);
      ctx.beginPath();
      const ys = [cy + 18, cy + (ground - cy) * 0.3, cy + (ground - cy) * 0.5, cy + (ground - cy) * 0.75, ground];
      const xs = [ex, ex - 10, ex + 8, ex - 6, ex];
      ys.forEach((y, i) => (i === 0 ? ctx.moveTo(xs[i], y) : ctx.lineTo(xs[i], y)));
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'ברק', ex + 26, ground - 20, { color: p.ink, size: 12, weight: 700 });
    } else {
      // the worker and the hammer
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(ex + 16, ground - 58, 9, 0, Math.PI * 2);
      ctx.moveTo(ex + 16, ground - 49);
      ctx.lineTo(ex + 16, ground - 20);
      ctx.lineTo(ex + 8, ground - 4);
      ctx.moveTo(ex + 16, ground - 20);
      ctx.lineTo(ex + 24, ground - 4);
      ctx.moveTo(ex + 16, ground - 40);
      ctx.lineTo(ex + 2, ground - 22);
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ex + 2, ground - 22);
      ctx.lineTo(ex, ground - 8);
      ctx.stroke();
      ctx.fillStyle = p.ink;
      ctx.fillRect(ex - 7, ground - 12, 14, 7);
      ctx.restore();
      label(ctx, p, 'פטיש', ex - 20, ground - 30, { color: p.ink, size: 12, weight: 700 });
    }
    // drag handle under the event
    ctx.save();
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.moveTo(ex, ground + 2);
    ctx.lineTo(ex - 7, ground + 13);
    ctx.lineTo(ex + 7, ground + 13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // the slow front: a half-circle of sound in the air
    if (s.t > 0) {
      const r = (x1 - x0) * ((sp.slow * Math.min(s.t, A.slow + 0.6)) / sp.max);
      if (r > 2 && s.t <= A.slow + 0.05) {
        ctx.save();
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(ex, ground, r, Math.PI, 2 * Math.PI);
        ctx.stroke();
        ctx.restore();
        const lx = Math.max(x0 + 30, ex - r);
        label(ctx, p, mode === 'storm' ? 'חזית הרעם' : 'המכה באוויר', lx, ground - 12 - Math.min(r, 40) * 0.2, { color: p.accent, size: 12, weight: 700 });
      }
    }
    // the fast signal
    if (s.t > 0) {
      if (mode === 'storm') {
        // the light is already here: a ray from the bolt to the eye
        if (s.t < 1.2) ray(ctx, [ex, h * 0.3 + 18], [60, ground - 64], { color: p.ray, every: 140 });
        if (s.t < 1.2) label(ctx, p, 'אור', (ex + 60) / 2, (h * 0.3 + ground - 46) / 2 - 14, { color: p.ray, size: 12, weight: 700 });
      } else if (s.t <= A.fast + 0.05) {
        const xs = ex - (x1 - x0) * ((sp.fast * s.t) / sp.max);
        ctx.save();
        ctx.fillStyle = p.ray;
        ctx.fillRect(Math.max(x0 - 30, xs) - 6, ground - 9, 12, 10);
        ctx.restore();
        label(ctx, p, 'המכה בפלדה', Math.max(x0 + 10, xs), ground - 22, { color: p.ray, size: 12, weight: 700 });
      }
    }

    // the stopwatch, top left
    {
      const cx = 46;
      const cy = 46;
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = p.ink;
      ctx.fillRect(cx - 4, cy - 27, 8, 5);
      const turn = (watch % 60) / 60;
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 15 * Math.sin(2 * Math.PI * turn), cy - 15 * Math.cos(2 * Math.PI * turn));
      ctx.stroke();
      ctx.restore();
      label(ctx, p, ltr(`Δt = ${fmt(watch)} s`), cx + 30, cy, { color: done ? p.accent : p.ink, size: 15, weight: 700, align: 'left' }, false);
      label(ctx, p, done ? 'שעון העצר עצר' : s.t >= A.fast && s.t > 0 ? 'שעון העצר רץ' : 'שעון העצר', cx + 30, cy + 20, { color: p.ink2, size: 12, align: 'left' });
    }
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  /* ---------------------------------------------------------------- controls */
  const where = (d: number) => (mode === 'storm' ? `${fmt(d / 1000, 1)} קילומטר` : `${Math.round(d)} מטר`);
  const setD = (d: number) => {
    const nd = clamp(Math.round(d / sp.step) * sp.step, sp.min, sp.max);
    cancelAnimationFrame(raf.current);
    setS({ ...s, d: nd, t: 0, playing: false, reveal: false });
    if (!secret) setLive(`${mode === 'storm' ? 'הברק' : 'הפטיש'} במרחק ${where(nd)}.`);
  };
  const start = () => {
    cancelAnimationFrame(raf.current);
    setS({ ...s, t: 0, playing: true });
    setLive(mode === 'storm' ? 'ברק! שעון העצר מתחיל.' : 'מכה בפטיש!');
  };
  const newStrike = () => {
    const d = clamp(Math.round((500 + Math.random() * 5000) / 10) * 10, sp.min, sp.max);
    cancelAnimationFrame(raf.current);
    setS({ ...s, d, t: 0, playing: true, hidden: true, reveal: false });
    setLive('ברק חדש, במרחק לא ידוע. שעון העצר מתחיל.');
  };
  const stepT = () => setS({ ...s, t: Math.min(tMax, s.t + (mode === 'storm' ? 0.5 : 0.1)), playing: false });

  const onKey = (e: KeyboardEvent) => {
    const k = e.shiftKey ? 10 : 1;
    if (e.key === ' ') {
      if (s.playing) setS({ ...s, playing: false });
      else start();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      if (!secret) setD(s.d + sp.step * k);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      if (!secret) setD(s.d - sp.step * k);
    } else if (e.key === 'Enter' && mode === 'storm') newStrike();
    else return;
    e.preventDefault();
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    if (!v || secret) return;
    const c = e.currentTarget as HTMLCanvasElement;
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const { x0, x1, px } = layout(v.w, v.h);
    if (phase === 'up') {
      if (drag.current) setLive(`${mode === 'storm' ? 'הברק' : 'הפטיש'} במרחק ${where(s.d)}.`);
      drag.current = false;
      return;
    }
    if (phase === 'down') {
      if (Math.abs(sx - px(s.d)) > 30) return;
      drag.current = true;
      c.setPointerCapture(e.pointerId);
    }
    if (!drag.current) return;
    const d = clamp(Math.round((((sx - x0) / (x1 - x0)) * sp.max) / sp.step) * sp.step, sp.min, sp.max);
    cancelAnimationFrame(raf.current);
    setS((prev) => ({ ...prev, d, t: 0, playing: false, reveal: false }));
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const exact = mode === 'storm' ? s.d : distanceFromDelay(watch, sp.slow, sp.fast);
  const approx = distanceFromDelayApprox(watch, sp.slow);

  return (
    <SimShell
      fig={props.id}
      label={
        mode === 'storm'
          ? `ברק ${secret ? 'במרחק לא ידוע' : `במרחק ${where(s.d)}`} מכם. האור מגיע אליכם כמעט מיד${secret ? '' : `, אחרי ${fmt(A.fast * 1e6, 1)} מיליוניות השנייה, והרעם אחרי ${fmt(A.slow)} שניות`}. ${done ? `שעון העצר מראה ${fmt(watch)} שניות.` : 'הרעם עוד בדרך.'}`
          : `פועל מכה בפטיש על מסילת פלדה במרחק ${where(s.d)} מכם, ואוזן אחת שלכם צמודה למסילה. המכה מגיעה דרך הפלדה אחרי ${fmt(A.fast, 2)} שניות ודרך האוויר אחרי ${fmt(A.slow, 2)} שניות. ${done ? `בין שתי המכות עברו ${fmt(watch, 2)} שניות.` : ''}`
      }
      canvasRef={canvasRef}
      aspect={2}
      live={live}
      tasks={tasks}
      cursor={secret ? 'default' : 'ew-resize'}
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={reset}
      readout={
        mode === 'storm' ? (
          <>
            <span>
              שעון העצר: <b class="q"><bdi dir="ltr">Δt = {fmt(watch)} s</bdi></b>
            </span>
            <span>
              האור הגיע אחרי: <b class="q">{secret ? '?' : <bdi dir="ltr">{fmt(A.fast * 1e6, 1)} μs</bdi>}</b>
            </span>
            <span>
              לפי הכלל, <bdi dir="ltr">Δt / 3</bdi>: <b class="q">{done ? <bdi dir="ltr">{fmt(thunderRuleKm(watch), 2)} km</bdi> : '?'}</b>
            </span>
            <span>
              המרחק האמיתי: <b class="q">{secret ? '?' : <bdi dir="ltr">{fmt(exact / 1000, 2)} km</bdi>}</b>
            </span>
            {s.hidden && s.reveal && (
              <span>
                ההערכה שלכם רחוקה מהאמת ב־<b class="q"><bdi dir="ltr">{fmt((Math.abs(s.estimate * 1000 - s.d) / s.d) * 100, 0)}%</bdi></b>
              </span>
            )}
          </>
        ) : (
          <>
            <span>
              מכה ראשונה (בפלדה): <b class="q"><bdi dir="ltr">{fmt(A.fast, 2)} s</bdi></b>
            </span>
            <span>
              מכה שנייה (באוויר): <b class="q"><bdi dir="ltr">{fmt(A.slow, 2)} s</bdi></b>
            </span>
            <span>
              שעון העצר: <b class="q"><bdi dir="ltr">Δt = {fmt(watch, 2)} s</bdi></b>
            </span>
            <span>
              המרחק מתוך <bdi dir="ltr">Δt</bdi>: <b class="q">{done ? <bdi dir="ltr">{Math.round(exact)} m</bdi> : '?'}</b>
            </span>
            <span>
              אם מזניחים את הפלדה, <bdi dir="ltr">340·Δt</bdi>: <b class="q">{done ? <bdi dir="ltr">{Math.round(approx)} m</bdi> : '?'}</b>
            </span>
          </>
        )
      }
      controls={
        <>
          <div class="group" role="group" aria-label="הפעלה">
            <Toggle label={s.playing ? 'עצירה' : mode === 'storm' ? 'ברק!' : 'מכה בפטיש'} on={s.playing} onChange={() => (s.playing ? setS({ ...s, playing: false }) : start())} />
            <button type="button" class="toggle" onClick={stepT}>
              {mode === 'storm' ? 'חצי שנייה קדימה' : 'עשירית שנייה קדימה'}
            </button>
            {mode === 'storm' && <Toggle label="פי 5 מהר יותר" on={s.quick} onChange={(q) => setS({ ...s, quick: q })} />}
          </div>
          {!secret && (
            <Slider
              label={mode === 'storm' ? 'המרחק לברק' : 'המרחק לפטיש'}
              min={sp.min}
              max={sp.max}
              step={sp.step}
              value={s.d}
              format={(d) => (mode === 'storm' ? `${fmt(d / 1000, 1)} km` : `${Math.round(d)} m`)}
              onChange={setD}
            />
          )}
          <Slider label="הזמן מאז האירוע" min={0} max={tMax} step={0.05} value={Math.min(s.t, tMax)} format={(t) => `${fmt(t, 2)} s`} onChange={(t) => setS({ ...s, t, playing: false })} />
          {mode === 'storm' && (
            <div class="group" role="group" aria-label="משחק הערכה">
              <Toggle label="הסתרת המרחק" on={s.hidden} onChange={(hd) => setS({ ...s, hidden: hd, reveal: false })} />
              <button type="button" class="toggle" onClick={newStrike}>
                ברק חדש במרחק לא ידוע
              </button>
              {s.hidden && <Toggle label="בדיקה" on={s.reveal} onChange={(rv) => { setS({ ...s, reveal: rv }); if (rv) setLive(`הברק היה במרחק ${where(s.d)}.`); }} />}
            </div>
          )}
          {mode === 'storm' && s.hidden && (
            <Slider label="ההערכה שלכם" min={0} max={6} step={0.1} value={s.estimate} format={(x) => `${fmt(x, 1)} km`} onChange={(x) => setS({ ...s, estimate: x })} />
          )}
          <p class="hint">
            {mode === 'storm' ? 'גררו את המשולש שמתחת לברק כדי לשנות את המרחק.' : 'גררו את המשולש שמתחת לפטיש כדי לשנות את המרחק.'} במקלדת: חצים משנים את המרחק (עם Shift בצעדים גדולים), רווח מפעיל ועוצר
            {mode === 'storm' ? ', Enter שולח ברק חדש במרחק לא ידוע.' : '.'}
          </p>
        </>
      }
    />
  );
}
