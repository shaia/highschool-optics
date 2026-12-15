/**
 * The same note in air and in water (lesson 2.5). A loudspeaker on the left sends a sound of frequency f
 * along a strip of medium. Darker bands are compressions (air or water pushed together), lighter bands
 * rarefactions; a thin dark line marks the middle of every compression, so the picture does not rely on
 * colour. Two layouts:
 *
 * `boundary`: the sound runs 1.5 m through air and then enters water. The compressions arrive at the
 *   boundary at the rate the speaker sets and leave it at the same rate: f does not change, v jumps from
 *   340 to 1500 m/s, and so λ = v/f grows about 4.4 times.
 * `parallel`: two strips, air above and water below, fed by the same speaker: the same f, two wavelengths.
 *
 * Two probes, one in each medium, count the compressions that pass them since the start; the counts stay
 * equal. Sound at hundreds of hertz cannot be animated in real time, so the clock runs slowed down (one
 * period takes about a second and a quarter); the readouts give the true time in milliseconds. Play/pause
 * and a step button (⅛ of a period); with reduced motion only the step button moves it. ↑/↓ change f.
 *
 * Physics from physics/periodic-wave (pressureAt, compressionsAt, compressionsPassed) and
 * physics/wave-basics (SOUND, wavelength, period).
 * Steps drive it with { f, layout, play, t }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { compressionsAt, compressionsPassed, pressureAt, type Layer } from '~/physics/periodic-wave';
import { SOUND, period, wavelength } from '~/physics/wave-basics';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

type Layout = 'boundary' | 'parallel';

/** strip length [m] and where air ends in the boundary layout */
const LEN = 6;
const XB = 1.5;
const F_MIN = 400;
const F_MAX = 2000;
/** periods per real second while playing */
const RATE = 0.8;

const AIR: Layer[] = [{ from: 0, to: LEN, v: SOUND.air }];
const WATER: Layer[] = [{ from: 0, to: LEN, v: SOUND.water }];
const CROSS: Layer[] = [
  { from: 0, to: XB, v: SOUND.air },
  { from: XB, to: LEN, v: SOUND.water },
];

const TASK_LABEL: Record<string, string> = {
  count: 'הפעילו את הצליל עד שכל אחד מהמונים מגיע ל־5 לפחות. במה שני המונים שווים?',
  double: 'הכפילו את התדירות. מה קרה לאורך הגל באוויר ובמים?',
  parallel: 'עברו לתצוגה של שני פסים זה מעל זה, והשוו את אורכי הגל.',
};

interface State {
  f: number;
  layout: Layout;
  /** true time since the speaker started [s] */
  t: number;
  playing: boolean;
}

