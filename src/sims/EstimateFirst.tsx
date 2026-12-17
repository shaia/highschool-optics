/**
 * Estimate first, then compute (lesson 0.3). A problem of optics with its data in scientific notation (light from the
 * Sun, from the Moon, across a room; wavelengths in a millimetre or in a slit). The student first sets a guess of the
 * order of magnitude on a logarithmic strip, then reveals the one-figure estimate, then the calculator's result, and
 * rounds it to the significant figures the data deserve. A switch types the quotient into the calculator without
 * brackets, left to right, and shows the result jump by 10²ᵉ.
 *
 * Steps drive it with { problem, guess (exponent), stage: 'guess' | 'estimate' | 'exact', sig, typed: 'exp' | 'plain' }.
 * All numbers come from ~/physics/units-notation.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import {
  ESTIMATES,
  estimateOf,
  exactOf,
  mantissaText,
  oneFigure,
  orderOfMagnitude,
  sciParts,
  sigFigsOf,
  typedWrongOf,
  type Datum,
  type EstimateProblem,
} from '~/physics/units-notation';
import { markTask } from '~/progress/store';
import { subscribeSteps } from '~/ui/steps';
import { useFigureCanvas, type FrameInfo, type View } from './core/canvas';
import { superscript } from './core/format';
import SimShell, { Toggle, type TaskDef } from './core/SimShell';
import { bidi, label } from './core/text';

type Stage = 'guess' | 'estimate' | 'exact';
type Typed = 'exp' | 'plain';

const ASPECT = 1.7;
const SPAN = 4; // decades shown on each side of the answer
const ORDER: string[] = ['sun', 'moon', 'room', 'waves', 'slit'];
const SHORT: Record<string, string> = { sun: 'שמש', moon: 'ירח', room: 'חדר', waves: 'גלים במילימטר', slit: 'גלים בסדק' };

const TASK_LABEL: Record<string, string> = {
  'guess-sun': 'בבעיית השמש: קבעו ניחוש של סדר גודל, ורק אחר כך חשבו. כוונו לניחוש שרחוק מהתוצאה פחות מפי 10.',
  'round-moon': 'בבעיית הירח: אחרי החישוב, בחרו את מספר הספרות המשמעותיות שמתאים לנתונים.',
  'typed-wrong': 'בבעיית השמש: הקלידו את החישוב בלי סוגריים, ומצאו פי כמה התוצאה שגויה.',
};

interface State {
  pid: string;
  guess: number;
  stage: Stage;
  sig: number;
  typed: Typed;
}

export interface EstimateFirstProps {
  id: string;
  problem?: string;
  tasks?: string[];
}

const problemOf = (pid: string): EstimateProblem => ESTIMATES[pid] ?? ESTIMATES.sun;
const centre = (p: EstimateProblem) => orderOfMagnitude(exactOf(p));
/** the starting guess: two decades off, so the student has to move it */
const startGuess = (p: EstimateProblem) => centre(p) - 2;

const initial = (props: EstimateFirstProps): State => {
  const pid = props.problem && ESTIMATES[props.problem] ? props.problem : 'sun';
  return { pid, guess: startGuess(problemOf(pid)), stage: 'guess', sig: 4, typed: 'exp' };
};

/** a number in scientific notation with `sig` figures: 5.0·10² (plain below 10 and above 0.1 when e is 0) */
const sciText = (x: number, sig: number) => {
  const { e } = sciParts(x, sig);
  return e === 0 ? mantissaText(x, sig) : `${mantissaText(x, sig)}·10${superscript(e)}`;
};
/** a datum as the problem writes it: its own figures */
const datumText = (d: Datum) => {
  const [m, e] = d.written.split('e');
  return e === undefined ? m : `${m}·10${superscript(Number(e))}`;
};
/** the calculator's display: ten digits, trailing zeros dropped */
const calcText = (x: number) => {
  const ax = Math.abs(x);
  if (ax >= 1e-3 && ax < 1e10) return String(Number(x.toPrecision(10)));
  const { m, e } = sciParts(x, 10);
  return `${String(m)}·10${superscript(e)}`;
};
const pow = (n: number) => (n === 0 ? '1' : `10${superscript(n)}`);
const withUnit = (s: string, unit: string) => (unit ? `${s} ${unit}` : s);

