import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { expect, type Page, test } from '@playwright/test';

/**
 * The service worker of the build (ADR-0022, #335): the game plays offline after one visit, and a
 * new version waits for the player in the menu, never in a run. Every other test blocks service
 * workers, whose answers Playwright's routes cannot see.
 */

/** The worker the preview serves, which the test of the update changes and puts back. */
const WORKER = fileURLToPath(new URL('../dist/sw.js', import.meta.url));

/** Collects the errors of the page from now on: none may escape, offline or not. */
function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** Waits until a worker is active, then reloads: the page it controls is the next one. */
async function installWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}

async function startRun(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Play' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('region', { name: 'Game status' })).toBeVisible();
}

test.use({ serviceWorkers: 'allow' });

test.describe('the game from its service worker', { tag: '@mouse' }, () => {
  test('starts and plays offline after one visit, with the music it kept', async ({
    page,
    context,
  }) => {
    const errors = errorsOf(page);
    await page.goto('/');
    await installWorker(page);
    // The first run online keeps the whole track that the browser plays.
    await startRun(page);
    await expect
      .poll(() => page.evaluate(async () => (await (await caches.open('music')).keys()).length))
      .toBe(1);

    await context.setOffline(true);
    await page.reload();
    await startRun(page);

    // The <audio> element asks for byte ranges, which the cached track answers.
    const status = await page.evaluate(async () => {
      const [track] = await (await caches.open('music')).keys();
      const answer = await fetch(track?.url ?? '', { headers: { Range: 'bytes=0-99' } });
      return answer.status;
    });
    expect(status).toBe(206);
    // No error screen; the empty alert region of the notifications is always in the page.
    await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('offers a new version in the menu, never in a run, and takes it when asked', async ({
    page,
  }) => {
    const errors = errorsOf(page);
    await page.goto('/');
    await installWorker(page);
    const worker = await readFile(WORKER, 'utf8');
    try {
      // A new build: the browser compares the worker's bytes at each load.
      await writeFile(WORKER, `${worker}\n// The next version.\n`);
      await page.reload();
      const notice = page
        .getByRole('status')
        .filter({ hasText: 'A new version of the game is ready.' });
      await expect(notice).toBeVisible();

      // A run plays on the version it started with, and nothing in it mentions the update.
      await startRun(page);
      await expect(notice).toHaveCount(0);
      await page.keyboard.press('Escape');
      await page
        .getByRole('dialog', { name: 'Paused' })
        .getByRole('button', { name: 'Quit to menu' })
        .click();
      await expect(notice).toBeVisible();

      // The new version takes over and loads the page again, with nothing left waiting.
      const reloaded = page.waitForEvent('load');
      await page.getByRole('button', { name: 'Update now' }).click();
      await reloaded;
      await expect(notice).toHaveCount(0);
      await expect
        .poll(() =>
          page.evaluate(async () => {
            const registration = await navigator.serviceWorker.getRegistration();
            return registration?.waiting === null && registration.active !== null;
          }),
        )
        .toBe(true);
      await expect(page.getByRole('heading', { level: 1, name: 'Buzzkill' })).toBeVisible();
    } finally {
      await writeFile(WORKER, worker);
    }
    expect(errors).toEqual([]);
  });
});
