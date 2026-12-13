import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { expect, it } from 'vitest';
import { chapters, lessonOrder } from '../../src/course';
import { buildTest } from '../../src/assessment/test-builder';
import type { Question } from '../../src/content.config';

it('keeps all planned objectives independently testable',()=>{
  expect(lessonOrder).toHaveLength(52);
  expect(new Set(lessonOrder.map(l=>l.id)).size).toBe(52);
  for (const c of chapters) {
    const bank = parse(readFileSync('src/content/questions/ch'+c.n+'.yaml','utf8')) as {chapter:number;questions:Question[]};
    expect(bank.chapter).toBe(c.n);
    const pool=bank.questions.filter(q=>q.type!=='bagrut');
    expect(bank.questions.length-pool.length).toBeGreaterThanOrEqual(2);
    const objectives=c.lessons.flatMap(l=>l.objectives.map(o=>o.id));
    expect(buildTest(pool,objectives,1234).uncovered).toEqual([]);
    for(const id of objectives){
      const items=pool.filter(q=>q.objectives.includes(id));
      expect(items.length).toBeGreaterThanOrEqual(3);
      expect(items.some(q=>q.qualitative)).toBe(true);
    }
  }
});
