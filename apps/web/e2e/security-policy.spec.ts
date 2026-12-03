import { expect, type Page, test } from '@playwright/test';

/**
 * The content security policy of the built app (ADR-0019, #314). Everything comes from the app's
 * own origin, and a build without a backend or analytics connects only to it: a run needs nothing
 * else. No inline script runs.
 */

/** The policy of a build without a backend or analytics. */
const POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; " +
  "font-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; " +
  "form-action 'none'; connect-src 'self'";

/** Collects the policy's refusals from the first script of the page on, as "directive URL". */
async function violationsOf(page: Page): Promise<string[]> {
  const violations: string[] = [];
  await page.exposeFunction('reportViolation', (violation: string) => {
    violations.push(violation);
  });
  await page.addInitScript(
    "document.addEventListener('securitypolicyviolation', (event) => " +
      "window.reportViolation(event.effectiveDirective + ' ' + event.blockedURI));",
  );
  return violations;
}

test.describe('the content security policy', { tag: '@mouse' }, () => {
  test('lets a run load everything it needs from the app, and nothing from elsewhere', async ({
    page,
    baseURL,
  }) => {
    const violations = await violationsOf(page);
    // Should the policy be missing, the probe below still never leaves the machine.
    const origin = new URL(baseURL ?? '').origin;
    await page.context().route(
      (url) => url.origin !== origin,
      (route) => route.abort('internetdisconnected'),
    );
    await page.goto('/');

    await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
      'content',
      POLICY,
    );

    await page.getByRole('button', { name: 'Play' }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByRole('region', { name: 'Game status' })).toBeVisible();
    expect(violations).toEqual([]);

    const probe = await page.evaluate(() =>
      fetch('https://analytics.invalid/api/send').then(
        () => 'sent',
        () => 'refused',
      ),
    );
    expect(probe).toBe('refused');
    await expect.poll(() => violations).toEqual(['connect-src https://analytics.invalid/api/send']);
  });

  test('runs no script written into the page', async ({ page }) => {
    const violations = await violationsOf(page);
    await page.goto('/');

    const ran = await page.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = "document.body.dataset['injected'] = 'yes';";
      document.head.append(script);
      return document.body.dataset['injected'] === 'yes';
    });

    expect(ran).toBe(false);
    await expect.poll(() => violations).toEqual(['script-src-elem inline']);
  });
});
