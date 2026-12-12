import { expect, type Locator, type Page, test } from '@playwright/test';

/**
 * The whole game from the keyboard alone (#310), in the built app: every screen is reached with
 * Tab, Enter and Escape, and after each change of screen focus is on the new screen, its heading,
 * the game or a dialog, never on the page itself.
 */

/** Presses Tab until `target` has focus, as a keyboard user would, or fails after `most` presses. */
async function tabTo(page: Page, target: Locator, most = 15): Promise<void> {
  for (let press = 0; press < most; press += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** Where focus is: never the body once a screen has changed. */
async function expectFocusOnScreen(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName.toLowerCase()))
    .not.toBe('body');
}

test.describe('the keyboard alone', { tag: '@mouse' }, () => {
  test('goes through the menus, each screen starting at its heading', async ({ page }) => {
    await page.goto('/');

    for (const [button, title] of [
      ['Help', 'Help'],
      ['Achievements', 'Achievements'],
      ['Settings', 'Settings'],
    ] as const) {
      await tabTo(page, page.getByRole('button', { name: button }));
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('heading', { level: 1, name: 'Buzzkill' })).toBeFocused();
    }

    // The tabs of the settings change with the arrow keys, as a tab list does.
    await tabTo(page, page.getByRole('button', { name: 'Settings' }));
    await page.keyboard.press('Enter');
    await tabTo(page, page.getByRole('tab', { name: 'Sound' }));
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Display' })).toBeFocused();
    await expect(page.getByRole('tab', { name: 'Display' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('plays a run, pauses it, sees it end, watches its replay and goes back', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.goto('/?seed=7');

    await tabTo(page, page.getByRole('button', { name: 'Play' }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Choose your hero' })).toBeFocused();
    await tabTo(page, page.getByRole('button', { name: 'Start' }));
    await page.keyboard.press('Enter');

    // The run takes focus on the game itself, where the keys play it, as soon as it is in the page:
    // an application, so NVDA leaves browse mode by itself and the keys reach the game (#369). The
    // game reads the keys from the effect that starts it, which then shows its status, so a
    // player's first key goes to a game on screen (#351).
    const game = page.getByRole('application', { name: 'Buzzkill game screen' });
    await expect(game).toBeFocused();
    await expect(page.getByRole('region', { name: 'Game status' })).toBeVisible();
    await page.keyboard.press('Escape');
    const paused = page.getByRole('dialog', { name: 'Paused' });
    await expect(paused).toBeVisible();
    await expect(paused.getByRole('button', { name: 'Resume' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(paused).toBeHidden();
    // Back on the game, or a screen reader would read the page again instead of playing.
    await expect(game).toBeFocused();

    // The hero never moves, so the run is lost in about 25 seconds of game time.
    const over = page.getByRole('dialog', { name: 'Game over' });
    await expect(over).toBeVisible({ timeout: 120_000 });
    await expectFocusOnScreen(page);
    await tabTo(page, over.getByRole('button', { name: 'Watch the replay' }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main', { name: 'Replay' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(over).toBeVisible();
    await tabTo(page, over.getByRole('button', { name: 'Back to menu' }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Buzzkill' })).toBeFocused();
  });
});
