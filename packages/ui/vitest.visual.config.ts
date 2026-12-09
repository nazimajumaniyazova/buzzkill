import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

/**
 * One picture per story and theme, such as `Primary-day-linux.png`, in a folder per story file.
 * Vitest's default name leaves out the story, so two stories of a file would share their failed
 * pictures.
 */
function pictureName(data: { testName: string; arg: string; platform: string; ext: string }) {
  return `${data.testName}-${data.arg}-${data.platform}${data.ext}`;
}

/**
 * Visual regression of the stories (ADR-0020, #331): every story runs as in
 * `vitest.storybook.config.ts`, then `.storybook/visual.ts` compares the viewport with the
 * story's reference picture, once in the day theme and once in the night one.
 *
 * Pixels depend on the platform, so the references are taken on CI's Linux and compared there
 * (`pnpm test:visual`). On Windows or macOS a run writes pictures of its own, which git ignores;
 * CONTRIBUTING.md says how a pull request gets new references.
 */
export default defineConfig({
  plugins: [
    storybookTest({
      configDir: fileURLToPath(new URL('./.storybook', import.meta.url)),
      storybookScript: 'pnpm storybook',
    }),
  ],
  test: {
    name: 'visual',
    setupFiles: ['./.storybook/visual.ts'],
    // The Storybook plugin turns off writing through the browser's API unless asked, and
    // writing is how a reference or a failed picture reaches the disk. The API listens on
    // localhost only.
    api: { allowWrite: true },
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      // Reduced motion: the motion tokens shorten every transition to nothing, so a picture never
      // catches a control halfway.
      instances: [
        {
          browser: 'chromium',
          name: 'day',
          provider: playwright({
            contextOptions: { colorScheme: 'light', reducedMotion: 'reduce' },
          }),
        },
        {
          browser: 'chromium',
          name: 'night',
          provider: playwright({
            contextOptions: { colorScheme: 'dark', reducedMotion: 'reduce' },
          }),
        },
      ],
      expect: {
        toMatchScreenshot: {
          resolveScreenshotPath: (data) =>
            resolve(
              data.root,
              data.testFileDirectory,
              data.screenshotDirectory,
              data.testFileName,
              pictureName(data),
            ),
          // The actual picture and the diff of a failure, which CI uploads.
          resolveDiffPath: (data) =>
            resolve(
              data.root,
              data.attachmentsDir,
              data.testFileDirectory,
              data.testFileName,
              pictureName(data),
            ),
        },
      },
    },
  },
});
