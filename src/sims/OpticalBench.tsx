/**
 * The optical bench of lesson 4.3: finding the focal length of a converging lens from measurements.
 * Units are centimetres. A lit object (an arrow) stands at x = 0 on a rail; the lens and a screen slide
 * along it. Light travels left to right.
 *
 * `measure`: the student moves the lens or the screen until the image on the screen is sharp (the blur
 * spot under the figure shrinks to nothing), then records the pair (u, v). The graph shows the recorded
 * table as 1/v against 1/u (a straight line whose two intercepts are 1/f, fitted by least squares), as
 * v against u (a curve: no single slope to read), or as uv against u + v (a straight line of slope f).
 * The focal length of the lens is hidden until a step reveals it: the point is to find it.
 *
 * `screen`: the object and the screen are a fixed distance D apart and only the lens moves. The graph is
 * the blur on the screen against the lens position: it touches zero twice when D > 4f, once at D = 4f,
 * and never below.
 *
 * Physics: physics/lens (focalFromReciprocals, lensPositionsForScreen, rayToward, outAt) and
 * physics/lens-data (blurDiameter, sampleRun, focalFromProductSum, intercepts).
 * Steps drive it with { mode, u, s, D, x, graph, data: 'sample' | 'clear', marks, showF }.
 */

import { useEffect, useRef, useState } from "preact/hooks";
import {
  focalFromReciprocals,
  lensPositionsForScreen,
  outAt,
  rayToward,
  type ThinLens,
} from "~/physics/lens";
import {
  blurDiameter,
  focalFromProductSum,
  intercepts,
  sampleRun,
  type Pair,
} from "~/physics/lens-data";
import { markTask } from "~/progress/store";
import { subscribeSteps } from "~/ui/steps";
import { useFigureCanvas, type FrameInfo, type Palette } from "./core/canvas";
import { withAlpha } from "./core/ink";
import {
  lensGlyph,
  objectArrow,
  opticalAxis,
  ray,
  type Pt,
} from "./core/optics";
import {
  drawAxes,
  drawCurve,
  drawMarker,
  insetBox,
  makePlot,
  type Box,
} from "./core/plot";
import SimShell, { Slider, Toggle, type TaskDef } from "./core/SimShell";
import { label, MINUS } from "./core/text";

const TASK_LABEL: Record<string, string> = {
  sharp: "הזיזו את המסך עד שהדמות עליו חדה.",
  five: "רשמו לפחות חמש מדידות, במקומות שונים של העדשה.",
  fit: "הציגו את הגרף של 1/v כפונקציה של 1/u, עם ארבע נקודות לפחות, וקראו ממנו את רוחק המוקד.",
  two: "מצאו את שני המקומות של העדשה שבהם הדמות על המסך חדה.",
  none: "קרבו את המסך לעצם עד שאין אף מקום שבו הדמות חדה.",
};

/** the lens: aperture (diameter) and the object's height [cm] */
const APERTURE = 4;
const OBJ_H = 3;
/** a blur spot smaller than this [cm] looks sharp to the eye */
const SHARP = 0.1;
const RAIL = 140;
/** the object distances of the sample run in the lesson */
const SAMPLE_U = [20, 25, 30, 40, 50, 60];

type Mode = "measure" | "screen";
type Graph = "recip" | "raw" | "uv";
type Sel = "lens" | "screen";

interface State {
  mode: Mode;
  /** measure: lens position (= u) and screen distance from the lens */
  u: number;
  s: number;
  /** screen: object–screen distance and lens position */
  D: number;
  x: number;
  graph: Graph;
  points: Pair[];
  sel: Sel;
  marks: boolean;
  showF: boolean;
}

