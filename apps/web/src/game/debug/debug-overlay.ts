import { Kind } from '@buzzkill/game';
import { tokens } from '@buzzkill/ui';

import type { DebugOverlayOptions, DebugProbe } from './debug-session';
import { createFrameStats } from './frame-stats';

const { palette } = tokens.primitives;

/** The outline of each kind's hitbox, by `Kind`. Explosions hit nothing, so they have none. */
const HITBOX_COLORS: Readonly<Partial<Record<number, string>>> = {
  [Kind.player]: palette.green[500].value,
  [Kind.enemy]: palette.red[400].value,
  [Kind.boss]: palette.red[400].value,
  [Kind.sting]: palette.red[400].value,
  [Kind.projectile]: palette.amber[400].value,
  [Kind.powerUp]: palette.blue[400].value,
};

/** The outlines of the hitboxes: this many world pixels thick, inside the box. */
export const HITBOX = { line: 2, colors: HITBOX_COLORS } as const;

/** The panel's numbers are written this often, in milliseconds, rather than every frame. */
export const PANEL_EVERY_MS = 250;

/**
 * The debug overlay of `?debug=1` (#278), in a chunk of its own that a run without the parameter
 * never downloads. It outlines the hitboxes over the world and writes the frame's numbers to its
 * panel: the frames of the last second and the dropped ones, the work of a frame, its update and
 * its render, the entities and the particles of their pools, and the sprites drawn and culled.
 *
 * The panel is for whoever measures, in English like the numbers of the browser's own tools,
 * rather than text for the player, and it is written a few times a second, so it costs a frame
 * nothing. A frame allocates nothing here: the counters are numbers and the outlines rectangles.
 */
export function createDebugOverlay({
  canvas,
  panel,
  particleCapacity,
}: DebugOverlayOptions): DebugProbe {
  const stats = createFrameStats();
  const { line } = HITBOX;
  let renderMs = 0;
  let entities = 0;
  let entityCapacity = 0;
  let sprites = 0;
  let culled = 0;
  let particles = 0;
  let written: number | undefined;

  const write = (): void => {
    if (panel === null) {
      return;
    }
    const frame = stats.summary();
    panel.textContent = [
      `${String(frame.fps)} FPS, ${String(frame.dropped)} dropped`,
      `frame ${frame.workMean.toFixed(2)} ms, p95 ${frame.workP95.toFixed(2)} ms`,
      `update ${frame.updateMean.toFixed(2)} ms, render ${frame.renderMean.toFixed(2)} ms`,
      `entities ${String(entities)} of ${String(entityCapacity)}`,
      `particles ${String(particles)} of ${String(particleCapacity)}`,
      `sprites ${String(sprites)} drawn, ${String(culled)} culled`,
    ].join('\n');
  };

  return {
    rendered(ms) {
      renderMs = ms;
    },
    frame(timeMs, startMs, endMs) {
      stats.record(timeMs, endMs - startMs, renderMs);
      renderMs = 0;
      if (written === undefined || timeMs - written >= PANEL_EVERY_MS) {
        written = timeMs;
        write();
      }
    },
    draw({ world }, alpha) {
      entities = world.count;
      entityCapacity = world.capacity;
      for (let index = 0; index < world.count; index += 1) {
        const id = world.at(index);
        const color = HITBOX.colors[world.kind[id] as number];
        if (color === undefined) {
          continue;
        }
        // Where draw-game draws the sprite: between the previous tick and this one.
        const prevX = world.prevX[id] as number;
        const prevY = world.prevY[id] as number;
        const x = prevX + ((world.x[id] as number) - prevX) * alpha;
        const y = prevY + ((world.y[id] as number) - prevY) * alpha;
        const width = world.width[id] as number;
        const height = world.height[id] as number;
        canvas.fillRect(x, y, width, line, color);
        canvas.fillRect(x, y + height - line, width, line, color);
        canvas.fillRect(x, y, line, height, color);
        canvas.fillRect(x + width - line, y, line, height, color);
      }
    },
    drawn(frameStats, alive) {
      sprites = frameStats.sprites;
      culled = frameStats.culled;
      particles = alive;
    },
  };
}
