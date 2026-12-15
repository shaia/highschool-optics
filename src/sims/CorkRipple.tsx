/**
 * A pond seen from the side, with a cork floating on it (lesson 2.1).
 *
 * A stone falls in near the left bank and a short ripple, a few crests, runs along the pond. The cork
 * rises and falls (and sways a little forward and back) while the ripple passes it, and ends where it
 * was: the ripple goes on to the far bank, the cork and the water do not. A magnifier shows the cork's
 * path, a small loop, four times larger. The student drags the cork to any place on the pond, sets the
 * size of the stone, throws it, and plays, pauses or steps the time.
 *
 * Physics from physics/wave-intro (rippleAt): a ripple on deep water, where each bit of the surface goes
 * round a small circle. The cross-section shows both halves of the ripple (towards each bank).
 * Motion follows `prefers-reduced-motion` and the site's "still" setting: then the step button and the
 * time slider move the time.
 *
 * Steps drive it with { t, amp, cork, loop, play }: a step that sets `t` shows the ripple of a stone
 * thrown at t = 0.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { rippleAt } from '~/physics/wave-intro';
import { distance, time } from '~/physics/kinematics';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const TASK_LABEL: Record<string, string> = {
  pass: 'זרקו אבן וחכו עד שהאדווה עוברת את הפקק. איפה הפקק בסוף?',
  loop: 'הפעילו את "הפקק מקרוב" וצפו באדווה עוברת. איזו צורה יש למסלול של הפקק?',
  'big-stone': 'זרקו אבן גדולה (לפחות 12 ס"מ). האם הפקק נסחף הלאה עם האדווה?',
  far: 'גררו את הפקק רחוק, אחרי 5 מטרים, וזרקו אבן. האם המסלול שלו משתנה?',
};

/** where the stone falls, the wavelength and the speed of the ripple */
const X0 = 0.6;
const LAMBDA = 0.5;
const VR = 0.6;
const CYCLES = 3;
const POND = 6.2;
const WW = 6.6;
const WH = 2.2;
const OX = 3.0;
const OY = 0.1;
const BOTTOM = -0.8;
const T_END = time(POND - X0, VR) + 2.5;
const ZOOM = 4;

interface State {
  thrown: boolean;
  t: number;
  playing: boolean;
  amp: number;
  cork: number;
  loop: boolean;
}

