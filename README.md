# Buzzkill

<!-- The Wasp Queen on level 3 of a golden replay; with reduced motion, a still from the same fight. -->

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/gameplay-queen-still.webp">
  <img src="docs/images/gameplay-queen.webp" width="640" alt="A run at night: Julie, the jetpack hero, fires at the Wasp Queen over the city. The queen's bar drains and turns red and striped as she rages, and she explodes.">
</picture>

A side-scrolling Canvas shooter in TypeScript. Defend the city from an alien insect swarm, day and
night.

[![Play Buzzkill](https://img.shields.io/badge/%E2%96%B6%20Play-Buzzkill-2ea44f?style=for-the-badge)](https://buzzkill-five.vercel.app)
[![Storybook](https://img.shields.io/badge/Storybook-design%20system-ff4785?style=for-the-badge&logo=storybook&logoColor=white)](https://buzzkill-storybook.vercel.app)

[![CI](https://github.com/nazimajumaniyazova/buzzkill/actions/workflows/ci.yml/badge.svg)](https://github.com/nazimajumaniyazova/buzzkill/actions/workflows/ci.yml)
[![CodSpeed](https://img.shields.io/endpoint?url=https://app.codspeed.io/badge.json)](https://app.codspeed.io/nazimajumaniyazova/buzzkill)
[![Release](https://img.shields.io/github/v/release/nazimajumaniyazova/buzzkill)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

It started in 2023 as a team project at RS School
([shooting-game](https://github.com/nazimajumaniyazova/shooting-game)), where I wrote the game
engine. Since then I have rebuilt it solo, one reviewed pull request at a time, into a tested
monorepo with a deterministic simulation, a design system and a backend that checks every record.

## Features

- **Six levels** over the city, with the Wasp Queen at the end of the third and the sixth, and
  day or night that can change between levels.
- **Four heroes,** two of them unlocked by achievements; nine achievements in all.
- **Power-ups** dropped by insects: rounds, a life, a shield and rapid fire.
- **Three difficulties,** and slower game speeds for players who need more time to react.
- **A daily challenge:** the same run for everyone that day.
- **Leaderboards you cannot fake.** The server plays every submitted run again from its inputs
  before it accepts the score. Every run on a board can be watched as a replay, from its own link.
- **Accessible:** the whole game with the keyboard alone, played through with the NVDA screen
  reader, reduced motion, forced colors, and cues that never rely on color alone.
- **Keyboard, touch and gamepad,** with keys you can rebind, in English and Russian.
- **Installable,** and playable offline after the first visit.

## Controls

| Action | Keyboard           | Gamepad              | Touch screen                        |
| ------ | ------------------ | -------------------- | ----------------------------------- |
| Move   | Arrow keys, W or S | D-pad or left stick  | the stick at the bottom left        |
| Fire   | Space or J         | A, the bottom button | hold the button at the bottom right |
| Pause  | Escape or P        | Start                | tap the button at the top right     |

The keys can be changed in the settings, and the help screen in the game shows them all.

## Stack

- **Language and build:** TypeScript (strict), pnpm workspaces and Turborepo, Vite.
- **Game:** an engine of its own on Canvas 2D and Web Audio, no game framework.
- **Interface:** React with a design system of its own, documented in Storybook.
- **Backend:** Supabase: Postgres with Row Level Security, and an Edge Function that verifies runs.
- **Quality:** Vitest with fast-check, Testing Library and axe, Playwright in Chromium and WebKit,
  visual regression of every story, pgTAP, CodSpeed benchmarks and Lighthouse CI.
- **In production:** Vercel with a preview per pull request, and a Workbox service worker. Sentry
  for errors and Umami for cookie-less counts are in the code and wait for their accounts.

## Architecture

```mermaid
flowchart TB
  subgraph browser[Browser]
    direction TB
    web["apps/web<br/>React shell: screens, HUD, settings, service worker"]
    ui["packages/ui<br/>design system: tokens, themes, components"]
    game["packages/game<br/>deterministic simulation: rules, levels as data"]
    engine["packages/engine<br/>loop, input, assets, audio, collisions, pools"]
    art["packages/art<br/>the art as code, drawn into atlases at build time"]
  end

  subgraph supabase[Supabase]
    direction TB
    edge["Edge Function submit-run<br/>packages/server plays the replay again"]
    db[(Postgres<br/>profiles, runs, achievements)]
  end

  web --> ui
  web --> game
  web --> engine
  game --> engine
  web -. "pnpm assets" .-> art
  web -- "replay and claimed score" --> edge
  edge --> db
  web -- "boards, profile" --> db
  edge -. "the same package, the same commit" .-> game
```

- `game` is headless: no DOM, a fixed 60 ticks a second and a seeded RNG, so the same inputs give
  the same run bit for bit in a browser and in Node
  ([ADR-0009](docs/adr/0009-determinism-and-replays.md)).
- A replay is only the changes of the inputs. The server plays it again with the same `game`
  package before a score enters a board ([ADR-0007](docs/adr/0007-backend.md)).
- `engine` knows nothing of the game, and `game` knows nothing of React; dependency-cruiser
  enforces the direction in CI ([ADR-0001](docs/adr/0001-monorepo-tooling.md)).
- React draws the menus and the HUD, never the frames: the HUD reads the game through
  `useSyncExternalStore` ([ADR-0002](docs/adr/0002-ui-shell.md)).
- Every significant decision is one of [22 ADRs](docs/adr/README.md), with the options rejected.

[docs/architecture.md](docs/architecture.md) has the C4 diagrams and the runtime data flow.

## Performance

Stage 9 set budgets of speed for a mid-range phone, stood in for by Chromium with its CPU slowed
four times, and measured them on a pinned scene before and after its work
(`pnpm --filter @buzzkill/web measure`):

| Measure                                              | Budget | Before        | After  |
| ---------------------------------------------------- | ------ | ------------- | ------ |
| Frames a second, throttled phone                     | 60     | 60.0          | 60.0   |
| Work of a frame, throttled phone, 95th percentile    | 8 ms   | 3.3 ms        | 3.2 ms |
| Frames a second, throttled phone, canvas without GPU | —      | 12.9          | 32.3   |
| Work of a frame, desktop without GPU, 95th pct.      | —      | 14.1 ms       | 6.2 ms |
| Largest Contentful Paint, slow 4G                    | 2 s    | none reported | 1.46 s |
| Objects made while drawing a frame                   | none   | some          | none   |

Where the canvas is drawn without a GPU, drawing the city only where it paints and every sprite on
whole pixels took the throttled phone from 12.9 to 32.3 frames a second. Two ideas were measured
and dropped: grouping the draws by atlas, and moving the game into a Web Worker
([ADR-0008](docs/adr/0008-workers-and-offscreen-canvas.md)). Today the start page loads 117.4 kB
of JavaScript and CSS (gzip) of its 150 kB budget, which CI checks on every pull request.
[docs/performance.md](docs/performance.md) has every measurement.

## Tests

- 2,023 Vitest tests: units, property-based tests with fast-check, golden replays that pin the
  rules, and component tests with axe.
- 31 Playwright tests of the built app, each in Chromium and in WebKit, on a desktop and a phone:
  a whole record path against a fake backend, offline play, the keyboard alone and touch.
- 118 reference pictures of the design system's stories, by day and by night.
- pgTAP tests of the database's policies, and benchmarks compared with `main` on every pull
  request.

[docs/testing.md](docs/testing.md) says which layer tests what, and where a new test goes.

## What the game counts

Once its Umami Cloud account exists, production will count six events, to balance the game
([ADR-0019](docs/adr/0019-analytics.md)): a run started, a level reached, a death and its cause,
the queen defeated, a daily challenge played and a replay watched. No cookie, no identifier and
nothing about the player or the device is sent, and nothing at all under Do Not Track or Global
Privacy Control.

## What I learned

<!-- The owner writes this section, from the answers in docs/learning-log.md. -->

My notes from every stage, with what went wrong and what I would do differently, are in the
[learning log](docs/learning-log.md). Seven stories from it, short enough to tell in an interview,
are in [Interview stories](docs/interview-stories.md).

## Run it locally

You need Node.js 24 and pnpm (`corepack enable` gives the pinned version).

```sh
pnpm install       # dependencies and the git hooks
pnpm dev           # the game on http://localhost:5173
pnpm test          # the Vitest tests
pnpm test:e2e      # the Playwright tests against a production build
```

The game runs without a backend: the boards and the profile need a local Supabase, which
`pnpm db:start` starts in Docker. [CONTRIBUTING.md](CONTRIBUTING.md) has the rest.

## Documentation

- [Architecture](docs/architecture.md) and the [Architecture Decision Records](docs/adr/README.md)
- [Performance](docs/performance.md) and [Testing](docs/testing.md)
- [Threat model](docs/threat-model.md) and the [security policy](SECURITY.md)
- [Assets](docs/assets.md) and [ASSETS.md](ASSETS.md): every image and sound, its author and
  license
- [Case study](docs/case-study.md): from the 2023 team project to this architecture, and how the
  server checks a record by playing it again
- [Learning log](docs/learning-log.md) and [Interview stories](docs/interview-stories.md)
- [Contributing](CONTRIBUTING.md) and the [changelog](CHANGELOG.md)
