/**
 * The arithmetic of `pnpm measure` (#279): what the browser recorded, turned into the numbers of the
 * budgets in docs/performance.md. Pure, so it is tested apart from the browser that feeds it.
 */

/** A frame counts as dropped after more than this many milliseconds (docs/performance.md). */
const DROPPED_FRAME_MS = 25;

/** How values spread: the middle one, the 95th percentile, the mean and the largest. */
export interface Spread {
  readonly median: number;
  readonly p95: number;
  readonly mean: number;
  readonly max: number;
}

/** The spread of `values`, all zeros for none. The percentile is the nearest rank. */
export function spread(values: readonly number[]): Spread {
  if (values.length === 0) {
    return { median: 0, p95: 0, mean: 0, max: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const middle = Math.floor(count / 2);
  const median =
    count % 2 === 0
      ? ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2
      : (sorted[middle] as number);
  const sum = sorted.reduce((total, value) => total + value, 0);
  return {
    median,
    p95: sorted[Math.ceil(count * 0.95) - 1] as number,
    mean: sum / count,
    max: sorted[count - 1] as number,
  };
}

/** What the display's frames did, from the timestamps of `requestAnimationFrame`. */
export interface Frames {
  /** Frames shown, one per interval between two timestamps. */
  readonly frames: number;
  readonly fps: number;
  /** Frames that came more than 25 ms after the one before. */
  readonly dropped: number;
  readonly droppedShare: number;
  /** The time between frames, in milliseconds. */
  readonly interval: Spread;
}

export function framesOf(times: readonly number[]): Frames {
  const intervals: number[] = [];
  for (let index = 1; index < times.length; index += 1) {
    intervals.push((times[index] as number) - (times[index - 1] as number));
  }
  const dropped = intervals.filter((interval) => interval > DROPPED_FRAME_MS).length;
  const total = times.length < 2 ? 0 : (times.at(-1) as number) - (times[0] as number);
  return {
    frames: intervals.length,
    fps: total === 0 ? 0 : (intervals.length * 1000) / total,
    dropped,
    droppedShare: intervals.length === 0 ? 0 : dropped / intervals.length,
    interval: spread(intervals),
  };
}

/** An event of a Chrome trace, as far as the measurement reads it. */
interface TraceEvent {
  readonly name: string;
  readonly ph: string;
  readonly pid: number;
  readonly tid: number;
  readonly dur?: number;
  readonly args?: { readonly name?: string };
}

/** Garbage collections: how many, and the time they took in milliseconds. */
interface Collections {
  readonly count: number;
  readonly ms: number;
}

/** The garbage collections in a trace of the page's main thread. */
interface TraceSummary {
  readonly minorGc: Collections;
  readonly majorGc: Collections;
}

/**
 * The garbage collections of the renderer's main thread in a trace of Chrome, given as
 * `{ traceEvents }` or as the bare array.
 */
export function traceOf(
  trace: { readonly traceEvents: readonly TraceEvent[] } | readonly TraceEvent[],
): TraceSummary {
  const events = 'traceEvents' in trace ? trace.traceEvents : trace;
  const main = events.find(
    (event) =>
      event.ph === 'M' && event.name === 'thread_name' && event.args?.name === 'CrRendererMain',
  );
  const onMain = (event: TraceEvent): boolean =>
    main === undefined || (event.pid === main.pid && event.tid === main.tid);
  const spans = (name: string): TraceEvent[] =>
    events.filter((event) => event.ph === 'X' && event.name === name && onMain(event));
  const ms = (event: TraceEvent): number => (event.dur ?? 0) / 1000;
  const collections = (name: string): Collections => {
    const found = spans(name);
    return { count: found.length, ms: found.reduce((total, event) => total + ms(event), 0) };
  };
  return {
    minorGc: collections('MinorGC'),
    majorGc: collections('MajorGC'),
  };
}

/** A node of a sampling heap profile of the DevTools Protocol (`HeapProfiler.stopSampling`). */
export interface SamplingNode {
  readonly callFrame: {
    readonly functionName: string;
    readonly url: string;
    /** From 0. */
    readonly lineNumber: number;
  };
  /** The bytes sampled in this function itself. */
  readonly selfSize: number;
  readonly children: readonly SamplingNode[];
}

/** A function that allocated, where it is and how many bytes it was sampled for. */
interface Allocator {
  readonly name: string;
  readonly where: string;
  readonly bytes: number;
}

export interface Allocations {
  /** The bytes sampled over the measurement. */
  readonly bytes: number;
  readonly bytesPerSecond: number;
  /** The functions that allocated the most, the most first. */
  readonly top: readonly Allocator[];
}

/**
 * The allocations of a sampling heap profile over `seconds`, and the `count` functions that made the
 * most. Each function is counted once wherever it was called from.
 */
export function allocationsOf(
  profile: { readonly head: SamplingNode },
  seconds: number,
  count: number,
): Allocations {
  const byFunction = new Map<string, Allocator>();
  let bytes = 0;
  const visit = (node: SamplingNode): void => {
    bytes += node.selfSize;
    if (node.selfSize > 0) {
      const file = node.callFrame.url.split('/').at(-1) ?? '';
      const where = `${file}:${String(node.callFrame.lineNumber + 1)}`;
      const name = node.callFrame.functionName === '' ? '(anonymous)' : node.callFrame.functionName;
      const key = `${name}@${where}`;
      const known = byFunction.get(key);
      byFunction.set(key, { name, where, bytes: (known?.bytes ?? 0) + node.selfSize });
    }
    for (const child of node.children) {
      visit(child);
    }
  };
  visit(profile.head);
  const top = [...byFunction.values()].sort((a, b) => b.bytes - a.bytes).slice(0, count);
  return { bytes, bytesPerSecond: bytes / seconds, top };
}

/** The JavaScript and CSS of a build, in gzip bytes. */
export interface Chunks {
  /** What the start page loads before Play: the main chunk and the stylesheet. */
  readonly shell: number;
  /** The chunks that load later, by name without the hash. */
  readonly lazy: readonly { readonly name: string; readonly gzip: number }[];
}

/** Sorts the files of a build's `assets` into the shell and the lazy chunks; the rest is assets. */
export function chunksOf(
  files: readonly { readonly file: string; readonly gzip: number }[],
): Chunks {
  let shell = 0;
  const lazy: { name: string; gzip: number }[] = [];
  for (const { file, gzip } of files) {
    const match = /^(.+)-[\w-]{8}\.(js|css)$/.exec(file);
    if (match === null) {
      continue;
    }
    const name = match[1] as string;
    if (name === 'index') {
      shell += gzip;
    } else {
      lazy.push({ name, gzip });
    }
  }
  return { shell, lazy };
}

/** A chart of each frame's work against the budget, for docs/performance.md. */
interface ChartOptions {
  readonly title: string;
  /** The work of each frame, in milliseconds, in order. */
  readonly works: readonly number[];
  readonly budgetMs: number;
  /** The time the frames cover, for the axis. */
  readonly seconds: number;
}

const CHART = { width: 720, height: 240, left: 48, right: 12, top: 28, bottom: 28 } as const;

/**
 * An SVG of the work of every frame over the measurement, with the budget as a line: a picture of
 * what the Performance panel of DevTools shows, small enough to keep in the repository. The scale
 * fits the slowest frame or twice the budget, whichever is more.
 */
export function frameChart({ title, works, budgetMs, seconds }: ChartOptions): string {
  const { width, height, left, right, top, bottom } = CHART;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const most = Math.max(budgetMs * 2, ...works);
  const x = (index: number): number =>
    left + (works.length < 2 ? 0 : (index / (works.length - 1)) * plotWidth);
  const y = (ms: number): number => top + plotHeight - (ms / most) * plotHeight;
  const round = (value: number): string => value.toFixed(1);
  const points = works.map((ms, index) => `${round(x(index))},${round(y(ms))}`).join(' ');
  const budget = round(y(budgetMs));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(width)} ${String(height)}" font-family="system-ui, sans-serif" font-size="12">
<title>${title}</title>
<rect width="${String(width)}" height="${String(height)}" fill="#ffffff"/>
<text x="${String(left)}" y="18" fill="#141821">${title}: work of each frame, ms</text>
<line x1="${String(left)}" y1="${String(top + plotHeight)}" x2="${String(width - right)}" y2="${String(top + plotHeight)}" stroke="#5f6b7d"/>
<line x1="${String(left)}" y1="${String(top)}" x2="${String(left)}" y2="${String(top + plotHeight)}" stroke="#5f6b7d"/>
<text x="${String(left - 6)}" y="${round(y(most) + 4)}" text-anchor="end" fill="#353d4c">${round(most)}</text>
<text x="${String(left - 6)}" y="${String(top + plotHeight + 4)}" text-anchor="end" fill="#353d4c">0</text>
<text x="${String(width - right)}" y="${String(height - 8)}" text-anchor="end" fill="#353d4c">${String(seconds)} s</text>
<polyline points="${points}" fill="none" stroke="#3b7dd8" stroke-width="1"/>
<line x1="${String(left)}" y1="${budget}" x2="${String(width - right)}" y2="${budget}" stroke="#c0392b" stroke-dasharray="4 3"/>
<text x="${String(width - right)}" y="${round(Number(budget) - 4)}" text-anchor="end" fill="#c0392b">budget ${String(budgetMs)} ms</text>
</svg>
`;
}
