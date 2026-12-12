import { fileURLToPath } from 'node:url';

import { gameVersion } from '@buzzkill/config/game-version';
import { parseReplay, simulate } from '@buzzkill/game';
import { expect, test } from '@playwright/test';

import { FakeBackend } from './fake-backend';

const REPOSITORY = fileURLToPath(new URL('../../..', import.meta.url));

/**
 * The way of a record (#329), in the build with a backend, whose every request a fake answers: a
 * run is played to its end, sent as an anonymous player, shown on the board, named with a
 * nickname, and watched again from the board. The hero never moves but shoots, so the run scores
 * before it is lost, within a minute of game time.
 */
test.describe('the way of a record', { tag: '@backend' }, () => {
  test('sends a finished run, shows it on the board with a nickname, and plays its replay to the same score', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const backend = new FakeBackend();
    await backend.attach(page);

    await page.goto('/?seed=7');
    await page.getByRole('button', { name: 'Play' }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByRole('application', { name: 'Buzzkill game screen' })).toBeFocused();
    // A shot for each press of the trigger, four a second, until the run is lost.
    const over = page.getByRole('dialog', { name: 'Game over' });
    await expect
      .poll(
        async () => {
          await page.keyboard.press('Space');
          return over.isVisible();
        },
        { timeout: 120_000, intervals: [250] },
      )
      .toBe(true);
    const score = ((await over.getByText(/^Score: /).textContent()) ?? '').replace('Score: ', '');
    // A score of 0 would match any replay that hits nothing.
    expect(Number(score.replaceAll(/\D/g, ''))).toBeGreaterThan(0);

    // The run goes to the server once it ends, with the token of the anonymous player.
    await expect.poll(() => backend.runs.length, { timeout: 30_000 }).toBe(1);
    const [submission] = backend.submissions;
    expect(submission?.token).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    // The test reads the body to check it; `parseReplay` checks the replay itself.
    const sent = JSON.parse(submission?.body ?? '{}') as {
      replay: unknown;
      claimed: { score: number };
    };
    const parsed = parseReplay(sent.replay);
    if (!parsed.ok) {
      throw new Error(parsed.error);
    }
    // The replay is of the version this checkout plays, and plays to the score the dialog shows.
    expect(parsed.replay.gameVersion).toBe(gameVersion(REPOSITORY));
    const played = simulate(parsed.replay, { maxTicks: 1_000_000 });
    expect(played.status).toBe('lost');
    expect(String(played.score)).toBe(score.replaceAll(/\D/g, ''));
    expect(sent.claimed.score).toBe(played.score);

    await over.getByRole('button', { name: 'Back to menu' }).click();
    await page.getByRole('button', { name: 'Boards' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Boards' })).toBeVisible();
    const board = page.getByRole('table', { name: 'Top 10, Normal' });
    const row = board.getByRole('row', { name: /A player without a nickname \(you\)/ });
    await expect(row).toBeVisible();
    await expect(row.getByRole('cell').nth(2)).toHaveText(score);

    await page.getByRole('button', { name: 'Pick a nickname' }).click();
    const dialog = page.getByRole('dialog', { name: 'Your nickname' });
    await dialog.getByRole('textbox', { name: 'Nickname' }).fill('Swatter');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    expect(backend.profiles.get(backend.runs[0]?.user_id ?? '')).toBe('Swatter');
    await expect(board.getByRole('row', { name: /Swatter \(you\)/ })).toBeVisible();

    await board.getByRole('button', { name: 'Watch the run of Swatter (you)' }).click();
    const replay = page.getByRole('main', { name: 'Replay' });
    await expect(replay).toBeVisible();
    await replay.getByRole('radio', { name: '4×' }).check();
    await expect(replay.getByText('The replay is over.')).toBeVisible({ timeout: 60_000 });
    await expect(
      replay.getByRole('region', { name: 'Game status' }).getByRole('definition').first(),
    ).toHaveText(score);

    expect(errors).toEqual([]);
  });
});
