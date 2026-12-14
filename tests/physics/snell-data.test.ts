import { describe, expect, it } from 'vitest';
import { deg, rad, snell } from '~/physics/refraction';
import {
  PTOLEMY_WATER,
  fitThroughOrigin,
  indexFromSlope,
  layerAngles,
  measuredTheta2,
  readProtractor,
  relativeIndexOf,
  reversedAngle,
  sinPoints,
  slopeOf,
  type Reading,
} from '~/physics/snell-data';

const perfect = (n: number): Reading[] => [10, 20, 30, 40, 50, 60, 70, 80].map((a) => ({ th1: rad(a), th2: snell(1, n, rad(a))! }));

describe('the sin–sin graph', () => {
  it('is a line through the origin whose slope is n1/n2', () => {
    const pts = sinPoints(perfect(1.49));
    expect(fitThroughOrigin(pts)).toBeCloseTo(1 / 1.49, 12);
    expect(indexFromSlope(fitThroughOrigin(pts))).toBeCloseTo(1.49, 12);
    expect(slopeOf(pts[1], pts[6])).toBeCloseTo(1 / 1.49, 12);
  });
  it('gives n2 = n1/slope for a first medium other than air', () => {
    const pts = [20, 40, 60].map((a) => [Math.sin(rad(a)), Math.sin(snell(1.33, 1.5, rad(a))!)] as [number, number]);
    expect(indexFromSlope(fitThroughOrigin(pts), 1.33)).toBeCloseTo(1.5, 12);
    expect(relativeIndexOf(1.33, 1.5)).toBeCloseTo(1 / fitThroughOrigin(pts), 12);
  });
  it('is NaN without data', () => {
    expect(fitThroughOrigin([])).toBeNaN();
  });
  it('the angle itself is not proportional: θ1/θ2 grows with θ1', () => {
    const r = perfect(1.33);
    const ratios = r.map((x) => x.th1 / x.th2);
    for (let i = 1; i < ratios.length; i++) expect(ratios[i]).toBeGreaterThan(ratios[i - 1]);
    for (const x of r) expect(Math.sin(x.th1) / Math.sin(x.th2)).toBeCloseTo(1.33, 12);
  });
  it('a misread point pulls the fitted slope only a little', () => {
    const good = perfect(1.49);
    const bad = good.map((x, i) => (i === 4 ? { th1: x.th1, th2: x.th2 + rad(4) } : x));
    const n = indexFromSlope(fitThroughOrigin(sinPoints(bad)));
    expect(n).toBeLessThan(1.49);
    expect(n).toBeGreaterThan(1.4);
  });
});

describe('reading the protractor', () => {
  it('rounds to half a degree', () => {
    expect(deg(readProtractor(rad(19.62)))).toBeCloseTo(19.5, 12);
    expect(deg(readProtractor(rad(19.8)))).toBeCloseTo(20, 12);
  });
  it('adds the reading error and is null beyond the critical angle', () => {
    expect(deg(measuredTheta2(1, 1.49, rad(30))!)).toBeCloseTo(19.5, 12);
    expect(deg(measuredTheta2(1, 1.49, rad(30), 3)!)).toBeCloseTo(22.5, 12);
    expect(measuredTheta2(1.49, 1, rad(60))).toBeNull();
  });
});

describe('reversibility', () => {
  it('a ray sent back leaves at the angle the forward ray came in', () => {
    for (const a of [5, 30, 60, 85]) expect(deg(reversedAngle(1, 1.5, rad(a))!)).toBeCloseTo(a, 9);
    expect(deg(reversedAngle(1.5, 1, rad(30))!)).toBeCloseTo(30, 9);
    expect(reversedAngle(1.5, 1, rad(60))).toBeNull();
  });
});

describe('parallel layers', () => {
  it('keeps n sin θ the same in every layer', () => {
    const ns = [1, 1.33, 1.5, 1];
    const th = layerAngles(ns, rad(50));
    for (let i = 0; i < ns.length; i++) expect(ns[i] * Math.sin(th[i]!)).toBeCloseTo(Math.sin(rad(50)), 12);
    // back in air the ray leaves at the angle it came in
    expect(deg(th[3]!)).toBeCloseTo(50, 9);
  });
  it('stops at a layer the ray cannot enter', () => {
    expect(layerAngles([1.5, 1.2, 1], rad(60))).toEqual([rad(60), null, null]);
  });
});

describe("Ptolemy's table", () => {
  it('has differences that fall by half a degree per row', () => {
    const d = PTOLEMY_WATER.map(([, r], i) => r - (i ? PTOLEMY_WATER[i - 1][1] : 0));
    for (let i = 1; i < d.length; i++) expect(d[i - 1] - d[i]).toBeCloseTo(0.5, 12);
  });
  it('is within 3° of the sine law for water', () => {
    for (const [i, r] of PTOLEMY_WATER) expect(Math.abs(deg(snell(1, 1.33, rad(i))!) - r)).toBeLessThan(3);
  });
});
