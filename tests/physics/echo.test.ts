import { describe, expect, it } from 'vitest';
import {
  ECHO_GAP, SEABED, SEABED_LENGTH, SOUND_TISSUE, approachingEchoTime, depthsFromTimes, distanceAtEcho, distanceAtEmission, frontAt,
  hearDuration, minEchoDistance, pingTime, pulseLength, seabedDepth, shipSpeeds, speedFromClaps, twoCliffEchoes, twoLayerDepth, twoLayerTime,
} from '../../src/physics/echo';
import { echoDistance, echoTime } from '../../src/physics/kinematics';
import { SOUND } from '../../src/physics/wave-basics';
import { C, DIST } from '../../src/physics/light-basics';

describe('echo: 2d = vt', () => {
  it('a wall 170 m away answers after 1 s in air', () => {
    expect(echoTime(170, SOUND.air)).toBeCloseTo(1, 12);
    expect(echoDistance(SOUND.air, 1)).toBe(170);
  });
  it('the shortest distance for a separate echo is about 17 m in air and 75 m in water', () => {
    expect(ECHO_GAP).toBe(0.1);
    expect(minEchoDistance(SOUND.air)).toBeCloseTo(17, 12);
    expect(minEchoDistance(SOUND.water)).toBeCloseTo(75, 12);
  });
  it('laser to the Moon and back takes 2.56 s', () => {
    expect(echoTime(DIST.moon, C)).toBeCloseTo(2.56, 12);
  });
  it('ultrasound: 13 μs in tissue is 1 cm deep', () => {
    expect(echoDistance(SOUND_TISSUE, 13e-6)).toBeCloseTo(0.01001, 5);
  });
});

describe('the sound front during a round trip', () => {
  it('goes out, comes back, and is home after 2d/v', () => {
    expect(frontAt(0.25, 170, 340)).toEqual({ x: 85, phase: 'out' });
    expect(frontAt(0.5, 170, 340)).toEqual({ x: 170, phase: 'out' });
    const back = frontAt(0.75, 170, 340);
    expect(back.phase).toBe('back');
    expect(back.x).toBeCloseTo(85, 12);
    expect(frontAt(1, 170, 340).phase).toBe('done');
    expect(frontAt(-1, 170, 340)).toEqual({ x: 0, phase: 'out' });
  });
});

describe('clapping in rhythm with the echo', () => {
  it('20 intervals in 11.8 s from a wall 100 m away give about 339 m/s', () => {
    expect(speedFromClaps(100, 20, 11.8)).toBeCloseTo(338.98, 2);
  });
  it('is 2d / t_echo when n = 1', () => {
    expect(speedFromClaps(85, 1, 0.5)).toBe(340);
  });
});

describe('an echo heard on the move', () => {
  it('a car at 20 m/s that honks 360 m from a cliff hears the echo after 2 s', () => {
    expect(approachingEchoTime(360, 20, 340)).toBeCloseTo(2, 12);
    expect(distanceAtEmission(2, 20, 340)).toBeCloseTo(360, 12);
    expect(distanceAtEcho(2, 20, 340)).toBeCloseTo(320, 12);
  });
  it('a source at rest is the plain echo', () => {
    expect(approachingEchoTime(170, 0, 340)).toBe(echoTime(170, 340));
  });
});

describe('an echo sounder on ice', () => {
  it('0.6 m of ice and 6.8 ms put the bottom 5.4 m down', () => {
    expect(twoLayerDepth(6.8e-3, 0.6, 3000, 1500)).toBeCloseTo(5.4, 9);
    expect(twoLayerTime(0.6, 5.4, 3000, 1500)).toBeCloseTo(6.8e-3, 12);
  });
});

describe('a pulse sent and heard on the move', () => {
  it('a moving source shortens the pulse, a moving hearer shortens the hearing', () => {
    expect(pulseLength(10, 340, 20)).toBe(3200);
    expect(hearDuration(3200, 340, 60)).toBe(8);
  });
  it('the two speeds come back from the three durations', () => {
    const v = 332;
    const t0 = 450;
    const t1 = hearDuration(pulseLength(t0, v, 26), v, 11);
    const t2 = hearDuration(pulseLength(t1, v, 11), v, 26);
    const { u1, u2 } = shipSpeeds(t0, t1, t2, v);
    expect(u1).toBeCloseTo(26, 9);
    expect(u2).toBeCloseTo(11, 9);
  });
});

describe('two cliffs', () => {
  it('echoes at 2a/v, 2b/v, then 2(a+b)/v', () => {
    const ts = twoCliffEchoes(170, 340, 340, 4);
    expect(ts.slice(0, 3)).toEqual([1, 2, 3]);
    expect(ts).toContain(4); // 2(2a + b)/v
  });
});

describe('the seabed of the sonar figure', () => {
  it('starts shallow, has a wreck and a trench, and interpolates linearly', () => {
    expect(seabedDepth(0)).toBe(20);
    expect(seabedDepth(-10)).toBe(20);
    expect(seabedDepth(SEABED_LENGTH + 10)).toBe(SEABED[SEABED.length - 1][1]);
    expect(seabedDepth(565)).toBe(42);
    expect(seabedDepth(900)).toBe(140);
    expect(seabedDepth(225)).toBeCloseTo(38.5, 12);
  });
  it('ping times turn back into the same depths', () => {
    const xs = [0, 300, 565, 900];
    const ts = xs.map((x) => pingTime(x));
    expect(ts[3]).toBeCloseTo(0.18667, 5);
    depthsFromTimes(ts, 1500).forEach((d, i) => expect(d).toBeCloseTo(seabedDepth(xs[i]), 9));
  });
});