export interface WaveMediaStripProps {
  id: string;
  f?: number;
  layout?: Layout;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const initial = (p: WaveMediaStripProps): State => ({ f: clamp(p.f ?? 1000, F_MIN, F_MAX), layout: p.layout ?? 'boundary', t: 0, playing: false });
const m2 = (x: number) => x.toFixed(2);

export default function WaveMediaStrip(props: WaveMediaStripProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const start = useRef(initial(props));
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  const lamAir = wavelength(SOUND.air, s.f);
  const lamWater = wavelength(SOUND.water, s.f);
  const T = period(s.f);
  // the two probes: one in air, one in water
  const probes =
    s.layout === 'boundary'
      ? [
          { x: 0.75, layers: CROSS, he: 'באוויר' },
          { x: 3.9, layers: CROSS, he: 'במים' },
        ]
      : [
          { x: 3, layers: AIR, he: 'באוויר' },
          { x: 3, layers: WATER, he: 'במים' },
        ];
  const counts = probes.map((pr) => compressionsPassed(pr.x, 0, s.t, s.f, pr.layers));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => ({
          f: typeof st.f === 'number' ? clamp(st.f, F_MIN, F_MAX) : prev.f,
          layout: st.layout === 'parallel' || st.layout === 'boundary' ? st.layout : prev.layout,
          t: typeof st.t === 'number' ? st.t : 0,
          playing: st.play === true && motionAllowed(),
        })),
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
      setS((prev) => (prev.playing ? { ...prev, t: prev.t + (dt * RATE) / prev.f } : prev));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (counts.every((c) => c >= 5)) mark('count');
    if (s.f >= 2 * start.current.f - 1e-6 || s.f <= start.current.f / 2 + 1e-6) mark('double');
    if (s.layout === 'parallel' && start.current.layout === 'boundary') mark('parallel');
  }, [s, counts, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */
  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const left = 64;
    const right = w - 18;
    const px = (x: number) => left + ((right - left) * x) / LEN;

    /** one strip from y0 to y1 (px) carrying the sound through `layers` */
    const strip = (y0: number, y1: number, layers: Layer[]) => {
      for (const Ly of layers) {
        ctx.fillStyle = Ly.v === SOUND.water ? p.water : p.paper2;
        ctx.fillRect(px(Ly.from), y0, px(Ly.to) - px(Ly.from), y1 - y0);
      }
      // the shading: dark where the pressure is high
      for (let sx = left; sx < right; sx += 2) {
        const x = ((sx + 1 - left) / (right - left)) * LEN;
        const pr = pressureAt(x, s.t, s.f, layers);
        ctx.fillStyle = withAlpha(p.ink, 0.42 * ((pr + 1) / 2) ** 1.5);
        ctx.fillRect(sx, y0, 2, y1 - y0);
      }
      // the middle of every compression: a thin line
      const xs = compressionsAt(s.t, s.f, layers);
      ctx.save();
      ctx.strokeStyle = withAlpha(p.ink, 0.8);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const x of xs) {
        ctx.moveTo(px(x), y0 + 2);
        ctx.lineTo(px(x), y1 - 2);
      }
      ctx.stroke();
      ctx.strokeStyle = p.ink3;
      ctx.lineWidth = 1;
      ctx.strokeRect(left, y0, right - left, y1 - y0);
      ctx.restore();
      // one wavelength in every layer, between the first two compressions inside it
      for (const Ly of layers) {
        const inside = xs.filter((x) => x > Ly.from + 0.02 && x < Ly.to - 0.02);
        if (inside.length < 2) continue;
        const [a, b] = [px(inside[0]), px(inside[1])];
        const yb = y1 + 11;
        arrow(ctx, (a + b) / 2, yb, a, yb, { color: p.ink, width: 1.4, head: 7 });
        arrow(ctx, (a + b) / 2, yb, b, yb, { color: p.ink, width: 1.4, head: 7 });
        label(ctx, p, `λ = ${m2(wavelength(Ly.v, s.f))} m`, Math.max(a, left + 40), yb + 13, { color: p.ink, size: 11, weight: 700, align: 'left' }, false);
      }
    };

    /** the medium's name and speed, at the top left of its stretch */
    const tag = (x: number, y: number, he: string, v: number) =>
      label(ctx, p, `${he}, ${ltr(`v = ${v} m/s`)}`, px(x) + 6, y, { color: p.ink, size: 12, weight: 700, align: 'left' }, false);

    /** a probe: a ring on the strip's edge and its count of compressions */
    const probe = (x: number, yEdge: number, n: number, below: boolean) => {
      const sx = px(x);
      ctx.save();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sx, yEdge, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, `${ltr(`${n}`)} דחיסות`, sx, yEdge + (below ? 48 : -14), { color: p.accent, size: 12, weight: 700 });
    };

    /** the loudspeaker at the left end of a strip */
    const speaker = (yc: number, hh: number) => {
      ctx.save();
      ctx.fillStyle = p.ink2;
      ctx.beginPath();
      ctx.moveTo(left - 4, yc - hh * 0.42);
      ctx.lineTo(left - 18, yc - hh * 0.2);
      ctx.lineTo(left - 30, yc - hh * 0.2);
      ctx.lineTo(left - 30, yc + hh * 0.2);
      ctx.lineTo(left - 18, yc + hh * 0.2);
      ctx.lineTo(left - 4, yc + hh * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    if (s.layout === 'boundary') {
      const y0 = 64;
      const y1 = h - 92;
      strip(y0, y1, CROSS);
      speaker((y0 + y1) / 2, y1 - y0);
      label(ctx, p, 'רמקול', left - 17, y1 + 14, { color: p.ink2, size: 11 });
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(px(XB), y0 - 8);
      ctx.lineTo(px(XB), y1 + 4);
      ctx.stroke();
      ctx.restore();
      tag(0, y0 - 16, 'אוויר', SOUND.air);
      tag(XB, y0 - 16, 'מים', SOUND.water);
      probes.forEach((pr, i) => probe(pr.x, y1, counts[i], true));
    } else {
      const gap = 60;
      const y0 = 44;
      const hh = (h - y0 - 58 - gap) / 2;
      strip(y0, y0 + hh, AIR);
      strip(y0 + hh + gap, y0 + 2 * hh + gap, WATER);
      speaker(y0 + hh / 2, hh);
      speaker(y0 + hh + gap + hh / 2, hh);
      tag(0, y0 - 14, 'אוויר', SOUND.air);
      tag(0, y0 + hh + gap - 14, 'מים', SOUND.water);
      probe(probes[0].x, y0, counts[0], false);
      probe(probes[1].x, y0 + hh + gap, counts[1], false);
    }

    // metre ticks along the bottom
    for (let m = 0; m <= LEN; m++) {
      const sx = px(m);
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.beginPath();
      ctx.moveTo(sx, h - 26);
      ctx.lineTo(sx, h - 20);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, `${m} m`, sx, h - 10, { color: p.ink3, size: 11, weight: 500 }, false);
    }
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  const setF = (f: number) => {
    const next = { ...s, f: Math.round(f / 10) * 10, t: 0 };
    setS(next);
    setLive(`התדירות ${next.f} הרץ. אורך הגל באוויר ${m2(wavelength(SOUND.air, next.f))} מטר, ובמים ${m2(wavelength(SOUND.water, next.f))} מטר.`);
  };

  const play = () => {
    if (s.playing) {
      setS({ ...s, playing: false });
      setLive('הצליל נעצר.');
      return;
    }
    if (!motionAllowed()) {
      setLive('התנועה כבויה בהגדרות. השתמשו בכפתור "צעד".');
      return;
    }
    setS({ ...s, playing: true });
    setLive('הצליל מתקדם, בהילוך איטי מאוד.');
  };

  const step = () => {
    setS({ ...s, t: s.t + T / 8, playing: false });
    setLive('הזמן התקדם בשמינית מחזור.');
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') setF(clamp(s.f + (e.shiftKey ? 100 : 10), F_MIN, F_MAX));
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') setF(clamp(s.f - (e.shiftKey ? 100 : 10), F_MIN, F_MAX));
    else if (e.key === ' ') play();
    else if (e.key === '.') step();
    else return;
    e.preventDefault();
  };

  const where = s.layout === 'boundary' ? 'עובר מטר וחצי באוויר ואז נכנס למים' : 'עובר באוויר בפס העליון ובמים בפס התחתון';
  return (
    <SimShell
      fig={props.id}
      label={`רמקול שולח צליל בתדירות ${s.f} הרץ. הצליל ${where}. הפסים הכהים הם דחיסות. באוויר המרחק בין דחיסות שכנות, אורך הגל, ${m2(lamAir)} מטר, ובמים ${m2(lamWater)} מטר. בשתי נקודות, אחת באוויר ואחת במים, עברו עד עכשיו ${counts[0]} ו־${counts[1]} דחיסות.`}
      canvasRef={canvasRef}
      aspect={2.1}
      live={live}
      tasks={tasks}
      onKeyDown={onKey}
      onReset={() => {
        cancelAnimationFrame(raf.current);
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            תדירות באוויר ובמים: <b class="q"><bdi dir="ltr">f = {s.f} Hz</bdi></b>
          </span>
          <span>
            זמן מחזור: <b class="q"><bdi dir="ltr">T = {m2(T * 1000)} ms</bdi></b>
          </span>
          <span>
            באוויר: <b class="q"><bdi dir="ltr">λ = {m2(lamAir)} m</bdi></b>
          </span>
          <span>
            במים: <b class="q"><bdi dir="ltr">λ = {m2(lamWater)} m</bdi></b>
          </span>
          <span>
            היחס: <b class="q"><bdi dir="ltr">{m2(lamWater / lamAir)}</bdi></b>
          </span>
          <span>
            הזמן מאז שהרמקול התחיל: <b class="q"><bdi dir="ltr">t = {m2(s.t * 1000)} ms</bdi></b>
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="הזמן">
            <Toggle label={s.playing ? 'עצירה' : 'הפעלה'} on={s.playing} onChange={play} />
            <button type="button" class="toggle" onClick={step}>
              צעד (⅛ מחזור)
            </button>
          </div>
          <Slider label="תדירות הצליל" min={F_MIN} max={F_MAX} step={10} value={s.f} format={(f) => `${f} Hz`} onChange={setF} />
          <div class="group" role="group" aria-label="תצוגה">
            <Toggle label="מעבר מאוויר למים" on={s.layout === 'boundary'} onChange={() => setS({ ...s, layout: 'boundary', t: 0 })} />
            <Toggle label="שני פסים זה מעל זה" on={s.layout === 'parallel'} onChange={() => setS({ ...s, layout: 'parallel', t: 0 })} />
          </div>
          <p class="hint">
            ההנפשה איטית מאוד: מחזור אחד נמשך בה יותר משנייה, ובמציאות רק {m2(T * 1000)} אלפיות שנייה. במקלדת: חצים משנים את התדירות, רווח מפעיל ועוצר, ונקודה מקדמת שמינית מחזור.
          </p>
        </>
      }
    />
  );
}
