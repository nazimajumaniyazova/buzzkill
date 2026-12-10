import type { ReadableStore } from '../state/store';

/** Whether a new version of the game is installed and waits to take over. */
export interface UpdateState {
  readonly waiting: boolean;
}

/** The updates of the game (ADR-0022): what waits, and the command that applies it. */
export interface Updates extends ReadableStore<UpdateState> {
  /** Lets the waiting version take over, which reloads the page; nothing when none waits. */
  readonly apply: () => void;
}

/**
 * Registers the service worker: `registerSW` of `virtual:pwa-register` in prompt mode. It calls
 * `onNeedRefresh` when a new version is installed and waits, and returns the function that lets
 * it take over.
 */
export type RegisterServiceWorker = (options: {
  readonly onNeedRefresh: () => void;
}) => (reloadPage?: boolean) => Promise<void>;

const NOTHING_WAITS: UpdateState = { waiting: false };

/** The updates of a page without a service worker: development, tests and previews' first load. */
export const NO_UPDATES: Updates = {
  getState: () => NOTHING_WAITS,
  subscribe: () => () => undefined,
  apply: () => undefined,
};

/**
 * Registers the service worker and follows its updates (ADR-0022). A new version never takes over
 * on its own: the worker waits, the menu says so, and the player's choice reloads the page. A run
 * in progress therefore always ends on the version it started with.
 */
export function createUpdates(register: RegisterServiceWorker): Updates {
  let state = NOTHING_WAITS;
  const listeners = new Set<() => void>();
  const update = register({
    onNeedRefresh: () => {
      state = { waiting: true };
      for (const listener of [...listeners]) {
        listener();
      }
    },
  });
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    apply() {
      if (state.waiting) {
        update(true).catch(() => undefined);
      }
    },
  };
}
