/**
 * The scale ruler of lesson 0.3: one logarithmic ruler of lengths, from an atom to a light year, or of times, from a
 * picosecond to a year, with a marker the student slides along it and the marked quantity written three ways:
 * scientific notation, with a prefix, and in full. Each step of the ruler is a factor of 10, the prefixes sit every
 * three steps, and the landmarks of optics sit on it: the wavelengths of visible light, a hair, the Moon, the Sun and
 * the light year; the time light takes to cross a room, to come from the Moon and from the Sun.
 * Ported from mechlab's PrefixRuler (lesson 0.2 there), re-ranged and re-themed for optics.
 *
 * The value is kept as a mantissa times a power of ten, so every readout is digit-exact (0.15, never
 * 0.15000000000000002). Steps drive it with { unit: 'm' | 's', value: [mantissa, exponent] }.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { LENGTH, TIME, sciParts } from '~/physics/units-notation';
import { UNIT_SECONDS, bestUnit, timeIn } from '~/physics/light-speed';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { withAlpha } from './core/ink';
import { decimalOf, PREFIXES, superscript } from './core/format';
import SimShell, { Toggle, type TaskDef } from './core/SimShell';
import { bidi, label } from './core/text';

export type RulerUnit = 'm' | 's';

const MANTISSAS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9];
const ASPECT = 1.9;

interface Scale {
  min: number;
  max: number;
  /** powers of ten that get a prefix label above the ruler */
  prefixes: number[];
  he: string;
  /** the unit in words, for the screen reader */
  word: string;
}

const SCALES: Record<RulerUnit, Scale> = {
  m: { min: -10, max: 16, prefixes: [-9, -6, -3, 0, 3], he: 'אורך, במטר', word: 'מטר' },
  s: { min: -12, max: 8, prefixes: [-12, -9, -6, -3, 0], he: 'זמן, בשניות', word: 'שניות' },
};

interface Mark {
  /** value in base units */
  v: number;
  label: string;
  /** 0: first row under the ruler, 1: second row */
  row: 0 | 1;
}

/** the landmarks drawn on the ruler, in two rows so neighbours do not collide */
const MARKS: Record<RulerUnit, Mark[]> = {
  m: [
    { v: LENGTH.atom, label: 'אטום', row: 0 },
    { v: LENGTH.green, label: 'אור נראה', row: 1 },
    { v: LENGTH.hair, label: 'שערה', row: 0 },
    { v: LENGTH.person, label: 'אדם', row: 1 },
    { v: LENGTH.earthRadius, label: 'כדור הארץ', row: 0 },
    { v: LENGTH.moon, label: 'ירח', row: 1 },
    { v: LENGTH.sun, label: 'שמש', row: 0 },
    { v: LENGTH.lightYear, label: 'שנת אור', row: 1 },
  ],
  s: [
    { v: TIME.roomLight, label: 'אור חוצה חדר', row: 0 },
    { v: TIME.flash, label: 'הבזק מצלמה', row: 1 },
    { v: TIME.blink, label: 'מצמוץ', row: 0 },
    { v: TIME.moonLight, label: 'אור מהירח', row: 1 },
    { v: TIME.sunLight, label: 'אור מהשמש', row: 0 },
    { v: TIME.day, label: 'יממה', row: 1 },
    { v: TIME.year, label: 'שנה', row: 0 },
  ],
};

/** buttons that jump the marker to a landmark: [mantissa, exponent] as the lesson quotes it */
const JUMPS: Record<RulerUnit, { at: [number, number]; label: string }[]> = {
  m: [
    { at: [5.5, -7], label: 'אור ירוק' },
    { at: [8, -5], label: 'שערה' },
    { at: [1, -4], label: 'סדק צר' },
    { at: [3.84, 8], label: 'ירח' },
    { at: [1.5, 11], label: 'שמש' },
    { at: [9.46, 15], label: 'שנת אור' },
  ],
  s: [
    { at: [1, -8], label: 'אור חוצה חדר' },
    { at: [1, -3], label: 'הבזק' },
    { at: [1.28, 0], label: 'אור מהירח' },
    { at: [5, 2], label: 'אור מהשמש' },
    { at: [3.16, 7], label: 'שנה' },
  ],
};

const TASK_LABEL: Record<string, string> = {
  'set-400nm': 'באורך: הזיזו את הסמן לאורך הגל של אור סגול, 400 nm. כמה זה במטרים?',
  'set-20us': 'בזמן: הזיזו את הסמן ל־20 μs. כמה זה בשניות?',
};

