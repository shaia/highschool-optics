import { expect, test } from '@playwright/test';
import { freezeStepsFromLoad, hydrated, inked, progress, setRange } from './helpers';

const LESSON = '/lessons/3-1/';

test.describe('live figures', () => {
  test('every figure draws, in LTR physics space', async ({ page }) => {
    await page.goto(LESSON);
    const canvases = page.locator('.sim-stage canvas');
    await expect(canvases).toHaveCount(4);
    for (let i = 0; i < 4; i++) {
      const c = canvases.nth(i);
      await c.scrollIntoViewIfNeeded();
      await expect(c).toHaveCSS('direction', 'ltr');
      await expect.poll(() => inked(c)).toBeGreaterThan(200);
    }
  });

  test('normal incidence leaves the ray undeviated and ticks the task', async ({ page }) => {
    await freezeStepsFromLoad(page);
    await page.goto(LESSON);
    const fig = page.locator('#fig-3-1a');
    await fig.scrollIntoViewIfNeeded();
    await hydrated(fig.locator('.sim'));
    await setRange(fig.locator('input[type=range]').first(), 0);
    await expect(fig.locator('.sim-readout')).toContainText('θ₂ = 0°');
    await expect(fig.locator('.sim-tasks li').first()).toHaveClass(/done/);
    expect((await progress(page)).tasks['fig-3-1a:normal']).toBeTruthy();
  });

  test('light from glass into air bends away from the normal', async ({ page }) => {
    await freezeStepsFromLoad(page);
    await page.goto(LESSON);
    const fig = page.locator('#fig-3-1c');
    await fig.scrollIntoViewIfNeeded();
    await hydrated(fig.locator('.sim'));
    await fig.getByRole('button', { name: 'האור מלמטה' }).click();
    // top air, bottom glass, 35° from inside the glass: sin θ₂ = 1.5 sin 35° → 59.4°
    await expect(fig.locator('.sim-readout')).toContainText('θ₂ = 59.4°');
    await expect(fig.locator('.sim-tasks li').nth(1)).toHaveClass(/done/);
  });

  test('the rod disappears when the liquid matches it', async ({ page }) => {
    await freezeStepsFromLoad(page);
    await page.goto(LESSON);
    const fig = page.locator('#fig-3-1d');
    await fig.scrollIntoViewIfNeeded();
    await hydrated(fig.locator('.sim'));
    await setRange(fig.locator('input[type=range]').first(), 1.47);
    await expect(fig.locator('.sim-readout')).toContainText('0%');
    await expect(fig.locator('.sim-tasks li').first()).toHaveClass(/done/);
  });

  test('half the speed of light needs an index of 2', async ({ page }) => {
    await freezeStepsFromLoad(page);
    await page.goto(LESSON);
    const fig = page.locator('#fig-3-1b');
    await fig.scrollIntoViewIfNeeded();
    await hydrated(fig.locator('.sim'));
    await setRange(fig.locator('input[type=range]').nth(1), 2);
    await expect(fig.locator('.sim-readout')).toContainText('c / v = 2');
    await expect(fig.locator('.sim-tasks li').nth(1)).toHaveClass(/done/);
  });
});

test('a prediction stays committed, and a confident wrong answer records its misconception', async ({ page }) => {
  await page.goto(LESSON);
  const predict = page.locator('[data-predict-id="pred-3-1"]');
  await predict.scrollIntoViewIfNeeded();
  await hydrated(predict);
  await predict.locator('label.q-choice').nth(0).click();
  await predict.getByRole('button', { name: 'זה החיזוי שלי' }).click();
  await page.reload();
  await expect(page.locator('[data-predict-id="pred-3-1"]')).toHaveClass(/is-open/);

  const card = page.locator('[data-qid="Q-3.1-three-rays"]');
  await card.scrollIntoViewIfNeeded();
  await hydrated(card);
  await card.locator('label.q-choice').filter({ hasText: 'כי הזכוכית שקופה' }).click();
  await card.locator('button.primary').first().click();
  await expect(card).toHaveClass(/is-wrong/);
  const saved = await progress(page);
  expect(saved.attempts.at(-1)).toMatchObject({ confident: true, misconception: 'MC-transparent-no-reflection' });
});
