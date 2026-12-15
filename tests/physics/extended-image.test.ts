import { describe, expect, it } from 'vitest';
import {
  bodySeen,
  clockInMirror,
  handedness,
  imageOfShape,
  imageShift,
  imageSize,
  imageVelocity,
  mirrorPointFor,
  objectImageDistance,
  shiftMirror,
  signedArea,
} from '~/physics/extended-image';
import { fullLengthMirror, imageOfPoint, reflectionPoint, seesInMirror, sideOf, type Mirror } from '~/physics/mirror';
import { dist, len, scale, sub, type Vec2 } from '~/physics/vec';

// a vertical mirror on the y-axis, reflecting toward +x
const wall: Mirror = { a: [0, 3], b: [0, -3] };
const tilted: Mirror = { a: [0, 0], b: [3, 4] };
// the letter F drawn as a closed outline in front of the wall mirror
const F: Vec2[] = [
  [2, 0],
  [2.4, 0],
  [2.4, 1],
  [3, 1],
  [3, 1.3],
  [2.4, 1.3],
  [2.4, 1.8],
  [3.2, 1.8],
  [3.2, 2.1],
  [2, 2.1],
];

describe('the image of an extended object', () => {
  it('is the image of every point: each as far behind as it is in front', () => {
    const img = imageOfShape(F, wall);
    F.forEach((p, i) => {
      expect(sideOf(img[i], wall)).toBeCloseTo(-sideOf(p, wall), 12);
      expect(img[i][1]).toBeCloseTo(p[1], 12);
    });
  });
  it('keeps every length (same size), for any tilt of object or mirror', () => {
    for (const m of [wall, tilted]) {
      for (const [a, b] of [
        [[1, 0.5], [3, 2]],
        [[2, -1], [2.5, 1.5]],
      ] as [Vec2, Vec2][]) {
        expect(imageSize(a, b, m)).toBeCloseTo(dist(a, b), 12);
      }
    }
  });
  it('reverses the turning sense of the outline (the mirror swaps front and back)', () => {
    expect(handedness(F)).toBe(1);
    expect(handedness(imageOfShape(F, wall))).toBe(-1);
    expect(handedness(imageOfShape(F, tilted))).toBe(-handedness(F));
    expect(signedArea(imageOfShape(F, wall))).toBeCloseTo(-signedArea(F), 12);
  });
  it('keeps an upright arrow upright, and tilts a tilted arrow the other way', () => {
    const base: Vec2 = [2, 0];
    const tip: Vec2 = [3, 1]; // leaning away from the mirror
    const ib = imageOfPoint(base, wall);
    const it2 = imageOfPoint(tip, wall);
    expect(it2[1] - ib[1]).toBeCloseTo(1, 12); // same height: upright
    expect(it2[0] - ib[0]).toBeCloseTo(-1, 12); // leans away from the mirror on its side too
  });
  it('object–image distance is 2d', () => {
    expect(dist([5, 1], imageOfPoint([5, 1], wall))).toBeCloseTo(objectImageDistance(5), 12);
  });
});

describe('moving the object or the mirror', () => {
  it('moving the mirror by s moves the image by 2s, wherever the object is', () => {
    for (const s of [0.5, -1.2, 2]) {
      for (const p of [[4, 0], [1, 2], [2.5, -1]] as Vec2[]) {
        const d = imageShift(p, wall, s);
        expect(len(d)).toBeCloseTo(2 * Math.abs(s), 12);
        expect(d[0]).toBeCloseTo(2 * s, 12);
      }
      expect(len(imageShift([2, 1], tilted, s))).toBeCloseTo(2 * Math.abs(s), 12);
    }
  });
  it('the mirror moves s, so the object–image distance changes by 2s', () => {
    const p: Vec2 = [5, 0];
    const m2 = shiftMirror(wall, 1.5); // toward the object
    expect(dist(p, imageOfPoint(p, m2))).toBeCloseTo(2 * (5 - 1.5), 12);
  });
  it('image velocity matches the finite difference of the image position', () => {
    const cases: [Vec2, Vec2, Mirror][] = [
      [[-2, 0], [0, 0], wall], // walking toward a still mirror
      [[0, 0], [1, 0], wall], // still object, mirror toward it
      [[-3, 1], [0.5, 0], wall],
      [[1, 2], [0.3, -0.4], tilted],
    ];
    const dt = 1e-6;
    for (const [vo, vm, m] of cases) {
      const p: Vec2 = [4, 1];
      const p2 = sub(p, scale(vo, -dt));
      const m2: Mirror = { a: sub(m.a, scale(vm, -dt)), b: sub(m.b, scale(vm, -dt)) };
      const fd = scale(sub(imageOfPoint(p2, m2), imageOfPoint(p, m)), 1 / dt);
      const v = imageVelocity(vo, vm, m);
      expect(v[0]).toBeCloseTo(fd[0], 5);
      expect(v[1]).toBeCloseTo(fd[1], 5);
    }
  });
  it('walking toward a mirror at v: the image comes at v, and toward the walker at 2v', () => {
    const v = imageVelocity([-1.5, 0], [0, 0], wall);
    expect(v[0]).toBeCloseTo(1.5, 12);
    expect(v[0] - -1.5).toBeCloseTo(3, 12);
  });
  it('moving parallel to the mirror: the image moves with the same velocity', () => {
    const v = imageVelocity([0, 2], [0, 0], wall);
    expect(v).toEqual([0, 2]);
  });
});

