import { describe, expect, it } from 'vitest';
import {
  deviationDeg,
  fieldOfView,
  frontNormal,
  fullLengthMirror,
  imageCount,
  imageOfPoint,
  imagesInTwoMirrors,
  incidenceAngle,
  inFront,
  parallelImageDistances,
  reflectDir,
  reflectionPoint,
  rotateMirror,
  rotationDeg,
  seenOnLine,
  seesInMirror,
  traceMirrors,
  twoMirrorDeviationDeg,
  widthSeen,
  type Mirror,
} from '~/physics/mirror';
import { dist, norm, sub, type Vec2 } from '~/physics/vec';

const rad = (d: number) => (d * Math.PI) / 180;
const dirDeg = (d: number): Vec2 => [Math.cos(rad(d)), Math.sin(rad(d))];
// a vertical mirror on the y-axis from y = −1 to y = 1, reflecting toward +x (left of a → b is +x when a is above b)
const wall: Mirror = { a: [0, 1], b: [0, -1] };

describe('the law of reflection', () => {
  it('the front normal points to the left of a → b', () => {
    expect(frontNormal(wall)[0]).toBeCloseTo(1, 12);
    expect(inFront([2, 0], wall)).toBe(true);
    expect(inFront([-2, 0], wall)).toBe(false);
  });
  it('angle of reflection equals angle of incidence, for many angles', () => {
    for (const a of [5, 20, 37, 60, 85]) {
      const d = dirDeg(180 - a); // travelling toward the mirror (−x), a from the normal
      const r = reflectDir(d, wall);
      expect((incidenceAngle(d, wall) * 180) / Math.PI).toBeCloseTo(a, 9);
      expect((incidenceAngle(r, wall) * 180) / Math.PI).toBeCloseTo(a, 9);
      // the reflected ray stays in the plane, on the other side of the normal: y-component kept, x flipped
      expect(r[0]).toBeCloseTo(-d[0], 12);
      expect(r[1]).toBeCloseTo(d[1], 12);
    }
  });
  it('a ray along the normal comes straight back', () => {
    expect(deviationDeg([-1, 0], reflectDir([-1, 0], wall))).toBeCloseTo(180, 9);
  });
  it('the deviation of one reflection is 180° − 2i', () => {
    const d = dirDeg(180 - 35);
    expect(deviationDeg(d, reflectDir(d, wall))).toBeCloseTo(180 - 70, 9);
  });
});

describe('the image of a point', () => {
  it('lies on the normal through the object, as far behind as the object is in front', () => {
    expect(imageOfPoint([3, 0.4], wall)).toEqual([-3, 0.4]);
    const tilted: Mirror = { a: [0, 0], b: [2, 2] };
    const p: Vec2 = [2, 0];
    const im = imageOfPoint(p, tilted);
    expect(im[0]).toBeCloseTo(0, 12);
    expect(im[1]).toBeCloseTo(2, 12);
  });
  it('every reflected ray from the object, extended back, passes through the image', () => {
    const P: Vec2 = [3, 0.2];
    const I = imageOfPoint(P, wall);
    for (const y of [-0.9, -0.3, 0.5, 0.95]) {
      const path = traceMirrors(P, sub([0, y], P), [wall], { maxBounces: 1, length: 4 });
      const hit = path.points[1];
      const out = norm(path.out);
      // the line through hit along −out reaches I
      const back = sub(I, hit);
      expect(out[0] * back[1] - out[1] * back[0]).toBeCloseTo(0, 9);
      expect(out[0] * back[0] + out[1] * back[1]).toBeLessThan(0);
    }
  });
});

