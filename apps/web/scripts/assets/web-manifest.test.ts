// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { FAVICON, ICONS, WEB_MANIFEST } from './icons';
import { PATHS } from './paths';

interface WebManifest {
  readonly name: string;
  readonly short_name: string;
  readonly start_url: string;
  readonly scope: string;
  readonly display: string;
  readonly orientation: string;
  readonly background_color: string;
  readonly theme_color: string;
  readonly icons: readonly { src: string; sizes: string; type: string; purpose: string }[];
}

// The test reads the file to check its fields one by one.
const manifest = JSON.parse(readFileSync(join(PATHS.public, WEB_MANIFEST), 'utf8')) as WebManifest;
const html = readFileSync(join(PATHS.public, '../index.html'), 'utf8');
/**
 * The stylesheet the design system generates from its tokens (#74). The scripts run in Node
 * without React, so they read the tokens' values there rather than import the design system.
 */
const css = readFileSync(join(PATHS.public, '../../../packages/ui/src/tokens/tokens.css'), 'utf8');

/** The canvas color of the theme whose rule starts with `selector`, through its primitive. */
function canvasOf(selector: string): string {
  const rule = css.slice(css.indexOf(selector));
  const primitive = /--color-canvas: var\((--[\w-]+)\)/.exec(rule)?.[1] ?? 'none';
  return new RegExp(`${primitive}: (#[0-9a-f]{6});`).exec(css)?.[1] ?? 'none';
}

const day = { canvas: { value: canvasOf(':root {') } };
const night = { canvas: { value: canvasOf("[data-theme='night'] {") } };

/** How many times `tag` is in the page: once, or a copy would say it twice. */
const count = (tag: string): number => html.split(tag).length - 1;

describe('the web manifest (#334)', () => {
  it('names the game and opens it full screen, sideways, from the menu', () => {
    expect(manifest).toMatchObject({
      name: 'Buzzkill',
      short_name: 'Buzzkill',
      start_url: '/',
      scope: '/',
      display: 'fullscreen',
      orientation: 'landscape',
    });
  });

  it('starts on the canvas color of the day theme', () => {
    expect(manifest.background_color).toBe(day.canvas.value);
    expect(manifest.theme_color).toBe(day.canvas.value);
  });

  it('lists every PNG icon with its size and purpose, and each exists', () => {
    const listed = ICONS.filter((icon) => !icon.file.includes('apple')).map((icon) => ({
      src: `/${icon.file}`,
      sizes: `${String(icon.size)}x${String(icon.size)}`,
      type: 'image/png',
      purpose: icon.purpose,
    }));

    expect(manifest.icons).toEqual(listed);
    for (const icon of manifest.icons) {
      expect(existsSync(join(PATHS.public, icon.src))).toBe(true);
    }
  });
});

describe('the page (#334)', () => {
  it('links the manifest, the favicon and the icon iOS puts on the home screen', () => {
    expect(count(`<link rel="manifest" href="/${WEB_MANIFEST}" />`)).toBe(1);
    expect(count(`<link rel="icon" href="/${FAVICON}" type="image/svg+xml" />`)).toBe(1);
    expect(count('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />')).toBe(1);
  });

  it("colors the browser's bar as the canvas of each theme", () => {
    expect(
      count(
        `<meta name="theme-color" media="(prefers-color-scheme: light)" content="${day.canvas.value}" />`,
      ),
    ).toBe(1);
    expect(
      count(
        `<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${night.canvas.value}" />`,
      ),
    ).toBe(1);
  });
});
