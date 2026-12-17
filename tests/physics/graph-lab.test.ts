import { describe, expect, it } from 'vitest';
import {
  DATASETS,
  FIBRE_DELAY_NS,
  FIBRE_NS_PER_M,
  LAMP_LX_AT_1M,
  SHADOW,
  TRANSFORMS,
  bestLine,
  bestLineThroughOrigin,
  curvature,
  discShadow,
  echoMs,
  fibreTime,
  lineAt,
  lineThrough,
  meterReading,
  outlier,
  residuals,
  soundWavelength,
  sumSquares,
  without,
  xIntercept,
  type Transform,
} from '~/physics/graph-lab';

const ALL: Transform[] = ['x', 'x2', 'sqrt', 'inv', 'inv2'];

describe('lines', () => {
  it('recovers an exact line', () => {
    const xs = [1, 2, 3, 4];
    const ys = xs.map((x) => 3 * x - 2);
    const l = bestLine(xs, ys);
    expect(l.slope).toBeCloseTo(3, 12);
    expect(l.intercept).toBeCloseTo(-2, 12);
    expect(xIntercept(l)).toBeCloseTo(2 / 3, 12);
    expect(sumSquares(l, xs, ys)).toBeCloseTo(0, 12);
  });

  it('reads a line through two points', () => {
    const l = lineThrough([20, 150], [120, 650]);
    expect(l.slope).toBe(5);
    expect(l.intercept).toBe(50);
    expect(lineAt(l, 60)).toBe(350);
  });

  it('makes the sum of squared gaps smallest, and the gaps add to zero', () => {
    const { x, y } = DATASETS.fibre;
    const best = bestLine(x, y);
    expect(residuals(best, x, y).reduce((a, b) => a + b, 0)).toBeCloseTo(0, 9);
    for (const [ds, di] of [
      [0.05, 0],
      [-0.05, 0],
      [0, 3],
      [0, -3],
    ]) {
      const other = { slope: best.slope + ds, intercept: best.intercept + di };
      expect(sumSquares(other, x, y)).toBeGreaterThan(sumSquares(best, x, y));
    }
  });

  it('fits through the origin when asked', () => {
    expect(bestLineThroughOrigin([1, 2, 3], [2, 4, 6])).toBeCloseTo(2, 12);
  });

  it('leaves points out by index', () => {
    expect(without([10, 20, 30, 40], [1, 3])).toEqual([10, 30]);
  });
});

describe('laws', () => {
  it('match the numbers the lesson quotes', () => {
    expect(FIBRE_NS_PER_M).toBe(5);
    expect(fibreTime(100)).toBe(550);
    expect(echoMs(85)).toBeCloseTo(500, 9);
    expect(soundWavelength(340)).toBe(1);
    expect(meterReading(2)).toBe(LAMP_LX_AT_1M / 4);
    expect(discShadow(20)).toBe((SHADOW.h * SHADOW.L) / 20);
  });
});

describe('datasets', () => {
  it('are straight only on the axis the law asks for', () => {
    for (const d of Object.values(DATASETS)) {
      const xs = without(d.x, d.outlier === undefined ? [] : [d.outlier]);
      const ys = without(d.y, d.outlier === undefined ? [] : [d.outlier]);
      const c = (t: Transform) => curvature(xs.map(TRANSFORMS[t]), ys);
      for (const t of ALL) if (t !== d.linear) expect(c(t)).toBeGreaterThan(4 * c(d.linear));
      expect(c(d.linear)).toBeLessThan(0.01);
    }
  });

  it('give slopes and intercepts close to the law (outlier left out)', () => {
    for (const d of Object.values(DATASETS)) {
      const drop = d.outlier === undefined ? [] : [d.outlier];
      const l = bestLine(without(d.x, drop).map(TRANSFORMS[d.linear]), without(d.y, drop));
      expect(Math.abs(l.slope / d.law.slope - 1)).toBeLessThan(0.02);
      expect(Math.abs(l.intercept - d.law.intercept)).toBeLessThan(0.01 * Math.max(...d.y));
    }
  });

  it('fibre: slope 5 ns/m (light at 2·10⁸ m/s) and the set-up delay as intercept', () => {
    const l = bestLine(DATASETS.fibre.x, DATASETS.fibre.y);
    expect(l.slope).toBeCloseTo(5.02, 2);
    expect(l.intercept).toBeCloseTo(FIBRE_DELAY_NS, 0);
    expect(1e9 / l.slope).toBeGreaterThan(1.98e8);
  });

  it('echo: the careless reading is the one off the line, not the largest one', () => {
    const { x, y, outlier: k } = DATASETS.echo;
    const o = outlier(x, y);
    expect(o.index).toBe(k);
    expect(o.ratio).toBeGreaterThan(20);
    expect(y.indexOf(Math.max(...y))).not.toBe(k);
    const withIt = bestLine(x, y);
    const withoutIt = bestLine(without(x, [k!]), without(y, [k!]));
    // v = 2/slope: the slope is in ms per metre
    expect(2000 / withoutIt.slope).toBeCloseTo(339, 0);
    expect(2000 / withIt.slope).toBeLessThan(335);
  });

  it('sound: λ against 1/f has slope v = 340 m/s and passes near the origin', () => {
    const l = bestLine(DATASETS.sound.x.map((f) => 1 / f), DATASETS.sound.y);
    expect(l.slope).toBeCloseTo(339.5, 0);
    expect(Math.abs(l.intercept)).toBeLessThan(0.005);
  });

  it('light: the reading against 1/d² has slope ≈ the reading at 1 m', () => {
    const l = bestLine(DATASETS.light.x.map((d) => 1 / (d * d)), DATASETS.light.y);
    expect(l.slope).toBeCloseTo(89.7, 1);
    expect(DATASETS.light.y[DATASETS.light.x.indexOf(1)]).toBeCloseTo(l.slope, -1);
  });
});
