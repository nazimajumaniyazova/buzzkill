# ADR-0020: Visual regression of the design system

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Nazima Jumaniyazova

## Context

Plan stage 11, item 2 (#331) asks for visual regression tests of the Storybook components, and
leaves the tool to the owner: Chromatic or Playwright screenshots.

`pnpm test:storybook` already runs every story of `packages/ui` as a Vitest browser test in
Playwright's Chromium (#76): it renders the story, runs its play function and fails on an axe
violation, once as the page is and once with forced colors (#312). It never compares pixels, so a
change of a token or of a component's CSS can move or recolor every control, and CI stays green as
long as the result is accessible. The design system has 15 story files with 51 stories, each
shown in the day and the night theme.

Two facts shape every option:

- **Pixels depend on the platform.** Fonts, anti-aliasing and the GPU differ between Windows,
  macOS and Linux, so a reference image is valid only on the system and browser it was taken with.
  The owner works on Windows without Docker; CI runs on Ubuntu.
- **A reference changes on purpose.** A pull request that changes a component must be able to
  accept its new pictures, and a reviewer must see them.

## Options

### A. Chromatic

The hosted service of Storybook's makers. CI uploads the built Storybook; Chromatic takes the
snapshots in its own browsers and shows the differences in its web app, where they are accepted.

- **Pros.** No reference images in git; one environment for every snapshot, so no platform
  problem; a review UI with side-by-side and overlay views; TurboSnap snapshots only the stories a
  change can affect; it can reuse the existing Vitest browser tests.
- **Cons.**
  - An external account and a project token in CI's secrets.
  - A new dependency, `chromatic`, and a check that depends on a third party's availability.
  - The free plan gives 5,000 snapshots a month and pauses the tests when they run out, until the
    month resets.
  - 51 stories in 2 themes make about 100 snapshots a build. TurboSnap would keep most builds
    small, but a change of a token or of the theme touches every story.
  - The accept step happens outside GitHub.

### B. Vitest's `toMatchScreenshot` in the existing Storybook tests

Vitest 4 added visual regression to browser mode: `expect(element).toMatchScreenshot()` compares
an element with a reference PNG next to the test, named after the browser and the platform, and
writes the actual image and a diff on a failure.

- **Pros.**
  - No new dependency and no account: the runner, the provider and the browser are the ones
    `pnpm test:storybook` already uses.
  - The references are in git, so a change of a picture shows in the pull request's diff, where
    GitHub can compare images.
  - No monthly limit.
- **Cons.**
  - The references must come from CI's Linux. A run on Windows would compare against images it
    cannot match, so the comparison runs in CI only.
  - A new or changed picture needs a workflow that takes the screenshots on Linux and lets the
    author commit them: an artifact to download, or a commit pushed to the pull request's branch.
  - About 100 PNGs in the repository, a few megabytes; each stays under the 1 MB limit per file.
  - The diff images are artifacts of the job, less convenient than a review UI.

### C. Playwright's `toHaveScreenshot` on the built Storybook

A Playwright spec visits each story's iframe in the static Storybook and takes a screenshot with
`@playwright/test`, which the web app's end-to-end tests already use.

- **Pros.** The same in-git references as B, with Playwright's mature masking, animation freezing
  and HTML report of differences.
- **Cons.**
  - The same platform problem and update workflow as B.
  - A second runner over the same stories: it has to build Storybook and list the stories itself,
    which B gets from the Storybook plugin for free.
  - It does not see the stories' play functions or their states.

## Recommendation

**B.** The stories already run in a browser on every pull request; one assertion per story turns
them into visual tests without a service, an account, a quota or a dependency. The references stay
reviewable in the pull request.

The platform problem is real and is the price of this option:

- **Comparison.** It runs in CI only, in a Vitest instance of its own, so `pnpm test:storybook` on
  Windows stays as it is.
- **Updating references.** A `workflow_dispatch` workflow, or a label on the pull request, takes
  new references on Ubuntu and commits them to the branch, where they are reviewed like code.

If keeping references in git proves too noisy, A is the way out: Chromatic can run the same
Vitest browser tests.

## Decision

The owner chose **B** on 2026-12-09: Vitest's `toMatchScreenshot` in the Storybook tests of
`packages/ui`, compared in CI only.

- **Where it runs.** Every story takes a screenshot of what it renders, after its play function.
  The comparison is on only when the run asks for it, so
  `pnpm test:storybook` on Windows renders and checks accessibility as before.
- **Where the references live.** In git, next to the stories, named after the browser and Linux.
- **How they change.** A manual workflow takes the references on Ubuntu for a branch and uploads
  them as an artifact. The author downloads it with `gh run download`, commits the pictures and
  pushes, so every commit stays the author's and every check runs on it. A failed comparison in a
  pull request uploads the actual images and the diffs the same way.

## Consequences

- **A new job of CI** compares about a hundred pictures on every pull request that touches
  `packages/ui`.
- **A change of a token or a component** needs new references in the same pull request; the
  reviewer sees the old and the new picture in GitHub's diff.
- **The repository grows** by a few megabytes of PNGs, each under the limit of 1 MB per file.
- **No account, secret or dependency** is added. If the pictures in git prove too noisy, option A
  can run the same Vitest browser tests.
