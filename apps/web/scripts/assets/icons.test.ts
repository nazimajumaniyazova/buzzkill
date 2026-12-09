// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { iconSvg } from '@buzzkill/art';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { FAVICON, ICONS } from './icons';
import { PATHS } from './paths';

describe('the icons of the game (#334)', () => {
  // The PNGs are rendered from the same SVG, so a favicon that matches the art means `pnpm assets`
  // ran after the art's last change. Pixels are not compared: the rasterizer may round a few
  // differently on another processor.
  it('include the favicon as the art draws it now; `pnpm assets` regenerates them', () => {
    expect(readFileSync(join(PATHS.public, FAVICON), 'utf8')).toBe(iconSvg('any'));
  });

  it.each(ICONS.map((icon) => [icon.file, icon] as const))(
    'include %s as a PNG of its size',
    async (file, { size }) => {
      const { format, width, height } = await sharp(join(PATHS.public, file)).metadata();

      expect({ format, width, height }).toEqual({ format: 'png', width: size, height: size });
    },
  );

  // A system that cuts the icon to its shape, and iOS, which shows transparency as black, need a
  // square with no hole; the icon that keeps its own shape has rounded corners.
  it.each(ICONS.map((icon) => [icon.file, icon] as const))(
    'fill %s to its corners only where the system shapes it',
    async (file, { purpose }) => {
      const { isOpaque } = await sharp(join(PATHS.public, file)).stats();

      expect(isOpaque).toBe(purpose === 'maskable');
    },
  );
});