describe('the full-length mirror', () => {
  const H = 1.8;
  const e = 1.7;
  it('the ray from height y reflects at (e + y)/2, whatever the distance', () => {
    for (const D of [0.5, 1, 3, 10]) {
      const mirror: Mirror = { a: [0, 2.5], b: [0, 0] };
      for (const y of [0, 0.4, 1.2, 1.8]) {
        const r = reflectionPoint([D, e], [D, y], mirror)!;
        expect(r[1]).toBeCloseTo(mirrorPointFor(e, y), 12);
      }
    }
  });
  it('a mirror from e/2 to (e + H)/2 shows the whole body: H/2 long', () => {
    const f = fullLengthMirror(H, e);
    expect(bodySeen(H, e, f.bottom, f.top)).toEqual([0, expect.closeTo(H, 12)]);
    expect(f.top - f.bottom).toBeCloseTo(H / 2, 12);
  });
  it('bodySeen agrees with mirror.seesInMirror at every distance', () => {
    const bottom = 1.0;
    const top = 1.5;
    const [from, to] = bodySeen(H, e, bottom, top)!;
    expect(from).toBeCloseTo(0.3, 12);
    expect(to).toBeCloseTo(1.3, 12);
    for (const D of [0.3, 2, 7]) {
      const m: Mirror = { a: [0, top], b: [0, bottom] };
      for (let y = 0.01; y < H; y += 0.05) {
        const inside = y > from + 1e-9 && y < to - 1e-9;
        const outside = y < from - 1e-9 || y > to + 1e-9;
        if (inside) expect(seesInMirror([D, e], [D, y], m)).toBe(true);
        if (outside) expect(seesInMirror([D, e], [D, y], m)).toBe(false);
      }
    }
  });
  it('a mirror too high or too short shows only part, or nothing', () => {
    expect(bodySeen(H, e, 1.2, 1.6)).toEqual([expect.closeTo(0.7, 12), expect.closeTo(1.5, 12)]);
    expect(bodySeen(H, e, 1.8, 2.2)).toBeNull();
  });
});

describe('a clock in the mirror', () => {
  it('reads 12:00 − t, and the map undoes itself', () => {
    expect(clockInMirror(2 * 60 + 20)).toBe(9 * 60 + 40);
    expect(clockInMirror(4 * 60 + 15)).toBe(7 * 60 + 45);
    expect(clockInMirror(0)).toBe(0);
    expect(clockInMirror(6 * 60)).toBe(6 * 60);
    for (const t of [13, 200, 719]) expect(clockInMirror(clockInMirror(t))).toBe(t);
  });
  it('agrees with reflecting the tips of the hands in a mirror line through 12 and 6', () => {
    // the face as seen: the mirror swaps the two sides of the vertical line through 12 and 6
    const axis: Mirror = { a: [0, -1], b: [0, 1] };
    const tipAt = (deg: number): Vec2 => [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
    const t = 2 * 60 + 20;
    const hour = imageOfPoint(tipAt(t / 2), axis);
    const minute = imageOfPoint(tipAt((t % 60) * 6), axis);
    const ang = (q: Vec2) => (((Math.atan2(q[0], q[1]) * 180) / Math.PI) + 360) % 360;
    expect(ang(hour)).toBeCloseTo(clockInMirror(t) / 2, 9);
    expect(ang(minute)).toBeCloseTo((clockInMirror(t) % 60) * 6, 9);
  });
});
