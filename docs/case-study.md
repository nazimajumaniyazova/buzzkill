# From a team project to a deterministic monorepo

<!-- A draft from the repository's facts. The owner rewrites it before it becomes an article. -->

Buzzkill is a side-scrolling Canvas shooter: a hero with a jetpack defends a city from an insect
swarm, by day and by night. It began in February 2023 as the final team project of an RS School
course. From October to December 2026 I rebuilt it alone, one reviewed pull request at a time.

This is the story of that rebuild: what the 2023 game was, what was wrong with it, what I decided
and why, and what the numbers said. One chapter is about the decision the rest depends on: making
the simulation deterministic, so that a server can play every record again before it counts.

At a glance, on 2026-12-10:

- 226 merged pull requests and 54 releases, from v0.1.0 to v0.47.5, in seven weeks, then v1.0.0
  on 2026-12-12 to close the plan;
- 22 [Architecture Decision Records][adr], each with the options rejected;
- 2,023 Vitest tests, 31 Playwright tests run in Chromium and WebKit, 118 reference pictures;
- a main chunk of 117.4 kB gzipped against a budget of 150 kB.

## 1. Where it started

The 2023 game was written in TypeScript 4.9 with webpack 5, drew on a Canvas 2D context and built
its menus by writing HTML strings into the page. Three of us wrote it; I wrote the game engine, the
part that came over. The code of my teammates did not, since the project had no license, and every
screen around the engine was written again.

The engine worked, and a player could finish a run. Under the surface:

- **Inheritance instead of data.** `Enemy.ts` had 325 lines: six classes that differed only in
  numbers and a picture.
- **The engine depended on its UI.** `Game.ts` imported the volume and the time of day as globals
  from the menu's module.
- **Time came from the frame rate.** Speeds were tied to frames rather than to time, and the
  deltas of `requestAnimationFrame` drove the physics.
- **Randomness and math that differ by machine.** `Math.random` everywhere, and `Math.sin` moved
  the enemies.
- **Allocations in the hot loop.** Every shot and explosion was a new object; every entity created
  its own `Image`, and every sound event its own `HTMLAudioElement`.
- **No tests**, and nothing could run without a browser.
- **Assets of unknown origin.** The 11 files the game shipped, 1.50 MB, had been downloaded from
  sources nobody recorded, so none of them could be published ([ADR-0015][adr-0015]).

## 2. How the work was run

A staged plan of twelve stages set the order: foundation, the legacy import, the engine, the
design system, the shell, the assets, the gameplay, the backend, performance, accessibility and
security, testing and offline play, and the showcase.

Every change went from an issue to a branch to a pull request with CI, and was squash-merged. A
significant decision became an ADR with two or three options, their costs and a recommendation;
the choice was mine, written down with its date. Commits follow Conventional Commits, and
release-please turns them into releases and a changelog ([ADR-0011][adr-0011]). The rules that
matter are enforced, not hoped for: dependency-cruiser fails `pnpm lint` on a wrong import,
ESLint bans `Math.random` in the game, and a test fails when a document drifts from the code it
describes.

## 3. Bringing the legacy in without losing it

A rewrite that starts from a blank page loses what the old code actually does, quirks included. So
the old engine came in first, with its history, and was replaced piece by piece.

