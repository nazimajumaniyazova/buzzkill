// @vitest-environment node
import { readFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';

import {
  type Context2DLike,
  createAudioMixer,
  createCanvas2DRenderer,
  type GameLoopHost,
} from '@buzzkill/engine';
import {
  createGame,
  createReplayInput,
  followAchievements,
  type Game,
  noProgress,
  parseReplay,
  WORLD,
} from '@buzzkill/game';
import { describe, expect, it } from 'vitest';

import { followRunAnalytics } from '../analytics/run-analytics';
import { GAME_ASSETS } from './assets';
import { createGameDrawer } from './draw-game';
import { createGameAudio } from './game-audio';
import { createGameSprites, type GameImages } from './sprites';

/**
 * The most a frame of the game, update and render, may allocate after warm-up, in bytes, as V8's
 * sampling heap profiler counts it (#280).
 *
 * The drawing makes no objects of its own. What V8 still counts is mostly its own: numbers it
 * boxes on the heap where they cross a call. That was about 5,630 bytes a frame of this scene after
 * #280, against about 7,840 before, when every sprite took an object of its own. Putting both
 * edges of every sprite on whole device pixels (#283) boxes two numbers more a sprite, about 1,090
 * bytes a frame, for a third more frames a second where the canvas is drawn in software. One object
 * per entity again would add about 2,100 to the 6,720 of then.
 */
const ALLOWED_BYTES_PER_FRAME = 7500;

/** Frames before the measurement, for V8 to optimize the frame, and frames measured: 50 s each. */
const WARM_UP_FRAMES = 3000;
const MEASURED_FRAMES = 3000;

/** The canvas of the test: it takes every call and draws nothing. */
const ignore = (): void => undefined;
const context: Context2DLike<string> = {
  setTransform: ignore,
  clearRect: ignore,
  fillRect: ignore,
  fillText: ignore,
  drawImage: ignore,
  fillStyle: '',
  globalAlpha: 1,
  font: '',
  textAlign: 'left',
  textBaseline: 'alphabetic',
  globalCompositeOperation: 'source-over',
};

/**
 * The run of the measurement (docs/performance.md): the golden replay of the easy campaign, with
 * everything a run in the browser has but the browser: the drawing with its particles, shake and
 * flashes, the sounds' choices, the achievements and the analytics.
 */
function campaign(): { readonly game: Game; readonly frame: () => void } {
  const fixture = new URL(
    '../../../../packages/game/fixtures/replays/campaign-easy-night-female-11.json',
    import.meta.url,
  );
  const parsed = parseReplay(JSON.parse(readFileSync(fixture, 'utf8')));
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }
  const { replay } = parsed;
  // `Object.fromEntries` drops the key types; the keys are those of the manifest.
  const images = Object.fromEntries(
    Object.keys(GAME_ASSETS).map((id) => [id, id]),
  ) as GameImages<string>;
  let onFrame: (timeMs: number) => void = ignore;
  const host: GameLoopHost = {
    requestFrame(callback) {
      onFrame = callback;
      return 1;
    },
    cancelFrame: ignore,
  };
  let time = 0;
  const game = createGame({
    settings: { heroId: replay.heroId, mode: replay.mode, difficulty: replay.difficulty },
    seed: replay.seed,
    gameVersion: replay.gameVersion,
    input: createReplayInput(replay),
    host,
    renderer: createGameDrawer(
      createCanvas2DRenderer(context, WORLD),
      createGameSprites(images),
      // Node's clock allocates where a browser's does not.
      { seed: replay.seed, now: () => time },
    ),
    followers: [
      (events) => {
        followAchievements(events, { mode: replay.mode, progress: noProgress(), onChange: ignore });
      },
      (events) => {
        followRunAnalytics(events, { slower: false, track: ignore });
      },
    ],
    audio: createGameAudio(createAudioMixer({ context: null, buffers: {} }), {
      random: () => 0.5,
      width: WORLD.width,
    }),
  });
  game.subscribe(ignore);
  game.start();
  return {
    game,
    frame() {
      time += 1000 / 60;
      onFrame(time);
      // The screen between levels goes on at once, as the replay view does.
      if (game.getHud().status === 'levelCleared') {
        game.nextLevel();
      }
    },
  };
}

interface SamplingNode {
  readonly selfSize: number;
  readonly children: readonly SamplingNode[];
}

const bytesOf = (node: SamplingNode): number =>
  node.children.reduce((total, child) => total + bytesOf(child), node.selfSize);

describe('a frame of the game', () => {
  // 6,000 frames take about 1.5 s alone, and several times that beside the other tests.
  it('allocates no more than V8 itself does, once warm (#280)', { timeout: 60_000 }, async () => {
    const { game, frame } = campaign();
    for (let index = 0; index < WARM_UP_FRAMES; index += 1) {
      frame();
    }
    const session = new Session();
    session.connect();
    await session.post('HeapProfiler.enable');
    await session.post('HeapProfiler.startSampling', {
      samplingInterval: 64,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
    for (let index = 0; index < MEASURED_FRAMES; index += 1) {
      frame();
    }
    const { profile } = await session.post('HeapProfiler.stopSampling');
    session.disconnect();

    // The scene was the campaign's, still playing.
    expect(game.getHud().status).toBe('playing');
    expect(bytesOf(profile.head) / MEASURED_FRAMES).toBeLessThan(ALLOWED_BYTES_PER_FRAME);
  });
});