interface State {
  m: number;
  e: number;
  unit: RulerUnit;
}

export interface ScaleRulerProps {
  id: string;
  unit?: RulerUnit;
  /** starting value as [mantissa, exponent] */
  value?: [number, number];
  tasks?: string[];
}

const initial = (p: ScaleRulerProps): State => ({ m: p.value?.[0] ?? 5, e: p.value?.[1] ?? -7, unit: p.unit ?? 'm' });

const log = (m: number, e: number) => Math.log10(m) + e;

/** every notch of a scale, in order */
const notchesOf = (u: RulerUnit): [number, number][] => {
  const out: [number, number][] = [];
  const { min, max } = SCALES[u];
  for (let e = min; e <= max; e++) for (const m of MANTISSAS) if (e < max || m === 1) out.push([m, e]);
  return out;
};
const NOTCHES: Record<RulerUnit, [number, number][]> = { m: notchesOf('m'), s: notchesOf('s') };

const inRange = (u: RulerUnit, m: number, e: number) => {
  const L = log(m, e);
  return L >= SCALES[u].min - 1e-9 && L <= SCALES[u].max + 1e-9;
};

const sciText = (m: number, e: number, unit: string) => `${String(m)}·10${superscript(e)} ${unit}`;

/** the quantity with the prefix that leaves a number from 1 to 999 (km stays km above 10⁶ m: 1.5·10⁸ km) */
function withPrefix(m: number, e: number, u: RulerUnit): string {
  const ps = SCALES[u].prefixes;
  const pe = Math.max(ps[0], Math.min(ps[ps.length - 1], 3 * Math.floor(e / 3)));
  const unit = `${PREFIXES[pe]}${u}`;
  const rest = e - pe;
  return rest > 5 || rest < -4 ? sciText(m, rest, unit) : `${decimalOf(m, rest)} ${unit}`;
}

const UNIT_HE: Record<string, string> = { min: 'דקות', h: 'שעות', day: 'ימים', year: 'שנים' };
const UNIT_ONE: Record<string, string> = { min: 'דקה', h: 'שעה', day: 'יום', year: 'שנה' };

/** a long time in the unit a person reads: 500 s → "8.3 דקות" */
function humanTime(m: number, e: number): string | null {
  const t = m * 10 ** e;
  if (t < UNIT_SECONDS.min) return null;
  const u = bestUnit(t);
  const x = timeIn(t, u);
  const { m: mm, e: ee } = sciParts(x, 2);
  if (Number(x.toPrecision(2)) === 1) return UNIT_ONE[u];
  return `${ee >= 0 && ee <= 3 ? String(Number(x.toPrecision(2))) : `${mm}·10${superscript(ee)}`} ${UNIT_HE[u]}`;
}

