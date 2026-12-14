import { expect, type Locator, type Page } from '@playwright/test';

export const progress = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('highschool-optics:v2') ?? 'null'));

/** Count of inked pixels (sampled) on a canvas: zero means the figure drew nothing. */
export const inked = (c: Locator) =>
  c.evaluate((el: HTMLCanvasElement) => {
    const d = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data;
    let n = 0;
    for (let k = 3; k < d.length; k += 4 * 7) if (d[k] > 0) n++;
    return n;
  });

/** Wait until the island around `el` has hydrated (Astro then drops its `ssr` attribute). */
export const hydrated = (el: Locator) => expect(el.locator('xpath=ancestor-or-self::astro-island[1]')).not.toHaveAttribute('ssr');

/**
 * Stop text steps from driving the figures: scrolling a figure into view can bring a step to mid-screen,
 * and the step then resets the figure mid-test (by design: it is scrollytelling).
 */
export const freezeSteps = (page: Page) =>
  page.evaluate(() => {
    const dispatch = window.dispatchEvent.bind(window);
    window.dispatchEvent = (e: Event) => (e.type === 'highschool-optics:step' ? true : dispatch(e));
    // steps.ts also keeps the latest step per figure and replays it to a figure that hydrates later
    Object.defineProperty(window, '__opticsSteps', { configurable: true, get: () => ({}), set: () => {} });
  });

/** Set a range input the way a user drag does: value, then an input event. */
export const setRange = (input: Locator, value: number) =>
  input.evaluate((el: HTMLInputElement, v: number) => {
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);

/** freezeSteps from the first script on: every figure keeps the props it was written with. Call before goto. */
export const freezeStepsFromLoad = (page: Page) =>
  page.addInitScript(() => {
    const dispatch = window.dispatchEvent.bind(window);
    window.dispatchEvent = (e: Event) => (e.type === 'highschool-optics:step' ? true : dispatch(e));
    // steps.ts also keeps the latest step per figure and replays it to a figure that hydrates later
    Object.defineProperty(window, '__opticsSteps', { configurable: true, get: () => ({}), set: () => {} });
  });
