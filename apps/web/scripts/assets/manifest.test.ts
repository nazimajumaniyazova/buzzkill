// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { atlasFile, backgroundFile, renderManifest, wavFile } from './manifest';
import { MANIFEST_FILE, PATHS, readSound } from './paths';
import { planAssets } from './plan';

const plan = planAssets(readSound);

describe('the generated assets', () => {
  it('match the committed manifest; `pnpm assets` regenerates them', () => {
    const committed = readFileSync(join(PATHS.output, MANIFEST_FILE), 'utf8');

    expect(committed).toBe(renderManifest(plan));
  });

  it.each(plan.atlases.map((atlas) => [atlas.name, atlas] as const))(
    'include the %s atlas as a WebP image of the planned size',
    async (_name, atlas) => {
      const { format, width, height } = await sharp(
        join(PATHS.output, atlasFile(atlas.name)),
      ).metadata();

      expect({ format, width, height }).toEqual({
        format: 'webp',
        width: atlas.width,
        height: atlas.height,
      });
    },
  );

  it('crop each layer of the city to the rows it paints, the sky whole (#281)', () => {
    const of = (layers: readonly string[]) =>
      plan.backgrounds.filter(({ layer }) => layers.includes(layer));

    expect(plan.backgrounds.every(({ width }) => width === 1280)).toBe(true);
    expect(of(['sky']).map(({ top, height }) => ({ top, height }))).toEqual([
      { top: 0, height: 720 },
      { top: 0, height: 720 },
    ]);
    // The clouds keep to the upper half; the buildings stand on the bottom and keep it clear.
    expect(of(['clouds']).every(({ top, height }) => top >= 0 && top + height < 360)).toBe(true);
    const buildings = of(['far', 'mid', 'near']);
    expect(buildings).toHaveLength(6);
    expect(buildings.every(({ top, height }) => top > 360 && top + height === 720)).toBe(true);
  });

  it.each(plan.backgrounds.filter(({ layer }) => layer === 'sky').map(backgroundFile))(
    'include %s without an alpha channel, so a frame need not clear the canvas under it (#283)',
    async (file) => {
      const { hasAlpha } = await sharp(join(PATHS.output, file)).metadata();

      expect(hasAlpha).toBe(false);
    },
  );

  it.each(plan.backgrounds.map((background) => [backgroundFile(background), background] as const))(
    'include %s as a WebP image of its band of the world',
    async (file, background) => {
      const { format, width, height } = await sharp(join(PATHS.output, file)).metadata();

      expect({ format, width, height }).toEqual({
        format: 'webp',
        width: background.width,
        height: background.height,
      });
    },
  );

  it.each(plan.sounds.map((sound) => sound.id))('include the %s sound as a WAV file', (id) => {
    const bytes = readFileSync(join(PATHS.output, wavFile(id)));

    expect(bytes.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(bytes.subarray(8, 12).toString('latin1')).toBe('WAVE');
  });
});
