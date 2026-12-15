/**
 * Fizeau's toothed wheel (lesson 1.3). Light from a lamp is turned by a half-silvered plate toward a wheel
 * with N teeth, passes through a gap, travels a distance d to a far mirror and comes back to the same place
 * on the rim. Meanwhile the wheel, turning f times a second, has moved on by N·f·(2d/c) tooth spacings
 * (a spacing is one tooth and one gap). At a whole number of spacings the light comes back through a gap;
 * at half a spacing a tooth blocks it and the observer sees darkness.
 *
 * Three panels: the apparatus (not to scale: the far mirror is kilometres away), a close-up of the rim as
 * the light leaves and as it returns (the teeth have moved; the part of the spot on a tooth is blocked),
 * and a graph of the returning light against the turning rate, with the current setting marked. The
 * student spins the wheel (drag across the apparatus, or the arrow keys), changes N and d with the
 * sliders, finds the first darkening and reads c = 4dNf.
 *
 * Physics from physics/light-speed (fizeauShift, fizeauBrightness, fizeauDarkFrequency) and
 * physics/light-basics (fizeauSpeed, C); round trip from physics/kinematics (echoTime).
 * Steps drive it with { N, f, d }.
 */

import { useEffect, useRef, useState } from "preact/hooks";
import { echoTime } from "~/physics/kinematics";
import { C, fizeauSpeed } from "~/physics/light-basics";
import {
  fizeauBrightness,
  fizeauDarkFrequency,
  fizeauShift,
} from "~/physics/light-speed";
import { markTask } from "~/progress/store";
import { subscribeSteps } from "~/ui/steps";
import { useFigureCanvas, type FrameInfo, type Palette } from "./core/canvas";
import { sci } from "./core/format";
import { withAlpha } from "./core/ink";
import {
  eyeGlyph,
  lampGlyph,
  mirrorGlyph,
  opaqueBody,
  ray,
  type Pt,
} from "./core/optics";
import { drawAxes, drawCurve, drawMarker, makePlot } from "./core/plot";
import SimShell, { Slider, type TaskDef } from "./core/SimShell";
import { label, ltr } from "./core/text";

const F_MAX = 40;
const N_MIN = 100;
const N_MAX = 1000;
const D_MIN = 1000;
const D_MAX = 10000;

const TASK_LABEL: Record<string, string> = {
  "first-dark":
    "סובבו את הגלגל מהר יותר ויותר עד שהאור החוזר נעלם בפעם הראשונה. חשבו מזה את c.",
  "bright-again": "המשיכו להאיץ: באיזה קצב סיבוב האור חוזר במלואו?",
  "half-d": "קרבו את המראה לחצי מהמרחק. באיזה קצב מופיעה עכשיו ההחשכה הראשונה?",
};

interface State {
  /** teeth */
  N: number;
  /** turns per second */
  f: number;
  /** wheel to far mirror [m] */
  d: number;
}

export interface FizeauWheelProps {
  id: string;
  N?: number;
  f?: number;
  d?: number;
  tasks?: string[];
}

const clamp = (x: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, x));
const roundTo = (x: number, step: number) => Math.round(x / step) * step;
const cleanF = (f: number) =>
  Number(clamp(roundTo(f, 0.05), 0, F_MAX).toFixed(2));
const cleanN = (n: number) => clamp(Math.round(n / 10) * 10, N_MIN, N_MAX);
const cleanD = (d: number) => clamp(Math.round(d), D_MIN, D_MAX);

const initial = (p: FizeauWheelProps): State => ({
  N: cleanN(p.N ?? 720),
  f: cleanF(p.f ?? 0),
  d: cleanD(p.d ?? 8633),
});
const pct = (b: number) => `${Math.round(b * 100)}%`;
const fmt = (x: number, d = 2) => x.toFixed(d).replace(/\.?0+$/, "");

