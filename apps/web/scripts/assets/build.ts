import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { cityLayerSvg, frameSvg, iconSvg } from '@buzzkill/art';
import { Resvg } from '@resvg/resvg-js';
import { OggVorbisDecoder } from '@wasm-audio-decoders/ogg-vorbis';
import sharp from 'sharp';

import { FAVICON, type IconFile, ICONS } from './icons';
import { atlasFile, backgroundFile, renderManifest, wavFile } from './manifest';
import { MANIFEST_FILE, PATHS, readSound } from './paths';
import { type AtlasPlan, type BackgroundPlan, planAssets, SETTINGS, type SoundPlan } from './plan';
import { encodeWav } from './wav';

/**
 * Generates the files the game loads (ADR-0016): rasterizes every frame of the art with resvg,
 * packs the frames into WebP atlases with sharp, encodes each layer of the city, writes a WAV
 * fallback for each Ogg sound and the typed manifest, and renders the icons of the site (#334). Run
 * with `pnpm assets` after changing the art, a sound or a setting; a test fails until then.
 */
async function main(): Promise<void> {
  const plan = planAssets(readSound);
  for (const atlas of plan.atlases) {
    await writeAtlas(atlas);
  }
  for (const background of plan.backgrounds) {
    await writeBackground(background);
  }
  for (const sound of plan.sounds) {
    await writeWav(sound);
  }
  writeFileSync(join(PATHS.output, MANIFEST_FILE), renderManifest(plan));
  writeFileSync(join(PATHS.public, FAVICON), iconSvg('any'));
  for (const icon of ICONS) {
    await writeIcon(icon);
  }

  const files = [
    ...plan.atlases.map((atlas) => atlasFile(atlas.name)),
    ...plan.backgrounds.map(backgroundFile),
    ...plan.sounds.map((sound) => wavFile(sound.id)),
    MANIFEST_FILE,
  ];
  for (const file of files) {
    const kilobytes = (statSync(join(PATHS.output, file)).size / 1024).toFixed(1);
    process.stdout.write(`${file.padEnd(26)}${kilobytes.padStart(8)} kB\n`);
  }
  for (const file of [FAVICON, ...ICONS.map((icon) => icon.file)]) {
    const kilobytes = (statSync(join(PATHS.public, file)).size / 1024).toFixed(1);
    process.stdout.write(`${file.padEnd(26)}${kilobytes.padStart(8)} kB\n`);
  }
}

/** One size of the icon, rendered from its SVG and compressed without loss. */
async function writeIcon(icon: IconFile): Promise<void> {
  const target = join(PATHS.public, icon.file);
  mkdirSync(dirname(target), { recursive: true });
  const png = new Resvg(iconSvg(icon.purpose), {
    fitTo: { mode: 'width', value: icon.size },
    font: { loadSystemFonts: false },
  })
    .render()
    .asPng();
  await sharp(png).png({ compressionLevel: 9 }).toFile(target);
}

async function writeAtlas(atlas: AtlasPlan): Promise<void> {
  const frames = atlas.placements.map((placement) => ({
    input: rasterize(frameSvg(placement.name, placement.frame)),
    left: placement.x,
    top: placement.y,
  }));
  await sharp({
    create: {
      width: atlas.width,
      height: atlas.height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(frames)
    .webp(SETTINGS.webp)
    .toFile(join(PATHS.output, atlasFile(atlas.name)));
}

/** A layer of the city, cut to the band of the world it paints (#281). */
async function writeBackground(background: BackgroundPlan): Promise<void> {
  const { top, width, height } = background;
  await sharp(rasterize(cityLayerSvg(background.time, background.layer)))
    .extract({ left: 0, top, width, height })
    .webp(SETTINGS.webp)
    .toFile(join(PATHS.output, backgroundFile(background)));
}

async function writeWav(sound: SoundPlan): Promise<void> {
  const decoder = new OggVorbisDecoder();
  await decoder.ready;
  try {
    const { channelData, sampleRate } = await decoder.decodeFile(readSound(sound.source));
    writeFileSync(join(PATHS.output, wavFile(sound.id)), encodeWav(channelData, sampleRate));
  } finally {
    decoder.free();
  }
}

/** An SVG document as a PNG at its own size. The art has no text, so no fonts are loaded. */
function rasterize(svg: string): Buffer {
  return new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
}

await main();
