import { describe, expect, it } from 'vitest';

import {
  allocationsOf,
  chunksOf,
  frameChart,
  framesOf,
  type SamplingNode,
  spread,
  traceOf,
} from './analysis';

describe('spread', () => {
  it('gives the median, the 95th percentile, the mean and the largest of the values', () => {
    const values = Array.from({ length: 20 }, (_, index) => index + 1);

    expect(spread(values)).toEqual({ median: 10.5, p95: 19, mean: 10.5, max: 20 });
  });

  it('gives zeros for no values', () => {
    expect(spread([])).toEqual({ median: 0, p95: 0, mean: 0, max: 0 });
  });
});

describe('framesOf', () => {
  it('counts the frames a second, and those dropped after more than 25 ms', () => {
    // 121 frames a 60th of a second apart, the 61st of them 20 ms late: 2 seconds of display.
    const times: number[] = [];
    for (let frame = 0; frame <= 120; frame += 1) {
      times.push((frame * 1000) / 60 + (frame >= 60 ? 20 : 0));
    }

    const frames = framesOf(times);

    expect(frames.frames).toBe(120);
    expect(frames.dropped).toBe(1);
    expect(frames.droppedShare).toBeCloseTo(1 / 120);
    expect(frames.fps).toBeCloseTo(120 / ((120 * 1000) / 60 + 20) / 0.001, 5);
    expect(frames.interval.max).toBeCloseTo(1000 / 60 + 20);
  });
});

describe('traceOf', () => {
  const event = (name: string, ts: number, dur: number, tid = 1) => ({
    name,
    ph: 'X',
    ts,
    dur,
    pid: 7,
    tid,
  });

  it('counts the garbage collections of the main thread and the time they took', () => {
    const trace = {
      traceEvents: [
        { name: 'thread_name', ph: 'M', pid: 7, tid: 1, args: { name: 'CrRendererMain' } },
        { name: 'thread_name', ph: 'M', pid: 7, tid: 2, args: { name: 'Compositor' } },
        event('FireAnimationFrame', 1000, 2400),
        event('MinorGC', 18_000, 900, 2),
        event('MinorGC', 18_000, 700),
        event('MajorGC', 30_000, 3000),
        event('MinorGC', 40_000, 300),
        event('Paint', 50_000, 100),
      ],
    };

    expect(traceOf(trace)).toEqual({
      minorGc: { count: 2, ms: 1 },
      majorGc: { count: 1, ms: 3 },
    });
  });

  it('reads a trace given as a bare array of events too', () => {
    expect(traceOf([event('MinorGC', 0, 1000)]).minorGc).toEqual({ count: 1, ms: 1 });
  });
});

describe('allocationsOf', () => {
  const node = (
    functionName: string,
    url: string,
    lineNumber: number,
    selfSize: number,
    children: SamplingNode[] = [],
  ): SamplingNode => ({ callFrame: { functionName, url, lineNumber }, selfSize, children });

  it('sums the bytes sampled and names the functions that allocate the most', () => {
    const head = node('(root)', '', -1, 0, [
      node('render', 'http://localhost/assets/game-chunk-1.js', 0, 6000, [
        node('drawSprite', 'http://localhost/assets/game-chunk-1.js', 0, 3000),
      ]),
      node('', 'http://localhost/assets/index-2.js', 9, 1000),
      node('render', 'http://localhost/assets/game-chunk-1.js', 0, 2000),
    ]);

    expect(allocationsOf({ head }, 10, 2)).toEqual({
      bytes: 12_000,
      bytesPerSecond: 1200,
      top: [
        { name: 'render', where: 'game-chunk-1.js:1', bytes: 8000 },
        { name: 'drawSprite', where: 'game-chunk-1.js:1', bytes: 3000 },
      ],
    });
  });

  it('calls a function without a name anonymous', () => {
    const head = node('(root)', '', -1, 0, [node('', 'http://x/index-2.js', 9, 10)]);

    expect(allocationsOf({ head }, 1, 1).top).toEqual([
      { name: '(anonymous)', where: 'index-2.js:10', bytes: 10 },
    ]);
  });
});

describe('chunksOf', () => {
  it('puts the main chunk and the stylesheet in the shell, and names the lazy chunks', () => {
    const chunks = chunksOf([
      { file: 'index-D1zR0bSC.js', gzip: 111_600 },
      { file: 'index-yoz2X3Bj.css', gzip: 5090 },
      { file: 'game-chunk-DZ-9Kb8Y.js', gzip: 23_540 },
      { file: 'BackendBoards-sdk02fRN.js', gzip: 13_450 },
      { file: 'dist-9W_fpPLL.js', gzip: 57_770 },
      { file: 'creatures-CJxEc0vv.webp', gzip: 280_000 },
    ]);

    expect(chunks).toEqual({
      shell: 116_690,
      lazy: [
        { name: 'game-chunk', gzip: 23_540 },
        { name: 'BackendBoards', gzip: 13_450 },
        { name: 'dist', gzip: 57_770 },
      ],
    });
  });
});

describe('frameChart', () => {
  it('draws the work of the frames against the budget as an SVG', () => {
    const svg = frameChart({
      title: 'Desktop',
      works: [2, 3, 12, 2],
      budgetMs: 8,
      seconds: 60,
    });

    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('<title>Desktop</title>');
    expect(svg).toContain('8 ms');
    expect(svg).toContain('<polyline');
    expect(svg.endsWith('</svg>\n')).toBe(true);
  });
});
