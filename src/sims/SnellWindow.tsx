/**
 * Snell's window, for lesson 4.4: what a diver at depth h sees when looking up at a calm surface.
 *
 * Light from the whole sky, from straight overhead down to the horizon, refracts at the surface and
 * reaches the eye inside a cone whose half-angle is the critical angle of water; on the surface the cone
 * cuts a circle of radius r = h·tan θc. Each sky ray is drawn with the share of the light that crosses
 * the surface (Fresnel), so the rim of the window is dimmer. Beyond the circle the eye receives no light
 * from above: it sees the bottom, reflected totally by the surface (shown on request).
 *
 * An inset shows the diver's view from below: the sky squeezed into a disc, with rings at 0°, 30° and
 * 60° above the horizon. Steps drive it with { h, mirror }.
 */

import { useEffect, useState } from 'preact/hooks';
import { criticalAngle, deg, rad, reflectance, snellWindowRadius } from '~/physics/refraction';
import { windowRadiusOf } from '~/physics/tir';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, useFigureCanvas, type FrameInfo } from './core/canvas';
import { polyline, withAlpha } from './core/ink';
import { angleArc, indexTint, normalLine, ray } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const N_WATER = 1.33;
/** world: the surface is y = SURF, the diver's eye at x = EYE_X; metres */
const SURF = 1.3;
const EYE_X = 0.6;
const FLOOR = -2.0;

const TASK_LABEL: Record<string, string> = {
  deeper: 'שלחו את הצולל לעומק של 2.4 מטרים לפחות. מה קרה לעיגול? ומה קרה לזווית הקונוס?',
  mirror: 'הציגו את הקרניים שמגיעות לעין מחוץ לעיגול. מאיפה הן באות?',
};

interface State {
  /** depth of the eye [m] */
  h: number;
  /** draw the rays that reach the eye from outside the window: the bottom, reflected totally */
  mirror: boolean;
}

export interface SnellWindowProps {
  id: string;
  h?: number;
  mirror?: boolean;
  tasks?: string[];
}

const initial = (p: SnellWindowProps): State => ({ h: p.h ?? 2, mirror: p.mirror ?? false });
const fmt = (x: number, d = 2) => x.toFixed(d).replace(/\.?0+$/, '');

const SKY = [1, 15, 30, 45, 60, 75, 90];

