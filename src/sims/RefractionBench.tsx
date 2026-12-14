/**
 * The refraction bench of lesson 3.1, in two modes.
 *
 * `interface`: a laser at a flat boundary between two media the student picks. The incident ray, the
 * reflected ray and the refracted ray are drawn with their angles to the normal; their brightness is
 * the share of the power each carries (Fresnel, from physics/refraction). The laser is dragged around
 * the hit point, or turned with the arrow keys, and may shine from either side.
 *
 * `rod`: a top view of a round glass rod standing in a liquid whose index the student sets. Parallel
 * rays cross the rod; they bend at its edges and the edges glint by reflection. When the indices match
 * the rays go straight and the edge stops reflecting: the rod "disappears".
 *
 * Steps drive it with { top, bottom, angle, from } (interface) or { liquid } (rod).
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { deg, rad, reflectance, snell, traceRay, type Body, type Scene } from '~/physics/refraction';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo } from './core/canvas';
import { withAlpha } from './core/ink';
import { angleArc, indexTint, laser, medium, normalLine, ray } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

export const MEDIA = {
  air: { he: 'אוויר', n: 1.0 },
  water: { he: 'מים', n: 1.33 },
  glycerol: { he: 'גליצרול', n: 1.47 },
  glass: { he: 'זכוכית', n: 1.5 },
  diamond: { he: 'יהלום', n: 2.42 },
} as const;
export type MediumId = keyof typeof MEDIA;
const MEDIUM_IDS = Object.keys(MEDIA) as MediumId[];

/** the rod of the `rod` mode: borosilicate glass, as in the classic demonstration */
const ROD_N = 1.47;
const ROD_R = 0.26;

const TASK_LABEL: Record<string, string> = {
  normal: 'שלחו את האלומה בניצב לגבול, בזווית פגיעה 0.',
  toward: 'מצאו מצב שבו הקרן השבורה מתקרבת לאנך.',
  away: 'מצאו מצב שבו הקרן השבורה מתרחקת מהאנך.',
  same: 'בחרו אותו חומר משני צידי הגבול. מה קרה לקרן המוחזרת?',
  match: 'כוונו את מקדם השבירה של הנוזל עד שהמוט כמעט נעלם.',
  denser: 'העלו את מקדם השבירה של הנוזל מעל זה של המוט. לאן נוטות הקרניים עכשיו?',
};

type From = 'above' | 'below';

interface State {
  top: MediumId;
  bottom: MediumId;
  /** incidence angle [deg], signed: positive puts the laser on the left */
  angle: number;
  from: From;
  /** rod mode: index of the liquid */
  liquid: number;
}

export interface RefractionBenchProps {
  id: string;
  mode?: 'interface' | 'rod';
  top?: MediumId;
  bottom?: MediumId;
  angle?: number;
  from?: From;
  liquid?: number;
  /** let the student pick the media (interface mode) */
  pickMedia?: boolean;
  tasks?: string[];
}

const initial = (p: RefractionBenchProps): State => ({
  top: p.top ?? 'air',
  bottom: p.bottom ?? 'water',
  angle: p.angle ?? 40,
  from: p.from ?? 'above',
  liquid: p.liquid ?? 1.0,
});

const clampAngle = (a: number) => Math.max(-85, Math.min(85, Math.round(a)));
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0$/, '');
const isMedium = (x: unknown): x is MediumId => typeof x === 'string' && x in MEDIA;

/** world geometry: the boundary is y = 0, the ray hits the origin, the laser sits at radius LASER_R */
const LASER_R = 0.62;
const OUT_R = 0.72;

