import { expect, test } from '@playwright/test';

import { expectAccessible } from './axe';

/**
 * Every screen of the built app that a player reaches without a backend, checked with axe in both
 * themes (#308). The screen between levels, the victory and the error screen are checked in jsdom
 * (their unit tests): reaching them here would take a whole level, the whole campaign or a crash.
 * So are the boards, which the menu offers only with a backend.
 */
for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`every screen, ${colorScheme}`, { tag: '@mouse' }, () => {
    test.use({ colorScheme });

    test('the menu and the screens it opens', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1, name: 'Buzzkill' })).toBeVisible();
      await expectAccessible(page, 'menu');

      for (const name of ['Help', 'Achievements']) {
        await page.getByRole('button', { name }).click();
        await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
        await expectAccessible(page, name);
        await page.getByRole('button', { name: 'Back' }).click();
      }

      await page.getByRole('button', { name: 'Settings' }).click();
      for (const tab of ['Sound', 'Display', 'Gameplay', 'Effects', 'Controls']) {
        await page.getByRole('tab', { name: tab }).click();
        await expectAccessible(page, `settings, ${tab}`);
      }
    });

    test('a run: the hero, the HUD, the pause, the end and its replay', async ({ page }) => {
      test.setTimeout(180_000);
      await page.goto('/?seed=7');
      await page.getByRole('button', { name: 'Play' }).click();
      await expectAccessible(page, 'hero select');
      await page.getByRole('button', { name: 'Start' }).click();

      await expect(page.getByRole('region', { name: 'Game status' })).toBeVisible();
      await expectAccessible(page, 'run');
      await page.keyboard.press('Escape');
      const paused = page.getByRole('dialog', { name: 'Paused' });
      await expect(paused).toBeVisible();
      await expectAccessible(page, 'pause');
      await page.keyboard.press('Escape');
      await expect(paused).toBeHidden();

      // The hero never moves, so the run is lost in about 25 seconds of game time.
      const over = page.getByRole('dialog', { name: 'Game over' });
      await expect(over).toBeVisible({ timeout: 120_000 });
      await expectAccessible(page, 'game over');
      await over.getByRole('button', { name: 'Watch the replay' }).click();
      await expect(page.getByRole('main', { name: 'Replay' })).toBeVisible();
      await expectAccessible(page, 'replay');
    });

    test('the link of a stored run, without a backend to load it', async ({ page }) => {
      await page.goto('/replay/11111111-1111-4111-8111-111111111111');
      await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
      await expectAccessible(page, 'stored replay');
    });
  });
}
