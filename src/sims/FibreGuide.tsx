/**
 * An optical fibre for lesson 3.4, seen from the side, in two modes.
 *
 * `straight`: a glass core (n = 1.50) in a cladding whose index the student sets, inside an opaque coating.
 * A laser in the air sends one ray into the end face at an entry angle α. The ray zig-zags along the core
 * by total reflection while it meets the wall beyond the critical angle; past the acceptance angle it
 * leaks into the cladding at every bounce and the coating absorbs it. The acceptance cone is drawn at
 * the entry.
 *
 * `bent`: the fibre runs straight, then turns by 90° around a bend whose radius the student sets. A beam
 * of parallel rays fills the core. In a gentle bend every ray stays inside; in a tight one the rays near
 * the inner wall meet the outer wall below the critical angle and escape.
 *
 * All rays are traced with physics/refraction (partial reflections followed); the share of the light that
 * leaves the far end is printed under the figure. Steps drive it with { mode, alpha, nClad, bend }.
 */

import { useEffect, useState } from 'preact/hooks';
import { criticalAngle, deg, fibreAcceptance, rad, snell, traceRay, type Scene } from '~/physics/refraction';
import { lightGuide, minBendRadius, powerThrough } from '~/physics/tir';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, useFigureCanvas, type FrameInfo } from './core/canvas';
import { polyline } from './core/ink';
import { angleArc, indexTint, laser, medium, ray } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

type Mode = 'straight' | 'bent';
const N_CORE = 1.5;

const TASK_LABEL: Record<string, string> = {
  acceptance: 'מצאו את זווית הפגיעה הגדולה ביותר בקצה הסיב שבה הקרן עוד נשארת כולה בסיב.',
  leak: 'הגדילו את זווית הפגיעה בקצה הסיב הרבה מעבר לזווית הקבלה. לאן הולך האור?',
  bare: 'הורידו את המעטפת (מקדם שבירה 1.00) ושלחו את האור בזווית פגיעה של 60° לפחות בקצה הסיב.',
  bend: 'כופפו את הסיב בחדות עד שחלק מהאור בורח ממנו בעיקול.',
};

interface State {
  mode: Mode;
  /** entry angle in the air, from the fibre axis [deg] */
  alpha: number;
  /** index of the cladding; 1 means a bare fibre in air */
  nClad: number;
  /** inner radius of the bend [figure m] */
  bend: number;
}

export interface FibreGuideProps {
  id: string;
  mode?: Mode;
  alpha?: number;
  nClad?: number;
  bend?: number;
  tasks?: string[];
}

const initial = (p: FibreGuideProps): State => ({
  mode: p.mode ?? 'straight',
  alpha: p.alpha ?? 15,
  nClad: p.nClad ?? 1.4,
  bend: p.bend ?? 0.6,
});
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0+$/, '');
const isMode = (x: unknown): x is Mode => x === 'straight' || x === 'bent';

