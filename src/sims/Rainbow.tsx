/**
 * The rainbow of lesson 3.6, in two views.
 *
 * `drop`: sunlight meets one round water drop. The ray that makes the rainbow is traced with dropPath
 *   (physics/dispersion): refraction in, one reflection off the back, refraction out. The student moves
 *   the ray across the drop (b, its distance from the centre) and reads the angle φ between the light
 *   that leaves and the light that came in. A small graph of φ against b shows the largest angle, about
 *   42° for red and 40.6° for violet; with "many rays" the exit rays visibly crowd near it.
 * `sky`: the same physics at the scale of the sky. The Sun is behind the observer; from a drop seen 42°
 *   from the shadow of the head red light reaches the eye, from a drop at 40.6° violet light does. Red
 *   is on the outside. The sun's height moves the whole bow, and above 42° it sinks below the horizon.
 *
 * The drawing may widen the red-violet difference (it says so on the canvas); readouts are true.
 * Steps drive it with { view, b, colours, many, sun, real }.
 */

import { useEffect, useState } from 'preact/hooks';
import { dropPath, indexFor, rainbowAngle, rainbowIncidence, viewAngle } from '~/physics/dispersion';
import { COLOURS, deg, rad } from '~/physics/refraction';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, useFigureCanvas, type FrameInfo, type Palette } from './core/canvas';
import { chevron, withAlpha } from './core/ink';
import { angleArc, extension, medium, ray, type Pt } from './core/optics';
import { drawAxes, drawCurve, drawMarker, makePlot } from './core/plot';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

type View = 'drop' | 'sky';
type Which = 'both' | 'red' | 'violet';

const RED = COLOURS.find((c) => c.id === 'red')!;
const VIOLET = COLOURS.find((c) => c.id === 'violet')!;
const N_RED = indexFor('water', 'red');
const N_VIOLET = indexFor('water', 'violet');
const PHI_RED = rainbowAngle(N_RED);
const PHI_VIOLET = rainbowAngle(N_VIOLET);
const B_RED = Math.sin(rainbowIncidence(N_RED));
/** the drawing widens the red-violet difference by this factor unless `real` */
const STRETCH = 3;

const TASK_LABEL: Record<string, string> = {
  max: 'הזיזו את הקרן על פני הטיפה ומצאו את המקום שבו הזווית φ של האדום הכי גדולה.',
  many: 'הדליקו "הרבה קרניים". איפה הקרניים היוצאות צפופות במיוחד?',
  'high-sun': 'הרימו את השמש מעל 42°. מה קרה לקשת?',
};

interface State {
  view: View;
  b: number;
  colours: Which;
  many: boolean;
  /** height of the Sun above the horizon [deg] */
  sun: number;
  real: boolean;
}

export interface RainbowProps {
  id: string;
  view?: View;
  b?: number;
  colours?: Which;
  many?: boolean;
  sun?: number;
  real?: boolean;
  tasks?: string[];
}

const initial = (p: RainbowProps): State => ({
  view: p.view ?? 'drop',
  b: p.b ?? 0.5,
  colours: p.colours ?? 'both',
  many: p.many ?? false,
  sun: p.sun ?? 20,
  real: p.real ?? false,
});

const f1 = (x: number) => x.toFixed(1);

/** A beam of white light: a pale core inside a grey edge, with direction chevrons. */
function whiteRay(ctx: CanvasRenderingContext2D, p: Palette, a: Pt, b: Pt, every = 110) {
  ray(ctx, a, b, { color: p.ink3, width: 5.5, every: 0 });
  ray(ctx, a, b, { color: '#ffffff', width: 2.4, every: 0 });
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy);
  if (L < 1 || every <= 0) return;
  const k = Math.max(1, Math.floor(L / every));
  for (let i = 0; i < k; i++) {
    const t = (i + 0.5) / k;
    chevron(ctx, a[0] + dx * t, a[1] + dy * t, dx / L, dy / L, 7, p.ink2);
  }
}

