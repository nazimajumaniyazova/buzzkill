# Threat model

What Buzzkill protects, from whom, against which attacks, and the defense and the test of each
(#316). The defenses were built over stage 8 (ADR-0007, ADR-0009, ADR-0014) and stage 10 (ADR-0019,
#314, #315); this page puts them in one place. A new table, endpoint or secret adds its rows here,
with a test, in the same pull request: `packages/config/lint/threat-model.test.ts` fails when an
attack names no test, or names one that does not exist.

Tests are named `file :: test`, with the path from the root; pgTAP files have no describe blocks,
so their tests are named by their description. CI runs all of them on every pull request: Vitest
in the Tests job, pgTAP and `packages/server/scripts/smoke.ts` in the Database job, Playwright in
the E2E job and the lint in the Quality job.

## What is worth protecting

- **The boards.** A record means a run that was played. Players compare themselves on it, and a
  board full of forged scores is worthless.
- **Players' data.** A profile (a nickname), the runs and the achievements of an account. Runs,
  nicknames and achievements are public by design; what is a player's own is the right to write
  them.
- **The players' browsers.** Nicknames and replays come from other players; none of it may run
  as a script in someone else's page.
- **The secrets.** The project's secret key passes Row Level Security; the deploy tokens can change
  the database and the function.
- **The service.** The backend is Supabase's free plan: 2 s of CPU per function request, 500 MB of
  database. Whoever exhausts either takes the boards down for everyone.
- **The code that ships.** A compromised dependency or workflow runs in every player's browser or
  with the repository's tokens.

## Who could attack

| Attacker             | Can                                                                                                                                | Wants                                        |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| A cheating player    | Read the open source and the replay format, edit their browser's storage and requests, sign in anonymously as often as Auth allows | A record they did not play                   |
| A script             | Send requests to the function and to PostgREST with the public key, without a browser                                              | Records in bulk, or to wear the service down |
| A malicious visitor  | Choose a nickname, which every board shows                                                                                         | To run script in other players' pages        |
| Someone reading code | Read the repository, the bundle and the CI logs                                                                                    | A secret key                                 |
| A supply chain       | Publish a malicious version of a dependency or an action                                                                           | To run in the build, in CI or in the browser |

Out of scope: a compromise of Supabase, Vercel or GitHub themselves, and of the owner's machine or
accounts.

## Where trust ends

- **The browser is untrusted.** Everything it sends, the replay, the claimed result, the speed and
  the body's size included, is checked again on the server.
- **The submit-run function is trusted.** It alone holds the secret key, and it alone writes runs.
- **The database trusts its roles.** `anon` and `authenticated` reach it through PostgREST with the
  public key, under Row Level Security and column grants; `service_role` is the function.
- **Stored replays are trusted by the client** only because the function wrote them, after playing
  them again.

## The attacks

### Forged runs

| Attack                                                  | Defense                                                                                                                                                   | Tests                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A score the replay does not reach                       | The function plays the replay again with `simulate` and compares score, level, ticks and state hash (ADR-0009); a mismatch is logged and refused with 422 | `packages/server/src/verify.test.ts :: refuses a run whose replay plays to another score, and marks it suspicious`; `… :: refuses a run whose state hash differs, even with the same score`; `packages/server/src/submit-run.test.ts :: logs a replay that plays to another result, and answers 422 without the found result`; smoke: "the forged run is refused with 422 and logged as suspicious" |
| A daily run of another day                              | The seed must be the day's (`parseReplay`), and the day today's or yesterday's by the server's clock                                                      | `packages/server/src/verify.test.ts :: refuses a daily run of another day`; `packages/game/src/replay/format.test.ts :: rejects a daily run whose seed is not its day's, or whose date is not a date`; `supabase/tests/database/schema.test.sql :: a daily run needs its date`                                                                                                                      |
| A run that never ends, to burn the function's CPU       | At most 15 minutes of play (54,000 ticks) are simulated; an unfinished run is refused                                                                     | `packages/server/src/verify.test.ts :: refuses a run that is not over by the tick limit`; `… :: plays at most 15 minutes of a run by default, within the CPU of an Edge Function`; `packages/game/src/replay/format.test.ts :: rejects more input changes than the limit`                                                                                                                           |
| A replay of another build, which would play differently | The replay's game version must be the function's, a hash of the simulation's sources; otherwise 409                                                       | `packages/server/src/verify.test.ts :: asks the client to reload when the replay comes from another version of the game`; `packages/config/game-version/index.test.ts :: changes with %s`; smoke: "a run of another build is refused with 409"                                                                                                                                                      |
| A malformed submission or replay                        | A schema for the submission and for the replay: enums, a 32-bit seed, canonical inputs, unknown fields dropped; database checks behind them               | `packages/server/src/verify.test.ts :: refuses a request that is not JSON, or not a submission`; `… :: refuses a replay the game cannot read, with the reason`; `packages/game/src/replay/format.test.ts :: rejects %s`; `supabase/tests/database/schema.test.sql :: the speed is 50, 75 or 100 %`                                                                                                  |
| A run stored for another player                         | The player is the one of the bearer token, read from Auth; the body names no player, and only the function may insert a run                               | `packages/server/src/submit-run.test.ts :: stores a run as the player of the token, whoever the body names`; `… :: answers 401 to a request with %s, before reading it`; `supabase/tests/database/policies.test.sql :: a player cannot store a run, not even their own`                                                                                                                             |
| A slowed run on the boards                              | Only runs at 100 % enter a board (ADR-0014); the speed is the client's word, see the accepted risks                                                       | `supabase/tests/database/boards.test.sql :: a slower run is no one's place on a board`; `packages/server/src/verify.test.ts :: keeps the speed the run was played at, in percent (ADR-0014)`                                                                                                                                                                                                        |

### Other players' data

| Attack                                                     | Defense                                                                                                                 | Tests                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Changing or deleting another player's run                  | No client role may insert, update or delete a run: Row Level Security has one read policy, and the grants are read only | `supabase/tests/database/policies.test.sql :: a player cannot change a run`; `… :: a player cannot delete a run`; `supabase/tests/database/grants.test.sql :: a player only reads the runs: the server writes them`                                                                                              |
| Renaming another player, or taking their profile           | A player inserts and updates only the profile whose id is theirs, and only its nickname                                 | `supabase/tests/database/policies.test.sql :: a player cannot rename the profile of another`; `… :: a player cannot create the profile of another`; `… :: a player cannot hand their profile to another`; `supabase/tests/database/grants.test.sql :: a player gives a new profile its id, and never changes it` |
| Writing achievements into another account                  | Inserts only with the player's own id; the merge function writes only the caller's rows                                 | `supabase/tests/database/policies.test.sql :: a player cannot record an achievement of another`; `supabase/tests/database/achievement-merge.test.sql :: the achievements of another player are left as they are`; `… :: a call without a player is refused`                                                      |
| Reading the log of suspicious runs                         | No policy and no grant for a client role                                                                                | `supabase/tests/database/suspicious-runs.test.sql :: a player cannot read the log, even of their own attempts`; `supabase/tests/database/grants.test.sql :: a visitor never touches the log`                                                                                                                     |
| Reaching the tables past their policies through the boards | The `best_runs` view runs with the rights of who asks and leaves the replay out                                         | `supabase/tests/database/boards.test.sql :: it reads the tables with the rights of who asks, so their policies hold`; `… :: nobody writes through it`                                                                                                                                                            |
| Taking over a session on the way back from GitHub          | PKCE, no session read from the URL on its own, the code exchanged explicitly                                            | `apps/web/src/backend/player.test.ts :: finishes the way back from GitHub by exchanging its code for the session`; `… :: is no way back at any other address, a code alone included`                                                                                                                             |

### Injection

| Attack                                                    | Defense                                                                                                                          | Tests                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Markup in a nickname, run in other players' pages         | Text is rendered by JSX; the nickname rules allow letters, digits and `._-` only, in the client and in a database constraint     | `apps/web/src/boards/BoardsScreen.test.tsx :: shows a nickname with markup as the text it is`; `supabase/tests/database/nickname.test.sql :: no markup`; `apps/web/src/backend/nickname.test.ts :: are the ones the database checks, so the server refuses what the client would`                                            |
| A nickname that hides or reverses text                    | No right-to-left override and no invisible character, in the same rules                                                          | `supabase/tests/database/nickname.test.sql :: no right-to-left override, which would show the rest of the name reversed`; `… :: no invisible character`                                                                                                                                                                      |
| A string of HTML written into the page by the code itself | ESLint refuses `innerHTML`, `outerHTML`, `insertAdjacentHTML` and `dangerouslySetInnerHTML`                                      | `packages/config/lint/security.test.ts :: refuse every way to write HTML into the page in %s`; `… :: refuse dangerouslySetInnerHTML in the React code of %s`                                                                                                                                                                 |
| A script that got into the page anyway, or a framing site | A strict content security policy: scripts only from the app's origin, connections only to its backend; no framing, COOP and CORP | `apps/web/scripts/content-security-policy.test.ts :: allows nothing but what the app loads, each from its own origin (#314)`; `apps/web/scripts/hosting.test.ts :: lets no other site frame the game, in the policy a meta tag cannot carry`; `apps/web/e2e/security-policy.spec.ts :: runs no script written into the page` |
| SQL injection                                             | No SQL is built from input: PostgREST with JSON bodies, the query builder, functions with `search_path = ''`                     | `packages/server/src/supabase-store.test.ts :: inserts the run as a row of runs and answers with its id`; `supabase/tests/database/achievement-merge.test.sql :: what is not an array is refused`                                                                                                                            |
| A stored replay or row the client cannot read             | Rows are checked with schemas, replays parsed, run ids checked as UUIDs before a query                                           | `apps/web/src/backend/replays.test.ts :: says what cannot be read is unreadable: no hex, no gzip, no replay`; `apps/web/src/backend/boards.test.ts :: keeps a player without a nickname, and leaves out a row it cannot read`                                                                                                |

### Secrets

| Attack                                                   | Defense                                                                                                                    | Tests                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A secret key given to the build, and so to every browser | The build fails when a `VITE_` variable holds a secret key or a legacy service role JWT; the app refuses to use one too    | `apps/web/scripts/secrets.test.ts :: names every VITE_ variable that holds a secret key, which the build would ship`; `apps/web/src/backend/config.test.ts :: knows a secret key and a legacy service role key, which pass Row Level Security`; `… :: never takes a secret key, which must not reach a browser` |
| A secret key in the repository                           | Env files are ignored by git; the key lives only in the function's secrets on Supabase; CI uses the local stack's own keys | `packages/config/lint/repository.test.ts :: keeps %s out of git, where a key would be public`; no scanner, see the accepted risks                                                                                                                                                                               |
| The function's key sent where it should not go           | It is read from the function's environment and sent only to the project's own API, in `apikey`                             | `packages/server/src/supabase-store.test.ts :: sends a secret key only as apikey, and a legacy JWT key as the bearer too`; `packages/server/function/handler.test.ts :: reads the project and its server key from the environment when it starts`                                                               |
| Internal errors that leak                                | Failures go to the function's log; the client gets a generic 503, and a forged run never learns the found result           | `packages/server/src/submit-run.test.ts :: answers 503 when %s fails, and reports it`; `… :: logs a replay that plays to another result, and answers 422 without the found result`                                                                                                                              |

### Dependencies

| Attack                                     | Defense                                                                                                                                                                      | Tests                                                                                                                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A known vulnerability in a shipped package | `pnpm deps:audit` fails CI on a high or critical advisory that reaches the game and reports the rest (#315); Renovate raises security updates at once                        | `packages/config/audit/index.test.ts :: fails on a high or critical advisory in a dependency the game ships`; `… :: reports what reaches only the tools, and what is moderate, without failing`             |
| A malicious new version                    | Renovate waits 3 days before proposing a release; CI installs the lockfile frozen; install scripts run only for `esbuild` and `unrs-resolver`                                | `packages/config/lint/repository.test.ts :: lets a new release wait three days before Renovate proposes it`; `… :: installs the dependencies of the lockfile as they are, in CI`                            |
| A compromised action                       | Every action is pinned to a commit SHA; workflows read by default and never run on `pull_request_target`; the backend deploys only from a CI run on this repository's `main` | `packages/config/lint/repository.test.ts :: pins every action of another repository to a commit, which a tag is not`; `… :: runs no workflow on pull_request_target, where a fork's code meets the secrets` |

### Denial of service

| Attack                                          | Defense                                                                                                                           | Tests                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A huge request                                  | 413 for a request that announces more than 128 KiB, before Auth; the body is read no further than 128 KiB, whatever it announces  | `packages/server/src/submit-run.test.ts :: answers 413 to a request that announces too many bytes, before reading it`; `… :: answers 413 to a request over its size that does not announce it, reading no further`; `packages/server/function/handler.test.ts :: refuses a streamed body over its size, reading no more of it than the limit` |
| Filling the database with runs                  | At most an hour of play stored per player in an hour, and the run that began before it; a stored replay is at most 64 KiB gzipped | `supabase/tests/database/run-rate.test.sql :: one tick more is refused with the state PostgREST answers as 429`; `packages/server/src/submit-run.test.ts :: answers 429 with Retry-After when the player has submitted an hour of play this hour`; `supabase/tests/database/schema.test.sql :: a compressed replay weighs at most 64 KiB`     |
| Beating the hour's limit with runs sent at once | Each player's inserts take a lock, so each sums the hour with the others                                                          | `supabase/tests/database/run-rate.test.sql :: two runs of one player stored at once wait for each other, so both count`                                                                                                                                                                                                                       |
| Filling the log of suspicious runs              | At most ten attempts per player a day are kept                                                                                    | `supabase/tests/database/suspicious-runs.test.sql :: a player keeps ten attempts a day`; `… :: the attempts over the limit are the ones dropped`                                                                                                                                                                                              |
| Too many achievements at once                   | The merge takes at most 64                                                                                                        | `supabase/tests/database/achievement-merge.test.sql :: more than 64 achievements at once are refused`                                                                                                                                                                                                                                         |

## Accepted risks

What has no defense, or one that cannot be tested in the repository, and why.

- **A replay copied from another player.** Replays are public, so a player can submit a record's
  replay as their own, and it verifies. Nothing ties a replay to who played it. A defense changes
  the boards or the replay format, which is the owner's decision; until then, the copy shows on
  the board next to the original, both of the same time and score.
- **Bots and computed runs.** Playing the replay again proves it reaches its score, not that a
  person played it (ADR-0009, amendment of 2026-11-21). The daily seed is public, so a day's run can
  be prepared in advance.
- **The speed.** The client says what speed it played at; nothing can prove it (ADR-0014).
- **What the client keeps.** Unlocked heroes, achievements and the device's daily best are the
  browser's word: the function accepts any hero, and a player can record any achievement for
  themselves. Neither changes another player's data.
- **CPU before a refusal.** The function plays a replay before the database refuses a player over
  the hour (ADR-0009). A script may make it simulate up to 15 minutes of play per request, and Auth's
  sign-up limit is all that bounds the number of accounts.
- **The hosted project's settings.** Auth's rate limits and `max_rows` are in
  `supabase/config.toml` for the local stack; the hosted project is set by hand (CONTRIBUTING.md),
  and nothing in CI compares the two.
- **Secret scanning.** Nothing scans commits for keys. GitHub's secret scanning and push protection
  are settings of the repository, which only the owner can turn on.
- **Nicknames.** No word filter, no uniqueness, and Latin and Cyrillic letters may mix, so two names
  can look alike.
- **The Storybook site.** Its headers in `packages/ui/vercel.json` are untested; it shows the design
  system's demos and holds no data.
