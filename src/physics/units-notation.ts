/**
 * Lesson 0.3 (units, scientific notation and significant figures): the number toolkit at the scales of optics.
 *
 * Prefixes and conversions between them, significant figures (counting them in a written number, rounding a
 * result to them), orders of magnitude and one-figure estimates, the left-to-right calculator trap, and the
 * lengths and times the lesson's ruler marks: from the wavelength of light to the light year, from the time
 * light takes to cross a room to a year. c, the distances and the light year come from ./light-basics.
 */
import { C, DIST, LIGHT_YEAR, SECONDS_PER_YEAR, lightTime } from './light-basics';

/** SI prefixes as powers of ten. μ is micro, m (before a unit) is milli; c is the odd one, a hundredth. */
export const PREFIX = { p: -12, n: -9, μ: -6, m: -3, c: -2, '': 0, k: 3, M: 6, G: 9 } as const;
export type Prefix = keyof typeof PREFIX;

/** Drop floating-point noise from a product of powers of ten: 650 · 10⁻⁹ is 6.5·10⁻⁷, not 6.500000000000001·10⁻⁷. */
export const clean = (x: number) => (x === 0 ? 0 : Number(x.toPrecision(12)));

/** A value with a prefix in the base unit: (650, 'n') → 6.5·10⁻⁷ (metres, seconds…). */
export const toBase = (value: number, prefix: Prefix) => clean(value * 10 ** PREFIX[prefix]);

/** The same quantity with another prefix: (0.08, 'm', 'μ') → 80 (0.08 mm = 80 μm). */
export const convert = (value: number, from: Prefix, to: Prefix) => clean(value * 10 ** (PREFIX[from] - PREFIX[to]));

/** The factor between two prefixes: how many `small` fit in one `big` (μ in m → 1000). */
export const prefixRatio = (big: Prefix, small: Prefix) => clean(10 ** (PREFIX[big] - PREFIX[small]));

/** Scientific notation m·10ᵉ with 1 ≤ |m| < 10, m rounded to `sig` significant figures (9.99 at 2 figures → 1.0·10¹). */
export function sciParts(x: number, sig = 3): { m: number; e: number } {
  if (x === 0) return { m: 0, e: 0 };
  let e = Math.floor(Math.log10(Math.abs(x)));
  let m = Number((x / 10 ** e).toPrecision(sig));
  if (Math.abs(m) >= 10) {
    m = Number((m / 10).toPrecision(sig));
    e += 1;
  }
  return { m, e };
}

/** The mantissa as it is written with `sig` figures, trailing zeros kept: (5, 2) → "5.0", (1.28, 3) → "1.28". */
export const mantissaText = (x: number, sig: number) => {
  const { m } = sciParts(x, sig);
  return m.toFixed(Math.max(0, sig - 1));
};

/** x rounded to `sig` significant figures. */
export const roundSig = (x: number, sig: number) => (x === 0 ? 0 : Number(x.toPrecision(sig)));

/**
 * How many significant figures a written number has: "0.0250" → 3, "1.5·10¹¹" → 2, "3.84e8" → 3, "8.0·10¹" → 2.
 * Leading zeros never count. Trailing zeros count after a decimal point; in a whole number written without one
 * ("80", "500") they are taken as not measured, so "500" has 1 (write 5.00·10² to say 3).
 */
export function countSigFigs(written: string): number {
  const mant = written.trim().replace(/^[−+-]/, '').split(/[eE·×*x]/)[0].replace(/,/g, '').trim();
  if (mant.includes('.')) {
    const digits = mant.replace('.', '').replace(/^0+/, '');
    return Math.max(1, digits.length);
  }
  const digits = mant.replace(/^0+/, '').replace(/0+$/, '');
  return Math.max(1, digits.length);
}

/** The rule of thumb for a product or quotient: as many figures as the least precise datum. */
export const fewestSigFigs = (written: string[]) => Math.min(...written.map(countSigFigs));

/** The order of magnitude: the power of ten nearest to x on a logarithmic scale (500 → 3, 1.28 → 0, 2000 → 3). */
export const orderOfMagnitude = (x: number) => Math.floor(Math.log10(Math.abs(x)) + 0.5);

/** How many factors of ten separate two positive numbers (an estimate and the exact result). */
export const ordersApart = (a: number, b: number) => Math.abs(Math.log10(a / b));

/** The one-figure estimate of a number: 1.5·10¹¹ → 2·10¹¹, 3.84·10⁸ → 4·10⁸. */
export const oneFigure = (x: number) => roundSig(x, 1);

/**
 * A calculator fed "a ÷ m × 10 ^ e" with no brackets and no EXP key works left to right: it divides by m only and then
 * multiplies by 10ᵉ, so the result is (a/m)·10ᵉ instead of a/(m·10ᵉ). The error is a factor 10²ᵉ.
 */
