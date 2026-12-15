import { describe, expect, it } from 'vitest';
import { deviationDeg, frontNormal, imageCount, imagesInTwoMirrors, incidenceAngle, parallelImageDistances, reflectDir, rotateMirror, rotationDeg, traceMirrors, twoMirrorDeviationDeg, type Mirror } from '~/physics/mirror';
import {
  chainImage,
  chainName,
  leverAngle,
  leverShift,
  lightChains,
  parallelPair,
  raysAngleDeg,
  secondIncidenceDeg,
  sightPath,
  wedge,
} from '~/physics/mirror-pair';
import { dist, norm, sub, type Vec2 } from '~/physics/vec';

const rad = (d: number) => (d * Math.PI) / 180;
const polar = (r: number, d: number): Vec2 => [r * Math.cos(rad(d)), r * Math.sin(rad(d))];

/** Follow the ray of a sight path with traceMirrors and check it really goes object → mirrors → eye. */
function checkPath(path: Vec2[], m: Mirror[], chain: number[]) {
  const P = path[0];
  const eye = path[path.length - 1];
  const tr = traceMirrors(P, sub(path[1], P), m, { maxBounces: chain.length, length: dist(path[path.length - 2], eye) });
  expect(tr.hits).toEqual(chain);
  const end = tr.points[tr.points.length - 1];
  expect(dist(end, eye)).toBeLessThan(1e-6);
}

describe('the wedge', () => {
  it('both reflecting faces look into the wedge', () => {
    for (const th of [30, 60, 90, 135]) {
      const m = wedge(th, 10);
      const inside = polar(3, th / 2);
      for (const mi of m) {
        const n = frontNormal(mi);
        expect(n[0] * (inside[0] - mi.a[0]) + n[1] * (inside[1] - mi.a[1])).toBeGreaterThan(0);
      }
    }
  });
  it('every image lies on the circle through the object centred on the hinge', () => {
    const m = wedge(50, 30);
    const P = polar(6, 20);
    for (const im of imagesInTwoMirrors(P, m)) expect(Math.hypot(...im.point)).toBeCloseTo(6, 9);
  });
});

describe('naming an image by the order of reflections', () => {
  it('60°: five images; the one opposite the object is both "121" and "212"; the eye sees each along a real ray', () => {
    const m = wedge(60, 40);
    const P = polar(8, 20);
    const eye = polar(14, 35);
    const imgs = imagesInTwoMirrors(P, m);
    expect(imgs).toHaveLength(imageCount(60)!);
    const names = new Set<string>();
    for (const im of imgs) {
      const chains = lightChains(P, im, m);
      expect(chains.length).toBe(im.order.length === 3 ? 2 : 1);
      names.add(chains.map(chainName).sort().join('='));
      for (const c of chains) {
        expect(dist(chainImage(P, c, m), im.point)).toBeLessThan(1e-9);
        const path = sightPath(P, c, m, eye);
        if (path) checkPath(path, m, c);
      }
    }
    expect([...names].sort()).toEqual(['1', '12', '121=212', '2', '21']);
  });
  it('90°: the images "12" and "21" fall on the same point, so there are 3 images and not 4', () => {
    const m = wedge(90, 40);
    const P: Vec2 = [3, 2];
    const imgs = imagesInTwoMirrors(P, m);
    expect(imgs).toHaveLength(3);
    const dbl = imgs.find((i) => i.order.length === 2)!;
    const chains = lightChains(P, dbl, m).map(chainName).sort();
    expect(chains).toEqual(['12', '21']);
    expect(dbl.point[0]).toBeCloseTo(-3, 9);
    expect(dbl.point[1]).toBeCloseTo(-2, 9);
    // an eye on the diagonal sees the corner image by one route or the other
    const eye: Vec2 = [6, 5];
    const routes = (['12', '21'] as const).map((n) => sightPath(P, n === '12' ? [0, 1] : [1, 0], m, eye));
    expect(routes.some((r) => r !== null)).toBe(true);
    routes.forEach((r, i) => r && checkPath(r, m, i === 0 ? [0, 1] : [1, 0]));
  });
  it('an eye behind a mirror sees nothing in it', () => {
    const m = wedge(90, 40);
    expect(sightPath([3, 2], [0], m, [4, -3])).toBeNull();
  });
  it('a mirror too short misses the ray: the image exists but this eye cannot see it', () => {
    const m = wedge(90, 1);
    expect(sightPath([3, 2], [0], m, [8, 6])).toBeNull();
    expect(sightPath([3, 2], [0], wedge(90, 40), [8, 6])).not.toBeNull();
  });
});

