import { describe, expect, it, vi } from 'vitest';

import { createErrorTracker, type ErrorSender, errorTrackerOf } from './error-tracker';

const DSN =
  'https://0123456789abcdef0123456789abcdef@o4508000000000000.ingest.de.sentry.io/4508000000000001';

describe('errorTrackerOf', () => {
  it('reads the DSN of a production build and the origin it sends to (ADR-0021)', () => {
    expect(errorTrackerOf({ PROD: true, VITE_SENTRY_DSN: ` ${DSN} ` })).toEqual({
      dsn: DSN,
      origin: 'https://o4508000000000000.ingest.de.sentry.io',
    });
  });

  it('tracks nothing outside production, so development and tests send no error', () => {
    expect(errorTrackerOf({ PROD: false, VITE_SENTRY_DSN: DSN })).toBeNull();
    expect(errorTrackerOf({ VITE_SENTRY_DSN: DSN })).toBeNull();
  });

  it.each([
    ['no DSN', undefined],
    ['an empty one', ''],
    ['not a URL', 'sentry'],
    ['plain HTTP', DSN.replace('https:', 'http:')],
    ['no public key', 'https://o1.ingest.de.sentry.io/2'],
    ['a host that is not Sentry', 'https://key@ingest.example.com/2'],
    ['a host that only ends like Sentry', 'https://key@evilsentry.io/2'],
    ['no project', 'https://key@o1.ingest.de.sentry.io/'],
  ])('tracks nothing given %s', (_case, dsn) => {
    expect(errorTrackerOf({ PROD: true, VITE_SENTRY_DSN: dsn })).toBeNull();
  });
});

/** A sender that records what it was given, and the loader that hands it over. */
function fakeSender() {
  const sent: [unknown, unknown][] = [];
  const sender: ErrorSender = {
    send: (error, report) => {
      sent.push([error, report]);
    },
  };
  const load = vi.fn(() => Promise.resolve(sender));
  return { sent, load };
}

describe('createErrorTracker', () => {
  it('loads nothing without a DSN', async () => {
    const { load } = fakeSender();
    const tracker = createErrorTracker({ dsn: null, load });

    tracker.capture(new Error('Boom'), { source: 'game' });
    await Promise.resolve();

    expect(load).not.toHaveBeenCalled();
  });

  it('loads the SDK on the first error, once, and sends every error in order', async () => {
    const { sent, load } = fakeSender();
    const tracker = createErrorTracker({ dsn: DSN, load });
    const first = new Error('First');
    const second = new Error('Second');

    expect(load).not.toHaveBeenCalled();
    tracker.capture(first, { source: 'shell' });
    tracker.capture(second, { source: 'react', componentStack: '\n    at App' });
    await vi.waitFor(() => {
      expect(sent).toHaveLength(2);
    });
    tracker.capture('third', { source: 'window' });
    await vi.waitFor(() => {
      expect(sent).toHaveLength(3);
    });

    expect(load).toHaveBeenCalledExactlyOnceWith(DSN);
    expect(sent).toEqual([
      [first, { source: 'shell' }],
      [second, { source: 'react', componentStack: '\n    at App' }],
      ['third', { source: 'window' }],
    ]);
  });

  it('drops the errors when the SDK does not load, and does not try again', async () => {
    const load = vi.fn(() => Promise.reject(new Error('Offline')));
    const tracker = createErrorTracker({ dsn: DSN, load });

    tracker.capture(new Error('Boom'), { source: 'game' });
    tracker.capture(new Error('Again'), { source: 'game' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    tracker.capture(new Error('Later'), { source: 'game' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(load).toHaveBeenCalledOnce();
  });

  it('never throws, even when sending does', async () => {
    const send = vi.fn(() => {
      throw new Error('Broken SDK');
    });
    const tracker = createErrorTracker({ dsn: DSN, load: () => Promise.resolve({ send }) });

    expect(() => {
      tracker.capture(new Error('Boom'), { source: 'game' });
    }).not.toThrow();
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledOnce();
    });
    expect(() => {
      tracker.capture(new Error('Again'), { source: 'game' });
    }).not.toThrow();
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledTimes(2);
    });
  });
});
