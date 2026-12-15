/**
 * A dark room seen from above (lesson 1.1). The walls are painted black, so the only light is the lamp's.
 * In the room stand a mirror, a white board, a black board, a pane of clear glass and a pane of frosted
 * glass. The student switches the lamp on and off, drags the lamp, drags the eye and turns it (drag the
 * small handle in front of it, or use the keyboard).
 *
 * Rays are drawn from the lamp to every object it lights, and from an object on to the eye when its light
 * reaches the eye. A list under the figure says, for the lamp and for every object, whether the eye sees it
 * and why (physics/seeing sightOf, sightOfLamp): the reason is always in words, never colour-only.
 *
 * Steps drive it with { lamp: boolean, eye: [x, y], gaze: deg, at: [x, y] (the lamp) }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { reflectDir } from '~/physics/mirror';
import {
  SURFACES, VIEW_HALF, itemNormal, sightOf, sightOfLamp, type RoomItem, type Sight, type SightReason,
} from '~/physics/seeing';
import { add, norm, scale, sub, type Vec2 } from '~/physics/vec';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { toScreen, toWorld, useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { eyeGlyph, lampGlyph, medium, mirrorGlyph, opaqueBody, ray, type Pt } from './core/optics';
import SimShell, { Toggle, type TaskDef } from './core/SimShell';
import { label } from './core/text';

const TASK_LABEL: Record<string, string> = {
  dark: 'כבו את המנורה. מה העין רואה עכשיו?',
  away: 'הדליקו את המנורה, וסובבו את העין כך שהלוח הלבן ייעלם ממנה, אף שהוא מואר.',
  glint: 'מצאו מקום שממנו העין רואה את המנורה במראה.',
  blur: 'הסתכלו על המנורה דרך הזכוכית העמומה.',
  shade: 'גררו את המנורה כך שהלוח הלבן לא יקבל ממנה אור.',
};

/** the room: x −3 … 3, y −2 … 2 [m] */
const RX = 3;
const RY = 2;
const W = 6.5;
const H = 4.5;

const ITEMS: RoomItem[] = [
  { id: 'mirror', material: 'mirror', a: [1.5, 1.92], b: [0.3, 1.92] },
  { id: 'white', material: 'white', a: [2.3, -0.7], b: [2.3, 0.7] },
  { id: 'black', material: 'black', a: [-0.9, -1.92], b: [0.5, -1.92] },
  { id: 'glass', material: 'glass', a: [-0.7, 0.2], b: [-0.7, 1.3] },
  { id: 'frosted', material: 'frosted', a: [1.3, -1.6], b: [1.3, -0.4] },
];

const NAME: Record<string, string> = {
  lamp: 'המנורה',
  mirror: 'המראה',
  white: 'הלוח הלבן',
  black: 'הלוח השחור',
  glass: 'הזכוכית השקופה',
  frosted: 'הזכוכית העמומה',
};
const TAG: Record<string, string> = {
  mirror: 'מראה',
  white: 'לוח לבן',
  black: 'לוח שחור',
  glass: 'זכוכית שקופה',
  frosted: 'זכוכית עמומה',
};