/** the guide, the rays and the scene for a state */
function build(s: State) {
  const bare = s.nClad <= 1.0001;
  const straight = s.mode === 'straight';
  const width = straight ? 0.16 : 0.14;
  const g = straight
    ? lightGuide({ x0: -0.85, y0: 0, straight: 1.95, width, clad: bare ? 0 : 0.05, bendRadius: 0, turn: 0, tail: 0 })
    : lightGuide({ x0: -0.85, y0: 0.45, straight: 0.62, width, clad: bare ? 0 : 0.04, bendRadius: s.bend, turn: Math.PI / 2, tail: 0.22, segments: 160 });
  const scene: Scene = {
    bodies: [{ poly: g.core, n: N_CORE }, ...g.cladding.map((poly) => ({ poly, n: s.nClad }))],
    ambient: 1,
    stops: g.jacket,
  };
  const a = rad(s.alpha);
  const d: Vec2 = [Math.cos(a), -Math.sin(a)];
  const e0 = g.entry[0];
  const e1 = g.entry[1];
  const aims: Vec2[] = straight
    ? [[(e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2]]
    : [-0.8, -0.4, 0, 0.4, 0.8].map((k) => [e0[0], (e0[1] + e1[1]) / 2 + (k * width) / 2] as Vec2);
  const back = 0.24;
  const rays = aims.map((p) => traceRay(scene, [p[0] - back * d[0], p[1] - back * d[1]], d, { partial: true, minPower: 0.01, maxDepth: 70, reach: 0.5 }));
  const out = rays.reduce((sum, segs) => sum + powerThrough(segs, g.exit, 1), 0) / rays.length;
  return { g, rays, out, aims, d, width };
}

export default function FibreGuide(props: FibreGuideProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => ({
          mode: isMode(st.mode) ? st.mode : prev.mode,
          alpha: typeof st.alpha === 'number' ? st.alpha : prev.alpha,
          nClad: typeof st.nClad === 'number' ? st.nClad : prev.nClad,
          bend: typeof st.bend === 'number' ? st.bend : prev.bend,
        })),
      ),
    [props.id],
  );

  /* ---- physics */
  const { g, rays, out, aims, d, width } = build(s);
  const crit = criticalAngle(N_CORE, s.nClad);
  const critDeg = crit === null ? null : deg(crit);
  const accDeg = deg(fibreAcceptance(N_CORE, s.nClad));
  const beta = deg(snell(1, N_CORE, rad(s.alpha))!);
  const wall = 90 - beta;
  const Rmin = minBendRadius(width, N_CORE, s.nClad);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.mode === 'straight') {
      if (accDeg < 89 && s.alpha <= accDeg && s.alpha >= accDeg - 1.5) mark('acceptance');
      if (accDeg < 80 && s.alpha >= accDeg + 8) mark('leak');
      if (s.nClad <= 1.0001 && s.alpha >= 60) mark('bare');
    } else if (s.bend < Rmin && out < 0.85) mark('bend');
  }, [s, props.id, props.tasks, accDeg, Rmin, out]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (x: number, y: number) => toScreen(view, x, y);
    for (const c of g.cladding) medium(ctx, c.map(([x, y]) => S(x, y)), indexTint(p.water, s.nClad), 'transparent');
    medium(ctx, g.core.map(([x, y]) => S(x, y)), indexTint(p.glassFill, N_CORE), p.ink3);
    // the opaque coating
    for (const [a, b] of g.jacket) polyline(ctx, [S(a[0], a[1]), S(b[0], b[1])], p.ink2, 3.5);
    // the axis
    polyline(ctx, g.axis.map(([x, y]) => S(x, y)), p.normal, 1, { dash: [6, 5] });

    for (const segs of rays) {
      for (const sg of segs) {
        const color = sg.kind === 'incident' ? p.ray : sg.kind === 'reflected' ? p.rayRefl : p.rayTrans;
        ray(ctx, S(sg.a[0], sg.a[1]), S(sg.b[0], sg.b[1]), { color, power: sg.power, width: 2.2, every: sg.power > 0.3 ? 110 : 0 });
      }
    }
    const mid: Vec2 = aims[Math.floor(aims.length / 2)];
    const M = S(mid[0], mid[1]);
    const Lp = S(mid[0] - 0.24 * d[0], mid[1] - 0.24 * d[1]);
    laser(ctx, p, Lp, Math.atan2(M[1] - Lp[1], M[0] - Lp[0]));

    if (s.mode === 'straight') {
      // the acceptance cone in the air, and the entry angle
      if (accDeg < 89) {
        for (const sg of [-1, 1]) {
          const a = rad(accDeg);
          const tip = S(mid[0] - 0.3 * Math.cos(a), mid[1] + sg * 0.3 * Math.sin(a));
          polyline(ctx, [M, tip], p.ink3, 1.2, { dash: [3, 4] });
        }
        const a = rad(accDeg);
        label(ctx, p, 'αmax', S(mid[0] - 0.33 * Math.cos(a), mid[1] - 0.33 * Math.sin(a))[0], S(mid[0] - 0.33 * Math.cos(a), mid[1] - 0.33 * Math.sin(a))[1] + 10, { color: p.ink2, size: 12 }, false);
      }
      if (s.alpha >= 3) angleArc(ctx, p, M, Math.PI, Math.atan2(Lp[1] - M[1], Lp[0] - M[0]), 40, p.ray, 'α');
    }
    // the far end
    label(ctx, p, `יוצא בקצה: ${Math.round(out * 100)}%`, view.w - 14, view.h - 16, { color: p.ink, size: 13, align: 'right' });
    const tag = S(-0.62, g.axis[0][1] + width / 2 + 0.13);
    label(ctx, p, g.cladding.length ? 'ליבה ומעטפת' : 'ליבה באוויר', tag[0], tag[1], { color: p.ink2, size: 12 });
    label(ctx, p, `ליבה: n = ${N_CORE.toFixed(2)}`, 14, view.h - 34, { color: p.ink2, size: 12, align: 'left', weight: 500 });
    label(ctx, p, `${g.cladding.length ? 'מעטפת' : 'אוויר'}: n = ${s.nClad.toFixed(2)}`, 14, view.h - 16, { color: p.ink2, size: 12, align: 'left', weight: 500 });
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 2.6, worldHeight: 1.62, animate: false });
  useEffect(invalidate, [s]);

  const bare = s.nClad <= 1.0001;
  const label_ =
    s.mode === 'straight'
      ? `סיב אופטי ישר: ליבה שמקדם השבירה שלה ${N_CORE} ו${bare ? 'סביבה של אוויר' : `מעטפת שמקדם השבירה שלה ${s.nClad.toFixed(2)}`}. קרן פוגעת בקצה הסיב בזווית ${fmt(s.alpha)} מעלות לציר, פוגעת בדופן בזווית ${fmt(wall)} מעלות, וזווית הגבול ${critDeg === null ? 'לא קיימת' : `${fmt(critDeg)} מעלות`}. ${Math.round(out * 100)} אחוזים מהאור יוצאים בקצה השני.`
      : `סיב אופטי שמתכופף ב־90 מעלות. הרדיוס הפנימי של העיקול גדול פי ${fmt(s.bend / width)} מרוחב הליבה, והרדיוס הקטן ביותר שעוד שומר את כל האור גדול ${Number.isFinite(Rmin) ? `פי ${fmt(Rmin / width)}` : 'לאין שיעור'} מרוחב הליבה. ${Math.round(out * 100)} אחוזים מהאור יוצאים בקצה השני.`;
  return (
    <SimShell
      fig={props.id}
      label={label_}
      canvasRef={canvasRef}
      aspect={1.6}
      live={live}
      tasks={tasks}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        s.mode === 'straight' ? (
          <>
            <span>
              <b class="q">α = {fmt(s.alpha)}°</b>
            </span>
            <span>
              זווית לציר בליבה: <b class="q">β = {fmt(beta)}°</b>
            </span>
            <span>
              פגיעה בדופן: <b class="q">{fmt(wall)}°</b>
            </span>
            <span>
              זווית הגבול: <b class="q">{critDeg === null ? 'אין' : `θc = ${fmt(critDeg)}°`}</b>
            </span>
            <span>
              זווית הקבלה: <b class="q">αmax = {fmt(accDeg)}°</b>
            </span>
            <span>
              יוצא בקצה: <b class="q">{Math.round(out * 100)}%</b>
            </span>
          </>
        ) : (
          <>
            <span>
              רדיוס העיקול: <b class="q">R = {fmt(s.bend / width)}·d</b>
            </span>
            <span>
              רדיוס מינימלי: <b class="q">{Number.isFinite(Rmin) ? `${fmt(Rmin / width)}·d` : '∞'}</b>
            </span>
            <span>
              (d רוחב הליבה)
            </span>
            <span>
              יוצא בקצה: <b class="q">{Math.round(out * 100)}%</b>
            </span>
          </>
        )
      }
      controls={
        <>
          <div class="group" role="group" aria-label="צורת הסיב">
            <Toggle label="סיב ישר" on={s.mode === 'straight'} onChange={() => setS({ ...s, mode: 'straight' })} />
            <Toggle label="סיב מכופף" on={s.mode === 'bent'} onChange={() => setS({ ...s, mode: 'bent' })} />
          </div>
          <Slider
            label="זווית הפגיעה בקצה α"
            min={0}
            max={80}
            step={1}
            value={s.alpha}
            format={(v) => `${fmt(v)}°`}
            onChange={(v) => {
              setS({ ...s, alpha: v });
              setLive(`זווית הפגיעה בקצה הסיב ${fmt(v)} מעלות. ${v <= accDeg ? 'הקרן נשארת בסיב.' : 'הקרן בורחת בהדרגה מהליבה.'}`);
            }}
          />
          <Slider
            label="מקדם השבירה של המעטפת"
            min={1}
            max={1.48}
            step={0.01}
            value={s.nClad}
            format={(v) => (v <= 1.0001 ? '1.00 (אין מעטפת)' : v.toFixed(2))}
            onChange={(v) => {
              setS({ ...s, nClad: Math.round(v * 100) / 100 });
              setLive(`מקדם השבירה של המעטפת ${v.toFixed(2)}, זווית הקבלה ${fmt(deg(fibreAcceptance(N_CORE, v)))} מעלות.`);
            }}
          />
          {s.mode === 'bent' && (
            <Slider
              label="רדיוס העיקול (ביחידות של רוחב הליבה)"
              min={0.07}
              max={0.8}
              step={0.007}
              value={s.bend}
              format={(v) => `${fmt(v / width)}·d`}
              onChange={(v) => {
                setS({ ...s, bend: v });
                setLive(`רדיוס העיקול פי ${fmt(v / width)} מרוחב הליבה.`);
              }}
            />
          )}
        </>
      }
    />
  );
}
