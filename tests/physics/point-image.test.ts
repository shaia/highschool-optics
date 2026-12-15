import { describe, expect, it } from 'vitest';
import { imageOfPoint, incidenceAngle, reflectDir, type Mirror } from '~/physics/mirror';
import {
  extensionOnNormal,
  extensionsMeet,
  fanRays,
  footOfNormal,
  hitForAngle,
  imageDistance,
  imageVelocity,
  incidenceDeg,
  lineMeet,
  litByReflection,
  objectDistance,
  pointAlong,
  rayToEye,
  reflectedPatch,
} from '~/physics/point-image';
import { dist, sub, type Vec2 } from '~/physics/vec';

// a vertical mirror on the y-axis, reflecting toward +x (as in mirror.test.ts)
const wall: Mirror = { a: [0, 25], b: [0, -25] };
// a slanted mirror, to be sure nothing depends on the mirror being vertical
const slant: Mirror = { a: [-10, 30], b: [20, -10] };

describe('lineMeet', () => {
  it('meets two lines, and refuses parallel ones', () => {
    const q = lineMeet([0, 0], [1, 1], [2, 0], [-1, 1])!;
    expect(q[0]).toBeCloseTo(1, 12);
    expect(q[1]).toBeCloseTo(1, 12);
    expect(lineMeet([0, 0], [1, 0], [0, 1], [2, 0])).toBeNull();
  });
});

describe('the image from two reflected rays', () => {
  it('any two rays: their backward extensions meet at imageOfPoint', () => {
    for (const m of [wall, slant]) {
      const P: Vec2 = [18, 7];
      const img = imageOfPoint(P, m);
      const fan = fanRays(P, m, 9);
      expect(fan).toHaveLength(9);
      for (let i = 0; i < fan.length; i++) {
        for (let j = i + 1; j < fan.length; j++) {
          const q = extensionsMeet(P, m, fan[i].hit, fan[j].hit)!;
          expect(dist(q, img)).toBeLessThan(1e-9);
        }
      }
    }
  });
  it('the ray along the normal comes straight back, and its extension is the normal', () => {
    const P: Vec2 = [30, 4];
    const N = footOfNormal(P, wall);
    expect(N[0]).toBeCloseTo(0, 12);
    expect(N[1]).toBeCloseTo(4, 12);
    const q = extensionsMeet(P, wall, N, pointAlong(P, wall, 40))!;
    expect(q[0]).toBeCloseTo(-30, 9);
    expect(q[1]).toBeCloseTo(4, 9);
  });
  it('a point behind the mirror sends no ray to it', () => {
    expect(fanRays([-5, 0], wall, 5)).toEqual([]);
    expect(extensionsMeet([-5, 0], wall, [0, 1], [0, 2])).toBeNull();
  });
});

describe('the proof: d′ = d, on the normal through P', () => {
  it('the extension of every reflected ray crosses the normal d behind the mirror', () => {
    for (const m of [wall, slant]) {
      const P: Vec2 = [12, 9];
      const d = objectDistance(P, m);
      for (const s of [-40, -7, 3, 15, 60]) {
        const r = extensionOnNormal(P, m, pointAlong(P, m, s))!;
        expect(r.behind).toBeCloseTo(d, 9);
        expect(dist(r.point, imageOfPoint(P, m))).toBeLessThan(1e-9);
      }
      expect(imageDistance(P, m)).toBeCloseTo(d, 12);
    }
  });
  it('the worked numbers: d = 30 cm, A 40 cm from N gives θ1 = 53.13° and P′A = PA = 50 cm', () => {
    const P: Vec2 = [30, 0];
    const A = pointAlong(P, wall, 40);
    expect(incidenceDeg(P, wall, A)).toBeCloseTo(53.13, 2);
    expect(dist(P, A)).toBeCloseTo(50, 12);
    expect(dist(imageOfPoint(P, wall), A)).toBeCloseTo(50, 12);
  });
  it('hitForAngle puts the hit at d·tanθ from the foot, and the angle comes back', () => {
    const P: Vec2 = [25, 0];
    expect(hitForAngle(P, wall, 30)[1]).toBeCloseTo(-14.434, 3);
    expect(hitForAngle(P, wall, 60, -1)[1]).toBeCloseTo(43.301, 3);
    expect(incidenceDeg(P, slant, hitForAngle(P, slant, 37))).toBeCloseTo(37, 9);
  });
  it('the reflected ray obeys the law of reflection (θ1′ = θ1)', () => {
    const P: Vec2 = [20, -6];
    const A: Vec2 = [0, 11];
    const inc = sub(A, P);
    expect((incidenceAngle(reflectDir(inc, wall), wall) * 180) / Math.PI).toBeCloseTo(incidenceDeg(P, wall, A), 9);
  });
});

describe('the image is virtual', () => {
  it('no reflected light reaches any point behind the mirror, the image included', () => {
    const P: Vec2 = [28, 6];
    expect(litByReflection(P, wall, imageOfPoint(P, wall))).toBe(false);
    for (const q of [[-1, 0], [-28, 6], [-60, -20]] as Vec2[]) expect(litByReflection(P, wall, q)).toBe(false);
    expect(litByReflection(P, wall, [50, 0])).toBe(true);
  });
  it('on a screen parallel to the mirror the light is a patch that grows with distance, never a point', () => {
    const P: Vec2 = [25, 0];
    const at = (x: number) => reflectedPatch(P, wall, [x, 0], [0, 1])!.length;
    // the patch is the mirror (50 cm) scaled by (d + x)/d, measured from the image P′
    expect(at(50)).toBeCloseTo((50 * (25 + 50)) / 25, 9);
    expect(at(75)).toBeGreaterThan(at(50));
    expect(at(1)).toBeGreaterThan(50);
    expect(reflectedPatch(P, wall, [-25, 0], [0, 1])).toBeNull();
  });
});

describe('what the eye sees', () => {
  it('the path P → hit → eye equals the straight distance P′ → eye', () => {
    const P: Vec2 = [20, 10];
    const eye: Vec2 = [40, -20];
    const r = rayToEye(P, wall, eye)!;
    expect(r.path).toBeCloseTo(dist(imageOfPoint(P, wall), eye), 9);
    // P′ = (−20, 10), the line to the eye crosses x = 0 at y = 10 − 30·20/60 = 0
    expect(r.hit[1]).toBeCloseTo(0, 9);
    expect(r.incidenceDeg).toBeCloseTo(26.565, 3);
    expect(rayToEye(P, wall, [-5, 0])).toBeNull();
  });
});

describe('a moving object or mirror (along the normal)', () => {
  it('the image moves at 2·vMirror − vObject', () => {
    // CAP 2015 Q14: observer 15 km/h toward the mirror, mirror 10 km/h toward the observer
    const vObs = 15;
    const vImg = imageVelocity(vObs, -10);
    expect(vImg).toBe(-35);
    expect(vObs - vImg).toBe(50);
    expect(imageVelocity(1.2, 0)).toBe(-1.2);
  });
});