export default function Rainbow(props: RainbowProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => ({
          view: st.view === 'drop' || st.view === 'sky' ? st.view : prev.view,
          b: typeof st.b === 'number' ? st.b : prev.b,
          colours: st.colours === 'both' || st.colours === 'red' || st.colours === 'violet' ? st.colours : prev.colours,
          many: typeof st.many === 'boolean' ? st.many : prev.many,
          sun: typeof st.sun === 'number' ? st.sun : prev.sun,
          real: typeof st.real === 'boolean' ? st.real : prev.real,
        })),
      ),
    [props.id],
  );

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.view === 'drop' && s.colours !== 'violet' && Math.abs(s.b - B_RED) < 0.015) mark('max');
    if (s.view === 'drop' && s.many) mark('many');
    if (s.view === 'sky' && s.sun > deg(PHI_RED)) mark('high-sun');
  }, [s, props.id, props.tasks]);

  const stretch = s.real ? 1 : STRETCH;
  /** the index used for drawing: violet's distance from red widened by `stretch` */
  const nDraw = (n: number) => N_RED + stretch * (n - N_RED);
  const shown = s.colours === 'both' ? [RED, VIOLET] : s.colours === 'red' ? [RED] : [VIOLET];
  const nOf = (c: (typeof COLOURS)[number]) => (c.id === 'red' ? N_RED : N_VIOLET);
  const phi = (n: number, b: number) => viewAngle(n, Math.asin(Math.min(0.9999, b)));

  /* ------------------------------------------------------------------ the drop */
  const C0: Vec2 = [0.25, 0.3];
  const R = 0.36;

  const drawDrop = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (q: Vec2) => toScreen(view, q[0], q[1]);
    const W = (q: Vec2): Vec2 => [C0[0] + R * q[0], C0[1] + R * q[1]];
    // the drop
    const circle: Pt[] = [];
    for (let k = 0; k < 120; k++) circle.push(S(W([Math.cos((2 * Math.PI * k) / 120), Math.sin((2 * Math.PI * k) / 120)])));
    medium(ctx, circle, p.water, p.ink2);
    label(ctx, p, 'טיפת מים', S([C0[0], C0[1] + R])[0], S([C0[0], C0[1] + R])[1] - 14, { color: p.ink2, size: 12 });
    label(ctx, p, 'אור השמש', 14, 18, { color: p.ink2, size: 13, align: 'left' });
    const bs = s.many ? Array.from({ length: 14 }, (_, k) => 0.08 + (0.9 * k) / 13) : [s.b];
    const colours = s.many ? [shown[0]] : shown;
    for (const b of bs) {
      const entry = W(dropPath(1.33, b).points[0]);
      whiteRay(ctx, p, S([-1.05, entry[1]]), S(entry), s.many ? 0 : 110);
      for (const c of colours) {
        const path = dropPath(nDraw(nOf(c)), b);
        const pts = path.points.map(W);
        for (let k = 0; k + 1 < pts.length; k++) ray(ctx, S(pts[k]), S(pts[k + 1]), { color: c.css, width: s.many ? 1.4 : 2.2, every: s.many ? 0 : 90 });
        const out = pts[pts.length - 1];
        const far: Vec2 = [out[0] + 1.6 * path.exitDir[0], out[1] + 1.6 * path.exitDir[1]];
        ray(ctx, S(out), S(far), { color: c.css, width: s.many ? 1.4 : 2.2, every: s.many ? 0 : 100 });
        if (!s.many) {
          // φ: between the light going back toward the Sun (−x) and the light that leaves
          const exitScreen = Math.atan2(-path.exitDir[1], path.exitDir[0]);
          angleArc(ctx, p, S(out), Math.PI, exitScreen, c === colours[0] ? 52 : 70, c.css, c === colours[0] ? 'φ' : undefined);
          extension(ctx, S(out), S([out[0] - 0.5, out[1]]), p.ink3);
        }
      }
    }
    // the graph of φ against b, in the bottom-right corner (the exit rays leave to the lower left)
    const box = { x: view.w * 0.62, y: view.h * 0.64, w: view.w * 0.34, h: view.h * 0.22 };
    const plot = makePlot(
      box,
      { min: 0, max: 1, label: 'b/R', ticks: [0, 0.5, 1], format: (v) => String(v) },
      { min: 0, max: 45, label: 'φ (°)', ticks: [0, 20, 40], format: (v) => String(v) },
    );
    ctx.save();
    ctx.fillStyle = withAlpha(p.paper, 0.85);
    ctx.fillRect(box.x - 48, box.y - 10, box.w + 58, box.h + 52);
    ctx.restore();
    drawAxes(ctx, plot, p);
    for (const c of shown) drawCurve(ctx, plot, (b) => deg(phi(nOf(c), b)), { color: c.css, width: 2 });
    if (!s.many) for (const c of shown) drawMarker(ctx, plot, s.b, deg(phi(nOf(c), s.b)), c.css, { radius: 4 });
    if (s.real === false) label(ctx, p, `בציור ההפרש בין האדום לסגול מוגדל פי ${STRETCH}`, 14, view.h - 14, { color: p.ink2, size: 12, align: 'left' });
  };

  /* ------------------------------------------------------------------ the sky */
  const drawSky = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (q: Vec2) => toScreen(view, q[0], q[1]);
    const ground = -0.52;
    // ground
    ctx.save();
    ctx.fillStyle = withAlpha(p.ink3, 0.15);
    const [gx, gy] = S([-1.1, ground]);
    ctx.fillRect(gx, gy, view.w * 2, view.h);
    ctx.restore();
    const eye: Vec2 = [-0.72, ground + 0.17];
    // the observer: a simple stick figure facing right
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 2;
    const [ex, ey] = S(eye);
    ctx.beginPath();
    ctx.arc(ex - 4, ey, 9, 0, Math.PI * 2);
    ctx.moveTo(ex - 4, ey + 9);
    ctx.lineTo(...S([eye[0] - 0.013, ground + 0.06]));
    ctx.lineTo(...S([eye[0] - 0.04, ground]));
    ctx.moveTo(...S([eye[0] - 0.013, ground + 0.06]));
    ctx.lineTo(...S([eye[0] + 0.02, ground]));
    ctx.stroke();
    ctx.restore();
    const e = rad(s.sun);
    const sunDir: Vec2 = [Math.cos(e), -Math.sin(e)];
    // sunlight from behind the observer, upper left
    for (const k of [-0.5, -0.1, 0.3]) {
      const a: Vec2 = [-1.0, 0.5 + k * 0.3];
      whiteRay(ctx, p, S(a), S([a[0] + 0.5 * sunDir[0], a[1] + 0.5 * sunDir[1]]), 90);
    }
    label(ctx, p, `השמש מאחור, ${s.sun}° מעל האופק`, 14, 18, { color: p.ink2, size: 13, align: 'left' });
    // the antisolar line: from the eye along the sunlight, toward the shadow of the head
    const anti: Vec2 = [eye[0] + 1.9 * sunDir[0], eye[1] + 1.9 * sunDir[1]];
    extension(ctx, S(eye), S(anti), p.ink2);
    const dist = 1.25;
    const phiR = PHI_RED;
    const phiV = PHI_RED + stretch * (PHI_VIOLET - PHI_RED);
    const dirAt = (a: number): Vec2 => [Math.cos(-e + a), Math.sin(-e + a)];
    const drops = [
      { c: RED, at: phiR, other: VIOLET, otherPhi: phiV },
      { c: VIOLET, at: phiV, other: RED, otherPhi: phiR },
    ];
    for (const d of drops) {
      const u = dirAt(d.at);
      const P: Vec2 = [eye[0] + dist * u[0], eye[1] + dist * u[1]];
      if (P[1] <= ground) continue;
      // the colour that reaches the eye
      ray(ctx, S(P), S(eye), { color: d.c.css, width: 2.4, every: 80 });
      // the other colour leaves the same drop at its own angle and misses the eye
      const v = dirAt(d.otherPhi);
      const miss: Vec2 = [P[0] - 1.35 * v[0], P[1] - 1.35 * v[1]];
      ray(ctx, S(P), S(miss), { color: d.other.css, width: 1.6, power: 0.35, every: 80 });
      const [px, py] = S(P);
      ctx.save();
      ctx.fillStyle = withAlpha(p.water, 1);
      ctx.strokeStyle = p.ink2;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      label(ctx, p, `${d.c.he} מהטיפה הזאת`, px + 12, py, { color: d.c.css, size: 12, align: 'left', weight: 700 });
    }
    const sE = S(eye);
    const toward = (a: number) => {
      const u = dirAt(a);
      return Math.atan2(-u[1], u[0]);
    };
    const antiScreen = Math.atan2(-sunDir[1], sunDir[0]);
    angleArc(ctx, p, sE, antiScreen, toward(phiR), 120, RED.css, `${f1(deg(PHI_RED))}°`);
    angleArc(ctx, p, sE, antiScreen, toward(phiV), 80, VIOLET.css, `${f1(deg(PHI_VIOLET))}°`);
    label(ctx, p, 'האופק', view.w - 60, S([0, ground])[1] + 14, { color: p.ink2, size: 12 });
    label(ctx, p, 'טיפות לא בקנה מידה', 14, view.h - 34, { color: p.ink2, size: 12, align: 'left' });
    if (!s.real) label(ctx, p, `בציור ההפרש בין 42° ל־40.6° מוגדל פי ${STRETCH}`, 14, view.h - 14, { color: p.ink2, size: 12, align: 'left' });
  };

  const draw = s.view === 'drop' ? drawDrop : drawSky;
  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 2.1, worldHeight: 1.55, animate: false });
  useEffect(invalidate, [s]);

  const onKey = (e: KeyboardEvent) => {
    const big = e.shiftKey;
    const inc = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? -1 : 0;
    if (!inc) return;
    e.preventDefault();
    if (s.view === 'drop') setS({ ...s, b: Math.max(0, Math.min(0.99, Math.round((s.b + inc * (big ? 0.1 : 0.01)) * 100) / 100)) });
    else setS({ ...s, sun: Math.max(0, Math.min(60, s.sun + inc * (big ? 10 : 1))) });
  };

  const phR = deg(phi(N_RED, s.b));
  const phV = deg(phi(N_VIOLET, s.b));
  const topR = deg(PHI_RED) - s.sun;
  const topV = deg(PHI_VIOLET) - s.sun;
  const desc =
    s.view === 'drop'
      ? `קרן אור שמש נכנסת לטיפת מים במרחק ${s.b.toFixed(2)} רדיוס מהמרכז, מוחזרת מהדופן האחורית ויוצאת. האור האדום יוצא בזווית ${f1(phR)} מעלות מהכיוון שממנו הגיע, והסגול בזווית ${f1(phV)} מעלות. הזווית הגדולה ביותר: ${f1(deg(PHI_RED))} מעלות לאדום ו־${f1(deg(PHI_VIOLET))} לסגול.`
      : `השמש מאחורי הצופה, ${s.sun} מעלות מעל האופק. מטיפה שנראית ${f1(deg(PHI_RED))} מעלות מהצל של הראש מגיע לעין אור אדום, ומטיפה שנראית ${f1(deg(PHI_VIOLET))} מעלות מגיע אור סגול, ולכן האדום בחלק החיצוני של הקשת. ${topR > 0 ? `ראש הקשת האדומה ${f1(topR)} מעלות מעל האופק.` : 'הקשת כולה מתחת לאופק.'}`;

  return (
    <SimShell
      fig={props.id}
      label={desc}
      canvasRef={canvasRef}
      aspect={4 / 3}
      live={live}
      tasks={tasks}
      onKeyDown={onKey}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        s.view === 'drop' ? (
          <>
            <span>
              <b class="q">b/R = {s.b.toFixed(2)}</b>
            </span>
            <span>
              אדום: <b class="q">φ = {f1(phR)}°</b> (לכל היותר {f1(deg(PHI_RED))}°)
            </span>
            <span>
              סגול: <b class="q">φ = {f1(phV)}°</b> (לכל היותר {f1(deg(PHI_VIOLET))}°)
            </span>
          </>
        ) : (
          <>
            <span>
              גובה השמש: <b class="q">{s.sun}°</b>
            </span>
            <span>
              ראש הקשת, אדום: <b class="q">{topR > 0 ? `${f1(topR)}°` : 'מתחת לאופק'}</b>
            </span>
            <span>
              ראש הקשת, סגול: <b class="q">{topV > 0 ? `${f1(topV)}°` : 'מתחת לאופק'}</b>
            </span>
          </>
        )
      }
      controls={
        <>
          <div class="group" role="group" aria-label="מה רואים">
            <Toggle label="טיפה אחת" on={s.view === 'drop'} onChange={() => setS({ ...s, view: 'drop' })} />
            <Toggle label="הצופה והשמיים" on={s.view === 'sky'} onChange={() => setS({ ...s, view: 'sky' })} />
          </div>
          {s.view === 'drop' ? (
            <>
              <Slider
                label="מרחק הקרן ממרכז הטיפה, b/R"
                min={0}
                max={0.99}
                step={0.01}
                value={s.b}
                format={(v) => v.toFixed(2)}
                onChange={(v) => {
                  setS({ ...s, b: v });
                  setLive(`b חלקי R שווה ${v.toFixed(2)}. האדום יוצא בזווית ${f1(deg(phi(N_RED, v)))} מעלות.`);
                }}
              />
              <div class="group" role="group" aria-label="צבעים">
                <Toggle label="אדום וסגול" on={s.colours === 'both'} onChange={() => setS({ ...s, colours: 'both' })} />
                <Toggle label="אדום" swatch={RED.css} on={s.colours === 'red'} onChange={() => setS({ ...s, colours: 'red' })} />
                <Toggle label="סגול" swatch={VIOLET.css} on={s.colours === 'violet'} onChange={() => setS({ ...s, colours: 'violet' })} />
              </div>
              <Toggle
                label="הרבה קרניים"
                on={s.many}
                onChange={(v) => {
                  setS({ ...s, many: v });
                  setLive(v ? 'ארבע עשרה קרניים מקבילות נכנסות לטיפה במרחקים שונים מהמרכז.' : 'קרן אחת.');
                }}
              />
            </>
          ) : (
            <Slider
              label="גובה השמש מעל האופק"
              min={0}
              max={60}
              step={1}
              value={s.sun}
              format={(v) => `${v}°`}
              onChange={(v) => {
                setS({ ...s, sun: v });
                setLive(`השמש ${v} מעלות מעל האופק. ${deg(PHI_RED) - v > 0 ? `ראש הקשת ${f1(deg(PHI_RED) - v)} מעלות מעל האופק.` : 'הקשת מתחת לאופק.'}`);
              }}
            />
          )}
          <Toggle label="ההפרש בין הצבעים בגודלו האמיתי" on={s.real} onChange={(v) => setS({ ...s, real: v })} />
        </>
      }
    />
  );
}
