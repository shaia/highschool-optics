/**
 * A long rope (or a slinky) that the student drives at its left end (lesson 2.1).
 *
 * Drag the hand up and down (or press "send a pulse") and a disturbance runs along the rope at a speed
 * set by the rope, the same for a small shake and a big one. One bead is marked: it moves up and down
 * (transverse) or back and forth (longitudinal) while the bump passes it, and ends where it started.
 * `mode: 'longitudinal'` draws the slinky as coils: the coils move along the slinky, and their spacing
 * shows where it is compressed and where it is stretched. `gap: true` cuts the rope and puts a vacuum
 * chamber in the gap: the pulse comes back from the cut end and nothing moves beyond it, while the
 * light of a lamp crosses the same vacuum.
 *
 * Physics from physics/wave-intro (drivenAt, drivenWithFreeEnd, shakeHistory, localSpacing). The hand's
 * motion is recorded, and each point repeats it x/v later. Motion follows `prefers-reduced-motion`
 * and the site's "still" setting: then a drag only sets the size of a standard pulse, and the student
 * moves time with the step button or the time slider.
 *
 * Steps drive it with { mode, t, amp, marked, trail, lamp, play }: a step that sets `t` shows the standard
 * pulse of size `amp` at that moment.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { drivenAt, drivenWithFreeEnd, localSpacing, shakeHistory, sourceAt, type Sample } from '~/physics/wave-intro';
import { time } from '~/physics/kinematics';
import { markTask } from '~/progress/store';
import { motionAllowed } from '~/progress/settings';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { arrow, withAlpha } from './core/ink';
import { lampGlyph, ray, screenGlyph } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

type Mode = 'transverse' | 'longitudinal';

const TASK_LABEL: Record<string, string> = {
  launch: 'שלחו פולס לאורך החבל: גררו את היד למעלה ובחזרה, או לחצו על "שלחו פולס".',
  return: 'עקבו אחרי החרוז המסומן עד שהפולס עובר אותו. איפה הוא נמצא בסוף?',
  bigger: 'שלחו פולס גבוה פי שניים לפחות מהפולס הקודם. האם הוא מגיע לקצה מהר יותר?',
  longitudinal: 'עברו לקפיץ (גל אורך) ושלחו פולס. לאיזה כיוון זז הסליל המסומן?',
  gap: 'שלחו פולס אל הרווח. האם משהו זז בחבל שמעבר לריק?',
  lamp: 'הדליקו את המנורה. האם האור עובר את הריק?',
};

/** rope length and speed: the pulse crosses in 2 s */
const L = 4;
const V = 2;
/** the standard shake: σ = 0.15 s, a pulse of half-width V·σ = 0.3 m */
const SIGMA = 0.15;
/** a slinky's coils move less: a pull of the hand is scaled to keep the coils from crossing */
const LONG_SCALE = 0.35;
const BEAD_STEP = 0.2;
const COIL_STEP = 0.1;
/** gap mode: the rope ends at LG; the vacuum chamber runs to RG; a second, still rope from RG to L */
const LG = 2.4;
const RG = 3.1;
const WW = 5.0;
const MAX_T = 30;

interface Launch {
  t0: number;
  peak: number;
}

interface State {
  mode: Mode;
  t: number;
  playing: boolean;
  amp: number;
  marked: number;
  trail: boolean;
  lamp: boolean;
  hist: Sample[];
  launches: Launch[];
}

export interface WaveRopeProps {
  id: string;
  mode?: Mode;
  /** let the student switch between rope and slinky */
  switchable?: boolean;
  gap?: boolean;
  amp?: number;
  marked?: number;
  trail?: boolean;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const fmt = (x: number, d = 1) => {
  const s = x.toFixed(d);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
};
const scaleFor = (m: Mode) => (m === 'longitudinal' ? LONG_SCALE : 1);
const beadCount = (gap: boolean) => Math.round((gap ? LG : L) / BEAD_STEP) + 1;

const initial = (p: WaveRopeProps): State => ({
  mode: p.mode ?? 'transverse',
  t: 0,
  playing: false,
  amp: p.amp ?? 0.3,
  marked: p.marked ?? (p.gap ? 6 : 10),
  trail: p.trail ?? true,
  lamp: false,
  hist: [],
  launches: [],
});

export default function WaveRope(props: WaveRopeProps) {
  const gap = props.gap ?? false;
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focusHand, setFocusHand] = useState(false);
  const drag = useRef<{ kind: 'hand' | 'bead'; target: number } | null>(null);
  const raf = useRef(0);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  const Y0 = gap ? 0.35 : 0;
  const WH = gap ? 2.7 : 2.0;
  const OY = gap ? -0.2 : 0;
  const travel = gap ? time(2 * LG, V) : time(L, V);
  const lastSample = (h: Sample[]) => (h.length ? h[h.length - 1][0] : 0);
  const tEnd = (h: Sample[]) => (h.length ? lastSample(h) + travel + 0.3 : 0);
  const idle = (st: State) => st.hist.length === 0 || st.t >= tEnd(st.hist);

