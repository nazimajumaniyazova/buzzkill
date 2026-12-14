# Learning log

The owner's notes, written at the end of every stage of the project plan. The answers are the
owner's own words; whoever helps with the project only records them. They are the raw material for
interview stories.

Every stage answers three questions:

1. What did I learn?
2. What was hard?
3. What would I do differently?

Every accepted ADR gets a story draft in STAR format (Situation, Task, Action, Result), with numbers
where there are any. The drafts collect the facts of the decision; the owner rewrites them in her
own words before telling them. [interview-stories.md](interview-stories.md) picks seven of them to
prepare for an interview.

## Stage 1 — Foundation

_To be filled in when the stage is complete._

### What did I learn?

### What was hard?

### What would I do differently?

### STAR stories

#### ADR-0001: Monorepo tooling

- **Situation:**
- **Task:**
- **Action:**
- **Result:**

#### ADR-0002: UI shell framework

- **Situation:**
- **Task:**
- **Action:**
- **Result:**

#### ADR-0010: Hosting and preview deploys

- **Situation:**
- **Task:**
- **Action:**
- **Result:**

#### ADR-0011: Changelog and releases

- **Situation:**
- **Task:**
- **Action:**
- **Result:**

## Stage 2 — Legacy import

_The stage had no ADR: it imported the 2023 engine with its history (24 commits, rewritten to
Conventional Commits with an "Imported from" trailer), quarantined it from the tooling, and pinned
its behavior with 32 characterization tests that were deleted again with the code in stage 3._

### What did I learn?

### What was hard?

### What would I do differently?

## Stage 3 — Engine refactor

