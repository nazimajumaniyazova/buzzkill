# Performance

The budgets the project holds itself to and how each is checked. The size limits came first, with
the game's assets (#135). Stage 9 added the budgets of speed (#277), measured them before and after
each optimization, and sums them up first.

## Stage 9, before and after (#287)

Every budget, measured before any optimization and as the stage ends, on 60 s of the golden
campaign. Before: `ac35433` on 2026-12-01 with the GPU, `27a6c70` on 2026-12-03 in software.
After: the branch of #303 over `9de8b26` on 2026-12-03, merged as `0fa8d45`; the loading numbers
are production's at the same time.

| Budget, profile                                  | Limit      | Before                     | After                        |
| ------------------------------------------------ | ---------- | -------------------------- | ---------------------------- |
| Frames a second, GPU, throttled                  | 60         | 60.0                       | 60.0                         |
| Work of a frame, GPU, desktop, 95th percentile   | 8 ms       | 0.7 ms                     | 0.4 ms                       |
| Work of a frame, GPU, throttled, 95th percentile | 8 ms       | 3.3 ms                     | 3.2 ms                       |
| Frames a second, software, throttled             | (60)       | 12.9                       | 32.3                         |
| Work of a frame, software, desktop, 95th pct.    | (8 ms)     | 14.1 ms                    | 6.2 ms                       |
| The shell before Play, gzip                      | 150 kB     | 116.8 kB                   | 116.8 kB                     |
| LCP of the start page, throttled on slow 4G      | 2 s        | none reported              | 1.46 s                       |
| LCP in Lighthouse, mobile, median of three       | 2 s        | (not run)                  | 1.84 s                       |
| Total Blocking Time in Lighthouse                | 200 ms     | (not run)                  | 0 ms                         |
| CLS of the start page                            | 0.1        | 0                          | 0                            |
| Allocated a second, GPU, desktop                 | no objects | 430 kB, objects in drawing | 364 kB, none of them objects |

The budgets were set for the GPU, where every one now holds; the software rows, in brackets, are
for a browser that draws the canvas without one, where the stage gained most.

