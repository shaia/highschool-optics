/**
 * A race of light pulses along 3-metre lanes of vacuum, water, glass, diamond and one "unknown"
 * material whose index the student sets. Each pulse moves at v = c/n, so the lanes turn the
 * definition of the refractive index into distances: the index is how many times longer light takes.
 * Built for lesson 3.1. Time runs in nanoseconds; a still setting (or reduced motion) skips the
 * animation and lets the time slider do the work.
 *
 * Steps drive it with { t } (ns), { unknown } (n of the last lane) and { play }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { speedIn } from '~/physics/refraction';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo } from './core/canvas';
import { withAlpha } from './core/ink';
import { indexTint } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const LANE_M = 3;
/** the race ends when the slowest possible lane (n = 2.5) has arrived: 25 ns */
const T_MAX = 25;
/** simulated nanoseconds per real second */
const NS_PER_S = 3;

const FIXED = [
  { he: 'ריק', n: 1.0 },
  { he: 'מים', n: 1.33 },
  { he: 'זכוכית', n: 1.5 },
  { he: 'יהלום', n: 2.42 },
] as const;

const TASK_LABEL: Record<string, string> = {
  run: 'הריצו את המרוץ עד הסוף.',
  'half-speed': 'קבעו לחומר הלא ידוע מקדם שבירה שבו האור נע בדיוק בחצי ממהירותו בריק.',
};

interface State {
  t: number;
  unknown: number;
  playing: boolean;
}

export interface LightRaceProps {
  id: string;
  unknown?: number;
  tasks?: string[];
}

const initial = (p: LightRaceProps): State => ({ t: 0, unknown: p.unknown ?? 1.8, playing: false });
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0+$/, '');

export default function LightRace(props: LightRaceProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));
  const lanes = [...FIXED, { he: 'חומר לא ידוע', n: s.unknown }];

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => ({
          t: typeof st.t === 'number' ? st.t : prev.t,
          unknown: typeof st.unknown === 'number' ? st.unknown : prev.unknown,
          playing: st.play === true,
        })),
      ),
    [props.id],
  );

  // the clock: real frames advance simulated time while playing
  useEffect(() => {
    if (!s.playing) return;
    if (!motionAllowed()) {
      setS((prev) => ({ ...prev, t: T_MAX, playing: false }));
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setS((prev) => {
        const t = Math.min(T_MAX, prev.t + dt * NS_PER_S);
        return { ...prev, t, playing: t < T_MAX };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    if (has('run') && s.t >= T_MAX - 1e-6) markTask(`${props.id}:run`);
    if (has('half-speed') && Math.abs(s.unknown - 2) < 1e-6) markTask(`${props.id}:half-speed`);
  }, [s, props.id, props.tasks]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const left = 92;
    const right = w - 70;
    // lanes start below the reset and fullscreen buttons, which sit in the top-right corner
    const top = 40;
    const laneH = (h - top - 30) / lanes.length;
    const px = (m: number) => left + ((right - left) * m) / LANE_M;
    // metre ticks
    for (let m = 0; m <= LANE_M; m++) {
      label(ctx, p, `${m} m`, px(m), h - 14, { color: p.ink3, size: 11, weight: 500 }, false);
      ctx.save();
      ctx.strokeStyle = p.rule;
      ctx.beginPath();
      ctx.moveTo(px(m), top);
      ctx.lineTo(px(m), h - 26);
      ctx.stroke();
      ctx.restore();
    }
    lanes.forEach((lane, i) => {
      const y0 = top + i * laneH;
      const yc = y0 + laneH / 2;
      ctx.fillStyle = indexTint(p.glassFill, lane.n);
      ctx.fillRect(left, y0 + 6, right - left, laneH - 12);
      label(ctx, p, lane.he, left / 2, yc - 8, { color: p.ink, size: 13 });
      label(ctx, p, `n = ${lane.n.toFixed(2)}`, left / 2, yc + 9, { color: p.ink2, size: 11, weight: 500 }, false);
      const v = speedIn(lane.n);
      const d = Math.min(LANE_M, v * s.t * 1e-9);
      const x = px(d);
      // the pulse: a bright head with a short fading tail
      const grad = ctx.createLinearGradient(x - 40, 0, x, 0);
      grad.addColorStop(0, withAlpha(p.ray, 0));
      grad.addColorStop(1, withAlpha(p.ray, 0.9));
      ctx.fillStyle = grad;
      ctx.fillRect(Math.max(left, x - 40), yc - 4, Math.min(40, x - left), 8);
      ctx.fillStyle = p.ray;
      ctx.beginPath();
      ctx.arc(x, yc, 6, 0, Math.PI * 2);
      ctx.fill();
      const arrival = (LANE_M / v) * 1e9;
      if (d >= LANE_M - 1e-9) label(ctx, p, `${fmt(arrival)} ns`, right + 34, yc, { color: p.accent, size: 12, weight: 700 }, false);
    });
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  const v = speedIn(s.unknown);
  return (
    <SimShell
      fig={props.id}
      label={`מרוץ של פולסי אור לאורך מסלולים של שלושה מטרים בריק, במים, בזכוכית, ביהלום ובחומר שמקדם השבירה שלו ${s.unknown.toFixed(2)}. בזמן ${fmt(s.t)} ננו־שניות האור בריק עבר ${fmt(Math.min(3, 0.3 * s.t), 2)} מטרים.`}
      canvasRef={canvasRef}
      aspect={1.35}
      live={live}
      tasks={tasks}
      onReset={() => {
        cancelAnimationFrame(raf.current);
        setS(initial(props));
        setLive('המרוץ אופס.');
      }}
      readout={
        <>
          <span>
            <b class="q">t = {fmt(s.t)} ns</b>
          </span>
          <span>
            בחומר הלא ידוע: <b class="q">v = {fmt(v / 1e8, 2)}·10⁸ m/s</b>
          </span>
          <span>
            <b class="q">c / v = {fmt(3e8 / v, 2)}</b>
          </span>
        </>
      }
      controls={
        <>
          <Toggle
            label={s.playing ? 'עצירה' : s.t >= T_MAX ? 'מההתחלה' : 'הזנקה'}
            on={s.playing}
            onChange={() => {
              if (s.playing) setS({ ...s, playing: false });
              else setS({ ...s, t: s.t >= T_MAX ? 0 : s.t, playing: true });
              setLive(s.playing ? 'המרוץ נעצר.' : 'המרוץ התחיל.');
            }}
          />
          <Slider
            label="הזמן"
            min={0}
            max={T_MAX}
            step={0.5}
            value={s.t}
            format={(t) => `${fmt(t)} ns`}
            onChange={(t) => setS({ ...s, t, playing: false })}
          />
          <Slider
            label="מקדם השבירה של החומר הלא ידוע"
            min={1}
            max={2.5}
            step={0.05}
            value={s.unknown}
            format={(n) => n.toFixed(2)}
            onChange={(n) => {
              setS({ ...s, unknown: Math.round(n * 100) / 100 });
              setLive(`מקדם השבירה ${n.toFixed(2)}, מהירות האור ${fmt(speedIn(n) / 1e8, 2)} כפול עשר בחזקת שמונה מטר לשנייה.`);
            }}
          />
        </>
      }
    />
  );
}
