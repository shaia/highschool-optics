/**
 * An echo, timed (lesson 2.4). A person claps; the sound front spreads toward a cliff, bounces off it and
 * comes back, and a stopwatch runs from the clap to the echo. The readouts turn the time back into the
 * distance with 2d = v·t. The student drags the cliff (or uses the arrows), switches the medium, and
 * claps with the button, Space or Enter.
 *
 * Modes and scenes:
 * - `single`: one clap, one echo. Below 0.1 s the echo merges with the clap (marked on the figure).
 * - `rhythm`: the school experiment. Each clap is made the moment the previous echo arrives, so the
 *   claps keep time with the echo; the stopwatch runs over 20 intervals and v = 2d·n/T.
 * - scene `moon`: the same idea with light. A laser on Earth, a reflector on the Moon, c = 3·10⁸ m/s.
 *
 * The front is drawn as arcs around the source on the way out, and around the source's mirror point
 * behind the cliff on the way back: that is where a reflected front seems to come from.
 * Animation runs in real time (or slowed ×1/10); with reduced motion a clap jumps to the end and the
 * step button walks through the round trip in eighths.
 *
 * Physics from physics/kinematics (echoTime, echoDistance), physics/echo (frontAt, minEchoDistance,
 * speedFromClaps), physics/wave-basics (SOUND, soundInAir) and physics/light-basics (C, DIST).
 * Steps drive it with { d, medium, t, play, mode, slow }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { ECHO_GAP, frontAt, minEchoDistance, speedFromClaps } from '~/physics/echo';
import { echoDistance, echoTime } from '~/physics/kinematics';
import { C, DIST } from '~/physics/light-basics';
import { SOUND, soundInAir } from '~/physics/wave-basics';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { lampGlyph, opaqueBody, type Pt } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { bidi, label, ltr } from './core/text';

type Medium = 'air' | 'cold' | 'water';
type Mode = 'single' | 'rhythm';
type Scene = 'cliff' | 'moon';

const MEDIA: Record<Medium, { he: string; v: number }> = {
  air: { he: 'אוויר (20°C)', v: SOUND.air },
  cold: { he: 'אוויר קר (0°C)', v: soundInAir(0) },
  water: { he: 'מים', v: SOUND.water },
};
const MEDIUM_IN: Record<Medium, string> = { air: 'באוויר', cold: 'באוויר קר', water: 'במים' };

/** claps counted in the rhythm experiment */
const N_RHYTHM = 20;
const D_MIN = 5;
const D_MAX = 600;
const MOON_MIN = 3.56e8;
const MOON_MAX = 4.06e8;

const TASK_LABEL: Record<string, string> = {
  'one-second': 'הזיזו את הצוק כך שההד יחזור אחרי שנייה אחת בדיוק, באוויר. מה המרחק?',
  'too-close': 'קרבו את הצוק עד שההד חוזר אחרי פחות מ־0.1 s. מה קורה להד?',
  water: 'עברו למים ומחאו כף מול אותו צוק. האם ההד חזר מהר יותר או לאט יותר?',
  rhythm: 'הריצו את הניסוי עד 20 מחיאות, וקראו את מהירות הקול.',
  moon: 'שלחו פולס לייזר אל הירח וחכו להד שלו.',
};

interface State {
  d: number;
  medium: Medium;
  mode: Mode;
  /** seconds since the clap; null before the first clap */
  t: number | null;
  playing: boolean;
  slow: boolean;
}

