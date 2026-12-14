import {test,expect} from '@playwright/test';

for(let i=1;i<=6;i++){
  test('3.'+i+' guided investigation and independent problem', async ({page})=>{
    await page.goto('/lessons/3-'+i+'/');
    await expect(page.locator('.spread')).toHaveCount(3);
    await expect(page.locator('.block-example details')).toHaveCount(6);
    const task=page.locator('.bagrut');
    await expect(task.locator('.b-part')).toHaveCount(4);
    const bench=page.locator('.bench:not(.measurements)');
    const slider=bench.locator('input').first();
    await bench.scrollIntoViewIfNeeded();
    const min=await slider.getAttribute('min');
    const max=await slider.getAttribute('max');
    await slider.fill(min!);
    const text=await bench.locator('output').innerText();
    await slider.fill(max!);
    await expect(bench.locator('output')).not.toHaveText(text);
    const graph=page.locator('.measurements');
    const control=graph.locator('input');
    const save=graph.getByText('שמירת נקודה');
    await graph.scrollIntoViewIfNeeded();
    for(const attr of ['min','max']){
      await control.fill((await control.getAttribute(attr))!);
      await save.click();
      await expect(save).toBeDisabled();
    }
    await expect(graph.locator('tbody tr')).toHaveCount(2);
    await expect(graph.locator('output')).toContainText('שיפוע');
    const old=await graph.locator('thead').innerText();
    await graph.getByText('החלפת צירים').click();
    await expect(graph.locator('thead')).not.toHaveText(old);
    await graph.getByText('ניקוי הגרף').click();
    await expect(graph.locator('table')).toHaveCount(0);
    await expect(page.locator('.katex-error')).toHaveCount(0);
  });
}
