import { describe, expect, it } from 'vitest';
import { imageOfPoint, seesInMirror, widthSeen, type Mirror } from '~/physics/mirror';
import {
  eyeDistance,
  fieldAngleDeg,
  fieldRegion,
  maxDistanceFor,
  mirrorWidthFor,
  seeEachOther,
  seenShift,
  seenSpan,
} from '~/physics/mirror-field';
import type { Vec2 } from '~/physics/vec';

// a wall mirror of width w on y = 0, centred on x = 0, reflecting toward +y (left of a → b)
const wallMirror = (w: number): Mirror => ({ a: [-w / 2, 0], b: [w / 2, 0] });
const deg = (r: number) => (r * 180) / Math.PI;

/** a small deterministic random stream, so a failure reproduces */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

describe('the field of view as a region', () => {
  const m = wallMirror(1.2);
  it('its corners are the mirror ends and points along the edges from E′', () => {
    const eye: Vec2 = [0.4, 2];
    const [a, b, bFar, aFar] = fieldRegion(eye, m, 10);
    expect(a).toEqual(m.a);
    expect(b).toEqual(m.b);
    const E1 = imageOfPoint(eye, m);
    // E′, a and aFar are on one line (zero cross product)
    const cross = (p: Vec2, q: Vec2, r: Vec2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    expect(cross(E1, a, aFar)).toBeCloseTo(0, 9);
    expect(cross(E1, b, bFar)).toBeCloseTo(0, 9);
  });
  it('a point is seen exactly when it lies in the region (sampled)', () => {
    const r = rng(7);
    const inside = (q: Vec2[], p: Vec2) => {
      // convex quadrilateral, counter-clockwise or clockwise: all cross products share a sign
      const s = q.map((v, i) => {
        const w = q[(i + 1) % q.length];
        return (w[0] - v[0]) * (p[1] - v[1]) - (w[1] - v[1]) * (p[0] - v[0]);
      });
      return s.every((x) => x > 1e-9) || s.every((x) => x < -1e-9);
    };
    for (let k = 0; k < 400; k++) {
      const eye: Vec2 = [-3 + 6 * r(), 0.3 + 3 * r()];
      const p: Vec2 = [-4 + 8 * r(), 0.05 + 4 * r()];
      expect(seesInMirror(eye, p, m)).toBe(inside(fieldRegion(eye, m, 100), p));
    }
  });
  it('the opening angle at E′ equals the angle the mirror subtends at the eye', () => {
    expect(fieldAngleDeg([0, 1.5], m)).toBeCloseTo(deg(2 * Math.atan(0.6 / 1.5)), 9);
    const eye: Vec2 = [1.7, 0.9];
    const atEye = deg(Math.abs(Math.atan2(-eye[1], m.a[0] - eye[0]) - Math.atan2(-eye[1], m.b[0] - eye[0])));
    expect(fieldAngleDeg(eye, m)).toBeCloseTo(atEye, 9);
  });
  it('the angle grows as the eye approaches and shrinks as it recedes', () => {
    const angles = [0.5, 1, 2, 4, 8].map((d) => fieldAngleDeg([0, d], m));
    for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeLessThan(angles[i - 1]);
  });
  it('eyeDistance is the distance in front of the mirror', () => {
    expect(eyeDistance([0.3, 2.5], m)).toBeCloseTo(2.5, 12);
    expect(eyeDistance([0.3, -1], m)).toBeCloseTo(-1, 12);
  });
});

describe('what the eye sees on a wall parallel to the mirror', () => {
  it('the width is w(d + D)/d, wherever the eye stands sideways', () => {
    const m = wallMirror(1);
    for (const x of [-2, -0.3, 0, 0.8, 2.5]) {
      for (const [d, D] of [[1.5, 4.5], [2, 3], [0.5, 5]] as const) {
        expect(seenSpan([x, d], m, D)!.width).toBeCloseTo(widthSeen(1, d, D), 9);
      }
    }
    expect(seenSpan([0, 1.5], m, 4.5)!.width).toBeCloseTo(4, 12);
  });
  it('for an eye in front of the centre the stretch is centred on the mirror', () => {
    const s = seenSpan([0, 2], wallMirror(1.2), 5)!;
    expect(s.from).toBeCloseTo(-2.1, 9);
    expect(s.to).toBeCloseTo(2.1, 9);
  });
  it('a step sideways moves the stretch the opposite way by sD/d', () => {
    const m = wallMirror(0.8);
    const d = 2;
    const D = 3;
    const s0 = seenSpan([0, d], m, D)!;
    for (const s of [-1, 0.5, 1.2]) {
      const s1 = seenSpan([s, d], m, D)!;
      expect(s1.from - s0.from).toBeCloseTo(seenShift(s, d, D), 9);
      expect(s1.to - s0.to).toBeCloseTo(seenShift(s, d, D), 9);
    }
    expect(seenShift(0.5, 2, 3)).toBeCloseTo(-0.75, 12);
  });
  it('mirrorWidthFor and maxDistanceFor invert w(d + D)/d', () => {
    expect(mirrorWidthFor(3, 2, 4)).toBeCloseTo(1, 12);
    expect(widthSeen(mirrorWidthFor(2.4, 2, 4), 2, 4)).toBeCloseTo(2.4, 12);
    const dMax = maxDistanceFor(3, 0.75, 4.5);
    expect(dMax).toBeCloseTo(1.5, 12);
    expect(widthSeen(0.75, dMax, 4.5)).toBeCloseTo(3, 12);
    expect(maxDistanceFor(1, 1.2, 3)).toBe(Infinity);
  });
});

describe('who sees whom', () => {
  const m = wallMirror(1);
  it('if A sees B in the mirror, B sees A (sampled)', () => {
    const r = rng(11);
    let both = 0;
    for (let k = 0; k < 600; k++) {
      const a: Vec2 = [-3 + 6 * r(), 0.1 + 3 * r()];
      const b: Vec2 = [-3 + 6 * r(), 0.1 + 3 * r()];
      expect(seesInMirror(a, b, m)).toBe(seesInMirror(b, a, m));
      if (seeEachOther(a, b, m)) both++;
    }
    expect(both).toBeGreaterThan(20); // the sample is not trivially all "no"
  });
  it('Estonian olympiad 2012 (regional, G1): the friends first see each other after 1.5 s', () => {
    // mirror 2.0 m wide; A starts 2.0 m beside its edge, 1.0 m from the wall, walks toward it along the
    // wall at 1 m/s; B starts 3.5 m out on the centre line and walks toward the mirror at 1 m/s
    const mm = wallMirror(2);
    const A = (t: number): Vec2 => [1 + 2 - t, 1];
    const B = (t: number): Vec2 => [0, 3.5 - t];
    let lo = 0;
    let hi = 3;
    expect(seeEachOther(A(lo), B(lo), mm)).toBe(false);
    expect(seeEachOther(A(hi), B(hi), mm)).toBe(true);
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (seeEachOther(A(mid), B(mid), mm)) hi = mid;
      else lo = mid;
    }
    expect(hi).toBeCloseTo(1.5, 9);
  });
  it('Estonian olympiad 2003 (regional, basic school, 5): to keep the fly at the mirror edge, retreat at 1.5 m/s', () => {
    // mirror 1 m wide; Miku 2 m from the centre line, so 1.5 m beyond the edge; the fly on the centre line
    // is seen at the edge when the line from Miku to the fly's image passes through the edge (x = 0.5)
    const mm = wallMirror(1);
    const edgeDistance = (fly: number) => {
      // Miku's distance D from the wall that puts the fly exactly on the field edge: similar triangles
      let lo = 0.01;
      let hi = 50;
      for (let k = 0; k < 80; k++) {
        const mid = (lo + hi) / 2;
        if (seesInMirror([2, mid], [0, fly], mm)) hi = mid; // seen from farther back, not from closer
        else lo = mid;
      }
      return hi;
    };
    expect(edgeDistance(1)).toBeCloseTo(3, 6);
    expect(edgeDistance(1.5)).toBeCloseTo(4.5, 6);
    expect((edgeDistance(1.5) - edgeDistance(1)) / 1).toBeCloseTo(1.5, 6); // fly at 0.5 m/s for 1 s
  });
});
