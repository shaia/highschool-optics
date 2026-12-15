/**
 * Day and night and the phases of the Moon (lesson 1.5), seen from above the north pole.
 *
 * The Sun is far to the right, so its light arrives in parallel rays. The Earth turns counter-clockwise:
 * the half facing the Sun is day, the other half night, and an observer on the equator (dragged round the
 * Earth, or moved with ↑/↓) passes from one to the other; a dashed line is the observer's horizon. The Moon
 * (dragged round its orbit, or moved with ←/→) is always lit on the half facing the Sun. The inset at the
 * top left draws the Moon as seen from the Earth: the lit share of the disc is litFraction, the terminator
 * is terminatorX, and the name is phaseName. `play` runs a month (or a day); with reduced motion the
 * buttons step one day (or one hour) instead.
 *
 * Optional layers: the Earth's shadow (it points away from the Sun, so the Moon meets it only near full
 * moon), the half of the Moon that faces the Earth, and a ring of eight Moons.
 * Steps drive it with { e, hour, observer, shadow, halves, ring, play }. Not to scale.
 * Physics from physics/light-basics (litFraction, phaseName) and physics/sun-earth-moon.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { litFraction, phaseName } from '~/physics/light-basics';
import { aboveHorizon, dayOfMonth, isDaytime, isWaxing, moonRiseHour, moonSetHour, observerAngleDeg, SYNODIC_MONTH_DAYS, terminatorX } from '~/physics/sun-earth-moon';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type Palette, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { ray, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

const TASK_LABEL: Record<string, string> = {
  night: 'הזיזו את הצופה לחצות. איפה השמש עכשיו ביחס אליו?',
  'first-quarter': 'הביאו את הירח לרבע ראשון. איזה חלק מהדיסק מואר?',
  full: 'הביאו את הירח לירח מלא. איפה הוא נמצא ביחס לשמש ולארץ?',
  'last-quarter': 'הביאו את הירח לרבע אחרון. באיזה צד הדיסק מואר עכשיו?',
  'day-moon': 'מצאו מצב שבו הצופה רואה את הירח באמצע היום, כשהשמש בשמיים.',
  month: 'הפעילו חודש שלם, או עברו את כל המסלול צעד אחר צעד.',
};

interface State {
  /** elongation: the Sun–Earth–Moon angle [deg], 0 new moon, 180 full moon */
  e: number;
  /** the observer's local time [h] */
  hour: number;
  observer: boolean;
  shadow: boolean;
  halves: boolean;
  ring: boolean;
  play: 'month' | 'day' | null;
}

export interface MoonPhasesProps {
  id: string;
  e?: number;
  hour?: number;
  observer?: boolean;
  shadow?: boolean;
  halves?: boolean;
  ring?: boolean;
  tasks?: string[];
}

const wrap360 = (d: number) => ((d % 360) + 360) % 360;
const wrap24 = (h: number) => ((h % 24) + 24) % 24;
const rad = (d: number) => (d * Math.PI) / 180;

const initial = (p: MoonPhasesProps): State => ({
  e: wrap360(p.e ?? 60),
  hour: wrap24(p.hour ?? 20),
  observer: p.observer ?? true,
  shadow: p.shadow ?? false,
  halves: p.halves ?? false,
  ring: p.ring ?? false,
  play: null,
});

/** world window (not to scale): the Earth right of centre, the inset at the top left */
const W = 4;
const H = 3;
const EARTH: Pt = [0.5, -0.05];
const RE = 0.28;
const ORBIT = 1.05;
const RM = 0.1;
const INSET: Pt = [-1.45, 0.78];
const RI = 0.3;
/** a month in 12 s, a day in 8 s */
const MONTH_S = 12;
const DAY_S = 8;

/** fixed fills that read as lit and unlit in both themes; every lit/dark region is also labelled in words */
const LIT = '#ffe9a8';
const DARK = '#1c2433';

