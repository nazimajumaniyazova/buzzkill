import { afterEach, beforeEach, expect } from 'vitest';
import { page } from 'vitest/browser';

/**
 * Visual regression (ADR-0020, #331): after a story renders and its play function has run, the
 * viewport is compared with the reference picture of that story in the theme it ran in. The instance
 * picks the theme through `prefers-color-scheme`, which the preview follows.
 */

// Storybook's padded layout, which the Vitest plugin does not apply: without it a focus ring at
// the page's edge falls outside the picture.
beforeEach(() => {
  document.body.style.padding = '1rem';
});

afterEach(async () => {
  const theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day';
  await expect(page).toMatchScreenshot(theme);
});
