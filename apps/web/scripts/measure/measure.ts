/**
 * `pnpm measure`: the measurements of docs/performance.md (#279), the same way every time.
 *
 * The frames come from the production build in headless Chromium on the reference desktop and on
 * the throttled profile. The scene is pinned: the golden replay of the easy campaign (seed 11,
 * night, the female hero), which goes through all six levels and both queens, played at its own
 * pace through the link of a stored run. The build talks to a backend on the local stack's address
 * that only this script answers, with that replay. After a warm-up, the script records:
 *
 * - every frame's timestamp, for the frame rate and the dropped frames;
 * - a trace of the main thread, for the work of each animation frame and the garbage collections;
 * - a sampling heap profile, for the allocations and the functions that make them.
 *
 * The loading budgets come from the start page of the site players get, production by default, on
 * both profiles: the throttled one adds Lighthouse's slow 4G. LCP and CLS are those of the load;
 * INP is the slowest interaction of a click on Play.
 *
 * The frames are measured under a light trace of the main thread, then the allocations apart for
 * 20 s with a sampling heap profiler, since a profiler slows what it watches.
 *
 * It writes `docs/performance/<label>.json` and a chart of the frames per profile, and prints a
 * summary. `pnpm measure -- --label after-281 --site https://…` measures another state.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { join } from 'node:path';
import { argv, env, stderr, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

import { gameVersion } from '@buzzkill/config/game-version';
import { parseReplay, serializeReplay } from '@buzzkill/game';
import { type Browser, chromium } from '@playwright/test';
import { build, preview } from 'vite';

import { allocationsOf, chunksOf, frameChart, framesOf, spread, traceOf } from './analysis';
import { paceAnimationFrames, readVitals, recordFrames, takeWork } from './in-page';

const WEB = fileURLToPath(new URL('../..', import.meta.url));
const REPOSITORY = join(WEB, '../..');
const OUT = join(WEB, 'node_modules/.cache/measure');
const REPLAY = join(
  REPOSITORY,
  'packages/game/fixtures/replays/campaign-easy-night-female-11.json',
);

/** The local stack's address, which the build is given and which only this script answers. */
const BACKEND = 'http://127.0.0.1:54321';
const RUN_ID = '27900000-0000-4000-8000-000000000279';
const PORT = 4180;

/** The game runs this long before a measurement starts, and the measurement this long. */
const WARM_UP_MS = 10_000;
const MEASURE_MS = 60_000;
/** The allocations are sampled after the frames, for this long. */
const ALLOCATIONS_MS = 20_000;
const FRAME_BUDGET_MS = 8;
/** The display rate of the budgets, which the page's frames are paced to. */
const DISPLAY_HZ = 60;

/** The machines of docs/performance.md. The throttled one plays turned sideways. */
const PROFILES = [
  {
    name: 'desktop',
    title: 'Reference desktop',
    cpu: 1,
    frames: { width: 1280, height: 720 },
    page: { width: 1280, height: 720 },
    scale: 1,
    mobile: false,
  },
  {
    name: 'throttled',
    title: 'Throttled profile, CPU 4x',
    cpu: 4,
    frames: { width: 823, height: 412 },
    page: { width: 412, height: 823 },
    scale: 1.75,
    mobile: true,
  },
] as const;

type Profile = (typeof PROFILES)[number];

/** Lighthouse's slow 4G: 150 ms of latency, 1.6 Mbit/s down and 750 kbit/s up. */
const SLOW_4G = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};

const { values: options } = parseArgs({
  args: argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    label: { type: 'string', default: 'baseline' },
    site: { type: 'string', default: 'https://buzzkill-five.vercel.app' },
    // `software` stands in for a device whose browser cannot draw the canvas on its GPU (#281).
    renderer: { type: 'string', default: 'gpu' },
  },
});

