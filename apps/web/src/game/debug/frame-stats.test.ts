// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { createFrameStats, DROPPED_FRAME_MS } from './frame-stats';

/** A frame every 1000/60 ms, as a 60 Hz display paints. */
const FRAME_MS = 1000 / 60;

describe('createFrameStats', () => {
  it('counts the frames of the last second, and the mean work of update and render', () => {
    const stats = createFrameStats();
    for (let frame = 0; frame < 120; frame += 1) {
      stats.record(frame * FRAME_MS, 2, 1.5);
    }

    const summary = stats.summary();

    expect(summary.fps).toBe(60);
    expect(summary.workMean).toBeCloseTo(2);
    expect(summary.renderMean).toBeCloseTo(1.5);
    expect(summary.updateMean).toBeCloseTo(0.5);
    expect(summary.dropped).toBe(0);
  });

  it('takes the 95th percentile of the work, so the slow frames show', () => {
    const stats = createFrameStats();
    for (let frame = 0; frame < 20; frame += 1) {
      stats.record(frame * FRAME_MS, frame + 1, 0);
    }

    // Of 1 to 20 ms, the 19th of the 20 values.
    expect(stats.summary().workP95).toBe(19);
  });

  it('counts a frame as dropped when more than one and a half frames passed since the last', () => {
    const stats = createFrameStats();
    stats.record(0, 1, 0);
    stats.record(FRAME_MS, 1, 0);
    stats.record(FRAME_MS + DROPPED_FRAME_MS + 1, 1, 0);
    stats.record(FRAME_MS * 2 + DROPPED_FRAME_MS + 1, 1, 0);

    expect(DROPPED_FRAME_MS).toBe(25);
    expect(stats.summary().dropped).toBe(1);
  });

  it('forgets frames older than a second, and keeps no more than it holds', () => {
    const stats = createFrameStats(8);
    stats.record(0, 100, 0);
    for (let frame = 0; frame < 30; frame += 1) {
      stats.record(2000 + frame * FRAME_MS, 1, 0);
    }

    const summary = stats.summary();
    expect(summary.fps).toBe(8);
    expect(summary.workMean).toBe(1);
  });

  it('says nothing before the first frame, and gives the same summary object every time', () => {
    const stats = createFrameStats();
    const first = stats.summary();

    expect(first).toEqual({
      fps: 0,
      workMean: 0,
      workP95: 0,
      updateMean: 0,
      renderMean: 0,
      dropped: 0,
    });
    stats.record(0, 1, 1);
    expect(stats.summary()).toBe(first);
  });
});
