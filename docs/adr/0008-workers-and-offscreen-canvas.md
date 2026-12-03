# ADR-0008: The game in a Web Worker with OffscreenCanvas

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** Nazima Jumaniyazova

## Context

Plan stage 9, item 5 (#284) names an experiment: run the simulation or the rendering in a Web
Worker with `OffscreenCanvas`, so the main thread stays free for input and the shell, and keep it
only when the measurements show a gain. This is the owner's decision.

Today the whole run lives on the main thread. The loop's frame updates the ticks due, draws the
canvas and publishes the HUD to React, which renders only the values that changed (#109). Input,
audio, haptics, the achievements and the analytics follow the game's events in the same thread.
Two things already leave the door open: the engine and the game are headless (no DOM in `game`,
the renderer works on `Context2DLike`, which `OffscreenCanvasRenderingContext2D` satisfies), and
the loop's host may leave visibility out, as a worker must (ADR-0004).

What the measurements of stage 9 say, 60 s of the golden campaign (`docs/performance.md`):

| The main thread's work a frame | Median | 95th percentile | Frames a second |
| ------------------------------ | ------ | --------------- | --------------- |
| GPU, reference desktop         | 0.2 ms | 0.3 ms          | 60              |
| GPU, throttled 4x              | 1.1 ms | 3.2 ms          | 60              |
| Software, reference desktop    | 1.4 ms | 6.7 ms          | 60              |
| Software, throttled 4x         | 33 ms  | 60 ms           | 23.9            |

- **With the GPU,** the frame takes at most a fifth of its 16.7 ms. There is nothing on the main
  thread to free.
- **In software,** the time is the canvas's drawing: with the city not drawn, the same throttled
  frame took 0.9 ms (#281). A worker would move that drawing off the main thread, but the frames
  would still wait for it, so the frame rate would not rise; only the shell would answer sooner
  while a frame draws. The simulation costs about 3.4 µs a tick (ADR-0009): moving it alone saves
  nothing.
- **Input while playing** reaches the game in the same task as the keyboard's or the pointer's
  event. In a worker it would travel by `postMessage`, which adds latency, up to a frame.

What a move would take, from the code as it is:

- the run's canvas handed over with `transferControlToOffscreen`, its resizes sent to the worker;
- the atlases sent as transferable `ImageBitmap`s;
- the input of keyboard, gamepad and touch sent each frame, since the Gamepad API exists
  only in the window;
- the HUD, the game's events and the end of the run sent back for React, the audio (Web Audio is
  not available in workers), the haptics, the achievements, the analytics and the screen reader's
  announcements;
- pause, resume, the next level, the speed of the run and the settings that apply to a run on
  screen sent the other way;
- the replay view (#219) and the debug overlay (#278) moved or kept twice;
- a worker chunk in the build, its own error reporting (#113), and the content security policy's
  `worker-src`.

## Options

### A. Run the game in a worker, the canvas an `OffscreenCanvas`

- Pros:
  - The main thread keeps only the shell, the input and the sound: a slow frame in software no
    longer delays a click on the pause.
  - A strong example of a headless engine at work, and a story for an interview.
- Cons:
  - No measured gain where players are: with the GPU, the main thread is idle already, and in
    software the frame rate stays the same.
  - Input arrives up to a frame later.
  - Every boundary listed above becomes a message protocol to type, test and keep in step; the
    replay view and the debug overlay double or move.
  - Safari draws a 2D `OffscreenCanvas` only since 16.4; older browsers would need the current
    path kept as a fallback.

### B. Build a prototype of A on a branch first, measure it, then decide

- Pros:
  - The plan's own wording: the experiment decides, not the expectation.
  - Measures what the numbers above can only bound: input latency and the shell's responsiveness
    in software.
- Cons:
  - Two to three days of work, most of it the boundaries above, for a branch that the numbers
    above expect to be dropped.
  - A prototype that skips the boundaries (no audio, no HUD) would measure something else than
    the game.

### C. Keep the game on the main thread, and say when to look again

- Pros:
  - Nothing to build or keep; the bounds above are measurements, repeatable with `pnpm measure`.
  - The work goes where the numbers point: the drawing in software (#281 halved it, and leaving
    the clear under the sky out measured another quarter), and the remaining allocations (#280).
- Cons:
  - No worker in the portfolio; the story is the measurement that ruled it out, not the code.
- When to look again, any of:
  - the main thread's work above 8 ms at the 95th percentile on the GPU profiles;
  - INP during a run above 200 ms;
  - a feature that needs the main thread while a run plays, such as a chat or a live board.

## Recommendation

C. The measurements bound the gain to nearly nothing where players are, and the cost is the
largest of any change in the plan so far. The trigger list keeps the decision open and checkable,
and the headless engine keeps a move possible.

## Decision

**Option C**, chosen by the owner on 2026-12-03: the game stays on the main thread, and the
conditions above say when to look again.

## Consequences

- **Nothing to build.** No worker, no message protocol, no second path for older browsers.
- **The headless engine stays headless.** `packages/game` keeps no DOM, the renderer keeps working
  on `Context2DLike`, and the loop's host keeps visibility optional, so a later move stays possible.
- **The work of stage 9 goes where the numbers point:** the drawing in software (#281, #283) and
  the allocations of a frame (#280).
- **The conditions to look again** are checked with `pnpm measure`, which records the main
  thread's work a frame on every profile, and with the INP of `docs/performance.md`.
