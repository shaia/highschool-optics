/**
 * Mapping a seabed with sonar (lesson 2.4). A ship sails along a 1200 m track and pings straight down;
 * the pulse goes to the bottom and back, and each echo time becomes a depth d = v·t/2 that is plotted
 * under the ship, point by point, until the dots draw the shape of the bottom. The real seabed is hidden
 * until the student reveals it. The lower panel is what the instrument records: echo time against
 * position. A toggle adds the depths a student would get by forgetting the 2 (d = v·t), twice too deep.
 *
 * The student drags the ship (or uses the arrows) and pings with the button, Space or Enter; "survey"
 * sails the whole track pinging every 100 m. Animation is slowed ×1/8 (a real ping lasts under 0.2 s);
 * with reduced motion a ping is recorded at once and the survey is filled in one step.
 *
 * Physics from physics/echo (seabedDepth, pingTime, SEABED_LENGTH) and physics/kinematics (echoDistance).
 * Steps drive it with { x, pings (a number: that many survey points, 100 m apart, from x = 0), reveal, wrong }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { SEABED_LENGTH, pingTime, seabedDepth } from '~/physics/echo';
import { echoDistance } from '~/physics/kinematics';
import { SOUND } from '~/physics/wave-basics';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { withAlpha } from './core/ink';
import { drawAxes, makePlot, insetBox } from './core/plot';
import SimShell, { Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const V = SOUND.water;
/** simulated seconds per real second */
const SLOW = 1 / 8;
const SURVEY_STEP = 100;
/** real seconds to sail between survey points */
const SAIL_S = 0.5;

const TASK_LABEL: Record<string, string> = {
  ping5: 'שלחו פינג מחמישה מקומות שונים לאורך המסלול.',
  deepest: 'מצאו את המקום העמוק ביותר: פינג שההד שלו חוזר אחרי יותר מ־180 ms.',
  wreck: 'יש על הקרקעית ספינה טבועה. מצאו אותה בעזרת הפינגים.',
  survey: 'הריצו סקר של כל המסלול, ואחר כך חשפו את הקרקעית ובדקו את המפה.',
};

interface Ping {
  x: number;
  t: number;
}

interface State {
  x: number;
  pings: Ping[];
  /** the ping in flight: simulated seconds since it left, or null */
  flight: number | null;
  /** surveying: sail and ping every 100 m to the end */
  survey: boolean;
  /** metres still to sail before the next survey ping */
  sail: number;
  reveal: boolean;
  wrong: boolean;
}

export interface SonarShipProps {
  id: string;
  x?: number;
  reveal?: boolean;
  wrong?: boolean;
  tasks?: string[];
}

const clampX = (x: number) => Math.max(0, Math.min(SEABED_LENGTH, Math.round(x)));
const surveyPings = (n: number): Ping[] =>
  Array.from({ length: Math.max(0, Math.min(13, Math.round(n))) }, (_, i) => ({ x: i * SURVEY_STEP, t: pingTime(i * SURVEY_STEP, V) }));
const ms = (t: number) => (t * 1000).toFixed(1);

