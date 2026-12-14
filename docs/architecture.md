# Architecture

Buzzkill is a browser game: a headless simulation drawn on a canvas, wrapped in a React shell.
This page is the map. The decisions behind it, with the alternatives that were rejected, live in the
[ADRs](adr/README.md).

The diagrams follow the [C4 model](https://c4model.com): **Context** (who uses the system and what
it talks to), **Container** (the runnable and deployable parts) and, from stage 3 on, **Component**
views of the engine and the game. A dashed box is in the code but waits for an account, and a
dashed arrow happens at build time or only in production; the table at the end says what exists
today.

## Level 1: system context

```mermaid
flowchart LR
  player([Player<br/>desktop or mobile browser])
  owner([Owner and contributors<br/>develop, review, release])

  subgraph buzzkill[Buzzkill]
    app["Web application<br/>static site: React shell + canvas game"]
  end

  vercel[Vercel<br/>hosting, a preview per pull request]
  github[GitHub<br/>source, CI, releases, issues]
  supabase[Supabase<br/>auth, leaderboard, replay verification]
  analytics[Umami Cloud<br/>cookie-less, aggregated gameplay events,<br/>no account yet]:::planned
  errors[Sentry<br/>unexpected errors, with source maps,<br/>no account yet]:::planned

  player -- "plays, submits runs" --> app
  owner -- "pushes, merges" --> github
  github -- "deploys main and previews" --> vercel
  github -- "deploys migrations and the function of main" --> supabase
  vercel -- "serves" --> app
  app -- "replays and scores, boards, sign-in" --> supabase
  app -. "events, from production builds" .-> analytics
  app -. "errors, from production builds" .-> errors
  vercel -. "source maps of production builds" .-> errors

  classDef planned stroke-dasharray: 5 5,color:#555
```

## Level 2: containers

```mermaid
flowchart TB
  subgraph browser[Browser]
    direction TB
    web["apps/web (@buzzkill/web)<br/>React shell: screens, menus, HUD, settings"]
    worker["service worker<br/>Workbox: the game offline, updates between runs"]
    ui["packages/ui (@buzzkill/ui)<br/>design system: tokens, themes, components"]
    art["packages/art (@buzzkill/art)<br/>art as code: sprites and the city as SVG"]
    game["packages/game (@buzzkill/game)<br/>simulation: entities, systems, rules, levels as data"]
    engine["packages/engine (@buzzkill/engine)<br/>loop, input, assets, audio, collisions, pools, RNG"]
    canvas[(Canvas 2D and Web Audio)]
    storage[(localStorage<br/>settings, achievements, best scores)]
  end

  subgraph supabase[Supabase]
    direction TB
    edge["Edge Function submit-run (Deno)<br/>packages/server (@buzzkill/server):<br/>plays the replay again with @buzzkill/game"]
    db[(Postgres<br/>profiles, runs, achievements,<br/>Row Level Security)]
  end

  web --> ui
  web -. "pnpm assets: atlases at build time" .-> art
  web --> game
  web --> engine
  game --> engine
  engine --> canvas
  web --> storage
  web -- "registers" --> worker
  web -- "replay and claimed score" --> edge
  edge --> db
  web -- "boards, profile, sign-in" --> db
  edge -- "same package, same commit" --> game
```

### Dependency rules

| From       | May import             | Never imports                                                   |
| ---------- | ---------------------- | --------------------------------------------------------------- |
| `apps/web` | `game`, `engine`, `ui` | internals of any package (`src/…`); `art`, except its scripts   |
| `game`     | `engine` (main entry)  | `engine/browser`, `ui`, `web`, React, the DOM                   |
| `engine`   | nothing in the repo    | `game`, `ui`, `web`, React                                      |
| `ui`       | nothing in the repo    | `engine`, `game`, `web`                                         |
| `art`      | nothing in the repo    | `engine`, `game`, `ui`, `web` (its tests read the game's sizes) |

The rules are enforced three times over:

1. **pnpm**: a package can only import what its `package.json` declares.
2. **dependency-cruiser** (`pnpm lint:repo`): `engine-is-standalone`, `engine-core-is-headless`,
   `game-depends-only-on-engine`, `ui-knows-nothing-about-game`, `art-is-standalone`,
   `web-loads-art-as-files` (only `apps/web/scripts` imports the art; the game loads atlases),
   `no-deep-imports` (other packages
   only through their declared entries), `no-circular`, `no-orphans`, `not-to-test`,
   `not-to-unresolvable`.
3. **ESLint and TypeScript** for `packages/game` and the main entry of `packages/engine`: no DOM lib in
   their `tsconfig.json`; the engine's DOM adapters (animation-frame host, keyboard, pointer
   buttons and stick, gamepad) live in `src/browser` behind the `@buzzkill/engine/browser` entry
   with a tsconfig of their own, and only `apps/web` imports them. For the game, ESLint also bans
   `window`, `document`, `fetch`, `Math.random`, `Date.now`, `performance.now` and transcendental
   `Math` functions, so the simulation stays headless and deterministic.

