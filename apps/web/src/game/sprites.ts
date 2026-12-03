import type { SpriteAtlas } from '@buzzkill/engine';
import {
  DAY_ENEMIES,
  type GameMode,
  HEROES,
  type HeroId,
  NIGHT_ENEMIES,
  POWER_UPS,
  QUEEN,
} from '@buzzkill/game';

import { BACKGROUNDS, SPRITES } from '../assets/manifest.gen';
import type { GameAssetManifest } from './assets';

/** The image entries of the manifest. */
type ImageId = {
  [K in keyof GameAssetManifest]: GameAssetManifest[K]['kind'] extends 'image' ? K : never;
}[keyof GameAssetManifest];

/** Every loaded image of the manifest, by its id. */
export type GameImages<TImage> = Readonly<Record<ImageId, TImage>>;

/** A looping animation: its frames in an atlas and the ticks each frame stays on screen. */
interface Animation<TImage> {
  readonly atlas: SpriteAtlas<TImage>;
  readonly frameTicks: number;
}

/** The name of a layer of the city: `sky`, `clouds`, `far`, `mid` or `near`. */
export type CityLayerName = (typeof BACKGROUNDS)[GameMode][number]['layer'];

/**
 * One layer of the city: a single frame, the band of the world the layer paints, the world's width
 * wide and `top` rows down; the rest of the world is clear in it (#281).
 */
interface BackgroundLayer<TImage> {
  readonly layer: CityLayerName;
  readonly top: number;
  readonly atlas: SpriteAtlas<TImage>;
}

export interface GameSprites<TImage> {
  readonly heroes: Readonly<Record<HeroId, Animation<TImage>>>;
  /** By the sprite name of each enemy configuration, its `sprite.sheet`. */
  readonly enemies: Readonly<Partial<Record<string, Animation<TImage>>>>;
  /** The shot in flight: a tail that fades behind the head, which is the hitbox. */
  readonly projectile: SpriteAtlas<TImage>;
  /** By explosion variant: 0 is smoke, 1 is fire, as the simulation rolls them. */
  readonly explosions: readonly [SpriteAtlas<TImage>, SpriteAtlas<TImage>];
  /** By power-up variant, the index of its kind in `POWER_UPS` (#151). */
  readonly powerUps: readonly Animation<TImage>[];
  /**
   * The queen of #152: her wings beating, her rage, drawn over her frame of the same number, and
   * the sting she shoots.
   */
  readonly boss: {
    readonly queen: Animation<TImage>;
    readonly rage: Animation<TImage>;
    readonly sting: SpriteAtlas<TImage>;
  };
  /** The city of each time of day, back to front. */
  readonly backgrounds: Readonly<Record<GameMode, readonly BackgroundLayer<TImage>[]>>;
}

/**
 * Cuts the loaded atlases into sprites with the frames of the generated manifest, and lays out the
 * layers of the city. The game configuration names each sprite; a name the manifest lacks does
 * not compile.
 */
export function createGameSprites<TImage>(images: GameImages<TImage>): GameSprites<TImage> {
  const atlas = (name: keyof typeof SPRITES): SpriteAtlas<TImage> => ({
    image: images[SPRITES[name].atlas],
    frames: SPRITES[name].frames,
  });
  const animation = (name: keyof typeof SPRITES): Animation<TImage> => ({
    atlas: atlas(name),
    frameTicks: SPRITES[name].frameTicks,
  });

  const city = (time: GameMode): readonly BackgroundLayer<TImage>[] =>
    BACKGROUNDS[time].map(({ id, layer, top, width, height }) => ({
      layer,
      top,
      atlas: { image: images[id], frames: [{ x: 0, y: 0, width, height }] },
    }));

  const enemies: Partial<Record<string, Animation<TImage>>> = {};
  for (const { sprite } of [...DAY_ENEMIES, ...NIGHT_ENEMIES]) {
    enemies[sprite.sheet] = animation(sprite.sheet);
  }
  return {
    heroes: {
      male: animation(HEROES.male.sprite.sheet),
      female: animation(HEROES.female.sprite.sheet),
      sam: animation(HEROES.sam.sprite.sheet),
      leo: animation(HEROES.leo.sprite.sheet),
    },
    enemies,
    projectile: atlas('shot-trail'),
    explosions: [atlas('explosion-smoke'), atlas('explosion-fire')],
    powerUps: POWER_UPS.map(({ sprite }) => animation(sprite.sheet)),
    boss: {
      queen: animation(QUEEN.sprite.sheet),
      rage: animation(QUEEN.sprite.rage),
      sting: atlas(QUEEN.sprite.sting),
    },
    backgrounds: { day: city('day'), night: city('night') },
  };
}
