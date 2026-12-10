import { expect, test } from '@playwright/test';

/**
 * The paints of the start page (#291), in the built app: Chromium reports its First Contentful
 * Paint and its Largest Contentful Paint while the screen fades in, as it does with reduced motion.
 * A paint at zero opacity is no content to Chromium, so a fade from nothing hid both.
 */
test.describe('the paints of the start page', { tag: '@mouse' }, () => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`reports its contentful paints, motion ${reducedMotion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1, name: 'Buzzkill' })).toBeVisible();

      // The entries arrive once the frame is presented, which a cold headless browser on Windows
      // does up to about 1.5 s after the first frame (#347): the test waits for both, up to 5 s.
      const paints = await page.evaluate(
        () =>
          new Promise<string[]>((resolve) => {
            const names = new Set<string>();
            const settle = (): void => {
              if (names.has('first-contentful-paint') && names.has('largest-contentful-paint')) {
                resolve([...names]);
              }
            };
            const observe = (type: string): void => {
              new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                  names.add(entry.entryType === 'paint' ? entry.name : entry.entryType);
                }
                settle();
              }).observe({ type, buffered: true });
            };
            observe('paint');
            observe('largest-contentful-paint');
            setTimeout(() => {
              resolve([...names]);
            }, 5000);
          }),
      );

      expect(paints).toContain('first-contentful-paint');
      expect(paints).toContain('largest-contentful-paint');
    });
  }
});