export interface EchoCliffProps {
  id: string;
  scene?: Scene;
  mode?: Mode;
  d?: number;
  medium?: Medium;
  slow?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const fmt = (x: number, digits: number) => x.toFixed(digits);
const fmtT = (t: number) => (t < 0.1 ? fmt(t, 3) : fmt(t, 2));

export default function EchoCliff(props: EchoCliffProps) {
  const scene: Scene = props.scene ?? 'cliff';
  const moon = scene === 'moon';
  const clampD = (d: number) => (moon ? clamp(Math.round(d / 1e6) * 1e6, MOON_MIN, MOON_MAX) : clamp(Math.round(d / 5) * 5, D_MIN, D_MAX));
  const initial = (): State => ({
    d: clampD(props.d ?? (moon ? DIST.moon : 170)),
    medium: props.medium ?? 'air',
    mode: moon ? 'single' : (props.mode ?? 'single'),
    t: null,
    playing: false,
    slow: props.slow ?? false,
  });
  const [s, setS] = useState<State>(initial);
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const raf = useRef(0);
  const dragging = useRef(false);
  const layout = useRef({ x0: 0, span: 1 });
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  const v = moon ? C : MEDIA[s.medium].v;
  const tE = echoTime(s.d, v);
  const tEnd = s.mode === 'rhythm' ? N_RHYTHM * tE : tE;
  const done = s.t !== null && s.t >= tEnd - 1e-9;

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const next: State = { ...prev, playing: false };
          if (typeof st.d === 'number') next.d = clampD(st.d);
          if (st.medium === 'air' || st.medium === 'cold' || st.medium === 'water') next.medium = st.medium;
          if (!moon && (st.mode === 'single' || st.mode === 'rhythm')) next.mode = st.mode;
          if (typeof st.slow === 'boolean') next.slow = st.slow;
          if (typeof st.t === 'number') next.t = st.t;
          else if (st.t === null) next.t = null;
          if (st.play === true) {
            next.t = 0;
            next.playing = true;
          }
          return next;
        }),
      ),
    [props.id],
  );

  // the clock: real frames advance the sound's time while playing
  useEffect(() => {
    if (!s.playing) return;
    if (!motionAllowed()) {
      setS((prev) => ({ ...prev, t: tEnd, playing: false }));
      return;
    }
    const rate = s.slow ? 0.1 : 1;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setS((prev) => {
        const t = Math.min(tEnd, (prev.t ?? 0) + dt * rate);
        return { ...prev, t, playing: t < tEnd };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing, s.slow, tEnd]);

  useEffect(() => {
    const mark = (k: string) => props.tasks?.includes(k) && markTask(`${props.id}:${k}`);
    if (!done) return;
    if (moon) mark('moon');
    else if (s.mode === 'rhythm') mark('rhythm');
    else {
      if (s.medium === 'air' && Math.abs(tE - 1) < 0.005) mark('one-second');
      if (s.medium === 'air' && tE < ECHO_GAP) mark('too-close');
      if (s.medium === 'water') mark('water');
    }
  }, [done, s.medium, s.mode, tE, moon, props.id, props.tasks]);

  useEffect(() => {
    if (done) {
      if (s.mode === 'rhythm') setLive(`${N_RHYTHM} מחיאות בקצב ההד נמשכו ${fmtT(tEnd)} שניות. מהירות הקול ${Math.round(speedFromClaps(s.d, N_RHYTHM, tEnd))} מטר לשנייה.`);
      else setLive(`ההד חזר אחרי ${fmtT(tE)} שניות. המרחק הוא מהירות כפול זמן חלקי שתיים: ${moon ? `${(s.d / 1e8).toFixed(2)} כפול עשר בחזקת שמונה` : Math.round(s.d)} מטרים.`);
    }
  }, [done]);

  /* ---------------------------------------------------------------- drawing */

  const person = (ctx: CanvasRenderingContext2D, p: Palette, x: number, ground: number, clapping: boolean) => {
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.fillStyle = p.ink;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    const hip = ground - 26;
    const neck = ground - 52;
    ctx.beginPath();
    ctx.moveTo(x - 9, ground);
    ctx.lineTo(x, hip);
    ctx.lineTo(x + 9, ground);
    ctx.moveTo(x, hip);
    ctx.lineTo(x, neck);
    // arms: together in front when clapping, apart otherwise
    const hy = neck + 10;
    ctx.moveTo(x, neck + 4);
    ctx.lineTo(x + (clapping ? 16 : 14), clapping ? hy : hy - 8);
    ctx.moveTo(x, neck + 4);
    ctx.lineTo(x + (clapping ? 16 : 10), clapping ? hy + 2 : hy + 10);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, neck - 9, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  /** the pulse: three thin arcs a few px apart, centred on c, opening toward `dir` (+1 right, −1 left) */
  const pulse = (ctx: CanvasRenderingContext2D, color: string, c: Pt, r: number, dir: number, clipX: [number, number], top: number, ground: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(clipX[0], top, clipX[1] - clipX[0], ground - top);
    ctx.clip();
    for (let k = 0; k < 3; k++) {
      const rr = r - k * 7;
      if (rr <= 2) continue;
      ctx.strokeStyle = withAlpha(color, 1 - k * 0.3);
      ctx.lineWidth = 2.6 - k * 0.6;
      const mid = dir > 0 ? 0 : Math.PI;
      ctx.beginPath();
      ctx.arc(c[0], c[1], rr, mid - 1.2, mid + 1.2, false);
      ctx.stroke();
    }
    ctx.restore();
  };

  const drawCliff = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const ground = Math.round(h * 0.68);
    const top = 34;
    const x0 = 56;
    const span = w - x0 - 70;
    layout.current = { x0, span };
    const px = (m: number) => x0 + (span * m) / D_MAX;
    const xc = px(s.d);
    // the medium: a pale band of water when the sound travels in water
    if (s.medium === 'water') {
      ctx.fillStyle = withAlpha(p.water || p.accent, 0.18);
      ctx.fillRect(0, top - 10, xc, ground - top + 10);
      label(ctx, p, 'מים', 30, top + 4, { color: p.ink2, size: 12, weight: 700 });
    }
    // ground
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, ground);
    ctx.lineTo(w, ground);
    ctx.stroke();
    ctx.restore();
    // the cliff: a rough vertical face at xc, rock to the right
    const face: Pt[] = [
      [xc, ground],
      [xc - 3, ground - 40],
      [xc + 2, ground - 85],
      [xc - 2, top + 30],
      [xc + 6, top],
      [w + 4, top],
      [w + 4, ground],
    ];
    opaqueBody(ctx, p, face, focused);
    label(ctx, p, 'צוק', Math.min(xc + 30, w - 24), ground + 16, { color: p.ink2, size: 12, weight: 700 });

    person(ctx, p, x0, ground, s.t !== null && (s.t < 0.04 || (s.mode === 'rhythm' && !done && s.t % tE < 0.04)));

    // the sound front
    if (s.t !== null && !done) {
      const tt = s.mode === 'rhythm' ? s.t % tE : s.t;
      const f = frontAt(tt, s.d, v);
      const mouth: Pt = [x0 + 6, ground - 50];
      const r = (span * f.x) / D_MAX;
      if (f.phase === 'out') pulse(ctx, p.ray, mouth, r, 1, [x0, xc], top, ground);
      else if (f.phase === 'back') {
        // around the mirror point of the source behind the cliff face
        const img: Pt = [2 * xc - mouth[0], mouth[1]];
        const rb = (span * (2 * s.d - f.x)) / D_MAX;
        pulse(ctx, p.rayRefl, img, rb, -1, [x0 - 30, xc], top, ground);
      }
      label(ctx, p, f.phase === 'out' ? 'הקול בדרך אל הצוק' : 'ההד חוזר', w / 2, top - 14, { color: f.phase === 'out' ? p.ray : p.rayRefl, size: 13, weight: 700 });
    }

    // the path: out along the top arrow, back along the bottom one; each is d
    const yA = ground + 34;
    if (xc - x0 > 24) {
      arrow(ctx, x0, yA, xc - 2, yA, { color: p.ray, width: 1.8, head: 8 });
      arrow(ctx, xc - 2, yA + 14, x0, yA + 14, { color: p.rayRefl, width: 1.8, head: 8 });
      label(ctx, p, `הלוך: d = ${ltr(`${s.d} m`)}`, (x0 + xc) / 2, yA - 9, { color: p.ray, size: 12, weight: 700 });
      label(ctx, p, 'ושוב: עוד d', (x0 + xc) / 2, yA + 28, { color: p.rayRefl, size: 12, weight: 700 });
    } else {
      label(ctx, p, `d = ${ltr(`${s.d} m`)}`, x0 + 60, yA + 6, { color: p.ink, size: 12, weight: 700 });
    }

    // the stopwatch, bottom left
    const shown = s.t === null ? 0 : s.mode === 'rhythm' ? s.t : Math.min(s.t, tE);
    label(ctx, p, `⏱ ${fmtT(shown)} s`, 12, h - 16, { color: p.ink, size: 15, weight: 700, align: 'left' }, false);
    if (s.mode === 'rhythm' && s.t !== null) {
      const n = Math.min(N_RHYTHM, Math.floor(s.t / tE + 1e-9));
      label(ctx, p, `מרווחים: ${ltr(`${n} / ${N_RHYTHM}`)}`, 130, h - 16, { color: p.ink2, size: 13, weight: 700, align: 'left' });
    }
    if (tE < ECHO_GAP) {
      label(ctx, p, `ההד חוזר אחרי פחות מ־${ltr('0.1 s')}: האוזן שומעת אותו כחלק מהמחיאה`, w / 2, top + 6, { color: p.accent, size: 12, weight: 700 });
    }
    if (s.slow && s.playing) label(ctx, p, 'הילוך איטי ×1/10', w - 70, h - 16, { color: p.ink3, size: 12, weight: 700 });
  };

  const drawMoon = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const cy = h * 0.46;
    const x0 = 70;
    const span = w - 170;
    const pxm = (m: number) => x0 + (span * (m - 0)) / MOON_MAX;
    const xm = pxm(s.d);
    // Earth: a large disc cut by the left edge; the Moon: a small disc (sizes not to scale)
    ctx.save();
    ctx.fillStyle = withAlpha(p.water || p.accent, 0.5);
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x0 - 46, cy, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = p.paper2;
    ctx.beginPath();
    ctx.arc(xm + 16, cy, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'כדור הארץ', x0 - 20, cy + 70, { color: p.ink2, size: 12, weight: 700 });
    label(ctx, p, 'הירח', xm + 16, cy + 34, { color: p.ink2, size: 12, weight: 700 });
    label(ctx, p, 'מחזיר', xm + 16, cy - 28, { color: p.ink3, size: 11, weight: 700 });
    lampGlyph(ctx, p, [x0 + 6, cy]);
    label(ctx, p, 'לייזר', x0 + 6, cy - 26, { color: p.ray, size: 12, weight: 700 });
    // the beam path
    ctx.save();
    ctx.strokeStyle = withAlpha(p.ink3, 0.6);
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(x0 + 6, cy);
    ctx.lineTo(xm, cy);
    ctx.stroke();
    ctx.restore();
    if (s.t !== null && !done) {
      const f = frontAt(s.t, s.d, v);
      const x = x0 + 6 + ((xm - x0 - 6) * f.x) / s.d;
      const out = f.phase === 'out';
      ctx.save();
      ctx.fillStyle = out ? p.ray : p.rayRefl;
      ctx.beginPath();
      ctx.arc(x, cy + (out ? -5 : 5), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      arrow(ctx, x + (out ? -22 : 22), cy + (out ? -5 : 5), x + (out ? -8 : 8), cy + (out ? -5 : 5), { color: out ? p.ray : p.rayRefl, width: 2, head: 7 });
      label(ctx, p, out ? 'הפולס בדרך אל הירח' : 'הפולס חוזר', w / 2, 28, { color: out ? p.ray : p.rayRefl, size: 13, weight: 700 });
    }
    label(ctx, p, `d = ${ltr(`${(s.d / 1e8).toFixed(2)}·10⁸ m`)} (לא בקנה מידה)`, w / 2, h - 46, { color: p.ink, size: 12, weight: 700 });
    const shown = s.t === null ? 0 : Math.min(s.t, tE);
    label(ctx, p, `⏱ ${fmt(shown, 2)} s`, 12, h - 16, { color: p.ink, size: 15, weight: 700, align: 'left' }, false);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(moon ? drawMoon : drawCliff, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s, focused]);

  /* ---------------------------------------------------------------- interaction */

  const describe = (st: State) =>
    moon
      ? `המרחק לירח ${(st.d / 1e8).toFixed(2)} כפול עשר בחזקת שמונה מטרים. האור יחזור אחרי ${fmt(echoTime(st.d, C), 2)} שניות.`
      : `הצוק במרחק ${st.d} מטרים, הקול נע ${MEDIUM_IN[st.medium]}. ההד יחזור אחרי ${fmtT(echoTime(st.d, MEDIA[st.medium].v))} שניות.`;

  const set = (patch: Partial<State>) => {
    cancelAnimationFrame(raf.current);
    const next = { ...s, ...patch, playing: false, t: null };
    setS(next);
    setLive(describe(next));
  };

  const clap = () => {
    setS({ ...s, t: 0, playing: true });
    setLive(moon ? 'הלייזר שלח פולס.' : s.mode === 'rhythm' ? 'הניסוי התחיל: כל מחיאה ברגע שמגיע ההד של הקודמת.' : 'מחיאת כף.');
  };

  const stepOnce = () => {
    cancelAnimationFrame(raf.current);
    const t = s.t === null || done ? 0 : Math.min(tEnd, s.t + tE / 8);
    setS({ ...s, t, playing: false });
    const f = frontAt(s.mode === 'rhythm' ? t % tE : t, s.d, v);
    setLive(t >= tEnd ? 'ההד הגיע.' : f.phase === 'out' ? `הקול עבר ${Math.round((f.x / s.d) * 100)} אחוזים מהדרך אל ${moon ? 'הירח' : 'הצוק'}.` : `ההד בדרך חזרה, ${Math.round((f.x / s.d) * 100)} אחוזים מהדרך עוד לפניו.`);
  };

  const pointerD = (e: PointerEvent) => {
    const c = e.currentTarget as HTMLCanvasElement;
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const { x0, span } = layout.current;
    return ((sx - x0) / span) * D_MAX;
  };

  const onDown = (e: PointerEvent) => {
    if (moon || !viewRef.current) return;
    const d = pointerD(e);
    // grab the cliff: near its face or anywhere on the rock
    if (d < s.d - 40) return;
    dragging.current = true;
    setFocused(true);
    (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging.current) return;
    const d = clampD(pointerD(e));
    if (d !== s.d) {
      cancelAnimationFrame(raf.current);
      setS((prev) => ({ ...prev, d, t: null, playing: false }));
    }
  };
  const onUp = () => {
    if (dragging.current) setLive(describe(s));
    dragging.current = false;
  };

  const onKey = (e: KeyboardEvent) => {
    const big = e.shiftKey;
    const stepD = moon ? (big ? 1e7 : 1e6) : big ? 50 : 5;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') set({ d: clampD(s.d + stepD) });
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') set({ d: clampD(s.d - stepD) });
    else if (e.key === ' ' || e.key === 'Enter') clap();
    else return;
    if (!moon) setFocused(true);
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial());
    setLive('האיור אופס.');
  };

  /* ---------------------------------------------------------------- panel */

  const measured = done && s.t !== null;
  const nInt = s.t === null ? 0 : Math.min(N_RHYTHM, Math.floor(s.t / tE + 1e-9));
  const dLabel = moon ? `${(s.d / 1e8).toFixed(2)}·10⁸ m` : `${s.d} m`;
  const ariaLabel = moon
    ? `לייזר על כדור הארץ שולח פולס אור אל מחזיר על הירח, במרחק ${(s.d / 1e8).toFixed(2)} כפול עשר בחזקת שמונה מטרים. האור חוזר אחרי ${fmt(tE, 2)} שניות, כי הוא עובר את המרחק פעמיים.`
    : `אדם מוחא כף מול צוק במרחק ${s.d} מטרים. הקול נע ${MEDIUM_IN[s.medium]} במהירות ${Math.round(v)} מטר לשנייה, הולך אל הצוק וחוזר, ולכן ההד מגיע אחרי ${fmtT(tE)} שניות.${tE < ECHO_GAP ? ' זה פחות מעשירית שנייה, ולכן ההד לא נשמע בנפרד מהמחיאה.' : ''}${s.mode === 'rhythm' ? ` בניסוי מוחאים ${N_RHYTHM} פעמים בקצב ההד.` : ''}`;

  return (
    <SimShell
      fig={props.id}
      label={ariaLabel}
      canvasRef={canvasRef}
      aspect={moon ? 2.4 : 1.9}
      live={live}
      tasks={tasks}
      cursor={moon ? 'default' : 'ew-resize'}
      onKeyDown={onKey}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onReset={reset}
      readout={
        <>
          <span>
            {moon ? 'המרחק לירח' : 'המרחק לצוק'}: <b class="q"><bdi dir="ltr">d = {dLabel}</bdi></b>
          </span>
          <span>
            {moon ? 'מהירות האור' : 'מהירות הקול'}: <b class="q"><bdi dir="ltr">v = {moon ? '3·10⁸' : Math.round(v)} m/s</bdi></b>
          </span>
          {s.mode === 'rhythm' ? (
            <>
              <span>
                מרווחים: <b class="q"><bdi dir="ltr">n = {nInt}</bdi></b>
              </span>
              <span>
                בשעון: <b class="q"><bdi dir="ltr">T = {s.t === null ? '0' : fmtT(s.t)} s</bdi></b>
              </span>
              <span>
                מהירות מהמדידה: <b class="q"><bdi dir="ltr">v = 2dn/T = {nInt > 0 && s.t ? Math.round(speedFromClaps(s.d, nInt, nInt * tE)) : '?'} m/s</bdi></b>
              </span>
            </>
          ) : (
            <>
              <span>
                זמן ההד: <b class="q"><bdi dir="ltr">t = {measured ? fmtT(tE) : '?'} s</bdi></b>
              </span>
              <span>
                הדרך הלוך ושוב: <b class="q"><bdi dir="ltr">2d = {moon ? `${((2 * s.d) / 1e8).toFixed(2)}·10⁸` : 2 * s.d} m</bdi></b>
              </span>
              <span>
                מהשעון: <b class="q"><bdi dir="ltr">d = vt/2 = {measured ? (moon ? `${(echoDistance(v, tE) / 1e8).toFixed(2)}·10⁸` : Math.round(echoDistance(v, tE))) : '?'} m</bdi></b>
              </span>
            </>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="שעון">
            <Toggle label={moon ? 'שליחת פולס' : s.mode === 'rhythm' ? 'התחלת הניסוי' : 'מחיאת כף'} on={s.playing} onChange={clap} />
            <Toggle label="צעד קדימה" on={false} onChange={stepOnce} />
            {!moon && <Toggle label="הילוך איטי" on={s.slow} onChange={(slow) => setS({ ...s, slow })} />}
          </div>
          {moon ? (
            <Slider label="המרחק לירח" min={MOON_MIN} max={MOON_MAX} step={1e6} value={s.d} format={(d) => `${(d / 1e8).toFixed(2)}·10⁸ m`} onChange={(d) => set({ d: clampD(d) })} />
          ) : (
            <>
              <Slider label="המרחק לצוק" min={D_MIN} max={D_MAX} step={5} value={s.d} format={(d) => `${d} m`} onChange={(d) => set({ d: clampD(d) })} />
              <div class="group" role="group" aria-label="התווך">
                <span class="group-label">הקול נע ב:</span>
                {(Object.keys(MEDIA) as Medium[]).map((m) => (
                  <Toggle key={m} label={MEDIA[m].he} on={s.medium === m} onChange={() => set({ medium: m })} />
                ))}
              </div>
            </>
          )}
          <p class="hint">
            {moon
              ? 'במקלדת: חצים משנים את המרחק לירח, רווח או Enter שולחים פולס. "צעד קדימה" מתקדם בשמינית מהדרך.'
              : bidi(`גררו את הצוק, או השתמשו בחצים (Shift לצעדים גדולים). רווח או Enter: מחיאת כף. "צעד קדימה" מתקדם בשמינית מהדרך. ההד נשמע בנפרד רק מ־${Math.round(minEchoDistance(v))} m ומעלה ${MEDIUM_IN[s.medium]}.`)}
          </p>
        </>
      }
    />
  );
}
