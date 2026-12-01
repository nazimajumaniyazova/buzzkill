// @vitest-environment node
import type { GameLoopHost } from '@buzzkill/engine';
import { createSimulation, type GameRenderer } from '@buzzkill/game';
import { describe, expect, it, vi } from 'vitest';

import type { DebugOverlayModule, DebugProbe } from './debug-session';
import { debugRequested, startDebugSession } from './debug-session';

/** A host whose frames run when the test says so, with the timestamps it gives. */
function createHost() {
  const pending: ((timeMs: number) => void)[] = [];
  const requested: unknown[] = [];
  const host: GameLoopHost = {
    requestFrame(callback) {
      requested.push(callback);
      pending.push(callback);
      return pending.length;
    },
    cancelFrame: () => undefined,
  };
  return {
    host,
    requested,
    run: (timeMs: number): void => {
      for (const callback of pending.splice(0)) {
        callback(timeMs);
      }
    },
  };
}

function createProbe() {
  return {
    frame: vi.fn<DebugProbe['frame']>(),
    rendered: vi.fn<DebugProbe['rendered']>(),
    draw: vi.fn<DebugProbe['draw']>(),
    drawn: vi.fn<DebugProbe['drawn']>(),
  } satisfies DebugProbe;
}

/** A clock that moves on by `step` ms at every reading. */
function steppingClock(step: number) {
  let time = 0;
  return () => {
    time += step;
    return time;
  };
}

const canvas = { fillRect: () => undefined };

describe('debugRequested', () => {
  it('asks for the overlay at ?debug=1 only', () => {
    expect(debugRequested('?debug=1')).toBe(true);
    expect(debugRequested('?seed=7&debug=1')).toBe(true);
    expect(debugRequested('')).toBe(false);
    expect(debugRequested('?debug=0')).toBe(false);
    expect(debugRequested('?debug')).toBe(false);
  });
});

describe('startDebugSession', () => {
  it('loads the overlay on its own, and hands it the canvas, the panel and the capacities', async () => {
    const probe = createProbe();
    const createDebugOverlay = vi.fn(() => probe);
    const panel = { textContent: null };
    const session = startDebugSession({
      canvas,
      panel,
      particleCapacity: 640,
      onError: vi.fn(),
      load: () => Promise.resolve({ createDebugOverlay } satisfies DebugOverlayModule),
    });

    expect(session.overlay()).toBeNull();
    await vi.waitFor(() => {
      expect(session.overlay()).toBe(probe);
    });
    expect(createDebugOverlay).toHaveBeenCalledExactlyOnceWith({
      canvas,
      panel,
      particleCapacity: 640,
    });
  });

  it('times each frame of the loop and its render, once the overlay is there', async () => {
    const probe = createProbe();
    const session = startDebugSession({
      canvas,
      panel: { textContent: null },
      particleCapacity: 640,
      onError: vi.fn(),
      now: steppingClock(2),
      load: () => Promise.resolve({ createDebugOverlay: () => probe }),
    });
    await vi.waitFor(() => {
      expect(session.overlay()).toBe(probe);
    });
    const { host, run } = createHost();
    const render = vi.fn<GameRenderer['render']>();
    const renderer = session.measureRenderer({ render });
    const view = createSimulation({ seed: 1, heroId: 'male', mode: 'day' }).state;

    session.measureHost(host).requestFrame(() => {
      renderer.render(view, 0.25);
    });
    run(16);

    // The clock reads 2 at the start of the frame, 4 and 6 around the render, 8 at the end.
    expect(render).toHaveBeenCalledExactlyOnceWith(view, 0.25);
    expect(probe.rendered).toHaveBeenCalledExactlyOnceWith(2);
    expect(probe.frame).toHaveBeenCalledExactlyOnceWith(16, 2, 8);
  });

  it("wraps the loop's callback once, so a frame makes nothing new", () => {
    const session = startDebugSession({
      canvas,
      panel: null,
      particleCapacity: 640,
      onError: vi.fn(),
      load: () => new Promise(() => undefined),
    });
    const { host, requested, run } = createHost();
    const measured = session.measureHost(host);
    const onFrame = vi.fn();

    measured.requestFrame(onFrame);
    run(16);
    measured.requestFrame(onFrame);

    expect(onFrame).toHaveBeenCalledExactlyOnceWith(16);
    expect(requested[1]).toBe(requested[0]);
  });

  it('passes the run’s events on to the drawer it measures', () => {
    const session = startDebugSession({
      canvas,
      panel: null,
      particleCapacity: 640,
      onError: vi.fn(),
      load: () => new Promise(() => undefined),
    });
    const listen = vi.fn<NonNullable<GameRenderer['listen']>>();
    const events = { on: vi.fn(() => () => undefined) };

    session.measureRenderer({ render: vi.fn(), listen }).listen?.(events);

    expect(listen).toHaveBeenCalledExactlyOnceWith(events);
  });

  it('keeps no overlay that loads after the run ended, and reports one that fails to load', async () => {
    let finish: (module: DebugOverlayModule) => void = () => undefined;
    const late = startDebugSession({
      canvas,
      panel: null,
      particleCapacity: 640,
      onError: vi.fn(),
      load: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    late.dispose();
    finish({ createDebugOverlay: createProbe });
    // Past every promise of the load.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(late.overlay()).toBeNull();

    const onError = vi.fn();
    const failure = new Error('offline');
    startDebugSession({
      canvas,
      panel: null,
      particleCapacity: 640,
      onError,
      load: () => Promise.reject(failure),
    });
    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
    });
  });
});
