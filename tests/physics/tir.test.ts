import { describe, expect, it } from 'vitest';
import { criticalAngle, deg, fibreAcceptance, N, rad, reflectance, snellWindowRadius, traceRay, type Scene } from '~/physics/refraction';
import {
  bendIncidence,
  escapes,
  lightGuide,
  minBendRadius,
  minIndexForTotalReflection,
  powerThrough,
  rightPrism,
  skyAngleInWater,
  windowHalfAngle,
  windowRadiusOf,
} from '~/physics/tir';

describe('escape or total reflection', () => {
  it('escapes below the critical angle and not above it', () => {
    expect(escapes(N.water, 1, rad(45))).toBe(true);
    expect(escapes(N.water, 1, rad(50))).toBe(false);
    expect(escapes(N.glass, 1, rad(41))).toBe(true);
    expect(escapes(N.glass, 1, rad(42))).toBe(false);
  });
  it('always escapes into a denser medium', () => {
    for (let a = 0; a < 90; a += 5) expect(escapes(1, N.glass, rad(a))).toBe(true);
  });
  it('reflects more and more as the critical angle comes near', () => {
    const c = criticalAngle(N.glass, 1)!;
    const r = [0, 20, 35, 40, 41.5].map((a) => reflectance(N.glass, 1, rad(a)));
    for (let i = 1; i < r.length; i++) expect(r[i]).toBeGreaterThan(r[i - 1]);
    expect(reflectance(N.glass, 1, c - 1e-6)).toBeGreaterThan(0.99);
    expect(reflectance(N.glass, 1, c + 1e-3)).toBe(1);
  });
});

describe('prisms', () => {
  it('needs n ≥ √2 for total reflection at 45°', () => {
    expect(minIndexForTotalReflection(rad(45))).toBeCloseTo(Math.SQRT2, 12);
    expect(minIndexForTotalReflection(rad(45), N.water)).toBeCloseTo(1.881, 3);
  });
  it('turns a beam by 90° with no loss at the hypotenuse when n = 1.5', () => {
    const scene: Scene = { bodies: [{ poly: rightPrism([0, 0], 1, 0), n: 1.5 }], ambient: 1 };
    const segs = traceRay(scene, [-0.5, 0.3], [1, 0], { partial: true, minPower: 0.001 });
    const hyp = segs.find((s) => s.depth === 1 && s.hit);
    expect(deg(hyp!.theta1!)).toBeCloseTo(45, 6);
    expect(hyp!.theta2).toBeNull();
    // the beam leaves the bottom face going straight down, with the two 4% face losses only
    const out = powerThrough(segs, [[0, 0], [1, 0]], 1);
    // two 4% face losses; light bounced back and forth inside adds a little
    expect(out).toBeGreaterThan((1 - reflectance(1, 1.5, 0)) ** 2 - 1e-9);
    expect(out).toBeLessThan(0.93);
    const down = segs.find((s) => s.depth === 3 && s.n === 1);
    expect(down!.b[1] - down!.a[1]).toBeLessThan(0);
    expect(Math.abs(down!.b[0] - down!.a[0])).toBeLessThan(1e-9);
  });
  it('leaks at the hypotenuse when n < √2', () => {
    const scene: Scene = { bodies: [{ poly: rightPrism([0, 0], 1, 0), n: 1.3 }], ambient: 1 };
    const segs = traceRay(scene, [-0.5, 0.3], [1, 0], { partial: true, minPower: 0.001 });
    expect(powerThrough(segs, [[0, 0], [1, 0]], 1)).toBeLessThan(0.2);
  });
  it('sends a beam back by 180° with two total reflections', () => {
    const h = 0.5;
    const scene: Scene = { bodies: [{ poly: rightPrism([h, 0], h * Math.SQRT2, rad(135)), n: 1.5 }], ambient: 1 };
    const segs = traceRay(scene, [-0.5, 0.2], [1, 0], { partial: true, minPower: 0.001 });
    const back = powerThrough(segs, [[0, -h], [0, h]], 1);
    expect(back).toBeGreaterThan(0.9);
    const out = segs.filter((s) => !s.hit && s.n === 1 && s.kind === 'refracted');
    const main = out.reduce((a, b) => (b.power > a.power ? b : a));
    expect(main.b[0] - main.a[0]).toBeLessThan(0);
    expect(main.a[1]).toBeCloseTo(-0.2, 9);
  });
});

