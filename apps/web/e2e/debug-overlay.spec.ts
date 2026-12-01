import { expect, test } from '@playwright/test';

/**
 * The debug overlay (#278), in the built app: at `?debug=1` a run shows its frame numbers, and its
 * chunk downloads only then.
 */
test.describe('the debug overlay', { tag: '@mouse' }, () => {
  test('shows the frame numbers of a run at ?debug=1', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const chunks: string[] = [];
    page.on('request', (request) => chunks.push(request.url()));

    await page.goto('/?seed=7&debug=1');
    await page.getByRole('button', { name: 'Play' }).click();
    await page.getByRole('button', { name: 'Start' }).click();

    await expect(page.getByText(/^\d+ FPS, \d+ dropped/)).toBeVisible();
    await expect(page.getByText(/entities \d+ of \d+/)).toBeVisible();
    expect(chunks.some((url) => /\/debug-overlay-[\w-]+\.js$/.test(url))).toBe(true);
    expect(errors).toEqual([]);
  });

  test('downloads nothing of it without the parameter', async ({ page }) => {
    const chunks: string[] = [];
    page.on('request', (request) => chunks.push(request.url()));

    await page.goto('/?seed=7');
    await page.getByRole('button', { name: 'Play' }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByRole('region', { name: 'Game status' })).toBeVisible();

    await expect(page.getByText(/FPS/)).toBeHidden();
    expect(chunks.some((url) => url.includes('debug-overlay'))).toBe(false);
  });
});
