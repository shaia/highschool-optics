/**
 * Lesson 2.4 (echo: distance from a round-trip time). The core relation, 2d = v·t, is in ./kinematics
 * (echoDistance, echoTime); this file adds what the lesson's figures and problems need around it:
 * where the sound front is during a round trip, the shortest distance that gives a separate echo, the
 * clapping-in-rhythm measurement of the speed of sound, an echo heard by a source that moves toward the
 * wall, the echoes between two cliffs, and the seabed the sonar figure surveys.
 */
import { echoDistance, echoTime } from './kinematics';

/** Speed of sound in soft tissue, m/s: what an ultrasound scanner assumes. */
export const SOUND_TISSUE = 1540;

/** The shortest gap, in seconds, at which the ear hears a reflected sound as a separate echo. */
export const ECHO_GAP = 0.1;

/** The nearest wall that still gives a separate echo: 2d = v·0.1 s, about 17 m in air. */
export const minEchoDistance = (v: number, gap = ECHO_GAP) => echoDistance(v, gap);

export type FrontPhase = 'out' | 'back' | 'done';

/**
 * The sound front of a round trip to a wall d away, at time t after the clap: its distance x from the
 * source, and whether it is going out, coming back, or already home (t ≥ 2d/v).
 */
export function frontAt(t: number, d: number, v: number): { x: number; phase: FrontPhase } {
  const there = d / v;
  if (t <= 0) return { x: 0, phase: 'out' };
  if (t <= there) return { x: v * t, phase: 'out' };
  if (t < 2 * there) return { x: 2 * d - v * t, phase: 'back' };
  return { x: 0, phase: 'done' };
}

/**
 * Clapping in rhythm with the echo: each clap is made the moment the echo of the previous one arrives,
 * so one interval is one round trip. n intervals timed together in a total time T give
 * t_echo = T/n and v = 2d/t_echo = 2d·n/T.
 */
export const speedFromClaps = (d: number, n: number, total: number) => (2 * d * n) / total;

/**
 * A source moving toward the wall at speed u sends a sound when it is D from the wall. The sound goes D
 * there, and meets the source on the way back: v·t + u·t = 2D, so t = 2D/(v + u).
 */
export const approachingEchoTime = (D: number, u: number, v: number) => (2 * D) / (v + u);
/** The inverse: the distance at the moment of the sound, from the echo time heard on the move. */
export const distanceAtEmission = (t: number, u: number, v: number) => ((v + u) * t) / 2;
/** And the distance at the moment the echo is heard: D − u·t = (v − u)·t/2. */
export const distanceAtEcho = (t: number, u: number, v: number) => ((v - u) * t) / 2;

/**
 * An echo sounder on a layer (ice) of thickness h over water: the sound crosses the layer at v1 and the
 * water at v2, down and back, to a bottom H below the top: t = 2(h/v1 + (H − h)/v2).
 */
export const twoLayerTime = (h: number, H: number, v1: number, v2: number) => 2 * (h / v1 + (H - h) / v2);
/** The inverse: the depth of the bottom below the top from the echo time. */
export const twoLayerDepth = (t: number, h: number, v1: number, v2: number) => h + (t / 2 - h / v1) * v2;

/**
 * A sound that lasts t0, sent by a source that moves at u in the direction the sound travels: the
 * front leaves at once, the tail leaves u·t0 further on, so the pulse in the air is (v − u)·t0 long.
 */
export const pulseLength = (t0: number, v: number, u: number) => (v - u) * t0;
/** How long an observer moving at w toward a pulse of length L hears it: it sweeps the pulse at v + w. */
export const hearDuration = (L: number, v: number, w: number) => L / (v + w);

/**
 * Two ships approach each other at u1 and u2. Ship 1 sounds for t0; ship 2 hears it for t1; the
 * reflection off ship 2 reaches ship 1 and lasts t2. Then t1(v + u2) = t0(v − u1) and
 * t2(v + u1) = t1(v − u2): two linear equations for u1 and u2.
 */
export function shipSpeeds(t0: number, t1: number, t2: number, v: number): { u1: number; u2: number } {
  const u1 = (v * (t0 - 2 * t1 + t2)) / (t0 - t2);
  const u2 = (v * (t0 - t1) - t0 * u1) / t1;
  return { u1, u2 };
}

/**
 * A clap between two cliffs, a from one and b from the other: the first echoes arrive after 2a/v and
 * 2b/v, then both sounds have crossed the whole valley and return together after 2(a + b)/v, and so on.
 * Returns the distinct arrival times up to tMax, sorted.
 */
export function twoCliffEchoes(a: number, b: number, v: number, tMax: number): number[] {
  const out = new Set<number>();
  // a path that bounces k times off the near cliff and l times off the far one, |k − l| ≤ 1, k + l ≥ 1
  for (let k = 0; k < 50; k++) {
    for (let l = Math.max(0, k - 1); l <= k + 1; l++) {
      if (k + l === 0) continue;
      const t = (2 * (k * a + l * b)) / v;
      if (t <= tMax + 1e-12) out.add(Number(t.toPrecision(12)));
    }
  }
  return [...out].sort((x, y) => x - y);
}

/**
 * The seabed of the sonar figure: depth in metres under a point x metres along a 1200 m track.
 * A shallow shelf, a slope, a wreck on the flat bottom, a trench, and a rise. Linear between the points.
 */
export const SEABED: readonly (readonly [number, number])[] = [
  [0, 20],
  [150, 22],
  [300, 55],
  [450, 60],
  [520, 60],
  [550, 42],
  [580, 42],
  [610, 60],
  [750, 62],
  [850, 140],
  [950, 140],
  [1050, 80],
  [1200, 75],
];
export const SEABED_LENGTH = 1200;

export function seabedDepth(x: number): number {
  const pts = SEABED;
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x0, y0] = pts[i - 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}

/** The echo time of a ping sent straight down from x (sound in sea water, default 1500 m/s). */
export const pingTime = (x: number, v = 1500) => echoTime(seabedDepth(x), v);

/** Depths from a series of measured echo times: d = v·t/2 for each. */
export const depthsFromTimes = (times: readonly number[], v: number) => times.map((t) => echoDistance(v, t));
