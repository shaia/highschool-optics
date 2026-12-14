import { describe, expect, it } from 'vitest';
import {
  dispersiveIndex,
  dropDeviation,
  dropPath,
  indexFor,
  prismSplit,
  rainbowAngle,
  rainbowIncidence,
  slabSplit,
  speedFor,
  splitAngle,
  viewAngle,
} from '~/physics/dispersion';
import { C, deg, prism, rad, rect, slabShift, snell, traceRay, type Scene } from '~/physics/refraction';
import type { Vec2 } from '~/physics/vec';

describe('index and speed by colour', () => {
  it('gives violet a larger index than red, in glass and in water', () => {
    expect(indexFor('glass', 'violet')).toBeGreaterThan(indexFor('glass', 'red'));
    expect(indexFor('water', 'violet')).toBeGreaterThan(indexFor('water', 'red'));
    expect(indexFor('glass', 'red')).toBeCloseTo(1.513, 3);
    expect(indexFor('glass', 'violet')).toBeCloseTo(1.531, 3);
    expect(indexFor('water', 'red')).toBeCloseTo(1.330, 3);
    expect(indexFor('water', 'violet')).toBeCloseTo(1.343, 3);
  });
  it('orders the colours: every colour toward violet has a larger index', () => {
    const ids = ['red', 'orange', 'yellow', 'green', 'blue', 'violet'] as const;
    for (let k = 1; k < ids.length; k++) expect(indexFor('glass', ids[k])).toBeGreaterThan(indexFor('glass', ids[k - 1]));
  });
  it('makes red faster than violet inside glass, v = c/n', () => {
    expect(speedFor('glass', 'red')).toBeGreaterThan(speedFor('glass', 'violet'));
    expect(speedFor('glass', 'red')).toBeCloseTo(C / indexFor('glass', 'red'), 0);
  });
  it('stretches the spread for drawing without moving the reference colour', () => {
    const f = dispersiveIndex('glass', 8);
    expect(f(550)).toBeCloseTo(indexFor('glass', 550), 12);
    expect(f(400) - f(700)).toBeCloseTo(8 * (indexFor('glass', 400) - indexFor('glass', 700)), 12);
  });
});

describe('separating the colours', () => {
  it('splits red from violet by θred − θviolet at one boundary', () => {
    const s = splitAngle(1.51, 1.53, rad(45))!;
    expect(s).toBeGreaterThan(0);
    expect(s).toBeCloseTo(snell(1, 1.51, rad(45))! - snell(1, 1.53, rad(45))!, 12);
  });
  it('does not split a ray at normal incidence', () => {
    expect(splitAngle(1.51, 1.53, 0)).toBe(0);
  });
  it('agrees with traceRay through a dispersive block', () => {
    const n = dispersiveIndex('glass');
    const scene: Scene = { bodies: [{ poly: rect(-1, -1, 2, 1), n }], ambient: 1 };
    const dir: Vec2 = [Math.sin(rad(50)), -Math.cos(rad(50))];
    const start: Vec2 = [-0.3, 0.3];
    const angleIn = (nm: number) => {
      const seg = traceRay(scene, start, dir, { nm }).find((s) => s.depth === 1)!;
      return Math.atan2(seg.b[0] - seg.a[0], seg.a[1] - seg.b[1]);
    };
    expect(angleIn(700) - angleIn(400)).toBeCloseTo(splitAngle(n(700), n(400), rad(50))!, 9);
  });
  it('turns violet more than red in a prism', () => {
    const s = prismSplit(rad(60), 1.51, 1.53, rad(50))!;
    expect(s).toBeCloseTo(prism(rad(60), 1.53, rad(50)).deviation! - prism(rad(60), 1.51, rad(50)).deviation!, 12);
    expect(deg(s)).toBeGreaterThan(1);
  });
  it('sends the colours out of a parallel slab parallel, with a tiny offset', () => {
    const t = 0.05;
    const sp = slabSplit(t, 1.51, 1.53, rad(60));
    expect(sp.across).toBeCloseTo(slabShift(t, 1.53, rad(60)) - slabShift(t, 1.51, rad(60)), 12);
    expect(sp.across).toBeCloseTo(sp.along * Math.cos(rad(60)), 12);
    // traced: both colours leave at the incoming direction
    const n = (nm: number) => (nm > 600 ? 1.51 : 1.53);
    const scene: Scene = { bodies: [{ poly: rect(-1, -t, 2, t), n }], ambient: 1 };
    const dir: Vec2 = [Math.sin(rad(60)), -Math.cos(rad(60))];
    for (const nm of [700, 400]) {
      const out = traceRay(scene, [-0.2, 0.1], dir, { nm }).find((s) => s.depth === 2)!;
      const d = [out.b[0] - out.a[0], out.b[1] - out.a[1]];
      expect(Math.atan2(d[0], -d[1])).toBeCloseTo(rad(60), 9);
    }
  });
});

