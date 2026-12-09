import type { VitePWAOptions } from 'vite-plugin-pwa';

/**
 * The music's files, which an `<audio>` element streams (#161): `music-` starts their names.
 * Workbox tests it against the whole address of a request, and a same-origin one only.
 */
export const MUSIC = /\/assets\/music-[^/]+\.(?:ogg|m4a)$/;

/**
 * The service worker of the build (ADR-0022), which `vite-plugin-pwa` writes with Workbox's
 * `generateSW`.
 *
 * - **Precached**, at the first visit: the code, the atlases and the Ogg sound effects, about
 *   1.4 MB, so a later visit plays offline. Every file but `index.html` has a hash in its name.
 * - **Cached when asked for:** a WAV fallback, where the browser cannot play Ogg; and the music,
 *   in the one encoding this browser plays, which `keepForOffline` downloads whole at its first
 *   play. A cached track answers the `<audio>` element's byte ranges with `206`.
 * - **Updates** wait: no `skipWaiting` and no `clientsClaim`. `registerType: 'prompt'` tells the
 *   page a new version waits, and the menu lets the player take it, never a run.
 * - **The web manifest** is the file of #334 in `public`; the plugin writes none.
 */
export const OFFLINE: Partial<VitePWAOptions> = {
  registerType: 'prompt',
  // `main.tsx` registers it through `virtual:pwa-register`, in production builds only.
  injectRegister: false,
  manifest: false,
  workbox: {
    globPatterns: ['**/*.{js,css,html,webp,ogg,png,svg,webmanifest}'],
    // The music is kept when it first plays, below. Sentry's SDK loads with the first error a
    // page reports, which it could not send offline anyway (ADR-0021).
    globIgnores: ['**/music-*', '**/sentry-*'],
    navigateFallback: 'index.html',
    cleanupOutdatedCaches: true,
    runtimeCaching: [
      {
        // A RegExp, which the plugin copies into the worker; a function would lose its scope.
        urlPattern: MUSIC,
        handler: 'CacheFirst',
        options: {
          cacheName: 'music',
          // A range of a streamed answer is a 206, never kept; the whole file is a 200.
          cacheableResponse: { statuses: [200] },
          rangeRequests: true,
          expiration: { maxEntries: 2 },
        },
      },
      {
        urlPattern: /\/assets\/[^/]+\.wav$/,
        handler: 'CacheFirst',
        options: {
          cacheName: 'sounds',
          cacheableResponse: { statuses: [200] },
          expiration: { maxEntries: 16 },
        },
      },
    ],
  },
};
