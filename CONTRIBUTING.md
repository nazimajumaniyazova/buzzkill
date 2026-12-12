# Contributing

Buzzkill is a solo portfolio project, but it is run like a team repository: every change goes
through an issue, a short-lived branch and a reviewed pull request. This page is the short
version of the rules; the tooling enforces most of them. For the map of the packages and the
runtime data flow read [docs/architecture.md](docs/architecture.md); for the reasoning behind the
structure read the [ADRs](docs/adr/README.md).

## Getting started

Requirements: Node.js 24 LTS (see `.nvmrc`) and pnpm. The exact pnpm version is in the
`packageManager` field of `package.json`; `corepack enable` or `npm install -g pnpm` both work.

```bash
pnpm install        # also installs the git hooks
pnpm dev            # web app on http://localhost:5173
pnpm build          # every package, through Turborepo
pnpm typecheck      # tsc --noEmit in every package; in ui, cmk first writes the *.module.css.d.ts
pnpm lint           # ESLint, Stylelint, Sherif, Knip, dependency-cruiser, CSpell
pnpm test           # Vitest, all projects; pnpm test:coverage adds coverage
pnpm test:storybook # every story in Chromium; once: pnpm --filter @buzzkill/ui exec playwright install chromium
pnpm test:visual    # every story against its reference picture, which only CI's Linux matches
pnpm test:e2e       # the built app in Chromium and WebKit, on phones and desktops (#153, #346)
pnpm storybook      # Storybook of the design system on http://localhost:6006
pnpm bench          # benchmarks of the engine and the game
pnpm assets         # regenerate the atlases, WAVs and asset manifest after changing art or a sound
pnpm db:start       # the local Supabase database, built from supabase/migrations; needs Docker
pnpm db:test        # the pgTAP tests of supabase/tests against it
pnpm db:types       # regenerate apps/web/src/backend/database.gen.ts from it
pnpm format:check   # Prettier
```

Which kind of test a change needs, and where it goes, is in [docs/testing.md](docs/testing.md):
the layers from unit tests to Lighthouse, what each package uses, and what runs each in CI.
A property-based test that fails prints its seed; `FC_SEED=<seed> pnpm test` plays it again.