export default function EstimateFirst(props: EstimateFirstProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState('');
  const dragging = useRef(false);
  // only the learner's own controls tick a task, not a text step or the mount state
  const byHand = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({ id, label: TASK_LABEL[id] ?? id }));

  const p = problemOf(s.pid);
  const exact = exactOf(p);
  const est = estimateOf(p);
  const need = sigFigsOf(p);
  const mid = centre(p);
  const lo = mid - SPAN;
  const hi = mid + SPAN;
  const sym = p.op === 'div' ? '÷' : '·';
  const wrong = p.op === 'div' ? typedWrongOf(p) : exact;
  const shown = s.typed === 'plain' ? wrong : exact;
  const gap = Math.abs(s.guess - Math.log10(exact));
  /** how many powers of ten the left-to-right typing is off by: 2e for a divisor m·10ᵉ */
  const slip = Math.round(Math.log10(wrong / exact));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        byHand.current = false;
        setS((prev) => {
          const pid = typeof st.problem === 'string' && ESTIMATES[st.problem] ? st.problem : prev.pid;
          const pr = problemOf(pid);
          const changed = pid !== prev.pid;
          return {
            pid,
            guess: typeof st.guess === 'number' ? st.guess : changed ? startGuess(pr) : prev.guess,
            stage: st.stage === 'guess' || st.stage === 'estimate' || st.stage === 'exact' ? st.stage : changed ? 'guess' : prev.stage,
            sig: typeof st.sig === 'number' ? st.sig : prev.sig,
            typed: st.typed === 'plain' || st.typed === 'exp' ? st.typed : 'exp',
          };
        });
      }),
    [props.id],
  );

  useEffect(() => {
    if (!byHand.current) return;
    const has = (t: string) => props.tasks?.includes(t);
    if (has('guess-sun') && s.pid === 'sun' && s.stage === 'exact' && gap < 1) markTask(`${props.id}:guess-sun`);
    if (has('round-moon') && s.pid === 'moon' && s.stage === 'exact' && s.sig === 3 && s.typed === 'exp') markTask(`${props.id}:round-moon`);
    if (has('typed-wrong') && s.pid === 'sun' && s.stage === 'exact' && s.typed === 'plain') markTask(`${props.id}:typed-wrong`);
  }, [s, props.id, props.tasks, gap]);

  const layout = (v: View) => {
    const pad = Math.max(26, v.w * 0.06);
    const x0 = pad;
    const x1 = v.w - pad;
    return { x0, x1, y: v.h * 0.68, px: (L: number) => x0 + ((L - lo) / (hi - lo)) * (x1 - x0) };
  };

  const draw = ({ ctx, view, palette: pal }: FrameInfo) => {
    const { w, h } = view;
    const narrow = w < 520;
    const { x0, x1, y, px } = layout(view);
    // the problem: kept left of centre at the top, clear of the reset and fullscreen buttons
    const cx = w * 0.46;
    label(ctx, pal, p.he, cx, 24, { color: pal.ink, size: narrow ? 14 : 16, weight: 700 });
    const formula = `${p.result.sym} = ${p.a.sym} ${sym} ${p.b.sym} = ${withUnit(datumText(p.a), p.a.unit)} ${sym} ${withUnit(datumText(p.b), p.b.unit)}`;
    label(ctx, pal, formula, cx, 52, { color: pal.ink2, size: narrow ? 12 : 15, weight: 500 }, false);
    if (s.stage !== 'guess') {
      label(ctx, pal, 'בעיגול של כל נתון לספרה אחת:', cx, h * 0.25, { color: pal.hand, size: narrow ? 12 : 14, weight: 500, hand: true });
      const a1 = oneFigure(p.a.value);
      const b1 = oneFigure(p.b.value);
      const line = `${sciText(a1, 1)} ${sym} ${sciText(b1, 1)} ≈ ${withUnit(sciText(est, 1), p.result.unit)}`;
      label(ctx, pal, line, cx, h * 0.25 + (narrow ? 20 : 24), { color: pal.hand, size: narrow ? 13 : 16, weight: 600 }, false);
    }

    // the logarithmic strip: one tick per power of ten around the answer
    ctx.save();
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    for (let n = lo; n <= hi; n++) {
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px(n), y - 7);
      ctx.lineTo(px(n), y + 7);
      ctx.stroke();
      if (n < hi) {
        ctx.save();
        ctx.strokeStyle = pal.ink3;
        ctx.lineWidth = 1;
        for (let m = 2; m <= 9; m++) {
          const xm = px(n + Math.log10(m));
          ctx.beginPath();
          ctx.moveTo(xm, y - 2.5);
          ctx.lineTo(xm, y + 2.5);
          ctx.stroke();
        }
        ctx.restore();
      }
      label(ctx, pal, pow(n), px(n), y + 18, { color: pal.ink2, size: narrow ? 10 : 12, weight: 500 }, false);
    }
    ctx.restore();

    // the guess: an open triangle above the strip
    const xg = px(s.guess);
    ctx.save();
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(xg, y - 4);
    ctx.lineTo(xg - 8, y - 26);
    ctx.lineTo(xg + 8, y - 26);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    label(ctx, pal, `ניחוש: ${pow(s.guess)}`, Math.max(x0 + 30, Math.min(x1 - 30, xg)), y - 38, { color: pal.accent, size: narrow ? 12 : 14 });

    // the one-figure estimate: a diamond on the strip, named in the first row under it
    if (s.stage !== 'guess') {
      const xe = px(Math.log10(est));
      ctx.save();
      ctx.fillStyle = pal.hand;
      ctx.beginPath();
      ctx.moveTo(xe, y - 6);
      ctx.lineTo(xe + 6, y);
      ctx.lineTo(xe, y + 6);
      ctx.lineTo(xe - 6, y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      label(ctx, pal, 'הערכה', Math.max(x0 + 24, Math.min(x1 - 24, xe)), y + 38, { color: pal.hand, size: narrow ? 12 : 14, weight: 500, hand: true });
    }

    // the calculator's result: a filled triangle under the strip, named in the second row
    if (s.stage === 'exact') {
      const L = Math.log10(Math.abs(shown));
      const off = L < lo - 0.05 || L > hi + 0.05;
      const xr = px(Math.max(lo, Math.min(hi, L)));
      ctx.save();
      ctx.fillStyle = off ? pal.neg : pal.ink;
      ctx.beginPath();
      ctx.moveTo(xr, y + 4);
      ctx.lineTo(xr - 8, y + 24);
      ctx.lineTo(xr + 8, y + 24);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      const text = off ? `חישוב: ${sciText(shown, 2)}, מחוץ לסרגל!` : 'חישוב';
      ctx.save();
      ctx.font = `600 ${narrow ? 12 : 14}px ${pal.fontUi}`;
      const half = ctx.measureText(text).width / 2 + 4;
      ctx.restore();
      label(ctx, pal, text, Math.max(half, Math.min(w - half, xr)), y + 58, { color: off ? pal.neg : pal.ink, size: narrow ? 12 : 14 });
    }
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, { worldWidth: ASPECT, worldHeight: 1, animate: false });
  useEffect(invalidate, [s]);

  const set = (next: State, msg?: string) => {
    byHand.current = true;
    setS(next);
    if (msg) setLive(msg);
  };
  const setGuess = (g: number) => {
    const guess = Math.max(lo, Math.min(hi, g));
    if (guess !== s.guess) set({ ...s, guess }, `הניחוש: 10 בחזקת ${guess}.`);
  };

  const fromPointer = (ev: PointerEvent) => {
    const v = viewRef.current;
    if (!v) return;
    const { x0, x1 } = layout(v);
    setGuess(Math.round(lo + ((ev.offsetX - x0) / (x1 - x0)) * (hi - lo)));
  };

  const advance = () => {
    if (s.stage === 'guess') set({ ...s, stage: 'estimate' }, `הערכה בעיגול לספרה אחת: בערך ${sciText(est, 1)}.`);
    else if (s.stage === 'estimate') set({ ...s, stage: 'exact' }, `המחשבון מראה ${calcText(shown)}.`);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setGuess(s.guess + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setGuess(s.guess - 1);
    else if (e.key === 'Enter') advance();
    else return;
    e.preventDefault();
  };

  const keys = (d: Datum) => {
    const [m, e] = d.written.split('e');
    return e === undefined ? m : `${m} EXP ${e}`;
  };
  const keysPlain = (d: Datum) => {
    const [m, e] = d.written.split('e');
    return e === undefined ? m : `${m} × 10 ^ ${e}`;
  };
  const typedLine = s.typed === 'plain' ? `${keysPlain(p.a)} ${sym} ${keysPlain(p.b)} =` : `${keys(p.a)} ${sym} ${keys(p.b)} =`;
  const factor = Math.round(10 ** gap * 10) / 10;

  const describe = () => {
    const parts = [`בעיה: ${p.he}`, `הניחוש: 10 בחזקת ${s.guess}.`];
    if (s.stage !== 'guess') parts.push(`הערכה: בערך ${sciText(est, 1)}.`);
    if (s.stage === 'exact') parts.push(`המחשבון: ${calcText(shown)}. בעיגול ל־${s.sig} ספרות: ${sciText(shown, s.sig)}.`);
    return parts.join(' ');
  };

  return (
    <SimShell
      fig={props.id}
      label={`איור חי: מעריכים לפני שמחשבים. ${describe()} גררו את הניחוש לאורך הסרגל או הזיזו אותו בחיצים; Enter מתקדם לשלב הבא.`}
      canvasRef={canvasRef}
      aspect={ASPECT}
      live={live}
      tasks={tasks}
      onReset={() => {
        byHand.current = false;
        setS(initial(props));
        setLive('האיור אופס.');
      }}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        dragging.current = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        fromPointer(e);
      }}
      onPointerMove={(e) => dragging.current && fromPointer(e)}
      onPointerUp={() => {
        dragging.current = false;
      }}
      cursor="ew-resize"
      readout={
        <>
          <span>
            הניחוש: <b class="q">{withUnit(pow(s.guess), p.result.unit)}</b>
          </span>
          <span>
            הערכה: <b class="q">{s.stage === 'guess' ? '?' : `≈ ${withUnit(sciText(est, 1), p.result.unit)}`}</b>
          </span>
          <span>
            הקלדה: <b class="q">{typedLine}</b>
          </span>
          <span>
            המחשבון: <b class="q">{s.stage === 'exact' ? calcText(shown) : '?'}</b>
          </span>
          {s.stage === 'exact' && (
            <span>
              בעיגול ל־{s.sig} ספרות: <b class="q">{withUnit(sciText(shown, s.sig), p.result.unit)}</b>
              {s.typed === 'exp' && <span>{bidi(s.sig === need ? ' (מתאים לנתונים)' : s.sig > need ? ' (יותר ספרות ממה שהנתונים יודעים)' : ' (פחות ספרות ממה שהנתונים יודעים)')}</span>}
            </span>
          )}
          {s.stage === 'exact' && s.typed === 'exp' && (
            <span>
              הניחוש רחוק מהתוצאה <b>{bidi(gap < 0.05 ? 'כמעט בכלל לא' : `פי ${factor}`)}</b>
            </span>
          )}
          {s.stage === 'exact' && s.typed === 'plain' && (
            <span>
              <b>{bidi(`התוצאה ${slip > 0 ? 'גדולה' : 'קטנה'} פי ${pow(Math.abs(slip))} מהנכונה: המחשבון חילק רק ב־${sciParts(p.b.value, 3).m}`)}</b>
            </span>
          )}
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="איזו בעיה">
            {ORDER.map((pid) => (
              <Toggle
                key={pid}
                label={SHORT[pid]}
                on={s.pid === pid}
                onChange={() => set({ pid, guess: startGuess(problemOf(pid)), stage: 'guess', sig: 4, typed: 'exp' }, `בעיה: ${problemOf(pid).he}`)}
              />
            ))}
          </div>
          <div class="group ltr-space" role="group" aria-label="הניחוש">
            <button type="button" class="toggle" aria-label="ניחוש קטן פי 10" onClick={() => setGuess(s.guess - 1)}>
              ‹
            </button>
            <button type="button" class="toggle" aria-label="ניחוש גדול פי 10" onClick={() => setGuess(s.guess + 1)}>
              ›
            </button>
          </div>
          <Toggle
            label={s.stage === 'guess' ? 'הראו הערכה' : s.stage === 'estimate' ? 'חשבו במחשבון' : 'חושב'}
            on={s.stage === 'exact'}
            onChange={advance}
          />
          {s.stage === 'exact' && (
            <div class="group" role="group" aria-label="כמה ספרות משמעותיות">
              {[1, 2, 3, 4].map((n) => (
                <Toggle key={n} label={`${n} ספרות`} on={s.sig === n} onChange={() => set({ ...s, sig: n }, `בעיגול ל־${n} ספרות: ${sciText(shown, n)}.`)} />
              ))}
            </div>
          )}
          {p.op === 'div' && (
            <Toggle
              label={s.typed === 'plain' ? 'הקלדה בלי סוגריים' : 'הקלדה עם EXP'}
              on={s.typed === 'plain'}
              onChange={(on) => set({ ...s, typed: on ? 'plain' : 'exp' }, on ? 'הקלדה בלי סוגריים, משמאל לימין.' : 'הקלדה עם מקש EXP.')}
            />
          )}
          <p class="hint">קודם ניחוש, אחר כך הערכה, ורק בסוף מחשבון. אם המחשבון רחוק מההערכה פי 10 או יותר, חפשו טעות.</p>
        </>
      }
    />
  );
}
