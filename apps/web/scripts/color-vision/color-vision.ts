/**
 * `pnpm color-vision`: how the game looks to players with a color vision deficiency (#313), the
 * same way every time.
 *
 * Chromium simulates protanopia, deuteranopia and tritanopia over the whole page, the canvas
 * included, as DevTools' "Emulate vision deficiencies" does. The script builds the app with a
 * backend only it answers, as `pnpm measure` does, and takes four scenes:
 *
 * - `queen` and `queen-enraged`: the golden replay of the day campaign (seed 3) at four times its
 *   pace, paused once the queen is in view and again once she is enraged, with her bar, the HUD,
 *   the insects and the city;
 * - `sprites`: the six insects, the four power-ups and the queen calm and enraged, drawn large from
 *   `@buzzkill/art`;
 * - `help`: the help screen, which tells the player what the power-ups and the queen's rage are.
 *
 * Each scene becomes one image in `docs/accessibility/color-vision/`: the normal view and the
 * three simulations side by side.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { env, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { frameSvg, type SpriteName } from '@buzzkill/art';
import { gameVersion } from '@buzzkill/config/game-version';
import { parseReplay, serializeReplay } from '@buzzkill/game';
import { type BrowserContext, chromium, type Page } from '@playwright/test';
import { build, preview } from 'vite';

const WEB = fileURLToPath(new URL('../..', import.meta.url));
const REPOSITORY = join(WEB, '../..');
const OUT = join(WEB, 'node_modules/.cache/color-vision');
const FOLDER = join(REPOSITORY, 'docs/accessibility/color-vision');
const REPLAY = join(REPOSITORY, 'packages/game/fixtures/replays/campaign-day-male-3.json');
const BACKEND = 'http://127.0.0.1:54321';
const RUN_ID = '31300000-0000-4000-8000-000000000313';
const PORT = 4181;
const VIEWPORT = { width: 1280, height: 720 };
/** How long after her bar appears the queen has glided into view, at four times the pace. */
const QUEEN_IN_VIEW_MS = 1500;

/** The deficiencies Chromium simulates, each the full loss of one kind of cone. */
const VISIONS = [
  { type: 'none', title: 'Normal vision' },
  { type: 'protanopia', title: 'Protanopia (no red cones)' },
  { type: 'deuteranopia', title: 'Deuteranopia (no green cones)' },
  { type: 'tritanopia', title: 'Tritanopia (no blue cones)' },
] as const;

/** The stored replay as the backend answers it: gzipped, as a bytea in hex. */
function storedReplay(version: string): string {
  const parsed = parseReplay(JSON.parse(readFileSync(REPLAY, 'utf8')));
  if (!parsed.ok) {
    throw new Error(`the golden replay does not parse: ${parsed.error}`);
  }
  const gzipped = gzipSync(serializeReplay({ ...parsed.replay, gameVersion: version }));
  return `\\x${gzipped.toString('hex')}`;
}

/** One frame of a sprite as an image, at its size in the world. */
function sprite(name: SpriteName, frame: number, scale = 0.5): string {
  const svg = frameSvg(name, frame);
  const width = /width="(\d+)"/.exec(svg)?.[1] ?? '0';
  return `<img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${String(Number(width) * scale)}" alt="">`;
}

/** The sprites a player must tell apart, in rows on the day sky's lightest blue. */
function spriteSheet(): string {
  const insects = (['beetle', 'wasp', 'dragonfly', 'moth', 'firefly', 'mosquito'] as const).map(
    (name) => sprite(name, 0),
  );
  const powerUps = (['power-ammo', 'power-life', 'power-shield', 'power-rapid-fire'] as const).map(
    (name) => sprite(name, 2, 1.5),
  );
  // Her rage is an overlay drawn over her frame of the same number, as the game draws it.
  const queens = [
    sprite('queen', 0),
    `<span style="position:relative;display:inline-block">${sprite('queen', 0)}<span style="position:absolute;inset:0">${sprite('queen-rage', 0)}</span></span>`,
  ];
  const row = (images: readonly string[]): string =>
    `<div style="display:flex;gap:24px;align-items:center;justify-content:center">${images.join('')}</div>`;
  return `<body style="margin:0;padding:16px;background:#bfe3ff;display:grid;gap:16px;height:688px;align-content:center">${row(insects)}${row(powerUps)}${row(queens)}</body>`;
}