export default function FizeauWheel(props: FizeauWheelProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [live, setLive] = useState("");
  const [focused, setFocused] = useState(false);
  const drag = useRef<{ x: number; f: number; plot: boolean } | null>(null);
  const start = useRef(initial(props));
  /** the state came from a step of the text: reaching a darkening then is not a task done */
  const fromStep = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({
    id,
    label: TASK_LABEL[id] ?? id,
  }));

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        fromStep.current = true;
        setS((prev) => ({
          N: typeof st.N === "number" ? cleanN(st.N) : prev.N,
          f: typeof st.f === "number" ? cleanF(st.f) : prev.f,
          d: typeof st.d === "number" ? cleanD(st.d) : prev.d,
        }));
      }),
    [props.id],
  );

  const tTrip = echoTime(s.d, C);
  const shift = fizeauShift(s.d, s.N, s.f);
  const bright = fizeauBrightness(s.d, s.N, s.f);
  const f1 = fizeauDarkFrequency(s.d, s.N);
  const cHere = fizeauSpeed(s.d, s.N, s.f);

  useEffect(() => {
    if (fromStep.current) return;
    const mark = (t: string) =>
      props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    if (bright < 0.06 && shift < 1) mark("first-dark");
    if (bright > 0.94 && shift > 0.9 && shift < 1.1) mark("bright-again");
    if (
      s.d <= start.current.d * 0.52 &&
      s.d >= start.current.d * 0.48 &&
      bright < 0.06 &&
      shift < 1
    )
      mark("half-d");
  }, [s, bright, shift, props.id, props.tasks]);

  /* ---------------------------------------------------------------- layout */
  const layout = (w: number, h: number) => {
    const beamY = Math.round(h * 0.2);
    const plate: Pt = [w * 0.2, beamY];
    const wheelX = w * 0.36;
    const wheelR = h * 0.12;
    const mirrorX = w * 0.93;
    const eye: Pt = [w * 0.06, beamY];
    const lamp: Pt = [w * 0.2, beamY + h * 0.2];
    const rim = { x: 14, y: h * 0.56, w: w * 0.44, h: h * 0.38 };
    const plotBox = { x: w * 0.6, y: h * 0.56, w: w * 0.36, h: h * 0.3 };
    return { beamY, plate, wheelX, wheelR, mirrorX, eye, lamp, rim, plotBox };
  };

  const drawApparatus = (
    ctx: CanvasRenderingContext2D,
    p: Palette,
    w: number,
    h: number,
  ) => {
    const L = layout(w, h);
    const y = L.beamY;
    // light: lamp up to the plate, plate to the far mirror (outgoing), back (returning) to the eye
    ray(ctx, L.lamp, [L.plate[0], y + 3], { color: p.ray, every: 60 });
    ray(ctx, [L.plate[0], y - 3], [L.mirrorX - 4, y - 3], {
      color: p.ray,
      every: 110,
    });
    ray(ctx, [L.mirrorX - 4, y + 3], [L.wheelX + 6, y + 3], {
      color: p.rayRefl,
      every: 110,
    });
    if (bright > 0.01)
      ray(ctx, [L.wheelX - 6, y + 3], [L.eye[0] + 22, y + 3], {
        color: p.rayRefl,
        every: 60,
        power: bright,
      });
    else {
      ctx.save();
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 2;
      const x = L.wheelX + 12;
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 6);
      ctx.lineTo(x + 6, y + 6);
      ctx.moveTo(x + 6, y - 6);
      ctx.lineTo(x - 6, y + 6);
      ctx.stroke();
      ctx.restore();
    }
    lampGlyph(ctx, p, L.lamp);
    label(ctx, p, "נורה", L.lamp[0] + 22, L.lamp[1] + 2, {
      color: p.ink2,
      size: 12,
      weight: 700,
      align: "left",
    });
    // the half-silvered plate, at 45°
    ctx.save();
    ctx.strokeStyle = withAlpha(p.ink2, 0.8);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(L.plate[0] - 13, y + 13);
    ctx.lineTo(L.plate[0] + 13, y - 13);
    ctx.stroke();
    ctx.restore();
    label(ctx, p, "זכוכית חצי־מחזירה", L.plate[0] - 8, y - 30, {
      color: p.ink2,
      size: 11,
      weight: 600,
    });
    eyeGlyph(ctx, p, L.eye, 0);
    label(ctx, p, `לעין מגיע: ${ltr(pct(bright))}`, L.eye[0] - 6, y + 36, {
      color: p.ink,
      size: 12,
      weight: 700,
      align: "left",
    });
    // the wheel, edge-on: a thin disc whose top rim the beam crosses, with teeth marked on its edge
    const top = y - 8;
    ctx.save();
    ctx.fillStyle = withAlpha(p.ink3, 0.25);
    ctx.strokeStyle = focused ? p.accent : p.ink;
    ctx.lineWidth = focused ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.rect(L.wheelX - 5, top, 10, 2 * L.wheelR);
    ctx.fill();
    ctx.stroke();
    // the axle and the motor
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(L.wheelX, top + L.wheelR);
    ctx.lineTo(L.wheelX + 34, top + L.wheelR);
    ctx.stroke();
    ctx.fillStyle = p.ink2;
    ctx.fillRect(L.wheelX + 34, top + L.wheelR - 9, 22, 18);
    ctx.restore();
    // a turning arrow beside the wheel: it says the wheel spins, and how fast
    label(
      ctx,
      p,
      `↻ ${ltr(`f = ${fmt(s.f)} 1/s`)}`,
      L.wheelX + 64,
      top + L.wheelR,
      { color: p.ink, size: 12, weight: 700, align: "left" },
    );
    label(
      ctx,
      p,
      `גלגל משונן, ${ltr(`N = ${s.N}`)} שיניים`,
      L.wheelX,
      top + 2 * L.wheelR + 16,
      { color: p.ink, size: 12, weight: 700 },
    );
    // the far mirror
    mirrorGlyph(ctx, p, [L.mirrorX, y - 26], [L.mirrorX, y + 26], -1, 0);
    label(ctx, p, "מראה", L.mirrorX - 4, y + 42, {
      color: p.ink2,
      size: 12,
      weight: 700,
      align: "right",
    });
    // the long way: a break mark, and the distance
    const mid = (L.wheelX + L.mirrorX) / 2;
    ctx.save();
    ctx.fillStyle = p.paper;
    ctx.fillRect(mid - 7, y - 12, 14, 24);
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mid - 9, y + 12);
    ctx.lineTo(mid - 3, y - 12);
    ctx.moveTo(mid + 3, y + 12);
    ctx.lineTo(mid + 9, y - 12);
    ctx.stroke();
    ctx.restore();
    label(
      ctx,
      p,
      `d = ${fmt(s.d / 1000, 3)} km`,
      mid,
      y + 28,
      { color: p.ink, size: 13, weight: 700 },
      false,
    );
    label(ctx, p, "לא בקנה מידה", mid, y + 46, {
      color: p.ink3,
      size: 11,
      weight: 600,
    });
  };

  /** the rim close up: a strip of teeth as the light leaves (top) and as it returns (bottom) */
  const drawRim = (
    ctx: CanvasRenderingContext2D,
    p: Palette,
    w: number,
    h: number,
  ) => {
    const { rim } = layout(w, h);
    const P = rim.w / 3.2; // one spacing (a tooth and a gap), px
    const spotX = rim.x + rim.w / 2 - P / 4; // the spot fills one gap as the light leaves
    const spotW = P / 2;
    const rowH = Math.min(34, rim.h * 0.26);
    label(ctx, p, "השפה של הגלגל מקרוב", rim.x, rim.y + 4, {
      color: p.ink2,
      size: 12,
      weight: 700,
      align: "left",
    });
    const row = (
      yTop: number,
      offset: number,
      title: string,
      returning: boolean,
    ) => {
      label(ctx, p, title, rim.x, yTop - 10, {
        color: p.ink,
        size: 12,
        weight: 600,
        align: "left",
      });
      ctx.save();
      ctx.beginPath();
      ctx.rect(rim.x, yTop, rim.w, rowH);
      ctx.clip();
      // teeth: [k·P + offset + P/2, (k+1)·P + offset) relative to the spot's left edge
      for (let k = -3; k <= 4; k++) {
        const x = spotX + (k + 0.5) * P + offset * P;
        opaqueBody(ctx, p, [
          [x, yTop],
          [x + P / 2, yTop],
          [x + P / 2, yTop + rowH],
          [x, yTop + rowH],
        ]);
      }
      // the light spot: bright where it is in a gap, crossed out where a tooth blocks it
      const color = returning ? p.rayRefl : p.ray;
      ctx.fillStyle = withAlpha(color, 0.55);
      ctx.fillRect(spotX, yTop + 4, spotW, rowH - 8);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(spotX, yTop + 4, spotW, rowH - 8);
      ctx.restore();
    };
    const y1 = rim.y + 30;
    const y2 = y1 + rowH + 30;
    row(y1, 0, "כשהאור יוצא: עובר ברווח", false);
    row(
      y2,
      -(shift % 1),
      `כשהאור חוזר: הגלגל זז ${ltr(fmt(shift, 2))} רווחים`,
      true,
    );
    // the teeth over the spot hide it: redraw them on top so the blocked part reads as dark (not colour)
    ctx.save();
    ctx.beginPath();
    ctx.rect(spotX, y2, spotW, rowH);
    ctx.clip();
    for (let k = -3; k <= 4; k++) {
      const x = spotX + (k + 0.5) * P - (shift % 1) * P;
      opaqueBody(ctx, p, [
        [x, y2],
        [x + P / 2, y2],
        [x + P / 2, y2 + rowH],
        [x, y2 + rowH],
      ]);
    }
    ctx.restore();
    label(
      ctx,
      p,
      `עובר: ${ltr(pct(bright))}`,
      spotX + spotW / 2,
      y2 + rowH + 14,
      { color: p.ink, size: 12, weight: 700 },
    );
  };

  const drawGraph = (
    ctx: CanvasRenderingContext2D,
    p: Palette,
    w: number,
    h: number,
  ) => {
    const { plotBox } = layout(w, h);
    const plot = makePlot(
      plotBox,
      { min: 0, max: F_MAX, label: "סיבובים בשנייה f" },
      { min: 0, max: 100, ticks: [0, 50, 100], label: "האור החוזר (%)" },
    );
    drawAxes(ctx, plot, p);
    drawCurve(ctx, plot, (f) => 100 * fizeauBrightness(s.d, s.N, f), {
      color: p.rayRefl,
      samples: 400,
    });
    drawMarker(ctx, plot, s.f, 100 * bright, p.accent, { guides: true });
    if (f1 <= F_MAX) {
      const x = plot.px(f1);
      label(
        ctx,
        p,
        ltr(`f₁ = ${fmt(f1, 2)}`),
        Math.min(x, plotBox.x + plotBox.w - 30),
        plotBox.y - 8,
        { color: p.ink2, size: 11, weight: 700 },
      );
    }
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    drawApparatus(ctx, p, view.w, view.h);
    drawRim(ctx, p, view.w, view.h);
    drawGraph(ctx, p, view.w, view.h);
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, {
    worldWidth: 1,
    worldHeight: 1,
    animate: false,
  });
  useEffect(invalidate, [s, focused]);

  const describe = (st: State) => {
    const b = fizeauBrightness(st.d, st.N, st.f);
    return `${fmt(st.f)} סיבובים בשנייה: לעין מגיעים ${Math.round(b * 100)} אחוז מהאור.`;
  };
  const set = (patch: Partial<State>) => {
    fromStep.current = false;
    const next = { ...s, ...patch };
    setS(next);
    setLive(describe(next));
  };

  const onPointer = (e: PointerEvent, phase: "down" | "move" | "up") => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const L = layout(v.w, v.h);
    if (phase === "up") {
      if (drag.current) setLive(describe(s));
      drag.current = null;
      setFocused(false);
      return;
    }
    const inPlot =
      sx >= L.plotBox.x &&
      sx <= L.plotBox.x + L.plotBox.w &&
      sy >= L.plotBox.y - 10 &&
      sy <= L.plotBox.y + L.plotBox.h + 10;
    if (phase === "down") {
      if (!inPlot && sy > v.h * 0.5) return;
      drag.current = { x: sx, f: s.f, plot: inPlot };
      setFocused(!inPlot);
      c.setPointerCapture(e.pointerId);
    }
    const dr = drag.current;
    if (!dr) return;
    // in the graph the pointer picks f; on the apparatus a sideways drag spins the wheel faster or slower
    const f = dr.plot
      ? ((sx - L.plotBox.x) / L.plotBox.w) * F_MAX
      : dr.f + (sx - dr.x) * 0.05;
    fromStep.current = false;
    setS((prev) => ({ ...prev, f: cleanF(f) }));
  };

  const onKey = (e: KeyboardEvent) => {
    const big = e.shiftKey;
    if (e.key === "ArrowRight" || e.key === "ArrowUp")
      set({ f: cleanF(s.f + (big ? 1 : 0.05)) });
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown")
      set({ f: cleanF(s.f - (big ? 1 : 0.05)) });
    else if (e.key === "PageUp") set({ N: cleanN(s.N + (big ? 100 : 10)) });
    else if (e.key === "PageDown") set({ N: cleanN(s.N - (big ? 100 : 10)) });
    else if (e.key === "Home") set({ f: 0 });
    else return;
    e.preventDefault();
  };

  return (
    <SimShell
      fig={props.id}
      label={`מתקן פיזו: גלגל משונן עם ${s.N} שיניים מסתובב ${fmt(s.f)} פעמים בשנייה, והמראה במרחק ${fmt(s.d / 1000, 3)} קילומטרים. בדרך הלוך ושוב האור נוסע ${sci(tTrip, 3)} שניות, ובזמן הזה הגלגל זז ${fmt(shift, 2)} רווחים בין שיניים. לעין מגיעים ${Math.round(bright * 100)} אחוז מהאור. ההחשכה הראשונה בקצב ${fmt(f1, 2)} סיבובים בשנייה.`}
      canvasRef={canvasRef}
      aspect={1.5}
      live={live}
      tasks={tasks}
      cursor="ew-resize"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, "down")}
      onPointerMove={(e) => onPointer(e, "move")}
      onPointerUp={(e) => onPointer(e, "up")}
      onReset={() => {
        setS(initial(props));
        setLive("האיור אופס.");
      }}
      readout={
        <>
          <span>
            הלוך ושוב:{" "}
            <b class="q">
              <bdi dir="ltr">t = 2d/c = {sci(tTrip, 3)} s</bdi>
            </b>
          </span>
          <span>
            הגלגל זז:{" "}
            <b class="q">
              <bdi dir="ltr">{fmt(shift, 2)}</bdi>
            </b>{" "}
            רווחים
          </span>
          <span>
            האור החוזר:{" "}
            <b class="q">
              <bdi dir="ltr">{pct(bright)}</bdi>
            </b>
          </span>
          <span>
            אם זו ההחשכה הראשונה:{" "}
            <b class="q">
              <bdi dir="ltr">c = 4dNf = {sci(cHere, 3)} m/s</bdi>
            </b>
          </span>
        </>
      }
      controls={
        <>
          <Slider
            label="קצב הסיבוב f (סיבובים בשנייה)"
            min={0}
            max={F_MAX}
            step={0.05}
            value={s.f}
            format={(v) => fmt(v)}
            onChange={(v) => set({ f: cleanF(v) })}
          />
          <Slider
            label="מספר השיניים N"
            min={N_MIN}
            max={N_MAX}
            step={10}
            value={s.N}
            format={(v) => String(v)}
            onChange={(v) => set({ N: cleanN(v) })}
          />
          <Slider
            label="המרחק למראה d"
            min={D_MIN}
            max={D_MAX}
            step={1}
            value={s.d}
            format={(v) => `${fmt(v / 1000, 3)} km`}
            onChange={(v) => set({ d: cleanD(v) })}
          />
          <p class="hint">
            גררו לרוחב את חלקו העליון של האיור כדי לסובב את הגלגל מהר יותר או
            לאט יותר, או לחצו על הגרף. במקלדת: החצים משנים את קצב הסיבוב (עם
            Shift בקפיצות גדולות), PageUp ו־PageDown משנים את מספר השיניים.
          </p>
        </>
      }
    />
  );
}
