/**
 * A trip from the Earth to a target, on a logarithmic distance line (lesson 1.3). The student picks the
 * target (across the classroom, a geostationary satellite, the Moon, Mars at its closest, the Sun, Proxima
 * Centauri) and what travels (light, sound, a plane, a car), launches it and reads the clock.
 *
 * The line is logarithmic: every tick is ten times farther than the one before, so a classroom and the
 * nearest star fit on one line. The traveller moves at a constant speed, so on this line it seems to slow
 * down: each decade takes ten times longer than the one before. A second, ordinary bar under the line shows
 * how much of the way is done. Every trip that arrives is added to a table under the figure, sorted by time,
 * which is the ranking the lesson asks for.
 *
 * Whatever the trip, the animation lasts a few real seconds; the clock shows the true time t = d/v. With
 * reduced motion (or still mode) "launch" jumps to the arrival, and the step button and slider move the
 * traveller by tenths of the way.
 *
 * Physics from physics/kinematics (time, distance), physics/light-basics (C, DIST) and physics/light-speed
 * (SPEED, TRIP, bestUnit, timeIn). Steps drive it with { target, mover, p (0–1 of the way), play }.
 */

import { useEffect, useRef, useState } from "preact/hooks";
import { distance, time } from "~/physics/kinematics";
import { DIST } from "~/physics/light-basics";
import {
  SPEED,
  TRIP,
  bestUnit,
  timeIn,
  type TimeUnit,
} from "~/physics/light-speed";
import { markTask } from "~/progress/store";
import { motionAllowed } from "~/progress/settings";
import { subscribeSteps } from "~/ui/steps";
import { useFigureCanvas, type FrameInfo } from "./core/canvas";
import { sci, superscript } from "./core/format";
import { withAlpha } from "./core/ink";
import { ray } from "./core/optics";
import SimShell, { Slider, Toggle, type TaskDef } from "./core/SimShell";
import { label, ltr } from "./core/text";

const TARGETS = [
  { id: "classroom", he: "קצה הכיתה", d: TRIP.classroom },
  { id: "satellite", he: "לוויין תקשורת", d: DIST.geoSatellite },
  { id: "moon", he: "הירח", d: DIST.moon },
  { id: "mars", he: "מאדים", d: DIST.mars },
  { id: "sun", he: "השמש", d: DIST.sun },
  { id: "proxima", he: "פרוקסימה קנטאורי", d: DIST.proximaCentauri },
] as const;
type TargetId = (typeof TARGETS)[number]["id"];

const MOVERS = [
  { id: "light", he: "אור", v: SPEED.light },
  { id: "sound", he: "קול", v: SPEED.sound },
  { id: "plane", he: "מטוס", v: SPEED.plane },
  { id: "car", he: "מכונית", v: SPEED.car },
] as const;
type MoverId = (typeof MOVERS)[number]["id"];

/** the table of arrivals under the figure */
const TABLE = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "0.85rem",
  fontVariantNumeric: "tabular-nums",
} as const;
const CELL = {
  padding: "3px 6px",
  borderBottom: "1px solid var(--rule)",
  textAlign: "center",
} as const;

const UNIT_HE: Record<TimeUnit, string> = {
  s: "שניות",
  min: "דקות",
  h: "שעות",
  day: "ימים",
  year: "שנים",
};

/** the line runs from 1 m to 10¹⁷ m */
const LOG_MIN = 0;
const LOG_MAX = 17;
/** real seconds an animated trip lasts, whatever its true time */
const DURATION = 4;

const TASK_LABEL: Record<string, string> = {
  moon: "שלחו אור אל הירח. כמה זמן לקחה הדרך?",
  "plane-moon": "שלחו מטוס אל הירח. כמה ימים זה לקח?",
  "all-movers": "שלחו אל הירח את כל ארבעת הנוסעים, ודרגו אותם בטבלה.",
  sun: "שלחו אור אל השמש. כמה דקות ושניות?",
  star: "שלחו אור אל פרוקסימה קנטאורי. כמה שנים?",
  classroom: "שלחו אור אל קצה הכיתה. למה נראה שהאור מגיע מיד?",
};

interface Trip {
  target: TargetId;
  mover: MoverId;
  t: number;
}

interface State {
  target: TargetId;
  mover: MoverId;
  /** fraction of the way done, 0–1 */
  p: number;
  playing: boolean;
}