const hhmm = (h: number) => {
  const m = Math.round(wrap24(h) * 60) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export default function MoonPhases(props: MoonPhasesProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState<'moon' | 'observer' | null>(null);
  const drag = useRef<'moon' | 'observer' | null>(null);
  const travelled = useRef(0);
  const lastE = useRef(s.e);
  const raf = useRef(0);
  /** tasks count only the student's own moves, not the states the text steps set */
  const touched = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          e: typeof st.e === 'number' ? wrap360(st.e) : prev.e,
          hour: typeof st.hour === 'number' ? wrap24(st.hour) : prev.hour,
          observer: typeof st.observer === 'boolean' ? st.observer : prev.observer,
          shadow: typeof st.shadow === 'boolean' ? st.shadow : prev.shadow,
          halves: typeof st.halves === 'boolean' ? st.halves : prev.halves,
          ring: typeof st.ring === 'boolean' ? st.ring : prev.ring,
          play: st.play === 'month' || st.play === 'day' ? (motionAllowed() ? st.play : null) : null,
        }));
      }),
    [props.id],
  );

  // the clock: a month or a day runs while playing (never under reduced motion)
  useEffect(() => {
    if (!s.play) return;
    if (!motionAllowed()) {
      setS((prev) => ({ ...prev, play: null }));
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setS((prev) => (prev.play === 'month' ? { ...prev, e: wrap360(prev.e + (360 * dt) / MONTH_S) } : prev.play === 'day' ? { ...prev, hour: wrap24(prev.hour + (24 * dt) / DAY_S) } : prev));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.play]);

  const lit = litFraction(s.e);
  const name = phaseName(s.e);
  const day = isDaytime(s.hour);
  const moonUp = aboveHorizon(s.e, s.hour);
  const inShadow = Math.abs(s.e - 180) < 7;

  useEffect(() => {
    const d = Math.abs(((s.e - lastE.current + 540) % 360) - 180);
    // only continuous motion counts (dragging, playing, stepping), not a jump made by a text step
    if (d <= 30 && touched.current) travelled.current += d;
    lastE.current = s.e;
    if (!touched.current) return;
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.observer && Math.abs(wrap24(s.hour + 12) - 12) < 0.5) mark('night');
    if (Math.abs(s.e - 90) < 4) mark('first-quarter');
    if (Math.abs(s.e - 180) < 4) mark('full');
    if (Math.abs(s.e - 270) < 4) mark('last-quarter');
    if (s.observer && day && moonUp && lit > 0.1) mark('day-moon');
    if (travelled.current >= 355) mark('month');
  }, [s, day, moonUp, lit, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */
  const frame = (v: View): View => ({ ...v, ox: 0, oy: 0, ppm: Math.min(v.w / W, v.h / H) });

  /** a sphere lit from the right (+x, the Sun's side): dark disc, lit right half */
  const litSphere = (ctx: CanvasRenderingContext2D, p: Palette, c: Pt, r: number, alpha = 1) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(c[0], c[1], r, 0, Math.PI * 2);
    ctx.fillStyle = DARK;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c[0], c[1], r, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = LIT;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c[0], c[1], r, 0, Math.PI * 2);
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V = frame(view);
    const S = (x: number, y: number): Pt => toScreen(V, x, y);
    const k = V.ppm;
    const E = S(EARTH[0], EARTH[1]);
    const moonW: Pt = [EARTH[0] + ORBIT * Math.cos(rad(s.e)), EARTH[1] + ORBIT * Math.sin(rad(s.e))];
    const M = S(moonW[0], moonW[1]);

    // the Sun's parallel rays, from the right; they stop on the Earth's day side and leave the inset clear
    for (let i = 0; i < 7; i++) {
      const y = -1.32 + i * 0.38;
      if (y > 1.05) continue;
      const dy = y - EARTH[1];
      const xEnd = Math.abs(dy) < RE ? EARTH[0] + Math.sqrt(RE * RE - dy * dy) : y > 0.35 ? -0.7 : -1.9;
      ray(ctx, S(1.95, y), S(xEnd, y), { color: p.ray, width: 1.6, power: 0.35, every: 120 });
    }
    label(ctx, p, 'אור השמש מגיע מימין, מרחוק', view.w - 12, view.h - 14, { color: p.ray, size: 12, weight: 700, align: 'right' });

    // the Earth's shadow, a band that points away from the Sun
    if (s.shadow) {
      ctx.save();
      ctx.fillStyle = withAlpha(DARK, 0.28);
      const a = S(EARTH[0], EARTH[1] + RE);
      const b = S(-0.75, EARTH[1] - RE);
      ctx.fillRect(b[0], a[1], E[0] - b[0], b[1] - a[1]);
      ctx.restore();
      label(ctx, p, 'הצל של הארץ', S(-0.35, 0)[0], S(0, EARTH[1] - RE - 0.1)[1], { color: p.ink, size: 12, weight: 700 });
    }

    // the Moon's orbit
    ctx.save();
    ctx.strokeStyle = p.ink3;
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(E[0], E[1], ORBIT * k, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (s.ring) {
      for (let j = 0; j < 8; j++) {
        if (Math.abs(((j * 45 - s.e + 540) % 360) - 180) < 12) continue;
        const q = S(EARTH[0] + ORBIT * Math.cos(rad(j * 45)), EARTH[1] + ORBIT * Math.sin(rad(j * 45)));
        litSphere(ctx, p, q, RM * k * 0.8, 0.45);
      }
    }

    // the Sun direction and the angle Sun–Earth–Moon
    ctx.save();
    ctx.strokeStyle = p.ink3;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(E[0] + RE * k, E[1]);
    ctx.lineTo(E[0] + (RE + 0.42) * k, E[1]);
    ctx.moveTo(E[0] + RE * k * Math.cos(rad(s.e)), E[1] - RE * k * Math.sin(rad(s.e)));
    ctx.lineTo(M[0] - RM * k * Math.cos(rad(s.e)), M[1] + RM * k * Math.sin(rad(s.e)));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(E[0], E[1], (RE + 0.16) * k, 0, -rad(s.e), true);
    ctx.stroke();
    ctx.restore();
    if (s.e > 8 && s.e < 352) {
      const mid = rad(s.e / 2);
      const lp = S(EARTH[0] + (RE + 0.3) * Math.cos(mid), EARTH[1] + (RE + 0.3) * Math.sin(mid));
      label(ctx, p, `${Math.round(s.e)}°`, lp[0], lp[1], { color: p.accent, size: 12, weight: 700 }, false);
    }

    // the Earth: day half toward the Sun, night half away
    litSphere(ctx, p, E, RE * k);
    label(ctx, p, 'יום', E[0] + RE * k * 0.5, E[1] + RE * k * 0.62, { color: '#3a2a00', size: 11, weight: 700 });
    label(ctx, p, 'לילה', E[0] - RE * k * 0.5, E[1] + RE * k * 0.62, { color: '#f4efe4', size: 11, weight: 700 });
    // the north pole and the turning direction
    ctx.save();
    ctx.fillStyle = p.ink;
    ctx.beginPath();
    ctx.arc(E[0], E[1], 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(E[0], E[1], RE * k * 0.3, -0.2, -2.4, true);
    ctx.stroke();
    ctx.restore();

    // the observer and the horizon
    if (s.observer) {
      const ph = rad(observerAngleDeg(s.hour));
      const u: Pt = [Math.cos(ph), Math.sin(ph)];
      const base = S(EARTH[0] + RE * u[0], EARTH[1] + RE * u[1]);
      const head = S(EARTH[0] + (RE + 0.1) * u[0], EARTH[1] + (RE + 0.1) * u[1]);
      const t: Pt = [-u[1], u[0]];
      const h1 = S(EARTH[0] + RE * u[0] + 0.32 * t[0], EARTH[1] + RE * u[1] + 0.32 * t[1]);
      const h2 = S(EARTH[0] + RE * u[0] - 0.32 * t[0], EARTH[1] + RE * u[1] - 0.32 * t[1]);
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(h1[0], h1[1]);
      ctx.lineTo(h2[0], h2[1]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = focused === 'observer' ? p.accent : p.ink;
      ctx.lineWidth = focused === 'observer' ? 3 : 2.2;
      ctx.beginPath();
      ctx.moveTo(base[0], base[1]);
      ctx.lineTo(head[0], head[1]);
      ctx.stroke();
      ctx.fillStyle = focused === 'observer' ? p.accent : p.ink;
      ctx.beginPath();
      ctx.arc(head[0], head[1], 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // the label sits outside the head, aligned away from the Earth, so it never covers the observer
      const lp = S(EARTH[0] + (RE + 0.3) * u[0], EARTH[1] + (RE + 0.3) * u[1]);
      const align: CanvasTextAlign = u[0] > 0.35 ? 'left' : u[0] < -0.35 ? 'right' : 'center';
      label(ctx, p, `צופה, ${ltr(hhmm(s.hour))}`, lp[0], lp[1] + (align === 'center' ? (u[1] > 0 ? -6 : 6) : 0), { color: p.ink, size: 11, weight: 700, align });
    }

    // the Moon: lit on the half that faces the Sun, whatever its place
    litSphere(ctx, p, M, RM * k);
    if (focused === 'moon') {
      ctx.save();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(M[0], M[1], RM * k + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (s.halves) {
      // the half that faces the Earth, as a thick dashed arc just outside the Moon
      const toward = Math.atan2(EARTH[1] - moonW[1], EARTH[0] - moonW[0]);
      ctx.save();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(M[0], M[1], RM * k + 6, -toward - Math.PI / 2, -toward + Math.PI / 2);
      ctx.stroke();
      ctx.restore();
    }
    const out: Pt = [Math.cos(rad(s.e)), Math.sin(rad(s.e))];
    const ml = S(moonW[0] + 0.24 * out[0], moonW[1] + 0.24 * out[1]);
    label(ctx, p, 'הירח', ml[0], ml[1], { color: p.ink, size: 12, weight: 700 });
    if (s.shadow && inShadow) label(ctx, p, 'הירח בתוך הצל', M[0], M[1] + RM * k + 30, { color: p.accent, size: 12, weight: 700 });

    // the inset: the Moon as seen from the Earth
    const I = S(INSET[0], INSET[1]);
    const r = RI * k;
    label(ctx, p, 'כך רואים את הירח מהארץ', I[0], I[1] - r - 16, { color: p.ink, size: 12, weight: 700 });
    ctx.save();
    ctx.beginPath();
    ctx.arc(I[0], I[1], r, 0, Math.PI * 2);
    ctx.fillStyle = DARK;
    ctx.fill();
    ctx.beginPath();
    const N = 48;
    const waxing = isWaxing(s.e);
    for (let i = 0; i <= N; i++) {
      const y = -r + (2 * r * i) / N;
      const limb = Math.sqrt(Math.max(0, r * r - y * y)) * (waxing ? 1 : -1);
      if (i === 0) ctx.moveTo(I[0] + limb, I[1] + y);
      else ctx.lineTo(I[0] + limb, I[1] + y);
    }
    for (let i = N; i >= 0; i--) {
      const y = -r + (2 * r * i) / N;
      ctx.lineTo(I[0] + terminatorX(s.e, y, r), I[1] + y);
    }
    ctx.closePath();
    ctx.fillStyle = LIT;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(I[0], I[1], r, 0, Math.PI * 2);
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    label(ctx, p, name, I[0], I[1] + r + 16, { color: p.ink, size: 14, weight: 700 });
    label(ctx, p, `מואר: ${ltr(`${Math.round(lit * 100)}%`)} מהדיסק`, I[0], I[1] + r + 36, { color: p.ink2, size: 12, weight: 600 });

    label(ctx, p, 'מבט מעל הקוטב הצפוני, לא בקנה מידה', 12, view.h - 14, { color: p.ink3, size: 11, weight: 600, align: 'left' });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: W, worldHeight: H, animate: false });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) => {
    const f = Math.round(litFraction(st.e) * 100);
    const obs = st.observer ? ` אצל הצופה השעה ${hhmm(st.hour)}, ${isDaytime(st.hour) ? 'יום' : 'לילה'}, והירח ${aboveHorizon(st.e, st.hour) ? 'מעל האופק' : 'מתחת לאופק'}.` : '';
    return `${phaseName(st.e)}: הזווית שמש–ארץ–ירח ${Math.round(st.e)} מעלות, ${f} אחוזים מהדיסק מוארים.${obs}`;
  };

  const set = (patch: Partial<State>, say = true) => {
    touched.current = true;
    const next = { ...s, ...patch };
    setS(next);
    if (say) setLive(describe(next));
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    const rect = c.getBoundingClientRect();
    const [wx, wy] = toWorld(frame(v), e.clientX - rect.left, e.clientY - rect.top);
    const dx = wx - EARTH[0];
    const dy = wy - EARTH[1];
    const dist = Math.hypot(dx, dy);
    const ang = wrap360((Math.atan2(dy, dx) * 180) / Math.PI);
    if (phase === 'down') {
      if (s.observer && dist < RE + 0.22) drag.current = 'observer';
      else if (dist > RE + 0.22 && dist < ORBIT + 0.4) drag.current = 'moon';
      else return;
      setFocused(drag.current);
      touched.current = true;
      c.setPointerCapture(e.pointerId);
      if (s.play) setS((prev) => ({ ...prev, play: null }));
    }
    if (drag.current === 'moon') setS((prev) => ({ ...prev, e: Math.round(ang) }));
    else if (drag.current === 'observer') setS((prev) => ({ ...prev, hour: wrap24(Math.round((12 + ang / 15) * 4) / 4) }));
  };

  const stepDay = () => set({ e: wrap360(s.e + 360 / SYNODIC_MONTH_DAYS), play: null });
  const stepHour = () => set({ hour: wrap24(Math.round(s.hour) + 1), play: null });

  const onKey = (e: KeyboardEvent) => {
    const big = e.shiftKey;
    if (e.key === 'ArrowLeft') set({ e: wrap360(Math.round(s.e) + (big ? 10 : 1)), play: null });
    else if (e.key === 'ArrowRight') set({ e: wrap360(Math.round(s.e) - (big ? 10 : 1)), play: null });
    else if (e.key === 'ArrowUp') set({ hour: wrap24(Math.round(s.hour) + 1), play: null });
    else if (e.key === 'ArrowDown') set({ hour: wrap24(Math.round(s.hour) - 1), play: null });
    else if (e.key === ' ') set({ play: s.play ? null : motionAllowed() ? 'month' : null }, false);
    else return;
    setFocused(e.key === 'ArrowUp' || e.key === 'ArrowDown' ? 'observer' : 'moon');
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const motion = typeof window !== 'undefined' && motionAllowed();
  const rise = moonRiseHour(s.e);
  return (
    <SimShell
      fig={props.id}
      label={`מבט מלמעלה על הארץ והירח. אור השמש מגיע מימין בקרניים מקבילות ומאיר את חצי הארץ ואת חצי הירח שפונים אליה. ${describe(s)}${s.shadow ? ` הצל של הארץ נמשך שמאלה, הרחק מהשמש${inShadow ? ', והירח נמצא בתוכו' : ''}.` : ''}`}
      canvasRef={canvasRef}
      aspect={W / H}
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
            מופע: <b>{name}</b>
          </span>
          <span>
            זווית שמש–ארץ–ירח: <b class="q"><bdi dir="ltr">{Math.round(s.e)}°</bdi></b>
          </span>
          <span>
            מואר: <b class="q"><bdi dir="ltr">{Math.round(lit * 100)}%</bdi></b> מהדיסק
          </span>
          <span>
            יום בחודש: <b class="q"><bdi dir="ltr">{dayOfMonth(s.e).toFixed(1)}</bdi></b> מתוך <bdi dir="ltr">{SYNODIC_MONTH_DAYS}</bdi>
          </span>
          <span>
            הירח זורח בערך ב־<b class="q"><bdi dir="ltr">{hhmm(rise)}</bdi></b> ושוקע ב־<b class="q"><bdi dir="ltr">{hhmm(moonSetHour(s.e))}</bdi></b>
          </span>
          {s.observer && (
            <span>
              אצל הצופה: <b class="q"><bdi dir="ltr">{hhmm(s.hour)}</bdi></b>, <b>{day ? 'יום' : 'לילה'}</b>, הירח <b>{moonUp ? 'מעל האופק' : 'מתחת לאופק'}</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <Slider label="הזווית שמש–ארץ–ירח" min={0} max={359} step={1} value={Math.round(s.e)} format={(v) => `${v}°`} onChange={(v) => set({ e: v, play: null })} />
          {s.observer && <Slider label="השעה אצל הצופה" min={0} max={23.75} step={0.25} value={s.hour} format={hhmm} onChange={(v) => set({ hour: v, play: null })} />}
          <div class="group" role="group" aria-label="זמן">
            {motion ? (
              <>
                <Toggle label={s.play === 'month' ? 'עצירה' : 'הפעלת חודש'} on={s.play === 'month'} onChange={(v) => set({ play: v ? 'month' : null }, false)} />
                {s.observer && <Toggle label={s.play === 'day' ? 'עצירה' : 'הפעלת יממה'} on={s.play === 'day'} onChange={(v) => set({ play: v ? 'day' : null }, false)} />}
              </>
            ) : (
              <>
                <Toggle label="יום אחד קדימה" on={false} onChange={stepDay} />
                {s.observer && <Toggle label="שעה אחת קדימה" on={false} onChange={stepHour} />}
              </>
            )}
          </div>
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="צופה על הארץ" on={s.observer} onChange={(v) => set({ observer: v }, false)} />
            <Toggle label="הצל של הארץ" on={s.shadow} onChange={(v) => set({ shadow: v }, false)} />
            <Toggle label="החצי שפונה לארץ" on={s.halves} onChange={(v) => set({ halves: v }, false)} />
            <Toggle label="שמונה מקומות במסלול" on={s.ring} onChange={(v) => set({ ring: v }, false)} />
          </div>
          <p class="hint">גררו את הירח לאורך המסלול, או את הצופה סביב הארץ. במקלדת: חץ ימינה ושמאלה מזיזים את הירח, חץ למעלה ולמטה משנים את השעה, רווח מפעיל ועוצר חודש.</p>
        </>
      }
    />
  );
}
