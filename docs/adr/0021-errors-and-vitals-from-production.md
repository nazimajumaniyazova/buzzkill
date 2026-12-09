# ADR-0021: Errors and web vitals from production

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Nazima Jumaniyazova

## Context

Plan stage 11, item 4 asks for error tracking with source maps on a free plan (#332) and for web
vitals from production (#333). The service is the owner's choice; the plan names Sentry.

Today:

- **Errors.** Every unexpected error leaves through `reportError` in
  `apps/web/src/errors/report-error.ts` (#113): the error boundaries, React's root and the
  window's `error` and `unhandledrejection` events. It writes to the console only, so an error on a
  player's device is never seen. The function was made the one way out so that this decision
  touches it alone.
- **Vitals.** The speed budgets are measured in the lab only: Lighthouse on every preview (#286)
  and `pnpm measure` (#279). What players get is unknown.
- **Analytics.** Umami's cloud receives a few events without cookies or personal data
  (ADR-0019), in a build that has `VITE_UMAMI_WEBSITE_ID`.
- **Constraints from earlier decisions.**
  - The content security policy names every host the page may reach (ADR-0019, #314).
  - The main chunk has a gzip budget that CI checks (#285).
  - The production build ships no source maps.
  - New dependencies need the owner's consent.

Whatever is chosen, the same rules hold:

- Nothing personal is sent: no nickname, no player id, no IP kept, no cookies.
- Nothing is sent from a build without the service configured: development, previews, tests.
- Source maps are uploaded at build time and never served.

## Options for errors

### A. Sentry, free Developer plan

The plan's own suggestion: the `@sentry/browser` SDK, `@sentry/vite-plugin` to upload the source
maps and delete them from the build, and Sentry's issues, grouping, alerts and release tracking.

- **Pros.**
  - Grouping, stack traces mapped to the TypeScript source, release and browser breakdowns, and
    email alerts, with nothing to build.
  - An EU data region.
  - 5,000 errors a month for one user, more than a small game needs.
- **Cons.**
  - Two new dependencies.
  - About 25 kB gzip for an errors-only SDK, by third-party measures; it can be imported on the
    first error, outside the main chunk.
  - An account and an auth token in CI's secrets.
  - A new host in the policy.
  - Its server keeps IP addresses unless the project's setting says otherwise.

### B. GlitchTip, hosted

An open-source tracker that accepts Sentry's SDKs, so the code is that of A with another DSN.

- **Pros.** As A, and it can run on our own server later without changing the code.
- **Cons.**
  - 1,000 events a month on its free plan, a fifth of Sentry's.
  - A plainer interface.
  - Source maps go through Sentry's tools against GlitchTip's API, which is less tried.

### C. Our own endpoint on Supabase

A small Edge Function stores reports in a `client_errors` table that only the service role
reads. CI keeps the source maps as private artifacts, and a script maps a stored stack to the
source.

- **Pros.**
  - No third party.
  - No SDK in the bundle: a `fetch` in `reportError`.
  - The data stays in the project's database.
- **Cons.**
  - Grouping, alerts, mapping stacks and a way to read them are ours to build and maintain.
  - The endpoint is public, so it needs a size limit, a rate limit and a cleanup, all on the free
    database's quota.
  - Stage 11 does not hold that much work.

## Options for web vitals

1. **Umami, through the existing analytics.**
   - LCP, INP and CLS are measured with the `web-vitals` library, about 2 kB, or with
     `PerformanceObserver` by hand.
   - Each is sent once per page view as an event with its value.
   - No new service or host.
   - Each page view sends one more event, against the free plan's monthly quota, 100,000 events
     by third-party listings.
   - Umami shows sums and counts, not percentiles, so the 75th percentile needs an export.
2. **The error service's performance monitoring** (A or B). Sentry collects the vitals with its
   tracing integration and shows percentiles, but tracing adds to the SDK's size and to a second
   quota.
3. **Neither.** The lab measures stay the only measures.

## Recommendation

- **Errors: A, Sentry.**
  - The SDK is loaded with a dynamic import on the first report, so the main chunk does not grow.
  - It runs in the EU region, with `sendDefaultPii` off and the project's "prevent storing IP
    addresses" on.
  - Source maps are uploaded by the Vite plugin in the production build and deleted from `dist`.
  - `reportError` stays the one way out.

  C would be the most private, but it moves stage 11's time from the game to an error tracker.

- **Vitals: 1, Umami.** It is already trusted with the same privacy rules, and its events can carry
  the three values. Use `web-vitals` rather than hand-written observers, whose INP is easy to get
  wrong. Percentiles are read from an export once a week while the numbers are new.

New dependencies, if accepted: `@sentry/browser`, `@sentry/vite-plugin` (build only) and
`web-vitals`.

The owner creates the Sentry account and project, adds `SENTRY_AUTH_TOKEN` to the repository's
secrets, and adds the DSN as `VITE_SENTRY_DSN` to Vercel's production environment.

## Decision

The owner chose the recommendation on 2026-12-09 and agreed to the three dependencies:
`@sentry/browser`, `@sentry/vite-plugin` and `web-vitals`.

- **Errors: Sentry**, on the free Developer plan in the EU region.
  - `reportError` loads the SDK with a dynamic import on its first report and sends through it.
  - The SDK sends no personal data, and the project does not store IP addresses. SDK 11 replaced
    `sendDefaultPii` with `dataCollection`, whose default asks Sentry to infer the IP address;
    the client sets `userInfo: false` (#343).
  - Only production builds with a DSN send anything.
- **Source maps** are uploaded by the Vite plugin during the production build on Vercel and deleted
  from the output, so they are never served.
- **Vitals: `web-vitals` to Umami.** LCP, INP and CLS of a page go to Umami as an event with the
  value and its rating, under the same rules as the other events: production only, and nothing
  while the browser asks for Do Not Track or Global Privacy Control.

What the owner sets up, since the agent creates no accounts:

- **The Sentry account and project**, in the EU region, with IP addresses not stored.
- **`VITE_SENTRY_DSN`** in Vercel's production environment. A DSN is public by design; it only
  lets a page send events.
- **`SENTRY_AUTH_TOKEN`** in Vercel's production environment, marked sensitive, with only the
  scope that uploads source maps. It has no `VITE_` prefix, so Vite never puts it in the bundle,
  and it is never committed.

## Consequences

- **The content security policy** lets the page connect to Sentry's ingest domain in the EU.
- **The main chunk does not grow**: the SDK is a chunk of its own that a page without an error
  never downloads. An error that stops the page before the chunk loads is lost.
- **The free plan's 5,000 errors a month** are enough for a game of this size; past them, Sentry
  drops events until the month resets.
- **Umami's Hobby plan** takes the three vitals of each page view along with the game's events.
- **`docs/architecture.md` and the threat model** name Sentry and what it receives.
