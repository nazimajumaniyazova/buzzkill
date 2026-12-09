import type { IconPurpose } from '@buzzkill/art';

/** One PNG of the icon, under `public/`, served as is at the root of the site. */
export interface IconFile {
  readonly file: string;
  readonly size: number;
  readonly purpose: IconPurpose;
}

/**
 * The icons of the game (#334), rendered from `iconSvg` by `pnpm assets`: the two sizes a web
 * manifest needs to be installed, a maskable one for Android's shapes, and the icon iOS puts on
 * the home screen, which it rounds itself and whose transparency it would show black.
 */
export const ICONS = [
  { file: 'icons/icon-192.png', size: 192, purpose: 'any' },
  { file: 'icons/icon-512.png', size: 512, purpose: 'any' },
  { file: 'icons/icon-maskable-512.png', size: 512, purpose: 'maskable' },
  { file: 'icons/apple-touch-icon.png', size: 180, purpose: 'maskable' },
] as const satisfies readonly IconFile[];

/** The tab's icon, the SVG itself: every browser the game supports draws an SVG favicon. */
export const FAVICON = 'favicon.svg';

/** The web manifest, under `public/`, written by hand; its test holds it to the icons. */
export const WEB_MANIFEST = 'manifest.webmanifest';