/** The stored replay as the backend answers it: gzipped, as a bytea in hex. */
function storedReplay(version: string): string {
  const parsed = parseReplay(JSON.parse(readFileSync(REPLAY, 'utf8')));
  if (!parsed.ok) {
    throw new Error(`the golden replay does not parse: ${parsed.error}`);
  }
  const gzipped = gzipSync(serializeReplay({ ...parsed.replay, gameVersion: version }));
  return `\\x${gzipped.toString('hex')}`;
}

/** Builds the app for the measurement, with the backend only this script answers. */
async function buildApp(): Promise<void> {
  env['VITE_SUPABASE_URL'] = BACKEND;
  env['VITE_SUPABASE_PUBLISHABLE_KEY'] = 'sb_publishable_measure';
  await build({
    root: WEB,
    configFile: join(WEB, 'vite.config.ts'),
    logLevel: 'warn',
    build: { outDir: OUT, emptyOutDir: true },
  });
}

function measureChunks() {
  const assets = join(OUT, 'assets');
  return chunksOf(
    readdirSync(assets)
      .filter((file) => /\.(js|css)$/.test(file))
      .map((file) => ({
        file,
        gzip: gzipSync(readFileSync(join(assets, file)), { level: 9 }).length,
      })),
  );
}

/**
 * tsx compiles this script with esbuild's `keepNames`, which wraps every named function in a call
 * to `__name`; the functions sent to the page take the calls with them, so the page gets a
 * `__name` that does nothing.
 */
const KEEP_NAMES = 'globalThis.__name = (target) => target;';

/** A stored run of the backend's `runs`, as the build reads it. */
interface StoredRun {
  readonly game_version: string;
  readonly replay: string;
}

async function measureFrames(browser: Browser, url: string, profile: Profile, run: StoredRun) {
  const context = await browser.newContext({
    viewport: profile.frames,
    deviceScaleFactor: profile.scale,
    isMobile: profile.mobile,
    hasTouch: profile.mobile,
  });
  await context.addInitScript(KEEP_NAMES);
  await context.addInitScript(paceAnimationFrames, DISPLAY_HZ);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(`${BACKEND}/**`, (route) =>
    route.request().url().includes('/rest/v1/runs')
      ? route.fulfill({ json: [run] })
      : route.fulfill({ status: 404, json: {} }),
  );
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });

  await page.goto(`${url}replay/${RUN_ID}`);
  await page.getByRole('main', { name: 'Replay' }).waitFor({ timeout: 120_000 });
  await page.waitForTimeout(WARM_UP_MS);

  // The frames with a light trace of the main thread only: a profiler slows what it watches.
  await browser.startTracing(page, { categories: ['devtools.timeline'] });
  await page.evaluate(takeWork);
  const times = await page.evaluate(recordFrames, MEASURE_MS);
  const works = await page.evaluate(takeWork);
  // Chrome writes the trace; the summary reads only the names, threads and durations of its events.
  const trace = JSON.parse((await browser.stopTracing()).toString('utf8')) as Parameters<
    typeof traceOf
  >[0];

  // Then, apart, the allocations: sampled, the collected objects included.
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.startSampling', {
    samplingInterval: 16_384,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  await page.waitForTimeout(ALLOCATIONS_MS);
  const { profile: heap } = await cdp.send('HeapProfiler.stopSampling');
  const stillPlaying = await page.getByRole('button', { name: 'Pause' }).isVisible();
  await context.close();
  if (errors.length > 0 || !stillPlaying) {
    throw new Error(`the replay did not play through the measurement: ${errors.join('; ')}`);
  }
  return {
    frames: framesOf(times),
    works,
    trace: traceOf(trace),
    allocations: allocationsOf(heap, ALLOCATIONS_MS / 1000, 5),
  };
}

/**
 * LCP and CLS of loading the start page, and the INP of a click on Play. The screens fade in from
 * nothing, which Chrome does not count as a paint of content, so the load is measured once as
 * players see it and once with reduced motion, where they appear at once.
 */
async function measureLoad(browser: Browser, site: string, profile: Profile) {
  const asSeen = await loadOnce(browser, site, profile, 'no-preference');
  const reduced = await loadOnce(browser, site, profile, 'reduce');
  return { ...asSeen, lcpReducedMotion: reduced.lcp };
}

