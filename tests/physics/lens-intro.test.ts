import { describe, expect, it } from 'vitest';
import { biconvexPoly, imageDistance } from '~/physics/lens';
import {
  SHAPES,
  beamWidth,
  blurDiameter,
  capVolume,
  centreThickness,
  concentration,
  dropletLens,
  expanderRatio,
  expanderSeparation,
  farEnough,
  farError,
  gradientDiscFocal,
  gradientDiscTurn,
  lensPoly,
  lensScene,
  paraxialFocus,
  slices,
  sunSpot,
  thickerAtCentre,
  thicknessAt,
  thinFocal,
  traceBeam,
  whereWidth,
  type GlassLensSpec,
} from '~/physics/lens-intro';

describe('shapes: thicker at the centre converges, thinner diverges (glass in air)', () => {
  it('the sign of f follows the shape', () => {
    for (const s of SHAPES) {
      const f = thinFocal(s, 20, 1.5);
      expect(f > 0).toBe(thickerAtCentre(s));
    }
  });
  it('biconvex R = 20 cm, n = 1.5: f = 20 cm; plano-convex 40 cm; meniscus 80 cm; their twins negative', () => {
    expect(thinFocal('biconvex', 20, 1.5)).toBeCloseTo(20, 9);
    expect(thinFocal('planoconvex', 20, 1.5)).toBeCloseTo(40, 9);
    expect(thinFocal('meniscus-convex', 20, 1.5)).toBeCloseTo(80, 9);
    expect(thinFocal('biconcave', 20, 1.5)).toBeCloseTo(-20, 9);
    expect(thinFocal('planoconcave', 20, 1.5)).toBeCloseTo(-40, 9);
    expect(thinFocal('meniscus-concave', 20, 1.5)).toBeCloseTo(-80, 9);
  });
  it('the same glass lens is weaker in water, and an air lens in water reverses the rule', () => {
    expect(thinFocal('biconvex', 20, 1.5, 1.33)).toBeCloseTo(78.24, 1);
    expect(thinFocal('biconvex', 20, 1.0, 1.33)).toBeLessThan(0);
    expect(thinFocal('biconcave', 20, 1.0, 1.33)).toBeGreaterThan(0);
  });
  it('a more curved or a denser lens has a shorter focal length', () => {
    expect(thinFocal('biconvex', 10, 1.5)).toBeLessThan(thinFocal('biconvex', 20, 1.5));
    expect(thinFocal('biconvex', 20, 1.7)).toBeLessThan(thinFocal('biconvex', 20, 1.5));
  });
});

describe('glass polygons', () => {
  it('the symmetric biconvex polygon is the one lens.ts builds', () => {
    const s: GlassLensSpec = { shape: 'biconvex', R: 20, a: 7, tMin: 0.3 };
    const t = centreThickness(s);
    const mine = lensPoly(s, 40);
    const ref = biconvexPoly(0, 20, t, 7, 40);
    mine.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(ref[i][0], 9);
      expect(p[1]).toBeCloseTo(ref[i][1], 9);
    });
  });
  it('the thinnest place is tMin thick: the rim of a converging lens, the centre of a diverging one', () => {
    for (const shape of SHAPES) {
      const s: GlassLensSpec = { shape, R: 20, a: 7, tMin: 0.3 };
      const centre = thicknessAt(s, 0);
      const rim = thicknessAt(s, 7);
      expect(Math.min(centre, rim)).toBeCloseTo(0.3, 9);
      expect(centre > rim).toBe(thickerAtCentre(shape));
    }
  });
});

describe('the lens as a stack of prisms', () => {
  const s: GlassLensSpec = { shape: 'biconvex', R: 20, a: 7, tMin: 0.3 };
  it('the middle slice is a parallel slab; the apex angle grows toward the rim, apex pointing away from the axis', () => {
    const sl = slices(s, 7);
    expect(sl[3].apex).toBeCloseTo(0, 9);
    expect(sl[3].apexSide).toBe(0);
    expect(sl[0].apex).toBeGreaterThan(sl[1].apex);
    expect(sl[1].apex).toBeGreaterThan(sl[2].apex);
    expect(sl[0].apexSide).toBe(1);
    expect(sl[6].apexSide).toBe(-1);
    expect(sl[0].apex).toBeCloseTo(sl[6].apex, 9);
  });
  it('a diverging lens is a stack of prisms with their apexes toward the axis', () => {
    const sl = slices({ ...s, shape: 'biconcave' }, 5);
    expect(sl[0].apexSide).toBe(-1);
    expect(sl[4].apexSide).toBe(1);
  });
  it('rays through a faceted lens are turned toward the axis, more at the rim, about in proportion to the height', () => {
    const scene = { bodies: [{ poly: lensPoly(s, 7), n: 1.5 }], ambient: 1 };
    const sl = slices(s, 7);
    const mids = sl.map((q) => (q.y0 + q.y1) / 2);
    const beam = traceBeam(scene, mids, -30);
    expect(beam[3].deviation).toBeCloseTo(0, 9);
    expect(beam[0].deviation).toBeLessThan(beam[1].deviation);
    expect(beam[1].deviation).toBeLessThan(0);
    expect(beam[6].deviation).toBeCloseTo(-beam[0].deviation, 9);
    // deviation / height roughly constant: the rays cross near one point
    const ratios = [0, 1, 2].map((i) => beam[i].deviation / mids[i]);
    expect(Math.max(...ratios) / Math.min(...ratios)).toBeLessThan(1.12);
  });
});