export const typedLeftToRight = (a: number, m: number, e: number) => clean((a / m) * 10 ** e);

/** Where the course's lengths sit, metres. */
export const LENGTH = {
  atom: 1e-10,
  /** visible light: violet to red */
  violet: 4e-7,
  green: 5.5e-7,
  red: 7e-7,
  /** a narrow slit of a diffraction experiment (chapter 8): a tenth of a millimetre */
  slit: 1e-4,
  /** the thickness of a hair */
  hair: 8e-5,
  person: 1.7,
  earthRadius: 6.4e6,
  moon: DIST.moon,
  sun: DIST.sun,
  lightYear: LIGHT_YEAR,
} as const;

/** Where the course's times sit, seconds. */
export const TIME = {
  /** light across a 3-metre room */
  roomLight: lightTime(3),
  /** a camera flash, about a millisecond */
  flash: 1e-3,
  /** a blink of the eye */
  blink: 0.3,
  moonLight: lightTime(DIST.moon),
  sunLight: lightTime(DIST.sun),
  day: 86_400,
  year: SECONDS_PER_YEAR,
} as const;

/** How many waves of length λ fit in a length L (both in the same unit). */
export const wavesIn = (L: number, lambda: number) => L / lambda;

/* ---------------- estimate first, then compute ---------------- */

export interface Datum {
  sym: string;
  /** value in base units */
  value: number;
  /** the number as the problem writes it, in base units (sets its significant figures) */
  written: string;
  unit: string;
  /** a constant known to many more figures than the data (c = 3.00·10⁸): it does not limit the result */
  constant?: boolean;
}

export interface EstimateProblem {
  id: string;
  /** what is asked, in Hebrew */
  he: string;
  result: { sym: string; unit: string };
  /** result = a ÷ b or a · b */
  op: 'div' | 'mul';
  a: Datum;
  b: Datum;
}

const cDatum: Datum = { sym: 'c', value: C, written: '3.00e8', unit: 'm/s', constant: true };

export const ESTIMATES: Record<string, EstimateProblem> = {
  sun: {
    id: 'sun',
    he: 'כמה זמן האור בדרך מהשמש?',
    result: { sym: 't', unit: 's' },
    op: 'div',
    a: { sym: 'd', value: DIST.sun, written: '1.5e11', unit: 'm' },
    b: cDatum,
  },
  moon: {
    id: 'moon',
    he: 'כמה זמן האור בדרך מהירח?',
    result: { sym: 't', unit: 's' },
    op: 'div',
    a: { sym: 'd', value: DIST.moon, written: '3.84e8', unit: 'm' },
    b: cDatum,
  },
  room: {
    id: 'room',
    he: 'כמה זמן האור חוצה חדר של 6 מטרים?',
    result: { sym: 't', unit: 's' },
    op: 'div',
    a: { sym: 'd', value: 6, written: '6.0', unit: 'm' },
    b: cDatum,
  },
  waves: {
    id: 'waves',
    he: 'כמה אורכי גל של אור ירוק נכנסים במילימטר?',
    result: { sym: 'N', unit: '' },
    op: 'div',
    a: { sym: 'L', value: 1e-3, written: '1.0e-3', unit: 'm' },
    b: { sym: 'λ', value: 5e-7, written: '5.0e-7', unit: 'm' },
  },
  slit: {
    id: 'slit',
    he: 'כמה אורכי גל של אור אדום נכנסים ברוחב של סדק?',
    result: { sym: 'N', unit: '' },
    op: 'div',
    a: { sym: 'a', value: 1e-4, written: '1.0e-4', unit: 'm' },
    b: { sym: 'λ', value: 6.5e-7, written: '6.5e-7', unit: 'm' },
  },
};

const apply = (op: EstimateProblem['op'], a: number, b: number) => (op === 'div' ? a / b : a * b);

/** The exact result of a problem, as a calculator gives it. */
export const exactOf = (p: EstimateProblem) => clean(apply(p.op, p.a.value, p.b.value));

/** The one-figure estimate: each datum rounded to one figure, then the same operation. */
export const estimateOf = (p: EstimateProblem) => clean(apply(p.op, oneFigure(p.a.value), oneFigure(p.b.value)));

/** The figures the result deserves: the fewest among the data that are measured (a constant like c does not count). */
export const sigFigsOf = (p: EstimateProblem) => fewestSigFigs([p.a, p.b].filter((d) => !d.constant).map((d) => d.written));

/** The result typed into a calculator left to right, without brackets: a ÷ m × 10ᵉ (only for a quotient). */
export const typedWrongOf = (p: EstimateProblem) => {
  const { m, e } = sciParts(p.b.value, 6);
  return typedLeftToRight(p.a.value, m, e);
};