export interface OpticalBenchProps {
  id: string;
  /** focal length of the lens on the bench [cm] */
  f?: number;
  mode?: Mode;
  u?: number;
  s?: number;
  D?: number;
  x?: number;
  graph?: Graph;
  /** start with the lesson's sample table */
  sample?: boolean;
  marks?: boolean;
  showF?: boolean;
  tasks?: string[];
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const fmt = (x: number, d = 1) => {
  if (!Number.isFinite(x)) return "∞";
  const t = x.toFixed(d).replace(/\.?0+$/, "");
  return (t === "-0" ? "0" : t).replace("-", MINUS);
};

export default function OpticalBench(props: OpticalBenchProps) {
  const f = props.f ?? 15;
  const initial = (): State => ({
    mode: props.mode ?? "measure",
    u: props.u ?? 25,
    s: props.s ?? 45,
    D: props.D ?? 80,
    x: props.x ?? 25,
    graph: props.graph ?? "recip",
    points: props.sample ? sampleRun(f, SAMPLE_U) : [],
    sel: "screen",
    marks: props.marks ?? false,
    showF: props.showF ?? false,
  });
  const [s, setS] = useState<State>(initial);
  const [live, setLive] = useState("");
  const [focused, setFocused] = useState(false);
  const drag = useRef<Sel | null>(null);
  const seen = useRef({ near: false, far: false });
  const geo = useRef<{ X0: number; sx: number; benchH: number } | null>(null);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({
    id,
    label: TASK_LABEL[id] ?? id,
  }));

  const clampState = (st: State): State => {
    const D = Math.max(30, Math.min(RAIL - 10, Math.round(st.D)));
    const u = Math.max(5, Math.min(90, Math.round(st.u * 2) / 2));
    const sc = Math.max(5, Math.min(RAIL - u, r1(st.s)));
    const x = Math.max(2, Math.min(D - 2, Math.round(st.x * 2) / 2));
    return { ...st, D, u, s: sc, x };
  };

  useEffect(
    () =>
      subscribeSteps(props.id, (st) =>
        setS((prev) => {
          const num = (k: string, d: number) =>
            typeof st[k] === "number" ? (st[k] as number) : d;
          const next: State = {
            ...prev,
            mode:
              st.mode === "measure" || st.mode === "screen"
                ? st.mode
                : prev.mode,
            u: num("u", prev.u),
            s: num("s", prev.s),
            D: num("D", prev.D),
            x: num("x", prev.x),
            graph:
              st.graph === "recip" || st.graph === "raw" || st.graph === "uv"
                ? st.graph
                : prev.graph,
            marks: typeof st.marks === "boolean" ? st.marks : prev.marks,
            showF: typeof st.showF === "boolean" ? st.showF : prev.showF,
          };
          if (st.data === "sample") next.points = sampleRun(f, SAMPLE_U);
          if (st.data === "clear") next.points = [];
          return clampState(next);
        }),
      ),
    [props.id],
  );

  /* ---- the physics of the current state */
  const lensX = s.mode === "measure" ? s.u : s.x;
  const screenX = s.mode === "measure" ? s.u + s.s : s.D;
  const uNow = lensX;
  const sNow = screenX - lensX;
  const blur = blurDiameter(uNow, f, sNow, APERTURE);
  const sharp = blur < SHARP;
  const positions = lensPositionsForScreen(s.D, f);
  const recipFit = s.points.length >= 2 ? focalFromReciprocals(s.points) : null;
  const uvFit = s.points.length >= 2 ? focalFromProductSum(s.points) : null;

  useEffect(() => {
    const has = (t: string) => props.tasks?.includes(t);
    const mark = (t: string) => has(t) && markTask(`${props.id}:${t}`);
    if (s.mode === "measure") {
      if (sharp) mark("sharp");
      if (s.points.length >= 5) mark("five");
      if (s.graph === "recip" && s.points.length >= 4) mark("fit");
    } else {
      if (sharp && positions.length === 2) {
        if (Math.abs(s.x - positions[0]) < 1) seen.current.near = true;
        if (Math.abs(s.x - positions[1]) < 1) seen.current.far = true;
      }
      if (seen.current.near && seen.current.far) mark("two");
      if (s.D < 4 * f) mark("none");
    }
  }, [s, props.id, props.tasks, sharp, positions.length]);

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const benchH = Math.round(h * 0.42);
    const pad = 18;
    const X0 = pad + 26;
    const sx = (w - X0 - pad) / RAIL;
    geo.current = { X0, sx, benchH };
    const axisY = benchH * 0.46;
    const sy = (benchH * 0.26) / OBJ_H;
    const X = (x: number) => X0 + x * sx;
    const Y = (y: number) => axisY - y * sy;
    const S = (pt: readonly [number, number]): Pt => [X(pt[0]), Y(pt[1])];

