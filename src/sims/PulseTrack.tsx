/**
 * A long spring on the floor with a ruler, position markers every metre and a stopwatch (lesson 2.2).
 *
 * The student sends a pulse from the left hand: its size (how far the hand moves), its width (a quick flick
 * makes a narrow pulse, a slow movement a wide one) and the medium (how hard the spring is pulled, a light or
 * a heavy rope) are set before sending. While the pulse runs, each time its peak passes a marker the stopwatch
 * reading is written in the table and plotted as a point of a position–time graph; from two points on, the
 * best straight line through them is drawn and its slope read out. Up to three runs stay on the graph, each
 * with its own marker shape, so pulses of different sizes on one rope fall on one line and a tighter rope
 * gives a steeper one.
 *
 * Time runs at half speed (slow motion). With reduced motion the figure shows still frames and the "step"
 * button advances the clock by a tenth of a second.
 *
 * Physics from physics/wave-speed (ropeSpeed, stopwatchReadings), physics/wave-basics (pulseAt,
 * speedFromReadings). Steps drive it with { tension, heavy, amp, width, graph, runs, clear, play }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { pulseAt, speedFromReadings } from '~/physics/wave-basics';
import { ropeSpeed, stopwatchReadings } from '~/physics/wave-speed';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { withAlpha } from './core/ink';
import { drawAxes, insetBox, makePlot, type Plot } from './core/plot';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { bidi, label, ltr } from './core/text';

/** length of the spring [m] and the markers on it */
const L = 6;
const MARKERS = [1, 2, 3, 4, 5];
/** simulated seconds per real second: slow motion */
const SLOW = 0.5;
/** the step button advances the clock by this much [s] */
const STEP = 0.1;
const T_AXIS = 3;
const MAX_RUNS = 3;
const SHAPES = ['עיגול', 'ריבוע', 'משולש'] as const;

const TASK_LABEL: Record<string, string> = {
  send: 'שלחו פולס עד הקצה השני, וקראו בטבלה מתי עבר כל דגלון.',
  sizes: 'שלחו באותו קפיץ שני פולסים, אחד גבוה לפחות פי שניים מהשני. השוו את הזמנים.',
  hand: 'שלחו פולס צר (תנועת יד מהירה) ופולס רחב לפחות פי שניים. האם השיפוע השתנה?',
  medium: 'שנו את המתיחות או עברו לחבל כבד, ושלחו שוב. מה קרה לשיפוע?',
};

export interface Run {
  tension: number;
  heavy: boolean;
  amp: number;
  width: number;
}
interface StoredRun extends Run {
  seed: number;
}

interface State {
  tension: number;
  heavy: boolean;
  amp: number;
  width: number;
  graph: boolean;
  runs: StoredRun[];
  /** the last run is still moving */
  active: boolean;
  /** clock of the last run [s]; negative while the hand is still rising */
  t: number;
  playing: boolean;
  nextSeed: number;
}