/** The page as it is now, once per vision, as PNG files. */
async function underEachVision(context: BrowserContext, page: Page): Promise<Buffer[]> {
  const cdp = await context.newCDPSession(page);
  const shots: Buffer[] = [];
  for (const { type } of VISIONS) {
    await cdp.send('Emulation.setEmulatedVisionDeficiency', { type });
    shots.push(await page.screenshot());
  }
  await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: 'none' });
  return shots;
}

/** The four views of a scene side by side, with their titles, as one JPEG file. */
async function sideBySide(context: BrowserContext, name: string, shots: Buffer[]): Promise<void> {
  const page = await context.newPage();
  const figures = shots
    .map(
      (shot, index) =>
        `<figure><img src="data:image/png;base64,${shot.toString('base64')}" alt=""><figcaption>${VISIONS[index]?.title ?? ''}</figcaption></figure>`,
    )
    .join('');
  await page.setContent(
    `<style>body{margin:0;display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:8px;background:#fff;font:16px sans-serif}figure{margin:0}img{width:100%;display:block}figcaption{padding:4px 0}</style>${figures}`,
  );
  await page.screenshot({
    path: join(FOLDER, `${name}.jpg`),
    type: 'jpeg',
    quality: 80,
    fullPage: true,
  });
  await page.close();
  stdout.write(`Wrote docs/accessibility/color-vision/${name}.jpg\n`);
}

async function main(): Promise<void> {
  const version = gameVersion(REPOSITORY);
  const run = { game_version: version, replay: storedReplay(version) };
  env['VITE_SUPABASE_URL'] = BACKEND;
  env['VITE_SUPABASE_PUBLISHABLE_KEY'] = 'sb_publishable_color_vision';
  await build({
    root: WEB,
    configFile: join(WEB, 'vite.config.ts'),
    logLevel: 'warn',
    build: { outDir: OUT, emptyOutDir: true },
  });
  const server = await preview({
    root: WEB,
    configFile: join(WEB, 'vite.config.ts'),
    logLevel: 'warn',
    build: { outDir: OUT },
    preview: { port: PORT, strictPort: true },
  });
  const url = `http://localhost:${String(PORT)}/`;
  mkdirSync(FOLDER, { recursive: true });
  // The full Chromium in its new headless mode, which draws the canvas on the GPU as players'
  // browsers do and applies the simulations to it.
  const browser = await chromium.launch({ channel: 'chromium' });
  try {
    const context = await browser.newContext({ viewport: VIEWPORT });
    const page = await context.newPage();
    await page.route(`${BACKEND}/**`, (route) =>
      route.request().url().includes('/rest/v1/runs')
        ? route.fulfill({ json: [run] })
        : route.fulfill({ status: 404, json: {} }),
    );

    // The run: at four times the pace until the queen arrives, paused on her, then on her rage.
    await page.goto(`${url}replay/${RUN_ID}`);
    await page.getByRole('main', { name: 'Replay' }).waitFor({ timeout: 120_000 });
    await page.getByRole('radio', { name: '4×' }).check();
    const pause = page.getByRole('button', { name: 'Pause' });
    await page.locator('.boss-bar').waitFor({ timeout: 180_000 });
    await page.waitForTimeout(QUEEN_IN_VIEW_MS);
    await pause.click();
    await sideBySide(context, 'queen', await underEachVision(context, page));
    await page.getByRole('button', { name: 'Play' }).click();
    await page.locator('.boss-bar[data-enraged="true"]').waitFor({ timeout: 180_000 });
    await pause.click();
    await sideBySide(context, 'queen-enraged', await underEachVision(context, page));

    // The sprites, large, from the art itself, on a blank page out of reach of the app's policy.
    const sheet = await context.newPage();
    await sheet.setContent(spriteSheet());
    await sideBySide(context, 'sprites', await underEachVision(context, sheet));
    await sheet.close();

    // The help screen.
    await page.goto(url);
    await page.getByRole('button', { name: 'Help' }).click();
    await page.getByRole('heading', { level: 1, name: 'Help' }).waitFor();
    await page.waitForTimeout(1000);
    await sideBySide(context, 'help', await underEachVision(context, page));
  } finally {
    await browser.close();
    await server.close();
  }
}

await main();
