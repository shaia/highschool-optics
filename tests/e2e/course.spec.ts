import { test, expect } from '@playwright/test';

test('planned lessons have practice, test reports and working review links', async ({page})=>{
  await page.goto('/');
  await expect(page.locator('.lessons li')).toHaveCount(52);
  await expect(page.locator('.lessons .written')).toHaveCount(6);
  await page.goto('/test/ch8/');
  await page.locator('.test-intro .primary').click();
  await expect(page.locator('.test-q')).toHaveCount(18);
  await page.locator('.test-run .primary').first().click();
  await expect(page.locator('[data-phase="report"]')).toBeVisible();
  const link=page.locator('a[href*="practice/ch8/#pl-8-1"]').first();
  await link.click();
  await expect(page.locator('#pl-8-1')).toBeInViewport();
});

test('prediction and confident wrong answer persist independently',async ({page})=>{
  await page.goto('/lessons/3-3/');
  await page.locator('.predict input').first().check();
  await page.locator('.predict-actions button').click();
  await page.reload();
  await expect(page.locator('.predict input').first()).toBeDisabled();
  const card=page.locator('[data-qid="Q-3.3-1"]');
  await card.scrollIntoViewIfNeeded();
  await card.locator('label').filter({hasText:'כן'}).click();
  await card.locator('button.primary').first().click();
  await expect(card).toHaveClass(/is-wrong/);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('highschool-optics:v1')!));
  expect(saved.attempts.at(-1)).toMatchObject({confident:true,misconception:'MC-3-3'});
});

test('critical angle control and return to transmission',async ({page})=>{
  await page.goto('/lessons/3-5/');
  const lab=page.locator('.optical-lab');
  await lab.scrollIntoViewIfNeeded();
  await lab.getByText('איפוס').click();
  await lab.getByRole('button',{name:/זווית גבול/}).click();
  await expect(lab.locator('output')).toContainText('90°');
  await lab.locator('input').first().fill('52');
  await expect(lab.locator('output')).toContainText('החזרה פנימית מלאה');
  await lab.getByText('החלפת תווכים').click();
  await expect(lab.locator('output')).toContainText('זווית שבירה');
});

test('workbook and mastery sections',async ({page})=>{
  await page.goto('/workbook/3-3/');
  await expect(page.locator('.wb-answer')).toHaveCount(12);
  await page.goto('/me/');
  await expect(page.locator('.mastery-lesson')).toHaveCount(52);
  await expect(page.locator('.passport-slot')).toHaveCount(6);
});