export default function ScaleRuler(props: ScaleRulerProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const dragging = useRef(false);
  // only the learner's own drags and nudges tick a task: not the mount state, a text step, a jump button or a reset
  const byHand = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        byHand.current = false;
        setS((prev) => {
          const next = { ...prev };
          if (st.unit === 's' || st.unit === 'm') next.unit = st.unit;
          if (Array.isArray(st.value) && inRange(next.unit, Number(st.value[0]), Number(st.value[1]))) {
            next.m = Number(st.value[0]);
            next.e = Number(st.value[1]);
          } else if (!inRange(next.unit, next.m, next.e)) {
            next.m = 1;
            next.e = 0;
          }
          return next;
        });
      }),
    [props.id],
  );

  useEffect(() => {
    if (!byHand.current) return;
    if (props.tasks?.includes('set-400nm') && s.unit === 'm' && s.m === 4 && s.e === -7) markTask(`${props.id}:set-400nm`);
    if (props.tasks?.includes('set-20us') && s.unit === 's' && s.m === 2 && s.e === -5) markTask(`${props.id}:set-20us`);
  }, [s, props.id, props.tasks]);

  const scale = SCALES[s.unit];

  const layout = (v: View) => {
    const pad = Math.max(18, v.w * 0.04);
    const x0 = pad;
    const x1 = v.w - pad;
    const sc = SCALES[s.unit];
    return { x0, x1, y: v.h * 0.46, px: (L: number) => x0 + ((L - sc.min) / (sc.max - sc.min)) * (x1 - x0) };
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { x0, x1, y, px } = layout(view);
    const narrow = view.w < 520;
    const sc = SCALES[s.unit];

    // visible light on the length ruler: a band in the colours of the spectrum, violet to red
    if (s.unit === 'm') {
      const a = px(Math.log10(LENGTH.violet));
      const b = px(Math.log10(LENGTH.red));
      const g = ctx.createLinearGradient(a, 0, b, 0);
      ['#7b3fd0', '#2f6fe0', '#25a55a', '#e6c619', '#e8801e', '#d8322b'].forEach((c, i, all) => g.addColorStop(i / (all.length - 1), c));
      ctx.save();
      ctx.fillStyle = g;
      ctx.fillRect(a - 1, y - 11, Math.max(3, b - a + 2), 22);
      ctx.restore();
    }

    // the ruler: a tick per power of ten, longer ticks every three
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    for (let e = sc.min; e <= sc.max; e++) {
      const major = e % 3 === 0;
      const x = px(e);
      ctx.lineWidth = major ? 1.6 : 1;
      ctx.strokeStyle = major ? p.ink : p.ink3;
      ctx.beginPath();
      ctx.moveTo(x, y - (major ? 9 : 5));
      ctx.lineTo(x, y + (major ? 9 : 5));
      ctx.stroke();
      if (e < sc.max) {
        // minor marks at 2…9: the ruler is logarithmic, so they crowd toward the next power
        ctx.strokeStyle = withAlpha(p.ink, 0.18);
        ctx.lineWidth = 1;
        for (let m = 2; m <= 9; m++) {
          const xm = px(e + Math.log10(m));
          ctx.beginPath();
          ctx.moveTo(xm, y - 2.5);
          ctx.lineTo(xm, y + 2.5);
          ctx.stroke();
        }
      }
    }
    ctx.restore();

    // prefix names above the major ticks, powers of ten below them
    for (let e = sc.min; e <= sc.max; e++) {
      if (e % 3 !== 0) continue;
      label(ctx, p, e === 0 ? '1' : `10${superscript(e)}`, px(e), y + 19, { color: p.ink2, size: narrow ? 10 : 12, weight: 500 }, false);
      if (sc.prefixes.includes(e)) {
        label(ctx, p, `${PREFIXES[e]}${s.unit}`, px(e), y - 20, { color: p.ink, size: narrow ? 13 : 16, weight: 700 }, false);
      }
    }
    // cm sits one decade from mm: on a ruler of 26 decades they collide unless a decade is wide enough
    if (s.unit === 'm' && px(-2) - px(-3) >= 34) label(ctx, p, 'cm', px(-2), y - 20, { color: p.ink2, size: narrow ? 11 : 13, weight: 600 }, false);

    // landmarks: a dot on the ruler and a handwritten name under it, kept inside the canvas
    const size = narrow ? 12 : 14;
    for (const mk of MARKS[s.unit]) {
      const x = px(Math.log10(mk.v));
      ctx.save();
      ctx.fillStyle = p.hand;
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.font = `500 ${size}px ${p.fontHand}`;
      const half = ctx.measureText(mk.label).width / 2 + 3;
      ctx.restore();
      const ty = y + (narrow ? 40 : 46) + mk.row * (narrow ? 18 : 22);
      const tx = Math.max(half, Math.min(view.w - half, x));
      ctx.save();
      ctx.strokeStyle = withAlpha(p.hand, 0.45);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y + 5);
      ctx.lineTo(tx, ty - size / 2 - 2);
      ctx.stroke();
      ctx.restore();
      label(ctx, p, mk.label, tx, ty, { color: p.hand, size, weight: 500, hand: true });
    }

    // the marker: a triangle pointing at the value, with the value above it
    const xm = px(log(s.m, s.e));
    ctx.save();
    ctx.fillStyle = p.accent;
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(xm, y - 4);
    ctx.lineTo(xm - 8, y - 34);
    ctx.lineTo(xm + 8, y - 34);
    ctx.closePath();
    ctx.globalAlpha = 0.9;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(xm, y - 34);
    ctx.lineTo(xm, y + 16);
    ctx.stroke();
    const text = withPrefix(s.m, s.e, s.unit);
    ctx.font = `700 ${narrow ? 14 : 17}px ${p.fontUi}`;
    const tw = ctx.measureText(text).width;
    ctx.restore();
    const tx = Math.max(x0 + tw / 2, Math.min(x1 - tw / 2, xm));
    label(ctx, p, text, tx, y - 48, { color: p.accent, size: narrow ? 14 : 17, weight: 700 }, false);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: ASPECT, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  const describe = (st: State) => {
    const human = st.unit === 's' ? humanTime(st.m, st.e) : null;
    return `הסמן על ${withPrefix(st.m, st.e, st.unit)}, כלומר ${st.m} כפול 10 בחזקת ${st.e} ${SCALES[st.unit].word}${human ? `, כ־${human}` : ''}.`;
  };

  const setHand = (next: State) => {
    byHand.current = true;
    setS(next);
  };

  const fromPointer = (ev: PointerEvent) => {
    const v = viewRef.current;
    if (!v) return;
    const { x0, x1 } = layout(v);
    const L = scale.min + ((ev.offsetX - x0) / (x1 - x0)) * (scale.max - scale.min);
    const list = NOTCHES[s.unit];
    let best = 0;
    list.forEach(([m, ex], i) => {
      if (Math.abs(log(m, ex) - L) < Math.abs(log(...list[best]) - L)) best = i;
    });
    const [m, e] = list[best];
    if (m !== s.m || e !== s.e) setHand({ ...s, m, e });
  };

  /** move the marker to the next notch up or down (from a jump value too, which may sit between notches) */
  const nudge = (dir: 1 | -1, decade = false) => {
    const list = NOTCHES[s.unit];
    const L = log(s.m, s.e);
    let next: [number, number] | undefined;
    if (decade) next = inRange(s.unit, s.m, s.e + dir) ? [s.m, s.e + dir] : undefined;
    else next = dir > 0 ? list.find(([m, e]) => log(m, e) > L + 1e-9) : [...list].reverse().find(([m, e]) => log(m, e) < L - 1e-9);
    if (!next) return;
    const st = { ...s, m: next[0], e: next[1] };
    setHand(st);
    setLive(describe(st));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') nudge(1, e.shiftKey);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') nudge(-1, e.shiftKey);
    else return;
    e.preventDefault();
  };

  const human = s.unit === 's' ? humanTime(s.m, s.e) : null;
  const pref = withPrefix(s.m, s.e, s.unit);
  return (
    <SimShell
      fig={props.id}
      label={`איור חי: סרגל של חזקות של 10, ${s.unit === 'm' ? 'מאטום ועד שנת אור' : 'מפיקו־שנייה ועד שנה'}. ${describe(s)} גררו את הסמן; במקלדת: חיצים מזיזים, Shift קופץ חזקה שלמה.`}
      canvasRef={canvasRef}
      aspect={ASPECT}
      live={live}
      tasks={tasks}
      onReset={() => {
        byHand.current = false;
        setS(initial(props));
        setLive('הסרגל אופס.');
      }}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        dragging.current = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        fromPointer(e);
      }}
      onPointerMove={(e) => dragging.current && fromPointer(e)}
      onPointerUp={() => {
        if (dragging.current) setLive(describe(s));
        dragging.current = false;
      }}
      cursor="ew-resize"
      readout={
        <>
          <span>
            כתיב מדעי: <b class="q">{sciText(s.m, s.e, s.unit)}</b>
          </span>
          <span>
            עם קידומת: <b class="q">{pref}</b>
          </span>
          <span style={{ overflowWrap: 'anywhere' }}>
            במלואו: <b class="q">{decimalOf(s.m, s.e)} {s.unit}</b>
          </span>
          {human && (
            <span>
              בשפה של יום־יום: <b>{bidi(`כ־${human}`)}</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="איזה גודל מודדים">
            {(['m', 's'] as RulerUnit[]).map((u) => (
              <Toggle
                key={u}
                label={SCALES[u].he}
                on={s.unit === u}
                onChange={() => {
                  byHand.current = false;
                  const [m, e] = JUMPS[u][0].at;
                  setS({ unit: u, m, e });
                  setLive(describe({ unit: u, m, e }));
                }}
              />
            ))}
          </div>
          <div class="group ltr-space" role="group" aria-label="כיוון עדין">
            <button type="button" class="toggle" aria-label="ערך קטן יותר" onClick={() => nudge(-1)}>
              ‹
            </button>
            <button type="button" class="toggle" aria-label="ערך גדול יותר" onClick={() => nudge(1)}>
              ›
            </button>
          </div>
          <div class="group" role="group" aria-label="קפיצה אל">
            {JUMPS[s.unit].map((j) => (
              <Toggle
                key={j.label}
                label={j.label}
                on={s.m === j.at[0] && s.e === j.at[1]}
                onChange={() => {
                  byHand.current = false;
                  const st = { ...s, m: j.at[0], e: j.at[1] };
                  setS(st);
                  setLive(describe(st));
                }}
              />
            ))}
          </div>
          <p class="hint">גררו את הסמן לאורך הסרגל, וכוונו בכפתורים ‹ ו־›. מקו לקו: פי 10. מקידומת לקידומת: פי 1000.</p>
        </>
      }
    />
  );
}
