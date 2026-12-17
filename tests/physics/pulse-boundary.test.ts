import { describe, expect, it } from 'vitest';
import { pulse, triangle } from '~/physics/pulse';
import {
  duration, edgesAt, endDisplacement, endSnapshot, endVelocity, heavierSpeed, jointDisplacement, jointParts, jointSnapshot,
  peakArrives, peakU, reflectionWindow, transmittedLength, wavetrain,
} from '~/physics/pulse-boundary';

// the lesson's end figure: steep front (rises over 2, falls over 1), 2 cm high, back edge at x = 8 at t = 0, 1 cm/s, end at 16
const p = pulse(triangle(2, 2, 1), 8, 1, 1);
const L = 16;

describe('an end', () => {
  it('a fixed end never moves; a free end swings to twice the amplitude when the peak arrives', () => {
    for (let t = 0; t <= 13; t += 0.5) expect(endDisplacement(p, L, 'fixed', L, t)).toBeCloseTo(0);
    expect(peakArrives(p, L)).toBeCloseTo(6);
    expect(endDisplacement(p, L, 'free', L, 6)).toBeCloseTo(4);
  });
  it('reflects inverted and mirrored at a fixed end, upright and mirrored at a free end', () => {
    // at t = 12 the reflection is over: the reflected pulse occupies [9, 12], steep side (now its front) on the left
    expect(endSnapshot(p, L, 'fixed', 12, 0).filter(([, y]) => y !== 0)).toEqual([[10, -2]]);
    expect(endDisplacement(p, L, 'fixed', 10, 12)).toBeCloseTo(-2);
    expect(endDisplacement(p, L, 'fixed', 11, 12)).toBeCloseTo(-1);
    expect(endDisplacement(p, L, 'free', 11, 12)).toBeCloseTo(1);
    expect(endDisplacement(p, L, 'free', 9.5, 12)).toBeCloseTo(1);
  });
  it('draws the rope during the reflection corner by corner', () => {
    // t = 6: the peak is at the wall; incident rises from 14 to 16, the image's front part comes back over 15..16
    expect(endSnapshot(p, L, 'fixed', 6, 0)).toEqual([[0, 0], [14, 0], [15, 1], [16, 0]]);
    expect(endSnapshot(p, L, 'free', 6, 0)).toEqual([[0, 0], [14, 0], [15, 1], [16, 4]]);
  });
  it('a symmetric pulse at a fixed end: the rope is flat for an instant, but moving', () => {
    const s = pulse(triangle(2, 2, 2), 8, 1, 1); // [8, 12], peak at 10
    const t = 6; // the pulse is centred on the wall
    for (const x of [12, 13, 14, 15]) expect(endDisplacement(s, L, 'fixed', x, t)).toBeCloseTo(0);
    expect(endVelocity(s, L, 'fixed', 15, t)).toBeCloseTo(-2);
    expect(endVelocity(s, L, 'fixed', 14.5, t)).toBeCloseTo(-2); // the whole stretch 14..16 moves down
    expect(endVelocity(s, L, 'fixed', 13, t)).toBeCloseTo(0); // outside the pulse
  });
  it('the reflection lasts as long as the pulse takes to pass a point', () => {
    const w = reflectionWindow(p, L);
    expect(w.arrives).toBeCloseTo(5);
    expect(w.leaves).toBeCloseTo(8);
    expect(duration(3, 1)).toBeCloseTo(w.leaves - w.arrives);
  });
});

describe('a joint', () => {
  const inc = pulse(triangle(3, 3, 1), 2, 2, 1); // light rope, 2 cm/s, [2, 6]
  it('light to heavy: reflected inverted, transmitted upright and half as long', () => {
    const v2 = heavierSpeed(2, 4);
    expect(v2).toBeCloseTo(1);
    const parts = jointParts(inc, 12, v2);
    expect(parts.r).toBeCloseTo(-1 / 3);
    expect(parts.tau).toBeCloseTo(2 / 3);
    expect(edgesAt(parts.reflected, 7)).toEqual({ front: 4, back: 8 });
    expect(edgesAt(parts.transmitted, 7)).toEqual({ front: 16, back: 14 });
    expect(transmittedLength(4, 2, 1)).toBeCloseTo(2);
    const snap = jointSnapshot(inc, 12, v2, 7, 0, 24);
    expect(snap.far.find(([x]) => x === 15.5)?.[1]).toBeCloseTo(2);
    expect(jointDisplacement(inc, 12, v2, 5, 7)).toBeCloseTo(-1);
  });
  it('heavy to light: reflected upright, transmitted upright, taller and twice as long', () => {
    const heavy = pulse(triangle(3, 3, 1), 2, 1, 1);
    const parts = jointParts(heavy, 12, 2);
    expect(parts.r).toBeCloseTo(1 / 3);
    expect(parts.tau).toBeCloseTo(4 / 3);
    expect(edgesAt(parts.transmitted, 12)).toEqual({ front: 24, back: 16 });
    expect(jointDisplacement(heavy, 12, 2, 22, 12)).toBeCloseTo(4);
  });
  it('the same rope on both sides: nothing reflects', () => {
    const parts = jointParts(inc, 12, 2);
    expect(parts.r).toBeCloseTo(0);
    expect(parts.tau).toBeCloseTo(1);
  });
});

describe('a wavetrain', () => {
  it('whole oscillations that start and end at rest', () => {
    const w = wavetrain(2, 2, 3, 8);
    expect(w.vertices[0]).toEqual([0, 0]);
    expect(w.vertices.at(-1)).toEqual([6, 0]);
    expect(Math.max(...w.vertices.map(([, y]) => y))).toBeCloseTo(2);
    expect(peakU(w)).toBeCloseTo(0.5);
  });
});
