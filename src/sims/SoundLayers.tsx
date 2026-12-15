/**
 * Sound as a longitudinal wave (lesson 2.3). A speaker on the left and a row of layers of the medium,
 * drawn as columns of dots, stretching 3.4 m to an ear on the right. A push of the speaker (a clap) squeezes
 * the layers in front of it: the compression, followed by a rarefaction, moves out along the row while every
 * layer only moves forward a little and comes back. A humming speaker sends compression after compression.
 * The marked layer (ringed, with its rest place dashed) shows that the medium itself does not travel.
 *
 * The medium can be air, water, wood, steel or nothing at all (a vacuum: no layers, no sound). In `jar` mode
 * the speaker sits inside a glass jar that ends at x = 1.9 m; pumping the air out (`air` from 1 to 0) leaves
 * fewer molecules to pass the push on, and with no air the ear outside hears nothing, while the light from the
 * speaker still reaches the eye. `loud` scales the push: a louder push moves the layers further, not faster.
 *
 * The motion of the layers is drawn hugely enlarged. Time is in milliseconds and runs 500 times slower than
 * real time; with reduced motion, play jumps to a still frame and the step button and the time slider move on.
 * Physics from physics/sound (clapShift, humShift, densityRatio, soundSpeedIn) and physics/kinematics (time).
 *
 * Steps drive it with { medium, mode, jar, air, loud, t, play }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { time } from '~/physics/kinematics';
import { clapShift, densityRatio, humShift, MEDIUM_HE, soundSpeedIn, type SoundMedium } from '~/physics/sound';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo } from './core/canvas';
import { withAlpha } from './core/ink';
import { eyeGlyph, ray } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label, ltr } from './core/text';

const TASK_LABEL: Record<string, string> = {
  follow: 'שלחו דחיפה אחת באוויר ועקבו אחרי השכבה המסומנת. לאן היא הגיעה בסוף?',
  loud: 'הגבירו את הדחיפה לפחות פי 2 ושלחו אותה שוב. האם היא הגיעה לאוזן מהר יותר?',
  steel: 'שלחו דחיפה בפלדה. פי כמה מהר יותר היא מגיעה לאוזן?',
  vacuum: 'בחרו ריק ושלחו דחיפה. מה מגיע לאוזן?',
  pump: 'שאבו את האוויר מהצנצנת עד הסוף. מה עוד מגיע מהרמקול אל העין?',
};

/** length of the row [m], number of layers, dots per layer */
const L = 3.4;
const NL = 40;
const DX = L / NL;
const DOTS = 6;
/** the jar's right wall [m] */
const WALL = 1.9;
/** display amplitude of a normal push [m] (hugely enlarged), half-width of a clap [m], period of a hum [s] */
const A0 = 0.03;
const W = 0.16;
const T_HUM = 0.0025;
/** simulated milliseconds per real second: 500 times slower than real */
const MS_PER_S = 2;

const MEDIA: SoundMedium[] = ['air', 'water', 'wood', 'steel', 'vacuum'];
type Mode = 'clap' | 'hum';

interface State {
  medium: SoundMedium;
  mode: Mode;
  jar: boolean;
  /** fraction of the air left in the jar, 0–1 */
  air: number;
  /** strength of the push, 1–3 */
  loud: number;
  /** time since the speaker started [ms] */
  t: number;
  playing: boolean;
  /** index of the marked layer */
  mark: number;
}

export interface SoundLayersProps {
  id: string;
  medium?: SoundMedium;
  mode?: Mode;
  jar?: boolean;
  air?: number;
  loud?: number;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const isMedium = (m: unknown): m is SoundMedium => typeof m === 'string' && (MEDIA as string[]).includes(m);
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0+$/, '');

const initial = (p: SoundLayersProps): State => ({
  medium: p.medium ?? 'air',
  mode: p.mode ?? 'clap',
  jar: p.jar ?? false,
  air: clamp(p.air ?? 1, 0, 1),
  loud: clamp(p.loud ?? 1, 1, 3),
  t: 0,
  playing: false,
  mark: 20,
});

