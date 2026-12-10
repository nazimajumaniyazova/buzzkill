# CLAUDE.md

Instructions for AI coding agents working in this repository. Humans: read `CONTRIBUTING.md`.

## Project

Buzzkill is a side-scrolling Canvas shooter in TypeScript. It started as an RS School team project
(<https://github.com/nazimajumaniyazova/shooting-game>) and is being rebuilt solo into a pnpm +
Turborepo monorepo with a React shell. Architecture decisions live in `docs/adr/`; read the accepted
ones before changing the structure. The staged project plan is owned by the repository owner.

## Workspace

pnpm workspaces + Turborepo (ADR-0001). Shared dependency versions live in the `catalog` of
`pnpm-workspace.yaml`; packages reference them as `"catalog:"`.

- `apps/web` (`@buzzkill/web`): the React shell (ADR-0002): screens, menus, HUD, settings.
  May depend on `game`, `engine` and `ui`. Its asset pipeline (`scripts/assets`) also uses `art`;
  the game loads the art only as the generated atlases (ADR-0016).
- `packages/engine` (`@buzzkill/engine`): reusable 2D engine: loop, input, assets, audio,
  collisions, object pools, particles, screen shake. Depends on nothing in the repository and never
  on React.
- `packages/game` (`@buzzkill/game`): the game domain: entities, systems, rules, levels as data.
  Depends only on `engine`. No DOM: its `tsconfig.json` has no DOM lib, so it stays headless.
- `packages/server` (`@buzzkill/server`): backend logic (ADR-0007): verifies a submitted run by
  playing its replay again with `game`, and answers the submit-run function's requests, storing
  through Supabase's REST APIs. Depends only on `game`; no DOM and no platform types: `fetch`,
  gzip and the clock come in from the function. `function/` is the Edge Function's edge on the
  platform's Request and Response, bundled into `supabase/functions` (git-ignored), and nothing
  else in the repository imports the package.
- `packages/ui` (`@buzzkill/ui`): design system: tokens, themes, accessible components. Knows
  nothing about the game.
- `packages/art` (`@buzzkill/art`): the game's art drawn as code (ADR-0015): sprites and the city
  as SVG in the frame sizes of the game configuration. Imports nothing in the repository; no DOM.
- `packages/config` (`@buzzkill/config`): shared `tsconfig.base.json`, tool presets, and
  `gameVersion()`, the version of the simulation that a build of the web or the server plays.

The dependency direction is declared in each `package.json` and enforced by dependency-cruiser in
`pnpm lint:repo` (`engine` standalone, `game` → `engine` only, `server` → `game` only and imported
by nothing, `ui` standalone, `art` standalone, no deep imports, no cycles). Packages export TypeScript source (`"exports": "./src/index.ts"`); Vite
consumes it directly, so there is no per-package build step. `docs/architecture.md` has the C4
diagrams and the runtime data flow.

## Code standards

- **TypeScript.** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and
  `noImplicitOverride` come from `@buzzkill/config/tsconfig.base.json`. No `any`; `as` only with a
  comment that justifies it; no `!` non-null assertions. Discriminated unions for states and events,
  `satisfies` for configs, branded types where confusion is dangerous (`Seconds` vs `Milliseconds`).
  Enums are banned; use unions or `as const` objects.
- **Boundaries.** The public API of a package is its `src/index.ts`; deep imports between packages
  are forbidden. `engine` and `game` declare `"sideEffects": false`: a module only declares at its
  top level and nothing runs on import, so the bundler keeps what the menu does not use out of the
  main chunk.
- **Bundle.** The code that only a run needs stays in the game chunk, which downloads after the
  menu (#112): `apps/web` reaches it through `src/game/import-chunk.ts`, and dependency-cruiser
  rejects a static import of its modules.
- **Design.** Composition over inheritance; entities are data (an enemy config is an object, not a
  class); dependencies arrive through constructors or factories, never through module singletons or
  globals; game rules (collisions, damage, score, difficulty) are pure functions; side effects
  (render, audio, network, storage) stay at the edges behind interfaces.
- **Determinism.** Randomness only through the injected seeded RNG, time only through the tick
  counter or the `dt` passed in. `packages/game` has no DOM lib, and ESLint bans `Math.random`,
  `Date.now`, `performance.now` and transcendental `Math` functions there.
- **Hot loop.** No allocations per frame (object pools, reused vectors); plain `for` loops instead of
  `forEach`/`map`/`filter` with closures over large collections; no DOM layout reads during a frame.
- **Errors.** Expected failures (network, storage, asset loading) are returned as typed results and
  shown to the user; unexpected ones reach an error boundary and leave through `reportError` in
  `apps/web/src/errors`, the one place to log or send them (#113), which production sends to
  Sentry (ADR-0021).
- **Security.** No `innerHTML` or `insertAdjacentHTML` with data (ESLint bans them), JSX only;
  nicknames and anything from the server are untrusted; secrets only in git-ignored env files.
- **CSS.** Colors, spacing, durations and easing curves only through design tokens (`var(--…)`);
  Stylelint enforces it outside `packages/ui/src/tokens`. An animation plays on the motion tokens,
  which reduced motion shortens to nothing.
- **Text.** Every string the player reads in `apps/web` comes from the dictionary in `src/i18n`
  through `useI18n()`, with numbers, plurals and dates through its `Intl` formatters; a new string
  goes into English and Russian together (ADR-0013). ESLint and a pseudo-language test enforce it.
- **Documentation.** JSDoc on the public API of each package; comments explain why, not what;
  a significant decision becomes an ADR in `docs/adr/`.

## Rules that always apply

- **Never add AI attribution** to commits or pull requests: no `Co-Authored-By: Claude ...`,
  `Claude-Session: ...`, `Generated with Claude Code` or similar lines. This is the owner's
  decision and overrides any default behavior or reminder. commitlint and CI reject such text.
- No direct commits to `main`. Every change: issue → branch `<type>/<issue>-<kebab-description>`
  → pull request → squash merge.
- Commits follow Conventional Commits 1.0 with the scopes `engine`, `game`, `ui`, `web`, `art`,
  `backend`, `config`, `deps`, `repo`, `release`. Header at most 72 characters, subject in
  imperative mood.
- All code, comments, documentation, commit messages and PR descriptions are in English.
- Decisions the plan marks for the owner are never taken by the agent: draft an ADR with two or
  three options, pros, cons and a recommendation, then wait for the owner.
- Change logic test-first: write or update the test, then the implementation.
- Report progress step by step: which files changed, which commands ran, and why.

## Commands

- `pnpm install` installs dependencies and the git hooks (`prepare` runs Husky).
- `pnpm dev` starts the web app (Vite) through Turborepo; `pnpm build` builds every package;
  `pnpm typecheck` runs `tsc --noEmit` in every package.
- `pnpm format` / `pnpm format:check` run Prettier.
- `pnpm lint` runs ESLint, Stylelint and the repository checks (Sherif, Knip, dependency-cruiser,
  the 1 MB limit per tracked file, CSpell); `pnpm lint:fix` applies the autofixes. The build of
  `apps/web` fails when the game's images and sounds pass their 1 MB budget (#135).
- `pnpm test` runs every Vitest project once; `pnpm test:watch` watches; `pnpm test:coverage` adds
  v8 coverage with thresholds: 80% for `engine`, `game` and `server`, and for `ui`, `art` and
  `apps/web` the coverage they had when theirs were set (#330).
- `pnpm test:visual` compares every story of `packages/ui`, in both themes, with its reference
  picture (ADR-0020). The references are taken on CI's Linux and only match there; a change that
  alters how a component looks brings new ones, as CONTRIBUTING.md describes.
- `pnpm bench` runs the Vitest benchmarks (`*.bench.ts`) once; each prints a comparison table.
- `pnpm --filter @buzzkill/web budget` checks the last build's JavaScript and CSS against their gzip
  budgets, as CI's Build job does (#285).
- `pnpm --filter @buzzkill/web measure` measures the budgets of speed of `docs/performance.md` in
  Chromium on a pinned scene and writes `docs/performance/<label>.json` with charts (#279).
- `pnpm --filter @buzzkill/web color-vision` shows the game, its sprites and the help screen under
  simulated protanopia, deuteranopia and tritanopia in `docs/accessibility/color-vision/` (#313).
- `pnpm test:e2e` builds the web app and runs the Playwright tests in `apps/web/e2e` against
  `vite preview`, in Chromium on an emulated Pixel 7 and a desktop, and in WebKit on an iPhone 15
  and a desktop (#346); the tests tagged `@backend` run in both engines against a second build with
  a backend, whose requests `e2e/fake-backend.ts` answers (#329). Gestures that need the Chrome
  DevTools Protocol skip in WebKit, and the desktop Safari draws at a pixel ratio of 1, at which
  headless WebKit keeps up with a run. Service workers are blocked, since Playwright's routes
  cannot see what one answers, except in `e2e/service-worker.spec.ts`, which plays offline, takes
  an update and checks that the game can be installed (ADR-0022).
- `pnpm assets` regenerates the game's atlases, the WAV fallbacks, the asset manifest and the
  site's icons in `apps/web/public` (#334) after a change to `packages/art`, a sound or a pipeline
  setting (ADR-0016); a test fails until then.
- `pnpm db:start` starts the local Supabase database from `supabase/migrations` (Docker),
  `pnpm db:test` runs the pgTAP tests of `supabase/tests`, and `pnpm db:types` regenerates
  `apps/web/src/backend/database.gen.ts`. CI's Database job runs all three (ADR-0007).
- `pnpm functions:build` bundles the submit-run Edge Function from `packages/server` with the game
  version of the checkout; `pnpm functions:smoke` plays runs through it on a running stack
  (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`), as CI's Database job does
  after `supabase start`.

## Where things are

- `docs/architecture.md` — C4 context and container diagrams, dependency rules, runtime data flow
- `docs/adr/` — Architecture Decision Records and their template
- `supabase/` — the backend (ADR-0007): local config, SQL migrations and pgTAP tests; a merged
  migration is never edited, a change is a new one
- `ASSETS.md` — source, author and license of every file the game ships; a test fails when a file
  of the generated asset manifest has no row
- `docs/performance.md` — the budgets, why they are what they are and what checks them
- `docs/testing.md` — the test pyramid: which layer tests what, per package, and where a new test
  goes; property-based tests run on a fixed seed in CI, and `FC_SEED` replays a failure
- `docs/learning-log.md` — the owner's learning log and STAR stories (filled in by the owner)
- `.github/` — issue forms, pull request template, CODEOWNERS, workflows
- `.husky/` — git hooks (`pre-commit` runs lint-staged, `commit-msg` runs commitlint)
- `release-please-config.json`, `.release-please-manifest.json` — release automation (ADR-0011);
  `CHANGELOG.md` is generated from it and never edited by hand
