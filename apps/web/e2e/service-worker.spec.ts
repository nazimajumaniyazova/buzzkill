import { mkdir, readFile, rmdir, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { expect, type Page, test } from '@playwright/test';

/**
 * The service worker of the build (ADR-0022, #335): the game plays offline after one visit, and a
 * new version waits for the player in the menu, never in a run. Every other test blocks service
 * workers, whose answers Playwright's routes cannot see.
 */

/** The worker the preview serves, which the test of the update changes and puts back. */
const WORKER = fileURLToPath(new URL('../dist/sw.js', import.meta.url));

/**
 * Held while a test changes the worker. Each desktop engine runs that test in its own worker
 * process, and both change the one file the preview serves: without the lock, one reads the other's
 * change as the original and puts it back (#346). Creating a directory either succeeds or fails at
 * once, so it is the lock; the next build empties `dist` with it.
 */
const WORKER_LOCK = fileURLToPath(new URL('../dist/sw.lock', import.meta.url));

/** Runs `work` while no other test changes the worker. */
async function withWorkerLocked(work: () => Promise<void>): Promise<void> {
  for (;;) {
    try {
      await mkdir(WORKER_LOCK);
      break;
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
        throw error;
      }
      await delay(100);
    }
  }
  try {
    await work();
  } finally {
    await rmdir(WORKER_LOCK);
  }
}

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
    await withWorkerLocked(async () => {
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
    });
    expect(errors).toEqual([]);
  });

  // Lighthouse 12 no longer audits installability, and Chromium's own list of installability
  // errors comes back empty in a headless browser even for a page without a manifest. So the test
  // checks Chrome's criteria one by one: the manifest the page links, parsed without an error,
  // with a name, a start address, an app's display and icons of 192 and 512 pixels, on a page that
  // a service worker controls. The manifest is read through the Chrome DevTools Protocol, and these
  // are Chrome's criteria: Safari adds any page to the Home Screen, so WebKit skips the test.
  test('can be installed', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', "Chrome's criteria, read through its DevTools Protocol");
    await page.goto('/');
    await installWorker(page);
    const session = await page.context().newCDPSession(page);

    const { url, errors, data } = await session.send('Page.getAppManifest');

    expect(url).toMatch(/\/manifest\.webmanifest$/);
    expect(errors).toEqual([]);
    // The manifest is the file of #334 in `public`; the assertions below check what it holds.
    const manifest = JSON.parse(data ?? '{}') as {
      readonly name?: string;
      readonly start_url?: string;
      readonly display?: string;
      readonly icons?: readonly { readonly sizes?: string }[];
    };
    expect(manifest.name).toBe('Buzzkill');
    expect(manifest.start_url).toBe('/');
    expect(['fullscreen', 'standalone', 'minimal-ui']).toContain(manifest.display);
    const sizes = (manifest.icons ?? []).map((icon) => icon.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
  });
});
