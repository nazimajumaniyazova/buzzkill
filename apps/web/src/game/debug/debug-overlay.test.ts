// @vitest-environment node
import { createSimulation, type EntityId, Kind, type Simulation } from '@buzzkill/game';
import { beforeEach, describe, expect, it } from 'vitest';

import { createDebugOverlay, HITBOX, PANEL_EVERY_MS } from './debug-overlay';

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly color: string;
}

function createCanvas() {
  const rects: Rect[] = [];
  return {
    rects,
    canvas: {
      fillRect(x: number, y: number, width: number, height: number, color: string) {
        rects.push({ x, y, width, height, color });
      },
    },
  };
}

/** A panel that counts how often its text is written. */
function createPanel() {
  let text: string | null = null;
  let writes = 0;
  return {
    panel: {
      get textContent() {
        return text;
      },
      set textContent(value: string | null) {
        text = value;
        writes += 1;
      },
    },
    text: () => text ?? '',
    writes: () => writes,
  };
}

type EntityKind = Parameters<Simulation['state']['world']['spawn']>[0];

function add(sim: Simulation, kind: EntityKind, x: number, y: number, size = 50): EntityId {
  const { world } = sim.state;
  const id = world.spawn(kind, sim.state.tick) as EntityId;
  world.place(id, x, y, size, size);
  return id;
}

describe('createDebugOverlay', () => {
  let sim: Simulation;

  beforeEach(() => {
    sim = createSimulation({ seed: 1, heroId: 'female', mode: 'day' });
    sim.state.world.kill(sim.state.player);
    sim.state.world.flushDead();
  });

  it('outlines the hitbox of each entity in the color of its kind, where it is drawn', () => {
    const { canvas, rects } = createCanvas();
    const overlay = createDebugOverlay({
      canvas,
      panel: createPanel().panel,
      particleCapacity: 640,
    });
    add(sim, Kind.enemy, 300, 400);

    overlay.draw(sim.state, 0);

    const { line } = HITBOX;
    const red = HITBOX.colors[Kind.enemy];
    expect(rects).toEqual([
      { x: 300, y: 400, width: 50, height: line, color: red },
      { x: 300, y: 450 - line, width: 50, height: line, color: red },
      { x: 300, y: 400, width: line, height: 50, color: red },
      { x: 350 - line, y: 400, width: line, height: 50, color: red },
    ]);
  });

  it('interpolates the boxes as the sprites are, and leaves out explosions, which hit nothing', () => {
    const { canvas, rects } = createCanvas();
    const overlay = createDebugOverlay({
      canvas,
      panel: createPanel().panel,
      particleCapacity: 640,
    });
    const shot = add(sim, Kind.projectile, 100, 200, 10);
    sim.state.world.x[shot] = 120;
    add(sim, Kind.explosion, 500, 500);

    overlay.draw(sim.state, 0.5);

    expect(rects).toHaveLength(4);
    expect(rects[0]).toMatchObject({ x: 110, y: 200, color: HITBOX.colors[Kind.projectile] });
  });

  it('writes the numbers to its panel a few times a second, not every frame', () => {
    const { canvas } = createCanvas();
    const panel = createPanel();
    const overlay = createDebugOverlay({ canvas, panel: panel.panel, particleCapacity: 640 });
    add(sim, Kind.enemy, 300, 400);
    add(sim, Kind.enemy, 600, 400);

    for (let frame = 0; frame <= 60; frame += 1) {
      const time = (frame * 1000) / 60;
      overlay.rendered(1.5);
      overlay.draw(sim.state, 0);
      overlay.drawn({ sprites: 12, culled: 3 }, 87);
      overlay.frame(time, time, time + 2);
    }

    // At the first frame, then once every 250 ms of the second.
    expect(PANEL_EVERY_MS).toBe(250);
    expect(panel.writes()).toBe(5);
    expect(panel.text().split('\n')).toEqual([
      '60 FPS, 0 dropped',
      'frame 2.00 ms, p95 2.00 ms',
      'update 0.50 ms, render 1.50 ms',
      `entities 2 of ${String(sim.state.world.capacity)}`,
      'particles 87 of 640',
      'sprites 12 drawn, 3 culled',
    ]);
  });

  it('counts a held frame, which draws nothing, as a frame of no render', () => {
    const { canvas } = createCanvas();
    const panel = createPanel();
    const overlay = createDebugOverlay({ canvas, panel: panel.panel, particleCapacity: 640 });

    overlay.rendered(0.1);
    overlay.frame(0, 0, 1);

    expect(panel.text()).toContain('update 0.90 ms, render 0.10 ms');
  });
});