describe('tracing between mirrors', () => {
  it('a ray between two parallel mirrors bounces and keeps its angle', () => {
    const m1: Mirror = { a: [0, 10], b: [0, -10] };
    const m2: Mirror = { a: [4, -10], b: [4, 10] };
    const path = traceMirrors([1, 0], dirDeg(30), [m1, m2], { maxBounces: 4, length: 1 });
    expect(path.hits).toEqual([1, 0, 1, 0]);
    for (const k of [1, 2, 3, 4]) expect(path.points[k][1]).toBeCloseTo(3 * Math.tan(rad(30)) + (k - 1) * 4 * Math.tan(rad(30)), 9);
  });
  it('one-sided: a ray hitting the back of a mirror is absorbed', () => {
    const path = traceMirrors([-2, 0], [1, 0], [wall], { oneSided: true, length: 3 });
    expect(path.points).toHaveLength(2);
  });
});

describe('rotating a mirror turns the reflected ray by twice the angle', () => {
  for (const alpha of [3, 10, 17.5]) {
    it(`α = ${alpha}°`, () => {
      const d = dirDeg(180 - 25);
      const r0 = reflectDir(d, wall);
      const r1 = reflectDir(d, rotateMirror(wall, rad(alpha)));
      expect(Math.abs(rotationDeg(r0, r1))).toBeCloseTo(2 * alpha, 9);
    });
  }
});

describe('two mirrors at angle θ', () => {
  const wedge = (theta: number): [Mirror, Mirror] => [
    { a: [0, 0], b: [50, 0] }, // along +x, reflecting up
    { a: [50 * Math.cos(rad(theta)), 50 * Math.sin(rad(theta))], b: [0, 0] }, // reflecting into the wedge
  ];
  for (const theta of [30, 60, 75, 90, 120]) {
    it(`θ = ${theta}°: a ray reflected by both turns through 360° − 2θ, whatever its incidence`, () => {
      const m = wedge(theta);
      for (const inc of [20, 40, 55]) {
        // enter the wedge travelling toward mirror 0 (the x-axis), aimed so it then reaches mirror 1
        const start: Vec2 = [10 * Math.cos(rad(theta / 2)), 10 * Math.sin(rad(theta / 2))];
        const d = dirDeg(-90 - inc + theta / 2);
        const path = traceMirrors(start, d, m, { maxBounces: 2, length: 1 });
        if (path.hits.length < 2) continue;
        const dev = deviationDeg(d, path.out);
        const expected = twoMirrorDeviationDeg(theta);
        expect(dev).toBeCloseTo(expected > 180 ? 360 - expected : expected, 6);
      }
    });
  }
  it('perpendicular mirrors: 3 images; 60°: 5; 72°: 5, or 4 with the object on the bisector', () => {
    expect(imagesInTwoMirrors([3, 2], wedge(90))).toHaveLength(3);
    expect(imagesInTwoMirrors([3, 1], wedge(60))).toHaveLength(5);
    expect(imagesInTwoMirrors([3, 1.5], wedge(72))).toHaveLength(5);
    expect(imagesInTwoMirrors([3 * Math.cos(rad(36)), 3 * Math.sin(rad(36))], wedge(72))).toHaveLength(4);
    expect(imageCount(90)).toBe(3);
    expect(imageCount(60)).toBe(5);
    expect(imageCount(72)).toBe(5);
    expect(imageCount(72, true)).toBe(4);
    expect(imageCount(70)).toBeNull();
  });
  it('perpendicular mirrors: the double image is at the point reflected through the corner', () => {
    const imgs = imagesInTwoMirrors([3, 2], wedge(90));
    const dbl = imgs.find((i) => i.order.length === 2)!;
    expect(dbl.point[0]).toBeCloseTo(-3, 9);
    expect(dbl.point[1]).toBeCloseTo(-2, 9);
  });
  it('order lists the mirrors as the light meets them: trace toward the image and compare', () => {
    const m = wedge(60);
    const P: Vec2 = [3, 1];
    const eye: Vec2 = [4, 1.2];
    for (const im of imagesInTwoMirrors(P, m)) {
      // light leaving the eye toward the image retraces the path backward: it meets the mirrors last to first
      const back = traceMirrors(eye, sub(im.point, eye), m, { maxBounces: im.order.length, length: 1 });
      if (back.hits.length !== im.order.length) continue; // this eye cannot see that image
      expect(back.hits).toEqual([...im.order].reverse());
    }
  });
  it('parallel mirrors: images at −a, 2L − a, … matching the general construction', () => {
    const a = 1;
    const L = 4;
    const xs = parallelImageDistances(a, L, 3).sort((p, q) => p - q);
    expect(xs).toEqual([-9, -7, -1, 7, 9, 15]);
    const m: [Mirror, Mirror] = [
      { a: [0, 100], b: [0, -100] },
      { a: [L, -100], b: [L, 100] },
    ];
    const pts = imagesInTwoMirrors([a, 0], m, 3)
      .map((i) => i.point[0])
      .sort((p, q) => p - q);
    pts.forEach((x, i) => expect(x).toBeCloseTo(xs[i], 9));
  });
});

