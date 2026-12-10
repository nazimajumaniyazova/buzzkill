# Testing

This file describes which kind of test checks what, where each kind lives and what runs it. It
starts with the rule for where a new test goes, then the layers as they are, then each package, and
ends with the gaps found while writing it (#328). The counts are from 2026-12-09.

## Where a new test goes

Choose the cheapest layer that can fail for the reason you care about:

1. **A rule, a calculation or a state change** is a pure function. Test it with a Vitest unit test
   next to its file. If the rule must hold for every input, such as a collision or a score that
   never goes down, add a property with `@fast-check/vitest`.
2. **The simulation's behavior over a whole run** is pinned by the golden replays of
   `packages/game/fixtures/replays`. A change that is meant to alter the game updates their
   snapshot in the same pull request and says why (CONTRIBUTING.md).
3. **A component or a screen** gets a Testing Library test in jsdom, with `axe` on each state that
   looks different. Query by role and name, as a player with a screen reader would.
4. **A component of the design system** also gets stories. Each story runs in Chromium with its
   play function and axe, and is compared with its reference picture in both themes.
5. **Something only a real browser does**, such as the canvas, audio, touch, focus across screens,
   the security policy or the service worker, goes into a Playwright spec of `apps/web/e2e`,
   against the built app.
6. **The database** gets a pgTAP test for every table, policy and function a migration adds.
7. **Speed** is guarded by the budgets of `docs/performance.md`: the bundle budgets, Lighthouse and
   the benchmarks. A hot function gets a `*.bench.ts` next to it.

A bug gets a test that fails before the fix, at the lowest layer that reproduces it.

## The layers

From the base up. The lower layers are fast and many; the higher ones are slow, few, and the only
ones that see the real browser.

| Layer                     | Tool                                                            | What it is for                                                                                    | Where the files are                                           | How many                                                                   | What runs it in CI                |
| ------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------- |
| Static checks             | TypeScript, ESLint, Stylelint, dependency-cruiser, Knip, CSpell | types, banned APIs, the dependency direction, design tokens in CSS, unused code                   | the configs at the root                                       | every file                                                                 | Quality                           |
| Unit                      | Vitest, in Node or jsdom                                        | pure rules, stores, parsers, the build's scripts                                                  | `*.test.ts` next to the code; `apps/web/scripts`              | 2,020 tests in 191 files, with the two layers below                        | Tests (`pnpm test:coverage`)      |
| Property-based            | fast-check through `@fast-check/vitest`                         | what holds for every input: collisions, the RNG, the rules, the replay format                     | the same files                                                | 26 files: engine 13, game 10, web 3                                        | Tests                             |
| Golden replays            | Vitest snapshots                                                | a whole run played again gives the same score, ticks and state hash                               | `packages/game/fixtures/replays`, 6 replays                   | 3 files                                                                    | Tests                             |
| Component and integration | Testing Library and `vitest-axe` in jsdom                       | screens and components by role and name, no axe violation; the shell with the game chunk replaced | `*.test.tsx`                                                  | 44 files, 37 of them with axe                                              | Tests                             |
| Stories                   | Storybook with its Vitest plugin, Chromium                      | every story renders, its play function passes, axe finds nothing                                  | `packages/ui/src/**/*.stories.tsx`                            | 59 stories in 16 files                                                     | Tests (`pnpm test:storybook`)     |
| Visual                    | Vitest `toMatchScreenshot`, Chromium                            | every story looks as its reference picture, by day and by night (ADR-0020)                        | `__screenshots__` next to the stories                         | 118 pictures                                                               | Visual                            |
| Database                  | pgTAP; the function's smoke run                                 | the schema, Row Level Security for each role, the rate limit; the submit-run function end to end  | `supabase/tests/database`; `packages/server/scripts/smoke.ts` | 149 assertions in 8 files; 7 steps                                         | Database                          |
| End-to-end                | Playwright, Chromium and WebKit                                 | the built app as a player meets it: a run, the keyboard, touch, the backend, offline, the policy  | `apps/web/e2e`                                                | 31 tests in 12 files, each in both engines: desktop 24, phone 6, backend 1 | E2E                               |
| Loading                   | Lighthouse CI                                                   | LCP, CLS, blocking time, and the performance, accessibility and best practices scores             | `apps/web/lighthouserc.json`                                  | 6 thresholds, median of 3 runs                                             | Lighthouse, on the Vercel preview |
| Speed                     | Vitest benchmarks with CodSpeed                                 | the hot loops do not get slower than on main (ADR-0012)                                           | `*.bench.ts` in engine and game                               | 8 benchmarks in 3 files                                                    | Benchmarks                        |

The unit, property-based, golden and component layers are one Vitest run, so they share one count
and one coverage report. Its thresholds are 80% for `engine`, `game` and `server`, and for `ui`,
`art` and `apps/web` the coverage they had when theirs were set (#330).

The bundle budgets of `docs/performance.md` are a check rather than a test, and run in the Build
job.

### The seed of the property-based tests

Every Vitest project loads `@buzzkill/config/vitest/setup-fast-check`, which gives fast-check its
seed:

- **On your machine,** a random one, so each run tries new examples.
- **In CI,** a fixed one, so a build fails only for a change of its own, never for an example that
  an unrelated pull request happened to draw.
- **`FC_SEED=<seed>`,** anywhere, replays a failure. fast-check prints the seed of each property
  that fails. The counterexample it shrank to then becomes an example in the test.

### By hand

Some checks need a person or a quiet machine, and are run before a release rather than in CI:

- `pnpm --filter @buzzkill/web measure`, the budgets of speed on a pinned scene (#279);
- `pnpm --filter @buzzkill/web color-vision`, the game under simulated color blindness (#313);
- the screen reader pass of `docs/accessibility/screen-reader.md` (#309).

## Each package

| Package                 | Layers it uses                                                                                                      | Layers it leaves out, and why                                                                                                                                                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engine`, 273 tests     | unit in Node, property-based, benchmarks; the browser adapters against fakes of the DOM they use                    | No component tests: it has no UI. The real canvas, Web Audio and pointer events are reached only through the end-to-end specs, since the adapters are thin and the engine's logic sits behind them.                                                                                                                               |
| `game`, 250 tests       | unit in Node, property-based, golden replays, benchmarks                                                            | No DOM and no browser: the package is headless by design. The end-to-end record test plays a replay recorded in Chromium again in Node, which checks that the two runtimes agree.                                                                                                                                                 |
| `server`, 54 tests      | unit in Node, with `fetch` and the clock passed in; the smoke run of the bundled function against a real stack      | No end-to-end test of its own: the record test of `apps/web` covers the way from the page, with a fake backend.                                                                                                                                                                                                                   |
| `ui`, 176 tests         | unit, component with axe in jsdom, stories in Chromium, visual                                                      | No end-to-end tests: it knows nothing of the game, and its stories already run in a real browser.                                                                                                                                                                                                                                 |
| `art`, 124 tests        | unit: each frame at its sprite size, ids that never clash, nothing outside the document, the same drawing each time | No visual test: the art reaches the game as generated atlases, which a reviewer sees in the pull request, and a test fails when they are out of date.                                                                                                                                                                             |
| `apps/web`, 1,100 tests | unit (with the scripts of its build), property-based, component and integration with axe, end-to-end, Lighthouse    | No stories and no visual test of the screens: they are made of `ui` components, which are compared, and their layout is checked by the reflow and axe specs. What the canvas draws is not compared with pictures: frames of a run are not stable enough between machines, and the simulation behind them is pinned by its hashes. |
| `config`, 43 tests      | unit: the game version, the dependency audit, the repository rules, the Vitest presets                              | The presets are also tested by every project that uses them.                                                                                                                                                                                                                                                                      |
| `supabase`              | pgTAP, the check that the generated database types are current, the smoke run                                       | No unit tests: the logic in SQL is tested where it runs.                                                                                                                                                                                                                                                                          |

Mutation testing is not used. Coverage shows what ran, not what was checked; the property-based
tests, the golden hashes and the rule that a test is written first and seen to fail stand in for
it.

## Gaps found while writing this

Filled in #328:

- **The seed of fast-check** was random in CI too, so a red build could come from a new example
  rather than from the change. CI now uses a fixed seed, and `FC_SEED` replays one.
- **Lighthouse had no best practices threshold,** which the plan asks for at 0.95. The preview
  scored 0.93: Vercel's toolbar loads a script from `vercel.live`, which the page's content
  security policy refuses, and the error in the console cost the score. Lighthouse now sends
  `x-vercel-skip-toolbar`, and the threshold is 0.95.

- **The Visual job failed on main** in most runs since its first, each time on a few night
  pictures by 2 to 4 pixels. A new reference for the radio group's `Night` story did not help
  (#352). The pixels were the colored fringe of an earlier story's first letter, which stayed
  behind: the stories of a file share one page, and Chromium re-rasters only the part of a tile
  that changed. The visual browsers now raster whole tiles again (`--disable-partial-raster`).

Filed:

- **#346:** the end-to-end tests ran only in Chromium; the plan also asks for WebKit and an iPhone.
  They now run in WebKit too, on an iPhone 15 and a desktop. The touch gestures and the install
  test go through Chrome's DevTools Protocol, so those 3 skip there.
- **#347:** the paint test fails on a local Windows run, on main as well, though it passes in CI.