/** the medium the layers are made of: in the jar it is always air */
const mediumOf = (s: State): SoundMedium => (s.jar ? 'air' : s.medium);
/** speed in the row [m/s], or null in a vacuum (no medium, or a jar pumped empty) */
const speedOf = (s: State) => soundSpeedIn(mediumOf(s));
/** how long a run lasts [ms]: a clap until it has left the row, a hum until the front reached the ear and beyond */
function tEnd(s: State): number {
  const v = speedOf(s) ?? soundSpeedIn('air')!;
  return s.mode === 'clap' ? time(L + 4 * W, v) * 1000 : time(2 * L, v) * 1000;
}

/** displacement [m] of the layer at rest position x, at time t [ms] */
function shiftAt(s: State, x: number, tMs: number): number {
  const v = speedOf(s);
  if (v === null) return 0;
  const A = A0 * s.loud;
  const t = tMs / 1000;
  const base = s.mode === 'clap' ? clapShift(x, t, v, A, W) : humShift(x, t, v, A, T_HUM);
  if (!s.jar) return base;
  // inside the jar the push is passed on by whatever air is left; outside the glass, by the room's air
  if (x <= WALL) return s.air > 0 ? base : 0;
  return base * s.air;
}

/** dot heights in a column (0–1) and a fixed sideways jitter, so a gas does not look like a lattice */
const DOT_Y = Array.from({ length: DOTS }, (_, k) => (k + 0.5) / DOTS);
const jitter = (i: number, k: number) => {
  const r = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return (r - Math.floor(r) - 0.5) * 0.5;
};
/** which dots stay when part of the air is pumped out: a fixed order per column */
const keepRank = (i: number, k: number) => {
  const r = Math.sin(i * 3.7 + k * 9.1) * 9631.7;
  return r - Math.floor(r);
};