    // ---- the bench
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, benchH);
    ctx.clip();
    opticalAxis(ctx, p, axisY, 0, w);
    // the rail with a ruler every 10 cm
    const railY = benchH - 30;
    ctx.strokeStyle = p.ink3;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X(0), railY);
    ctx.lineTo(X(RAIL), railY);
    for (let c = 0; c <= RAIL; c += 10) {
      ctx.moveTo(X(c), railY);
      ctx.lineTo(X(c), railY + (c % 50 === 0 ? 8 : 5));
    }
    ctx.stroke();
    for (let c = 0; c <= RAIL; c += 20)
      label(
        ctx,
        p,
        String(c),
        X(c),
        railY + 17,
        { color: p.ink3, size: 10, weight: 500 },
        false,
      );

    // the lamp behind the object
    ctx.fillStyle = p.ink2;
    ctx.fillRect(X(0) - 22, axisY - 12, 14, 24);
    const lens: ThinLens = { x: lensX, f, half: APERTURE / 2 };
    const P: [number, number] = [0, OBJ_H];
    // the cone from the tip of the object: both rims and the centre of the lens, up to the screen
    const rays = [APERTURE / 2, 0, -APERTURE / 2].map((y) =>
      rayToward(lens, P, [lensX, y]),
    );
    const tips = rays.map((rr) => outAt(rr, screenX));
    ctx.fillStyle = withAlpha(p.ray, 0.1);
    ctx.beginPath();
    ctx.moveTo(...S(P));
    ctx.lineTo(...S(rays[0].hit));
    ctx.lineTo(...S(tips[0]));
    ctx.lineTo(...S(tips[2]));
    ctx.lineTo(...S(rays[2].hit));
    ctx.closePath();
    ctx.fill();
    for (const rr of rays) {
      ray(ctx, S(P), S(rr.hit), { color: p.ray, width: 1.6, every: 70 });
      ray(ctx, S(rr.hit), S(outAt(rr, screenX)), {
        color: p.ray,
        width: 1.6,
        every: 70,
      });
    }
    objectArrow(ctx, p, S([0, 0]), S(P), "object");
    const lensSel =
      focused && s.mode === "measure"
        ? s.sel === "lens"
        : focused && s.mode === "screen";
    lensGlyph(
      ctx,
      p,
      X(lensX),
      Y(APERTURE / 2) - 8,
      Y(-APERTURE / 2) + 8,
      true,
      { glass: true, focused: lensSel },
    );
    // the screen
    const scrSel = focused && s.mode === "measure" && s.sel === "screen";
    ctx.fillStyle = scrSel ? p.accent : p.ink2;
    ctx.fillRect(X(screenX), axisY - benchH * 0.36, 5, benchH * 0.72);
    // the sharp lens positions of a fixed D
    if (s.mode === "screen" && s.marks) {
      for (const q of positions) {
        ctx.save();
        ctx.strokeStyle = p.accent;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(X(q), axisY - benchH * 0.3);
        ctx.lineTo(X(q), railY);
        ctx.stroke();
        ctx.restore();
      }
    }
    label(ctx, p, "עצם", X(0), railY - 9, { color: p.ink2, size: 11 });
    label(ctx, p, "עדשה", X(lensX), railY - 9, {
      color: lensSel ? p.accent : p.ink2,
      size: 11,
    });
    label(ctx, p, "מסך", X(screenX) + 6, railY - 9, {
      color: scrSel ? p.accent : p.ink2,
      size: 11,
      align: "left",
    });
    ctx.restore();

    // ---- what the screen shows
    const scr: Box = {
      x: 8,
      y: benchH + 8,
      w: Math.round(w * 0.3),
      h: h - benchH - 16,
    };
    ctx.save();
    ctx.fillStyle = p.paper2;
    ctx.strokeStyle = p.rule;
    ctx.fillRect(scr.x, scr.y, scr.w, scr.h);
    ctx.strokeRect(scr.x, scr.y, scr.w, scr.h);
    label(ctx, p, "מה רואים על המסך", scr.x + scr.w / 2, scr.y + 14, {
      color: p.ink2,
      size: 12,
    });
    ctx.beginPath();
    ctx.rect(scr.x, scr.y + 26, scr.w, scr.h - 26);
    ctx.clip();
    // the centre ray fixes where the image of the tip lands: −h·s/u; the blur spreads it by the spot's diameter
    const k = (scr.h - 40) / 16; // px per cm on the screen view
    const cx = scr.x + scr.w / 2;
    const cy = scr.y + 26 + (scr.h - 26) / 2;
    const tipY = (-OBJ_H * sNow) / uNow;
    const rad = (blur / 2) * k;
    const copies = rad < 0.6 ? 1 : 18;
    for (let i = 0; i < copies; i++) {
      const a = (2 * Math.PI * i) / copies;
      const dx = copies === 1 ? 0 : rad * Math.cos(a);
      const dy = copies === 1 ? 0 : rad * Math.sin(a);
      ctx.globalAlpha = copies === 1 ? 1 : Math.max(0.05, 2.2 / copies);
      objectArrow(
        ctx,
        p,
        [cx + dx, cy + dy],
        [cx + dx, cy - tipY * k + dy],
        "real",
      );
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    label(
      ctx,
      p,
      sharp ? "חדה" : "מטושטשת",
      scr.x + scr.w / 2,
      scr.y + scr.h - 12,
      { color: sharp ? p.accent : p.ink2, size: 12, weight: 700 },
    );

    // ---- the graph
    const gb = insetBox(
      { x: scr.x + scr.w + 8, y: benchH, w: w - scr.w - 24, h: h - benchH },
      { l: 58, r: 12, t: 14, b: 46 },
    );
    if (s.mode === "screen") return plotBlur(ctx, p, gb);
    if (s.graph === "recip") plotRecip(ctx, p, gb);
    else if (s.graph === "raw") plotRaw(ctx, p, gb);
    else plotUV(ctx, p, gb);
  };

  const points = (
    ctx: CanvasRenderingContext2D,
    px: (x: number) => number,
    py: (y: number) => number,
    pts: Pair[],
    color: string,
  ) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    for (const [a, b] of pts) {
      ctx.beginPath();
      ctx.arc(px(a), py(b), 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  };

  const plotRecip = (ctx: CanvasRenderingContext2D, p: Palette, box: Box) => {
    const ticks = [0, 0.02, 0.04, 0.06, 0.08];
    const f2 = (x: number) => (x === 0 ? "0" : x.toFixed(2));
    const pl = makePlot(
      box,
      { min: 0, max: 0.08, ticks, format: f2, label: '1/u (1/ס"מ)' },
      { min: 0, max: 0.08, ticks, format: f2, label: '1/v (1/ס"מ)' },
    );
    drawAxes(ctx, pl, p);
    if (recipFit) {
      const ic = intercepts(recipFit);
      drawCurve(
        ctx,
        pl,
        (x) => (x <= ic.x ? recipFit.slope * x + recipFit.intercept : NaN),
        { color: p.accent, width: 2 },
      );
      drawMarker(ctx, pl, 0, ic.y, p.accent, { radius: 4 });
      drawMarker(ctx, pl, ic.x, 0, p.accent, { radius: 4 });
      label(
        ctx,
        p,
        "1/f",
        pl.px(0) + 22,
        pl.py(ic.y) - 2,
        { color: p.accent, size: 12, weight: 700 },
        false,
      );
      label(
        ctx,
        p,
        "1/f",
        pl.px(ic.x) + 4,
        pl.py(0) - 12,
        { color: p.accent, size: 12, weight: 700 },
        false,
      );
    }
    points(
      ctx,
      pl.px,
      pl.py,
      s.points.map(([u, v]) => [1 / u, 1 / v]),
      p.ink,
    );
  };

  const plotRaw = (ctx: CanvasRenderingContext2D, p: Palette, box: Box) => {
    const pl = makePlot(
      box,
      { min: 0, max: 80, label: 'u (ס"מ)' },
      { min: 0, max: 140, label: 'v (ס"מ)' },
    );
    drawAxes(ctx, pl, p);
    points(ctx, pl.px, pl.py, s.points, p.ink);
    if (s.points.length >= 3)
      label(
        ctx,
        p,
        "עקומה: אין לה שיפוע אחד",
        pl.box.x + pl.box.w - 6,
        pl.box.y + 12,
        { color: p.ink2, size: 11, align: "right" },
      );
  };

  const plotUV = (ctx: CanvasRenderingContext2D, p: Palette, box: Box) => {
    const pl = makePlot(
      box,
      { min: 0, max: 160, label: 'u + v (ס"מ)' },
      {
        min: 0,
        max: 2400,
        ticks: [0, 600, 1200, 1800, 2400],
        format: (x) => String(x),
        label: 'uv (ס"מ²)',
      },
    );
    drawAxes(ctx, pl, p);
    if (uvFit)
      drawCurve(ctx, pl, (x) => uvFit.slope * x + uvFit.intercept, {
        color: p.accent,
        width: 2,
      });
    points(
      ctx,
      pl.px,
      pl.py,
      s.points.map(([u, v]) => [u + v, u * v]),
      p.ink,
    );
  };

  const plotBlur = (ctx: CanvasRenderingContext2D, p: Palette, box: Box) => {
    const pl = makePlot(
      box,
      { min: 0, max: s.D, label: 'מקום העדשה (ס"מ מהעצם)' },
      {
        min: 0,
        max: 4,
        ticks: [0, 1, 2, 3, 4],
        label: 'קוטר הכתם על המסך (ס"מ)',
      },
    );
    drawAxes(ctx, pl, p);
    drawCurve(
      ctx,
      pl,
      (x) =>
        x > 0.5 && x < s.D - 0.5 ? blurDiameter(x, f, s.D - x, APERTURE) : NaN,
      { color: p.accent, width: 2.2, samples: 400 },
    );
    drawMarker(ctx, pl, s.x, Math.min(4, blur), p.ray, { guides: true });
  };

  const { canvasRef, invalidate } = useFigureCanvas(draw, {
    worldWidth: 1,
    worldHeight: 1,
    animate: false,
  });
  useEffect(invalidate, [s, focused]);

  const say = (st: State) => {
    const lx = st.mode === "measure" ? st.u : st.x;
    const sc = st.mode === "measure" ? st.u + st.s : st.D;
    const b = blurDiameter(lx, f, sc - lx, APERTURE);
    return `העדשה ${fmt(lx)} ס"מ מהעצם, המסך ${fmt(sc - lx)} ס"מ מהעדשה. ${b < SHARP ? "הדמות חדה." : `הדמות מטושטשת: קוטר הכתם ${fmt(b, 2)} ס"מ.`}`;
  };
  const update = (patch: Partial<State>) => {
    const next = clampState({ ...s, ...patch });
    setS(next);
    return next;
  };

  const record = () => {
    if (s.mode !== "measure" || !sharp) return;
    const pair: Pair = [s.u, r1(s.s)];
    const points = [...s.points.filter(([u]) => u !== s.u), pair].sort(
      (a, b) => a[0] - b[0],
    );
    setS({ ...s, points });
    setLive(
      `נרשמה מדידה: u = ${fmt(pair[0])} ס"מ, v = ${fmt(pair[1])} ס"מ. בטבלה ${points.length} מדידות.`,
    );
  };

  const onPointer = (e: PointerEvent, phase: "down" | "move" | "up") => {
    const g = geo.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!g) return;
    const r = c.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    const xcm = (px - g.X0) / g.sx;
    if (phase === "down") {
      if (py > g.benchH) return;
      let which: Sel = "lens";
      if (s.mode === "measure")
        which =
          Math.abs(xcm - s.u) < Math.abs(xcm - (s.u + s.s)) ? "lens" : "screen";
      drag.current = which;
      setFocused(true);
      if (s.mode === "measure") setS({ ...s, sel: which });
      c.setPointerCapture(e.pointerId);
      return;
    }
    if (phase === "up") {
      if (drag.current) setLive(say(s));
      drag.current = null;
      return;
    }
    if (!drag.current) return;
    if (s.mode === "screen") update({ x: xcm });
    // moving the lens keeps the screen where it stands on the rail
    else if (drag.current === "lens")
      update({ u: xcm, s: s.u + s.s - Math.round(xcm * 2) / 2, sel: "lens" });
    else update({ s: xcm - s.u, sel: "screen" });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      record();
      e.preventDefault();
      return;
    }
    if (e.key === " " && s.mode === "measure") {
      const sel: Sel = s.sel === "lens" ? "screen" : "lens";
      setS({ ...s, sel });
      setLive(
        sel === "lens" ? "החצים מזיזים את העדשה." : "החצים מזיזים את המסך.",
      );
      e.preventDefault();
      return;
    }
    const big = e.shiftKey ? 5 : 1;
    let d = 0;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") d = 1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") d = -1;
    else return;
    e.preventDefault();
    let next: State;
    if (s.mode === "screen") next = update({ x: s.x + 0.5 * big * d });
    else if (s.sel === "lens")
      next = update({ u: s.u + 0.5 * big * d, s: s.s - 0.5 * big * d });
    else next = update({ s: s.s + 0.1 * big * d });
    setLive(say(next));
  };

  const fitF = s.graph === "uv" ? uvFit?.f : recipFit?.f;
  const graphHe: Record<Graph, string> = {
    recip: "גרף של 1/v כפונקציה של 1/u",
    raw: "גרף של v כפונקציה של u",
    uv: "גרף של uv כפונקציה של u + v",
  };
  const label0 =
    s.mode === "measure"
      ? `ספסל אופטי: עצם מואר, עדשה מרכזת ומסך. ${say(s)} בטבלה ${s.points.length} מדידות, והן מוצגות ב${graphHe[s.graph]}.${fitF ? ` רוחק המוקד מהגרף: ${fmt(fitF)} ס"מ.` : ""}`
      : `ספסל אופטי: העצם והמסך במרחק קבוע של ${s.D} ס"מ זה מזה, ורק העדשה זזה. ${say(s)} ${positions.length === 2 ? "יש שני מקומות של העדשה שבהם הדמות חדה." : positions.length === 1 ? "יש מקום אחד בלבד שבו הדמות חדה." : "אין אף מקום שבו הדמות חדה."} הגרף מראה את קוטר הכתם על המסך כפונקציה של מקום העדשה.`;

  return (
    <SimShell
      fig={props.id}
      label={label0}
      canvasRef={canvasRef}
      aspect={4 / 3}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, "down")}
      onPointerMove={(e) => onPointer(e, "move")}
      onPointerUp={(e) => onPointer(e, "up")}
      onReset={() => {
        seen.current = { near: false, far: false };
        setS(initial());
        setLive("האיור אופס.");
      }}
      readout={
        <>
          <span>
            <b class="q">u = {fmt(uNow)} ס"מ</b>
          </span>
          <span>
            מסך מהעדשה: <b class="q">{fmt(sNow)} ס"מ</b>
          </span>
          <span>
            קוטר הכתם: <b class="q">{fmt(blur, 2)} ס"מ</b>{" "}
            {sharp ? "(חדה)" : ""}
          </span>
          {s.mode === "measure" ? (
            <span>
              רוחק המוקד מהגרף:{" "}
              <b class="q">{fitF ? `${fmt(fitF)} ס"מ` : "—"}</b>
            </span>
          ) : (
            <span>
              <b class="q">
                D = {s.D} ס"מ, 4f = {s.showF ? `${4 * f} ס"מ` : "?"}
              </b>
            </span>
          )}
          <span>
            רוחק המוקד האמיתי:{" "}
            <b class="q">{s.showF ? `${fmt(f)} ס"מ` : "מוסתר"}</b>
          </span>
        </>
      }
      controls={
        s.mode === "measure" ? (
          <>
            <div class="group" role="group" aria-label="מה מזיזים">
              <span class="group-label">מזיזים:</span>
              <Toggle
                label="את העדשה"
                on={s.sel === "lens"}
                onChange={() => setS({ ...s, sel: "lens" })}
              />
              <Toggle
                label="את המסך"
                on={s.sel === "screen"}
                onChange={() => setS({ ...s, sel: "screen" })}
              />
            </div>
            <Slider
              label="מרחק העדשה מהעצם u"
              min={10}
              max={70}
              step={0.5}
              value={s.u}
              format={(x) => `${fmt(x)} ס"מ`}
              onChange={(x) => setLive(say(update({ u: x })))}
            />
            <Slider
              label="מרחק המסך מהעדשה"
              min={5}
              max={RAIL - s.u}
              step={0.1}
              value={s.s}
              format={(x) => `${fmt(x)} ס"מ`}
              onChange={(x) => setLive(say(update({ s: x })))}
            />
            <div class="group" role="group" aria-label="הטבלה">
              <button
                type="button"
                class="toggle"
                disabled={!sharp}
                onClick={record}
              >
                רשמו מדידה (Enter)
              </button>
              <button
                type="button"
                class="toggle"
                onClick={() => {
                  setS({ ...s, points: [] });
                  setLive("הטבלה נוקתה.");
                }}
              >
                נקו את הטבלה
              </button>
              <button
                type="button"
                class="toggle"
                onClick={() => {
                  setS({ ...s, points: sampleRun(f, SAMPLE_U) });
                  setLive("נטענה טבלה לדוגמה של שש מדידות.");
                }}
              >
                טבלה לדוגמה
              </button>
            </div>
            <div class="group" role="group" aria-label="איזה גרף">
              <Toggle
                label={<bdi dir="ltr">1/v – 1/u</bdi>}
                on={s.graph === "recip"}
                onChange={() => setS({ ...s, graph: "recip" })}
              />
              <Toggle
                label={<bdi dir="ltr">v – u</bdi>}
                on={s.graph === "raw"}
                onChange={() => setS({ ...s, graph: "raw" })}
              />
              <Toggle
                label={<bdi dir="ltr">uv – (u + v)</bdi>}
                on={s.graph === "uv"}
                onChange={() => setS({ ...s, graph: "uv" })}
              />
              <Toggle
                label="הראו את f"
                on={s.showF}
                onChange={(v) => setS({ ...s, showF: v })}
              />
            </div>
            {s.points.length > 0 && (
              <div
                style={{ flexBasis: "100%", width: "100%", overflowX: "auto" }}
              >
                <table
                  class="q"
                  dir="ltr"
                  style={{ fontSize: "0.85rem", borderCollapse: "collapse" }}
                  aria-label="טבלת המדידות"
                >
                  <thead>
                    <tr>
                      <th style={{ padding: "0 0.6em" }}>u (cm)</th>
                      <th style={{ padding: "0 0.6em" }}>v (cm)</th>
                      <th style={{ padding: "0 0.6em" }}>1/u</th>
                      <th style={{ padding: "0 0.6em" }}>1/v</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.points.map(([u, v]) => (
                      <tr key={u}>
                        <td style={{ padding: "0 0.6em" }}>{fmt(u)}</td>
                        <td style={{ padding: "0 0.6em" }}>{fmt(v)}</td>
                        <td style={{ padding: "0 0.6em" }}>
                          {(1 / u).toFixed(4)}
                        </td>
                        <td style={{ padding: "0 0.6em" }}>
                          {(1 / v).toFixed(4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          <>
            <Slider
              label="המרחק בין העצם למסך D"
              min={30}
              max={RAIL - 10}
              step={1}
              value={s.D}
              format={(x) => `${x} ס"מ`}
              onChange={(x) => setLive(say(update({ D: x })))}
            />
            <Slider
              label="מקום העדשה"
              min={2}
              max={s.D - 2}
              step={0.5}
              value={s.x}
              format={(x) => `${fmt(x)} ס"מ`}
              onChange={(x) => setLive(say(update({ x })))}
            />
            <Toggle
              label="סמנו את המקומות החדים"
              on={s.marks}
              onChange={(v) => setS({ ...s, marks: v })}
            />
            <Toggle
              label="הראו את f"
              on={s.showF}
              onChange={(v) => setS({ ...s, showF: v })}
            />
          </>
        )
      }
    />
  );
}