describe('a parallel beam through real glass', () => {
  it('a biconvex lens brings near-axis rays to a point near the thin-lens focus', () => {
    const s: GlassLensSpec = { shape: 'biconvex', R: 20, a: 7, tMin: 0.3 };
    const F = paraxialFocus(s, 1.5)!;
    expect(F).toBeGreaterThan(19.5);
    expect(F).toBeLessThan(21);
  });
  it('a biconcave lens spreads the beam as if from a point near −20 cm', () => {
    const F = paraxialFocus({ shape: 'biconcave', R: 20, a: 7, tMin: 0.3 }, 1.5)!;
    expect(F).toBeGreaterThan(-21);
    expect(F).toBeLessThan(-19);
  });
  it('turning a plano-convex lens around leaves the focal length about the same', () => {
    const a: GlassLensSpec = { shape: 'planoconvex', R: 20, a: 7, tMin: 0.3 };
    const F1 = paraxialFocus(a, 1.5)!;
    // the same glass with the flat face first: mirror the polygon
    const poly = lensPoly(a, 2000).map(([x, y]) => [-x, y] as const);
    const beam = traceBeam({ bodies: [{ poly, n: 1.5 }], ambient: 1 }, [0.7001], -40)[0];
    const F2 = beam.crossX!;
    expect(Math.abs(F1 - 40)).toBeLessThan(1.5);
    expect(Math.abs(F2 - 40)).toBeLessThan(1.5);
  });
  it('in water the same lens focuses much farther away', () => {
    const s: GlassLensSpec = { shape: 'biconvex', R: 20, a: 7, tMin: 0.3 };
    const F = paraxialFocus(s, 1.5, 1.33)!;
    expect(F).toBeGreaterThan(75);
    expect(F).toBeLessThan(81);
    const beam = traceBeam(lensScene(s, 1.5), [3], -30)[0];
    expect(beam.segs.length).toBe(3);
  });
});

describe('around the focus', () => {
  it('beam width behind a converging lens: D at the lens, 0 at f, D again at 2f', () => {
    expect(beamWidth(4, 20, 0)).toBe(4);
    expect(beamWidth(4, 20, 20)).toBe(0);
    expect(beamWidth(4, 20, 40)).toBe(4);
    expect(beamWidth(4, 20, 30)).toBe(2);
    expect(whereWidth(4, 20, 2)).toEqual([10, 30]);
  });
  it('behind a diverging lens the beam keeps widening: D(1 + x/|f|)', () => {
    expect(beamWidth(1, -10, 40)).toBe(5);
    expect(beamWidth(2, -5, 100)).toBe(42);
  });
  it('a window 5 m away is sharp 10.2 cm behind an f = 10 cm lens; the Sun at exactly f', () => {
    expect(imageDistance(500, 10)).toBeCloseTo(10.204, 3);
    expect(farError(500, 10)).toBeCloseTo(0.204, 3);
    expect(farError(100, 10)).toBeCloseTo(1.111, 3);
    expect(farEnough(10, 0.01)).toBeCloseTo(1010, 9);
    expect(imageDistance(Infinity, 10)).toBeNaN(); // the caller treats the Sun as u → ∞ and uses f
  });
  it('blur on a screen off the sharp position', () => {
    expect(blurDiameter(4, 10, 10)).toBe(0);
    expect(blurDiameter(4, 10, 12)).toBeCloseTo(0.8, 9);
  });
  it('the Sun spot of an f = 15 cm lens is about 1.4 mm across', () => {
    expect(sunSpot(15)).toBeCloseTo(0.1388, 3);
    expect(concentration(6, sunSpot(15))).toBeCloseTo(1869, -1);
  });
  it('a beam expander: lenses f1 + f2 apart, width × |f2/f1|', () => {
    expect(expanderSeparation(2, 10)).toBe(12);
    expect(expanderRatio(2, 10)).toBe(5);
    expect(expanderSeparation(10, -2)).toBe(8);
  });
});

describe('challenge problems', () => {
  it('gradient-index disc: the turn of a ray is proportional to its height, so all meet at f = 1/(2 n0 k d)', () => {
    const f = gradientDiscFocal(1.5, 50, 0.002);
    expect(f).toBeCloseTo(3.333, 3);
    for (const r of [0.001, 0.002, 0.004]) expect(r / gradientDiscTurn(1.5, 50, 0.002, r)).toBeCloseTo(f, 9);
  });
  it('a water drop on a plate: cap geometry and its focal length', () => {
    const d = dropletLens(5, Math.PI / 2, 1.33);
    expect(d.t).toBeCloseTo(d.R, 9);
    expect(capVolume(d.R, d.t)).toBeCloseTo(5, 9);
    const flat = dropletLens(5, Math.PI / 3, 1.33);
    expect(flat.f).toBeGreaterThan(d.f);
    expect(capVolume(flat.R, flat.t)).toBeCloseTo(5, 9);
  });
});