`pnpm lint` runs ESLint, Stylelint, Sherif, Knip, dependency-cruiser and CSpell; `pnpm lint:fix`
applies the autofixes. `pnpm test` runs every Vitest project; `pnpm test:coverage` enforces the
coverage thresholds of the root `vitest.config.ts`: 80% for `engine`, `game` and `server`, and
what `ui`, `art` and `apps/web` held when theirs were set (#330). `pnpm test:storybook` renders every story of `packages/ui`
in Playwright's Chromium, runs its play function and fails on an accessibility violation; it
needs the browser installed once (the command above) and runs in CI on every pull request. The
same Chromium runs `pnpm test:e2e`: Playwright builds the web app, serves it with `vite preview`
and plays it on an emulated Pixel 7, with touch gestures, and on a desktop with a mouse (#153).
WebKit, Safari's engine, plays it on an iPhone 15 and a desktop (#346), and needs installing once:
`pnpm --filter @buzzkill/web exec playwright install webkit`. The gestures that hold, drag or use
two fingers go through the Chrome DevTools Protocol, so on the iPhone those tests skip. A second
build has a backend's address, and the tests tagged `@backend` answer its requests with the fake
of `e2e/fake-backend.ts`, in both engines: a run sent, shown on the board and watched again
(#329). The tests block the service worker, whose answers Playwright's routes cannot see, except
those of `e2e/service-worker.spec.ts`: it plays offline after one visit and takes a new version
from the menu, which it makes by changing `dist/sw.js` and puts back (ADR-0022).
It runs in CI on every pull request as the **E2E** check. The
**Accessibility** page of that Storybook names the WAI-ARIA pattern of every component and walks
through each with the keyboard; a new component gets its pattern as the `docs.subtitle` of its
stories, a row on that page and an axe assertion in its test. `pnpm bench` runs the `*.bench.ts` files; in CI, CodSpeed
runs them on every pull request and fails the check when one gets slower than its threshold
(ADR-0012).

The **Visual** check compares every story, in the day and the night theme, with its reference
picture in the `__screenshots__` folder next to its stories (ADR-0020). Fonts and anti-aliasing
differ between systems, so the references are taken on CI's Ubuntu; `pnpm test:visual` on Windows
or macOS writes pictures of its own, which git ignores. When a change to the design system changes
how it looks on purpose, the pull request brings the new references:

1. Get them from Linux. A failed **Visual** check uploads `visual-differences`, the actual
   pictures and their diffs, and `visual-references`, a full set taken from the branch. The
   **Visual references** workflow, run on the branch from the Actions tab or with
   `gh workflow run visual-references.yml --ref <branch>`, uploads the same full set.
2. Replace the old ones with them, from the root of the repository:

   ```sh
   git rm -q --ignore-unmatch "packages/ui/*__screenshots__/*-linux.png"
   gh run download <run-id> --name visual-references
   tar -xf visual-references.tar
   ```

3. Look at the changed pictures in the pull request's diff, then commit them.

A new image or sound starts as a source: art in `packages/art`, or a downloaded file with its
license in `apps/web/assets-src`. `pnpm assets` then generates what the game loads (ADR-0016), and
the file gets a row in `ASSETS.md` with its source, author and license. The asset tests fail until
both are done.

Two size limits hold (#135, `docs/performance.md`): no file tracked by git over 1 MB, checked by
`pnpm lint`, and at most 1 MB of images and sounds in the game's build, checked by every
`pnpm build`, which prints the total. Make a file smaller before raising a limit; a raise needs a
pull request that says why.

The backend is a Supabase project (ADR-0007), and `supabase/` holds what the repository owns of
it:

- `config.toml`, the settings of the local database;
- `migrations/`, the SQL that builds the schema;
- `tests/`, pgTAP tests.

A change to the schema is a new migration (`pnpm exec supabase migration new <name>`), never an
edit of one that has been merged. A new migration also needs a test and `pnpm db:types`.

Access to the data has two layers, both set in the migration that creates a table:

- **Policies** (Row Level Security) decide which rows a role may touch.
- **Grants** decide which statements and columns a role may use at all. Supabase grants every
  statement to `anon` and `authenticated` by default, so revoke what no policy allows; otherwise
  the attempt changes no row instead of failing.

`supabase/tests/database/policies.test.sql` tries every statement as each role: a visitor, a
signed-in player and the service role. A new table or policy gets its checks there, or in a
file of its own that tries the same roles, as `suspicious-runs.test.sql` does for the log of
#218.

The local database runs in Docker. Without Docker, the **Database** check of CI does the same on
every pull request: it starts the database from the migrations, runs the tests and fails when
`database.gen.ts` is out of date.

## Workflow: GitHub Flow

1. Every task starts with an issue (typos and tiny chores are the exception). Use the issue forms
   and describe the acceptance criteria as a task list.
2. Branch from the current `main`: `<type>/<issue-number>-<short-kebab-description>`, for example
   `feat/12-object-pools`, `fix/27-touch-input-ios`, `docs/3-adr-monorepo`.
3. Keep the branch short-lived (a few days at most); split big tasks into several PRs.
4. Rebase on `main` before opening the PR (`git rebase main`, never merge `main` into the branch).
5. Open the PR, let CI pass, get it reviewed, squash merge. The branch is deleted automatically.
6. `main` always builds, passes the tests and is deployed.

## Commits: Conventional Commits 1.0

```
<type>(<scope>): <subject>

<body: why, not what; wrapped at 100 columns>

Closes #12
```

- Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `ci`, `chore`, `revert`.
- Scopes: `engine`, `game`, `ui`, `web`, `art`, `backend` (`supabase/` and `packages/server`), `config`, `deps`, `repo`, `release`.
- Subject: imperative mood, lower-case first letter, no trailing period; the whole header is at
  most 72 characters.
- One commit is one logical change, and the project builds on every commit. No `wip`, `fix`,
  `update` or `minor changes`.
- Breaking changes to a package's public API: `!` after the type or a `BREAKING CHANGE:` footer.
- Tidy the history before opening the PR (`git commit --fixup` + `git rebase --autosquash`, or
  `git reset --soft` and recommit).
- Commits are signed (SSH signing, shown as "Verified" on GitHub).
- **No AI attribution.** Lines such as `Co-Authored-By: Claude ...`, `Claude-Session: ...` or
  `Generated with Claude Code` are not allowed in commits or PR descriptions. The `commit-msg`
  hook and CI reject them.

`commitlint` checks every message locally (Husky `commit-msg` hook) and in CI.

## Pull requests

- Title = the future squash commit header, in Conventional Commits format.
- Fill in the template: What, Why (with `Closes #N` and the ADR if any), How, Testing,
  Screenshots / GIF, Performance, Checklist.
- Aim for at most ~400 changed lines, excluding lock files and generated code.
- Unfinished work is a Draft PR. Review your own diff on GitHub before asking for review.
- Review comments are addressed with new commits; the history is not rewritten after review.
- The simulation is deterministic (ADR-0009), so its results are pinned: the golden replays in
  `packages/game/fixtures/replays/` and the scenarios in `packages/game/src/replay/`. A change
  that moves any of their scores, ticks or hashes says why under How and updates them with
  `pnpm vitest -u`. An unexplained change is a bug.

## Architecture decisions

Significant decisions are recorded in `docs/adr/` (context, options, decision, consequences).
Decisions marked for the owner in the project plan are taken by the owner; contributors and AI
agents prepare the ADR draft with options and a recommendation, then wait.

## Releases

Releases follow Semantic Versioning and the milestones of the project plan (v0.1 Playable, v0.2
Polished, and so on). release-please (ADR-0011) keeps a pull request titled `chore(release): x.y.z`
open against `main`: it accumulates the changelog from the Conventional Commits merged since the last
release and bumps `version` in `package.json`. Merging that pull request creates the tag `vx.y.z` and
the GitHub Release; nothing is released by hand and `CHANGELOG.md` is never edited by hand. Since
v1.0.0 a breaking change bumps the major version, a feature the minor and a fix the patch. A
milestone that needs a version release-please would not choose, as v1.0.0 did, sets `release-as`
in `release-please-config.json`, and the next pull request after the tag removes it again.

The action runs with the workflow's own `GITHUB_TOKEN`. Tags it creates do not trigger other
workflows, which is fine: production deploys come from the merge commit on `main`.

## Deploys

Vercel deploys every commit on `main` as the web app, and every pull request as a preview. The
backend follows once CI has passed on that commit: the workflow `deploy-backend.yml` applies the new
migrations to the Supabase project, then deploys the submit-run function, bundled from the same
commit, so it plays the replays of the web build it was deployed with (ADR-0009). A migration
therefore reaches production the moment its pull request is merged, and must work with the web
build still running until Vercel serves the new one.

The workflow does nothing until the repository has the variable `SUPABASE_PROJECT_REF` and the
secrets `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD`. It can also be run by hand from `main`.

### Setting up the hosted services

The owner does this once, in the order below; everything is on free plans. Until it is done,
production plays without a backend, counts nothing and sends no error, as previews and development
do.

**1. The Supabase project** (#214).

1. Create a project on supabase.com, in a region near the players. Keep its database password: it
   becomes the secret `SUPABASE_DB_PASSWORD`.
2. Note the project's reference, the subdomain of its URL `https://<ref>.supabase.co`.
3. In **Authentication → Sign In / Providers**:
   - turn on anonymous sign-ins: a player gets an anonymous session when they send a first run;
   - turn on manual linking (beta), which linking GitHub (#217) needs.
4. Under **Settings → API Keys**, or in the project's **Connect** dialog, copy the publishable key,
   `sb_publishable_…`. It is safe in a browser, since Row Level Security guards every table. Never
   give the web app the secret key: it bypasses Row Level Security, and `backendConfig` refuses a
   key that starts with `sb_secret_`.
5. Create a personal access token at
   [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens). It
   becomes the secret `SUPABASE_ACCESS_TOKEN`.

The submit-run function needs no secret of ours. Supabase gives a deployed function its project's
URL and keys (`SUPABASE_URL`, `SUPABASE_SECRET_KEYS`), and `supabaseConfigFromEnv` reads them.

**2. The GitHub repository.** Open **Settings → Secrets and variables → Actions**.

1. Add the variable `SUPABASE_PROJECT_REF` with the project's reference, as a **repository**
   variable. The workflow reads it in its job's `if`, before the job's environment exists, so a
   variable of the `production` environment would not be seen.
2. Add the secrets `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD`, to the repository or to
   the `production` environment.
3. Run **Deploy the backend** by hand from `main`, under Actions. It applies every migration,
   deploys submit-run and waits until the function answers. From then on it runs after CI passes
   on `main`.

**3. Vercel.** In the project's **Settings → Environment Variables**, add these for
**Production** only:

- `VITE_SUPABASE_URL`: `https://<ref>.supabase.co`;
- `VITE_SUPABASE_PUBLISHABLE_KEY`: the publishable key.

A preview with them would send its runs to the production database. Redeploy production
afterwards: Vite writes the variables into the build.

Then check production:

- a finished run reaches the boards;
- `/replay/<a run's id>` opens the replay rather than a 404;
- the built page's `connect-src` names the Supabase project.

**4. GitHub sign-in** (#217), for linking an anonymous player to a GitHub account.

1. Register an OAuth app at [github.com/settings/developers](https://github.com/settings/developers):
   - the homepage is the production site;
   - the authorization callback URL is `https://<ref>.supabase.co/auth/v1/callback`.
2. In Supabase, under **Authentication → Sign In / Providers → GitHub**:
   - turn it on;
   - enter the app's client ID and client secret;
   - save.
3. In **Authentication → URL Configuration**, set the site URL to the production site, where a
   link returns.

**5. Umami Cloud** (ADR-0019).

1. Sign up at umami.is and pick the **EU** data region during setup. The region cannot be changed
   afterwards without Umami's support.
2. Under **Websites → Add website**, add the site:
   - the name is free;
   - the domain is production's.
3. Copy the website ID: it is in the tracking code that **Edit** shows for the website.
4. In Vercel, add `VITE_UMAMI_WEBSITE_ID` for **Production** only, and redeploy.

The game sends its events to `https://gateway.umami.is/api/send`, the host Umami's documentation
names for Umami Cloud. It names no other host for the EU region, whose choice applies to where the
data is stored.

**6. Sentry** (ADR-0021), for the errors of production.

1. Sign up at sentry.io on the free Developer plan. When the organization is created, pick the
   **EU** data storage location; it cannot be moved afterwards.
2. Create a project for the **Browser JavaScript** platform. Note the organization's and the
   project's slugs, from the project's URL.
3. In the project's **Settings → Security & Privacy**, turn on **Prevent Storing of IP
   Addresses**, and keep the data scrubber on. The game already asks Sentry not to infer the
   address; this makes sure none is kept.
4. In the project's **Client Keys (DSN)**, copy the DSN. It is public by design: it only lets a
   page send events.
5. Create an organization auth token under **Settings → Auth Tokens**. Its default scope uploads
   source maps and nothing more. Keep it nowhere but Vercel.
6. In Vercel, add these for **Production** only, and redeploy:
   - `VITE_SENTRY_DSN`: the DSN;
   - `SENTRY_ORG` and `SENTRY_PROJECT`: the slugs;
   - `SENTRY_AUTH_TOKEN`: the token, marked **Sensitive**. Never with a `VITE_` prefix, which
     would ship it to every browser; the build refuses one that has it.

Then check production:

- the build's log shows the source maps uploaded, and `/assets/<a chunk>.js.map` is a 404;
- the built page's `connect-src` names the ingest host of the DSN;
- an error reaches Sentry: in the browser's console, `setTimeout(() => { throw new Error('Check') })`
  shows up as an issue with the tag `source: window`, and no IP address under its user.

A free Supabase project pauses after a week of low activity. Until it wakes, the boards say they
are offline and the runs wait in the queue.

## Dependencies

Renovate opens update pull requests every Monday, grouped by tool (eslint, vitest, react, …), and
merges minor and patch updates of dev tooling itself once CI is green. New releases are proposed only
after three days in the wild. Major updates, and every TypeScript update, wait for a review. Do not
edit `pnpm-lock.yaml` by hand; `pnpm install` keeps it in sync with the catalog in
`pnpm-workspace.yaml`.

### The audit

CI's Quality job runs `pnpm deps:audit`, which reads `pnpm audit` for the whole workspace and the
production dependencies alone (#315):

- **It fails** on a high or critical advisory in a production dependency of a package that
  reaches players: `apps/web`, `packages/engine`, `packages/game`, `packages/ui` or
  `packages/server`.
- **It reports** every other advisory in the job's summary: moderate ones, and those that reach
  only the tools, such as ESLint or Vitest, or `packages/config`, whose test presets nothing that
  ships imports.

When it fails, or reports something worth fixing:

1. Update the package if a patched release fits its range: `pnpm update <package> --recursive`.
2. If only a tool depends on it and the tool has not caught up, pin the patched release of the
   same major version under `overrides` in `pnpm-workspace.yaml`, with a comment that says which
   tool needs it and when to remove it.
3. If no patched release exists, or it is a major version the tool cannot take, record in the pull
   request why the advisory does not reach players, and leave it to Renovate's security alerts.

On 2026-12-04, `ws` and `cross-spawn` were pinned that way, and three moderate advisories of
`minimatch` and `glob` were left: they reach only ESLint and Storybook's docgen plugin, and their
fixes are new major versions those tools do not take yet.