Packages export TypeScript source (`"exports": { ".": "./src/index.ts" }`); Vite consumes it
directly and there is no per-package build step.

## Level 3: components

### Engine

The engine is the reusable part: nothing in it knows Buzzkill. Its main entry compiles without the
DOM lib; everything that touches the browser sits behind `@buzzkill/engine/browser` and is
handed to the core through small interfaces, which is also how tests replace it.

```mermaid
flowchart TB
  subgraph core["@buzzkill/engine: headless core"]
    direction TB
    loop["loop<br/>fixed timestep, game loop, visibility pause"]
    input["input<br/>action input, key and gamepad bindings"]
    math["math<br/>seeded RNG (sfc32), deterministic sin and cos, clamp"]
    collision["collision<br/>AABB, spatial hash"]
    events["events<br/>typed event bus"]
    pool["pool<br/>object pool"]
    particles["particles<br/>bursts on an object pool"]
    hash["hash<br/>FNV-1a"]
    assets["assets<br/>loader with progress and typed failures"]
    render["render<br/>Renderer interface, Canvas 2D renderer, grid atlases,<br/>camera and screen shake, tint buffer"]
    audio["audio<br/>mixer with music and effects groups"]
    fit["canvas<br/>device-pixel-ratio fit and letterbox"]
  end

  subgraph adapters["@buzzkill/engine/browser: DOM adapters"]
    direction TB
    host["browser host<br/>requestAnimationFrame, Page Visibility"]
    sources["input sources<br/>keyboard, pointer buttons and stick, gamepad"]
    decoders["asset decoders<br/>fetch, ImageBitmap, decodeAudioData"]
    context["audio context<br/>created on the first gesture"]
  end

  host -- "GameLoopHost" --> loop
  sources -- "press and release actions" --> input
  decoders -- "AssetDecoders" --> assets
  context -- "AudioContextLike" --> audio
```

The renderer and the mixer are typed against the part of the 2D context and of Web Audio they use,
so they belong to the headless core even though only a browser runs them (ADR-0004).

### Game

The game is Buzzkill's rules as data plus pure systems over an ECS-lite world (ADR-0003). It
imports only the engine's headless entry, so the same build runs in the browser and in the
server function that verifies a replay (ADR-0009).

```mermaid
flowchart TB
  web["apps/web<br/>input sources, browser host,<br/>drawing code, audio mixer"]
  server["packages/server<br/>in the submit-run Edge Function"]

  subgraph game["@buzzkill/game"]
    direction TB
    api["createGame<br/>loop, input sampling, pushed HUD, recording"]
    replay["replay<br/>format with Zod, recorder, simulate, state hash"]
    simulation["simulation<br/>createSimulation, systems in a fixed order,<br/>pure rules, typed events"]
    world["world<br/>typed-array component stores,<br/>dense ids, deferred removal"]
    config["config and actions<br/>enemies, heroes, rules, action list"]
    achievements["achievements<br/>goals as data, counts over the events,<br/>hero unlocks"]
    daily["daily<br/>the seed and settings of the day's run"]
  end

  engine[("@buzzkill/engine<br/>headless entry")]

  web -- "settings, seed, input, host,<br/>renderer and audio ports" --> api
  api --> simulation
  api --> replay
  replay --> simulation
  simulation --> world
  simulation --> config
  api -- "the run's events, to followers" --> achievements
  web -- "today's run" --> daily
  server -- "simulate(replay)" --> replay
  game --> engine
```

- `createGame` is the only thing the shell calls: it drives the simulation with the engine loop,
  samples input once per tick, records the replay and publishes the HUD when a value changes.
- `simulate` replays a run without a loop, a DOM or a clock and returns the score and an FNV-1a
  hash of the whole state; a replay recorded in the browser gives the same hash.
