import { describe, expect, it } from 'vitest';
import { bidi, ltr } from '~/sims/core/text';

/** show isolates as ⟨…⟩ so expectations are readable */
const show = (s: string) => bidi(s).replace(/⁦/g, '⟨').replace(/⁩/g, '⟩');

describe('bidi: Latin and math runs inside Hebrew labels', () => {
  it('isolates a number with its unit, so "1 m" does not show as "m 1"', () => {
    expect(show('במרחק 1 m')).toBe('במרחק ⟨1 m⟩');
    expect(show('מ־0.1 s')).toBe('מ־⟨0.1 s⟩');
    expect(show('מתיחות 9 N, חבל כבד')).toBe('מתיחות ⟨9 N⟩, חבל כבד');
  });

  it('keeps a whole formula, signs, degrees and percents in one run', () => {
    expect(show('הלוך: d = 170 m')).toBe('הלוך: ⟨d = 170 m⟩');
    expect(show('Δt = 5.9 s שעון')).toBe('⟨Δt = 5.9 s⟩ שעון');
    expect(show('קרן −30° מהאנך')).toBe('קרן ⟨−30°⟩ מהאנך');
    expect(show('רואה 40% מהמנורה')).toBe('רואה ⟨40%⟩ מהמנורה');
    expect(show('יום ב־07:20 ושוקע')).toBe('יום ב־⟨07:20⟩ ושוקע');
    // ¹ is U+00B9, outside the ⁰–⁹ block: without it "ניחוש: 10¹" showed as "ניחוש: ¹10"
    expect(show('ניחוש: 10¹ s')).toBe('ניחוש: ⟨10¹ s⟩');
    expect(show('בערך 10⁻¹ m')).toBe('בערך ⟨10⁻¹ m⟩');
  });

  it('merges an existing ltr() run with the formula around it', () => {
    expect(show(`הלוך: d = ${ltr('170 m')}`)).toBe('הלוך: ⟨d = 170 m⟩');
  });

  it('leaves brackets outside, and keeps isolates that are not plain math', () => {
    expect(show('הפקק מקרוב (פי 4)')).toBe('הפקק מקרוב (פי ⟨4⟩)');
    expect(show(`הלוך: ${ltr('(×4)')} עוד`)).toBe('הלוך: ⟨(×4)⟩ עוד');
  });

  it('does not touch strings without Hebrew', () => {
    expect(bidi('d = 3 m')).toBe('d = 3 m');
  });
});
