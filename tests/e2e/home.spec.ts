import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { lessonOrder } from '../../src/course';

const LESSONS = join(import.meta.dirname, '../../src/content/lessons');
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [f]));
const written = walk(LESSONS).filter((f) => f.endsWith('.mdx')).length;

test('the contents page shows the whole map, written lessons linked and the rest marked "בקרוב"', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.lessons li')).toHaveCount(lessonOrder.length);
  await expect(page.locator('.lessons li.written')).toHaveCount(written);
  await expect(page.locator('.lessons li.planned .chip').first()).toHaveText('בקרוב');
  await page.locator('.cover-actions .primary').click();
  await expect(page).toHaveURL(/\/lessons\/\d+-\d+\/$/);
});