export default function RefractionBench(props: RefractionBenchProps) {
  const mode = props.mode ?? 'interface';
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [focused, setFocused] = useState(false);
  const drag = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          top: isMedium(st.top) ? st.top : prev.top,
          bottom: isMedium(st.bottom) ? st.bottom : prev.bottom,
          angle: typeof st.angle === 'number' ? clampAngle(st.angle) : prev.angle,
          from: st.from === 'above' || st.from === 'below' ? st.from : prev.from,
          liquid: typeof st.liquid === 'number' ? st.liquid : prev.liquid,
        }));
      }),
    [props.id],
  );

  /* ---- the physics of the current state */
  const n1 = s.from === 'above' ? MEDIA[s.top].n : MEDIA[s.bottom].n;
  const n2 = s.from === 'above' ? MEDIA[s.bottom].n : MEDIA[s.top].n;
  const th1 = rad(Math.abs(s.angle));
  const th2 = snell(n1, n2, th1);
  const R = reflectance(n1, n2, th1);

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (mode === 'interface') {
      if (s.angle === 0 && n1 !== n2) mark('normal');
      if (th2 !== null && Math.abs(s.angle) >= 10 && th2 < th1 - rad(1)) mark('toward');
      if (th2 !== null && Math.abs(s.angle) >= 10 && th2 > th1 + rad(1)) mark('away');
      if (s.top === s.bottom) mark('same');
    } else {
      if (Math.abs(s.liquid - ROD_N) < 0.006) mark('match');
      if (s.liquid > ROD_N + 0.05) mark('denser');
    }
  }, [s, props.id, props.tasks, mode, n1, n2, th1, th2]);

  /* ---- rod mode scene */
  const rodScene = (): Scene => {
    const poly: Vec2[] = [];
    for (let i = 0; i < 160; i++) {
      const a = (2 * Math.PI * i) / 160;
      poly.push([ROD_R * Math.cos(a), ROD_R * Math.sin(a)]);
    }
    const rod: Body = { poly, n: ROD_N };
    return { bodies: [rod], ambient: s.liquid };
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (x: number, y: number) => toScreen(view, x, y);
    if (mode === 'rod') {
      // the liquid fills the beaker; the rod is a disc
      ctx.fillStyle = indexTint(p.water, s.liquid);
      ctx.fillRect(0, 0, view.w, view.h);
      const scene = rodScene();
      const pts = scene.bodies[0].poly.map(([x, y]) => S(x, y));
      // the rod tint fades as the indices meet: what we see of a glass rod is the light it bends and reflects
      const contrast = Math.min(1, Math.abs(ROD_N - s.liquid) / 0.25);
      medium(ctx, pts, withAlpha(p.glassFill, 0.15 + 0.85 * contrast), withAlpha(p.ink2, 0.08 + 0.92 * contrast));
      for (let k = -9; k <= 9; k++) {
        const y = k * 0.035;
        const segs = traceRay(scene, [-1.2, y], [1, 0], { reach: 2.6 });
        for (const seg of segs) ray(ctx, S(seg.a[0], seg.a[1]), S(seg.b[0], seg.b[1]), { color: seg.depth === 0 ? p.ray : p.rayTrans, width: 1.6, every: seg.depth === 0 ? 120 : 0 });
      }
      // edge glint: the share reflected at normal incidence, exaggerated ×20 so 0.4% is still visible
      const r0 = reflectance(s.liquid, ROD_N, 0);
      ctx.save();
      ctx.strokeStyle = withAlpha('#ffffff', Math.min(0.9, r0 * 20));
      ctx.lineWidth = 3;
      ctx.beginPath();
      const c = S(0, 0);
      ctx.arc(c[0], c[1], ROD_R * view.ppm, Math.PI * 0.6, Math.PI * 1.4);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, 'הנוזל', 14, 18, { color: p.ink2, size: 13, align: 'left' });
      label(ctx, p, `n = ${fmt(s.liquid, 2)}`, 14, 36, { color: p.ink2, size: 12, align: 'left', weight: 500 }, false);
      label(ctx, p, `n = ${ROD_N}`, c[0], c[1], { color: p.ink, size: 13 }, false);
      return;
    }

    // ---- interface mode
    const yTop = 0;
    medium(ctx, [S(-2, 2), S(2, 2), S(2, yTop), S(-2, yTop)], indexTint(p.glassFill, MEDIA[s.top].n), 'transparent');
    medium(ctx, [S(-2, yTop), S(2, yTop), S(2, -2), S(-2, -2)], indexTint(p.water, MEDIA[s.bottom].n), 'transparent');
    // the boundary is drawn only where there is one: same medium on both sides leaves no line
    if (s.top !== s.bottom) {
      ctx.save();
      ctx.strokeStyle = p.ink2;
      ctx.lineWidth = 1.5;
      const [ax, ay] = S(-2, 0);
      const [bx, by] = S(2, 0);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.restore();
    }
    const O = S(0, 0);
    normalLine(ctx, p, O, 0, 1, view.h * 0.46);

    const sgn = s.angle >= 0 ? 1 : -1;
    const up = s.from === 'above' ? 1 : -1;
    // laser on the incoming side, ray toward O
    const Lw: Vec2 = [-sgn * LASER_R * Math.sin(th1), up * LASER_R * Math.cos(th1)];
    const Lpt = S(Lw[0], Lw[1]);
    ray(ctx, Lpt, O, { color: p.ray, power: 1 });
    const reflW: Vec2 = [sgn * OUT_R * Math.sin(th1), up * OUT_R * Math.cos(th1)];
    ray(ctx, O, S(reflW[0], reflW[1]), { color: p.rayRefl, power: R });
    let transPt: readonly [number, number] | null = null;
    if (th2 !== null) {
      const tW: Vec2 = [sgn * OUT_R * Math.sin(th2), -up * OUT_R * Math.cos(th2)];
      transPt = S(tW[0], tW[1]);
      ray(ctx, O, transPt, { color: p.rayTrans, power: 1 - R });
    }
    laser(ctx, p, Lpt, Math.atan2(O[1] - Lpt[1], O[0] - Lpt[0]), focused);

    // angle arcs, measured from the normal on each ray's own side
    if (Math.abs(s.angle) >= 2) {
      const nIn = up > 0 ? -Math.PI / 2 : Math.PI / 2;
      const nOut = -nIn;
      const ang = (pt: readonly [number, number]) => Math.atan2(pt[1] - O[1], pt[0] - O[0]);
      const rr = S(reflW[0], reflW[1]);
      angleArc(ctx, p, O, nIn, ang(Lpt), 46, p.ray, 'θ₁');
      angleArc(ctx, p, O, nIn, ang(rr), 34, p.rayRefl, "θ₁'");
      if (transPt) angleArc(ctx, p, O, nOut, ang(transPt), 46, p.rayTrans, 'θ₂');
    }
    // medium names in the corners
    // top-left and bottom-left: the top-right corner belongs to the reset and fullscreen buttons
    label(ctx, p, MEDIA[s.top].he, 14, 18, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, `n = ${MEDIA[s.top].n.toFixed(2)}`, 14, 36, { color: p.ink2, size: 12, align: 'left', weight: 500 }, false);
    label(ctx, p, MEDIA[s.bottom].he, 14, view.h - 34, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, `n = ${MEDIA[s.bottom].n.toFixed(2)}`, 14, view.h - 16, { color: p.ink2, size: 12, align: 'left', weight: 500 }, false);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: 2, worldHeight: 1.5, animate: false });
  useEffect(invalidate, [s, focused, mode]);

  const setAngle = (a: number) => {
    const angle = clampAngle(a);
    setS((prev) => ({ ...prev, angle }));
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    if (mode !== 'interface') return;
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const [wx, wy] = toWorld(v, e.clientX - r.left, e.clientY - r.top);
    if (phase === 'down') {
      drag.current = true;
      c.setPointerCapture(e.pointerId);
    }
    if (phase === 'up') {
      drag.current = false;
      setLive(`זווית הפגיעה ${Math.abs(s.angle)} מעלות.`);
      return;
    }
    if (!drag.current) return;
    // the laser stays on its side: a drag across the boundary moves it to the edge, not through
    const up = s.from === 'above' ? 1 : -1;
    const along = Math.max(0.02, wy * up);
    setAngle(deg(Math.atan2(-wx, along)));
  };

  const onKey = (e: KeyboardEvent) => {
    if (mode !== 'interface') return;
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') setAngle(s.angle + step);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') setAngle(s.angle - step);
    else return;
    e.preventDefault();
  };

  const pickGroup = (which: 'top' | 'bottom') => (
    <div class="group" role="group" aria-label={which === 'top' ? 'החומר למעלה' : 'החומר למטה'}>
      <span class="group-label">{which === 'top' ? 'למעלה:' : 'למטה:'}</span>
      {MEDIUM_IDS.map((m) => (
        <Toggle
          key={m}
          label={MEDIA[m].he}
          on={s[which] === m}
          onChange={() => {
            setS({ ...s, [which]: m });
            setLive(`${which === 'top' ? 'למעלה' : 'למטה'}: ${MEDIA[m].he}, מקדם שבירה ${MEDIA[m].n}.`);
          }}
        />
      ))}
    </div>
  );

  if (mode === 'rod') {
    const r0 = reflectance(s.liquid, ROD_N, 0);
    return (
      <SimShell
        fig={props.id}
        label={`מבט מלמעלה על מוט זכוכית עגול שמקדם השבירה שלו ${ROD_N}, בתוך נוזל שמקדם השבירה שלו ${fmt(s.liquid, 2)}. קרניים מקבילות עוברות דרך המוט ${Math.abs(s.liquid - ROD_N) < 0.006 ? 'בלי לשנות כיוון' : 'ומשנות כיוון בשפתו'}.`}
        canvasRef={canvasRef}
        aspect={4 / 3}
        live={live}
        tasks={tasks}
        onReset={() => {
          setS(initial(props));
          setLive('האיור אופס.');
        }}
        readout={
          <>
            <span>
              הנוזל: <b class="q">n = {fmt(s.liquid, 2)}</b>
            </span>
            <span>
              המוט: <b class="q">n = {ROD_N}</b>
            </span>
            <span>
              מוחזר בשפת המוט (בפגיעה ניצבת): <b class="q">{fmt(r0 * 100, 2)}%</b>
            </span>
          </>
        }
        controls={
          <>
            <Slider
              label="מקדם השבירה של הנוזל"
              min={1}
              max={1.8}
              step={0.01}
              value={s.liquid}
              format={(v) => v.toFixed(2)}
              onChange={(v) => {
                setS({ ...s, liquid: v });
                setLive(`מקדם השבירה של הנוזל ${v.toFixed(2)}.`);
              }}
            />
            <div class="group" role="group" aria-label="נוזלים מוכנים">
              {(
                [
                  ['אוויר', 1.0],
                  ['מים', 1.33],
                  ['גליצרול', 1.47],
                ] as const
              ).map(([he, n]) => (
                <Toggle key={he} label={he} on={Math.abs(s.liquid - n) < 0.001} onChange={() => setS({ ...s, liquid: n })} />
              ))}
            </div>
          </>
        }
      />
    );
  }

  const nTop = MEDIA[s.top].n;
  const nBottom = MEDIA[s.bottom].n;
  const desc =
    th2 === null
      ? 'אין קרן שבורה: כל האור מוחזר.'
      : `הקרן השבורה יוצאת בזווית ${fmt(deg(th2))} מעלות מהאנך, ${th2 < th1 - 1e-6 ? 'קרוב יותר לאנך' : th2 > th1 + 1e-6 ? 'רחוק יותר מהאנך' : 'באותה זווית'}.`;
  return (
    <SimShell
      fig={props.id}
      label={`גבול בין ${MEDIA[s.top].he} למעלה ל${MEDIA[s.bottom].he} למטה. אלומה מגיעה ${s.from === 'above' ? 'מלמעלה' : 'מלמטה'} בזווית פגיעה ${Math.abs(s.angle)} מעלות. ${desc}`}
      canvasRef={canvasRef}
      aspect={4 / 3}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => {
        setFocused(true);
        onPointer(e, 'down');
      }}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      readout={
        <>
          <span>
            <b class="q">θ₁ = {Math.abs(s.angle)}°</b>
          </span>
          <span>
            <b class="q">θ₂ = {th2 === null ? '—' : `${fmt(deg(th2))}°`}</b>
          </span>
          <span>
            מוחזר: <b class="q">{fmt(R * 100)}%</b>
          </span>
          <span>
            <b class="q">
              n<sub>1</sub> = {n1.toFixed(2)}, n<sub>2</sub> = {n2.toFixed(2)}
            </b>
          </span>
        </>
      }
      controls={
        <>
          <Slider
            label="זווית הפגיעה"
            min={-85}
            max={85}
            step={1}
            value={s.angle}
            format={(v) => `${Math.abs(v)}°`}
            onChange={(v) => {
              setAngle(v);
              setLive(`זווית הפגיעה ${Math.abs(v)} מעלות.`);
            }}
          />
          <div class="group" role="group" aria-label="מאיזה צד מגיע האור">
            <Toggle label="האור מלמעלה" on={s.from === 'above'} onChange={() => setS({ ...s, from: 'above' })} />
            <Toggle label="האור מלמטה" on={s.from === 'below'} onChange={() => setS({ ...s, from: 'below' })} />
          </div>
          {props.pickMedia !== false && (
            <>
              {pickGroup('top')}
              {pickGroup('bottom')}
            </>
          )}
          {nTop === nBottom && s.top !== s.bottom && <p class="hint">שני החומרים בעלי אותו מקדם שבירה.</p>}
        </>
      }
    />
  );
}