_Completed on 2026-11-05 with release v0.1.0. The three answers are the owner's; the STAR drafts
below are facts gathered from the pull requests of the stage (#54 to #72)._

### What did I learn?

### What was hard?

### What would I do differently?

### STAR stories

#### ADR-0003: Entity model of the simulation

- **Situation:** The 2023 engine was classes: six enemy classes that differed only in numbers and
  sprites, a fresh allocation for every projectile and explosion, an update order that was whatever
  the methods happened to call, and nothing testable without a canvas, `Image` and `Audio`.
- **Task:** Rebuild the simulation so that it runs without a browser, allocates nothing per tick
  and updates in a fixed order, without taking on an ECS framework the game does not need.
- **Action:** A hand-written ECS-lite: entities are integer ids, every component is a typed array
  sized once, live ids sit in a dense list in spawn order, removals are deferred to the end of the
  tick and done by swap-remove. Eight systems run in a fixed order; enemies are two lists of three
  data configs validated with `satisfies`; a double loop replaced the spatial hash for collisions
  because the benchmark showed it faster below 200 entities.
- **Result:** The simulation runs in Node with no DOM. The package has 99 % statement coverage and
  property-based tests over whole runs. One tick at steady load costs 0.016 ms under Vitest, and a
  three-minute run of 10 800 ticks costs 89 ms when bundled. Enemies, heroes and rules are data, so
  stage 7 can add kinds and levels without new classes.

#### ADR-0004: Rendering technology

- **Situation:** The choice was between Canvas 2D and PixiJS (a WebGL scene graph). The first
  decision was PixiJS; it was reconsidered the same day, before any renderer code existed, and the
  history of that change is recorded in the ADR itself.
- **Task:** Draw tens of sprites at 60 FPS, stay inside the 150 kB gzip budget of the shell, and
  keep a path to WebGL if measurements ever call for it.
- **Action:** A `Renderer` interface in the engine with one implementation on Canvas 2D, typed
  against the part of the 2D context it uses so the engine core still compiles without the DOM lib.
  Off-screen sprites are culled, positions snap to whole device pixels, the backing store follows
  the device pixel ratio up to 2, and the canvas is letterboxed. The game never calls `drawImage`;
  the shell's drawing code reads the world through a port and interpolates between ticks.
- **Result:** No rendering dependency. The main chunk is 85 kB gzip against the 150 kB budget. A
  WebGL renderer would replace one file behind the same interface, and the ADR names the trigger
  for that: a frame above 8 ms on the reference desktop.

#### ADR-0009: Determinism and replays

- **Situation:** The leaderboard of stage 8 verifies a score by re-running the player's replay on
  the server. The 2023 code used `Math.random`, frame deltas from `requestAnimationFrame` and
  `Math.sin`, none of which gives the same result twice or on another machine.
- **Task:** Make the simulation a pure function of the seed and the inputs, bit-identical in every
  browser and in Node or Deno, with a replay small enough to store per run.
- **Action:** Fixed 60 Hz ticks with an integer tick counter; one seeded generator (`sfc32` seeded
  through `splitmix32`) as the only source of randomness; sine and cosine as the engine's own series
  after octant reduction; ESLint bans on `Math.random`, `Date.now` and the transcendental
  functions in the game package; a replay that stores only the changes of the pressed-action set,
  validated with Zod; an FNV-1a hash of the whole state, floats by their raw bits; golden replays
  and pinned scenarios whose results every pull request must keep or explain.
- **Result:** A property test replays up to 1500 ticks of random input twice and gets the same
  state; a run recorded through the browser path gives the same hash in `simulate`. A replay of a
  minute of play is about 100 numbers. Re-simulating a three-minute run costs about 0.1 s of CPU in
  Node, so a server function can afford to verify every submitted score.

#### ADR-0012: Benchmarks in CI

- **Situation:** GitHub's shared runners vary by 10 to 20 % between runs of the same code, which is
  the size of the regression the project wants to catch.
- **Task:** Fail a pull request that makes a benchmark more than 20 % slower, without false alarms
  and without maintaining a comparison script.
- **Action:** CodSpeed in CPU simulation mode, which counts instructions instead of timing
  wall-clock: a Vitest plugin in the shared preset, a workflow that authenticates with OpenID
  Connect instead of a stored token, six benchmarks covering collisions at three sizes, one tick, a
  three-minute run and `simulate`.
- **Result:** Every pull request gets a performance report and a status check against the baseline
  recorded on `main`. The timeouts had to grow because CPU simulation runs the three-minute
  benchmark for over two minutes, and the Vitest module runner makes absolute numbers about four
  times those of the bundled game, which is why the absolute budget is measured on the bundle.

## Stage 4 — Design system

_Completed on 2026-11-09 with release v0.8.0. The three answers are the owner's; the STAR draft
below is facts gathered from the pull requests of the stage (#86 to #104)._

### What did I learn?

### What was hard?

### What would I do differently?

### STAR stories

#### ADR-0005: Styling of the design system

- **Situation:** The 2023 game styled its menus with one global stylesheet and hard-coded colors.
  The new shell needed a day and a night theme that continue the game's own time of day, had to
  honor the user's contrast and motion preferences, and its colors had to reach the Canvas 2D
  renderer as well as React. The candidates were CSS Modules with custom properties,
  vanilla-extract and Tailwind 4.
- **Task:** Choose a styling approach with no runtime cost, typed class names, tokens readable
  from CSS and from TypeScript, and lint rules that catch a misspelled token before review.
- **Action:** CSS Modules plus custom properties. One TypeScript source defines the tokens in three
  layers, primitives, semantic and component, and every token keeps a reference to the one it is
  built on, so a theme changes 17 semantic colors and every component follows. A script renders
  `tokens.css` with the day theme on `:root`, the night theme under `data-theme` and under
  `prefers-color-scheme`, and overrides for `prefers-contrast: more` and `prefers-reduced-motion`;
  a test fails when the committed file is stale. `css-modules-kit` generates the class-name types,
  Stylelint rejects unknown custom properties and raw colors outside the token folder, and
  variants are `data-*` attributes rather than class combinations. Nine components and four
  primitives followed, on native elements wherever a WAI-ARIA pattern allowed it, each with a
  controlled and an uncontrolled mode, tests written first, axe in every test and every story.
- **Result:** 188 custom properties (62 primitives, 47 semantic, 79 component) in a 10 kB
  stylesheet, 1.9 kB gzipped, and no styling code at runtime. Both themes pass 25 WCAG AA contrast
  pairs in the token tests, and 6 more under `prefers-contrast: more`, text at 7:1. The package
  has 168 tests in 21 files and 55 stories that the a11y addon checks in Chromium on every pull
  request. The canvas drawing code reads the same tokens object as the components, so the HUD and
  the health bar take their colors from one source. The stage took 12 pull requests and 7 releases
  (v0.2.0 to v0.8.0) over two days.

## Stage 5 — App shell

_Completed on 2026-11-10 with release v0.13.0. The three answers are the owner's; the STAR drafts
below are facts gathered from the pull requests of the stage (#115 to #128): nine pull requests and
six releases (v0.9.0 to v0.13.0) over two days, and the tests of the repository grew from 495 to 841._

### What did I learn?

### What was hard?

### What would I do differently?

### STAR stories

#### ADR-0006: State management of the application shell

- **Situation:** In the 2023 code the flow of the screens was spread over a `choice === null`
  switch in `App`, a loading phase in the game session and dialogs that the HUD rendered from the
  game's status. Stage 5 needed a menu, a hero select, a run that pauses and ends, settings that
  survive a reload and a change of format, and later a loading and an error screen. The
  candidates were XState 5 with its React binding (15.9 kB gzip), `@xstate/store` (4.1 kB), a
  machine of our own, and Zustand with its persist middleware for the settings.
- **Task:** Model the flow and the settings so that impossible states cannot be written, the flow
  can be tested as a table, and the 150 kB gzip budget of the shell stays untouched.
- **Action:** A typed state machine of our own, chosen by the owner. `AppState` and `AppEvent`
  are discriminated unions and `transition` is one pure function; a store module of 50 lines and a
  15-line hook over `useSyncExternalStore` hold it. The tests check every allowed transition,
  every pair of state and event that must change nothing, invariants over random sequences of
  events with fast-check, and that the Mermaid diagram in `docs/architecture.md` draws exactly the
  transitions of the table. The settings use the same store with a versioned Zod schema, a
  migration of the old theme key and a fallback per field; the HUD subscribes one selector per
  value.
- **Result:** No dependency added. The machine grew during the stage without a rewrite: `boot`
  gave way to `loading` when the game moved into a chunk of its own (#112), and `failed` came with
  the error boundary (#113). It ends the stage with 8 states, 14 events and 128 tests, and each
  change was caught by the completeness checks of the table and by the diagram test. The settings
  gained the motion and the game speed without a new schema version. In ten seconds of play, 32
  HUD changes make 32 React commits and no render of `App`, `GameView` or `GameHud` (#109).

#### ADR-0013: Internationalization of the shell

- **Situation:** The shell had about 80 strings for the player, two languages and no
  translators. `@vitejs/plugin-react` 6 compiles with Oxc and has no Babel step. The candidates
  were i18next with react-i18next (up to 25 kB gzip), Lingui 6 (a 4 kB runtime, but its macros
  bring Babel back into the build) and a typed dictionary of our own.
- **Task:** Translate every string, make a missing translation a compile error, format numbers,
  percentages and plurals per language with `Intl`, switch the language without a reload, and keep
  hard-coded text from coming back.
- **Action:** A dictionary of our own, chosen by the owner. The English file is the source of
  truth and its type is the type of every dictionary; the Russian one declares that type as its
  return type, so a missing key, an extra key and a message with other parameters all fail to
  compile. A message with values is a function over `Intl.NumberFormat` and `Intl.PluralRules`.
  One object per language keeps the React context stable, so the render budget of the HUD holds.
  Three guards keep the text in the dictionary: ESLint rejects text between tags and string
  literals in the props that reach the player, a pseudo-language test renders every screen with
  every string marked and fails on a letter outside the marks, and a test fails when a Russian
  string equals the English one outside a short list.
- **Result:** 111 entries per language when it landed and 127 at the end of the stage (113
  strings and 14 messages, the announcements for screen readers among them), each new one added in
  both languages under the same checks. The main chunk grew by 3.1 kB gzip (97.07 to 100.15 kB),
  where a library would have cost up to 25 kB. The language starts as the browser's and is a
  setting under the versioned schema.

#### ADR-0014: Game speed and the leaderboard

- **Situation:** The in-game accessibility of #114 asked for a slower game. The simulation is
  deterministic: fixed 60 Hz ticks, replays that record the input of each tick, and a server in
  stage 8 that will verify a record by simulating its replay again. A slower game is easier, and
  the server cannot know the pace a run was played at.
- **Task:** Offer slower paces without touching the simulation, and decide how they meet the
  leaderboard.
- **Action:** The pace lives in the shell. `pacedHost` wraps the frame host of the engine's loop
  and gives it a clock that runs at 100, 75 or 50 % of real time, so the loop runs the same ticks
  with the same `dt`, further apart. A test runs a game at 50 % until the tick that a game at
  100 % reached and compares the two results, hash included. The run carries its speed from the
  settings. Of three options for the leaderboard (only 100 % in the global top, one top with the
  speed shown, a top per speed), the owner chose the first: slower runs will count as personal
  records.
- **Result:** No line of `packages/engine` or `packages/game` changed, and the golden replays
  stayed as they were. The pacing is a module of 28 lines and one multiplication per frame, and the
  whole of #114 (the announcements, the motion setting and the game speed) added 0.86 kB gzip to
  the main chunk. The rule waits for stage 8, written down with its limit: like any pace on a
  client, the speed a record reports cannot be proven.

## Stage 6 — Assets

_Completed on 2026-11-12 with release v0.17.0. The three answers are the owner's; the STAR drafts
below are facts gathered from the pull requests of the stage (#136 to #149): nine pull requests and
four releases (v0.14.0 to v0.17.0) over three days, and the tests of the repository grew from 841 to 969._

### What did I learn?

### What was hard?

### What would I do differently?

### STAR stories

#### ADR-0015: Where the game's art and sounds come from

- **Situation:** The inventory of #136 found that nothing the game shipped could be published: 11
  files, 1.50 MB, downloaded for the 2023 team project from sources nobody recorded. The heroes, the
  background and the first day enemy were placeholders, because their 2023 art was drawn by other
  members of the team or was over 1 MB (the two backgrounds weighed 1.14 and 1.62 MB). A search of
  the CC0 sources covered the sounds, the shots and the explosions well, but had no hero with a
  jetpack, no night insect with a flying animation and no vector city of the future, and the packs
  that came close mixed flat, glossy and pixel styles.
- **Task:** Give every image and sound a known source and a license that allows publishing, in
  one style, without changing the hitboxes, the muzzle or the explosion timing that the rules and
  the golden replays depend on.
- **Action:** The owner asked whether the art could be drawn for the project. A sample answered it:
  the six kinds of sprite drawn as vector code in the game's frame sizes, rendered in a browser next
  to the best CC0 candidates, by day and by night. Of three options (CC0 packs as the plan
  proposed, own art with synthesized sounds, own art with CC0 sounds), the owner chose the third. A
  new package, `@buzzkill/art`, draws each sprite as a pure function from its frame to an SVG
  document, and its tests check every frame against the sizes of the game configuration. The shot,
  the hit and the explosion come from Kenney's Sci-fi Sounds and Impact Sounds, downloaded by the
  owner. `ASSETS.md` lists every shipped file with its source and license, and a test fails when a
  file has no row.
- **Result:** The 11 files of unknown license left the repository. The art is 974 lines of
  TypeScript in seven modules that import nothing: six enemies, two heroes, two explosions, the shot
  and the city by day and by night, 61 sprite frames and 9 city layers in all. The three sounds
  weigh 44.7 kB together. The golden replays did not change during the stage, because the art is
  drawing only.

#### ADR-0016: The asset pipeline

- **Situation:** The art was now SVG drawn as code, and the sounds three Ogg Vorbis files of 7 to
  28 kB. The plan asked for atlases, WebP or AVIF, Opus or Ogg with a fallback and a typed
  manifest. The target browsers, Vite's defaults, all decode WebP, but AVIF needs Safari on macOS 13
  or later. Rasterizing SVG in the browser is uneven across engines, and Safari before 18.4 does not
  decode Ogg at all. No audio encoder was installed.
- **Task:** Turn the sources into files that look the same in every browser and play in every
  target browser, generate a manifest the drawing code is typed against, and let CI tell that the
  output is out of date without depending on the encoder build of each platform.
- **Action:** Of three options for the sprites (resvg and sharp at build time, the browser at load
  time, Playwright's Chromium at build time) and two for the sounds (the Ogg files as downloaded
  with WAV fallbacks, Opus with MP3 encoded by ffmpeg), the owner chose resvg and sharp, and the
  Ogg files with WAV. The engine's loader gained a `fallbackUrl` that it tries only when a file
  downloads but does not decode. A `pnpm assets` script renders every frame, packs the atlases,
  writes the WAV files with a JavaScript Vorbis decoder and generates the manifest that replaced
  the hand-written `GAME_ASSETS`. The manifest records a hash of each output's input and settings;
  CI recomputes the hashes without rasterizing.
- **Result:** 61 frames in two WebP atlases (239 and 128 kB) and 9 city layers of 5 to 11 kB, 437
  kB of images. The WAV files weigh 193 kB and download only where the Ogg file does not decode.
  No AVIF was needed, and the game ships none of the three tools' code. The build fails when the
  images and sounds pass 1 MB, and `pnpm lint` fails on a tracked file over 1 MB (#149). In stage
  7 the same script took the power-ups, the queen, Sam and Leo, and the images and sounds ended at
  967 of the 1,000 kB.

## Stage 7 — Gameplay, game feel and progress

_Completed on 2026-11-19 with release v0.34.0, the v0.3 milestone. The three answers are the
owner's; the STAR drafts below are facts gathered from the pull requests of the stage (#166 to
#211): 26 pull requests and 18 releases (v0.18.0 to v0.34.0) over eight days, and the tests of the
repository grew from 969 to 1460._

### What did I learn?

### What was hard?

### What would I do differently?

### STAR stories

#### ADR-0017: Levels and the end of a run

- **Situation:** A run was one endless level with the 2023 pace (an enemy every 1.7 s, then every
  0.4 s from the twentieth second on), won above 100 points. The player picked day or night in the
  hero select, and the replay stored the choice. `RunResult.level` was always 1. The plan asked
  for levels as data with a change of day and night, and did not say how that change fits the
  player's choice or how a run ends once there are levels. The second answer also shapes the boss,
  the daily challenge and the server's re-simulation in stage 8.
- **Task:** Describe the levels as data, keep the hero select and the replay format, and give a
  run an end that a boss, a daily seed and a server can rely on.
- **Action:** Of three options for each question, the owner chose that the player picks the first
  level's time and the level data says when it changes, and that a run is a campaign of six
  levels. `LEVELS` gives each level its waves (a count, the ticks between enemies, optional
  weights over the time's three enemies), a calm before each wave, a speed factor and whether the
  time changes after it. A level ends when its waves are sent and no enemy is left. The simulation
  reports `levelCleared` and `levelStarted`, and the state hash covers the level, the wave and the
  time of day. The screen between levels holds the game like a pause, so those ticks are never
  simulated and the replay does not depend on how long the player waits. An amendment of
  2026-11-13 lets a level end with the queen.
- **Result:** Six levels, 14 waves and 170 enemies, with the pace growing from an enemy every
  1.5 s to one every 0.43 s and their speed by a quarter. The queen ends the third level with 60
  hits and the sixth with 100. The hero select and the replay format stayed as they were, and
  `RunResult.level` became the level reached without a change to its shape. The golden replays
  changed once for this decision (#166). Tests play short campaigns of their own to reach the end
  of a level without the levels before it.

#### ADR-0018: The music, its source and its budget

- **Situation:** #161 asked for music that explosions duck, and the game had none: the 2023 music
  was of unknown source and was left behind. The images and sounds weighed 919 kB of their 1 MB
  budget, and a looping track of one or two minutes weighs a megabyte or more even as Ogg.
  OpenGameArt, the largest source of CC0 music, refused automated requests.
- **Task:** Find a track that is free to ship, play it without delaying the first frame or taking
  the budget of what the first frame needs, and keep every tracked file under 1 MB.
- **Action:** Of three options for the track and two for the budget, the owner chose a loop from
  the Music Loop Bundle by Abstraction (CC0, 2026-11-17) and a music budget of its own, 3 MB. The
  mixer streams the music from a media element through its music group, so the volume setting
  applies, and each explosion ducks it to 40 % in 50 ms, holds it for 0.25 s and brings it back in
  0.5 s. The shell plays it during a run and between its levels: a pause holds its place, a hidden
  page silences it, the end of a run starts it over, and the menu downloads none of it. The owner
  picked "Pixel War 1", a 53 s loop of 1.42 MB, and ffmpeg re-encoded it as Ogg Vorbis and as AAC
  for the browsers without Ogg.
- **Result:** The Ogg file weighs 0.79 MB and decodes to exactly as many samples as the pack's
  file, 2,352,154, so the loop keeps its length; the AAC copy weighs 0.87 MB. The music takes 1,658
  of its 3,000 kB, the images and sounds stayed at 967 kB, and the main chunk stayed at 101.31 kB
  gzip. The AAC copy has not yet been heard in a browser that needs it, such as Safari.

## Stage 8 — Backend

_The code of the stage was complete on 2026-11-28, before the hosted Supabase project and the
Umami account exist: the deploy, the GitHub link and the balancing numbers wait for them. The three
answers are the owner's; the STAR drafts below are facts gathered from the pull requests of the
stage (#224 to #269): 34 pull requests and 10 releases (v0.35.0 to v0.44.0) over nine days, and
the tests of the repository grew from 1460 to 1831._

### What did I learn?

### What was hard?

### What would I do differently?

### STAR stories

#### ADR-0007: The backend

- **Situation:** The plan's stage 8 gives the game boards of verified records: a record counts only
  when the server plays its replay again with the same `@buzzkill/game` as the browser and finds
  the same score and state hash (ADR-0009). The plan named Supabase, Firebase and an API of our own
  on Cloudflare Workers. A full campaign of 16,386 ticks took 125 to 187 ms of CPU in a fresh Node
  process on the owner's laptop, and a run cannot be cut short from outside.
- **Task:** Choose a backend whose function can play a whole run within its CPU limit, with SQL
  migrations, Row Level Security, generated types and anonymous accounts that can be linked to
  GitHub later.
- **Action:** Of the three options, the owner chose Supabase on the free plan (2026-11-20): 2 s of
  CPU per request on every plan, against 10 ms on the free plan of Workers and a card for
  Firebase. The work that followed:
  - `packages/server` verifies a submitted run by playing it again. It refuses a stale game
    version, a daily run of a day other than today or yesterday and a run past 15 minutes, and logs a run that plays to
    another result as suspicious.
  - The submit-run Edge Function is an esbuild bundle of it. The game version is the release plus
    a hash of the simulation's sources, so the browser and the function prove they play the same
    code.
  - The database has versioned migrations and Row Level Security in which only the function writes
    a run, an hour of play per hour per player (429 beyond it), nickname rules shared with the
    client, a view of each player's best run per board and a function that merges achievements.
    pgTAP tests them in CI, and a smoke test plays runs through the function on a local stack.
  - The client loads supabase-js on demand, starts an anonymous session only when a run is sent,
    and queues runs in `localStorage` until the server has them. It reads the boards with TanStack
    Query in a chunk of their own, and plays any stored replay, also from its link.
- **Result:** Measured as wall-clock time in a fresh process, the campaign plays again in 50 to
  60 ms and the longest allowed run in about 0.18 s, a tenth of the 2 s limit. The game stays
  fully playable offline and signed out, which an end-to-end test checks with every request to
  the backend blocked. The main chunk grew from 101.3 kB to 110.4 kB gzipped, as Vite reports it,
  against a budget of 150 kB; supabase-js (57.8 kB gzipped) and the boards (13 kB) download only
  when they are used. The deploy
  workflow is unproven until the owner creates the hosted project.

#### ADR-0019: Analytics without cookies

- **Situation:** To balance the game, the project needs to know where players lose, without
  cookies or personal data. The plan named Plausible and Umami, each in the cloud or self-hosted.
  The game reported a blow to the hero, but not what struck it, and the page had no content
  security policy.
- **Task:** Count six aggregated events, with the level and the cause of a death, send nothing
  under Do Not Track or Global Privacy Control, and allow the analytics domain and nothing more.
- **Action:** Of three options (Umami Cloud's free plan, Plausible's Business plan at $19 a month,
  counters of our own in Supabase), the owner chose Umami Cloud in the EU region (2026-11-24).
  - Each event is one `fetch` from the game's own code, with no script of another site and no
    cookie. The website id exists only in production builds, and both privacy signals are read
    once when the page starts.
  - `playerHit` gained its cause, an enemy's id, a sting or the queen's charge, without changing
    the simulation or the golden replays.
  - The build writes a `connect-src` policy into the page from its own environment: its origin,
    its Supabase project and the Umami host. It is a meta tag rather than a header, as an amendment
    of 2026-11-25 explains, and an end-to-end test plays a run under it.
- **Result:** The analytics module and its wiring cost 0.5 kB gzipped in the main chunk. The README
  says what is counted and that nothing personal is. The balancing section waits for the account
  and its first numbers.

## Stage 9 — Performance

_The stage ran from 2026-12-01 to 2026-12-03: 12 pull requests (#288 to #306) and 5 releases
(v0.47.0 to v0.47.4), and the tests of the repository grew from 1846 to 1890. The three answers
are the owner's; the STAR draft below is facts gathered from the pull requests and from
`docs/performance.md`._

### What did I learn?

### What was hard?

### What would I do differently?

### STAR stories

#### ADR-0008: The game in a Web Worker with OffscreenCanvas

- **Situation:** The plan reserved ADR-0008 for an experiment: run the simulation or the rendering
  in a Web Worker with `OffscreenCanvas`, so the main thread stays free for input and the shell,
  and keep it only if measurements show a gain. The whole run lived on the main thread, and the
  engine was already headless, ready for such a move.
- **Task:** Decide with numbers rather than expectations whether the move pays for its cost: a
  message protocol for input, the HUD, events, audio, haptics, the achievements, the analytics,
  the replay view and the debug overlay, with Web Audio and the Gamepad API left in the window.
- **Action:** First the measurements the stage needed anyway:
  - budgets written down with how each is measured (#277), a debug overlay (#278);
  - `pnpm measure`, which plays the golden campaign in Chromium with the GPU, paced to 60 Hz, and
    in software, and records each frame's work (#279).

  The main thread's work at the 95th percentile came to 0.3 ms on the desktop and 3.2 ms with the
  CPU slowed four times, a fifth of a frame at most; in software, the frame was the canvas's
  drawing, which a worker would move but not speed up, and the simulation costs 3.4 µs a tick. Of
  three options (move the game, build a prototype first, keep the main thread with conditions to
  look again), the owner chose the last (2026-12-03), with three triggers: a frame's work above
  8 ms on the GPU, INP above 200 ms during a run, or a feature that needs the main thread while
  playing.

- **Result:** No worker and no protocol to maintain; the work went where the numbers pointed. In
  software, drawing the city only in the band each layer paints (#281) and every sprite on whole
  pixels without a clear under the opaque sky (#283) took the throttled phone from 12.9 to 32.3
  frames a second, and the desktop's 95th percentile from 14.1 to 6.2 ms. With the GPU, every
  budget held from the start and still does: 60 FPS, 0.4 ms a frame, LCP 1.46 s on slow 4G and
  1.84 s in Lighthouse, whose check runs on every preview (#286). Grouping the draws by atlas was
  measured and dropped as well (#282).

## Stage 10 — Accessibility and security

_The stage ran from 2026-12-03 to 2026-12-07: 9 pull requests (#317 to #326), with release 0.48.0
waiting in its pull request, and the Vitest tests of the repository grew from 1890 to 1937, with
three new end-to-end specs (axe, the keyboard, reflow) and a new pgTAP check. #309, the pass with
NVDA, waited for the owner: its checklist is in `docs/accessibility/screen-reader.md`. The owner
played it from 2026-12-12 to 2026-12-14; its three findings went into #372, #374 and #375, released
in v1.0.1, and #376 recorded the passes. The three answers are the owner's; the STAR drafts below
are facts gathered from the pull requests, `docs/threat-model.md` and ADR-0019._

### What did I learn?

### What was hard?

### What would I do differently?

### STAR stories

#### The threat model that tested its own claims (#316)

- **Situation:** The backend verified every run by playing its replay again, Row Level Security
  guarded the tables, and ESLint banned writing HTML into the page. Each defense had been added
  where its feature needed it; nothing listed the attacks together, and nobody knew which of them
  a test actually covered.
- **Task:** Write the threat model the plan asks for, and make it true: every attack with its
  defense and a test that fails when the defense goes.
- **Action:** `docs/threat-model.md` names what is worth protecting, who could attack, where trust
  ends, and six groups of attacks: forged runs, other players' data, injection, secrets,
  dependencies and denial of service, with the risks accepted and why. Writing a test for each row
  found two defenses that were only partly there, each fixed test-first:
  - the function refused a body that announced more than 128 KiB, but read one that did not
    announce its size to the end first; it now stops reading at the limit, and a test with a
    streamed body sees 4 of its 11 chunks read;
  - the web app refused a secret key at runtime, but Vite had already written it into the bundle,
    and a legacy `service_role` JWT was not recognized; the build now fails on either.

  New tests cover the rest: a run stored as the player of the token whatever the body says, the
  ESLint rules against HTML strings taken from the real configuration, the supply chain (actions
  pinned by SHA, no `pull_request_target`, a frozen lockfile, Renovate's three days, `.env` files
  ignored) and the database lock that keeps two runs at once inside the hourly limit. A test reads
  the model's tables and fails when an attack names no test, or a test that does not exist.

- **Result:** 72 references from attacks to tests, each checked on every pull request, so the
  document cannot drift from the code without a red check. Four risks stay accepted and are left
  to the owner: a copied public replay, the CPU a refused run costs, the unlocks and achievements
  the client keeps, and GitHub's secret scanning, a setting of the repository.

#### The game every tool passed, and no screen reader could play (#309, #372)

- **Situation:** Stage 10 left the game green on every automated check: axe at WCAG 2.2 AA on
  every screen, Lighthouse's accessibility score of 1, and a run played from the keyboard alone in
  the end-to-end tests. Nobody had played it with a screen reader yet.
- **Task:** Play the whole game with NVDA from the checklist (#326), and fix or record every
  finding.
- **Action:** The first pass, on v1.0.0 with NVDA 2026.3.2 in Chrome 158, found three things:
  - The hero neither moved nor shot. Focus was on the game's `main` region, which is not
    interactive, so NVDA stayed in browse mode and took the keys: D said "no next landmark" 19
    times, and the run ended at 0. The keyboard tests send keys straight to the page, so they
    could not see it. The canvas became an application with a name, and focus moves to it, so
    NVDA hands the keys over by itself. The end-to-end test now also checks that focus returns to
    the game after the pause (#372).
  - Each settings tab was read twice, because the arrows focused a tab before selecting it. The
    tab is now selected first and focused in a layout effect, and a test records `aria-selected`
    at the moment of focus (#374).
  - NVDA dropped "Game over. Score: …" under the dialog that opens with it. The dialog says the
    same words, so both stay, with the reason in the documents (#375).
- **Result:** v1.0.1 shipped both fixes two days after the first pass. The third pass, on v1.0.1,
  passed every step of the checklist, and its table and `docs/architecture.md` record the reader,
  the browser and the dates (#376). VoiceOver, Firefox and the Russian dictionary are still
  untested with a reader.

#### A strict content security policy in a meta tag (#314, ADR-0019)

- **Situation:** The page already had a content security policy, as a meta tag, because its
  `connect-src` names the Supabase project and the analytics of each build, which a header in
  `vercel.json`, the same for every deployment, cannot. It only limited connections.
- **Task:** Make the policy strict without breaking the game, the replays, the boards, the
  analytics or the tests, and decide what goes in the tag and what in a header.
- **Action:** The tag gained `default-src 'none'`, with scripts, styles, images, media, fonts and
  the manifest from the app's own origin, no plugins, no `<base>`, no forms, and neither
  `'unsafe-inline'` nor `'unsafe-eval'`. `vercel.json` sends what a tag cannot carry:
  `frame-ancestors 'none'`, and the opener and resource policies, `same-origin`. HSTS already came
  from Vercel, checked on production. The end-to-end tests listen for `securitypolicyviolation`,
  play a run with none, and check that a script written into the page does not run; the axe
  checks moved from an added `<script>`, which the policy now refused, to the DevTools Protocol.
  An amendment of ADR-0019 records why it stays a tag.
- **Result:** The production game runs under the strict policy with no violation: the boards load
  from Supabase, Lighthouse still passes on every preview and axe in CI. A script written into
  the page would not run, and the page can reach only its own origin, the project and the
  analytics.

## Stage 11 — Testing, PWA, observability

_The stage ran from 2026-12-09 to 2026-12-10: 14 pull requests (#336 to #353), with #354 waiting
for review and release 0.48.0 still waiting in its pull request. Three ADRs were accepted: visual
regression with Vitest screenshots (ADR-0020), errors to Sentry and vitals to Umami (ADR-0021),
and offline play with vite-plugin-pwa (ADR-0022). The Vitest tests of the repository grew from
1937 to 2023, the design system gained 118 reference pictures, and the 31 end-to-end tests now
run in Chromium and in WebKit. #333 stays open until a week of production vitals is in Umami, and
#309, the pass with NVDA from stage 10, still waits for the owner. The three answers are the
owner's; the STAR drafts below are facts gathered from the pull requests and issues._

### What did I learn?

### What was hard?

### What would I do differently?

### STAR stories

#### Offline play that keeps the music (#335, ADR-0022)

- **Situation:** The game could be installed (#334), but it needed the network for every visit,
  and a new deployment reached a player only on a reload, perhaps in the middle of a run.
- **Task:** Play offline after one visit, and offer a new version between runs, never during one.
- **Action:** vite-plugin-pwa writes a Workbox service worker at build time. It precaches the
  page, the chunks, the atlases, the Ogg sounds and the icons, and leaves out Sentry's chunk,
  which could send nothing offline. A new version waits until the player asks, from a status line
  in the menu. Three problems came up on the way:
  - the `<audio>` element asks for the music in byte ranges, and a worker does not keep a partial
    `206`, so the game fetches the whole track once on its first play, and Workbox's range plugin
    answers the ranges from the cache;
  - the plugin writes a rule's `urlPattern` into the worker as text, so a function lost the
    constant it closed over and threw in the worker; the rule is a regular expression now, tested
    against whole addresses;
  - Chromium's list of installability errors came back empty even for a page without a manifest,
    which a deliberately broken build showed; the install test checks the parsed manifest through
    the DevTools Protocol instead.
- **Result:** An end-to-end spec plays a run offline with the music it kept, makes a new version
  by changing the built worker, sees the notice in the menu but not in a run, and takes it. The
  precache is 33 files and 1,474 kB.

#### A pause lost in the first frames of a run (#351)

- **Situation:** Once the end-to-end tests ran in WebKit too (#346), two engines played at once,
  and the keyboard test failed in most local runs: Escape at the start of a run opened no pause
  dialog. It had failed once before under load (#347), and passed alone.
- **Task:** Find whether the test or the game was wrong, and fix the right one.
- **Action:** A log of the page's events showed Escape reaching the window, with focus on the
  game and no `blur`. Between the run's region taking focus and the shell knowing about a pause,
  there were three gaps. Before the game's keyboard existed, the press was simply early, and the
  test now waits for the run's status, as a player would. After the game started and before the
  bridge to the state machine connected, the game paused, but the bridge took the paused state as
  its start and reported nothing. Then the effect that passes on the machine's command resumed the
  game on mount, because the machine still said "playing". Both fixes came test-first, and a test
  of the view fails with either one alone.
- **Result:** With both engines at once, the test failed 4 times in 16 before the fix, once with
  the fix alone, and passed 32 times in 32 with the fix and the wait. Before, a player's early
  pause key was lost without a trace.

#### Pixels left behind by an earlier story (#352)

- **Situation:** The Visual job failed in most runs, on `main` too, each time on a night picture
  or two by 2 to 4 pixels. Which pictures failed changed from run to run, so a new reference for
  one of them did not help.
- **Task:** Make the pictures stable without hiding real changes.
- **Action:** The differing pixels were a 1-pixel line at the same spot in every failure. Their
  colors matched, exactly, the references of earlier stories in the same file: the blue fringe
  that subpixel antialiasing draws left of the first letter, the 'T' of Typography and the legend
  of Vertical. The stories of a file share one page, and Chromium re-rasters only the changed part
  of a tile, so a fringe outside what the next story repaints could stay. The visual browsers now
  raster whole tiles again. A tolerance of a few pixels would have hidden the symptom, and it is
  a decision ADR-0020 did not make; turning subpixel text off would have changed all 118
  references.
- **Result:** The Visual job passed 5 runs in a row on the same commit, where it had failed about
  6 times in 8, and no reference changed.

#### The test pyramid and the gaps it found (#328)

- **Situation:** The repository had tests at every layer, from unit to Lighthouse, but nothing
  said which layer a new test belongs to, and nobody knew where the layers left gaps.
- **Task:** Write down the pyramid with its numbers, and fill the gaps that writing it shows.
- **Action:** `docs/testing.md` gives each layer its tool, purpose, files, count and CI job, and
  says why each package has the layers it has. Writing it found three gaps:
  - fast-check drew a new seed every run, so a CI failure could not be played again; CI now uses
    a fixed seed, and `FC_SEED` replays any other;
  - Lighthouse had no best practices threshold; the preview scored 0.93 because the page's policy
    refused Vercel's toolbar, so Lighthouse now asks Vercel to leave the toolbar out, scores 1.0,
    and must keep 0.95;
  - the end-to-end tests ran only in Chromium, which became #346, and the paint test failed on
    Windows, which became #347.
- **Result:** One page answers where a new test goes. The seed and the threshold are checked on
  every pull request, and both filed gaps were closed in the same stage.

## Stage 12 — Showcase

_The stage ran from 2026-12-10 to 2026-12-11: 4 pull requests (#361 to #364) and no ADR, since
every change was to documentation. The README became the project's showcase, `docs/architecture.md`
caught up with stages 4 to 11, `docs/interview-stories.md` picked seven of the drafts below to
prepare for interviews, and `docs/case-study.md` tells the whole path, with a chapter on
determinism and the server that plays every record again. Three things wait for the owner: the
gameplay GIF and the words of "What I learned" in the README (#356), the repository's description
and topics (#359), and the Vercel project of Storybook, without which the README's Storybook
button answers 404. The three answers are the owner's; the STAR draft below is facts gathered from
the pull requests._

### What did I learn?

### What was hard?

### What would I do differently?

### STAR stories

#### A showcase that says what the repository does (#356, #360, #357)

- **Situation:** The pages a visitor reads first had fallen behind the code. The README said that
  v0.1 came next, while the latest release was v0.47.5, claimed 99 % coverage where CI holds a
  threshold per package, and said nothing of the backend, the design system, accessibility,
  offline play or the tests. `docs/architecture.md` still described stage 3: its diagrams dashed
  the backend as planned, it had no `packages/server` and no service worker, and its table said
  the hosted Supabase project did not exist, although it had run since 2026-11-30.
- **Task:** Turn the README into the project's showcase, bring the architecture up to date, and
  write a case study, with every number taken from the repository on the day and nothing claimed
  that does not run.
- **Action:**
  - Each number of the README came from a command on `main`: 2,023 Vitest tests from
    `vitest run`, 31 end-to-end tests in two engines from `playwright test --list`, 117.4 kB from
    the budget script. The picture is a frame of a production build played on a fixed seed.
  - Sentry and Umami are described as in the code and waiting for their accounts, not as running,
    and the architecture's diagrams dash both as waiting for an account.
  - Writing the case study from the ADRs found where they and the code part: ADR-0009 names a
    table for sine and cosine where the code sums a series, and ADR-0007's 125 to 187 ms for the
    campaign is the coarse figure its amendment replaced with 50 to 60 ms. The case study tells
    what the code does.
  - The drafts of this log cite the issue of a change; the showcase pages link the pull request
    that merged it, nine numbers in all.
  - The Storybook button was found to answer 404: the Vercel project of stage 4 was never
    created. It was said in the pull request rather than hidden.
- **Result:** Four pages a visitor or an interviewer reads, each checked against the repository
  on the day it merged. What only the owner can do, the GIF, the words of "What I learned" and the
  repository's settings, is marked where it goes rather than written for the owner.