- The 24 commits of the 2023 engine came in with their authors, rewritten to Conventional Commits
  with an "Imported from" trailer. They needed a merge commit, the one exception to the linear
  history of `main` ([#46]). The folder was quarantined from the toolchain.
- The engine ran without the old UI globals ([#48]), and a new start screen launched it ([#50]),
  so the game stayed playable throughout.
- 32 characterization tests pinned what it did, quirks included: a win only above 100 points,
  ammunition spent when a shot leaves the screen, and a bug on key release ([#51]).
- The new simulation then recorded replays and played them without a browser ([#62]), with golden
  replays, pinned scenarios and invariants over whole runs ([#69]) and benchmarks ([#70]).

Once those covered the behavior, the legacy folder went in one pull request of 1,509 deleted
lines, with every exception the tools had made for it, and the 32 tests with it ([#68]). Stage 3
ended with v0.1.0 on 2026-11-05.

## 4. The architecture today

```text
apps/web          React shell: screens, HUD, settings, service worker
packages/ui       design system: tokens, themes, accessible components
packages/game     deterministic simulation: rules, levels as data       → engine
packages/engine   loop, input, assets, audio, collisions, pools
packages/art      the art drawn as code, rendered into atlases at build time
packages/server   verifies a record by playing it again                   → game
```

The direction of dependencies is the architecture ([ADR-0001][adr-0001]). `engine` stands alone,
`game` depends only on `engine` and has no DOM library in its `tsconfig.json`, so a browser API in
the simulation is a compile error. `server` depends only on `game`, and the React shell
([ADR-0002][adr-0002]) depends on the rest. [docs/architecture.md](architecture.md) has the C4
diagrams.

- **Entities are data.** The simulation is an ECS-lite of my own: integer ids, typed arrays sized
  once, eight systems in a fixed order, removals by swap-remove at the end of a tick, and enemies
  as configs checked with `satisfies` ([ADR-0003][adr-0003]). One tick costs 0.016 ms, and a
  three-minute run of 10,800 ticks 89 ms.
- **The game never draws.** A `Renderer` interface on Canvas 2D lives in the engine; the shell
  reads the world through a port and interpolates between ticks ([ADR-0004][adr-0004]). There is
  no rendering library to download.
- **The shell is a state machine.** One pure transition function over discriminated unions, a
  store of 50 lines and a hook over `useSyncExternalStore`, with tests over every pair of state
  and event ([ADR-0006][adr-0006]). Ten seconds of play make 32 HUD commits and no render of `App`.
- **The menu comes first.** What only a run needs downloads in a chunk of its own after the menu,
  and the backend's client only when a record is sent ([ADR-0007][adr-0007]).

## 5. Determinism, and a server that plays every record again

A leaderboard is only as honest as its scores, and a score a browser sends can be anything. The
usual answers are plausibility checks: a ceiling on points a second, a ceiling on time. They catch
crude forgeries and nothing else. The stronger answer is to send the run itself, as a replay, and
have the server play it with the same code. That works only if a run is a pure function of its
seed and its input, bit for bit, in every browser and on the server
([ADR-0009][adr-0009]).

### What breaks determinism in JavaScript

The language defines exactly the IEEE 754 operations `+ - * /`, `Math.sqrt`, `Math.floor` and
friends, and integer bit operations. It does not define the last bits of `Math.sin`, `Math.cos`,
`Math.atan2`, `Math.exp`, `Math.pow` with a fractional exponent or `Math.hypot`: each engine may
round them differently. Add `Math.random`, `Date.now` and frame deltas, and the 2023 game broke
determinism in every way there is.

### The options

1. **Fixed ticks, floats with restricted math, a seeded generator.**
2. **Fixed-point integers everywhere**: determinism by construction, at the cost of every formula,
   config and test thinking in units of 1/256 of a pixel.
3. **Best effort, with plausibility checks only**: the least work, and scores that can still be
   forged.

I chose the first on 2026-11-02. It keeps the code ordinary, and the two things that break it,
time from frames and math that differs by engine, are exactly what the loop and the linter can
remove.

### The rules

- **Time is a tick counter.** The simulation runs at a fixed 60 Hz with a constant `dt`; real time
  only decides how many ticks to run and how to interpolate the picture.
- **One source of randomness.** `sfc32`, seeded through `splitmix32`, lives in the world state, and
  `createGame({ seed })` is the only way randomness enters.
- **Sine and cosine of our own.** The engine reduces the angle to [-π/4, π/4] and sums a Taylor
  series to the 13th power with only `+ - * /` and `Math.floor`, which every engine computes
  alike ([trig.ts](../packages/engine/src/math/trig.ts)). The error is around 1e-12.
- **The linter guards it.** ESLint bans `Math.random`, `Date.now`, `performance.now` and the
  transcendental functions in `packages/game`, which has no DOM types to reach for either.
- **Order is fixed.** Live entities sit in a dense list in spawn order, and removals are deferred
  and swap-removed, so iteration is the same on every machine.

### The replay and the hash

A replay stores the seed, the hero, the mode, the difficulty, the day of a daily run, the game
version and the input: only the changes of the set of pressed actions, as pairs of ticks since the
last change and a bit mask. A minute of play is about 100 numbers. Zod validates it, and a daily
replay whose seed is not the day's is rejected while it is parsed.

`simulate(replay, { maxTicks })` plays it without a browser and returns the score, the level,
the ticks, the lives left, the status and an FNV-1a hash of the whole final state, with floats
hashed by their raw bits. Comparing the hash as well as the score catches a divergence that has
not yet changed a number on the screen.

Tests hold it: a property test plays up to 1,500 ticks of random input twice and gets the same
state, six golden replays must keep their results or the pull request explains why, and a run
recorded through the browser's path gives the same hash in `simulate`.

### The server

The verifier needs to play a whole run inside one request. A full campaign of 16,386 ticks takes 50
to 60 ms in a fresh Node process, so the free plan of Cloudflare Workers, at 10 ms of CPU, could
not host it. Supabase's Edge Functions allow 2 s on every plan, and came with Postgres, Row Level
Security and anonymous accounts that can be linked to GitHub later ([ADR-0007][adr-0007]).

`packages/server` is the verifier, bundled into the submit-run function with esbuild. For each
submission it ([verify.ts](../packages/server/src/verify.ts), [#229]):

1. refuses a body over 128 KiB, and stops reading one that does not announce its size at the
   limit;
2. refuses, with 409, a replay of another version of the game, and tells the page to reload;
3. refuses a daily run of a day other than today or yesterday;
4. plays the replay, at most 54,000 ticks (15 minutes), and refuses a run that is not over by then;
5. compares the score, the level, the ticks and the hash with what the client claimed, and logs a
   mismatch as suspicious, with the replay, for the owner to look at ([#233]).

Only then does the function store the run, as the player of the token whatever the body says
([#234]).

### Proving both sides play the same code

The version a replay carries was at first the release. But every commit to `main` is deployed,
while the release changes only when one is tagged, so two builds that play differently could
share a version, and the server would call an honest replay a forgery. The game version is now the
release plus the first 12 digits of a SHA-256 of the simulation's sources, such as
`0.36.0+1f2e3d4c5b6a`, with line endings normalized so that Windows and Linux agree. A commit hash
would also work, but it would turn every change to a menu into a reload for every open tab; the
hash of the sources changes with the simulation and only with it.

### What it costs

Measured as wall-clock time in a fresh Node 24 process, seven times each:

| Run                                                          | Ticks  | Time     |
| ------------------------------------------------------------ | ------ | -------- |
| The golden campaign, parsed and won                          | 16,386 | 50–60 ms |
| 15 minutes of the queen's rage, the hero sweeping and firing | 54,000 | 35–41 ms |
| 15 minutes of waves, the hero never firing                   | 54,000 | 32–38 ms |

At the campaign's 3.4 µs a tick, the longest allowed run costs about 0.18 s, a tenth of the 2 s
limit.

### What it does not prove

Playing a replay again proves that it reaches its score, not that a person played it.

- **An idle replay verifies.** A hero who never moves makes a valid run that costs a script
  nothing. No run plays faster than real time, so a player's runs of the last hour may hold at
  most an hour of ticks plus one run begun before it: 270,000. A database trigger refuses more,
  under an advisory lock so that runs sent together cannot all pass, and the function answers
  429 with `Retry-After` ([#238]).
- **A copied replay verifies.** Replays are public, and nothing ties one to who played it. The
  copy shows next to the original with the same time and score; it is an accepted risk in the
  [threat model](threat-model.md).
- **The speed is the client's word.** A slower pace makes the game easier, and no server can see
  the pace a run was played at, so only runs at 100 % enter a board ([ADR-0014][adr-0014]).

### What came for free

The same property gave the project more than a leaderboard: golden replays that pin the rules,
bug reports that reproduce from a seed, a replay viewer at 0.5× to 4× ([#244]), and links that
open any run of the boards ([#267]).

## 6. Performance: measure before moving

The plan proposed moving the game into a Web Worker with `OffscreenCanvas`, to keep the main
thread free. That would have cost a message protocol for input, the HUD, audio, achievements,
analytics, replays and the debug overlay. So I measured first ([ADR-0008][adr-0008]).

`pnpm measure` plays the golden campaign in Chromium, with the GPU and in software, paced to
60 Hz, and records each frame's work ([#292]). The main thread's work at the 95th percentile was
0.3 ms on a desktop and 3.2 ms with the CPU slowed four times. In software, the frame was the
canvas drawing, which a worker would move but not speed up. The game stayed on the main thread,
with three written triggers to look again, and the work went where the numbers pointed:

| Measure                                              | Budget | Before        | After  |
| ---------------------------------------------------- | ------ | ------------- | ------ |
| Frames a second, throttled phone, canvas without GPU | —      | 12.9          | 32.3   |
| Work of a frame, desktop without GPU, 95th pct.      | —      | 14.1 ms       | 6.2 ms |
| Frames a second, throttled phone                     | 60     | 60.0          | 60.0   |
| Largest Contentful Paint, slow 4G                    | 2 s    | none reported | 1.46 s |

Drawing each layer of the city only in the band it paints ([#300]) and every sprite on whole
pixels with no clear under the opaque sky ([#303]) made the difference. Grouping the draws by atlas
was measured too, and dropped ([#304]). [docs/performance.md](performance.md) has every number.

## 7. A design system, and accessibility a game can test

The shell's components come from `packages/ui`: CSS Modules over 188 custom properties in three
layers, primitives, semantic and component, generated from one TypeScript source for a day and a
night theme, high contrast and reduced motion ([ADR-0005][adr-0005]). The canvas reads the same
tokens, so the HUD and the health bar share the components' colors. Every story runs axe, also
under emulated forced colors, and has a reference picture in both themes
([ADR-0020][adr-0020]).

A canvas game is easy to make unusable, so stage 10 tested what it fixed: axe at WCAG 2.2 AA on
every screen of the built app ([#317]), focus that moves to each new screen and a run played from
the keyboard alone ([#321]), controls that stay whole at 320 px and 200 % zoom ([#322]), every
control state visible under forced colors ([#323]), and the queen's rage told by stripes as well
as color, since protanopia and deuteranopia turned it olive on olive ([#324]). A game speed of 75
or 50 % changes the clock, not the simulation, so the golden replays did not move
([ADR-0014][adr-0014]).

All of that passed, and a player with a screen reader still could not play. In the first pass with
NVDA, by hand from its [checklist](accessibility/screen-reader.md), the hero neither moved nor
shot. Focus landed on the game's region, which is not interactive, so NVDA stayed in browse mode
and took the keys for itself. The keyboard tests send keys straight to the page, and no tool plays
a screen reader's browse mode. The canvas became an application, where NVDA hands the keys to the
page by itself ([#372]). The same pass found each settings tab read twice, focused before it was
selected ([#374]). It also found that NVDA drops an announcement under a dialog that says the same
words, which stays as it is ([#375]). The third pass, on v1.0.1, passed every step
([checklist](accessibility/screen-reader.md#passes)).

## 8. Tests

| Layer             | What                                                                |
| ----------------- | ------------------------------------------------------------------- |
| Unit and property | 2,023 Vitest tests, fast-check on a fixed seed in CI                |
| Golden replays    | six recorded runs whose score and hash every pull request must keep |
| Components        | Testing Library and axe in every test and every story               |
| Visual            | 118 reference pictures of the design system, by day and by night    |
| End to end        | 31 Playwright tests of the built app, in Chromium and WebKit        |
| Database          | pgTAP tests of Row Level Security and the hourly limit              |
| Benchmarks        | CodSpeed on every pull request, against the baseline of `main`      |

[docs/testing.md](testing.md) says which layer tests what. The [threat model](threat-model.md)
links each attack to the test that fails when its defense goes, and a test fails when an attack
names no test.

## What is left

- A pass with VoiceOver and in Firefox; the passes so far used NVDA in Chrome, in English.
- Production errors and vitals: Sentry and Umami are wired in the code and wait for their
  accounts ([ADR-0021][adr-0021]).

<!-- The owner adds here what the project taught the owner, from docs/learning-log.md. -->

[adr]: adr/README.md
[adr-0001]: adr/0001-monorepo-tooling.md
[adr-0002]: adr/0002-ui-shell.md
[adr-0003]: adr/0003-entity-model.md
[adr-0004]: adr/0004-rendering.md
[adr-0005]: adr/0005-styling.md
[adr-0006]: adr/0006-state-management.md
[adr-0007]: adr/0007-backend.md
[adr-0008]: adr/0008-workers-and-offscreen-canvas.md
[adr-0009]: adr/0009-determinism-and-replays.md
[adr-0011]: adr/0011-changelog-and-releases.md
[adr-0014]: adr/0014-game-speed-and-leaderboard.md
[adr-0015]: adr/0015-art-and-sound-sources.md
[adr-0020]: adr/0020-visual-regression.md
[adr-0021]: adr/0021-errors-and-vitals-from-production.md
[#46]: https://github.com/nazimajumaniyazova/buzzkill/pull/46
[#48]: https://github.com/nazimajumaniyazova/buzzkill/pull/48
[#50]: https://github.com/nazimajumaniyazova/buzzkill/pull/50
[#51]: https://github.com/nazimajumaniyazova/buzzkill/pull/51
[#62]: https://github.com/nazimajumaniyazova/buzzkill/pull/62
[#68]: https://github.com/nazimajumaniyazova/buzzkill/pull/68
[#69]: https://github.com/nazimajumaniyazova/buzzkill/pull/69
[#70]: https://github.com/nazimajumaniyazova/buzzkill/pull/70
[#229]: https://github.com/nazimajumaniyazova/buzzkill/pull/229
[#233]: https://github.com/nazimajumaniyazova/buzzkill/pull/233
[#234]: https://github.com/nazimajumaniyazova/buzzkill/pull/234
[#238]: https://github.com/nazimajumaniyazova/buzzkill/pull/238
[#244]: https://github.com/nazimajumaniyazova/buzzkill/pull/244
[#267]: https://github.com/nazimajumaniyazova/buzzkill/pull/267
[#292]: https://github.com/nazimajumaniyazova/buzzkill/pull/292
[#300]: https://github.com/nazimajumaniyazova/buzzkill/pull/300
[#303]: https://github.com/nazimajumaniyazova/buzzkill/pull/303
[#304]: https://github.com/nazimajumaniyazova/buzzkill/pull/304
[#317]: https://github.com/nazimajumaniyazova/buzzkill/pull/317
[#321]: https://github.com/nazimajumaniyazova/buzzkill/pull/321
[#322]: https://github.com/nazimajumaniyazova/buzzkill/pull/322
[#323]: https://github.com/nazimajumaniyazova/buzzkill/pull/323
[#324]: https://github.com/nazimajumaniyazova/buzzkill/pull/324
[#372]: https://github.com/nazimajumaniyazova/buzzkill/pull/372
[#374]: https://github.com/nazimajumaniyazova/buzzkill/pull/374
[#375]: https://github.com/nazimajumaniyazova/buzzkill/pull/375