export default function SoundLayers(props: SoundLayersProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const raf = useRef(0);
  const maxShift = useRef(0);
  const ran = useRef(new Set<string>());
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        maxShift.current = 0;
        setS((prev) => ({
          ...prev,
          medium: isMedium(st.medium) ? st.medium : prev.medium,
          mode: st.mode === 'clap' || st.mode === 'hum' ? st.mode : prev.mode,
          jar: typeof st.jar === 'boolean' ? st.jar : prev.jar,
          air: typeof st.air === 'number' ? clamp(st.air, 0, 1) : prev.air,
          loud: typeof st.loud === 'number' ? clamp(st.loud, 1, 3) : prev.loud,
          t: typeof st.t === 'number' ? Math.max(0, st.t) : 0,
          playing: st.play === true,
        }));
      }),
    [props.id],
  );

  // the clock: real frames advance simulated time while playing
  useEffect(() => {
    if (!s.playing) return;
    if (!motionAllowed()) {
      // a still frame: the moment the push has reached the ear (a clap) or the hum has filled the row
      setS((prev) => {
        const v = speedOf(prev) ?? soundSpeedIn('air')!;
        const still = prev.mode === 'clap' ? time(L - 0.3, v) * 1000 + time(2 * W, v) * 1000 : tEnd(prev);
        return { ...prev, t: still, playing: false };
      });
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setS((prev) => {
        const end = tEnd(prev);
        let t = prev.t + dt * MS_PER_S;
        if (prev.mode === 'clap') return { ...prev, t: Math.min(end, t), playing: t < end };
        // a hum goes on: once the front has left the row, step back whole periods (the picture is the same)
        const period = T_HUM * 1000;
        if (t > end) t -= Math.ceil((t - end) / period) * period;
        return { ...prev, t };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  const v = speedOf(s);
  const silent = v === null || (s.jar && s.air === 0);
  const end = tEnd(s);
  const markX = (s.mark + 0.5) * DX;
  const markShift = shiftAt(s, markX, s.t);
  maxShift.current = Math.max(maxShift.current, Math.abs(markShift));
  const earShift = shiftAt(s, L - DX / 2, s.t);
  const arrival = v === null ? null : time(L, v) * 1000;

  // tasks
  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (s.mode === 'clap' && s.t >= end - 1e-9) {
      const key = `${mediumOf(s)}${s.jar ? `-jar${s.air}` : ''}-${s.loud >= 2 ? 'loud' : 'soft'}`;
      ran.current.add(key);
      if (mediumOf(s) === 'air' && !s.jar) mark('follow');
      if (s.loud >= 2 && !s.jar && v !== null) mark('loud');
      if (mediumOf(s) === 'steel') mark('steel');
    }
    if (s.t > 0 && s.medium === 'vacuum' && !s.jar) mark('vacuum');
    if (s.jar && s.air <= 0.001) mark('pump');
  }, [s, end, v, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */
  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const x0 = 78;
    const x1 = w - 64;
    const px = (m: number) => x0 + ((x1 - x0) * m) / L;
    const rowTop = h * 0.34;
    const rowBot = h * 0.64;
    const stripTop = h * 0.69;
    const stripBot = h * 0.75;
    const scale = (x1 - x0) / L;
    const med = mediumOf(s);

    // the medium's region
    const fill: Record<SoundMedium, string> = {
      air: 'transparent',
      water: withAlpha(p.water, 0.55),
      wood: withAlpha(p.hand || p.ink3, 0.12),
      steel: withAlpha(p.ink3, 0.22),
      vacuum: 'transparent',
    };
    if (fill[med] !== 'transparent') {
      ctx.fillStyle = fill[med];
      ctx.fillRect(x0 - 6, rowTop - 10, x1 - x0 + 12, rowBot - rowTop + 20);
    }

    // the jar: a glass wall around the speaker and the first part of the row
    if (s.jar) {
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const jl = 8;
      const jr = px(WALL);
      const jt = rowTop - 26;
      const jb = rowBot + 18;
      ctx.moveTo(jl, jb);
      ctx.lineTo(jl, jt + 16);
      ctx.quadraticCurveTo(jl, jt, jl + 16, jt);
      ctx.lineTo(jr - 16, jt);
      ctx.quadraticCurveTo(jr, jt, jr, jt + 16);
      ctx.lineTo(jr, jb);
      ctx.stroke();
      ctx.fillStyle = p.ink3;
      ctx.fillRect(jl - 4, jb, jr - jl + 8, 5);
      // the pump hose, at the bottom left
      ctx.strokeStyle = p.ink3;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(jl + 30, jb + 5);
      ctx.lineTo(jl + 30, jb + 22);
      ctx.lineTo(jl + 70, jb + 22);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'צנצנת זכוכית', (jl + jr) / 2, jt - 12, { color: p.ink2, size: 12 });
      label(ctx, p, 'אל המשאבה', jl + 108, jb + 22, { color: p.ink3, size: 11, weight: 500 });
    }

    // the layers: columns of dots at x + ξ
    const solid = med === 'wood' || med === 'steel';
    if (v !== null) {
      for (let i = 0; i < NL; i++) {
        const xr = (i + 0.5) * DX;
        const inJar = s.jar && xr <= WALL;
        const xi = px(xr) + shiftAt(s, xr, s.t) * scale;
        const marked = i === s.mark;
        for (let k = 0; k < DOTS; k++) {
          if (inJar && keepRank(i, k) >= s.air) continue;
          const jx = solid ? 0 : jitter(i, k) * DX * scale;
          const y = rowTop + (rowBot - rowTop) * DOT_Y[k];
          ctx.beginPath();
          ctx.arc(xi + jx, y, marked ? 4.2 : 3.2, 0, Math.PI * 2);
          ctx.fillStyle = marked ? p.accent : p.ink2;
          ctx.fill();
        }
        if (solid) {
          ctx.save();
          ctx.strokeStyle = withAlpha(p.ink2, 0.35);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(xi, rowTop + (rowBot - rowTop) * DOT_Y[0]);
          ctx.lineTo(xi, rowTop + (rowBot - rowTop) * DOT_Y[DOTS - 1]);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // the marked layer: its rest place (dashed) and a ring around it
    {
      const xr = px(markX);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(xr, rowTop - 14);
      ctx.lineTo(xr, rowBot + 8);
      ctx.stroke();
      ctx.restore();
      if (v !== null && !(s.jar && markX <= WALL && s.air === 0)) {
        const xm = xr + markShift * scale;
        ctx.save();
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 2;
        ctx.strokeRect(xm - 8, rowTop - 8, 16, rowBot - rowTop + 16);
        ctx.restore();
      }
      label(ctx, p, 'השכבה המסומנת', xr, s.jar ? rowTop - 40 : rowTop - 26, { color: p.accent, size: 12, weight: 700 });
    }

    // the density strip: dark where the layers are squeezed, light where they are spread
    if (v !== null) {
      const n = 160;
      let best = { x: 0, r: 1 };
      let worst = { x: 0, r: 1 };
      ctx.fillStyle = withAlpha(p.ink3, 0.25);
      ctx.fillRect(x0, stripTop, x1 - x0, stripBot - stripTop);
      for (let j = 0; j < n; j++) {
        const xr = ((j + 0.5) * L) / n;
        if (s.jar && xr <= WALL && s.air === 0) continue;
        const r = densityRatio((x) => shiftAt(s, x, s.t), xr);
        if (r > best.r) best = { x: xr, r };
        if (r < worst.r) worst = { x: xr, r };
        const a = clamp((r - 1) * 1.6, -1, 1);
        ctx.fillStyle = a > 0 ? withAlpha(p.ink, 0.85 * a) : withAlpha(p.paper, -0.95 * a);
        ctx.fillRect(px((j * L) / n), stripTop, (x1 - x0) / n + 0.6, stripBot - stripTop);
      }
      if (best.r > 1.06) label(ctx, p, 'דחיסה', px(best.x), stripBot + 13, { color: p.ink, size: 12, weight: 700 });
      if (worst.r < 0.94 && Math.abs(px(worst.x) - px(best.x)) > 44) label(ctx, p, 'מיהול', px(worst.x), stripBot + 13, { color: p.ink2, size: 12, weight: 700 });
    }

    // metre ticks
    for (let m = 0; m <= 3; m++) {
      label(ctx, p, `${m} m`, px(m), h - 30, { color: p.ink3, size: 11, weight: 500 }, false);
      ctx.fillStyle = p.ink3;
      ctx.fillRect(px(m) - 0.5, h - 44, 1, 6);
    }

    // the speaker: a box and a cone whose face moves with the first layer
    {
      const face = shiftAt({ ...s, medium: s.medium === 'vacuum' ? 'air' : s.medium, air: Math.max(s.air, 1e-6) }, 0, s.t) * scale;
      const cy = (rowTop + rowBot) / 2;
      ctx.save();
      ctx.fillStyle = p.ink2;
      ctx.fillRect(18, cy - 18, 20, 36);
      ctx.beginPath();
      ctx.moveTo(38, cy - 10);
      ctx.lineTo(58 + face, cy - 30);
      ctx.lineTo(58 + face, cy + 30);
      ctx.lineTo(38, cy + 10);
      ctx.closePath();
      ctx.fillStyle = p.paper2;
      ctx.fill();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'רמקול', 38, rowBot + 32, { color: p.ink2, size: 12 });
    }

    // the ear
    {
      const ex = w - 30;
      const ey = (rowTop + rowBot) / 2;
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ex, ey - 4, 14, Math.PI * 0.55, Math.PI * 2.1, false);
      ctx.quadraticCurveTo(ex + 12, ey + 18, ex + 2, ey + 24);
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(ex + 1, ey - 3, 6, Math.PI * 0.8, Math.PI * 2, false);
      ctx.stroke();
      ctx.restore();
      const hearing = !silent && Math.abs(earShift) > 0.08 * A0 * s.loud * (s.jar ? s.air : 1) && Math.abs(earShift) > 1e-4;
      label(ctx, p, hearing ? 'שומעת!' : 'אוזן', ex - 4, ey + 42, { color: hearing ? p.accent : p.ink2, size: 12, weight: 700 });
    }

    // light from the speaker reaches the eye even through a vacuum
    if (s.jar || s.medium === 'vacuum') {
      const y = rowTop - 52;
      eyeGlyph(ctx, p, [w - 30, y], Math.PI);
      ray(ctx, [44, y], [w - 54, y], { color: p.ray, every: 120 });
      label(ctx, p, 'אור מהרמקול', px(0.55), y - 14, { color: p.ray, size: 12, weight: 700 });
    }

    // what the figure shows, bottom left
    const name = s.jar ? `אוויר בצנצנת: ${Math.round(s.air * 100)}%` : `התווך: ${MEDIUM_HE[med]}`;
    label(ctx, p, name, 12, h - 12, { color: p.ink, size: 13, weight: 700, align: 'left' });
    label(ctx, p, ltr(`t = ${fmt(s.t, 2)} ms`), x1, h - 12, { color: p.ink2, size: 12, weight: 600, align: 'right' }, false);
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 1, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  /* ---------------------------------------------------------------- controls */
  const say = (next: State) => {
    const sp = speedOf(next);
    if (next.jar) return next.air === 0 ? 'אין אוויר בצנצנת: הקול לא יוצא ממנה, אבל האור ממשיך להגיע לעין.' : `נשארו ${Math.round(next.air * 100)} אחוז מהאוויר בצנצנת.`;
    if (sp === null) return 'ריק: אין שכבות שיעבירו את הדחיפה, ולכן שום קול לא מגיע לאוזן.';
    return `התווך: ${MEDIUM_HE[next.medium]}. הקול מגיע לאוזן אחרי ${fmt(time(L, sp) * 1000, 2)} אלפיות שנייה.`;
  };
  const set = (patch: Partial<State>, restart = false) => {
    const next = { ...s, ...patch, ...(restart ? { t: 0, playing: false } : {}) };
    if (restart) maxShift.current = 0;
    setS(next);
    setLive(say(next));
  };
  const push = () => {
    cancelAnimationFrame(raf.current);
    maxShift.current = 0;
    setS({ ...s, t: 0, playing: true });
    setLive(s.mode === 'clap' ? 'הרמקול דחף פעם אחת.' : 'הרמקול מתחיל לרטוט.');
  };
  const stepT = (dir: number) => {
    const dt = end / 20;
    setS({ ...s, t: clamp(s.t + dir * dt, 0, end), playing: false });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') {
      if (s.playing) setS({ ...s, playing: false });
      else push();
    } else if (e.key === 'ArrowRight') stepT(1);
    else if (e.key === 'ArrowLeft') stepT(-1);
    else if (e.key === 'ArrowUp') set({ loud: clamp(s.loud + 0.5, 1, 3) }, true);
    else if (e.key === 'ArrowDown') set({ loud: clamp(s.loud - 0.5, 1, 3) }, true);
    else if (s.jar && e.key === 'PageDown') set({ air: clamp(Math.round((s.air - 0.1) * 10) / 10, 0, 1) }, true);
    else if (s.jar && e.key === 'PageUp') set({ air: clamp(Math.round((s.air + 0.1) * 10) / 10, 0, 1) }, true);
    else if (!s.jar && /^[1-5]$/.test(e.key)) set({ medium: MEDIA[Number(e.key) - 1] }, true);
    else return;
    e.preventDefault();
  };

  const onPointerDown = (e: PointerEvent) => {
    const c = e.currentTarget as HTMLCanvasElement;
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    if (sx < 70) {
      push();
      return;
    }
    const x0 = 78;
    const x1 = r.width - 64;
    const m = ((sx - x0) / (x1 - x0)) * L;
    if (m < 0 || m > L) return;
    const i = clamp(Math.round(m / DX - 0.5), 0, NL - 1);
    maxShift.current = 0;
    setS({ ...s, mark: i });
    setLive(`סימנתם את השכבה שבמרחק ${fmt((i + 0.5) * DX, 2)} מטר מהרמקול.`);
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    maxShift.current = 0;
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const compressionAt = s.mode === 'clap' && v !== null ? v * (s.t / 1000) - 2 * W + W / Math.SQRT2 : null;
  const front = s.mode === 'hum' && v !== null ? Math.min(L, v * (s.t / 1000)) : null;
  const hearing = !silent && arrival !== null && s.t >= arrival;
  const where =
    v === null
      ? 'אין תווך, ולכן אין שכבות ואין קול.'
      : s.mode === 'clap'
        ? compressionAt !== null && compressionAt > 0 && compressionAt < L
          ? `הדחיסה נמצאת ${fmt(compressionAt, 1)} מטר מהרמקול.`
          : s.t === 0
            ? 'הרמקול עוד לא דחף.'
            : 'הדחיסה כבר הגיעה לאוזן.'
        : `החזית של הקול הגיעה ${fmt(front ?? 0, 1)} מטר מהרמקול.`;

  return (
    <SimShell
      fig={props.id}
      label={`רמקול משמאל ושורה של שכבות ${s.jar ? 'אוויר, שחלקה בתוך צנצנת זכוכית' : MEDIUM_HE[mediumOf(s)]} עד אוזן במרחק 3.4 מטר. ${s.mode === 'clap' ? 'הרמקול דוחף פעם אחת.' : 'הרמקול רוטט כל הזמן.'} ${where} השכבה המסומנת זזה רק מעט קדימה ואחורה סביב המקום שלה.${s.jar ? (s.air === 0 ? ' בצנצנת אין אוויר: האוזן לא שומעת, והעין עדיין רואה את הרמקול.' : ` בצנצנת נשארו ${Math.round(s.air * 100)} אחוז מהאוויר.`) : ''}`}
      canvasRef={canvasRef}
      aspect={2}
      live={live}
      tasks={tasks}
      cursor="pointer"
      onKeyDown={onKey}
      onPointerDown={onPointerDown}
      onReset={reset}
      readout={
        <>
          <span>
            <b class="q">
              <bdi dir="ltr">t = {fmt(s.t, 2)} ms</bdi>
            </b>
          </span>
          <span>
            מהירות הקול:{' '}
            <b class="q">{v === null || (s.jar && s.air === 0) ? 'אין קול' : <bdi dir="ltr">v = {v} m/s</bdi>}</b>
          </span>
          <span>
            הקול מגיע לאוזן אחרי:{' '}
            <b class="q">{arrival === null || silent ? 'אף פעם' : <bdi dir="ltr">{fmt(arrival, 2)} ms</bdi>}</b>
          </span>
          <span>
            האוזן: <b class="q">{silent ? 'לא שומעת' : hearing ? (s.jar && s.air < 1 ? 'שומעת, חלש יותר' : 'שומעת') : 'עוד לא'}</b>
          </span>
          <span>
            השכבה המסומנת זזה לכל היותר: <b class="q"><bdi dir="ltr">{fmt(maxShift.current * 100, 1)} cm</bdi></b> (מוגדל מאוד)
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="הרמקול">
            <Toggle label={s.playing ? 'עצירה' : s.mode === 'clap' ? 'שליחת דחיפה' : 'הפעלה'} on={s.playing} onChange={() => (s.playing ? setS({ ...s, playing: false }) : push())} />
            <button type="button" class="toggle" onClick={() => stepT(1)}>
              צעד קדימה
            </button>
            <Toggle label="דחיפה בודדת" on={s.mode === 'clap'} onChange={() => set({ mode: 'clap' }, true)} />
            <Toggle label="רטט מתמשך" on={s.mode === 'hum'} onChange={() => set({ mode: 'hum' }, true)} />
          </div>
          {!s.jar && (
            <div class="group" role="group" aria-label="התווך">
              <span class="group-label">התווך:</span>
              {MEDIA.map((m) => (
                <Toggle key={m} label={MEDIUM_HE[m]} on={s.medium === m} onChange={() => set({ medium: m }, true)} />
              ))}
            </div>
          )}
          <Slider label="הזמן" min={0} max={end} step={end / 200} value={Math.min(s.t, end)} format={(t) => `${fmt(t, 2)} ms`} onChange={(t) => setS({ ...s, t, playing: false })} />
          <Slider label="עוצמת הדחיפה" min={1} max={3} step={0.5} value={s.loud} format={(x) => `פי ${fmt(x)}`} onChange={(x) => set({ loud: x }, true)} />
          {s.jar && (
            <Slider label="האוויר בצנצנת" min={0} max={1} step={0.1} value={s.air} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set({ air: Math.round(x * 10) / 10 }, true)} />
          )}
          <p class="hint">
            לחצו על הרמקול כדי שידחף, ועל שכבה כדי לסמן אותה. במקלדת: רווח מפעיל ועוצר, חצים ימינה ושמאלה מזיזים את הזמן, חץ למעלה ולמטה משנים את עוצמת הדחיפה
            {s.jar ? ', PageUp ו־PageDown משנים את כמות האוויר בצנצנת.' : ', המקשים 1 עד 5 בוחרים תווך.'}
          </p>
        </>
      }
    />
  );
}