export default function SnellWindow(props: SnellWindowProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => ({
          h: typeof st.h === 'number' ? st.h : prev.h,
          mirror: typeof st.mirror === 'boolean' ? st.mirror : prev.mirror,
        })),
      ),
    [props.id],
  );

  const crit = criticalAngle(N_WATER, 1)!;
  const r = snellWindowRadius(s.h, N_WATER);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.h >= 2.4) mark('deeper');
    if (s.mirror) mark('mirror');
  }, [s, props.id, props.tasks]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (x: number, y: number) => toScreen(view, x, y);
    const eyeY = SURF - s.h;
    // sky and water
    const surfY = S(0, SURF)[1];
    ctx.fillStyle = indexTint(p.glassFill, 1);
    ctx.fillRect(0, 0, view.w, surfY);
    ctx.fillStyle = indexTint(p.water, N_WATER);
    ctx.fillRect(0, surfY, view.w, view.h - surfY);
    const floorY = S(0, FLOOR)[1];
    ctx.fillStyle = withAlpha(p.ink3, 0.25);
    ctx.fillRect(0, floorY, view.w, view.h - floorY);
    polyline(ctx, [[0, surfY], [view.w, surfY]], p.ink2, 1.5);

    const E = S(EYE_X, eyeY);
    normalLine(ctx, p, S(EYE_X, (SURF + eyeY) / 2), 0, 1, (s.h / 2) * view.ppm + 18);

    // the window on the surface: a bright band between the rims
    const a = S(EYE_X - r, SURF);
    const b = S(EYE_X + r, SURF);
    polyline(ctx, [a, b], p.ray, 5, { alpha: 0.55 });
    // the rest of the surface acts as a mirror seen from below
    polyline(ctx, [[0, surfY + 3], [a[0], surfY + 3]], p.ink, 2.5, { dash: [8, 5], alpha: 0.6 });
    polyline(ctx, [[b[0], surfY + 3], [view.w, surfY + 3]], p.ink, 2.5, { dash: [8, 5], alpha: 0.6 });

    // sky rays, from both sides: in the air at elevation e, in the water at φ from the vertical
    for (const e of SKY) {
      const T = 1 - reflectance(1, N_WATER, Math.PI / 2 - rad(e));
      for (const side of e === 90 ? [0] : [-1, 1]) {
        const px = EYE_X + side * windowRadiusOf(s.h, rad(e), N_WATER);
        const P = S(px, SURF);
        const L = 1.1;
        const src = S(px + side * L * Math.cos(rad(e)), SURF + L * Math.sin(rad(e)));
        ray(ctx, src, P, { color: p.ray, power: 1, width: 2, every: 0 });
        ray(ctx, P, E, { color: p.rayTrans, power: T, width: 2, every: e === 1 || e === 45 ? 70 : 0 });
      }
    }
    // the rim of the cone and the critical angle
    angleArc(ctx, p, E, -Math.PI / 2, Math.atan2(b[1] - E[1], b[0] - E[0]), 48, p.rayTrans, 'θc');

    if (s.mirror) {
      // light from the bottom, reflected totally, reaches the eye at 52°, 57° and 62° from the vertical
      for (const phiDeg of [52, 57, 62]) {
        const phi = rad(phiDeg);
        const px = EYE_X + s.h * Math.tan(phi);
        const t = (SURF - FLOOR) / Math.cos(phi);
        const src = S(px + t * Math.sin(phi), FLOOR);
        const P = S(px, SURF);
        ray(ctx, src, P, { color: p.ray, power: 1, width: 2, every: 80 });
        ray(ctx, P, E, { color: p.rayRefl, power: 1, width: 2, every: 80 });
      }
    }
    // the eye
    ctx.save();
    ctx.fillStyle = p.ink;
    ctx.beginPath();
    ctx.ellipse(E[0], E[1], 9, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    label(ctx, p, 'הצולל', E[0], E[1] + 20, { color: p.ink, size: 13 });
    label(ctx, p, `r = ${fmt(r)} m`, (a[0] + E[0]) / 2, surfY - 14, { color: p.ink, size: 13 }, false);
    label(ctx, p, `h = ${fmt(s.h)} m`, E[0] - 44, (E[1] + surfY) / 2, { color: p.ink, size: 13 }, false);
    label(ctx, p, 'אוויר', 14, 18, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, `מים, n = ${N_WATER}`, 14, surfY + 18, { color: p.ink2, size: 13, align: 'left' });

    // inset, bottom-left (the right side carries the rays reflected from outside the window): the view from below
    const R = Math.min(view.w * 0.13, view.h * 0.2);
    const cx = R + 30;
    const cy = view.h - R - 34;
    ctx.save();
    ctx.fillStyle = p.paper;
    ctx.strokeStyle = p.rule;
    ctx.fillRect(cx - R - 18, cy - R - 26, 2 * R + 36, 2 * R + 52);
    ctx.strokeRect(cx - R - 18, cy - R - 26, 2 * R + 36, 2 * R + 52);
    // outside the window: the reflected bottom; inside: the sky
    ctx.fillStyle = indexTint(p.water, 2.2);
    ctx.fillRect(cx - R - 12, cy - R - 8, 2 * R + 24, 2 * R + 16);
    ctx.fillStyle = indexTint(p.glassFill, 1.6);
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const ringR = (e: number) => (R * 0.85 * windowRadiusOf(1, rad(e), N_WATER)) / snellWindowRadius(1, N_WATER);
    for (const e of [0, 30, 60]) {
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = e === 0 ? 2 : 1;
      if (e !== 0) ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(cx, cy, ringR(e), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, `${e}°`, cx + ringR(e) * Math.cos(-Math.PI / 4) + 4, cy + ringR(e) * Math.sin(-Math.PI / 4) - 4, { color: p.ink, size: 11, weight: 700 }, false);
    }
    label(ctx, p, 'מבט מלמטה', cx, cy - R - 16, { color: p.ink, size: 12 });
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 7.6, worldHeight: 4.75, animate: false });
  useEffect(invalidate, [s]);

  return (
    <SimShell
      fig={props.id}
      label={`צולל בעומק ${fmt(s.h)} מטרים מביט למעלה. אור מכל השמיים מגיע לעינו בתוך קונוס שזווית הראש שלו ${fmt(2 * deg(crit), 1)} מעלות, דרך עיגול על פני המים שהרדיוס שלו ${fmt(r)} מטרים. ${s.mirror ? 'מחוץ לעיגול פני המים מחזירים אליו החזרה מלאה את האור מהקרקעית.' : ''} בתמונה הקטנה: השמיים כולם דחוסים לעיגול, והאופק על שפתו.`}
      canvasRef={canvasRef}
      aspect={1.6}
      live={live}
      tasks={tasks}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            <b class="q">h = {fmt(s.h)} m</b>
          </span>
          <span>
            זווית הגבול: <b class="q">θc = {fmt(deg(crit), 1)}°</b>
          </span>
          <span>
            רדיוס העיגול: <b class="q">r = {fmt(r)} m</b>
          </span>
          <span>
            זווית הראש של הקונוס: <b class="q">{fmt(2 * deg(crit), 1)}°</b>
          </span>
        </>
      }
      controls={
        <>
          <Slider
            label="העומק של עין הצולל"
            min={0.5}
            max={2.5}
            step={0.1}
            value={s.h}
            format={(v) => `${fmt(v)} m`}
            onChange={(v) => {
              const h = Math.round(v * 10) / 10;
              setS({ ...s, h });
              setLive(`עומק ${fmt(h)} מטרים, רדיוס העיגול ${fmt(snellWindowRadius(h, N_WATER))} מטרים.`);
            }}
          />
          <Toggle
            label="קרניים מחוץ לעיגול"
            on={s.mirror}
            onChange={(v) => {
              setS({ ...s, mirror: v });
              setLive(v ? 'מוצגות קרניים מהקרקעית שמוחזרות מפני המים.' : 'הקרניים מהקרקעית הוסתרו.');
            }}
          />
        </>
      }
    />
  );
}
