# Performance

The budgets the project holds itself to and how each is checked. The size limits came first, with
the game's assets (#135). Stage 9 adds the budgets of speed below (#277), then measures them before
and after each optimization.

## Budgets of speed

A budget that does not say how it is measured cannot fail, so each one names its machine, its tool
and the issue that checks it. ADR-0004 and ADR-0002 set the numbers.

| Budget                                     | Limit                                                | Today                       | Measured on                  | Checked by                                    |
| ------------------------------------------ | ---------------------------------------------------- | --------------------------- | ---------------------------- | --------------------------------------------- |
| A steady frame rate on a mid-range phone   | 60 FPS: at most 1 % of frames dropped over 60 s      | to measure (#279)           | the throttled profile        | the baseline script (#279), by hand per stage |
| Update plus render                         | 8 ms a frame at the 95th percentile                  | to measure (#279)           | the reference desktop        | the debug overlay (#278) and the script       |
| The shell before a run: JavaScript and CSS | 150 kB gzip                                          | 116.7 kB: 111.6 JS, 5.1 CSS | `vite build`                 | CI on every pull request (#285)               |
| Largest Contentful Paint of the start page | under 2 s                                            | to measure (#279)           | Lighthouse, mobile           | Lighthouse CI on the preview (#286)           |
| Interaction to Next Paint                  | under 200 ms; in the lab, Total Blocking Time 200 ms | to measure (#279)           | Lighthouse, mobile; DevTools | Lighthouse CI (#286), the INP by hand         |
| Cumulative Layout Shift of the start page  | under 0.1                                            | to measure (#279)           | Lighthouse, mobile           | Lighthouse CI on the preview (#286)           |
| Allocations in the hot loop after warm-up  | none                                                 | some, in drawing (#280)     | the reference desktop        | a test (#280), the Memory panel by hand       |

### The machines

- **The reference desktop.** The owner's laptop: Intel Core i9-12900H, 16 GB, Windows 11, on mains
  power. Headless Chromium from the Playwright version in the lockfile, which paints at 60 Hz
  whatever the screen, in a window of 1280 × 720 at a device pixel ratio of 1. The laptop's own
  screen runs at 165 Hz, so a game played on it by hand draws more frames than the budget's.
- **The throttled profile,** which stands in for a mid-range Android phone: the same machine,
  with the CPU slowed 4 times through the DevTools Protocol (`Emulation.setCPUThrottlingRate`),
  and the screen of Lighthouse's mobile preset, 412 × 823 at a device pixel ratio of 1.75. For
  the loading budgets, Lighthouse adds its slow 4G.
- **The scene.** A run of a pinned seed, fixed by #279, so that every measurement of the frame
  plays the same insects in the same places. A measurement starts after 10 s of warm-up.

Laptops slow down on battery and when hot, so a number is comparable only with the date, the
commit and the machine beside it.

### The debug overlay

`?debug=1` adds an overlay to a run (#278): the frames of the last second and those dropped so far,
the work of a frame at its mean and its 95th percentile, its update and its render apart, the
entities and the particles of their pools, the sprites drawn and culled, and the hitboxes outlined
over the world. It loads as a chunk of its own, about 1 kB gzip, only at that address. Without it,
a frame measures nothing.

The work is timed with `performance.now()` around the loop's frame, and the render around the
drawer, so the update is the difference; the panel writes its numbers four times a second. Add
`?seed=` to play the same run every time, for example `/?seed=7&debug=1`.

### What each one means

- **60 FPS.** The game ticks at a fixed 60 Hz (ADR-0009) and draws once per display frame. A
  frame counts as dropped when more than 25 ms, one and a half frames, pass since the one before.
  The budget allows 1 % of them: a garbage collection or a tab switch now and then, not a stutter
  every second.
- **8 ms.** Update plus render on the main thread, timed with `performance.now()` around both, so
  half a frame at 60 Hz is left to the browser: style, compositing and the GPU. The 95th
  percentile rather than the mean, since a stutter is what a player sees. The canvas hands part of
  its drawing to the GPU after the call returns, so the Performance panel's frames check the
  number.
- **150 kB.** Everything the start page loads before Play: the main chunk and the stylesheet, as
  Vite reports them in gzip. The game's chunk, the boards and the backend's client load later and
  get budgets of their own in #285, from their sizes today: the game 23.5 kB, the boards 13.5 kB,
  the backend's client 57.8 kB and the replays 0.6 kB. Vercel serves Brotli, which is smaller, so
  gzip is the stricter measure. The stylesheet is 5.1 kB of the shell (ADR-0005).
- **The Core Web Vitals.** Google's thresholds of "good". LCP and CLS come from Lighthouse's
  mobile run of the start page. INP needs real interactions, so the lab checks Total Blocking Time
  instead, under the same 200 ms, and INP is read by hand from the Performance panel while playing.
  The game collects no field data of the Core Web Vitals: Umami counts plays, not timings
  (ADR-0019).
- **No allocations.** After warm-up, a frame of the game allocates nothing, so the garbage
  collector has nothing to pause for. The world, the pools, the loop and the particles already
  allocate nothing, and their tests say so. Drawing still makes objects every frame (#280).

## Size limits

| What                                    | Limit                 | Today                                                | Checked by                                                                                |
| --------------------------------------- | --------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Any file tracked by git                 | 1 MB, 1,000,000 bytes | 338 kB at most (`pnpm-lock.yaml`)                    | `scripts/check-file-sizes.mjs`, in `pnpm lint:repo` and the CI Quality job                |
| The game's images and sounds in a build | 1 MB, 1,000,000 bytes | 967 kB in 22 files; 685 kB without the WAV fallbacks | `assetBudget` in `apps/web/vite.config.ts`, in every build: the CI Build job and Vercel's |
| The music in a build (ADR-0018)         | 3 MB, 3,000,000 bytes | 1,658 kB in 2 files: the Ogg and its AAC copy        | The same plugin: the files whose name starts with `music-`                                |

The build prints the second and third lines every time, for example
`Game assets: 967.0 kB of the 1000.0 kB budget (97%), 22 files`, and fails above either budget.
The music streams during a run, so it does not wait for the first frame; each of its files is
still a file in git, and so stays under 1 MB.

### Why these numbers

- **One file.** Every clone downloads the whole history, so a large file stays in it for good. In
  2023 two backgrounds were over 1 MB (1.14 and 1.62 MB) and two sprite sheets over 400 kB; none
  of them is in the repository since #133.
- **The assets.** The game loads its images and sounds before the first frame, starting at the
  first hover of Play (#112). On slow 4G, about 200 kB/s, the 685 kB a browser downloads today
  take about 3.4 s; the budget keeps the worst case near 5 s.
- **The choice.** The owner chose 1 MB on 2026-11-12 over two other options:
  - 800 kB, 84% used at the time, which stage 7 would soon have to raise;
  - 600 kB for what a browser downloads, which is harder to check, since the WAV fallbacks would
    have to be told apart.

  1 MB leaves room for the sprites of stage 7: the boss and the power-ups. The power-ups and
  their pickup sound took 53 kB of it (#151). The queen, her rage, her sting and her phase sound
  took 191 kB (#152). Her rage is an overlay of what changes rather than a second set of frames,
  which would have taken about 50 kB more. The two heroes to unlock took 48 kB (#164), in the
  atlas of the creatures.

- **What is left.** 33 kB. The music has a budget of its own (ADR-0018). The cheapest saving left
  is the WAV fallbacks at 22 kHz mono, about 150 kB, which would change the owner's choice of
  #133.

- **What it counts.** Every image and sound the build emits, the WAV fallbacks too, though most
  browsers download only the Ogg files. Code and styles have budgets of their own, above. A file
  under Vite's 4 kB inline limit becomes part of the code.

### Raising a limit

Make the files smaller first: the WebP quality, the frame count, the sample rate. If that is not
enough, raise the limit in a pull request that says why, here and in the constant:
`LIMIT` in `scripts/check-file-sizes.mjs` or `ASSET_BUDGET` in `apps/web/scripts/asset-budget.ts`.
The music streams instead of loading before the first frame, so it has a budget of its own
(ADR-0018); its track is re-encoded to stay under the 1 MB of a file (#161).

## Particles

The particles of #156 add nothing to the asset budget: they are rectangles in the colors of the
design tokens. A run makes all of them when it starts, 384 behind the insects and 256 in front, and
reuses them, so a frame allocates nothing. A full layer skips new particles instead of growing.

The benchmark `update 640 particles and replace the dead`, in
`packages/engine/src/particles/particles.bench.ts`, measures a frame with both layers full. CodSpeed
runs it with the others (ADR-0012). Under Vitest on a laptop it took 9.6 µs a frame on 2026-11-16,
under 0.1 % of a frame at 60 Hz. Drawing them is part of the frame's 8 ms, above.