describe('the rainbow', () => {
  it('puts the primary bow near 42° for red and 40.6° for violet', () => {
    const red = rainbowAngle(indexFor('water', 'red'));
    const violet = rainbowAngle(indexFor('water', 'violet'));
    expect(deg(red)).toBeCloseTo(42.45, 1);
    expect(deg(violet)).toBeCloseTo(40.6, 1);
    expect(red).toBeGreaterThan(violet);
  });
  it('finds the largest view angle of the primary bow at cos² i = (n² − 1)/3', () => {
    const n = 1.333;
    let best = 0;
    for (let k = 0; k <= 9000; k++) best = Math.max(best, viewAngle(n, (k / 9000) * (Math.PI / 2)));
    expect(best).toBeCloseTo(rainbowAngle(n), 6);
    expect(Math.cos(rainbowIncidence(n)) ** 2).toBeCloseTo((n * n - 1) / 3, 12);
  });
  it('puts the secondary bow near 51°, with the colours reversed', () => {
    const red = rainbowAngle(indexFor('water', 'red'), 2);
    const violet = rainbowAngle(indexFor('water', 'violet'), 2);
    expect(deg(red)).toBeGreaterThan(49.5);
    expect(deg(violet)).toBeLessThan(54);
    expect(violet).toBeGreaterThan(red);
  });
  it('reproduces the USAPhO 2022 A3 width of 1.30° for n = 1.331 and 1.340', () => {
    expect(deg(rainbowAngle(1.331) - rainbowAngle(1.34))).toBeCloseTo(1.3, 1);
  });
  it('traces a path whose exit direction matches the deviation', () => {
    for (const b of [0.3, 0.6, 0.86, 0.95]) {
      const p = dropPath(1.333, b);
      expect(p.points).toHaveLength(3);
      for (const q of p.points) expect(Math.hypot(q[0], q[1])).toBeCloseTo(1, 12);
      const D = dropDeviation(1.333, Math.asin(b));
      // for b > 0 the ray turns clockwise by D
      expect(p.exitDir[0]).toBeCloseTo(Math.cos(-D), 9);
      expect(p.exitDir[1]).toBeCloseTo(Math.sin(-D), 9);
    }
  });
  it('agrees with traceRay on a round drop (the twice-refracted, once-reflected branch)', () => {
    const poly: Vec2[] = [];
    const M = 4000;
    for (let k = 0; k < M; k++) poly.push([Math.cos((2 * Math.PI * k) / M), Math.sin((2 * Math.PI * k) / M)]);
    const scene: Scene = { bodies: [{ poly, n: 1.333 }], ambient: 1 };
    const b = 0.8;
    const p = dropPath(1.333, b);
    const segs = traceRay(scene, [-3, b], [1, 0], { partial: true, minPower: 1e-4, maxDepth: 3 });
    const exit = segs.find((s) => s.depth === 3 && s.kind === 'refracted' && Math.hypot(s.a[0] - p.points[2][0], s.a[1] - p.points[2][1]) < 6e-3)!;
    expect(exit).toBeDefined();
    const d = [exit.b[0] - exit.a[0], exit.b[1] - exit.a[1]];
    const L = Math.hypot(d[0], d[1]);
    expect(d[0] / L).toBeCloseTo(p.exitDir[0], 2);
    expect(d[1] / L).toBeCloseTo(p.exitDir[1], 2);
  });
});