- The world never draws itself: the shell's drawing code reads it through the `GameRenderer` port
  and interpolates between ticks. Effects that only draw, such as the particles, follow the run's
  events through the same port's `listen`, which can subscribe to them but not emit them (#156).
  So does the screen shake, which moves the camera of the whole frame (#157), and so do the flashes
  of hits, which tint the same sprite on a spare canvas (#159), and the hit-stop, whose frames draw
  nothing for a moment after a strong blow while the ticks go on (#158).
- The achievements follow the same events through `createGame`'s `followers` (#163): `ACHIEVEMENTS`
  in `packages/game` is data, each a goal and pure counts over the events and what the run has
  seen. The shell keeps the progress in `localStorage` under a versioned schema, in a store the
  shell itself does not subscribe to, so a counted insect renders nothing but a toast for news.
- Sounds and haptics are ports the run calls on its events, `GameAudio` and the optional
  `GameHaptics`: a hit on the hero plays the hit sound and, on a phone that can, a short vibration
  through the Vibration API (#162), and a rumble of every gamepad that can (#154). Without the port,
  where nothing can vibrate, the run is the same. A sound carries the x of its event; the shell
  places it between the speakers by that x and moves its pitch a little each time, on random
  numbers of its own, so the replay does not change (#161).

## Runtime data flow

```mermaid
flowchart LR
  input[Keyboard, touch, gamepad] -->|actions such as moveUp, fire, pause| sim
  subgraph tick[Fixed-step simulation, packages/game]
    sim["tick n to tick n+1<br/>integer tick counter, seeded RNG, fixed dt"]
  end
  sim -->|state| render["Renderer<br/>canvas, interpolated between ticks"]
  sim -->|changed values only| hud[HUD store]
  hud -->|useSyncExternalStore| react[React screens and HUD]
  input -->|recorded per tick| replay["Replay<br/>seed, hero, mode, inputs"]
```

- **Simulation time is a tick counter.** The engine loop advances the simulation in fixed steps
  (60 Hz is the working assumption) and renders in between with interpolation, so game speed does
  not depend on the monitor's refresh rate. The tab pausing on `visibilitychange` is an engine
  concern, not a game concern.
- **Input is an abstraction of actions, not keys.** Keyboard, touch and gamepad all produce the same
  action set, which makes key remapping and replays trivial: a replay stores only the changes of the
  pressed-action set per tick together with the seed.
- **Determinism** (ADR-0009, stage 3): the same seed and input sequence must produce bit-identical
  results in every browser and in Node or Deno. That is what lets the leaderboard verify a claimed
  score by re-running the replay on the server with the same `@buzzkill/game` build.
- **HUD updates are pushed, not polled.** The simulation publishes score, lives and ammo to a small
  external store only when a value changes; React subscribes with `useSyncExternalStore` and
  selectors, so a 60 Hz simulation never causes 60 React renders per second. Each value of the
  HUD subscribes through its own selector (`useGameHud`, #109): a shot renders the ammo and
  nothing else, and the shell, the canvas and the HUD frame do not render during play. A test
  under the React Profiler API counts this over ten seconds of play: 32 publications, 32 commits,
  no render of `App`, `GameView` or `GameHud`.

### State layers

| State                                                            | Lives in   | Tool                                                                                                                  |
| ---------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------- |
| Simulation (positions, enemies, projectiles)                     | `game`     | Mutable structures, no reactivity; updated every tick                                                                 |
| Application flow (menu, hero select, playing, paused, game over) | `apps/web` | Typed state machine of our own: `transition(state, event)` and a store read through `useSyncExternalStore` (ADR-0006) |
| HUD (score, lives, ammo)                                         | bridge     | `game.subscribe` and `game.getHud` read through `useSyncExternalStore`, one selector per value (#109)                 |
| Settings (volume, theme, motion, game speed, controls, language) | `apps/web` | The same store, a Zod schema with `version` and migrations, `localStorage` (ADR-0006, #110)                           |
| Strings of the current language                                  | `apps/web` | A typed dictionary per language with `Intl` formatters, one React context value per language (ADR-0013, #111)         |
| Loading of the game (code and files)                             | `apps/web` | A store of its own beside the flow: `idle`, `loading`, `codeFailed`, `assetsFailed`, `ready` (#112)                   |
| Announcements for screen readers                                 | `apps/web` | The latest message in a small store, read by two live regions that stay in the page (#114)                            |
| Server state (leaderboard, profile)                              | `apps/web` | TanStack Query (#257)                                                                                                 |
| URL                                                              | `apps/web` | `?seed=` for reproducible bugs and demos, `?debug=1` for the debug overlay (#278)                                     |

### Application flow

The flow is a state machine of our own (ADR-0006): `transition(state, event)` in
`apps/web/src/state/machine.ts`, held by a store that React reads through `useSyncExternalStore`.
The flow starts on the menu, before the game has downloaded; `menu` says which of its panels is
open (the main menu, the settings or the help). `loading` holds the run the player chose while the
game finishes loading; the six run states carry the loaded assets, the run and the time of day
on screen, which the page's theme follows. `levelCleared` is the screen between levels, where the
game waits for `nextLevel`, and the two final states carry the result and the replay of the run,
so a pause dialog on the menu or a game over without a run cannot be written. `watching` plays
that replay over the finished run (#219): the finished game stays mounted, hidden and paused, and
`back` returns to its very state. `storedReplay` plays the replay of a run of the boards by its
id: `watchRun` fetches the replay, `replayFetched` or `replayFailed` answers, the game loads if it
has not, and `back` returns to the boards. A page opened at `/replay/:runId` starts there, and
`back` leads to the main menu; the address shows that link while the replay is on screen. `failed` is the error screen of a run that stopped on an
unexpected error. `gameLoaded` is the end of the loading; `gamePaused`, `gameResumed`,
`levelCleared` and `runEnded` are what the game reports through the bridge, and `replayTime` is
the time of day of the replay's level; `runFailed` comes from the error boundary around the run;
the other events are the player's actions. A test keeps this diagram honest: it must name every state and draw exactly the
transitions of the table.

```mermaid
stateDiagram-v2
  [*] --> menu
  [*] --> storedReplay: the link /replay/:runId
  menu --> menu: openSettings, openHelp, openAchievements, openBoards, back
  menu --> heroSelect: selectHero, selectDaily
  heroSelect --> menu: back
  heroSelect --> loading: play
  loading --> heroSelect: back
  loading --> playing: gameLoaded
  playing --> paused: pause, gamePaused, gamepadLost
  paused --> playing: resume, gameResumed
  playing --> levelCleared: levelCleared
  levelCleared --> playing: nextLevel
  playing --> victory: runEnded (won)
  playing --> gameOver: runEnded (lost)
  victory --> playing: play
  gameOver --> playing: play
  playing --> menu: quit
  paused --> menu: quit
  levelCleared --> menu: quit
  victory --> menu: quit
  gameOver --> menu: quit
  victory --> watching: watchReplay
  gameOver --> watching: watchReplay
  watching --> watching: replayTime
  watching --> victory: back
  watching --> gameOver: back
  watching --> menu: quit
  playing --> failed: runFailed
  paused --> failed: runFailed
  levelCleared --> failed: runFailed
  victory --> failed: runFailed
  gameOver --> failed: runFailed
  watching --> failed: runFailed
  menu --> storedReplay: watchRun
  storedReplay --> storedReplay: replayFetched, replayFailed, watchRun, gameLoaded, replayTime
  storedReplay --> menu: back
  storedReplay --> failed: runFailed
  failed --> menu: restart
```

### Errors

Expected failures are results the player sees: a file that did not load, a chunk that did not
download, broken settings in storage. Unexpected errors go to an error boundary and leave through
one function, `reportError` in `src/errors/report-error.ts` (#113). It writes them to the console
and, in a production build given a DSN, sends them to Sentry (ADR-0021): the SDK is a chunk of its
own that loads with the first error, with a client of its own and no global handler, and sends no
user, cookie, query or breadcrumb. The production build uploads its source maps and ships none.

- **Around the run.** The game view, the HUD and the run's dialogs sit in an `ErrorBoundary`. When
  one of them throws, the boundary reports it and sends `runFailed`: the flow leaves the run states
  for `failed`, the game view unmounts and disposes the run, and the error screen says in plain
  words that the run stopped. Restart, Escape and the gamepad's B send `restart`, back to the menu.
  An error in a frame of the loop happens outside React; the game view keeps it and throws it in
  its next render, so this boundary sees it too. A run that fails to start releases the listeners it
  had added before the error goes on.
- **At the root.** `Root` puts the whole shell in a second boundary for what no closer one catches.
  Its error screen speaks the language of the page's `lang`, and Restart mounts a new boundary and
  a new shell, whose machine starts on the menu and whose settings come back from storage.
- **Outside the boundaries.** `main.tsx` sends React's uncaught and recoverable errors and the
  window's `error` and `unhandledrejection` events through `reportError` too. A boundary reports
  what it catches itself, so React's own console message for those is turned off.

### Accessibility in play

What a run does for players who do not see the canvas, who are bothered by motion, or who need
more time (#114).

- **Announcements.** `src/announcer.tsx` keeps two live regions in the page on every screen, a
  polite one and an assertive one, so a region never appears together with its text. During a run,
  `announceRun` reads the HUD the game pushes and says the start of the level, each life lost and
  a level complete politely, and game over at once. It renders nothing itself: only the regions do,
  together with the HUD value that changed, so the render budget of the HUD holds. With NVDA, the
  dialog of a cleared level or of game over takes focus at the same moment, and NVDA speaks the
  dialog instead of the announcement. Both stay (#371): the dialog's name and description carry
  the same words, so nothing is lost, and the announcement still speaks for a reader that does not
  drop it. A pass with VoiceOver would show whether one says both.
- **Motion.** The setting is the system's `prefers-reduced-motion`, reduced or full. The shell
  puts it on the root element as `data-motion`, and the design system's motion tokens drop to zero
  under reduced motion, or under the system's preference unless the player chose full. The
  parallax background of stage 6 slows down and the screen shake of stage 7 stays off under the
  same setting; both are acceptance criteria of those stages.
- **Interface motion.** The score bounces when it rises, a lost life blinks, the screens and the
  dialogs fade in (#160). These animations live in CSS on the motion tokens, so the same setting
  stops them; Stylelint rejects a duration or an easing curve of a file's own. A blink lasts the
  slow duration, 400 ms, so a lost life flashes 2.5 times a second, under the three of WCAG 2.3.1,
  and a test keeps it so. The HUD restarts an animation through the key of the value's element,
  counted in the render, so it still commits once per changed value (#109).
- **Forced colors (#312).** Under a Windows contrast theme the system replaces the page's colors
  and drops its shadows. The design system draws again, in system colors, what a fill or a shadow
  alone showed: the switch's track and thumb, the selected tab, a disabled menu item or option.
  The States story of Storybook checks every state, and `pnpm test:storybook` runs every story
  with forced colors emulated too. The game's canvas is not forced: its pixels stay the game's.
- **Color vision (#313).** Nothing that matters rests on a color alone: the insects differ by
  silhouette and follow the same rules, the power-ups by shape, which the help names, and the
  queen's rage by the lightness of her stripes, a frown, and a red bar with light stripes. The
  `color-vision` script of the web app shows the game under simulated protanopia, deuteranopia and
  tritanopia; `docs/assets.md` records the check.
- **Pace.** The game speed is 100 %, 75 % or 50 %. `pacedHost` gives the loop a frame clock that
  runs at that speed, so the same ticks with the same `dt` come further apart; the simulation, the
  replay and its hash are those of normal speed. The run carries its speed, and only runs at 100 %
  enter the leaderboard (ADR-0014).
- **Focus follows the screen (#310).** The button that changes the screen leaves the page with it,
  so `useScreenFocus` in `src/screen-focus.ts` moves focus to the new screen's heading, or into the
  game during a run and to the replay's region while one plays. The game's canvas has the role
  `application`, so a screen reader gives it the keys: NVDA leaves browse mode there by itself,
  which it did not do on the region (#369). Dialogs take focus themselves (`showModal()`), and a
  screen that loads on demand is waited for. `e2e/keyboard.spec.ts` goes through the menus, a run,
  its pause and end and the replay with Tab, Enter and Escape alone, and checks where focus lands
  at each step. The help screen's "In the menus" tells players the keys.
- **Zoom and narrow screens (#311).** Every screen of the shell reflows at 320 CSS pixels wide
  (WCAG 1.4.10) and at 200% zoom of a 1280 × 720 window, 640 × 360 CSS pixels (WCAG 1.4.4): it
  scrolls only up and down, and a key cap never breaks over two lines. `e2e/reflow.spec.ts` checks
  the menu, the help, every tab of the settings and the hero select at both sizes. The run is a
  canvas that fits the window and is not part of it. Screenshots of the help before and after:
  [`docs/accessibility/`](accessibility/).
- **Checked by axe, three ways (#308).**
  - In jsdom, the unit test of every screen, dialog and view runs vitest-axe; jsdom has no layout,
    so contrast is not checked there.
  - In Storybook, every story of the design system is an accessibility test (#77).
  - In the built app, `e2e/accessibility.spec.ts` walks every screen a player reaches without a
    backend, in the light and the dark theme, and runs axe-core on the real layout once the
    screen's fade has ended, at WCAG 2.2 A and AA. Lighthouse CI asserts its accessibility score
    of 1 on every preview (#286). The screen between levels, the victory, the error screen and the
    boards are left to jsdom: reaching them takes a level, the campaign, a crash or a backend.
  - The first walk found one violation, of WCAG 2.5.3: the key cap of Escape printed "Esc" in a
    button named "Escape", which voice control would not match. A key cap now prints only
    symbols, such as the arrows, and a word only when it is the key's name, as a test holds.
- **Played with a screen reader (#309).** Tools find what a page declares, not what a player
  hears. [`docs/accessibility/screen-reader.md`](accessibility/screen-reader.md) is the checklist
  of a pass with NVDA: each screen, what to do and what the reader should say. Its table records
  each pass, with the reader, the browser and the date. The owner played it with NVDA 2026.3.2 in
  Chrome 158 on Windows 11, in English, three times from 2026-12-12 to 2026-12-14. The first pass
  found that the game took no keys until NVDA left browse mode by hand (#369) and that each
  settings tab was read twice (#370), both fixed in v1.0.1. It also found that NVDA drops an
  announcement under a dialog that says the same words (#371), kept as the announcements above
  say. The third pass, on v1.0.1, passed every step. VoiceOver, Firefox and the Russian
  dictionary have not been played with a reader yet.

### Loading on demand

The menu is the first thing on screen; the code of a run and its files download after it (#112).
The main chunk holds the shell: React, the design system, the screens, the settings, the
dictionaries and the small part of the game they read (the actions, the default keys, the rules).
The game chunk holds the rest: the game view with `createGame`, the simulation, the loop, the
renderer, the input sources and the HUD, the drawing code, the asset manifest and its loading.
`src/game/import-chunk.ts` is the only door to it, a dynamic `import()`, and dependency-cruiser
rejects a static import of its modules from the rest of the shell. The menus and the game view
both import the barrels of `@buzzkill/game` and `@buzzkill/engine`; both packages declare
`"sideEffects": false`, so the bundler leaves out of the main chunk every module the menus do not
use.

The game loader (`src/state/game-loader.ts`) is a store apart from the flow, because loading goes
on while the player moves between screens: `idle`, `loading` with the progress of the files,
`codeFailed`, `assetsFailed` and `ready`. Hovering or focusing Play starts it, and so do the Play
click, which touch screens give without a hover, and Start. When the player starts a run before
it is ready, `loading` shows the progress; when it is ready, the run starts without a wait.
`React.lazy` renders the game view from the same chunk, so the code downloads once. A failed file
can be loaded again; a missing chunk, which is what an old page meets after a new deploy, needs
a reload of the page.

The loader creates the page's audio context in the main chunk, before any gesture, so that the
sounds can be decoded on it. Start resumes it inside the click, which every browser accepts as the
gesture that starts audio, even when the game has not finished loading yet.

### Offline and updates

A production build has a service worker (ADR-0022, #335), which `vite-plugin-pwa` writes with
Workbox from `apps/web/scripts/offline.ts`. At the first visit it precaches the page, every chunk but
Sentry's SDK, which could send nothing offline, the atlases, the Ogg sounds and the icons of the web
manifest; from the next visit on, the page and the game load from it, with
or without a network. Two kinds of file are cached when first asked for instead: a WAV fallback,
which only a browser without Ogg loads, and the music. The `<audio>` element asks for the music in
byte ranges, whose `206` answers the worker does not keep, so at the first play of a track
`src/offline/keep-offline.ts` asks for the whole file once, and from then on the worker answers
the element's ranges from it. The backend is never cached: offline, its requests fail as they
did, the boards say so and the runs wait in their queue (#220).

A new deploy reaches a player as a new worker, which installs in the background and then waits:
no `skipWaiting`, no `clientsClaim`. `main.tsx` registers the worker through
`virtual:pwa-register` and hands `src/offline/updates.ts` to the shell, whose menu says that a new
version is ready and offers **Update now**. The run screen never shows it, so a run always ends on
the version it started with. Update now lets the new worker take over, which reloads the page;
until then, the old worker keeps the old chunks, so an old page no longer meets a missing one.
The development server has no worker.

## What exists today

Stages 1 to 11 are done, and stage 12, the showcase, is under way: the 2023 game rebuilt as an
engine and a deterministic simulation, a React shell on a design system of its own, the art as
code, a backend that checks every record, accessibility and security, and tests from units to
two browser engines. Dashed elements in the diagrams are wired into the code but wait for an
account: Umami and Sentry.

| Container         | Today                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | The application state machine with its store and the bridge from the game (#107); the screens on the design system (#108), every string from a typed dictionary in English and Russian that follows the language setting without a reload (ADR-0013, #111): the main menu, the hero select, the settings (sound, theme, language, difficulty and the keys, saved in `localStorage` under a versioned Zod schema with migrations, #110) and the help with the player's controls, with the gamepad moving focus between the controls; the menu before the game, whose code and files load as a chunk of their own from the first hover or focus of Play, with a loading screen for progress and failures (#112); error boundaries at the root and around the run with an error screen and Restart, every unexpected error reported through one function (#113); live announcements of the run for screen readers, a motion setting over `prefers-reduced-motion` and a game speed that keeps the ticks (#114, ADR-0014); the game through `createGame` with the Canvas 2D renderer, Web Audio, keyboard and gamepad (#64); the React HUD with one subscription per value (#109) and the pause, level-complete and game-over dialogs on `Dialog`; the asset pipeline `pnpm assets`, which rasterizes the art into WebP atlases, writes WAV fallbacks for the Ogg sounds and generates a typed manifest that a test keeps up to date (ADR-0016, #133); the city behind the run in parallax layers, four times slower under reduced motion from the setting or `prefers-reduced-motion` (#133); the level in the HUD, the screen between levels where the game waits for the player, the theme that follows the time of day as the levels change it, and the victory after the sixth level (ADR-0017, #150); particles that follow the run's events, sparks and debris in front of the insects, dust and trails behind them, with a switch in a new Effects tab of the settings and fewer, shorter ones under reduced motion (#156); a screen shake on a hit on the hero, explosions and the queen's moments, with a switch of its own and none under reduced motion (#157); white flashes on hits, at most three a second, a squash of the hero when firing and a stretch of bobbing insects, each with a switch (#159); a hit-stop that holds the picture for 50 to 80 ms on a blow to the hero and on the queen's rage and fall (#158); a short vibration on a blow to the hero, with a switch shown only where the device can vibrate (#162); a gamepad that rumbles on the same blow under the same switch, and a run that pauses when its gamepad disconnects, with the pause saying why (#154); achievements counted from the run's events, kept on the device, a toast for each one earned and their list with progress in the menu (#163); the daily challenge in the menu, one run a day for everyone from the UTC date, by day at the normal difficulty, with this device's best score of the day under its button (#165); Sam and Leo on the hero select, disabled with the achievement that unlocks each under their names until it is earned (#164); each finished run sent to the server as an anonymous player and kept in a queue in `localStorage` until the server has it, in a build with a backend only (#220); the boards of each difficulty and of today's daily challenge, each player's best run at 100 % with the player's own record at any speed, read with TanStack Query in a chunk of their own (#220), with the player's runs still waiting in the queue where the server will rank them (#220), and under them the player's nickname, which a player who has sent a run picks in a dialog and the boards show at once (#217), and the link of an anonymous player to GitHub, or a sign-in with it on another device, through GitHub's page and a code the game exchanges itself (#217); the device's achievements and the player's account joined into one set on load and after each run the server stores, each at its earlier time, so the heroes follow (#221); a Watch button on each row of the boards, which plays the run's replay, read by its id and unzipped in the browser, with the code that reads it downloaded only then, and its link at `/replay/:runId` (#219); a manifest, icons and a favicon, so the game can be installed (#334); a service worker that keeps the game for offline play after one visit and offers a new version in the menu, never during a run (ADR-0022, #335); unexpected errors through `reportError` to Sentry, and the page's vitals to Umami, from production builds (ADR-0021, #332, #333) |
| `packages/engine` | Fixed-step loop (#33); seeded RNG, deterministic trig, AABB + spatial hash, pools, event bus, canvas fit (#37); action input for keyboard, touch and gamepad (#34); asset loader with progress, grid atlases and the Canvas 2D renderer (#35, #63); Web Audio mixer with volume groups (#36); particles on an object pool, bursts checked once where they are defined, and rectangles with an opacity (#156); screen shake by trauma with its own smooth noise, and a camera for each frame that zooms in just enough to keep the edges covered (#157); sprites tinted on a spare canvas, so a flash needs no second sprite (#159)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `packages/game`   | Headless simulation: ECS-lite world, systems, enemies and rules as data (#38, #39); game actions and bindings (#34); `createGame` with injected dependencies and a pushed HUD (#40); replay recording, the Zod-validated replay format, `simulate` and golden replays (#41); a campaign of six levels as data, in waves, with the sun setting or rising between levels, won by clearing the sixth (ADR-0017, #150); easy, normal and hard as presets that bend those numbers, recorded in the replay (format 2, #155); power-ups that destroyed enemies drop (#151); the queen wasp who ends the third and the sixth level, her phases a pure state machine (#152); where a shot strikes in the hit events, and the run's events for the renderer to follow (#156); the daily challenge's seed from the UTC date, recorded in the replay (format 3, #165).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `packages/server` | The verification of a run (ADR-0007, #218): `verifySubmission` reads a submitted replay of at most 128 KiB, plays it again with `game` for at most 15 minutes of ticks, and accepts it only when it reaches the score, level, ticks and state hash the client claimed; the submit-run handler stores what it accepts through Supabase's REST APIs. `fetch`, gzip and the clock come in from the Edge Function, so the package runs and is tested in Node                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `packages/ui`     | Design tokens in three layers from one TypeScript source (#74), rendered to the `@buzzkill/ui/tokens.css` export; the day and night themes with the user's preferences (#75); Storybook with the token and theme docs (#76); the layout and text primitives `Stack`, `Inline`, `VisuallyHidden` and `KeyHint` (#78), styled with CSS Modules whose class types `cmk` generates; `Button`, `IconButton`, `Dialog`, `Menu`, `Switch`, `Slider`, `RadioGroup`, `Tabs` and `Toast`, each after its WAI-ARIA pattern with a controlled and an uncontrolled mode (#79 to #84); the Accessibility page with every pattern, the focus rules and a keyboard walkthrough, guarded by axe and a focus-style test (#77)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `packages/art`    | The game's art as code (ADR-0015, #132): six insects, four heroes with a jetpack and a blaster (Mike, Julie, and Sam and Leo, whom achievements unlock, #164), the fire and smoke explosions in the game's 9 frames, the shot, and the city by day and by night in five layers that tile for parallax; each frame a pure function to SVG in the frame size of the game configuration, checked by tests; `pnpm --filter @buzzkill/art sheet` renders every frame to a PNG. Since #133 the game draws it from the atlases of `pnpm assets`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `packages/config` | `tsconfig.base.json`; the Vitest presets (`node`, `jsdom`), with a fixed fast-check seed in CI and `FC_SEED` to replay another (#328); `gameVersion()`, the version of the simulation that a build plays (ADR-0009); the audit of the dependencies (#319)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Supabase          | The schema of `supabase/migrations`: runs, profiles and achievements under Row Level Security, the rules of a nickname, the log of suspicious runs, at most an hour of play sent in an hour (#235) and the merge of a device's achievements into an account's (#221), tested with pgTAP in CI; the submit-run Edge Function, which plays a run's replay again before it stores it (#218); both deployed to the hosted project once CI passes on main                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Umami Cloud       | The analytics of ADR-0019 (#223): the game counts six events, the start of a run, each level reached, a death with its level and its cause, the queen defeated, a daily run and a replay watched, and the page's LCP, INP and CLS once per page view (ADR-0021, #333), as one `fetch` per event from its own code, without cookies or anything about the player; nothing is sent from a build without a website id, or under Do Not Track or Global Privacy Control; the built page may connect only to its own origin, its backend and the analytics (`connect-src`). The account does not exist yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Sentry            | Errors of production builds (ADR-0021, #332): `reportError` sends each unexpected error, where it was seen and its component stack, through an SDK that loads with the first error; nothing is sent without a DSN, and nothing that names the player. The production build on Vercel uploads its source maps and ships none. The account does not exist yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

Stage 2 imported the original engine from the team project as `packages/game/src/legacy/` with its
history and pinned its behavior with characterization tests. Stage 3 rebuilt it as the engine and
the simulation above and deleted the folder (#42); the 2023 commits stay in the git history, and
the simulation, replay and golden tests now pin the behavior.

## Read next

- [Architecture Decision Records](adr/README.md): monorepo tooling, UI framework, entity model,
  rendering, determinism and replays, hosting, releases, benchmarks in CI.
- [Threat model](threat-model.md): what is protected against which attacks, with the defense and
  the test of each, and the risks accepted.
- [CONTRIBUTING](../CONTRIBUTING.md): how to run the project and how changes get in.
- [CLAUDE.md](../CLAUDE.md): the rules AI coding agents follow in this repository.