/** Why the eye does or does not see a thing, in words. */
function why(id: string, s: Sight): string {
  const r: SightReason = s.reason;
  if (id === 'lamp') {
    if (r === 'dark') return 'לא נראית: היא כבויה, ושום אור לא יוצא ממנה.';
    if (r === 'hidden') return 'לא נראית: גוף אטום מסתיר אותה מהעין.';
    if (r === 'away') return 'לא נראית: אור ממנה מגיע עד העין, אבל העין מופנית לכיוון אחר.';
    return s.blurred ? 'רק כתם בהיר ומטושטש: האור ממנה עובר דרך הזכוכית העמומה ומתפזר.' : 'נראית: היא מקור אור, ואור ממנה נכנס ישר לעין.';
  }
  switch (r) {
    case 'dark':
      return 'לא נראה: המנורה כבויה, ושום אור לא מגיע ממנו לעין.';
    case 'unlit':
      return 'לא נראה: אור מהמנורה לא מגיע אליו, ולכן גם ממנו לא יוצא אור.';
    case 'hidden':
      return 'לא נראה: האור שלו לא יכול להגיע לעין (גוף אטום באמצע, או שהעין מאחוריו).';
    case 'away':
      return 'לא נראה: האור שלו מגיע עד העין, אבל העין מופנית לכיוון אחר.';
    case 'elsewhere':
      return 'מוארת, אבל היא מחזירה את אור המנורה לכיוון אחד, והעין לא נמצאת בו.';
    case 'glint':
      return `בוהק: העין רואה את המנורה ${id === 'mirror' ? 'במראה' : 'בזכוכית'}.`;
    case 'faint':
      return id === 'black' ? 'נראה כהה: הוא בולע כמעט את כל האור, ומחזיר רק מעט.' : 'כמעט לא נראית: רוב האור עובר דרכה, ומעט מאוד מוחזר ממנה.';
    case 'seen':
    default:
      if (id === 'frosted') return 'נראית זוהרת: היא מעבירה את האור ומפזרת אותו לכל הכיוונים.';
      return `נראה${s.blurred ? ' מטושטש, דרך הזכוכית העמומה' : ''}: אור מהמנורה מוחזר ממנו לכל הכיוונים, וחלק ממנו נכנס לעין.`;
  }
}
const seenNow = (r: SightReason) => r === 'seen' || r === 'glint' || r === 'faint';

interface State {
  lamp: boolean;
  at: Vec2;
  eye: Vec2;
  /** gaze direction [deg], 0 = +x, counter-clockwise */
  gaze: number;
}