describe('parallel mirrors', () => {
  const L = 30;
  const a = 10;
  const m = parallelPair(L, 200);
  const P: Vec2 = [a, 0];
  it('images at 2kL ± a, named by chain, matching parallelImageDistances', () => {
    const imgs = imagesInTwoMirrors(P, m, 4);
    const xs = imgs.map((i) => i.point[0]).sort((p, q) => p - q);
    const ref = parallelImageDistances(a, L, 4).sort((p, q) => p - q);
    xs.forEach((x, i) => expect(x).toBeCloseTo(ref[i], 9));
    const byName = Object.fromEntries(imgs.map((im) => [chainName(lightChains(P, im, m)[0]), im.point[0]]));
    expect(byName['1']).toBeCloseTo(-10, 9);
    expect(byName['2']).toBeCloseTo(50, 9);
    expect(byName['21']).toBeCloseTo(-50, 9);
    expect(byName['12']).toBeCloseTo(70, 9);
    expect(byName['121']).toBeCloseTo(-70, 9);
    expect(byName['212']).toBeCloseTo(110, 9);
  });
  it('an eye between the mirrors sees a third-order image along a real three-bounce ray', () => {
    const eye: Vec2 = [20, 3];
    const path = sightPath(P, [1, 0, 1], m, eye)!;
    expect(path).not.toBeNull();
    checkPath(path, m, [1, 0, 1]);
  });
});

describe('the turning mirror', () => {
  it('optical lever: the spot moves D·tan 2α, and leverAngle undoes it', () => {
    expect(leverShift(2, 1.5)).toBeCloseTo(2 * Math.tan(rad(3)), 12);
    expect(leverAngle(2, leverShift(2, 1.5))).toBeCloseTo(1.5, 12);
    // small angles: about 2Dα
    expect(leverShift(1, 0.1)).toBeCloseTo(2 * rad(0.1), 6);
  });
  it('the spot shift agrees with a traced reflection off the turned mirror', () => {
    // mirror at the origin at 45°, beam along +x reflects straight down to a scale on y = −D
    const m: Mirror = { a: [0.1, -0.1], b: [-0.1, 0.1] };
    const D = 0.85;
    for (const alpha of [-8, 3, 11]) {
      const r = reflectDir([1, 0], rotateMirror(m, rad(alpha)));
      const x = (-D / r[1]) * r[0];
      expect(x).toBeCloseTo(leverShift(D, alpha), 9);
      expect(rotationDeg([0, -1], r)).toBeCloseTo(2 * alpha, 9);
    }
  });
  it('turning the incident ray by β (mirror fixed) turns the reflected ray by β the other way', () => {
    const m: Mirror = { a: [0, 1], b: [0, -1] };
    const d0: Vec2 = [-Math.cos(rad(30)), Math.sin(rad(30))];
    for (const b of [5, 12]) {
      const d1: Vec2 = [Math.cos(Math.atan2(d0[1], d0[0]) + rad(b)), Math.sin(Math.atan2(d0[1], d0[0]) + rad(b))];
      expect(rotationDeg(reflectDir(d0, m), reflectDir(d1, m))).toBeCloseTo(-b, 9);
    }
  });
});

describe('two reflections', () => {
  for (const th of [45, 60, 75, 90, 110]) {
    it(`θ = ${th}°: γ = θ − θ₁, and the rays meet at min(2θ, 360° − 2θ) whatever θ₁, also with the pair turned`, () => {
      for (const turn of [0, 17]) {
        const m = wedge(th, 500, [0, 0], turn);
        for (const i1 of [10, 25, Math.min(40, th - 5)]) {
          if (th - i1 >= 90 || th - i1 <= 0) continue;
          const u: Vec2 = [Math.cos(rad(turn)), Math.sin(rad(turn))];
          const n: Vec2 = [-u[1], u[0]];
          const hit: Vec2 = [u[0] * 20, u[1] * 20];
          const d: Vec2 = norm([-n[0] * Math.cos(rad(i1)) - u[0] * Math.sin(rad(i1)), -n[1] * Math.cos(rad(i1)) - u[1] * Math.sin(rad(i1))]);
          const start: Vec2 = [hit[0] - d[0] * 15, hit[1] - d[1] * 15];
          const tr = traceMirrors(start, d, m, { maxBounces: 2, length: 1 });
          expect(tr.hits).toEqual([0, 1]);
          const leg: Vec2 = sub(tr.points[2], tr.points[1]);
          expect((incidenceAngle(leg, m[1]) * 180) / Math.PI).toBeCloseTo(secondIncidenceDeg(th, i1), 9);
          expect(deviationDeg(d, tr.out)).toBeCloseTo(raysAngleDeg(th), 4); // acos is ill-conditioned near 180°
          const turned = rotationDeg(d, tr.out);
          // the turn, counted the way each reflection turns the ray, is 360° − 2θ
          expect(Math.abs(((turned % 360) + 360) % 360 - (360 - twoMirrorDeviationDeg(th)))).toBeLessThan(1e-6);
        }
      }
    });
  }
  it('corner reflector: at 90° the ray comes back antiparallel', () => {
    expect(raysAngleDeg(90)).toBe(180);
    expect(twoMirrorDeviationDeg(90)).toBe(180);
  });
});
