import { describe, expect, it } from 'vitest';
import { C, DIST, LIGHT_YEAR } from '../../src/physics/light-basics';
import {
  ESTIMATES,
  LENGTH,
  TIME,
  clean,
  convert,
  countSigFigs,
  estimateOf,
  exactOf,
  fewestSigFigs,
  mantissaText,
  oneFigure,
  orderOfMagnitude,
  ordersApart,
  prefixRatio,
  roundSig,
  sciParts,
  sigFigsOf,
  toBase,
  typedLeftToRight,
  typedWrongOf,
  wavesIn,
} from '../../src/physics/units-notation';

describe('prefixes', () => {
  it('turns a prefixed value into base units without floating-point noise', () => {
    expect(toBase(650, 'n')).toBe(6.5e-7);
    expect(toBase(80, 'μ')).toBe(8e-5);
    expect(toBase(0.12, 'm')).toBe(1.2e-4);
    expect(toBase(2.5, 'm')).toBe(0.0025);
    expect(toBase(1.5e8, 'k')).toBe(1.5e11);
  });
  it('converts between prefixes: a smaller unit gives a bigger number', () => {
    expect(convert(0.08, 'm', 'μ')).toBe(80);
    expect(convert(0.5, 'μ', 'n')).toBe(500);
    expect(convert(450, 'n', 'μ')).toBe(0.45);
    expect(convert(30, 'n', '')).toBe(3e-8);
    expect(convert(0.1, 'm', 'μ')).toBe(100);
  });
  it('knows the factor between neighbouring prefixes is 1000, except centi', () => {
    expect(prefixRatio('m', 'μ')).toBe(1000);
    expect(prefixRatio('μ', 'n')).toBe(1000);
    expect(prefixRatio('c', 'm')).toBe(10);
    expect(prefixRatio('M', 'm')).toBe(1e9);
  });
});

describe('scientific notation and significant figures', () => {
  it('normalises the mantissa to [1, 10)', () => {
    expect(sciParts(500)).toEqual({ m: 5, e: 2 });
    expect(sciParts(6.5e-7)).toEqual({ m: 6.5, e: -7 });
    expect(sciParts(9.99, 2)).toEqual({ m: 1, e: 1 });
    expect(sciParts(153.846, 2)).toEqual({ m: 1.5, e: 2 });
  });
  it('writes the mantissa with its trailing zeros', () => {
    expect(mantissaText(500, 2)).toBe('5.0');
    expect(mantissaText(1.28, 3)).toBe('1.28');
    expect(mantissaText(2000, 3)).toBe('2.00');
  });
  it('counts significant figures in a written number', () => {
    expect(countSigFigs('0.0250')).toBe(3);
    expect(countSigFigs('0.15')).toBe(2);
    expect(countSigFigs('1.5e11')).toBe(2);
    expect(countSigFigs('3.84·10⁸')).toBe(3);
    expect(countSigFigs('8.0·10¹')).toBe(2);
    expect(countSigFigs('80')).toBe(1);
    expect(countSigFigs('500')).toBe(1);
    expect(countSigFigs('5.00e2')).toBe(3);
    expect(countSigFigs('650')).toBe(2);
    expect(countSigFigs('2.40')).toBe(3);
  });
  it('keeps the figures of the least precise datum', () => {
    expect(fewestSigFigs(['2.40e3', '12e-6'])).toBe(2);
    expect(fewestSigFigs(['3.84e8', '3.00e8'])).toBe(3);
    expect(roundSig(153.846, 2)).toBe(150);
    expect(roundSig(1.28, 2)).toBe(1.3);
  });
});

describe('orders of magnitude and estimates', () => {
  it('finds the nearest power of ten on a log scale', () => {
    expect(orderOfMagnitude(500)).toBe(3);
    expect(orderOfMagnitude(1.28)).toBe(0);
    expect(orderOfMagnitude(2000)).toBe(3);
    expect(orderOfMagnitude(2e-8)).toBe(-8);
    expect(orderOfMagnitude(154)).toBe(2);
    expect(orderOfMagnitude(LIGHT_YEAR)).toBe(16);
  });
  it('rounds to one figure', () => {
    expect(oneFigure(1.5e11)).toBe(2e11);
    expect(oneFigure(3.84e8)).toBe(4e8);
    expect(oneFigure(6.5e-7)).toBe(7e-7);
  });
  it('measures how far an estimate is from the result', () => {
    expect(ordersApart(1000, 500)).toBeCloseTo(0.301, 3);
    expect(ordersApart(1e-3, 1)).toBeCloseTo(3, 9);
  });
});

describe('the estimate-first problems', () => {
  it('computes each exact result', () => {
    expect(exactOf(ESTIMATES.sun)).toBe(500);
    expect(exactOf(ESTIMATES.moon)).toBe(1.28);
    expect(exactOf(ESTIMATES.room)).toBe(2e-8);
    expect(exactOf(ESTIMATES.waves)).toBe(2000);
    expect(exactOf(ESTIMATES.slit)).toBeCloseTo(153.846, 3);
  });
  it('estimates within one order of magnitude', () => {
    for (const p of Object.values(ESTIMATES)) expect(ordersApart(estimateOf(p), exactOf(p))).toBeLessThan(0.5);
    expect(estimateOf(ESTIMATES.sun)).toBeCloseTo(666.667, 3);
    expect(estimateOf(ESTIMATES.moon)).toBeCloseTo(1.333, 3);
    expect(estimateOf(ESTIMATES.slit)).toBeCloseTo(142.857, 3);
  });
  it('takes its figures from the measured data, not from c', () => {
    expect(sigFigsOf(ESTIMATES.sun)).toBe(2);
    expect(sigFigsOf(ESTIMATES.moon)).toBe(3);
    expect(sigFigsOf(ESTIMATES.room)).toBe(2);
    expect(sigFigsOf(ESTIMATES.waves)).toBe(2);
    expect(sigFigsOf(ESTIMATES.slit)).toBe(2);
  });
  it('shows the calculator typed left to right is off by 10 to the 2e', () => {
    expect(typedLeftToRight(1.5e11, 3, 8)).toBe(5e18);
    expect(typedWrongOf(ESTIMATES.sun)).toBe(5e18);
    expect(typedWrongOf(ESTIMATES.moon)).toBeCloseTo(1.28e16, 0);
    expect(typedWrongOf(ESTIMATES.waves)).toBeCloseTo(2e-11, 20);
  });
});

describe('the ruler marks', () => {
  it('times of light', () => {
    expect(TIME.roomLight).toBe(1e-8);
    expect(TIME.moonLight).toBe(1.28);
    expect(TIME.sunLight).toBe(500);
    expect(TIME.year).toBeCloseTo(3.156e7, -4);
  });
  it('lengths of optics', () => {
    expect(LENGTH.moon).toBe(DIST.moon);
    expect(LENGTH.sun / LENGTH.green).toBeCloseTo(2.73e17, -15);
    expect(wavesIn(1e-3, 5e-7)).toBeCloseTo(2000, 9);
    expect(wavesIn(1e-3, 4e-7)).toBeCloseTo(2500, 9);
    expect(wavesIn(1e-3, 7e-7)).toBeCloseTo(1428.57, 2);
    // the light year uses the exact c, so with the rounded c it is a little more than a year of light travel
    expect(LIGHT_YEAR / C / TIME.year).toBeCloseTo(0.99931, 4);
    expect(clean(LIGHT_YEAR)).toBeCloseTo(9.46e15, -13);
  });
});
