# ADR-0022: Playing offline, and updating between runs

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Nazima Jumaniyazova

## Context

Plan stage 11, item 5 (#335) asks for an offline mode through a service worker, an installable
game, and an update that never breaks a run in progress: a new version applies after the run's
end. The tool is the owner's choice: `vite-plugin-pwa` or Workbox by hand.

What a service worker would have to serve, from the production build (3.3 MB):

| Files                                    | Size            | Loaded                                                    |
| ---------------------------------------- | --------------- | --------------------------------------------------------- |
| JavaScript (6 chunks), CSS, `index.html` | 0.72 MB         | the menu first, the game and replays on need              |
| Atlases (12 WebP)                        | 0.60 MB         | with the game chunk (#112)                                |
| Sound effects (5 Ogg)                    | 0.07 MB         | with the game chunk                                       |
| Their WAV fallbacks (5)                  | 0.28 MB         | only where Ogg does not play                              |
| Music, one track (Ogg or M4A)            | 0.79 or 0.87 MB | streamed by an `<audio>` element at the first play (#161) |

Facts that limit the design:

- **Hashed files.** Every file but `index.html` has a content hash in its name, so it never
  changes under the same URL.
- **Streamed music.** An `<audio>` element asks for its file in byte ranges. A cached response has
  to answer a `Range` request with `206 Partial Content`, or the music does not play offline.
- **Routes.** `/replay/:runId` is a route of the app (#219), so a navigation offline must get
  `index.html`.
- **The backend.** Requests to Supabase and to the analytics are not the service worker's: the
  run queue already keeps runs offline and sends them later (#220, #222).
- **The content security policy (#314).**
  - The worker's script falls under `script-src 'self'`, which already allows it.
  - The manifest falls under `manifest-src 'self'`.
- **Updates.** A run must never change version halfway: the replay carries its `gameVersion`, and
  the server refuses a run of an older version (#218).

## Options

### A. `vite-plugin-pwa` with Workbox's `generateSW`

The plugin writes the service worker and the precache manifest from the build, generates the web
manifest, and gives a virtual module with `registerSW` and a "need refresh" callback for
`registerType: 'prompt'`.

- **Pros.**
  - Little code.
  - Workbox's precaching, cache versioning and cleanup are well tested.
  - The prompt mode fits "update after the run": the app is told a new version waits, and calls
    `updateServiceWorker()` when it chooses.
  - Version 1.3 supports Vite 8.
- **Cons.**
  - A new dependency that brings `workbox-build` and its own tree into the build tools.
  - Workbox's runtime adds about 10 to 15 kB to the worker. The worker is not part of the page's
    bundle.
  - The range requests of the music need the `workbox-range-requests` plugin and some
    configuration.
  - The plugin's own manifest would duplicate the one #334 makes, or replace it.

### B. Workbox by hand: `injectManifest` and `workbox-window`

Our own worker file uses Workbox's modules (precaching, routing, range requests), and a build step
injects the precache list.

- **Pros.**
  - Full control of every route, with Workbox's tested pieces.
  - `workbox-window` gives the same update events as A.
- **Cons.**
  - More configuration than A.
  - Still several Workbox packages as dependencies.
  - The build step is ours to keep working with Vite's output.

### C. A service worker of our own

About 150 lines with no dependency:

- **Precaching.** A small Vite plugin writes the list of the build's files and its version into
  the worker.
- **Serving.** Hashed files are served cache-first. `index.html` is served network-first, with
  the cache as fallback. A `Range` request is cut from the cached response. Other origins are left
  alone.
- **Updating.** The new worker waits (no `skipWaiting`) until the app tells it to take over.

- **Pros.**
  - No dependency, in line with the build's own scripts for the budgets (#285) and the assets
    (ADR-0016).
  - Every behavior is ours to test and to explain.
- **Cons.** Correctness is ours: cache versioning, cleanup of old caches, partial responses, a
  failed install, a worker stuck on an old version. These are the bugs Workbox has already fixed,
  and a broken service worker can keep players on an old version until it is fixed.

## The update between runs, whatever the tool

1. The new version's worker installs in the background and waits.
2. The app learns that it waits:
   - in A, from `onNeedRefresh`;
   - in B and C, from the registration's `waiting` worker.
3. **In the menu,** a toast says a new version is ready, with a button to reload.
4. **During a run,** the app says nothing and asks the worker to take over only once the player
   is back in the menu.
5. An open replay of the old version keeps playing; the next page load plays the new one.

End-to-end tests:

- **Offline.** Visit once, go offline, reload, then play a run and the music.
- **An update.** A second build served under the same origin, with a run in progress, checks
  that the run ends on its own version.

## Recommendation

**A, `vite-plugin-pwa`,** in prompt mode, with `generateSW`:

- **Precached,** about 1.4 MB: the code, the atlases and the Ogg sound effects. The WAV
  fallbacks are cached at runtime where the browser asks for them.
- **Music:** cached at its first play, in the one format the browser picks, and served by a
  runtime route with `workbox-range-requests`; offline before that first play, the game is silent
  but plays.
- **Manifest:** the one of #334, kept by the plugin as is.

It gives tested precaching and updates for one dependency in the build tools, and the update
timing stays in our code.

C is the alternative if the owner prefers no dependency over less code to own. It is affordable
because the build is small and has only hashed files, but it should get the same end-to-end
tests.

## Decision

The owner chose **A** on 2026-12-09 and agreed to the dependency `vite-plugin-pwa`, with the
Workbox modules it brings.

- **`generateSW` in prompt mode.** The plugin writes the service worker at build time; the app
  registers it and decides when a waiting version takes over, as "The update between runs"
  describes.
- **Precached:** the code, the atlases and the Ogg sound effects, about 1.4 MB.
- **Cached at runtime:** the WAV fallbacks where the browser asks for them, and the music at its
  first play, served with range requests.
- **The manifest** stays the file of #334; the plugin does not write one.

How #335 builds it, where it differs from the text above:

- **The plugin is version 2.0.0**, the current one on 2026-12-09, rather than 1.3. Its
  `registerSW` loads `workbox-window` after the page, a chunk of 2.2 kB in gzip.
- **The menu shows a status line and an Update now button**, rather than a toast. A toast
  disappears on its own, which would leave some players too little time to act on it
  (WCAG 2.2.1). The line stays in the menu until the player updates, and the run screen never
  shows it.
- **The music** is cached through one request for the whole file at its first play, since the
  `<audio>` element asks for byte ranges and the worker keeps no `206` answer.
- **The end-to-end test of an update** changes the bytes of the built worker rather than serving
  a second build. The browser compares them at each load.
- **Installability** is checked in Chromium through the DevTools Protocol. Lighthouse 12 no longer
  has the PWA audit.

## Consequences

- **A first visit downloads about 1.4 MB more** in the background, after the page is ready. A
  later visit, online or offline, starts from the cache.
- **The game is installable** (#335), since it now has a service worker as well as the manifest.
- **The content security policy needs no change:** `worker-src` falls back to `script-src 'self'`,
  and the worker is served from the site.
- **Two end-to-end tests** cover the offline visit and the update during a run.
- **A deploy reaches a player** at their next visit to the menu, not in the middle of a run.
