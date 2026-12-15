/**
 * Prisms of total reflection for lesson 4.4: a right-angle (45°–45°–90°) prism that turns a beam by 90°,
 * the same prism turned to send the beam back by 180°, and two prisms as a periscope.
 *
 * The beam meets every face it crosses at normal incidence and every face it is turned by at 45°. Whether
 * the turn is total depends on the critical angle of the prism against what surrounds it: the student
 * sets the index of the prism and may sink it in water. The rays are traced with physics/refraction
 * (partial reflections followed), so a leak at the turning face shows with its honest brightness.
 *
 * Steps drive it with { mode: 'turn90' | 'turn180' | 'periscope', n, ambient: 'air' | 'water' }.
 */

import { useEffect, useState } from 'preact/hooks';
import { criticalAngle, deg, traceRay, type Scene } from '~/physics/refraction';
import { minIndexForTotalReflection, powerThrough, rightPrism } from '~/physics/tir';
import type { Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, useFigureCanvas, type FrameInfo } from './core/canvas';
import { indexTint, medium, ray } from './core/optics';
import SimShell, { Slider, Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

type Mode = 'turn90' | 'turn180' | 'periscope';
type Ambient = 'air' | 'water';
const AMBIENT = { air: { he: 'אוויר', n: 1 }, water: { he: 'מים', n: 1.33 } } as const;
const MODES: { id: Mode; he: string }[] = [
  { id: 'turn90', he: 'סיבוב ב־90°' },
  { id: 'turn180', he: 'החזרה לאחור' },
  { id: 'periscope', he: 'פריסקופ' },
];

const TASK_LABEL: Record<string, string> = {
  leak: 'הקטינו את מקדם השבירה של המנסרה עד שחלק מהאור יוצא דרך היתר.',
  threshold: 'מצאו את מקדם השבירה הקטן ביותר שבו המנסרה עוד מחזירה את כל האור.',
  water: 'השקיעו מנסרת זכוכית (n = 1.50) במים. מה קרה לאלומה?',
};

interface State {
  mode: Mode;
  n: number;
  ambient: Ambient;
}

export interface TirPrismProps {
  id: string;
  mode?: Mode;
  n?: number;
  ambient?: Ambient;
  tasks?: string[];
}

const initial = (p: TirPrismProps): State => ({ mode: p.mode ?? 'turn90', n: p.n ?? 1.5, ambient: p.ambient ?? 'air' });
const fmt = (x: number, d = 1) => x.toFixed(d).replace(/\.0+$/, '');
const isMode = (x: unknown): x is Mode => x === 'turn90' || x === 'turn180' || x === 'periscope';

/** the prisms, the beam (start points, all heading along `dir`) and the face the beam should leave by */
interface Layout {
  prisms: Vec2[][];
  starts: Vec2[];
  dir: Vec2;
  exit: [Vec2, Vec2];
  /** segments that count as "out": at least this many interfaces met */
  minDepth: number;
}

function layout(mode: Mode): Layout {
  const beam = (y0: number, y1: number, k = 5): Vec2[] => Array.from({ length: k }, (_, i) => [-1.15, y0 + ((y1 - y0) * i) / (k - 1)] as Vec2);
  if (mode === 'turn90') {
    const L = 0.72;
    const c: Vec2 = [-0.36, -0.26];
    return { prisms: [rightPrism(c, L, 0)], starts: beam(-0.16, 0.24), dir: [1, 0], exit: [c, [c[0] + L, c[1]]], minDepth: 3 };
  }
  if (mode === 'turn180') {
    const h = 0.46;
    const x0 = -0.1;
    return {
      prisms: [rightPrism([x0 + h, 0], h * Math.SQRT2, (3 * Math.PI) / 4)],
      starts: beam(0.08, 0.36),
      dir: [1, 0],
      exit: [
        [x0, -h],
        [x0, h],
      ],
      minDepth: 4,
    };
  }
  const L = 0.4;
  const top: Vec2 = [-0.3, 0.27];
  const bot: Vec2 = [0.1, -0.27];
  return {
    prisms: [rightPrism(top, L, 0), rightPrism(bot, L, Math.PI)],
    starts: beam(0.33, 0.59, 4),
    dir: [1, 0],
    exit: [bot, [bot[0], bot[1] - L]],
    minDepth: 7,
  };
}

export default function TirPrism(props: TirPrismProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => ({
          mode: isMode(st.mode) ? st.mode : prev.mode,
          n: typeof st.n === 'number' ? st.n : prev.n,
          ambient: st.ambient === 'air' || st.ambient === 'water' ? st.ambient : prev.ambient,
        })),
      ),
    [props.id],
  );

  /* ---- trace the beam */
  const nA = AMBIENT[s.ambient].n;
  const lay = layout(s.mode);
  const scene: Scene = { bodies: lay.prisms.map((poly) => ({ poly, n: s.n })), ambient: nA };
  const traces = lay.starts.map((o) => traceRay(scene, o, lay.dir, { partial: true, minPower: 0.012, reach: 1.6, maxDepth: 14 }));
  const out =
    traces.reduce(
      (sum, segs) =>
        sum +
        powerThrough(
          segs.filter((g) => g.depth >= lay.minDepth - 1),
          lay.exit,
          nA,
        ),
      0,
    ) / traces.length;
  const crit = criticalAngle(s.n, nA);
  const critDeg = crit === null ? null : deg(crit);
  const total = critDeg !== null && critDeg <= 45;
  const nMin = minIndexForTotalReflection(Math.PI / 4, nA);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (s.ambient === 'air' && s.n < nMin - 0.02) mark('leak');
    if (s.ambient === 'air' && s.n >= nMin && s.n <= nMin + 0.011) mark('threshold');
    if (s.ambient === 'water' && Math.abs(s.n - 1.5) < 0.005) mark('water');
  }, [s, props.id, props.tasks, nMin]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const S = (x: number, y: number) => toScreen(view, x, y);
    ctx.fillStyle = indexTint(p.water, nA);
    ctx.fillRect(0, 0, view.w, view.h);
    if (s.mode === 'periscope') {
      // the tube of the periscope, so the two prisms read as one instrument
      ctx.save();
      ctx.strokeStyle = p.ink3;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      const a = S(-0.34, 0.7);
      const b = S(0.14, -0.7);
      ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      ctx.restore();
    }
    for (const poly of lay.prisms) medium(ctx, poly.map(([x, y]) => S(x, y)), indexTint(p.glassFill, s.n), p.ink2);
    for (const segs of traces) {
      for (const g of segs) {
        const color = g.kind === 'incident' ? p.ray : g.kind === 'reflected' ? p.rayRefl : p.rayTrans;
        ray(ctx, S(g.a[0], g.a[1]), S(g.b[0], g.b[1]), { color, power: g.power, width: 2.2, every: g.power > 0.3 ? 80 : 0 });
      }
    }
    // a laser block at the start of the beam
    const st = lay.starts;
    const top = S(st[st.length - 1][0], st[st.length - 1][1]);
    const bot = S(st[0][0], st[0][1]);
    ctx.save();
    ctx.fillStyle = p.ink;
    ctx.fillRect(top[0] - 26, top[1] - 8, 26, bot[1] - top[1] + 16);
    ctx.restore();
    label(ctx, p, AMBIENT[s.ambient].he, 14, view.h - 34, { color: p.ink2, size: 13, align: 'left' });
    label(ctx, p, `n = ${nA.toFixed(2)}`, 14, view.h - 16, { color: p.ink2, size: 12, align: 'left', weight: 500 }, false);
    // the prism's index goes with the ambient's, bottom left: inside the prism it sat on the rays
    label(ctx, p, `מנסרה: n = ${s.n.toFixed(2)}`, 14, view.h - 54, { color: p.ink, size: 13, align: 'left', weight: 500 });
    if (s.mode === 'periscope') label(ctx, p, 'אל העין', S(0.62, -0.47)[0], S(0.62, -0.47)[1] + 22, { color: p.ink2, size: 13 });
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, { worldWidth: 2.5, worldHeight: 1.56, animate: false });
  useEffect(invalidate, [s]);

  const modeHe = MODES.find((m) => m.id === s.mode)!.he;
  const verdict = total
    ? 'הזווית 45° גדולה מזווית הגבול, ולכן האלומה מוחזרת כולה.'
    : critDeg === null
      ? 'מקדם השבירה של המנסרה אינו גדול מזה של הסביבה, ולכן אין החזרה מלאה, ורוב האור יוצא מהיתר.'
      : `זווית הגבול ${fmt(critDeg)} מעלות, גדולה מ־45, ולכן חלק מהאור יוצא דרך היתר.`;
  return (
    <SimShell
      fig={props.id}
      label={`${modeHe}: מנסרה ישרת זווית שמקדם השבירה שלה ${s.n.toFixed(2)}, ב${AMBIENT[s.ambient].he}. האלומה פוגעת בפאה המחזירה בזווית פגיעה של 45 מעלות. ${verdict} ממשיך בכיוון החדש: ${Math.round(out * 100)} אחוזים מהאור.`}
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
            זווית הפגיעה בפאה המחזירה: <b class="q">45°</b>
          </span>
          <span>
            זווית הגבול: <b class="q">{critDeg === null ? 'אין' : `${fmt(critDeg)}°`}</b>
          </span>
          <span>
            ממשיך בכיוון החדש: <b class="q">{Math.round(out * 100)}%</b>
          </span>
          <span>
            מקדם שבירה מינימלי להחזרה מלאה: <b class="q">{nMin.toFixed(2)}</b>
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="סידור המנסרות">
            {MODES.map((m) => (
              <Toggle key={m.id} label={m.he} on={s.mode === m.id} onChange={() => setS({ ...s, mode: m.id })} />
            ))}
          </div>
          <Slider
            label="מקדם השבירה של המנסרה"
            min={1.2}
            max={2}
            step={0.01}
            value={s.n}
            format={(v) => v.toFixed(2)}
            onChange={(v) => {
              setS({ ...s, n: Math.round(v * 100) / 100 });
              const c = criticalAngle(v, nA);
              setLive(`מקדם השבירה ${v.toFixed(2)}. ${c === null ? 'אין זווית גבול.' : `זווית הגבול ${fmt(deg(c))} מעלות.`}`);
            }}
          />
          <div class="group" role="group" aria-label="מה מקיף את המנסרה">
            <span class="group-label">מסביב:</span>
            {(['air', 'water'] as const).map((a) => (
              <Toggle key={a} label={AMBIENT[a].he} on={s.ambient === a} onChange={() => setS({ ...s, ambient: a })} />
            ))}
          </div>
        </>
      }
    />
  );
}
