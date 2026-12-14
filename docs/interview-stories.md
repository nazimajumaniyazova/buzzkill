# Interview stories

Seven stories from the project, chosen from the STAR drafts of the
[learning log](learning-log.md) so that together they answer the questions an interviewer
usually asks. Each one is short enough to tell in about two minutes and keeps its numbers and the
pull requests that hold the evidence.

**Every story below is a draft.** The drafts collect the facts; the owner rewrites each one in the
owner's own words before telling it, and that version replaces the draft here. The learning log
keeps the longer drafts and the owner's answers to the three questions of each stage.

| #   | Story                                                                                       | Answers questions such as                                          |
| --- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | [Rebuilding a legacy game without losing its behavior](#1-rebuilding-a-legacy-game)         | Legacy code, refactoring safely, working with an old codebase      |
| 2   | [A headless simulation behind a React shell](#2-a-headless-simulation-behind-a-react-shell) | Architecture, boundaries, a decision you made and why              |
| 3   | [A server that plays every record again](#3-a-server-that-plays-every-record-again)         | Determinism, anti-cheat, trusting the client, backend choice       |
| 4   | [The worker we did not build](#4-the-worker-we-did-not-build)                               | Performance, measuring before optimizing, saying no to a plan      |
| 5   | [A design system with one source of truth](#5-a-design-system-with-one-source-of-truth)     | Design systems, tokens, theming, visual regression                 |
| 6   | [Accessibility a game can test](#6-accessibility-a-game-can-test)                           | Accessibility, WCAG, keyboard and screen readers, color vision     |
| 7   | [A pause lost in the first frames](#7-a-pause-lost-in-the-first-frames)                     | Debugging, a flaky test, finding whether the test or the code lies |

## 1. Rebuilding a legacy game

_Draft._ Stages 2 and 3: #46, #48, #50, #51, #62, #68, #69.

- **Situation:** The game began in 2023 as a team project: classes that drew on a canvas, kept
  their own timers, used `Math.random` and global UI state, and could not run without a browser.
  The plan was to rebuild it as a headless engine and a separate game, without a rewrite that loses
  what the game actually does.
- **Task:** Bring the old code in with its history, pin its behavior, replace it piece by piece,
  and delete it only when something else covers that behavior.
- **Action:**
  - The 24 commits of the 2023 engine came in with their authors, rewritten to Conventional Commits
    with an "Imported from" trailer, in one merge commit the owner allowed as an exception to the
    linear history (#46). The folder was quarantined from the toolchain.
  - The engine ran without the old UI globals (#48), and a start screen launched it (#50), so the
    game stayed playable the whole time.
  - 32 characterization tests pinned what the old engine did, quirks included: a win only above
    100 points, ammunition spent when a shot leaves the screen, and a bug on key release (#51).
  - The new simulation recorded replays and played them without a browser, with golden replays
    (#62), pinned scenarios and invariants over whole runs (#69).
- **Result:** The legacy folder went in one pull request of 1,509 deleted lines, together with
  every exception the tools made for it (#68); the 32 tests went with it, because the simulation,
  replay and golden tests covered the behavior by then. Stage 3 ended with release v0.1.0 on
  2026-11-05.

## 2. A headless simulation behind a React shell

_Draft._ ADR-0002, ADR-0003, ADR-0004, ADR-0006; #119, #124.

- **Situation:** In the 2023 code the game, its drawing and its menus were one thing: nothing ran
  without a canvas, `Image` and `Audio`, and the screens were a switch in `App`.
- **Task:** Split the project so that the simulation runs anywhere, including a server, the shell
  can change without touching the game, and the boundaries hold without relying on review.
- **Action:**
  - Packages with one direction of dependency: `engine` stands alone, `game` depends only on
    `engine` and has no DOM library in its `tsconfig.json`, and the React shell depends on both.
    dependency-cruiser fails `pnpm lint` on a wrong import, a deep import or a cycle.
  - The simulation is an ECS-lite of our own: integer ids, typed arrays sized once, eight systems
    in a fixed order, enemies as data validated with `satisfies` (ADR-0003). The game never draws;
    the shell reads the world through a port and interpolates between ticks (ADR-0004).
  - The flow of screens is one pure transition function over discriminated unions, held by a
    store of 50 lines and a hook over `useSyncExternalStore`, with tests over every transition
    and a test that the diagram in the docs matches it (ADR-0006).
  - The code that only a run needs downloads after the menu, in a chunk of its own (#124).
- **Result:** One tick costs 0.016 ms and a three-minute run 89 ms, in Node with no DOM, which is
  what made story 3 possible. Ten seconds of play make 32 HUD commits and no render of `App` (#119).
  The main chunk is 117.4 kB gzipped against a budget of 150 kB.

## 3. A server that plays every record again

_Draft._ ADR-0009, ADR-0007; #62, #229, #233, #234, #238.

- **Situation:** A leaderboard is only as honest as its scores, and a score sent by a browser can
  be anything. The 2023 code used `Math.random`, frame deltas and `Math.sin`, none of which gives
  the same result twice or on another machine.
- **Task:** Make a run a pure function of its seed and its input, small enough to store, and have
  the server check every record by playing it again with the same code as the browser.
- **Action:**
  - Fixed 60 Hz ticks, one seeded generator (`sfc32` seeded through `splitmix32`), sine and cosine
    as the engine's own series, and ESLint bans on `Math.random`, `Date.now` and the transcendental
    functions in the game package (ADR-0009).
  - A replay stores only the changes of the pressed keys; an FNV-1a hash covers the whole state,
    floats by their raw bits.
  - Of Supabase, Firebase and Cloudflare Workers, Supabase won on 2 s of CPU per request, against
    10 ms on the free plan of Workers (ADR-0007). `packages/server` verifies a run in an Edge
    Function (#229); the game version is the release plus a hash of the simulation's sources, so
    both sides prove they play the same code.
  - Limits: 128 KiB per body, 15 minutes per run, an hour of play per hour per player (#238), and a
    run that plays to another result is logged as suspicious (#233).
- **Result:** A minute of play is about 100 numbers. The whole campaign plays again in 50 to 60 ms
  and the longest allowed run in about 0.18 s, a tenth of the limit. The game still plays fully
  offline and signed out, which an end-to-end test checks with every request blocked.

## 4. The worker we did not build

_Draft._ ADR-0008; #292, #299, #300, #303, #304.

- **Situation:** The plan proposed moving the game into a Web Worker with `OffscreenCanvas`, so
  that the main thread stays free. The move would cost a message protocol for input, the HUD,
  audio, achievements, analytics, replays and the debug overlay.
- **Task:** Decide with numbers whether the move pays for that cost.
- **Action:** A `pnpm measure` script played the golden campaign in Chromium, with the GPU and in
  software, and recorded each frame's work (#292). The main thread's work at the 95th percentile
  was 0.3 ms on the desktop and 3.2 ms with the CPU slowed four times. In software the frame was
  the canvas drawing, which a worker would move but not speed up. The owner chose to stay on the
  main thread, with three written triggers to look again. The work went where the numbers pointed:
  drawing each city layer only in the band it paints (#300), and sprites on whole pixels with no
  clear under the opaque sky (#303). Grouping the draws by atlas was measured and dropped (#304).
- **Result:** In software, the throttled phone went from 12.9 to 32.3 frames a second, and the
  desktop's 95th percentile from 14.1 to 6.2 ms. With the GPU every budget holds: 60 FPS, 0.4 ms a
  frame, LCP 1.46 s on slow 4G. Lighthouse checks every preview (#299). No worker and no protocol
  to maintain.

## 5. A design system with one source of truth

_Draft._ ADR-0005, ADR-0020; #323, #342, #354.

- **Situation:** The 2023 menus used one global stylesheet and hard-coded colors. The new shell
  needed a day and a night theme, the user's contrast and motion preferences, and the same colors
  in React and in the Canvas 2D renderer.
- **Task:** Choose a styling approach with no runtime cost, typed class names and tokens readable
  from CSS and TypeScript, and keep the components from drifting.
- **Action:** CSS Modules with custom properties, over vanilla-extract and Tailwind (ADR-0005).
  One TypeScript source defines tokens in three layers, primitives, semantic and component, and a
  script renders them to CSS for both themes and for `prefers-contrast` and
  `prefers-reduced-motion`; Stylelint rejects raw colors and unknown tokens. Every story runs axe,
  also under emulated forced colors, which showed a switch, a selected tab and disabled items that
  vanished under forced colors (#323). Every story in both themes has a reference picture
  (ADR-0020, #342). When the pictures failed at random, the cause was a 1-pixel fringe of an
  earlier story that Chromium did not re-raster; the browsers now raster whole tiles (#354).
- **Result:** 188 custom properties in a stylesheet of 1.9 kB gzipped, no styling code at runtime,
  25 contrast pairs at WCAG AA checked in tests, and the HUD and health bar colored from the same
  tokens as the components. 118 reference pictures; the visual job went from failing about 6 runs
  in 8 to passing 5 in a row, with no reference changed and no tolerance added.

## 6. Accessibility a game can test

_Draft._ Stage 10 and ADR-0014; #317, #321, #322, #323, #324, #326, and the NVDA pass: #372, #374,
#376.

- **Situation:** A canvas game is easy to make unusable: nothing in it is a control, color carries
  meaning, and focus falls back to the page when a screen changes.
- **Task:** Make the game playable from the keyboard alone, with a screen reader, in forced colors,
  at 320 px or 200 % zoom and with any color vision, and keep it that way with tests.
- **Action:**
  - axe at WCAG 2.2 AA on every screen of the built app, in both themes; the first walk found a key
    cap printing "Esc" in a button named "Escape", against WCAG 2.5.3 (#317).
  - Focus moves to each new screen's heading or to the game, and an end-to-end test plays the
    menus, a run, its pause and end and the replay with Tab, Enter and Escape alone (#321).
  - The controls stay whole at 320 px and 200 % zoom (#322), and every control state stays visible
    under forced colors (#323).
  - Under simulated protanopia and deuteranopia the queen's rage was olive on olive; her bar now
    gains stripes, and the help names each power-up by its shape (#324).
  - A checklist of what NVDA should say at every step, for a pass by hand (#326), and a game speed
    of 100, 75 or 50 % that leaves the simulation untouched (ADR-0014).
  - The pass with NVDA, after all of that was green: the hero neither moved nor shot. Focus was on
    the game's region, so NVDA stayed in browse mode and took the keys, and no tool plays browse
    mode. The canvas became an application, where NVDA hands the keys over by itself (#372), and
    a tab read twice was selected before its focus (#374).
- **Result:** Lighthouse asserts an accessibility score of 1 on every preview. Three new
  end-to-end specs (axe, the keyboard, reflow) run in CI, so a regression fails a pull request
  instead of reaching a player. The third pass with NVDA, on v1.0.1, passed every step of the
  checklist (#376). The lesson: tools check what a page declares, and only a reader shows what a
  player hears.

## 7. A pause lost in the first frames

_Draft._ #350, #353.

- **Situation:** Once the end-to-end tests ran in WebKit as well as Chromium (#350), the keyboard
  test failed in most local runs: Escape at the start of a run opened no pause dialog. It passed
  alone, so it looked like a flaky test.
- **Task:** Find whether the test or the game was wrong, and fix the right one.
- **Action:** A log of the page's events showed Escape reaching the window, with focus on the game.
  Between the run's region taking focus and the shell knowing about a pause there were three gaps.
  In the first, the press was simply early, and the test now waits for the run's status as a
  player would. In the second, the game paused before the bridge to the state machine connected,
  and the bridge reported nothing. In the third, the effect that passes on the machine's command
  resumed the game on mount. Both code fixes came test-first, and a test fails with either alone
  (#353).
- **Result:** With both engines running at once, the test failed 4 times in 16 before, once with
  the code fix alone, and passed 32 times in 32 with the fix and the wait. Before, a player's early
  pause key was lost without a trace; a retry would have hidden it.

## More material

- The [threat model](threat-model.md) (#325): writing a test for every attack found two defenses
  that were only partly there, and a test now fails when an attack names no test.
- A strict content security policy in a meta tag, and why it is not a header (#318, ADR-0019).
- Offline play that keeps the music (#345, ADR-0022).
- The art drawn as code, and the asset pipeline (ADR-0015, ADR-0016).