export default function SonarShip(props: SonarShipProps) {
  const initial = (): State => ({
    x: clampX(props.x ?? 250),
    pings: [],
    flight: null,
    survey: false,
    sail: 0,
    reveal: props.reveal ?? false,
    wrong: props.wrong ?? false,
  });
  const [s, setS] = useState<State>(initial);
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const raf = useRef(0);
  const dragging = useRef(false);
  const layout = useRef({ x0: 0, span: 1 });
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const next: State = { ...prev, flight: null, survey: false, sail: 0 };
          if (typeof st.x === 'number') next.x = clampX(st.x);
          if (typeof st.pings === 'number') next.pings = surveyPings(st.pings);
          if (typeof st.reveal === 'boolean') next.reveal = st.reveal;
          if (typeof st.wrong === 'boolean') next.wrong = st.wrong;
          return next;
        }),
      ),
    [props.id],
  );

  const record = (prev: State): State => {
    const p: Ping = { x: prev.x, t: pingTime(prev.x, V) };
    return { ...prev, flight: null, pings: [...prev.pings.filter((q) => q.x !== p.x), p] };
  };

  // the clock: a ping in flight, and the ship sailing between survey points
  const busy = s.flight !== null || s.survey;
  useEffect(() => {
    if (!busy) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setS((prev) => {
        if (prev.flight !== null) {
          const f = prev.flight + dt * SLOW;
          if (f < pingTime(prev.x, V)) return { ...prev, flight: f };
          const done = record(prev);
          if (!prev.survey) return done;
          if (prev.x >= SEABED_LENGTH) return { ...done, survey: false };
          return { ...done, sail: SURVEY_STEP };
        }
        if (prev.survey) {
          if (prev.sail > 0) {
            const step = Math.min(prev.sail, (SURVEY_STEP / SAIL_S) * dt);
            return { ...prev, x: clampX(prev.x + step), sail: prev.sail - step };
          }
          return { ...prev, flight: 0 };
        }
        return prev;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [busy]);

  useEffect(() => {
    const mark = (k: string) => props.tasks?.includes(k) && markTask(`${props.id}:${k}`);
    if (new Set(s.pings.map((p) => p.x)).size >= 5) mark('ping5');
    if (s.pings.some((p) => p.t > 0.18)) mark('deepest');
    if (s.pings.some((p) => p.x > 520 && p.x < 610 && seabedDepth(p.x) < 55)) mark('wreck');
    if (s.reveal && s.pings.length >= 13 && Math.max(...s.pings.map((p) => p.x)) - Math.min(...s.pings.map((p) => p.x)) >= 1000) mark('survey');
  }, [s.pings, s.reveal, props.id, props.tasks]);

  const lastPing = s.pings.length ? s.pings[s.pings.length - 1] : null;
  useEffect(() => {
    if (lastPing) setLive(`פינג ב־${lastPing.x} מטרים: ההד חזר אחרי ${ms(lastPing.t)} אלפיות שנייה, ולכן העומק ${Math.round(echoDistance(V, lastPing.t))} מטרים.`);
  }, [s.pings.length, lastPing?.x]);

  /* ---------------------------------------------------------------- drawing */

  const ship = (ctx: CanvasRenderingContext2D, p: Palette, x: number, y: number) => {
    ctx.save();
    ctx.fillStyle = p.ink2;
    ctx.strokeStyle = focused ? p.accent : p.ink;
    ctx.lineWidth = focused ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x - 26, y - 10);
    ctx.lineTo(x + 26, y - 10);
    ctx.lineTo(x + 18, y + 4);
    ctx.lineTo(x - 18, y + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(x - 8, y - 22, 16, 12);
    ctx.strokeRect(x - 8, y - 22, 16, 12);
    ctx.restore();
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const x0 = 58;
    const right = w - 24;
    const span = right - x0;
    layout.current = { x0, span };
    const sea = { top: 44, bottom: Math.round(h * 0.6) };
    const dMax = s.wrong ? 300 : 160;
    const X = (m: number) => x0 + (span * m) / SEABED_LENGTH;
    const Y = (d: number) => sea.top + ((sea.bottom - sea.top) * d) / dMax;

    // the water
    ctx.fillStyle = withAlpha(p.water || p.accent, 0.22);
    ctx.fillRect(x0, sea.top, span, sea.bottom - sea.top);
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x0, sea.top);
    ctx.lineTo(right, sea.top);
    ctx.stroke();
    // depth scale on the left
    for (let d = 0; d <= dMax; d += s.wrong ? 100 : 40) {
      label(ctx, p, `${d}`, x0 - 8, Y(d), { color: p.ink3, size: 11, weight: 500, align: 'right' }, false);
      ctx.strokeStyle = withAlpha(p.rule, 0.7);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, Y(d));
      ctx.lineTo(x0 + 5, Y(d));
      ctx.stroke();
    }
    label(ctx, p, 'עומק (m)', x0 - 26, sea.top - 18, { color: p.ink2, size: 11, weight: 700 });

    // the real seabed, hidden until revealed
    if (s.reveal) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(X(0), Y(seabedDepth(0)));
      for (let m = 0; m <= SEABED_LENGTH; m += 5) ctx.lineTo(X(m), Y(seabedDepth(m)));
      ctx.lineTo(X(SEABED_LENGTH), sea.bottom);
      ctx.lineTo(X(0), sea.bottom);
      ctx.closePath();
      ctx.fillStyle = withAlpha(p.ink3, 0.35);
      ctx.fill();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'הקרקעית האמיתית', X(1000), Math.min(sea.bottom - 10, Y(seabedDepth(1000)) + 18), { color: p.ink, size: 12, weight: 700 });
    } else {
      label(ctx, p, 'הקרקעית מוסתרת: מפו אותה בפינגים', x0 + span / 2, sea.bottom - 12, { color: p.ink3, size: 12, weight: 700 });
    }

    // the measured profile: a dot per ping (filled), and the "forgot the 2" depths (hollow squares)
    const sorted = [...s.pings].sort((a, b) => a.x - b.x);
    if (sorted.length > 1) {
      ctx.save();
      ctx.strokeStyle = withAlpha(p.accent, 0.8);
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      sorted.forEach((q, i) => (i ? ctx.lineTo(X(q.x), Y(echoDistance(V, q.t))) : ctx.moveTo(X(q.x), Y(echoDistance(V, q.t)))));
      ctx.stroke();
      ctx.restore();
    }
    for (const q of sorted) {
      ctx.fillStyle = p.accent;
      ctx.beginPath();
      ctx.arc(X(q.x), Y(echoDistance(V, q.t)), 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (s.wrong) {
        const yw = Y(V * q.t);
        ctx.strokeStyle = p.neg || p.ink;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(X(q.x) - 4, yw - 4, 8, 8);
      }
    }
    if (s.wrong) label(ctx, p, 'ריבועים: d = v·t, בלי ה־2', x0 + span / 2, sea.bottom - 12, { color: p.neg || p.ink, size: 12, weight: 700 });

    // the ship and the ping in flight
    const xs = X(s.x);
    if (s.flight !== null) {
      const d = seabedDepth(s.x);
      const there = d / V;
      const down = s.flight <= there;
      const depthNow = down ? V * s.flight : 2 * d - V * s.flight;
      const yy = Y(depthNow);
      ctx.save();
      ctx.strokeStyle = down ? p.ray : p.rayRefl;
      ctx.lineWidth = 2.4;
      for (let k = 0; k < 3; k++) {
        ctx.globalAlpha = 1 - k * 0.3;
        ctx.beginPath();
        const off = (down ? -1 : 1) * k * 5;
        ctx.arc(xs, yy + off + (down ? -10 : 10), 14 - k * 2, down ? 0.35 : Math.PI + 0.35, down ? Math.PI - 0.35 : 2 * Math.PI - 0.35);
        ctx.stroke();
      }
      ctx.restore();
      label(ctx, p, down ? 'הפינג יורד' : 'ההד עולה', xs + 44, yy, { color: down ? p.ray : p.rayRefl, size: 12, weight: 700 });
    }
    ship(ctx, p, xs, sea.top);

    // the instrument: echo time against position
    const box = insetBox({ x: 0, y: sea.bottom + 6, w, h: h - sea.bottom - 6 }, { l: x0, r: w - right, t: 14, b: 40 });
    const plot = makePlot(box, { min: 0, max: SEABED_LENGTH, label: 'מקום הספינה x (m)', ticks: [0, 200, 400, 600, 800, 1000, 1200], format: (v) => `${v}` }, { min: 0, max: 200, ticks: [0, 100, 200], format: (v) => `${v}` });
    drawAxes(ctx, plot, p);
    label(ctx, p, 'זמן ההד (ms)', x0 + 46, box.y - 6, { color: p.ink2, size: 11, weight: 700 });
    for (const q of sorted) {
      const px = plot.px(q.x);
      const py = plot.py(q.t * 1000);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(px, plot.py(0));
      ctx.lineTo(px, py);
      ctx.stroke();
    }
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s, focused]);

  /* ---------------------------------------------------------------- interaction */

  const ping = () => {
    if (s.flight !== null) return;
    if (!motionAllowed()) setS(record({ ...s, survey: false }));
    else setS({ ...s, flight: 0, survey: false });
  };

  const runSurvey = () => {
    if (s.survey) {
      setS({ ...s, survey: false, sail: 0 });
      setLive('הסקר נעצר.');
      return;
    }
    if (!motionAllowed()) {
      setS({ ...s, x: SEABED_LENGTH, pings: surveyPings(13), flight: null, survey: false });
      setLive('הסקר הושלם: 13 פינגים, כל 100 מטרים.');
      return;
    }
    setS({ ...s, x: 0, flight: 0, survey: true, sail: 0 });
    setLive('הסקר התחיל: פינג כל 100 מטרים.');
  };

  const stepOnce = () => {
    cancelAnimationFrame(raf.current);
    const pinged = record({ ...s, survey: false, sail: 0 });
    setS({ ...pinged, x: clampX(s.x + SURVEY_STEP) });
  };

  const pointerX = (e: PointerEvent) => {
    const c = e.currentTarget as HTMLCanvasElement;
    const r = c.getBoundingClientRect();
    const { x0, span } = layout.current;
    return ((e.clientX - r.left - x0) / span) * SEABED_LENGTH;
  };
  const onDown = (e: PointerEvent) => {
    if (s.flight !== null || s.survey) return;
    dragging.current = true;
    setFocused(true);
    (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    setS({ ...s, x: clampX(pointerX(e)) });
  };
  const onMove = (e: PointerEvent) => {
    if (dragging.current) setS((prev) => ({ ...prev, x: clampX(pointerX(e)) }));
  };
  const onUp = () => {
    if (dragging.current) setLive(`הספינה ב־${s.x} מטרים מתחילת המסלול.`);
    dragging.current = false;
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 50 : 10;
    if (s.flight !== null || s.survey) return;
    if (e.key === 'ArrowRight') setS({ ...s, x: clampX(s.x + step) });
    else if (e.key === 'ArrowLeft') setS({ ...s, x: clampX(s.x - step) });
    else if (e.key === ' ' || e.key === 'Enter') ping();
    else return;
    setFocused(true);
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial());
    setLive('האיור אופס.');
  };

  const depthLast = lastPing ? echoDistance(V, lastPing.t) : null;
  return (
    <SimShell
      fig={props.id}
      label={`ספינה במרחק ${s.x} מטרים מתחילת מסלול של 1200 מטרים שולחת פינגים של קול אל הקרקעית. נמדדו ${s.pings.length} פינגים${lastPing ? `; האחרון ב־${lastPing.x} מטרים, ההד חזר אחרי ${ms(lastPing.t)} אלפיות שנייה, כלומר עומק ${Math.round(depthLast ?? 0)} מטרים` : ''}.${s.reveal ? ' הקרקעית האמיתית מוצגת: מדף רדוד, מדרון, ספינה טבועה, תעלה עמוקה ועלייה.' : ' הקרקעית מוסתרת.'}`}
      canvasRef={canvasRef}
      aspect={1.55}
      live={live}
      tasks={tasks}
      cursor="ew-resize"
      onKeyDown={onKey}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onReset={reset}
      readout={
        <>
          <span>
            מקום הספינה: <b class="q"><bdi dir="ltr">x = {s.x} m</bdi></b>
          </span>
          <span>
            זמן ההד האחרון: <b class="q"><bdi dir="ltr">t = {lastPing ? ms(lastPing.t) : '?'} ms</bdi></b>
          </span>
          <span>
            העומק: <b class="q"><bdi dir="ltr">d = vt/2 = {depthLast !== null ? depthLast.toFixed(1) : '?'} m</bdi></b>
          </span>
          <span>
            מהירות הקול במים: <b class="q"><bdi dir="ltr">v = {V} m/s</bdi></b>
          </span>
          <span>
            פינגים: <b class="q">{s.pings.length}</b>
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="סונאר">
            <Toggle label="פינג" on={s.flight !== null && !s.survey} onChange={ping} />
            <Toggle label={s.survey ? 'עצירת הסקר' : 'סקר של כל המסלול'} on={s.survey} onChange={runSurvey} />
            <Toggle label="פינג וקדימה 100 m" on={false} onChange={stepOnce} />
            <Toggle label="ניקוי המדידות" on={false} onChange={() => setS({ ...s, pings: [], flight: null, survey: false })} />
          </div>
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="חשיפת הקרקעית" on={s.reveal} onChange={(reveal) => setS({ ...s, reveal })} />
            <Toggle label="מה אם שוכחים את ה־2?" on={s.wrong} onChange={(wrong) => setS({ ...s, wrong })} />
          </div>
          <p class="hint">גררו את הספינה, או הזיזו אותה בחצים (Shift לצעדים גדולים). רווח או Enter שולחים פינג. התנועה מואטת פי 8: פינג אמיתי חוזר תוך פחות מ־<bdi dir="ltr">0.2 s</bdi>.</p>
        </>
      }
    />
  );
}
