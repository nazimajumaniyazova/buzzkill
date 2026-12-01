/**
 * A frame counts as dropped when more than this many milliseconds, one and a half frames at 60 Hz,
 * passed since the one before (docs/performance.md).
 */
export const DROPPED_FRAME_MS = 25;

/** The window the rates and means look back over, in milliseconds. */
const WINDOW_MS = 1000;

/** What the frames of the last second did. Times are in milliseconds. */
export interface FrameSummary {
  /** Frames in the last second. */
  readonly fps: number;
  /** The mean work of a frame on the main thread: update plus render. */
  readonly workMean: number;
  /** The 95th percentile of that work, where the slow frames show. */
  readonly workP95: number;
  /** The mean of the update: the work without the render. */
  readonly updateMean: number;
  /** The mean of the render. */
  readonly renderMean: number;
  /** Frames dropped since the first. */
  readonly dropped: number;
}

export interface FrameStats {
  /**
   * Records a frame: its timestamp from the display, the time its work took and the share of it
   * the render took. Allocates nothing.
   */
  record(timeMs: number, workMs: number, renderMs: number): void;
  /** The frames of the second up to the last one. The same object every time, updated. */
  summary(): FrameSummary;
}

/**
 * The frame numbers of the debug overlay (#278), from a ring of the last `capacity` frames, more
 * than a second of them at 60 Hz.
 */
export function createFrameStats(capacity = 256): FrameStats {
  const times = new Float64Array(capacity);
  const works = new Float64Array(capacity);
  const renders = new Float64Array(capacity);
  // The works of the window, sorted for the percentile; the rest stays infinite.
  const sorted = new Float64Array(capacity);
  let next = 0;
  let filled = 0;
  let dropped = 0;
  let last: number | undefined;
  const summary = {
    fps: 0,
    workMean: 0,
    workP95: 0,
    updateMean: 0,
    renderMean: 0,
    dropped: 0,
  };

  return {
    record(timeMs, workMs, renderMs) {
      if (last !== undefined && timeMs - last > DROPPED_FRAME_MS) {
        dropped += 1;
      }
      last = timeMs;
      times[next] = timeMs;
      works[next] = workMs;
      renders[next] = renderMs;
      next = (next + 1) % capacity;
      filled = Math.min(filled + 1, capacity);
    },
    summary() {
      summary.dropped = dropped;
      if (last === undefined) {
        return summary;
      }
      sorted.fill(Number.POSITIVE_INFINITY);
      let count = 0;
      let work = 0;
      let render = 0;
      for (let back = 1; back <= filled; back += 1) {
        const index = (next - back + capacity) % capacity;
        if ((times[index] as number) <= last - WINDOW_MS) {
          break;
        }
        sorted[count] = works[index] as number;
        work += works[index] as number;
        render += renders[index] as number;
        count += 1;
      }
      sorted.sort();
      summary.fps = count;
      summary.workMean = work / count;
      summary.renderMean = render / count;
      summary.updateMean = (work - render) / count;
      summary.workP95 = sorted[Math.ceil(count * 0.95) - 1] as number;
      return summary;
    },
  };
}
