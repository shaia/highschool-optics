import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { chapters, lessonOrder } from '../../src/course';
import { buildTest } from '../../src/assessment/test-builder';
import type { Question } from '../../src/content.config';

describe('course map', () => {
  it('has unique lesson ids numbered within their chapter, and objective ids derived from them', () => {
    expect(new Set(lessonOrder.map((l) => l.id)).size).toBe(lessonOrder.length);
    for (const c of chapters) {
      c.lessons.forEach((l, i) => {
        expect(l.id).toBe(`${c.n}.${i + 1}`);
        expect(l.objectives.length).toBeGreaterThanOrEqual(c.beyondBagrut ? 2 : 3);
        l.objectives.forEach((o, k) => expect(o.id).toBe(`OBJ-${l.id}-${k + 1}`));
      });
    }
  });
  it('gives the Bagrut chapters the syllabus hours: 19 for geometric optics, 28 for waves', () => {
    const hours = (from: number, to: number) => chapters.filter((c) => c.n >= from && c.n <= to).reduce((s, c) => s + (c.hours ?? 0), 0);
    // chapter 2 (waves for 10th grade) is an entry chapter with no syllabus hours of its own
    expect(hours(1, 5)).toBe(19);
    expect(hours(6, 10)).toBe(28);
  });
});

/** Every chapter with a question bank: the chapter test can cover every objective of its written lessons. */
const bankDir = 'src/content/questions';
const chapterDirs = readdirSync(bankDir).filter((d) => statSync(join(bankDir, d)).isDirectory());
describe.each(chapterDirs)('question bank %s', (dir) => {
  it('lets the chapter test cover every objective that has questions', () => {
    const files = readdirSync(join(bankDir, dir)).filter((f) => f.endsWith('.yaml'));
    const qs = files.flatMap((f) => (parse(readFileSync(join(bankDir, dir, f), 'utf8')) as { questions: Question[] }).questions);
    const pool = qs.filter((q) => q.type !== 'bagrut');
    const objectives = [...new Set(pool.flatMap((q) => q.objectives))];
    expect(buildTest(pool, objectives, 1234).uncovered).toEqual([]);
  });
});