export interface CorkRippleProps {
  id: string;
  amp?: number;
  cork?: number;
  loop?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const fmt = (x: number, d = 1) => {
  const s = x.toFixed(d);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
};

const initial = (p: CorkRippleProps): State => ({
  thrown: false,
  t: 0,
  playing: false,
  amp: p.amp ?? 0.08,
  cork: p.cork ?? 3.6,
  loop: p.loop ?? false,
});

/** the surface at x: height, and the sideways displacement of the water resting at x (both halves of the ripple) */
function surface(st: State, x: number, t = st.t) {
  if (!st.thrown) return { up: 0, along: 0 };
  const side = x >= X0 ? 1 : -1;
  const r = rippleAt(X0 + Math.abs(x - X0), t, st.amp, LAMBDA, VR, X0, CYCLES);
  return { up: r.up, along: side * r.along };
}

export default function CorkRipple(props: CorkRippleProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const dragging = useRef(false);
  const raf = useRef(0);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const next: State = {
            ...prev,
            amp: typeof st.amp === 'number' ? st.amp : prev.amp,
            cork: typeof st.cork === 'number' ? clamp(st.cork, 1.6, 6.0) : prev.cork,
            loop: typeof st.loop === 'boolean' ? st.loop : prev.loop,
          };
          if (st.play === true && motionAllowed()) return { ...next, thrown: true, t: 0, playing: true };
          if (typeof st.t === 'number') return { ...next, thrown: true, t: clamp(st.t, 0, T_END), playing: false };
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
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      setS((prev) => {
        const t = Math.min(T_END, prev.t + dt);
        return { ...prev, t, playing: t < T_END };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  const c = surface(s, s.cork);
  const off = Math.hypot(c.up, c.along);
  /** the ripple has gone past the cork: its last crest is well beyond it */
  const passed = s.thrown && s.t >= time(s.cork - X0 + CYCLES * LAMBDA, VR);
  const front = s.thrown ? Math.min(distance(VR, s.t), POND - X0) : 0;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (!passed) return;
    mark('pass');
    if (s.loop) mark('loop');
    if (s.amp >= 0.12 - 1e-9) mark('big-stone');
    if (s.cork >= 5) mark('far');
  }, [passed, s.loop, s.amp, s.cork, props.id, props.tasks]);

  const viewOf = (v: View): View => ({ ...v, ox: OX, oy: OY, ppm: Math.min(v.w / WW, v.h / WH) });

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V2 = viewOf(view);
    const S = (x: number, y: number) => toScreen(V2, x, y);
    const x1 = -0.3;
    const x2 = POND + 0.3;
    // the water, under its surface
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(...S(x1, BOTTOM));
    for (let x = x1; x <= x2 + 1e-9; x += 0.02) ctx.lineTo(...S(x, surface(s, x).up));
    ctx.lineTo(...S(x2, BOTTOM));
    ctx.closePath();
    ctx.fillStyle = p.water || withAlpha(p.accent, 0.15);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = x1; x <= x2 + 1e-9; x += 0.02) {
      const [sx, sy] = S(x, surface(s, x).up);
      if (x === x1) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    // the still level, faint
    ctx.strokeStyle = withAlpha(p.ink3, 0.6);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(...S(x1, 0));
    ctx.lineTo(...S(x2, 0));
    ctx.stroke();
    ctx.restore();
    // the bottom of the pond
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(...S(x1, BOTTOM));
    ctx.lineTo(...S(x2, BOTTOM));
    ctx.stroke();
    ctx.restore();

    // where the stone fell
    {
      const [sx, sy] = S(X0, 0.55);
      const [, sy2] = S(X0, 0.08);
      arrow(ctx, sx, sy, sx, sy2, { color: p.ink2, width: 1.5 });
      ctx.save();
      ctx.fillStyle = p.ink2;
      ctx.beginPath();
      ctx.arc(sx, sy - 7, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      label(ctx, p, 'כאן נופלת האבן', sx + 12, sy - 6, { color: p.ink2, size: 12, weight: 600, align: 'left' });
    }

    // the cork at its displaced place, and its rest place
    {
      const [rx, ry] = S(s.cork, 0);
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rx, ry - 26);
      ctx.lineTo(rx, ry + 26);
      ctx.stroke();
      ctx.restore();
      const [cx, cy] = S(s.cork + c.along, c.up);
      ctx.save();
      ctx.fillStyle = p.hand || p.accent;
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(cx, cy - 3, 11, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      const [lx, ly] = S(s.cork, -0.32);
      label(ctx, p, 'הפקק', lx, ly, { color: p.ink, size: 12, weight: 700 });
      label(ctx, p, `${fmt(s.cork, 1)} m`, lx, ly + 15, { color: p.ink2, size: 11, weight: 500 }, false);
    }

    // which way the ripple goes
    if (s.thrown && front < POND - X0 - 0.2 && front > 0.2) {
      const xc = X0 + front;
      const [ax, ay] = S(xc - 0.3, -0.6);
      const [bx] = S(xc + 0.3, -0.6);
      arrow(ctx, ax, ay, bx, ay, { color: p.ink, width: 2 });
      label(ctx, p, 'האדווה מתקדמת', (ax + bx) / 2, ay + 14, { color: p.ink, size: 12, weight: 600 });
    }

    // the magnifier: the cork's path since the stone fell, four times larger (top middle, clear of the buttons)
    if (s.loop) {
      const R = Math.min(52, view.h * 0.2);
      const mx = view.w * 0.5;
      const my = R + 10;
      const k = ZOOM * V2.ppm;
      ctx.save();
      ctx.fillStyle = p.paper;
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(mx, my, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.clip();
      ctx.strokeStyle = withAlpha(p.ink3, 0.6);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(mx - R, my);
      ctx.lineTo(mx + R, my);
      ctx.moveTo(mx, my - R);
      ctx.lineTo(mx, my + R);
      ctx.stroke();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      let first = true;
      for (let t = 0; t <= s.t + 1e-9; t += 0.02) {
        const q = surface(s, s.cork, t);
        const px = mx + q.along * k;
        const py = my - q.up * k;
        if (first) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
        first = false;
      }
      ctx.stroke();
      ctx.fillStyle = p.hand || p.accent;
      ctx.strokeStyle = p.ink;
      ctx.beginPath();
      ctx.arc(mx + c.along * k, my - c.up * k, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      label(ctx, p, `הפקק מקרוב (פי ${ZOOM})`, mx + R + 8, my, { color: p.ink2, size: 11, weight: 600, align: 'left' });
    }

    label(ctx, p, `t = ${fmt(s.t, 1)} s`, 12, view.h - 14, { color: p.ink2, size: 13, weight: 700, align: 'left' }, false);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: WW, worldHeight: WH, animate: false });
  useEffect(invalidate, [s]);

  const throwStone = () => {
    cancelAnimationFrame(raf.current);
    const still = !motionAllowed();
    setS((prev) => ({ ...prev, thrown: true, t: still ? 1 : 0, playing: !still }));
    setLive(still ? 'האבן נפלה. הזיזו את הזמן בכפתור "צעד" או במחוון הזמן.' : 'האבן נפלה למים, ואדווה יוצאת לדרך.');
  };
  const togglePlay = () => {
    if (s.playing) {
      setS({ ...s, playing: false });
      setLive('האיור נעצר.');
    } else if (s.thrown && s.t < T_END) {
      setS({ ...s, playing: true });
    } else throwStone();
  };
  const step = () => {
    if (!s.thrown) {
      setS({ ...s, thrown: true, t: 0.2, playing: false });
      return;
    }
    setS({ ...s, t: Math.min(T_END, s.t + 0.2), playing: false });
  };
  const moveCork = (x: number) => {
    const xc = clamp(Math.round(x * 10) / 10, 1.6, 6.0);
    setS((prev) => ({ ...prev, cork: xc }));
    return xc;
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const el = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    if (phase === 'up') {
      if (dragging.current) setLive(`הפקק במרחק ${fmt(s.cork)} מטרים מהמקום שבו נופלת האבן.`);
      dragging.current = false;
      return;
    }
    const r = el.getBoundingClientRect();
    const [wx] = toWorld(viewOf(v), e.clientX - r.left, e.clientY - r.top);
    if (phase === 'down') {
      dragging.current = true;
      el.setPointerCapture(e.pointerId);
    }
    if (dragging.current) moveCork(wx);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') throwStone();
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const xc = moveCork(s.cork + (e.key === 'ArrowRight' ? 0.1 : -0.1));
      setLive(`הפקק במרחק ${fmt(xc)} מטרים.`);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const a = clamp(Math.round((s.amp + (e.key === 'ArrowUp' ? 0.01 : -0.01)) * 100) / 100, 0.04, 0.14);
      setS({ ...s, amp: a });
      setLive(`אבן בגודל שיוצר אדווה של ${Math.round(a * 100)} סנטימטרים.`);
    } else if (e.key === 'p' || e.key === 'P') togglePlay();
    else if (e.key === '.') step();
    else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const upTxt = Math.abs(c.up) < 0.005 ? 'בגובה המים השקטים' : `${Math.round(Math.abs(c.up) * 100)} ס"מ ${c.up > 0 ? 'מעל' : 'מתחת'} לגובה המים השקטים`;
  const alongTxt =
    Math.abs(c.along) < 0.005 ? 'במקומו' : `${Math.round(Math.abs(c.along) * 100)} ס"מ ${c.along > 0 ? 'קדימה, בכיוון שהאדווה נעה' : 'אחורה, לכיוון האבן'}`;
  const stillNote = !motionAllowed() ? ' התנועה באתר כבויה: הזיזו את הזמן בכפתור "צעד".' : '';

  return (
    <SimShell
      fig={props.id}
      label={`בריכה במבט מהצד, ופקק צף עליה במרחק ${fmt(s.cork)} מטרים מהמקום שבו נופלת אבן. ${s.thrown ? `האדווה עברה ${fmt(front)} מטרים. ` : 'האבן עוד לא נזרקה, והמים שקטים. '}הפקק ${upTxt}, ולאורך הבריכה ${alongTxt}.${passed ? ' האדווה כבר עברה אותו, והוא חזר למקומו.' : ''}${stillNote}`}
      canvasRef={canvasRef}
      aspect={WW / WH}
      live={live}
      tasks={tasks}
      cursor="ew-resize"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={reset}
      readout={
        <>
          <span>
            האדווה עברה: <b class="q"><bdi dir="ltr">{fmt(front)} m</bdi></b>
          </span>
          <span>
            הפקק, למעלה ולמטה: <b class="q">{upTxt}</b>
          </span>
          <span>
            הפקק, לאורך הבריכה: <b class="q">{alongTxt}</b>
          </span>
          <span>
            המרחק של הפקק ממקומו: <b class="q"><bdi dir="ltr">{Math.round(off * 100)} cm</bdi></b>
            {passed ? ' (האדווה עברה, והפקק חזר)' : ''}
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="הפעלה">
            <Toggle label="זרקו אבן" on={false} onChange={throwStone} />
            <Toggle label={s.playing ? 'עצירה' : 'המשך'} on={s.playing} onChange={togglePlay} />
            <Toggle label="צעד קדימה" on={false} onChange={step} />
          </div>
          <Slider label="הזמן" min={0} max={T_END} step={0.1} value={s.t} format={(t) => `${fmt(t, 1)} s`} onChange={(t) => setS({ ...s, thrown: true, t, playing: false })} />
          <Slider label="גודל האבן (גובה האדווה)" min={0.04} max={0.14} step={0.01} value={s.amp} format={(a) => `${Math.round(a * 100)} cm`} onChange={(a) => setS({ ...s, amp: a })} />
          <Slider label="מקום הפקק" min={1.6} max={6} step={0.1} value={s.cork} format={(x) => `${fmt(x)} m`} onChange={moveCork} />
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="הפקק מקרוב" on={s.loop} onChange={(v) => setS({ ...s, loop: v })} />
          </div>
          <p class="hint">
            גררו את הפקק לאורך הבריכה. במקלדת: Enter זורק אבן, חץ ימינה ושמאלה מזיזים את הפקק, חץ למעלה ולמטה משנים את גודל האבן, P עוצר וממשיך, נקודה מתקדמת צעד.
          </p>
        </>
      }
    />
  );
}
