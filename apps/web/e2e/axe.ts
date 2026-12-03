import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { expect, type Page } from '@playwright/test';
import type * as AxeCore from 'axe-core';

const require = createRequire(import.meta.url);

/**
 * axe-core's script for the browser, from the release in the lockfile (#308). It is evaluated
 * through the DevTools Protocol rather than added as a `<script>`, which the page's content
 * security policy refuses, as it should (#314).
 */
const AXE_SCRIPT = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

/** The WCAG levels the game answers to: A and AA of 2.0, 2.1 and 2.2. */
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Checks the page with axe in the browser once its animations have settled, so color contrast and
 * focus are checked on the real layout rather than jsdom's. A violation fails with its rule and the
 * elements it found, under the name of the screen.
 */
export async function expectAccessible(page: Page, screen: string): Promise<void> {
  // A screen or a dialog fades in (#160): checked halfway, its text would be half as contrasted.
  // The animations that end are waited for; those that repeat for ever, such as a blink, are not.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== 'running' ||
          animation.effect?.getTiming().iterations === Number.POSITIVE_INFINITY,
      ),
  );
  if (!(await page.evaluate(() => 'axe' in window))) {
    await page.evaluate(AXE_SCRIPT);
  }
  const violations = await page.evaluate(async (tags) => {
    // The script above defines `axe` on the window, typed by axe-core's own declarations.
    const { axe } = window as unknown as { axe: typeof AxeCore };
    const result = await axe.run(document, { runOnly: { type: 'tag', values: tags } });
    return result.violations.map(
      ({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`,
    );
  }, WCAG);
  expect(violations, screen).toEqual([]);
}