describe('what the eye sees', () => {
  // a 1.0 m wide wall mirror from x = −0.5 to 0.5 on y = 0, reflecting toward +y (left of a → b)
  const m: Mirror = { a: [-0.5, 0], b: [0.5, 0] };
  it('field-of-view edges start at the eye image and pass through the mirror ends', () => {
    const eye: Vec2 = [0.2, 2];
    const f = fieldOfView(eye, m);
    expect(f.apex).toEqual([0.2, -2]);
    // a point just inside each edge is seen, just outside is not
    const far = 5;
    const edge = (end: Vec2, u: Vec2): Vec2 => [end[0] + u[0] * far, end[1] + u[1] * far];
    const A = edge(m.a, f.edgeA);
    expect(seesInMirror(eye, [A[0] + 0.01, A[1]], m)).toBe(true); // edge A is the left edge: inside is to the right
    expect(seesInMirror(eye, [A[0] - 0.01, A[1]], m)).toBe(false);
  });
  it('width seen on a parallel wall: w(d + D)/d, independent of sideways position', () => {
    for (const x of [-0.3, 0, 0.4]) {
      const seg = seenOnLine([x, 2], m, [0, 3], [1, 0])!;
      expect(dist(seg[0], seg[1])).toBeCloseTo(widthSeen(1, 2, 3), 9);
    }
    expect(widthSeen(1, 2, 3)).toBeCloseTo(2.5, 12);
  });
  it('the reflection point lies on the mirror and obeys equal angles', () => {
    const eye: Vec2 = [0.3, 1.5];
    const P: Vec2 = [-0.6, 0.9];
    const R = reflectionPoint(eye, P, m)!;
    expect(R[1]).toBeCloseTo(0, 12);
    const i = incidenceAngle(sub(R, P), m);
    const r = incidenceAngle(sub(eye, R), m);
    expect(i).toBeCloseTo(r, 9);
  });
  it('an object behind the mirror is never seen in it', () => {
    expect(seesInMirror([0, 2], [0, -1], m)).toBe(false);
  });
  it('full-length mirror: half the height, bottom at half the eye height, at any distance', () => {
    const H = 1.8;
    const e = 1.68;
    const fm = fullLengthMirror(H, e);
    expect(fm.length).toBeCloseTo(0.9, 12);
    expect(fm.bottom).toBeCloseTo(0.84, 12);
    for (const d of [0.5, 1, 3]) {
      // vertical mirror at x = 0 from bottom to top, person standing at x = d
      const mm: Mirror = { a: [0, fm.bottom], b: [0, fm.top] };
      // left of bottom → top points to −x: flip so the face looks toward +x
      const face: Mirror = { a: mm.b, b: mm.a };
      expect(seesInMirror([d, e], [d, 1e-6], face)).toBe(true); // feet (just above the floor)
      expect(seesInMirror([d, e], [d, H - 1e-6], face)).toBe(true); // top of the head
      const short: Mirror = { a: [0, fm.top], b: [0, fm.bottom + 0.02] };
      expect(seesInMirror([d, e], [d, 1e-6], short)).toBe(false);
    }
  });
});
