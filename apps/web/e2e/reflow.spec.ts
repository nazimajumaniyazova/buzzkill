import { expect, type Page, test } from '@playwright/test';

/**
 * The shell at 320 CSS pixels wide (WCAG 1.4.10) and at 200% zoom of a 1280 × 720 window, which is
 * 640 × 360 CSS pixels (WCAG 1.4.4), in the built app (#311). Nothing scrolls sideways, and no key
 * cap breaks over two lines. The run is a canvas that fits the window, and stays out of it.
 */

/** Whether the page is wider than the window, so it scrolls sideways. */
const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

/** The key caps taller than a line of their text: a cap broken over two lines. */
const brokenCaps = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('kbd'))
      .filter(
        (cap) =>
          cap.getBoundingClientRect().height > 1.5 * parseFloat(getComputedStyle(cap).lineHeight),
      )
      .map((cap) => cap.textContent),
  );

for (const [name, width, height] of [
  ['320 pixels wide', 320, 640],
  ['200% zoom', 640, 360],
] as const) {
  test.describe(`at ${name}`, { tag: '@mouse' }, () => {
    test.use({ viewport: { width, height } });

    test('scrolls only up and down, and keeps every key cap whole', async ({ page }) => {
      await page.goto('/');
      expect(await scrollsSideways(page), 'menu').toBe(false);

      await page.getByRole('button', { name: 'Help' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();
      expect(await scrollsSideways(page), 'help').toBe(false);
      expect(await brokenCaps(page), 'help').toEqual([]);
      await page.getByRole('button', { name: 'Back' }).click();

      await page.getByRole('button', { name: 'Settings' }).click();
      for (const tab of ['Sound', 'Display', 'Gameplay', 'Effects', 'Controls']) {
        await page.getByRole('tab', { name: tab }).click();
        expect(await scrollsSideways(page), `settings, ${tab}`).toBe(false);
      }
      expect(await brokenCaps(page), 'settings, Controls').toEqual([]);
      await page.getByRole('button', { name: 'Back' }).click();

      await page.getByRole('button', { name: 'Play' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Choose your hero' })).toBeVisible();
      expect(await scrollsSideways(page), 'hero select').toBe(false);
    });
  });
}
