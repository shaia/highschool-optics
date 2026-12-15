import { describe, expect, it } from 'vitest';
import { frontNormal, incidenceAngle, reflectDir, rotateMirror, type Mirror } from '~/physics/mirror';
import {
  angleToNormal3,
  azimuthDeg,
  coplanarity,
  facetOutDeg,
  facetTiltDeg,
  fromNormalDeg,
  incomingFrom,
  oppositeSides,
  parallelBeam,
  rad,
  raysIntoEye,
  reflectDir3,
  reflectedMeetsX,
  reflectedMeetsY,
  reflectionAngles,
  roughSurface,
  scatter,
  seeded,
  spreadDeg,
} from '~/physics/reflection-law';
import type { Vec2, Vec3 } from '~/physics/vec';

const floor: Mirror = { a: [-1, 0], b: [1, 0] }; // reflecting face up
const down = (thetaDeg: number): Vec2 => [Math.sin(rad(thetaDeg)), -Math.cos(rad(thetaDeg))];

describe('the two angles of one reflection', () => {
  it('the angle of reflection equals the angle of incidence, both from the normal', () => {
    for (const t of [0, 10, 25, 40, 65, 89]) {
      const a = reflectionAngles(down(t), floor);
      expect(a.incidence).toBeCloseTo(t, 9);
      expect(a.reflection).toBeCloseTo(t, 9);
      expect(a.toSurface).toBeCloseTo(90 - t, 9);
      expect(a.between).toBeCloseTo(2 * t, 9);
    }
  });
  it('holds for a tilted mirror too', () => {
    const m = rotateMirror(floor, rad(23));
    for (const t of [5, 30, 50]) {
      const d = down(t);
      const a = reflectionAngles(d, m);
      expect(a.reflection).toBeCloseTo(a.incidence, 9);
      expect(a.incidence).toBeCloseTo((incidenceAngle(d, m) * 180) / Math.PI, 12);
    }
  });
  it('the reflected ray is on the other side of the normal, except along the normal', () => {
    expect(oppositeSides(down(30), floor)).toBe(true);
    expect(oppositeSides(down(-50), floor)).toBe(true);
    expect(oppositeSides(down(0), floor)).toBe(false);
  });
  it('a ray at 25° to the mirror: θ₁ = 65°, and 130° between the rays', () => {
    const a = reflectionAngles(down(65), floor);
    expect(a.toSurface).toBeCloseTo(25, 9);
    expect(a.between).toBeCloseTo(130, 9);
  });
});

describe('where a reflected ray lands', () => {
  it('a laser 1.2 m up and 2 m from a floor spot: the ray reaches a 3 m ceiling 5 m beyond the spot', () => {
    // incoming slope 1.2/2, so the reflected ray climbs 3 m over 3·2/1.2 = 5 m
    const p = reflectedMeetsY([-2, 1.2], [0, 0], floor, 3);
    expect(p![0]).toBeCloseTo(5, 9);
  });
  it('a vertical wall mirror sends the ray back with the mirror-image slope', () => {
    const wall: Mirror = { a: [0, 2], b: [0, 0] }; // face toward −x? left of a→b with d = (0,−1) is (1, 0): +x
    expect(frontNormal(wall)[0]).toBeCloseTo(1, 12);
    // laser at (2, 1.2) aims at the wall at height 1.5: the ray rises 0.3 m over 2 m, and keeps rising after
    const p = reflectedMeetsX([2, 1.2], [0, 1.5], wall, 2);
    expect(p![1]).toBeCloseTo(1.8, 9);
    expect(reflectedMeetsY([2, 1.2], [0, 1.5], wall, 0)).toBeNull();
  });
});

describe('the law in space', () => {
  const up: Vec3 = [0, 0, 1];
  it('equal angles, one plane, opposite azimuth, for any direction of arrival', () => {
    for (const [t, p] of [
      [30, 0],
      [55, 120],
      [10, -70],
      [80, 200],
    ]) {
      const d = incomingFrom(t, p);
      const r = reflectDir3(d, up);
      expect(angleToNormal3(d, up)).toBeCloseTo(t, 9);
      expect(angleToNormal3(r, up)).toBeCloseTo(t, 9);
      expect(Math.abs(coplanarity([-d[0], -d[1], -d[2]], up, r))).toBeLessThan(1e-12);
      // the source is at azimuth p; the reflected ray goes off at p + 180°
      const diff = (((azimuthDeg(r) - p - 180) % 360) + 540) % 360 - 180;
      expect(Math.abs(diff)).toBeLessThan(1e-9);
    }
  });
  it('a ray turned out of that plane is not the reflected ray (the coplanarity test sees it)', () => {
    const d = incomingFrom(40, 0);
    const wrong: Vec3 = [0.3, 0.55, 0.77];
    expect(Math.abs(coplanarity([-d[0], -d[1], -d[2]], up, wrong))).toBeGreaterThan(0.1);
  });
});