| Change                                      | Measured effect                                                                       | Kept |
| ------------------------------------------- | ------------------------------------------------------------------------------------- | ---- |
| Debug overlay at `?debug=1` (#278)          | a tool, 1.0 kB gzip only at that address                                              | yes  |
| `pnpm measure` on a pinned scene (#279)     | the measurements above, repeatable                                                    | yes  |
| No objects in a frame (#280)                | 7,840 to 5,630 bytes a frame in Node; the total a second in Chromium within its noise | yes  |
| The city drawn in its bands (#281)          | software, throttled: 12.9 to 23.9 frames a second                                     | yes  |
| Draws grouped by atlas (#282)               | at most a part of 0.9 ms, and it would change which sprite is in front                | no   |
| Whole pixels, no clear under the sky (#283) | software, throttled: 23.9 to 32.3 frames a second                                     | yes  |
| The game in a Web Worker (ADR-0008, #284)   | at most 3.2 ms of the main thread's work to move                                      | no   |
| Bundle budgets in CI (#285)                 | a guard: every chunk within a fifth of its size                                       | yes  |
| Lighthouse CI on every preview (#286)       | a guard: a score of 0.99 at its first run                                             | yes  |
| The start page's paints counted (#291)      | LCP from none reported to under 2 s                                                   | yes  |

- **ADR-0004's trigger to revisit the renderer** is a frame over 8 ms on the reference desktop or
  under 60 FPS on the throttled phone, once the city is pre-rendered, the draws batched and the
  off-screen culled; the batching was measured and dropped (#282). On the GPU, neither: 0.4 ms and
  60 FPS. In software, the throttled profile runs
  at 32.3, but a WebGL renderer such as PixiJS would be drawn in software too on that browser, so
  it would not help there. Canvas 2D stays.
- **What is left.** A frame still allocates about 364 kB a second: numbers V8 boxes on the heap
  where they cross a call, such as those the particles' `emit` takes from the RNG, and the
  positions handed to the canvas. Its CPU profile shows no function thrown back out of optimized
  code, and writing numbers into fields allocates nothing in Chromium, so only fewer calls would
  remove them. The collector takes 10 to 65 ms in a minute of play, and no frame drops for it.
- **What the version cost.** #283 changed the engine's renderer, which the game's version hashes
  (ADR-0009): runs stored before 2026-12-03 play no more from their links.

The short version is in the README.

## Budgets of speed

A budget that does not say how it is measured cannot fail, so each one names its machine, its tool
and the issue that checks it. ADR-0004 and ADR-0002 set the numbers.

| Budget                                     | Limit                                                | Today (#287)                                        | Measured by                                  | Checked by                               |
| ------------------------------------------ | ---------------------------------------------------- | --------------------------------------------------- | -------------------------------------------- | ---------------------------------------- |
| A steady frame rate on a mid-range phone   | 60 FPS: at most 1 % of frames dropped over 60 s      | 60.0 FPS, none dropped                              | `pnpm measure`, the throttled profile        | the script, by hand per stage            |
| Update plus render                         | 8 ms a frame at the 95th percentile                  | 0.4 ms; 3.2 ms throttled                            | `pnpm measure`, the reference desktop        | the script, and the debug overlay (#278) |
| The shell before a run: JavaScript and CSS | 150 kB gzip                                          | 116.8 kB: 111.7 JS, 5.1 CSS                         | `vite build`                                 | CI's Build job (#285)                    |
| Largest Contentful Paint of the start page | under 2 s                                            | 1.46 s throttled on slow 4G; 1.84 s in Lighthouse   | `pnpm measure`; Lighthouse, mobile           | Lighthouse CI on the preview (#286)      |
| Interaction to Next Paint                  | under 200 ms; in the lab, Total Blocking Time 200 ms | a click on Play under 200 ms; 0 ms of blocking time | `pnpm measure`; Lighthouse, mobile; DevTools | Lighthouse CI (#286), the INP by hand    |
| Cumulative Layout Shift of the start page  | under 0.1                                            | 0                                                   | `pnpm measure`; Lighthouse, mobile           | Lighthouse CI on the preview (#286)      |
| Allocations in the hot loop after warm-up  | none                                                 | no objects; 364 kB a second of V8's numbers (#280)  | `pnpm measure`; the Memory panel by hand     | `hot-loop.test.ts` (#280)                |

### The machines

- **The reference desktop.** The owner's laptop: Intel Core i9-12900H, 16 GB, Windows 11, on mains
  power. The full Chromium of the Playwright version in the lockfile, in its new headless mode,
  which draws the canvas with the laptop's GPU (Intel Iris Xe) as players' browsers do, in a
  window of 1280 × 720 at a device pixel ratio of 1. It paints at the rate of the laptop's screen,
  165 Hz, so `pnpm measure` paces the page's frames to the 60 Hz of the budgets.
- **The throttled profile,** which stands in for a mid-range Android phone: the same machine,
  with the CPU slowed 4 times through the DevTools Protocol (`Emulation.setCPUThrottlingRate`).
  A run plays on a phone turned sideways, 823 × 412, and the start page loads upright, 412 × 823,
  the screen of Lighthouse's mobile preset, both at a device pixel ratio of 1.75. For the loading
  budgets, the network is Lighthouse's slow 4G: 150 ms of latency, 1.6 Mbit/s down.
- **The scene.** The golden replay of the easy campaign (seed 11, night, the female hero), which
  goes through all six levels and both queens. Every measurement plays the same insects in the
  same places, from 10 s after it starts, for 60 s.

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
- **150 kB.** Everything the start page loads before Play: the main chunk and the stylesheet, in
  gzip. The other chunks load later and have budgets of their own (below). Vercel serves Brotli,
  which is smaller, so gzip is the stricter measure. The stylesheet is 5.1 kB of the shell
  (ADR-0005).
- **The Core Web Vitals.** Google's thresholds of "good". LCP and CLS come from Lighthouse's
  mobile run of the start page. INP needs real interactions, so the lab checks Total Blocking Time
  instead, under the same 200 ms, and INP is read by hand from the Performance panel while playing.
  Production measures all three on the players' devices and sends them to Umami (ADR-0021,
  #333); [From production](#from-production-333) says where to read them.
- **No allocations.** After warm-up, a frame of the game makes no objects, so the garbage
  collector has as little as can be to pause for. JavaScript cannot promise none at all: V8 boxes
  some numbers on the heap by itself, which the budget leaves to it (#280).

## The bundle's budgets (#285)

CI's Build job checks the JavaScript and CSS of every build against these, in gzip at level 9, and
fails above one, or for a new chunk that has none. Each lazy chunk's budget was set on 2026-12-02
about a fifth above its size then, so a change that makes one grow says so in its pull request.

| Chunk                     | What it holds                                            | Budget | Size on 2026-12-02     |
| ------------------------- | -------------------------------------------------------- | ------ | ---------------------- |
| shell                     | the main chunk and the stylesheet, before Play           | 150 kB | 115.6 kB               |
| `game-chunk`              | the run: the game, the engine, the drawing, the HUD      | 30 kB  | 23.9 kB                |
| `dist`                    | supabase-js, named by Vite after its entry's folder      | 70 kB  | 57.2 kB                |
| `BackendBoards`           | the boards and the profile, with TanStack Query          | 16 kB  | 13.3 kB                |
| `replays`                 | reading a stored replay                                  | 2 kB   | 0.6 kB                 |
| `debug-overlay`           | the overlay of `?debug=1`                                | 2 kB   | 1.0 kB                 |
| `sentry`                  | Sentry's SDK, with the first error report (ADR-0021)     | 27 kB  | 22.0 kB, on 2026-12-09 |
| `web-vitals`              | measuring the vitals, on a page that counts (#333)       | 4 kB   | 3.2 kB, on 2026-12-09  |
| `workbox-window.prod.es5` | registers the service worker after the page loads (#335) | 3 kB   | 2.2 kB, on 2026-12-09  |

The job's summary shows a table of every chunk against main: every push to main keeps its sizes in
the Actions cache, and a pull request reads the latest. `pnpm --filter @buzzkill/web budget`
checks the last local build the same way.

A chunk that needs more gets it in a pull request that says why, in `BUDGETS` of
`apps/web/scripts/bundle/budget.ts` and in the table above; the shell's 150 kB comes from
ADR-0004 and changes only with it. A new chunk gets a budget there before it can merge.

## Baseline (#279)

Measured before any optimization of stage 9, on 2026-12-01 at commit `ac35433`, Chromium 158,
with `pnpm --filter @buzzkill/web measure`. The numbers are in
[`performance/baseline.json`](performance/baseline.json).

| On the profile                       | Reference desktop | Throttled, CPU 4x |
| ------------------------------------ | ----------------- | ----------------- |
| Frames a second                      | 59.8              | 60.0              |
| Frames dropped of about 3,600        | 2, 0.06 %         | 0                 |
| Work of a frame, median              | 0.3 ms            | 1.4 ms            |
| Work of a frame, 95th percentile     | 0.7 ms            | 3.3 ms            |
| Work of a frame, slowest             | 5.5 ms            | 9.0 ms            |
| Frames over 8 ms                     | 0                 | 2                 |
| Allocated a second, sampled          | 430 kB            | 482 kB            |
| Minor and major collections in 60 s  | 38 and 4, 26 ms   | 44 and 3, 62 ms   |
| LCP of the start page                | none reported     | none reported     |
| LCP with reduced motion              | 1.43 s            | 1.88 s, slow 4G   |
| CLS of the start page                | 0                 | 0                 |
| Slowest interaction, a click on Play | under 16 ms       | 128 ms            |

![The work of each frame on the reference desktop, all under 6 ms](performance/baseline-desktop.svg)

![The work of each frame on the throttled profile, mostly under 4 ms, twice over 8 ms](performance/baseline-throttled.svg)

What it shows:

- **The frame budgets hold already.** With the GPU drawing the canvas, a frame's work on the main
  thread is under a millisecond on the desktop and 3.3 ms at the 95th percentile throttled. The
  longest desktop gap, 200 ms, came once, as the trace started.
- **Drawing in software is another story.** Playwright's default headless shell draws the canvas
  with SwiftShader, in software, on the CPU. A first measurement with it ran the throttled profile
  at 12.5 frames a second, every frame dropped, and the desktop at 59.6 with 0.5 % dropped. A
  phone whose browser cannot draw the canvas on its GPU would see the like, which is what the
  optimizations of #281 to #283 aim at; each is kept only when it measures better. Cutting the
  city to its bands doubled that rate (#281, below).
- **The hot loop allocates.** About 450 kB a second, sampled, mostly in the functions `render`,
  `emit` and `drawSprite`: the size objects of drawing, the particles and V8's numbers (#280,
  below). The collector runs about once every 1.5 s, which costs no frame today.
- **The start page reports no LCP.** Every screen fades in from zero opacity (#160), and Chrome
  does not count such a paint as content, so there is no First Contentful Paint either. Fixed
  in #291, below.
  With reduced motion the page reports it at 1.43 s, and at 1.88 s on the throttled profile with
  slow 4G, near the 2 s budget.
- **The shell** is 116.8 kB as Vite reports it, and 115.7 kB at gzip's level 9 as the script
  counts it.

### The paints of the start page (#291)

The screens faded in from zero opacity, and Chromium counts no paint at zero as content, so the
start page reported no First or Largest Contentful Paint. The fade starts at 0.01 now, which looks
the same, and `e2e/paint.spec.ts` reads both paints with and without the fade. The paints count
from the first frame of the fade, 200 ms before it ends.

Measured on the preview of #296 on 2026-12-01, in
[`performance/after-291.json`](performance/after-291.json):

| The start page                    | Reference desktop | Throttled, slow 4G |
| --------------------------------- | ----------------- | ------------------ |
| LCP, as players see it            | 1.78 s            | 1.72 s             |
| LCP with reduced motion           | 1.16 s            | 1.60 s             |
| CLS                               | 0                 | 0                  |
| Slowest interaction, Play clicked | under 16 ms       | 176 ms             |

Both loads stay under the 2 s budget. One load per profile varies by a few hundred milliseconds
from run to run, which Lighthouse CI's repeated runs will tame (#286).

### Draws by atlas, measured and not done (#282)

ADR-0004 planned to draw the sprites grouped by atlas, so the browser would switch images less.
The measurements left nothing for it to save:

- **The bound.** With the city not drawn, the whole frame of the campaign took 0.9 ms at the
  median on the throttled profile in software and 0.8 ms with the GPU: the update, the hero, the
  insects, the shots, the explosions and the particles together. Grouping the sprites can save at
  most a part of that, against 24.5 ms for the frame in software (#283) and 3.2 ms at the 95th
  percentile with the GPU.
- **The order.** The frame draws the entities in the order of the world, from three atlases:
  `creatures` (the heroes and the insects), `effects` (shots, explosions and power-ups) and `boss`.
  Shots, explosions and power-ups cross the hero and the insects; grouping by atlas would put every
  effect in front of every creature or behind it, changing which is in front where they cross,
  which the issue rules out. Keeping the order leaves few neighbors of the same atlas to group.

So the draws stay in the order of the world. Should the entities' share of a frame grow, the debug
overlay (#278) and `pnpm measure` show it first.

### Allocations (#280)

The drawing of a frame no longer makes objects of its own. It fills one option object of each
kind for the whole run, rather than one for every sprite, every frame, and walks the city's layers
by index rather than with `for…of`.

`src/game/hot-loop.test.ts` plays the same campaign in Node, warms it up for 3,000 frames and
samples the heap over the next 3,000. It fails above 7,500 bytes a frame: the frame made about
7,840 before and about 5,630 after, and one object per entity again would add about 2,100. Whole
pixels (#283) added about 1,090 of boxed numbers, which the limit allows.

| Measured                             | Before (`ac35433`) | After    |
| ------------------------------------ | ------------------ | -------- |
| The test's frame, in Node            | 7,840 B            | 5,630 B  |
| `render`, sampled over 20 s, desktop | 2,661 kB           | 1,232 kB |
| Allocated a second, desktop          | 430 kB             | 438 kB   |
| Allocated a second, throttled        | 482 kB             | 422 kB   |
| Minor collections in 60 s, desktop   | 38                 | 38       |
| Minor collections in 60 s, throttled | 44                 | 36       |

In Chromium, what `render` itself allocates halved, while the total a second stayed within the
noise of the measurement: the rest comes from functions that make no objects in their source.

- **The particles' `emit`,** about 130 kB a second in Chromium against 11 kB in Node on the same
  scene, the largest single source left, as a build without minification names it. It only
  writes numbers into particles made at the start, so the cause lies in how V8 runs it in the
  page, still to find (#280 stays open for it).
- **V8's numbers.** A number with a fraction can be boxed on the heap where it crosses a call,
  such as a position handed to `drawImage` or `fillRect`: in Node, the renderer allocates so with a
  canvas that does nothing. Rounding the sizes alone changed little there.
- **The simulation's own loops.** In Node, the `for…of` over the systems of a tick made an
  iterator every tick, about 440 bytes a frame; Chromium's profile does not show it. Changing it
  would change the game's version (ADR-0009), and every stored replay would stop playing, so it
  waits for a change to the simulation that has to happen anyway.

The numbers are in [`performance/after-280.json`](performance/after-280.json).

### The city in its bands (#281)

A browser that draws the canvas in software pays for every pixel a frame paints. On the throttled
profile in software, the frame took 63 ms at the median, 12.9 frames a second; without the city it
took 0.9 ms. The city was the frame: a clear and nine `drawImage` calls over the whole screen, the
sky, the clouds and three rows of buildings, each scrolling layer twice to tile.

Most of that was clear. The scrolling layers paint a band of the world each, and the rest of their
images was transparent:

| Layer         | Rows painted, day | Rows painted, night | Of the screen |
| ------------- | ----------------- | ------------------- | ------------- |
| The sky       | 0–719             | 0–719               | all of it     |
| The clouds    | 19–249            | (none at night)     | 32 %          |
| The far city  | 401–719           | 380–719             | 44 to 47 %    |
| The mid city  | 434–719           | 384–719             | 40 to 47 %    |
| The near city | 475–719           | 561–719             | 22 to 34 %    |

The asset pipeline now rasterizes each layer once to find its band, cuts the image to it, and the
manifest says where it starts (`top`); a frame draws each layer only there. The picture is the
same: the new files are as close to the SVG as the old, about 0.2 to 0.3 of 255 on average, both
lossy WebP at the same quality. They are smaller too, 49.0 kB for the seven instead of 58.4 kB.

| Measured, 60 s of the campaign       | Before (`27a6c70`) | Cut to bands |
| ------------------------------------ | ------------------ | ------------ |
| Software, throttled: frames a second | 12.9               | 23.9         |
| Software, throttled: median frame    | 63.2 ms            | 32.8 ms      |
| Software, desktop: 95th percentile   | 14.1 ms            | 6.7 ms       |
| Software, desktop: frames over 8 ms  | 601                | 14           |
| GPU, throttled: 95th percentile      | 3.1 ms             | 3.2 ms       |
| GPU, desktop: 95th percentile        | 0.6 ms             | 0.3 ms       |

With the GPU, the frame was cheap before and stays so; in software, the desktop now holds the
8 ms budget, and the throttled profile runs at twice the rate, still short of 60.

- **What was left.** The clear and the sky are two passes over every pixel, and the sky is
  opaque (its image has no alpha channel), so the clear is not needed under it. That needed a
  change to the engine's renderer, made with #283 (below).
- **Not done: one canvas for the city.** The layers scroll at five speeds, so no two of them can be
  drawn into one image once; a canvas per layer at the screen's size would cost memory for what
  the bands already save.
- **A trap on the way.** The far city of the day cut to its band is 3.9 kB, under Vite's 4 kB
  limit, and Vite inlined it into the code as a `data:` URL, which the game's loader then could not
  fetch under the content security policy. The game's own files are never inlined now
  (`inlineAsset` in `apps/web/scripts/asset-budget.ts`).

The numbers are in [`performance/baseline-software.json`](performance/baseline-software.json),
[`performance/after-281-software.json`](performance/after-281-software.json) and
[`performance/after-281.json`](performance/after-281.json).

### Whole pixels, and no clear under the sky (#283)

The renderer put the top-left corner of a sprite on a whole device pixel, but not its size: a
sprite 50.4 pixels wide was filtered across a fraction of a pixel, which costs time where the
canvas is drawn in software, and blurs pixel art. Now both edges of every sprite and rectangle land
on whole device pixels, so the size does too. Rectangles outside the play area are skipped and
counted with the culled sprites; text never is, since its size would need a measurement every
frame, and the game draws no text on the canvas.

The frame also leaves out the clear of the canvas when its city starts with a sky over the whole
world (`beginFrame(camera, { clear: false })`): the sky's image has no alpha channel, which a test
of the asset pipeline holds, so it paints every pixel of the last frame over.

| Measured, 60 s of the campaign       | After #281 | Whole pixels, no clear |
| ------------------------------------ | ---------- | ---------------------- |
| Software, throttled: frames a second | 23.9       | 32.3                   |
| Software, throttled: median frame    | 32.8 ms    | 24.5 ms                |
| Software, throttled: 95th percentile | 59.9 ms    | 38.8 ms                |
| Software, desktop: 95th percentile   | 6.7 ms     | 6.2 ms                 |
| GPU, throttled: 95th percentile      | 3.2 ms     | 3.2 ms                 |
| GPU, desktop: 95th percentile        | 0.3 ms     | 0.4 ms                 |

Without the whole sizes, the clear alone took the throttled profile to 26.8 frames a second: most
of the gain is the sizes, which no longer make the browser filter the images.

- **The cost.** Two more numbers a sprite cross a call, which V8 boxes on the heap: about 1,090
  bytes a frame in `hot-loop.test.ts`, whose limit rose from 6,500 to 7,500 bytes; one object per
  entity again would still pass it.
- **The game's version changed.** The renderer is part of the engine's sources, which the version
  hashes (ADR-0009). Every run stored before plays no more from its link, which says it was played
  on another version; the boards keep its record. The owner chose this on 2026-12-03, for the
  whole pixels and the clear together, so the version changed once.

The numbers are in [`performance/after-283-software.json`](performance/after-283-software.json)
and [`performance/after-283.json`](performance/after-283.json).

### Measuring again

`pnpm --filter @buzzkill/web measure` builds the app, serves it with `vite preview`, plays the
scene on both profiles and loads the start page of production. It takes about five minutes and
writes `docs/performance/<label>.json` and a chart per profile. `-- --label after-281` names
another measurement, `-- --site <url>` loads another site, such as a preview, and
`-- --renderer software` draws the canvas in software, as a browser without GPU rasterization
does (#281). It needs
Playwright's Chromium, which `pnpm --filter @buzzkill/web exec playwright install chromium` installs.

- **The pinned scene.** The build is given the local stack's address for its backend, and the
  script alone answers it, with the golden replay as a stored run at `/replay/:runId`.
- **The work of a frame** is the time of the page's animation frame callbacks, the game's update
  and render, timed where the frames are paced. A trace of the main thread counts the garbage
  collections.
- **The allocations** come from a sampling heap profile over 20 s after the frames, apart, since a
  profiler slows what it watches.
- **The loading numbers** come from the browser's own entries. INP is the slowest interaction of a
  click on Play; Lighthouse's lab numbers come with #286.

## Lighthouse CI (#286)

The Lighthouse workflow checks the loading budgets on the Vercel preview of every pull request.

- **The preview.** It waits for the head commit's status of the game's Vercel project,
  `Vercel – buzzkill` (#381), up to 10 minutes, and takes the preview's address from Vercel's
  comment on the pull request, or from the summary of the "Vercel Preview Comments" check, which
  carries it only at times (#317): Vercel reports a preview through the commit's status, whose link
  is its dashboard, and creates no deployment on GitHub.
- **The runs.** `treosh/lighthouse-ci-action` runs Lighthouse three times on the start page with
  its mobile preset (a mid-range phone, 4x CPU, slow 4G, simulated), and judges the median run.
- **The thresholds,** in `apps/web/lighthouserc.json`, each an error:

  | Audit                    | Threshold     | Budget it checks                        |
  | ------------------------ | ------------- | --------------------------------------- |
  | LCP                      | 2,000 ms      | Largest Contentful Paint under 2 s      |
  | CLS                      | 0.1           | Cumulative Layout Shift under 0.1       |
  | Total Blocking Time      | 200 ms        | INP under 200 ms, as the lab sees it    |
  | The performance score    | at least 0.9  | the page as a whole                     |
  | The accessibility score  | 1             | every audit of axe in Lighthouse passes |
  | The best practices score | at least 0.95 | no error in the console, a valid policy |

- **Vercel's toolbar** is left out: Lighthouse sends `x-vercel-skip-toolbar`, the header that
  Vercel names for automated tests. A preview otherwise loads its feedback script from
  `vercel.live`, which the page's content security policy refuses, and the error in the console
  cost the best practices score 0.07, down to 0.93 (#328). Production has no toolbar.
- **The reports** stay with the run as its artifact, `lighthouse-results`, reached from the
  pull request's checks, rather than on Lighthouse's public storage.

Lighthouse simulates its throttling from a fast run, so its numbers differ from those of
`pnpm measure`, which slows the browser itself; each is compared only with its own kind.

Its first run, on the preview of #299 on 2026-12-03, judged by the median of three:

| Run                   | Score | FCP      | LCP      | Total Blocking Time | CLS |
| --------------------- | ----- | -------- | -------- | ------------------- | --- |
| The median            | 0.99  | 1,387 ms | 1,840 ms | 0 ms                | 0   |
| The first, still cold | 0.82  | 1,689 ms | 2,078 ms | 642 ms              | 0   |

The LCP is within 160 ms of its budget, the closest of the four.

## From production (#333)

The budgets above are measured in the lab. Production measures them on the players' devices
(ADR-0021): a page that counts sends its LCP, INP and CLS to Umami, as the event `web_vital`.

- **What is sent.** One event per metric and page view, when web-vitals settles it, at the first
  time the page is hidden. It carries the metric's name, its value and its rating against Google's
  thresholds: LCP and INP in whole milliseconds, CLS to three decimals. Nothing else; the event
  goes out as the game's other events do (ADR-0019).
- **Who is measured.** Only production builds with Umami's website id, and no browser that sends
  Do Not Track or Global Privacy Control. A page that counts nothing never downloads web-vitals.
- **Where to read them.** In Umami, the website's **Events** list `web_vital`; its properties give
  the counts per `metric` and `rating`. A percentile needs the values themselves: export the
  website's data once a week and take the 75th percentile of `value` per metric, as Google does.

The first week of production against the budgets:

| Metric | Budget | p75 of the first week | Share rated good | Page views |
| ------ | ------ | --------------------- | ---------------- | ---------- |
| LCP    | 2 s    | —                     | —                | —          |
| INP    | 200 ms | —                     | —                | —          |
| CLS    | 0.1    | —                     | —                | —          |

Production's build carries Umami's website id, as checked on 2026-12-25. The table stays empty until
production has counted a week and the owner has exported the data.

## Size limits

| What                                    | Limit                 | Today                                                | Checked by                                                                                |
| --------------------------------------- | --------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Any file tracked by git                 | 1 MB, 1,000,000 bytes | 338 kB at most (`pnpm-lock.yaml`)                    | `scripts/check-file-sizes.mjs`, in `pnpm lint:repo` and the CI Quality job                |
| The game's images and sounds in a build | 1 MB, 1,000,000 bytes | 967 kB in 22 files; 685 kB without the WAV fallbacks | `assetBudget` in `apps/web/vite.config.ts`, in every build: the CI Build job and Vercel's |
| The music in a build (ADR-0018)         | 3 MB, 3,000,000 bytes | 1,658 kB in 2 files: the Ogg and its AAC copy        | The same plugin: the files whose name starts with `music-`                                |

The service worker downloads the precache once, in the background after the first visit
(ADR-0022): on 2026-12-10, 33 files and 1,474 kB, the page, every chunk but Sentry's, the atlases, the
Ogg sounds, the web manifest and its icons, without the music or the WAV fallbacks. The build prints
it as `precache 33 entries`.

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
  under Vite's 4 kB inline limit would become part of the code, which the game's files never do
  (#281).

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