describe('light guides', () => {
  const nCore = 1.5;
  const nClad = 1.4;
  const straight = (clad: number) =>
    lightGuide({ x0: 0, y0: 0, straight: 2, width: 0.1, clad, bendRadius: 0, turn: 0, tail: 0 });
  const scene = (g: ReturnType<typeof lightGuide>, nc: number): Scene => ({
    bodies: [{ poly: g.core, n: nCore }, ...g.cladding.map((poly) => ({ poly, n: nc }))],
    ambient: 1,
    stops: g.jacket,
  });

  it('builds a straight core with its end faces', () => {
    const g = straight(0.03);
    expect(g.entry).toEqual([
      [0, -0.05],
      [0, 0.05],
    ]);
    expect(g.exit[1][0]).toBeCloseTo(2, 12);
    expect(g.cladding).toHaveLength(2);
  });

  it('guides a ray inside the acceptance angle and loses one outside it', () => {
    const g = straight(0.03);
    const acc = fibreAcceptance(nCore, nClad);
    const fire = (alpha: number) => {
      const d: [number, number] = [Math.cos(alpha), -Math.sin(alpha)];
      const o: [number, number] = [-0.2 * d[0], -0.2 * d[1]];
      return powerThrough(traceRay(scene(g, nClad), o, d, { partial: true, maxDepth: 80, minPower: 0.002 }), g.exit, 1);
    };
    expect(fire(acc - rad(3))).toBeGreaterThan(0.9);
    // just past the acceptance angle the wall still reflects most of the light (near θc), so the loss is gradual
    expect(fire(acc + rad(10))).toBeLessThan(fire(acc - rad(3)) - 0.2);
    expect(fire(rad(75))).toBeLessThan(0.2);
  });

  it('gives the bend radius below which axial rays leak', () => {
    expect(minBendRadius(1, 1.5)).toBeCloseTo(2, 12);
    expect(minBendRadius(1, 1.5, 1.4)).toBeCloseTo(14, 9);
    expect(minBendRadius(1, 1.4, 1.5)).toBe(Infinity);
    // at the minimum radius the ray along the inner wall meets the outer wall exactly at the critical angle
    const R = minBendRadius(0.1, 1.5);
    expect(bendIncidence(R, R, 0.1)).toBeCloseTo(criticalAngle(1.5, 1)!, 12);
  });

  it('keeps an axial beam in a gentle bend and loses part of it in a tight one', () => {
    const w = 0.1;
    const run = (R: number) => {
      const g = lightGuide({ x0: 0, y0: 0, straight: 0.4, width: w, clad: 0, bendRadius: R, turn: Math.PI / 2, tail: 0.2, segments: 240 });
      const sc: Scene = { bodies: [{ poly: g.core, n: nCore }], ambient: 1 };
      let sum = 0;
      for (let k = -4; k <= 4; k++) {
        const y = (k / 4) * 0.045;
        sum += powerThrough(traceRay(sc, [-0.1, y], [1, 0], { partial: true, maxDepth: 80, minPower: 0.002 }), g.exit, 1);
      }
      return sum / 9;
    };
    const Rmin = minBendRadius(w, nCore);
    expect(run(Rmin * 1.3)).toBeGreaterThan(0.88);
    expect(run(Rmin * 0.4)).toBeLessThan(0.75);
  });
});

describe("Snell's window", () => {
  it('maps the horizon to the critical angle and the zenith to straight up', () => {
    expect(skyAngleInWater(0, N.water)).toBeCloseTo(criticalAngle(N.water, 1)!, 12);
    expect(skyAngleInWater(Math.PI / 2, N.water)).toBeCloseTo(0, 12);
    expect(deg(windowHalfAngle(N.water))).toBeCloseTo(48.75, 2);
  });
  it('puts the horizon on the rim of the window', () => {
    expect(windowRadiusOf(2, 0, N.water)).toBeCloseTo(snellWindowRadius(2, N.water), 12);
    expect(snellWindowRadius(2, N.water)).toBeCloseTo(2.28, 2);
    // half the sky (elevations 45°–90°) fills only the middle of the window
    expect(windowRadiusOf(2, rad(45), N.water) / snellWindowRadius(2, N.water)).toBeLessThan(0.6);
  });
});