  /** displacement of the rope at x (sideways on a rope, along the slinky) */
  const disp = (st: State, x: number, t = st.t) => {
    if (gap) return x > LG ? 0 : drivenWithFreeEnd(st.hist, x, t, V, LG);
    return drivenAt(st.hist, x, t, V);
  };
  const handNow = (st: State) => (drag.current?.kind === 'hand' ? drag.current.target : sourceAt(st.hist, st.t));
  const beadX = (i: number) => i * BEAD_STEP;
  const mx = beadX(s.marked);

  /** the standard pulse of size a (signed), leaving the hand at t0 */
  const launchPulse = (prev: State, a: number): State => {
    const sc = scaleFor(prev.mode);
    const fresh = idle(prev);
    const t0 = fresh ? 0 : Math.max(prev.t, lastSample(prev.hist));
    const add = shakeHistory(a * sc, SIGMA, t0);
    const still = !motionAllowed();
    return {
      ...prev,
      hist: fresh ? add : [...prev.hist, ...add],
      launches: [...(fresh ? [] : prev.launches), { t0, peak: Math.abs(a * sc) }],
      // a still figure opens on the moment the peak leaves the hand
      t: fresh ? (still ? 3 * SIGMA : 0) : prev.t,
      playing: !still,
    };
  };

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => {
          let next: State = {
            ...prev,
            mode: st.mode === 'transverse' || st.mode === 'longitudinal' ? st.mode : prev.mode,
            amp: typeof st.amp === 'number' ? st.amp : prev.amp,
            marked: typeof st.marked === 'number' ? clamp(Math.round(st.marked), 0, beadCount(gap) - 1) : prev.marked,
            trail: typeof st.trail === 'boolean' ? st.trail : prev.trail,
            lamp: typeof st.lamp === 'boolean' ? st.lamp : prev.lamp,
          };
          if (typeof st.t === 'number' || st.play === true) {
            const sc = scaleFor(next.mode);
            next = {
              ...next,
              hist: shakeHistory(next.amp * sc, SIGMA, 0),
              launches: [{ t0: 0, peak: next.amp * sc }],
              t: typeof st.t === 'number' && !(st.play === true && motionAllowed()) ? st.t : 0,
              playing: st.play === true && motionAllowed(),
            };
          }
          return next;
        });
      }),
    [props.id, gap],
  );

  // the clock: while playing, real frames advance time; a held hand is recorded every frame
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
        const t = prev.t + dt;
        const d = drag.current;
        if (d?.kind === 'hand') {
          const prevH = prev.hist.length ? prev.hist[prev.hist.length - 1][1] : 0;
          // a slinky's coils cannot pass each other: the hand moves along it slower than the wave
          const h = prev.mode === 'longitudinal' ? clamp(d.target, prevH - 0.8 * V * dt, prevH + 0.8 * V * dt) : d.target;
          const launches = prev.launches.map((l, i) => (i === prev.launches.length - 1 ? { ...l, peak: Math.max(l.peak, Math.abs(h)) } : l));
          return { ...prev, t, hist: [...prev.hist, [t, h] as Sample], launches };
        }
        const end = tEnd(prev.hist);
        if (t >= end || t >= MAX_T) return { ...prev, t: Math.min(end, MAX_T), playing: false };
        return { ...prev, t };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  /* ---- what the marked bead has done since the rope was last at rest */
  const beadRange = (() => {
    let lo = 0;
    let hi = 0;
    for (let t = 0; t <= s.t; t += 0.01) {
      const y = disp(s, mx, t);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    return [lo, hi] as const;
  })();
  const beadNow = disp(s, mx);
  const passedBead = s.hist.length > 0 && s.t > lastSample(s.hist) + time(gap ? 2 * LG - mx : mx, V) + 0.05;
  const lastLaunch = s.launches[s.launches.length - 1];
  const reachTime = time(gap ? LG : L, V);
  const reached = lastLaunch && s.t >= lastLaunch.t0 + reachTime;
  const frontNow = lastLaunch ? clamp((s.t - lastLaunch.t0) * V, 0, gap ? LG : L) : 0;

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.launches.length > 0) mark('launch');
    const moved = beadRange[1] - beadRange[0] > (s.mode === 'longitudinal' ? 0.02 : 0.05);
    if (moved && passedBead && Math.abs(beadNow) < 0.005) {
      if (s.mode === 'transverse') mark('return');
      else mark('longitudinal');
    }
    const n = s.launches.length;
    if (n >= 2 && reached) {
      const [a, b] = [s.launches[n - 2].peak, s.launches[n - 1].peak];
      if (a > 0.01 && b >= 2 * a - 1e-9) mark('bigger');
    }
    if (gap && lastLaunch && s.t >= lastLaunch.t0 + time(LG, V)) mark('gap');
    if (gap && s.lamp) mark('lamp');
  }, [s, props.id, props.tasks]);

  /* ---------------------------------------------------------------- drawing */
  const viewOf = (v: View): View => ({ ...v, ox: 1.85, oy: OY, ppm: Math.min(v.w / WW, v.h / WH) });

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const V2 = viewOf(view);
    const S = (x: number, y: number) => toScreen(V2, x, y);
    const ropeEnd = gap ? LG : L;
    const hand = handNow(s);

    // the rest line of the rope, faint
    ctx.save();
    ctx.strokeStyle = withAlpha(p.ink3, 0.5);
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(...S(0, Y0));
    ctx.lineTo(...S(gap ? LG : L + 0.3, Y0));
    ctx.stroke();
    ctx.restore();

    if (s.mode === 'transverse') {
      // the rope
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let x = 0; x <= ropeEnd + 1e-9; x += 0.02) {
        const y = x === 0 ? hand : disp(s, x);
        const [sx, sy] = S(x, Y0 + y);
        if (x === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
      if (!gap) {
        // the rope goes on: it fades out instead of ending at a wall
        const g = ctx.createLinearGradient(S(L, 0)[0], 0, S(L + 0.35, 0)[0], 0);
        g.addColorStop(0, p.ink2);
        g.addColorStop(1, withAlpha(p.ink2, 0));
        ctx.strokeStyle = g;
        ctx.beginPath();
        ctx.moveTo(...S(L, Y0));
        ctx.lineTo(...S(L + 0.35, Y0));
        ctx.stroke();
      }
      ctx.restore();
      // beads
      for (let i = 0; i < beadCount(gap); i++) {
        const x = beadX(i);
        const [bx, by] = S(x, Y0 + (i === 0 ? hand : disp(s, x)));
        ctx.save();
        ctx.fillStyle = i === s.marked ? p.accent : p.ink2;
        ctx.beginPath();
        ctx.arc(bx, by, i === s.marked ? 7 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        if (i === s.marked) {
          ctx.strokeStyle = p.ink;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.restore();
      }
      if (s.trail && beadRange[1] - beadRange[0] > 0.005) {
        // the marked bead's path: a vertical bracket from its lowest to its highest point
        const [x1, y1] = S(mx + 0.09, Y0 + beadRange[1]);
        const [, y2] = S(mx + 0.09, Y0 + beadRange[0]);
        ctx.save();
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1, y2);
        ctx.moveTo(x1 - 5, y1);
        ctx.lineTo(x1 + 5, y1);
        ctx.moveTo(x1 - 5, y2);
        ctx.lineTo(x1 + 5, y2);
        ctx.stroke();
        ctx.restore();
      }
      const [lx, ly] = S(mx, Y0 - 0.6);
      label(ctx, p, 'החרוז המסומן', lx, ly, { color: p.accent, size: 12, weight: 700 });
    } else {
      // the slinky: coils as short vertical strokes at their displaced places
      const u = (x: number) => disp(s, x);
      const coils = Math.round(L / COIL_STEP);
      for (let i = 0; i <= coils; i++) {
        const x0 = i * COIL_STEP;
        const x = x0 + (i === 0 ? hand : u(x0));
        const [cx, cyTop] = S(x, Y0 + 0.22);
        const [, cyBot] = S(x, Y0 - 0.22);
        ctx.save();
        ctx.strokeStyle = p.ink2;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, cyTop);
        ctx.lineTo(cx, cyBot);
        ctx.stroke();
        ctx.restore();
      }
      // the marked coil: every bead place (0.2 m apart) is also a coil (0.1 m apart)
      const mxc = mx;
      const xm = mxc + u(mxc);
      const [mcx, mtop] = S(xm, Y0 + 0.28);
      const [, mbot] = S(xm, Y0 - 0.28);
      ctx.save();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(mcx, mtop);
      ctx.lineTo(mcx, mbot);
      ctx.stroke();
      ctx.restore();
      if (s.trail) {
        let lo = 0;
        let hi = 0;
        for (let t = 0; t <= s.t; t += 0.01) {
          const y = disp(s, mxc, t);
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
        if (hi - lo > 0.003) {
          const [a, yb] = S(mxc + lo, Y0 - 0.36);
          const [b] = S(mxc + hi, Y0 - 0.36);
          ctx.save();
          ctx.strokeStyle = p.accent;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(a, yb);
          ctx.lineTo(b, yb);
          ctx.moveTo(a, yb - 5);
          ctx.lineTo(a, yb + 5);
          ctx.moveTo(b, yb - 5);
          ctx.lineTo(b, yb + 5);
          ctx.stroke();
          ctx.restore();
        }
      }
      const [lx, ly] = S(mxc, Y0 - 0.6);
      label(ctx, p, 'הסליל המסומן', lx, ly, { color: p.accent, size: 12, weight: 700 });
      // where the coils are closest and furthest apart
      let minS = 1;
      let maxS = 1;
      let xMin = 0;
      let xMax = 0;
      for (let x = 0.1; x <= L - 0.1; x += 0.02) {
        const sp = localSpacing(u, x, 0.02);
        if (sp < minS) [minS, xMin] = [sp, x];
        if (sp > maxS) [maxS, xMax] = [sp, x];
      }
      if (minS < 0.8) {
        const [x, y] = S(xMin + u(xMin), Y0 + 0.4);
        label(ctx, p, 'דחיסה', x, y, { color: p.ink, size: 12, weight: 700 });
      }
      if (maxS > 1.2) {
        const [x, y] = S(xMax + u(xMax), Y0 + 0.4);
        label(ctx, p, 'מיהול', x, y, { color: p.ink2, size: 12, weight: 700 });
      }
    }

    // the hand: a handle at the left end
    {
      const hx = s.mode === 'longitudinal' ? hand : 0;
      const hy = s.mode === 'longitudinal' ? 0 : hand;
      const [x, y] = S(hx - 0.06, Y0 + hy);
      ctx.save();
      ctx.fillStyle = withAlpha(p.ink3, 0.35);
      ctx.strokeStyle = focusHand ? p.accent : p.ink;
      ctx.lineWidth = focusHand ? 3 : 1.6;
      ctx.beginPath();
      ctx.roundRect(x - 9, y - 16, 18, 32, 6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'היד', x - 16, y, { color: p.ink, size: 12, weight: 700, align: 'right' });
    }

    // which way the disturbance goes: an arrow under the bump
    let peakX = -1;
    let peakY = 0;
    for (let x = 0.05; x <= (gap ? LG : L); x += 0.02) {
      const y = Math.abs(disp(s, x));
      if (y > peakY) [peakY, peakX] = [y, x];
    }
    if (peakY > (s.mode === 'longitudinal' ? 0.008 : 0.02) && !(drag.current?.kind === 'hand')) {
      // in gap mode the pulse may be on its way back
      const back = gap && Math.abs(drivenAt(s.hist, 2 * LG - peakX, s.t, V)) > Math.abs(drivenAt(s.hist, peakX, s.t, V));
      const dir = back ? -1 : 1;
      const [ax, ay] = S(peakX - dir * 0.25, Y0 - 0.82);
      const [bx] = S(peakX + dir * 0.25, Y0 - 0.82);
      arrow(ctx, ax, ay, bx, ay, { color: p.ink, width: 2 });
      label(ctx, p, 'ההפרעה מתקדמת', (ax + bx) / 2, ay + 15, { color: p.ink, size: 12, weight: 600 });
    }

    if (gap) {
      // the vacuum chamber in the gap, through both lanes
      const [gx1, gy1] = S(LG + 0.08, Y0 + 0.62);
      const [gx2, gy2] = S(RG - 0.08, -1.32);
      ctx.save();
      ctx.fillStyle = withAlpha(p.ink3, 0.08);
      ctx.strokeStyle = p.ink2;
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.5;
      ctx.fillRect(gx1, gy1, gx2 - gx1, gy2 - gy1);
      ctx.strokeRect(gx1, gy1, gx2 - gx1, gy2 - gy1);
      ctx.restore();
      label(ctx, p, 'ריק', (gx1 + gx2) / 2, gy1 + 14, { color: p.ink, size: 13, weight: 700 });
      // the cut end of the first rope: a small free ring
      const [ex, ey] = S(LG, Y0 + disp(s, LG));
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ex, ey, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      // the second rope, beyond the vacuum: it never moves
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(...S(RG, Y0));
      ctx.lineTo(...S(L, Y0));
      ctx.stroke();
      for (let x = RG; x <= L + 1e-9; x += BEAD_STEP) {
        const [bx, by] = S(x, Y0);
        ctx.fillStyle = p.ink2;
        ctx.beginPath();
        ctx.arc(bx, by, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      const [tx, ty] = S((RG + L) / 2, Y0 - 0.3);
      label(ctx, p, 'חבל שני', tx, ty, { color: p.ink2, size: 12, weight: 600 });
      // the light lane
      const yl = -1.02;
      const lampAt = S(-0.25, yl);
      const scrA = S(4.15, yl + 0.2);
      const scrB = S(4.15, yl - 0.2);
      if (s.lamp) {
        ray(ctx, [lampAt[0] + 10, lampAt[1]], [scrA[0] - 4, lampAt[1]], { color: p.ray, every: 90 });
        ctx.save();
        ctx.fillStyle = withAlpha(p.ray, 0.35);
        ctx.beginPath();
        ctx.arc(scrA[0], lampAt[1], 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      lampGlyph(ctx, p, lampAt);
      screenGlyph(ctx, p, scrA, scrB);
      label(ctx, p, s.lamp ? 'מנורה דולקת' : 'מנורה כבויה', lampAt[0] + 4, lampAt[1] + 26, { color: p.ink2, size: 12, weight: 600, align: 'left' });
      label(ctx, p, 'מסך', scrB[0] - 6, scrB[1] + 14, { color: p.ink2, size: 12, weight: 600, align: 'right' });
    }

    // the clock, bottom left (the top-right corner belongs to the reset and fullscreen buttons)
    label(ctx, p, `t = ${fmt(s.t, 2)} s`, 12, view.h - 14, { color: p.ink2, size: 13, weight: 700, align: 'left' }, false);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: WW, worldHeight: WH, animate: false });
  useEffect(invalidate, [s, focusHand]);

  const say = (text: string) => setLive(text);

  const sendPulse = (sign = 1) => {
    setS((prev) => launchPulse(prev, sign * prev.amp));
    say(motionAllowed() ? 'פולס יצא לדרך מהיד.' : 'פולס יצא מהיד. הזיזו את הזמן בכפתור "צעד" או במחוון הזמן.');
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const V2 = viewOf(v);
    const [wx, wy] = toWorld(V2, e.clientX - r.left, e.clientY - r.top);
    const along = s.mode === 'longitudinal';
    const target = along ? clamp(wx, -0.16, 0.16) : clamp(wy - Y0, -0.5, 0.5);
    if (phase === 'up') {
      const d = drag.current;
      drag.current = null;
      setFocusHand(false);
      if (d?.kind === 'hand') {
        if (motionAllowed()) {
          // the hand comes back to rest within 0.1 s
          setS((prev) => ({ ...prev, hist: [...prev.hist, [prev.t + 0.1, 0] as Sample] }));
          say('שחררתם את היד. ההפרעה ממשיכה לבד לאורך החבל.');
        } else if (Math.abs(d.target) > 0.02) {
          const a = d.target / scaleFor(s.mode);
          setS((prev) => launchPulse({ ...prev, amp: clamp(Math.abs(a), 0.05, 0.45) }, Math.sign(a)));
          say('פולס יצא מהיד. הזיזו את הזמן בכפתור "צעד" או במחוון הזמן.');
        }
      }
      return;
    }
    if (phase === 'down') {
      const hand = handNow(s);
      const [hx, hy] = toScreen(V2, along ? hand : 0, Y0 + (along ? 0 : hand));
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      c.setPointerCapture(e.pointerId);
      if (Math.hypot(sx - hx, sy - hy) < 34 || wx < 0.12) {
        drag.current = { kind: 'hand', target };
        setFocusHand(true);
        if (motionAllowed()) {
          setS((prev) => {
            const fresh = idle(prev);
            const t = fresh ? 0 : prev.t;
            return {
              ...prev,
              t,
              playing: true,
              hist: fresh ? [[0, 0] as Sample] : [...prev.hist, [t, sourceAt(prev.hist, t)] as Sample],
              launches: [...(fresh ? [] : prev.launches), { t0: t, peak: 0 }],
            };
          });
        }
        return;
      }
      drag.current = { kind: 'bead', target: 0 };
    }
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'hand') {
      d.target = target;
      if (!motionAllowed()) invalidate();
      return;
    }
    const i = clamp(Math.round(wx / BEAD_STEP), 1, beadCount(gap) - 1);
    if (i !== s.marked) {
      setS((prev) => ({ ...prev, marked: i }));
      say(`סימנתם את החרוז שבמרחק ${fmt(beadX(i))} מטרים מהיד.`);
    }
  };

  const togglePlay = () => {
    if (s.playing) {
      setS({ ...s, playing: false });
      say('האיור נעצר.');
    } else if (s.hist.length && s.t < tEnd(s.hist)) {
      setS({ ...s, playing: true });
      say('האיור ממשיך.');
    } else sendPulse();
  };
  const step = () => {
    if (!s.hist.length) {
      sendPulse();
      return;
    }
    setS({ ...s, playing: false, t: Math.min(s.t + 0.1, Math.max(tEnd(s.hist), 0.1)) });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') sendPulse();
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const i = clamp(s.marked + (e.key === 'ArrowRight' ? 1 : -1), 1, beadCount(gap) - 1);
      setS({ ...s, marked: i });
      say(`החרוז המסומן במרחק ${fmt(beadX(i))} מטרים מהיד.`);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const a = clamp(Math.round((s.amp + (e.key === 'ArrowUp' ? 0.05 : -0.05)) * 100) / 100, 0.05, 0.45);
      setS({ ...s, amp: a });
      say(`גודל הפולס ${Math.round(a * 100)} סנטימטרים.`);
    } else if (e.key === 'p' || e.key === 'P') togglePlay();
    else if (e.key === '.') step();
    else return;
    e.preventDefault();
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    drag.current = null;
    setS(initial(props));
    setLive('האיור אופס.');
  };

  const word = s.mode === 'longitudinal' ? 'הסליל' : 'החרוז';
  const cm = Math.round(Math.abs(beadNow) * 100);
  const where =
    cm === 0
      ? 'במקומו'
      : s.mode === 'longitudinal'
        ? `${cm} ס"מ ${beadNow > 0 ? 'קדימה, הרחק מהיד' : 'אחורה, לכיוון היד'}`
        : `${cm} ס"מ ${beadNow > 0 ? 'מעל' : 'מתחת'} למקומו`;
  const motionWord = s.mode === 'longitudinal' ? 'קדימה ואחורה, לאורך הקפיץ' : 'למעלה ולמטה, ניצב לחבל';
  const stillNote = !motionAllowed() ? ' התנועה באתר כבויה: הזיזו את הזמן בכפתור "צעד".' : '';

  return (
    <SimShell
      fig={props.id}
      label={`${s.mode === 'longitudinal' ? 'קפיץ ארוך שהיד דוחפת ומושכת לאורכו' : 'חבל ארוך שהיד מנערת למעלה ולמטה'}${gap ? ', חתוך באמצע, עם תא ריק ברווח ומנורה שמאירה דרכו' : ''}. ההפרעה עברה ${fmt(frontNow, 1)} מטרים מהיד. ${word} המסומן, במרחק ${fmt(mx)} מטרים מהיד, ${where}; הוא זז רק ${motionWord}.${gap ? ` בחבל שמעבר לריק שום דבר לא זז. ${s.lamp ? 'אור המנורה עובר את הריק ומאיר את המסך.' : 'המנורה כבויה.'}` : ''}${stillNote}`}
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
            ההפרעה עברה: <b class="q"><bdi dir="ltr">{fmt(frontNow, 1)} m</bdi></b>
          </span>
          <span>
            {word} המסומן: <b class="q">{where}</b>
          </span>
          <span>
            המרחק של {word} מהיד: <b class="q"><bdi dir="ltr">{fmt(mx)} m</bdi></b> (לא משתנה)
          </span>
          <span>
            ההגעה {gap ? 'לקצה החתוך' : 'לסוף החבל'}:{' '}
            <b class="q">{reached ? <bdi dir="ltr">{fmt(reachTime, 2)} s</bdi> : 'עוד לא'}</b>
            {lastLaunch && lastLaunch.peak > 0 ? (
              <>
                {' '}
                (גובה הפולס <bdi dir="ltr">{Math.round(lastLaunch.peak * 100)} cm</bdi>)
              </>
            ) : null}
          </span>
          {gap && (
            <span>
              בחבל שמעבר לריק: <b class="q">שום דבר לא זז</b>. האור עובר את הריק: <b class="q">{s.lamp ? 'כן' : 'המנורה כבויה'}</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="הפעלה">
            <Toggle label="שלחו פולס" on={false} onChange={() => sendPulse()} />
            <Toggle label={s.playing ? 'עצירה' : 'המשך'} on={s.playing} onChange={togglePlay} />
            <Toggle label="צעד קדימה" on={false} onChange={step} />
          </div>
          <Slider
            label="הזמן"
            min={0}
            max={Math.max(0.1, Math.min(MAX_T, tEnd(s.hist)))}
            step={0.01}
            value={Math.min(s.t, Math.max(0.1, tEnd(s.hist)))}
            format={(t) => `${fmt(t, 2)} s`}
            onChange={(t) => setS({ ...s, t, playing: false })}
          />
          <Slider label="גודל הפולס (כמה רחוק היד זזה)" min={0.05} max={0.45} step={0.05} value={s.amp} format={(a) => `${Math.round(a * 100)} cm`} onChange={(a) => setS({ ...s, amp: a })} />
          <Slider
            label={`${word} המסומן: המרחק מהיד`}
            min={1}
            max={beadCount(gap) - 1}
            step={1}
            value={s.marked}
            format={(i) => `${fmt(beadX(i))} m`}
            onChange={(i) => setS({ ...s, marked: i })}
          />
          <div class="group" role="group" aria-label="תצוגה">
            {props.switchable && (
              <>
                <Toggle label="חבל (גל רוחב)" on={s.mode === 'transverse'} onChange={() => { setS({ ...initial(props), mode: 'transverse', amp: s.amp, marked: s.marked, trail: s.trail }); say('חבל: היד זזה למעלה ולמטה.'); }} />
                <Toggle label="קפיץ (גל אורך)" on={s.mode === 'longitudinal'} onChange={() => { setS({ ...initial(props), mode: 'longitudinal', amp: s.amp, marked: s.marked, trail: s.trail }); say('קפיץ: היד דוחפת ומושכת לאורך הקפיץ.'); }} />
              </>
            )}
            <Toggle label="המסלול של המסומן" on={s.trail} onChange={(v) => setS({ ...s, trail: v })} />
            {gap && <Toggle label="מנורה" on={s.lamp} onChange={(v) => { setS({ ...s, lamp: v }); say(v ? 'המנורה דולקת. האור עובר את הריק ומאיר את המסך.' : 'המנורה כבויה.'); }} />}
          </div>
          <p class="hint">
            גררו את היד ({s.mode === 'longitudinal' ? 'קדימה ואחורה' : 'למעלה ולמטה'}) כדי ליצור הפרעה משלכם, ולחצו על חרוז כדי לסמן אותו. במקלדת: Enter שולח פולס,
            חץ למעלה ולמטה משנים את גודלו, חץ ימינה ושמאלה מזיזים את הסימון, P עוצר וממשיך, נקודה מתקדמת צעד.
          </p>
        </>
      }
    />
  );
}

