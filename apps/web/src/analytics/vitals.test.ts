// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { trackVitals, type VitalsSource } from './vitals';

type Report = Parameters<VitalsSource['onLCP']>[0];

/** A source that hands each metric's callback to the test, as web-vitals would on page hide. */
function fakeSource() {
  const callbacks: Record<string, Report> = {};
  const source: VitalsSource = {
    onLCP: (report) => {
      callbacks['LCP'] = report;
    },
    onINP: (report) => {
      callbacks['INP'] = report;
    },
    onCLS: (report) => {
      callbacks['CLS'] = report;
    },
  };
  return { source, callbacks };
}

describe('trackVitals (ADR-0021, #333)', () => {
  it('listens to the three core web vitals', () => {
    const { source, callbacks } = fakeSource();

    trackVitals({ track: vi.fn() }, source);

    expect(Object.keys(callbacks).sort()).toEqual(['CLS', 'INP', 'LCP']);
  });

  it('counts each one as an event with its value and rating', () => {
    const { source, callbacks } = fakeSource();
    const track = vi.fn();
    trackVitals({ track }, source);

    callbacks['LCP']?.({ name: 'LCP', value: 1834.6, rating: 'good' });
    callbacks['INP']?.({ name: 'INP', value: 248, rating: 'needs-improvement' });
    callbacks['CLS']?.({ name: 'CLS', value: 0.12345, rating: 'poor' });

    expect(track.mock.calls).toEqual([
      ['web_vital', { metric: 'LCP', value: 1835, rating: 'good' }],
      ['web_vital', { metric: 'INP', value: 248, rating: 'needs-improvement' }],
      ['web_vital', { metric: 'CLS', value: 0.123, rating: 'poor' }],
    ]);
  });
});