export interface LightTripProps {
  id: string;
  target?: TargetId;
  mover?: MoverId;
  p?: number;
  tasks?: string[];
}

const targetOf = (id: string) => TARGETS.find((t) => t.id === id) ?? TARGETS[2];
const moverOf = (id: string) => MOVERS.find((m) => m.id === id) ?? MOVERS[0];
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const initial = (p: LightTripProps): State => ({
  target: targetOf(p.target ?? "moon").id,
  mover: moverOf(p.mover ?? "light").id,
  p: clamp01(p.p ?? 0),
  playing: false,
});

/** "1.28 s" with the exponent as superscript when needed */
const secs = (t: number) => `${sci(t, 3)} s`;
/** the time in the largest unit of at least 1, in Hebrew: "8.33 דקות" */
function human(t: number): string {
  const u = bestUnit(t);
  if (u === "s") return `${sci(t, 3)} שניות`;
  return `${sci(timeIn(t, u), 3)} ${UNIT_HE[u]}`;
}

export default function LightTrip(props: LightTripProps) {
  const [s, setS] = useState<State>(() => initial(props));
  const [trips, setTrips] = useState<Trip[]>([]);
  const [live, setLive] = useState("");
  const [focused, setFocused] = useState(false);
  const raf = useRef(0);
  const drag = useRef(false);
  /** the state came from a step of the text, not from the student: an arrival then is not a task done */
  const fromStep = useRef(false);
  const tasks: TaskDef[] = (props.tasks ?? []).map((id) => ({
    id,
    label: TASK_LABEL[id] ?? id,
  }));

  const target = targetOf(s.target);
  const mover = moverOf(s.mover);
  const T = time(target.d, mover.v);
  const tNow = s.p * T;
  const dNow = distance(mover.v, tNow);

  useEffect(
    () =>
      subscribeSteps(props.id, (st) => {
        fromStep.current = true;
        setS((prev) => {
          const next: State = {
            target:
              typeof st.target === "string"
                ? targetOf(st.target).id
                : prev.target,
            mover:
              typeof st.mover === "string" ? moverOf(st.mover).id : prev.mover,
            p: typeof st.p === "number" ? clamp01(st.p) : prev.p,
            playing: st.play === true,
          };
          if (next.playing && next.p >= 1) next.p = 0;
          return next;
        });
      }),
    [props.id],
  );

  // the clock: real frames move the traveller while playing
  useEffect(() => {
    if (!s.playing) return;
    if (!motionAllowed()) {
      setS((prev) => ({ ...prev, p: 1, playing: false }));
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setS((prev) => {
        const p = clamp01(prev.p + dt / DURATION);
        return { ...prev, p, playing: p < 1 };
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing]);

  // an arrival goes into the table, and is announced
  useEffect(() => {
    if (s.p < 1 || fromStep.current) return;
    setTrips((prev) => {
      if (prev.some((x) => x.target === s.target && x.mover === s.mover))
        return prev;
      return [...prev, { target: s.target, mover: s.mover, t: T }].sort(
        (a, b) => a.t - b.t,
      );
    });
    setLive(`${mover.he} הגיע אל ${target.he} אחרי ${human(T)}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.p >= 1, s.target, s.mover]);

  useEffect(() => {
    const mark = (t: string) =>
      props.tasks?.includes(t) && markTask(`${props.id}:${t}`);
    const done = (tg: TargetId, mv: MoverId) =>
      trips.some((x) => x.target === tg && x.mover === mv);
    if (done("moon", "light")) mark("moon");
    if (done("moon", "plane")) mark("plane-moon");
    if (MOVERS.every((m) => done("moon", m.id))) mark("all-movers");
    if (done("sun", "light")) mark("sun");
    if (done("proxima", "light")) mark("star");
    if (done("classroom", "light")) mark("classroom");
  }, [trips, props.id, props.tasks]);

  /* ---------------------------------------------------------------- geometry */
  const geom = (w: number, h: number) => {
    const x0 = 56;
    const x1 = w - 36;
    const axisY = Math.round(h * 0.36);
    const barY = Math.round(h * 0.66);
    const px = (d: number) =>
      x0 +
      ((Math.log10(Math.max(d, 1)) - LOG_MIN) / (LOG_MAX - LOG_MIN)) *
        (x1 - x0);
    return { x0, x1, axisY, barY, px };
  };

  const draw = ({ ctx, view, palette: p }: FrameInfo) => {
    const { w, h } = view;
    const { x0, x1, axisY, barY, px } = geom(w, h);
    const isLight = mover.id === "light";
    const col = isLight ? p.ray : p.ink2;

    label(ctx, p, "ציר המרחק: כל שנתה רחוקה פי 10 מהקודמת", 14, 22, {
      color: p.ink2,
      size: 12,
      weight: 600,
      align: "left",
    });

    // the axis with a tick per decade, numbers every second decade
    ctx.save();
    ctx.strokeStyle = p.ink2;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x0, axisY);
    ctx.lineTo(x1, axisY);
    ctx.stroke();
    ctx.lineWidth = 1;
    for (let e = LOG_MIN; e <= LOG_MAX; e++) {
      const x = px(10 ** e);
      ctx.beginPath();
      ctx.moveTo(x, axisY - 4);
      ctx.lineTo(x, axisY + 4);
      ctx.stroke();
      if (e % 2 === 0)
        label(
          ctx,
          p,
          `10${superscript(e)} m`,
          x,
          axisY + 50,
          { color: p.ink3, size: 10, weight: 500 },
          false,
        );
    }
    ctx.restore();

    // the Earth, where every trip starts
    ctx.save();
    ctx.fillStyle = p.ink2;
    ctx.beginPath();
    ctx.arc(x0, axisY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    label(ctx, p, "כדור הארץ", x0, axisY + 24, {
      color: p.ink,
      size: 12,
      weight: 700,
    });

    // the targets, labels alternately above and below so neighbours do not collide
    TARGETS.forEach((tg, i) => {
      const x = px(tg.d);
      const chosen = tg.id === target.id;
      ctx.save();
      ctx.strokeStyle = chosen ? p.accent : p.ink;
      ctx.fillStyle = chosen ? p.accent : p.paper;
      ctx.lineWidth = chosen ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(x, axisY, chosen ? 6.5 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      const above = i % 2 === 0;
      const lx = Math.min(w - 64, Math.max(50, x));
      label(ctx, p, tg.he, lx, above ? axisY - 20 : axisY + 24, {
        color: chosen ? p.accent : p.ink,
        size: chosen ? 14 : 12,
        weight: chosen ? 800 : 600,
      });
    });

    // the traveller: a ray (chevrons show the way it goes) from the Earth to where it is now
    const xNow = px(dNow);
    if (dNow > 1)
      ray(ctx, [x0, axisY], [xNow, axisY], {
        color: col,
        every: 70,
        width: isLight ? 3 : 2.4,
        dash: isLight ? undefined : [7, 4],
      });
    ctx.save();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(xNow, axisY, focused ? 8 : 6.5, 0, Math.PI * 2);
    ctx.fill();
    if (isLight) {
      ctx.fillStyle = withAlpha(p.ray, 0.25);
      ctx.beginPath();
      ctx.arc(xNow, axisY, 13, 0, Math.PI * 2);
      ctx.fill();
    }
    if (focused) {
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(xNow, axisY, 11, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // an ordinary bar: how much of the way is done
    label(ctx, p, "חלק הדרך שכבר עבר (בקנה מידה רגיל)", 14, barY - 22, {
      color: p.ink2,
      size: 12,
      weight: 600,
      align: "left",
    });
    ctx.save();
    ctx.fillStyle = withAlpha(p.ink3, 0.18);
    ctx.fillRect(x0, barY - 6, x1 - x0, 12);
    ctx.fillStyle = withAlpha(col, 0.75);
    ctx.fillRect(x0, barY - 6, (x1 - x0) * s.p, 12);
    ctx.strokeStyle = p.ink3;
    ctx.strokeRect(x0, barY - 6, x1 - x0, 12);
    ctx.restore();
    label(
      ctx,
      p,
      "0%",
      x0,
      barY + 20,
      { color: p.ink3, size: 11, weight: 500 },
      false,
    );
    label(
      ctx,
      p,
      "100%",
      x1 - 6,
      barY + 20,
      { color: p.ink3, size: 11, weight: 500 },
      false,
    );
    label(
      ctx,
      p,
      `${Math.round(s.p * 100)}%`,
      Math.max(x0 + 16, Math.min(x1 - 40, x0 + (x1 - x0) * s.p)),
      barY + 20,
      { color: p.ink, size: 12, weight: 700 },
      false,
    );

    // the clock, bottom left
    label(
      ctx,
      p,
      `t = ${secs(tNow)}`,
      14,
      h - 44,
      { color: p.ink, size: 20, weight: 800, align: "left" },
      false,
    );
    label(
      ctx,
      p,
      `${mover.he} אל ${target.he}: ${s.p >= 1 ? "הגיע" : "בדרך"}`,
      14,
      h - 18,
      { color: col, size: 13, weight: 700, align: "left" },
    );
    label(ctx, p, `כל הדרך: ${ltr(secs(T))}`, w - 16, h - 18, {
      color: p.ink2,
      size: 13,
      weight: 700,
      align: "right",
    });
  };

  const { canvasRef, invalidate, viewRef } = useFigureCanvas(draw, {
    worldWidth: 1,
    worldHeight: 1,
    animate: false,
  });
  useEffect(invalidate, [s, focused]);

  const choose = (patch: Partial<State>) => {
    fromStep.current = false;
    cancelAnimationFrame(raf.current);
    const next = { ...s, ...patch, p: 0, playing: false };
    setS(next);
    const tg = targetOf(next.target);
    const mv = moverOf(next.mover);
    setLive(
      `${mv.he} אל ${tg.he}: מרחק ${sci(tg.d, 3)} מטרים, מהירות ${sci(mv.v, 3)} מטרים בשנייה.`,
    );
  };

  const launch = () => {
    fromStep.current = false;
    if (s.playing) {
      setS({ ...s, playing: false });
      setLive("נעצר.");
      return;
    }
    setS({ ...s, p: s.p >= 1 ? 0 : s.p, playing: true });
    setLive(`${mover.he} יצא אל ${target.he}.`);
  };

  const stepOn = () => {
    fromStep.current = false;
    setS({ ...s, playing: false, p: clamp01(Math.round(s.p * 10 + 1) / 10) });
  };

  const onKey = (e: KeyboardEvent) => {
    const ti = TARGETS.findIndex((t) => t.id === s.target);
    const mi = MOVERS.findIndex((m) => m.id === s.mover);
    fromStep.current = false;
    if (e.key === "ArrowRight")
      choose({ target: TARGETS[Math.min(TARGETS.length - 1, ti + 1)].id });
    else if (e.key === "ArrowLeft")
      choose({ target: TARGETS[Math.max(0, ti - 1)].id });
    else if (e.key === "ArrowDown")
      choose({ mover: MOVERS[Math.min(MOVERS.length - 1, mi + 1)].id });
    else if (e.key === "ArrowUp")
      choose({ mover: MOVERS[Math.max(0, mi - 1)].id });
    else if (e.key === " " || e.key === "Enter") launch();
    else if (e.key === "PageUp") stepOn();
    else if (e.key === "Home") setS({ ...s, p: 0, playing: false });
    else if (e.key === "End") setS({ ...s, p: 1, playing: false });
    else return;
    e.preventDefault();
  };

  const onPointer = (e: PointerEvent, phase: "down" | "move" | "up") => {
    const v = viewRef.current;
    const c = e.currentTarget as HTMLCanvasElement;
    if (!v) return;
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const { x0, x1, axisY, px } = geom(v.w, v.h);
    if (phase === "up") {
      drag.current = false;
      setFocused(false);
      return;
    }
    const nearAxis = Math.abs(sy - axisY) < 34;
    if (phase === "down") {
      if (!nearAxis) return;
      // a click on a target picks it; anywhere else on the line drags the traveller
      const hit = TARGETS.find(
        (tg) => Math.abs(px(tg.d) - sx) < 9 && Math.abs(px(dNow) - sx) > 9,
      );
      if (hit && hit.id !== s.target) {
        choose({ target: hit.id });
        return;
      }
      drag.current = true;
      fromStep.current = false;
      setFocused(true);
      c.setPointerCapture(e.pointerId);
    }
    if (!drag.current) return;
    const frac = (Math.max(x0, Math.min(x1, sx)) - x0) / (x1 - x0);
    const d = 10 ** (LOG_MIN + frac * (LOG_MAX - LOG_MIN));
    setS((prev) => ({
      ...prev,
      playing: false,
      p: clamp01(d <= 1 ? 0 : d / targetOf(prev.target).d),
    }));
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    setS(initial(props));
    setTrips([]);
    setLive("האיור אופס, והטבלה התרוקנה.");
  };

  return (
    <SimShell
      fig={props.id}
      label={`ציר מרחק לוגריתמי מכדור הארץ עד הכוכב הקרוב. ${mover.he} נע אל ${target.he}, מרחק ${sci(target.d, 3)} מטרים, במהירות ${sci(mover.v, 3)} מטרים בשנייה. כל הדרך לוקחת ${human(T)}. עכשיו עבר ${Math.round(s.p * 100)} אחוז מהדרך, והשעון מראה ${sci(tNow, 3)} שניות.`}
      canvasRef={canvasRef}
      aspect={1.6}
      live={live}
      tasks={tasks}
      cursor="grab"
      onKeyDown={onKey}
      onPointerDown={(e) => onPointer(e, "down")}
      onPointerMove={(e) => onPointer(e, "move")}
      onPointerUp={(e) => onPointer(e, "up")}
      onReset={reset}
      readout={
        <>
          <span>
            מרחק:{" "}
            <b class="q">
              <bdi dir="ltr">d = {sci(target.d, 3)} m</bdi>
            </b>
          </span>
          <span>
            מהירות:{" "}
            <b class="q">
              <bdi dir="ltr">v = {sci(mover.v, 3)} m/s</bdi>
            </b>
          </span>
          <span>
            זמן:{" "}
            <b class="q">
              <bdi dir="ltr">t = d/v = {secs(T)}</bdi>
            </b>{" "}
            = <b class="q">{human(T)}</b>
          </span>
        </>
      }
      controls={
        <>
          <div class="group" role="group" aria-label="היעד">
            {TARGETS.map((tg) => (
              <Toggle
                key={tg.id}
                label={tg.he}
                on={tg.id === s.target}
                onChange={() => choose({ target: tg.id })}
              />
            ))}
          </div>
          <div class="group" role="group" aria-label="מי נוסע">
            {MOVERS.map((m) => (
              <Toggle
                key={m.id}
                label={m.he}
                on={m.id === s.mover}
                onChange={() => choose({ mover: m.id })}
              />
            ))}
          </div>
          <div class="group" role="group" aria-label="השעון">
            <Toggle
              label={s.playing ? "עצירה" : s.p >= 1 ? "שוב מההתחלה" : "שגרו"}
              on={s.playing}
              onChange={launch}
            />
            <Toggle label="צעד של עשירית הדרך" on={false} onChange={stepOn} />
          </div>
          <Slider
            label="חלק הדרך שעבר"
            min={0}
            max={1}
            step={0.01}
            value={s.p}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => {
              fromStep.current = false;
              setS({ ...s, p: v, playing: false });
            }}
          />
          {mover.id !== "light" && (
            <p class="hint">
              {mover.id === "sound"
                ? 'בדמיון בלבד: קול צריך אוויר או חומר אחר, ובחלל אין. כאן הוא "נוסע" כאילו היה אוויר כל הדרך.'
                : "בדמיון בלבד: כאילו הייתה דרך ישרה עד היעד, והנוסע לא עוצר אף פעם."}
            </p>
          )}
          {trips.length > 0 && (
            <div style={{ width: "100%", overflowX: "auto" }}>
              <table style={TABLE}>
                <caption
                  style={{
                    textAlign: "start",
                    color: "var(--ink-2)",
                    paddingBottom: "4px",
                  }}
                >
                  הנסיעות שהגיעו, מהקצרה לארוכה
                </caption>
                <thead>
                  <tr>
                    <th scope="col" style={CELL}>
                      מי
                    </th>
                    <th scope="col" style={CELL}>
                      לאן
                    </th>
                    <th scope="col" style={CELL}>
                      זמן בשניות
                    </th>
                    <th scope="col" style={CELL}>
                      זמן ביחידה נוחה
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {trips.map((x) => (
                    <tr key={`${x.target}-${x.mover}`}>
                      <td style={CELL}>{moverOf(x.mover).he}</td>
                      <td style={CELL}>{targetOf(x.target).he}</td>
                      <td style={CELL}>
                        <bdi dir="ltr">{secs(x.t)}</bdi>
                      </td>
                      <td style={CELL}>{human(x.t)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p class="hint">
            לחצו על יעד שעל הציר כדי לבחור אותו, וגררו את הנוסע לאורך הציר.
            במקלדת: חץ ימינה ושמאלה בוחרים יעד, חץ למעלה ולמטה בוחרים מי נוסע,
            רווח משגר ועוצר, PageUp מתקדם בעשירית הדרך.
          </p>
        </>
      }
    />
  );
}