export interface SeeingRoomProps {
  id: string;
  lamp?: boolean;
  at?: [number, number];
  eye?: [number, number];
  gaze?: number;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r2 = (x: number) => Math.round(x * 100) / 100;
const inRoom = (p: Vec2): Vec2 => [clamp(r2(p[0]), -RX + 0.25, RX - 0.25), clamp(r2(p[1]), -RY + 0.25, RY - 0.25)];
const wrap = (d: number) => {
  let x = Math.round(d) % 360;
  if (x > 180) x -= 360;
  if (x <= -180) x += 360;
  return x;
};
const isVec = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number');
const HANDLE = 0.5;
const handleOf = (s: State): Vec2 => add(s.eye, scale([Math.cos((s.gaze * Math.PI) / 180), Math.sin((s.gaze * Math.PI) / 180)], HANDLE));

const initial = (p: SeeingRoomProps): State => ({
  lamp: p.lamp ?? true,
  at: inRoom(p.at ?? [-2.1, 0.4]),
  eye: inRoom(p.eye ?? [0.6, -0.5]),
  gaze: wrap(p.gaze ?? 0),
});

/** Where a ray from p along d leaves the room (the black walls absorb it there). */
function toWall(p: Vec2, d: Vec2): Vec2 {
  const ts = [
    d[0] > 1e-9 ? (RX - p[0]) / d[0] : Infinity,
    d[0] < -1e-9 ? (-RX - p[0]) / d[0] : Infinity,
    d[1] > 1e-9 ? (RY - p[1]) / d[1] : Infinity,
    d[1] < -1e-9 ? (-RY - p[1]) / d[1] : Infinity,
  ];
  return add(p, scale(d, Math.min(...ts)));
}

export default function SeeingRoom(props: SeeingRoomProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const [sel, setSel] = useState<'eye' | 'lamp'>('eye');
  const [focused, setFocused] = useState(false);
  const drag = useRef<null | 'eye' | 'lamp' | 'handle'>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        setS((prev) => ({
          lamp: typeof st.lamp === 'boolean' ? st.lamp : prev.lamp,
          at: isVec(st.at) ? inRoom(st.at) : prev.at,
          eye: isVec(st.eye) ? inRoom(st.eye) : prev.eye,
          gaze: typeof st.gaze === 'number' ? wrap(st.gaze) : prev.gaze,
        }));
      }),
    [props.id],
  );

  /* ---- physics: what the eye sees of every object, and of the lamp */
  const sights = ITEMS.map((it) => sightOf(it, ITEMS, s.at, s.lamp, s.eye, s.gaze));
  const lampSight = sightOfLamp(ITEMS, s.at, s.lamp, s.eye, s.gaze);
  const byId = Object.fromEntries(sights.map((x) => [x.id, x])) as Record<string, Sight>;
  const seenList = [lampSight, ...sights].filter((x) => seenNow(x.reason)).map((x) => NAME[x.id]);

  useEffect(() => {
    const mark = (t: string) => props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (!s.lamp) mark('dark');
    if (s.lamp && byId.white.reason === 'away') mark('away');
    if (byId.mirror.reason === 'glint') mark('glint');
    if (lampSight.reason === 'seen' && lampSight.blurred) mark('blur');
    if (s.lamp && byId.white.reason === 'unlit') mark('shade');
  }, [s]);

  const summary = () => {
    if (!s.lamp) return 'חושך: שום אור לא נכנס לעין';
    if (seenList.length === 0) return 'שום אור לא נכנס לעין: היא לא רואה כלום';
    return `העין רואה: ${seenList.join(', ')}`;
  };

  const view = (v: View): View => ({ ...v, ox: 0, oy: 0, ppm: Math.min(v.w / W, v.h / H) });

  const draw = ({ ctx, view: v0, palette: p }: FrameInfo) => {
    const V = view(v0);
    const S = (q: Vec2): Pt => toScreen(V, q[0], q[1]);

    // the room: black walls, a floor that is dark when the lamp is off
    const c0 = S([-RX, RY]);
    const c1 = S([RX, -RY]);
    ctx.save();
    ctx.fillStyle = s.lamp ? withAlpha(p.paper, 0.6) : withAlpha(p.ink, 0.28);
    ctx.fillRect(c0[0], c0[1], c1[0] - c0[0], c1[1] - c0[1]);
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 6;
    ctx.strokeRect(c0[0], c0[1], c1[0] - c0[0], c1[1] - c0[1]);
    ctx.restore();

    // the eye's field: a faint wedge of ±VIEW_HALF
    const g = (s.gaze * Math.PI) / 180;
    const h = (VIEW_HALF * Math.PI) / 180;
    const E = S(s.eye);
    ctx.save();
    ctx.fillStyle = withAlpha(p.accent, 0.07);
    ctx.strokeStyle = withAlpha(p.accent, 0.4);
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(E[0], E[1]);
    const R = 1.3 * V.ppm;
    ctx.arc(E[0], E[1], R, -g - h, -g + h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // rays: lamp → every object it lights, then on to the eye when the light reaches it
    if (s.lamp) {
      ITEMS.forEach((it, i) => {
        const sg = sights[i];
        if (sg.reason === 'unlit') return;
        const mat = SURFACES[it.material];
        const n = itemNormal(it);
        const mid: Vec2 = scale(add(it.a, it.b), 0.5);
        const hit = sg.at && sg.reason !== 'away' && sg.reason !== 'hidden' ? sg.at : mid;
        ray(ctx, S(s.at), S(hit), { color: p.ray, width: 1.8, every: 80, power: 0.7 });
        if (it.material === 'mirror' && sg.reason !== 'glint') {
          // the mirror sends the lamp's light one way only: show where it goes
          const out = norm(reflectDir(sub(mid, s.at), { a: it.a, b: it.b }));
          ray(ctx, S(mid), S(toWall(mid, out)), { color: p.rayRefl, width: 1.8, every: 90, power: 0.6 });
        }
        if (mat.reflection === 'diffuse' && it.material !== 'black') {
          // a diffuse surface sends light every way: a faint fan from its middle
          for (let k = -2; k <= 2; k++) {
            const a = Math.atan2(n[1], n[0]) + (k * Math.PI) / 6;
            const d: Vec2 = [Math.cos(a), Math.sin(a)];
            ray(ctx, S(mid), S(add(mid, scale(d, 0.55))), { color: p.rayRefl, width: 1.4, every: 0, power: 0.15 });
            if (mat.transmission === 'diffuse') ray(ctx, S(mid), S(add(mid, scale(d, -0.55))), { color: p.rayTrans, width: 1.4, every: 0, power: 0.15 });
          }
        }
        if (mat.transmission === 'clear') {
          // most of the light goes on through clear glass, in the same direction
          const d = norm(sub(hit, s.at));
          ray(ctx, S(hit), S(toWall(hit, d)), { color: p.rayTrans, width: 1.6, every: 110, power: 0.5 });
        }
        if (sg.at && (seenNow(sg.reason) || sg.reason === 'away')) {
          const into = seenNow(sg.reason);
          ray(ctx, S(sg.at), E, { color: p.rayRefl, width: into ? 3 : 1.6, every: 60, power: into ? 1 : 0.4, dash: into ? undefined : [6, 5] });
        }
      });
      if (lampSight.reason === 'seen' || lampSight.reason === 'away') {
        const into = lampSight.reason === 'seen';
        ray(ctx, S(s.at), E, { color: p.ray, width: into ? 3 : 1.6, every: 70, power: into ? 1 : 0.4, dash: into ? undefined : [6, 5] });
      }
    }

    // the objects
    for (const it of ITEMS) {
      const A = S(it.a);
      const B = S(it.b);
      const n = itemNormal(it);
      const sn: Pt = [n[0], -n[1]];
      const across: Vec2 = scale(n, -0.07);
      const box = [S(it.a), S(it.b), S(add(it.b, across)), S(add(it.a, across))];
      if (it.material === 'mirror') mirrorGlyph(ctx, p, A, B, sn[0], sn[1]);
      else if (it.material === 'white') medium(ctx, box, p.paper, p.ink);
      else if (it.material === 'black') opaqueBody(ctx, p, box);
      else {
        const t: Vec2 = scale(n, 0.035);
        const pane = [S(add(it.a, t)), S(add(it.b, t)), S(sub(it.b, t)), S(sub(it.a, t))];
        medium(ctx, pane, withAlpha(p.glassFill, it.material === 'frosted' ? 0.9 : 0.45), p.ink2);
        if (it.material === 'frosted') {
          // speckles: frosted glass is rough, so it is drawn rough
          ctx.save();
          ctx.fillStyle = p.ink2;
          for (let k = 1; k < 12; k++) {
            const q = S(add(it.a, scale(sub(it.b, it.a), k / 12)));
            ctx.beginPath();
            ctx.arc(q[0] + (k % 2 ? 2 : -2), q[1], 1.3, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }
      // the tag sits inside the room, on the front side
      const mid = S(add(scale(add(it.a, it.b), 0.5), scale(n, it.material === 'glass' || it.material === 'frosted' ? 0.42 : 0.28)));
      label(ctx, p, TAG[it.id], mid[0], mid[1] + (it.id === 'mirror' ? 4 : 0), { color: p.ink2, size: 12, weight: 700 });
    }

    // the lamp
    const L = S(s.at);
    if (s.lamp) lampGlyph(ctx, p, L, null, focused && sel === 'lamp');
    else {
      ctx.save();
      ctx.strokeStyle = focused && sel === 'lamp' ? p.accent : p.ink2;
      ctx.lineWidth = 2;
      ctx.fillStyle = p.paper;
      ctx.beginPath();
      ctx.arc(L[0], L[1], 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    label(ctx, p, s.lamp ? 'מנורה דולקת' : 'מנורה כבויה', L[0], L[1] + 22, { color: p.ink, size: 12, weight: 700 });

    // the eye, its turning handle, and what reaches it
    eyeGlyph(ctx, p, E, -g, focused && sel === 'eye');
    const Hd = S(handleOf(s));
    ctx.save();
    ctx.strokeStyle = p.accent;
    ctx.fillStyle = p.paper;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(Hd[0], Hd[1], 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    label(ctx, p, 'עין', E[0], E[1] + 24, { color: p.ink, size: 12, weight: 700 });

    label(ctx, p, summary(), 14, v0.h - 14, { color: p.ink, size: 13, weight: 700, align: 'left' });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: W, worldHeight: H, animate: false });
  useEffect(invalidate, [s, focused, sel]);

  const describe = (st: State) => {
    const ss = ITEMS.map((it) => sightOf(it, ITEMS, st.at, st.lamp, st.eye, st.gaze));
    const ls = sightOfLamp(ITEMS, st.at, st.lamp, st.eye, st.gaze);
    const seen = [ls, ...ss].filter((x) => seenNow(x.reason)).map((x) => NAME[x.id]);
    return `${st.lamp ? 'המנורה דולקת' : 'המנורה כבויה'}. ${seen.length ? `העין רואה את ${seen.join(', ')}.` : 'העין לא רואה כלום: שום אור לא נכנס אליה.'}`;
  };

  const onPointer = (e: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const w = toWorld(view(v), e.clientX - r.left, e.clientY - r.top) as Vec2;
    if (phase === 'down') {
      const d = (q: Vec2) => Math.hypot(q[0] - w[0], q[1] - w[1]);
      const pick = d(handleOf(s)) < 0.25 ? 'handle' : d(s.eye) < 0.35 ? 'eye' : d(s.at) < 0.35 ? 'lamp' : null;
      if (!pick) return;
      drag.current = pick;
      setSel(pick === 'lamp' ? 'lamp' : 'eye');
      setFocused(true);
      c.setPointerCapture(e.pointerId);
      return;
    }
    if (phase === 'up') {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      return;
    }
    if (drag.current === 'eye') setS((prev) => ({ ...prev, eye: inRoom(w) }));
    else if (drag.current === 'lamp') setS((prev) => ({ ...prev, at: inRoom(w) }));
    else if (drag.current === 'handle') setS((prev) => ({ ...prev, gaze: wrap((Math.atan2(w[1] - prev.eye[1], w[0] - prev.eye[0]) * 180) / Math.PI) }));
  };

  const onKey = (e: KeyboardEvent) => {
    let next: State | null = null;
    const d = e.shiftKey ? 0.25 : 0.05;
    const dirs: Record<string, Vec2> = { ArrowUp: [0, d], ArrowDown: [0, -d], ArrowLeft: [-d, 0], ArrowRight: [d, 0] };
    if (dirs[e.key]) {
      next = sel === 'eye' ? { ...s, eye: inRoom(add(s.eye, dirs[e.key])) } : { ...s, at: inRoom(add(s.at, dirs[e.key])) };
    } else if (e.code === 'KeyQ') next = { ...s, gaze: wrap(s.gaze + (e.shiftKey ? 30 : 10)) };
    else if (e.code === 'KeyE') next = { ...s, gaze: wrap(s.gaze - (e.shiftKey ? 30 : 10)) };
    else if (e.code === 'Space' || e.code === 'KeyL') next = { ...s, lamp: !s.lamp };
    else if (e.key === '1') setSel('eye');
    else if (e.key === '2') setSel('lamp');
    if (!next) return;
    e.preventDefault();
    setFocused(true);
    setS(next);
    setLive(describe(next));
  };

  const lines: [string, Sight][] = [['lamp', lampSight], ...ITEMS.map((it, i): [string, Sight] => [it.id, sights[i]])];

  return (
    <SimShell
      fig={props.id}
      label={`חדר חשוך במבט מלמעלה, עם קירות שחורים. ${s.lamp ? 'המנורה דולקת' : 'המנורה כבויה'}. בחדר מראה, לוח לבן, לוח שחור, זכוכית שקופה וזכוכית עמומה. העין מופנית ${s.gaze} מעלות מכיוון ימין. ${describe(s)}`}
      canvasRef={canvasRef}
      aspect={W / H}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, 'down')}
      onPointerMove={(e) => onPointer(e, 'move')}
      onPointerUp={(e) => onPointer(e, 'up')}
      onReset={() => {
        setS(initial(props));
        setSel('eye');
        setLive('האיור אופס.');
      }}
      readout={
        <div style={{ width: '100%', overflowX: 'auto' }}>
          {lines.map(([id, sg]) => (
            <div key={id}>
              {NAME[id]}: <b class="q">{why(id, sg)}</b>
            </div>
          ))}
        </div>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="המנורה">
            <Toggle label="מנורה דולקת" on={s.lamp} onChange={() => { const n = { ...s, lamp: true }; setS(n); setLive(describe(n)); }} />
            <Toggle label="מנורה כבויה" on={!s.lamp} onChange={() => { const n = { ...s, lamp: false }; setS(n); setLive(describe(n)); }} />
          </div>
          <div class="group" role="group" aria-label="מה מזיזים במקלדת">
            <Toggle label="מזיזים את העין" on={sel === 'eye'} onChange={() => setSel('eye')} />
            <Toggle label="מזיזים את המנורה" on={sel === 'lamp'} onChange={() => setSel('lamp')} />
          </div>
          <p class="hint">
            גררו את העין או את המנורה. גררו את העיגול הקטן שלפני העין כדי לסובב אותה. במקלדת: החצים מזיזים, Q ו־E מסובבים את העין, רווח מדליק ומכבה, 1 ו־2 בוחרים בין העין למנורה.
          </p>
        </>
      }
    />
  );
}
