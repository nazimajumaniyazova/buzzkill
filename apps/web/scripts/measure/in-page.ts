/// <reference lib="dom" />
/**
 * What `pnpm measure` runs inside the page (#279). Playwright sends each function's source to the
 * browser, so each stands alone: no imports, no names from outside it.
 */

declare global {
  interface Window {
    /** The work of each frame handed on, in milliseconds, since it was last taken. */
    measuredWork?: number[];
  }
}

/**
 * Paces `requestAnimationFrame` to `hz` frames a second, the rate of the budgets, on a screen that
 * paints faster: Chromium's new headless mode follows the screen, 165 Hz on the reference laptop.
 * A frame is handed on at the first paint at or after its due time, so the frames come `hz` times a
 * second on average; one late by more than a period starts the count again.
 *
 * It times the callbacks of each frame it hands on, the game's update and render, into
 * `window.measuredWork`: a trace would count the paints between them too.
 */
export function paceAnimationFrames(hz: number): void {
  const work: number[] = [];
  window.measuredWork = work;
  const paint = window.requestAnimationFrame.bind(window);
  const period = 1000 / hz;
  const waiting = new Map<number, FrameRequestCallback>();
  const due: FrameRequestCallback[] = [];
  let nextHandle = 1;
  let next = Number.NEGATIVE_INFINITY;
  let scheduled = false;
  const schedule = (): void => {
    if (!scheduled) {
      scheduled = true;
      paint(onPaint);
    }
  };
  const onPaint = (time: number): void => {
    scheduled = false;
    // Within a millisecond of the due time, as a 60 Hz screen's frames jitter.
    if (time < next - 1) {
      schedule();
      return;
    }
    next = Math.max(next, time - period) + period;
    for (const callback of waiting.values()) {
      due.push(callback);
    }
    waiting.clear();
    const start = performance.now();
    for (const callback of due) {
      callback(time);
    }
    work.push(performance.now() - start);
    due.length = 0;
  };
  window.requestAnimationFrame = (callback) => {
    const handle = nextHandle;
    nextHandle += 1;
    waiting.set(handle, callback);
    schedule();
    return handle;
  };
  window.cancelAnimationFrame = (handle) => {
    waiting.delete(handle);
  };
}

/** Takes the work of the frames since the last time, emptying the record. */
export function takeWork(): number[] {
  return window.measuredWork?.splice(0) ?? [];
}

/** Records the timestamp of every frame for `duration` milliseconds. */
export function recordFrames(duration: number): Promise<number[]> {
  return new Promise((resolve) => {
    const times: number[] = [];
    const tick = (time: number): void => {
      times.push(time);
      if (time - (times[0] ?? time) < duration) {
        requestAnimationFrame(tick);
      } else {
        resolve(times);
      }
    };
    requestAnimationFrame(tick);
  });
}

/** The Core Web Vitals of the page so far, in milliseconds but for CLS. */
interface Vitals {
  /** When the largest content was painted. */
  readonly lcp: number;
  /** The layout shifts not caused by input, added up. */
  readonly cls: number;
  /** The slowest interaction. */
  readonly inp: number;
}

/** A layout shift, which the DOM lib does not type yet. */
interface LayoutShift extends PerformanceEntry {
  readonly value: number;
  readonly hadRecentInput: boolean;
}

/**
 * The vitals of the page so far, from the browser's buffered entries: the last LCP candidate, the
 * shifts without input and the slowest interaction of at least 16 ms.
 */
export function readVitals(): Promise<Vitals> {
  return new Promise((resolve) => {
    const entries: PerformanceEntry[] = [];
    // Event Timing's threshold, which the DOM lib does not type yet.
    const observe = (
      options: PerformanceObserverInit & { readonly durationThreshold?: number },
    ): PerformanceObserver => {
      const observer = new PerformanceObserver((list) => {
        entries.push(...list.getEntries());
      });
      observer.observe(options);
      return observer;
    };
    const observers = [
      observe({ type: 'largest-contentful-paint', buffered: true }),
      observe({ type: 'layout-shift', buffered: true }),
      observe({ type: 'event', buffered: true, durationThreshold: 16 }),
    ];
    // The buffered entries arrive in a task of their own.
    setTimeout(() => {
      for (const observer of observers) {
        observer.disconnect();
      }
      let lcp = 0;
      let cls = 0;
      let inp = 0;
      for (const entry of entries) {
        if (entry.entryType === 'largest-contentful-paint') {
          lcp = Math.max(lcp, entry.startTime);
        } else if (entry instanceof PerformanceEventTiming) {
          if (entry.interactionId > 0) {
            inp = Math.max(inp, entry.duration);
          }
        } else if (entry.entryType === 'layout-shift' && 'hadRecentInput' in entry) {
          // An entry of type layout-shift is a LayoutShift of the Layout Instability API.
          const shift = entry as LayoutShift;
          cls += shift.hadRecentInput ? 0 : shift.value;
        }
      }
      resolve({ lcp, cls, inp });
    }, 500);
  });
}