export interface PulseTrackProps {
  id: string;
  tension?: number;
  heavy?: boolean;
  amp?: number;
  width?: number;
  graph?: boolean;
  /** completed runs shown from the start */
  runs?: Run[];
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r2 = (x: number) => Math.round(x * 100) / 100;
const cT = (x: number) => clamp(Math.round(x), 2, 16);
const cA = (x: number) => clamp(r2(x), 0.1, 0.5);
const cW = (x: number) => clamp(r2(x), 0.15, 0.6);
const fmt = (x: number, d = 2) => x.toFixed(d);

const speedOf = (r: Run) => ropeSpeed(r.tension, r.heavy);
const tStartOf = (r: Run) => (-2.2 * r.width) / speedOf(r);
const tEndOf = (r: Run) => L / speedOf(r) + 0.15;
/** a reaction scatter of at most 15 ms: enough to see in the table, small enough not to hide the slope */
const readingsOf = (r: StoredRun) => stopwatchReadings(MARKERS, speedOf(r), { seed: r.seed, spread: 0.015 });

const asRuns = (list: unknown, seed0: number): StoredRun[] =>
  Array.isArray(list)
    ? list.slice(-MAX_RUNS).map((r, i) => {
        const o = r as Partial<Run>;
        return { tension: cT(o.tension ?? 9), heavy: !!o.heavy, amp: cA(o.amp ?? 0.25), width: cW(o.width ?? 0.3), seed: seed0 + i };
      })
    : [];

const initial = (p: PulseTrackProps): State => {
  const runs = asRuns(p.runs, 1);
  return {
    tension: cT(p.tension ?? 9),
    heavy: p.heavy ?? false,
    amp: cA(p.amp ?? 0.25),
    width: cW(p.width ?? 0.3),
    graph: p.graph ?? true,
    runs,
    active: false,
    t: 0,
    playing: false,
    nextSeed: runs.length + 1,
  };
};

/** a new run with the current settings, the hand about to rise */
function launch(s: State): State {
  const run: StoredRun = { tension: s.tension, heavy: s.heavy, amp: s.amp, width: s.width, seed: s.nextSeed };
  return { ...s, runs: [...s.runs, run].slice(-MAX_RUNS), active: true, t: tStartOf(run), nextSeed: s.nextSeed + 1 };
}

/** advance the clock of the active run by dt */
function advance(s: State, dt: number): State {
  if (!s.active) return s;
  const run = s.runs[s.runs.length - 1];
  const t = s.t + dt;
  if (t >= tEndOf(run)) return { ...s, t: tEndOf(run), active: false, playing: false };
  return { ...s, t };
}

/** the readings of run i visible now: all of a finished run, those already passed for the active one */
function visibleReadings(s: State, i: number): [number, number][] {
  const run = s.runs[i];
  const all = readingsOf(run);
  if (!(s.active && i === s.runs.length - 1)) return all;
  const v = speedOf(run);
  return all.filter(([, x]) => x / v <= s.t + 1e-9);
}

function marker(ctx: CanvasRenderingContext2D, shape: number, x: number, y: number, color: string, r = 5) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  if (shape === 0) ctx.arc(x, y, r, 0, Math.PI * 2);
  else if (shape === 1) ctx.rect(x - r, y - r, 2 * r, 2 * r);
  else {
    ctx.moveTo(x, y - r * 1.2);
    ctx.lineTo(x + r * 1.1, y + r * 0.8);
    ctx.lineTo(x - r * 1.1, y + r * 0.8);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

const runColor = (p: Palette, i: number) => [p.accent, p.ray, p.rayRefl][i % 3];
const describeMedium = (r: Run) => `מתיחות ${r.tension} N, ${r.heavy ? 'חבל כבד' : 'קפיץ קל'}`;

export default function PulseTrack(props: PulseTrackProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const drag = useRef<{ startAmp: number } | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          let next: State = {
            ...prev,
            tension: typeof st.tension === 'number' ? cT(st.tension) : prev.tension,
            heavy: typeof st.heavy === 'boolean' ? st.heavy : prev.heavy,
            amp: typeof st.amp === 'number' ? cA(st.amp) : prev.amp,
            width: typeof st.width === 'number' ? cW(st.width) : prev.width,
            graph: typeof st.graph === 'boolean' ? st.graph : prev.graph,
            playing: false,
          };
          if (st.clear === true) next = { ...next, runs: [], active: false, t: 0 };
          if (Array.isArray(st.runs)) {
            const runs = asRuns(st.runs, prev.nextSeed);
            next = { ...next, runs, active: false, t: 0, nextSeed: prev.nextSeed + runs.length };
          }
          if (st.play === true) {
            next = launch(next);
            // reduced motion: a still frame of the finished run
            next = motionAllowed() ? { ...next, playing: true } : advance(next, 1e3);
          }
          return next;
        }),
      ),
    [props.id],
  );

  // the clock: real frames advance simulated time while playing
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
      setS((prev) => (prev.playing ? advance(prev, dt * SLOW) : prev));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  // tasks: compare finished runs
  useEffect(() => {
    const done = s.runs.filter((_, i) => !(s.active && i === s.runs.length - 1));
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (done.length >= 1) mark('send');
    for (const a of done)
      for (const b of done) {
        if (a === b) continue;
        const same = a.tension === b.tension && a.heavy === b.heavy;
        if (same && a.amp >= 2 * b.amp - 1e-9) mark('sizes');
        if (same && a.width >= 2 * b.width - 1e-9) mark('hand');
        if (Math.abs(speedOf(a) - speedOf(b)) > 0.2) mark('medium');
      }
  }, [s.runs, s.active, props.id, props.tasks]);

  const last = s.runs.length ? s.runs[s.runs.length - 1] : null;
  /** what the stopwatch shows: the running clock, or where it stopped */
  const clock = last && !s.active && s.t > 0 ? Math.min(s.t, L / speedOf(last)) : Math.max(0, s.t);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const sceneH = s.graph ? h * 0.42 : h;
    const left = 46;
    const right = w - 46;
    const ppm = (right - left) / L;
    const X = (x: number) => left + x * ppm;
    const base = s.graph ? sceneH * 0.6 : sceneH * 0.55;

    // stopwatch, top left (the top-right corner belongs to the reset and fullscreen buttons)
    label(ctx, p, `שעון עצר: ${ltr(`${fmt(clock)} s`)}`, 14, 20, { color: p.ink, size: 14, weight: 700, align: 'left' });
    label(ctx, p, 'הילוך איטי', 14, 40, { color: p.ink3, size: 11, weight: 500, align: 'left' });

    // the ruler under the spring
    const rulerY = base + Math.min(46, sceneH * 0.28);
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X(0), rulerY);
    ctx.lineTo(X(L), rulerY);
    for (let k = 0; k <= L * 2; k++) {
      const x = X(k / 2);
      ctx.moveTo(x, rulerY);
      ctx.lineTo(x, rulerY - (k % 2 === 0 ? 8 : 4));
    }
    ctx.stroke();
    ctx.restore();
    for (let m = 0; m <= L; m++) label(ctx, p, `${m}`, X(m), rulerY + 11, { color: p.ink2, size: 11, weight: 500 }, false);
    label(ctx, p, 'm', X(L) + 16, rulerY + 11, { color: p.ink2, size: 11, weight: 500 }, false);

    // markers: a flag on a post; the passed ones are filled
    const vLast = last ? speedOf(last) : 1;
    MARKERS.forEach((m) => {
      const passed = !!last && (!s.active || m / vLast <= s.t);
      const x = X(m);
      const top = base - Math.min(sceneH * 0.45, 0.55 * ppm) - 6;
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, rulerY - 8);
      ctx.lineTo(x, top);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x + 12, top + 5);
      ctx.lineTo(x, top + 10);
      ctx.closePath();
      ctx.fillStyle = passed ? p.accent : p.paper;
      ctx.strokeStyle = p.accent;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // the spring: displacement of the active (or last) pulse
    const run = last;
    const yOf = (x: number) => {
      if (!run || !s.active) return 0;
      return pulseAt(x, s.t, run.amp, run.width, 0, speedOf(run));
    };
    const heavy = s.active && run ? run.heavy : s.heavy;
    const pts: [number, number][] = [];
    for (let i = 0; i <= 240; i++) {
      const x = (L * i) / 240;
      pts.push([X(x), base - yOf(x) * ppm]);
    }
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = heavy ? 6 : 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    if (!heavy) {
      // coil marks: a light spring
      ctx.strokeStyle = withAlpha(p.ink, 0.45);
      ctx.lineWidth = 1;
      for (let i = 0; i < pts.length; i += 4) {
        ctx.beginPath();
        ctx.moveTo(pts[i][0], pts[i][1] - 5);
        ctx.lineTo(pts[i][0], pts[i][1] + 5);
        ctx.stroke();
      }
    }
    ctx.restore();

    // the two hands; the left one shows the size it is set to while dragging
    const handY = base - yOf(0) * ppm;
    ctx.save();
    ctx.fillStyle = p.hand || p.ink2;
    ctx.beginPath();
    ctx.arc(X(0), handY, 9, 0, Math.PI * 2);
    ctx.arc(X(L), base, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (drag.current) {
      ctx.save();
      ctx.strokeStyle = p.accent;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(X(0) - 16, base - s.amp * ppm);
      ctx.lineTo(X(0) + 30, base - s.amp * ppm);
      ctx.stroke();
      ctx.restore();
    }
    label(ctx, p, 'היד שלכם', X(0) + 4, base + 22, { color: p.ink2, size: 11, weight: 600, align: 'left' });
    label(ctx, p, 'חבר', X(L) - 4, base + 22, { color: p.ink2, size: 11, weight: 600, align: 'right' });

    if (!s.graph) return;

    // the position–time graph
    const outer = { x: 0, y: sceneH + 4, w, h: h - sceneH - 4 };
    const tAxis = Math.max(T_AXIS, ...s.runs.map((r) => Math.ceil((MARKERS[MARKERS.length - 1] / speedOf(r) + 0.2) * 2) / 2));
    const plot: Plot = makePlot(insetBox(outer, { l: 58, r: 24, t: 14, b: 44 }), { min: 0, max: tAxis, label: 'הזמן t (s)' }, { min: 0, max: L, label: 'המקום x (m)' });
    drawAxes(ctx, plot, p);
    const { box } = plot;
    s.runs.forEach((_, i) => {
      const color = runColor(p, i);
      const pts2 = visibleReadings(s, i);
      if (pts2.length >= 2) {
        const f = speedFromReadings(pts2);
        const tA = Math.max(0, -f.x0 / f.v);
        const tB = Math.min(tAxis, (L - f.x0) / f.v);
        ctx.save();
        ctx.beginPath();
        ctx.rect(box.x, box.y, box.w, box.h);
        ctx.clip();
        ctx.strokeStyle = withAlpha(color, 0.8);
        ctx.lineWidth = 2;
        ctx.setLineDash(i === s.runs.length - 1 ? [] : [6, 4]);
        ctx.beginPath();
        ctx.moveTo(plot.px(tA), plot.py(f.x0 + f.v * tA));
        ctx.lineTo(plot.px(tB), plot.py(f.x0 + f.v * tB));
        ctx.stroke();
        ctx.restore();
        // the run's number at the top end of its line, inside the plot
        const ex = Math.min(plot.px(tB), box.x + box.w - 10);
        const ey = Math.max(plot.py(f.x0 + f.v * tB), box.y + 8);
        label(ctx, p, `${i + 1}`, ex + 9, ey + 2, { color, size: 12, weight: 700 }, false);
      }
      pts2.forEach(([t, x]) => marker(ctx, i, plot.px(t), plot.py(x), color));
    });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  const send = () => {
    cancelAnimationFrame(raf.current);
    setS((prev) => {
      const next = launch(prev);
      return motionAllowed() ? { ...next, playing: true } : next;
    });
    setLive(motionAllowed() ? 'הפולס נשלח.' : 'הפולס מוכן. לחצו על "צעד" כדי לקדם את השעון.');
  };
  const step = () => {
    setS((prev) => advance(prev.active ? prev : launch(prev), STEP));
  };
  const togglePlay = () => {
    if (!s.active) return send();
    if (!motionAllowed()) return step();
    setS({ ...s, playing: !s.playing });
    setLive(s.playing ? 'נעצר.' : 'ממשיך.');
  };

  const set = (patch: Partial<State>) => {
    const next = { ...s, ...patch };
    setS(next);
    setLive(`הפולס הבא: גובה ${Math.round(next.amp * 100)} סנטימטרים, רוחב ${Math.round(next.width * 100)} סנטימטרים, ${describeMedium(next)}.`);
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const rect = c.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const sceneH = s.graph ? v.h * 0.42 : v.h;
    const base = s.graph ? sceneH * 0.6 : sceneH * 0.55;
    const ppm = (v.w - 92) / L;
    if (phase === 'down') {
      if (sx < 46 + 60 && sy < sceneH && !s.active) {
        drag.current = { startAmp: s.amp };
        c.setPointerCapture(e.pointerId);
      }
      return;
    }
    if (!drag.current) return;
    if (phase === 'move') {
      setS((prev) => ({ ...prev, amp: cA((base - sy) / ppm) }));
      return;
    }
    drag.current = null;
    send();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp') set({ amp: cA(s.amp + 0.05) });
    else if (e.key === 'ArrowDown') set({ amp: cA(s.amp - 0.05) });
    else if (e.key === 'ArrowRight') set({ width: cW(s.width + 0.05) });
    else if (e.key === 'ArrowLeft') set({ width: cW(s.width - 0.05) });
    else if (e.key === 'PageUp') set({ tension: cT(s.tension + 1) });
    else if (e.key === 'PageDown') set({ tension: cT(s.tension - 1) });
    else if (e.key === ' ' || e.key === 'Enter') togglePlay();
    else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const lastReadings = last ? visibleReadings(s, s.runs.length - 1) : [];
  const fit = lastReadings.length >= 2 ? speedFromReadings(lastReadings) : null;
  const where = last && s.active && s.t >= 0 ? Math.min(L, speedOf(last) * s.t) : null;

  return (
    <SimShell
      fig={props.id}
      label={`קפיץ באורך ${L} מטרים עם דגלונים בכל מטר ושעון עצר. הפולס הבא: גובה ${Math.round(s.amp * 100)} סנטימטרים, ${describeMedium(s)}.${
        where !== null ? ` הפולס נמצא עכשיו ${fmt(where, 1)} מטרים מהיד, והשעון מראה ${fmt(s.t)} שניות.` : ''
      }${s.graph ? ` בגרף המקום־זמן ${s.runs.length} ניסויים${fit ? `; שיפוע הקו של האחרון ${fmt(fit.v, 1)} מטרים לשנייה` : ''}.` : ''}`}
      canvasRef={canvasRef}
      aspect={s.graph ? 1.05 : 2}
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
            <b class="q">t = {fmt(clock)} s</b>
          </span>
          {where !== null && (
            <span>
              מקום הפולס: <b class="q">x = {fmt(where, 1)} m</b>
            </span>
          )}
          <span>
            שיפוע הקו (ניסוי {s.runs.length || '–'}): <b class="q">{fit ? `${fmt(fit.v, 1)} m/s` : '?'}</b>
          </span>
          {s.runs.length > 0 && (
            <div style={{ flexBasis: '100%', width: '100%', overflowX: 'auto' }}>
              <table class="q" dir="ltr" style={{ fontSize: '0.85rem', borderCollapse: 'collapse' }} aria-label="טבלת הקריאות של שעון העצר">
                <thead>
                  <tr>
                    <th style={{ padding: '0 0.6em', textAlign: 'start' }}>x (m)</th>
                    {MARKERS.map((m) => (
                      <th key={m} style={{ padding: '0 0.6em' }}>
                        {m}
                      </th>
                    ))}
                    <th style={{ padding: '0 0.6em' }} dir="rtl">
                      הקו
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {s.runs.map((r, i) => {
                    const vis = visibleReadings(s, i);
                    const f = vis.length >= 2 ? speedFromReadings(vis) : null;
                    return (
                      <tr key={r.seed}>
                        <td style={{ padding: '0 0.6em' }} dir="rtl">
                          ניסוי {i + 1} ({SHAPES[i]}), t (s)
                        </td>
                        {MARKERS.map((m) => {
                          const hit = vis.find(([, x]) => x === m);
                          return (
                            <td key={m} style={{ padding: '0 0.6em' }}>
                              {hit ? fmt(hit[0]) : '·'}
                            </td>
                          );
                        })}
                        <td style={{ padding: '0 0.6em' }}>{f ? `${fmt(f.v, 1)} m/s` : '?'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p style={{ margin: '4px 0 0', fontSize: '0.8rem' }}>
                {s.runs.map((r, i) => (
                  <span key={r.seed} style={{ marginInlineEnd: '1em' }}>
                    ניסוי {i + 1}: {bidi(describeMedium(r))}, גובה <bdi dir="ltr">{Math.round(r.amp * 100)} cm</bdi>, רוחב <bdi dir="ltr">{Math.round(r.width * 100)} cm</bdi>
                  </span>
                ))}
              </p>
            </div>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="שליחה">
            <Toggle label={s.active ? (s.playing ? 'עצירה' : 'המשך') : 'שליחת פולס'} on={s.playing} onChange={togglePlay} />
            <button type="button" class="toggle" onClick={step}>
              צעד של <bdi dir="ltr">0.1 s</bdi>
            </button>
            <button
              type="button"
              class="toggle"
              onClick={() => {
                cancelAnimationFrame(raf.current);
                setS({ ...s, runs: [], active: false, playing: false, t: 0 });
                setLive('הגרף והטבלה נוקו.');
              }}
            >
              ניקוי הגרף
            </button>
          </div>
          <Slider label="גובה הפולס (כמה היד זזה)" min={0.1} max={0.5} step={0.05} value={s.amp} format={(v) => `${Math.round(v * 100)} cm`} onChange={(v) => set({ amp: cA(v) })} />
          <Slider label="רוחב הפולס (יד מהירה: פולס צר)" min={0.15} max={0.6} step={0.05} value={s.width} format={(v) => `${Math.round(v * 100)} cm`} onChange={(v) => set({ width: cW(v) })} />
          <Slider label="כמה חזק מותחים" min={2} max={16} step={1} value={s.tension} format={(v) => `${v} N`} onChange={(v) => set({ tension: cT(v) })} />
          <div class="group" role="group" aria-label="התווך">
            <Toggle label="חבל כבד במקום הקפיץ" on={s.heavy} onChange={(v) => set({ heavy: v })} />
            <Toggle label="גרף מקום־זמן" on={s.graph} onChange={(v) => setS({ ...s, graph: v })} />
          </div>
          <p class="hint">
            גררו את היד השמאלית למעלה ושחררו כדי לשלוח פולס. במקלדת: חץ למעלה ולמטה משנים את הגובה, חץ ימינה ושמאלה את הרוחב, PageUp ו־PageDown את המתיחות, רווח או Enter שולחים ועוצרים. כשהתנועה מופחתת, הכפתור "צעד" מקדם את השעון.
          </p>
        </>
      }
    />
  );
}
