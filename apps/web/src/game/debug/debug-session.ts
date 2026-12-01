import type { GameLoopHost, Renderer } from '@buzzkill/engine';
import type { GameRenderer } from '@buzzkill/game';

import type { FrameOverlay } from '../draw-game';

/** What the overlay draws its hitboxes with: the engine renderer's rectangles. */
export type OverlayCanvas = Pick<Renderer<unknown>, 'fillRect'>;

/** Where the overlay writes its numbers: an element of the page. */
export interface DebugPanel {
  textContent: string | null;
}

export interface DebugOverlayOptions {
  readonly canvas: OverlayCanvas;
  /** `null` when the view has no panel: the numbers then go nowhere. */
  readonly panel: DebugPanel | null;
  /** The particles the run's pools hold at most. */
  readonly particleCapacity: number;
}

/** The overlay as the session drives it: the frame's timings, and what it draws (#278). */
export interface DebugProbe extends FrameOverlay {
  /** A frame of the loop ran: its timestamp from the display, and when its work began and ended. */
  frame(timeMs: number, startMs: number, endMs: number): void;
  /** The render of the frame took `ms`; heard before the frame ends. */
  rendered(ms: number): void;
}

/** The chunk of the overlay, `debug-overlay.ts`. */
export interface DebugOverlayModule {
  readonly createDebugOverlay: (options: DebugOverlayOptions) => DebugProbe;
}

/** Whether the page asks for the debug overlay: `?debug=1` (docs/architecture.md). */
export function debugRequested(search: string): boolean {
  return new URLSearchParams(search).get('debug') === '1';
}

export interface DebugSessionOptions extends DebugOverlayOptions {
  /** Hears an overlay that failed to load; the run goes on without it. */
  readonly onError: (error: unknown) => void;
  /** The clock of the timings, in milliseconds. Defaults to `performance.now`. */
  readonly now?: () => number;
  /** Loads the overlay's chunk. Defaults to importing it. */
  readonly load?: () => Promise<DebugOverlayModule>;
}

/** The debug overlay of one run, as the game view wires it. */
export interface DebugSession {
  /** For the drawer's `overlay` option: `null` until the overlay loads. */
  readonly overlay: () => FrameOverlay | null;
  /** The host with each frame of the loop timed, from its start to its end. */
  measureHost(host: GameLoopHost): GameLoopHost;
  /** The drawer with each render timed. */
  measureRenderer(renderer: GameRenderer): GameRenderer;
  /** Ends the session: an overlay that loads later is dropped. */
  dispose(): void;
}

/**
 * The debug overlay of a run at `?debug=1` (#278). Its chunk loads on its own; until then, and
 * when it fails, the run goes on without it. The game view calls this only when the page asks for
 * the overlay, so a run without it measures nothing and loads nothing more.
 *
 * The work of a frame is timed around the loop's callback, which updates the ticks due and then
 * renders, and the render around the drawer, so the update is the difference. The loop asks for
 * every frame with the same callback, which is wrapped once, so a frame makes nothing new.
 */
export function startDebugSession(options: DebugSessionOptions): DebugSession {
  const now = options.now ?? (() => performance.now());
  const load = options.load ?? (() => import('./debug-overlay'));
  let probe: DebugProbe | null = null;
  let live = true;

  load().then(
    ({ createDebugOverlay }) => {
      if (live) {
        probe = createDebugOverlay({
          canvas: options.canvas,
          panel: options.panel,
          particleCapacity: options.particleCapacity,
        });
      }
    },
    (error: unknown) => {
      options.onError(error);
    },
  );

  return {
    overlay: () => probe,
    measureHost(host) {
      let callback: ((timeMs: number) => void) | undefined;
      let measured: (timeMs: number) => void = () => undefined;
      return {
        ...host,
        requestFrame(onFrame) {
          if (onFrame !== callback) {
            callback = onFrame;
            measured = (timeMs) => {
              const start = now();
              onFrame(timeMs);
              probe?.frame(timeMs, start, now());
            };
          }
          return host.requestFrame(measured);
        },
      };
    },
    measureRenderer(renderer) {
      return {
        ...(renderer.listen === undefined
          ? {}
          : {
              listen: (events) => {
                renderer.listen?.(events);
              },
            }),
        render(view, alpha) {
          const start = now();
          renderer.render(view, alpha);
          probe?.rendered(now() - start);
        },
      };
    },
    dispose() {
      live = false;
      probe = null;
    },
  };
}