async function loadOnce(
  browser: Browser,
  site: string,
  profile: Profile,
  reducedMotion: 'reduce' | 'no-preference',
) {
  const context = await browser.newContext({
    viewport: profile.page,
    deviceScaleFactor: profile.scale,
    isMobile: profile.mobile,
    hasTouch: profile.mobile,
    reducedMotion,
  });
  await context.addInitScript(KEEP_NAMES);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
  if (profile.mobile) {
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', SLOW_4G);
  }
  // A real network under the emulated one can change under the load; one more try then.
  await page.goto(site, { waitUntil: 'load' }).catch(async (error: unknown) => {
    if (!String(error).includes('ERR_NETWORK_CHANGED')) {
      throw error;
    }
    await page.goto(site, { waitUntil: 'load' });
  });
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'Play' }).click();
  await page.waitForTimeout(1000);
  const vitals = await page.evaluate(readVitals);
  await context.close();
  // No candidate at all is no LCP, rather than one at 0 ms.
  return { ...vitals, lcp: vitals.lcp === 0 ? null : vitals.lcp };
}

async function main(): Promise<void> {
  const version = gameVersion(REPOSITORY);
  const run: StoredRun = { game_version: version, replay: storedReplay(version) };
  await buildApp();
  const chunks = measureChunks();
  const server = await preview({
    root: WEB,
    configFile: join(WEB, 'vite.config.ts'),
    logLevel: 'warn',
    build: { outDir: OUT },
    preview: { port: PORT, strictPort: true },
  });
  const url = `http://localhost:${String(PORT)}/`;
  // The full Chromium in its new headless mode draws with the machine's GPU, as players' browsers
  // do; Playwright's default headless shell draws the canvas in software (SwiftShader), as a
  // browser without GPU rasterization does.
  if (options.renderer !== 'gpu' && options.renderer !== 'software') {
    throw new Error(`--renderer is gpu or software, not ${options.renderer}`);
  }
  const browser = await chromium.launch(options.renderer === 'gpu' ? { channel: 'chromium' } : {});
  try {
    const results = [];
    for (const profile of PROFILES) {
      stdout.write(`Measuring the ${profile.name} profile…
`);
      const frames = await measureFrames(browser, url, profile, run);
      // The site is reached over the real network; when it fails, the frames still count.
      const load = await measureLoad(browser, options.site, profile).catch((error: unknown) => {
        stderr.write(`Loading ${options.site} failed, so its numbers are left out: ${String(error)}
`);
        return null;
      });
      results.push({ profile: profile.name, title: profile.title, ...frames, load });
    }
    const report = {
      label: options.label,
      date: new Date().toISOString(),
      commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(),
      gameVersion: version,
      site: options.site,
      machine: `${cpus()[0]?.model ?? 'unknown CPU'}, ${String(Math.round(totalmem() / 2 ** 30))} GB`,
      chromium: browser.version(),
      renderer: options.renderer,
      scene: 'golden replay campaign-easy-night-female-11, from 10 s for 60 s',
      chunks,
      profiles: results.map(({ works, trace, ...rest }) => ({
        ...rest,
        work: spread(works),
        overBudget: works.filter((ms) => ms > FRAME_BUDGET_MS).length,
        ...trace,
      })),
    };
    const folder = join(REPOSITORY, 'docs/performance');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, `${options.label}.json`), `${JSON.stringify(report, null, 2)}\n`);
    for (const result of results) {
      writeFileSync(
        join(folder, `${options.label}-${result.profile}.svg`),
        frameChart({
          title: `${result.title}, ${options.label}`,
          works: result.works,
          budgetMs: FRAME_BUDGET_MS,
          seconds: MEASURE_MS / 1000,
        }),
      );
    }
    stdout.write(`${JSON.stringify(report, null, 2)}
`);
  } finally {
    await browser.close();
    await server.close();
  }
}

await main();