describe('a rough surface is a row of small mirrors', () => {
  const rough = roughSurface({ x0: -1, x1: 1, facets: 40, maxTiltDeg: 30, seed: 7 });
  const smooth = roughSurface({ x0: -1, x1: 1, facets: 40, maxTiltDeg: 0, seed: 7 });

  it('the same seed gives the same surface, another seed another one', () => {
    expect(roughSurface({ x0: -1, x1: 1, facets: 40, maxTiltDeg: 30, seed: 7 })).toEqual(rough);
    expect(roughSurface({ x0: -1, x1: 1, facets: 40, maxTiltDeg: 30, seed: 8 })).not.toEqual(rough);
    expect(seeded(3)()).toBe(seeded(3)());
  });
  it('facets are joined, within the tilt range, face up, and the surface ends where it began', () => {
    expect(rough).toHaveLength(40);
    for (let i = 1; i < rough.length; i++) expect(rough[i].a).toEqual(rough[i - 1].b);
    for (const f of rough) {
      expect(Math.abs(facetTiltDeg(f))).toBeLessThanOrEqual(30 + 1e-9);
      expect(frontNormal(f)[1]).toBeGreaterThan(0);
    }
    expect(rough.at(-1)!.b[1]).toBeCloseTo(0, 9);
    expect(smooth.every((f) => f.a[1] === 0 && f.b[1] === 0)).toBe(true);
  });
  it('every ray obeys the law on the facet it meets', () => {
    const beam = parallelBeam(35, 25, 1.4, 0, 3);
    const paths = scatter(rough, beam.origins, beam.dir);
    for (const p of paths) {
      if (p.hits.length === 0) continue;
      const f = rough[p.hits[0]];
      const r = reflectDir(beam.dir, f);
      expect((incidenceAngle(r, f) * 180) / Math.PI).toBeCloseTo((incidenceAngle(beam.dir, f) * 180) / Math.PI, 9);
    }
  });
  it('a smooth surface sends a parallel beam off in one direction; a rough one spreads it', () => {
    const beam = parallelBeam(35, 25, 1.4, 0, 3);
    const s = spreadDeg(scatter(smooth, beam.origins, beam.dir))!;
    expect(s[0]).toBeCloseTo(35, 9);
    expect(s[1]).toBeCloseTo(35, 9);
    const r = spreadDeg(scatter(rough, beam.origins, beam.dir))!;
    expect(r[1] - r[0]).toBeGreaterThan(60);
  });
  it('a facet tilted by β sends the ray off at θ − 2β from the average normal', () => {
    expect(facetOutDeg(30, 0)).toBeCloseTo(30, 9);
    expect(facetOutDeg(30, 10)).toBeCloseTo(10, 9);
    expect(facetOutDeg(30, -10)).toBeCloseTo(50, 9);
    expect(fromNormalDeg([-Math.sin(rad(20)), Math.cos(rad(20))])).toBeCloseTo(-20, 9);
  });
  it('an eye off the mirror direction sees nothing of a smooth surface, but light from a rough one', () => {
    const beam = parallelBeam(35, 121, 0.6, 0, 3);
    const fine = roughSurface({ x0: -1, x1: 1, facets: 200, maxTiltDeg: 30, seed: 7 });
    const eyeOff: Vec2 = [-0.5, 1.6]; // up and to the left, back toward the source side
    const eyeOn: Vec2 = [1.6 * Math.tan(rad(35)), 1.6]; // straight along the mirror direction from the centre
    expect(raysIntoEye(scatter(smooth, beam.origins, beam.dir), eyeOff, 0.08)).toBe(0);
    expect(raysIntoEye(scatter(smooth, beam.origins, beam.dir), eyeOn, 0.08)).toBeGreaterThan(5);
    expect(raysIntoEye(scatter(fine, beam.origins, beam.dir), eyeOff, 0.08)).toBeGreaterThan(0);
  });
});
