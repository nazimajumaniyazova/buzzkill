interface KeepOptions {
  /** Whether a service worker controls the page: `navigator.serviceWorker.controller !== null`. */
  readonly controlled: boolean;
  readonly fetch: (url: string) => Promise<Response>;
}

/**
 * Keeps a file the page streams for offline play (ADR-0022): the music, whose `<audio>` element
 * asks for byte ranges, which the service worker cannot cache. A plain request of the whole file
 * goes through the worker, which caches the answer and from then on serves the element's ranges
 * from it. It costs one more download of the track, once, and nothing on a page without a worker.
 */
export function keepForOffline(url: string, { controlled, fetch }: KeepOptions): void {
  if (!controlled) {
    return;
  }
  fetch(url).catch(() => undefined);
}
