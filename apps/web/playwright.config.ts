import { env } from 'node:process';

import { defineConfig, devices } from '@playwright/test';

import { FAKE_BACKEND_URL } from './e2e/fake-backend';

const PORT = 4173;
/** The build with a backend (#329), whose requests the fake of `e2e/fake-backend.ts` answers. */
const BACKEND_PORT = 4174;
/** Its own directory, inside `node_modules` like Vite's cache: `dist` belongs to the other build. */
const BACKEND_OUT = 'node_modules/.e2e-backend';
const inCi = env['CI'] !== undefined;
const backendURL = `http://localhost:${String(BACKEND_PORT)}`;
/** Safari on a Mac, drawn at one pixel per CSS pixel: see the projects. */
const desktopSafari = { ...devices['Desktop Safari'], deviceScaleFactor: 1 };

/**
 * End-to-end tests of the built app (#153), run with `pnpm test:e2e`. The web server builds the
 * app and serves it with `vite preview`, as players get it: the bundle, the atlases and the
 * budgets, not the dev server.
 *
 * The tests run in Chromium and in WebKit, Safari's engine (#346). Chromium plays on a Pixel 7,
 * with a touch screen whose primary pointer is coarse, and on a desktop with a mouse. WebKit plays
 * on a desktop and on an iPhone 15. The touch gestures that hold, drag or use two fingers go
 * through the Chrome DevTools Protocol, which is Chromium's alone, so the iPhone runs the other
 * touch tests and those skip.
 *
 * The desktop Safari of Playwright's devices has a pixel ratio of 2, at which headless WebKit
 * draws a run in software at about 11 frames a second on Windows. The game then slows its time
 * rather than skip ticks, and a run that ends in 25 s takes minutes. The project keeps a ratio of
 * 1, at which it draws 66; the pixel ratio itself is tested in Chromium.
 *
 * Two more projects run the tests of the backend's way, tagged `@backend`, against a second build
 * that has a backend's address and key (#329), in each engine; each test answers its requests
 * itself. A run recorded in either is played again in Node.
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
    { name: 'iPhone 15', use: { ...devices['iPhone 15'] }, grep: /@touch/ },
    { name: 'Desktop Safari', use: desktopSafari, grep: /@mouse/ },
    {
      name: 'Backend',
      use: { ...devices['Desktop Chrome'], baseURL: backendURL },
      grep: /@backend/,
    },
    {
      name: 'Backend Safari',
      use: { ...desktopSafari, baseURL: backendURL },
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
      url: backendURL,
      reuseExistingServer: !inCi,
      timeout: 180_000,
      env: {
        VITE_SUPABASE_URL: FAKE_BACKEND_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e',
      },
    },
  ],
});
