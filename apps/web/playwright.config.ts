import { env } from 'node:process';

import { defineConfig, devices } from '@playwright/test';

import { FAKE_BACKEND_URL } from './e2e/fake-backend';

const PORT = 4173;
/** The build with a backend (#329), whose requests the fake of `e2e/fake-backend.ts` answers. */
const BACKEND_PORT = 4174;
/** Its own directory, inside `node_modules` like Vite's cache: `dist` belongs to the other build. */
const BACKEND_OUT = 'node_modules/.e2e-backend';
const inCi = env['CI'] !== undefined;

/**
 * End-to-end tests of the built app (#153), run with `pnpm test:e2e`. The web server builds the
 * app and serves it with `vite preview`, as players get it: the bundle, the atlases and the
 * budgets, not the dev server.
 *
 * Both projects are Chromium, the one browser CI already installs for the Storybook tests: a Pixel
 * 7, with a touch screen whose primary pointer is coarse, and a desktop with a mouse. The touch
 * gestures go through the Chrome DevTools Protocol, which is Chromium's alone; WebKit and the
 * iPhone are for the end-to-end stage of the plan.
 *
 * A third project runs the tests of the backend's way, tagged `@backend`, against a second build
 * that has a backend's address and key (#329); each test answers its requests itself.
 */
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: inCi,
  retries: inCi ? 2 : 0,
  reporter: inCi ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    trace: 'on-first-retry',
    // A service worker answers before Playwright's routes see a request (ADR-0022): only the tests
    // of the worker itself let it in.
    serviceWorkers: 'block',
  },
  // Each project runs the tests tagged for its pointer.
  projects: [
    { name: 'Pixel 7', use: { ...devices['Pixel 7'] }, grep: /@touch/ },
    { name: 'Desktop Chrome', use: { ...devices['Desktop Chrome'] }, grep: /@mouse/ },
    {
      name: 'Backend',
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${String(BACKEND_PORT)}` },
      grep: /@backend/,
    },
  ],
  webServer: [
    {
      command: `pnpm build && pnpm preview --port ${String(PORT)} --strictPort`,
      url: `http://localhost:${String(PORT)}`,
      reuseExistingServer: !inCi,
      timeout: 180_000,
    },
    {
      command: `pnpm build --outDir ${BACKEND_OUT} && pnpm preview --outDir ${BACKEND_OUT} --port ${String(BACKEND_PORT)} --strictPort`,
      url: `http://localhost:${String(BACKEND_PORT)}`,
      reuseExistingServer: !inCi,
      timeout: 180_000,
      env: {
        VITE_SUPABASE_URL: FAKE_BACKEND_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e',
      },
    },
  ],
});
