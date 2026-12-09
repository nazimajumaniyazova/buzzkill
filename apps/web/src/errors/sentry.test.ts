import type { BrowserOptions, Event } from '@sentry/browser';
import { describe, expect, it, vi } from 'vitest';

import { createSentrySender } from './sentry';

const DSN =
  'https://0123456789abcdef0123456789abcdef@o4508000000000000.ingest.de.sentry.io/4508000000000001';

// The SDK's own types for them live in @sentry/core, which the web app does not depend on.
type Transport = ReturnType<NonNullable<BrowserOptions['transport']>>;
type Envelope = Parameters<Transport['send']>[0];

/** A transport that keeps each envelope instead of posting it to Sentry. */
function recordingTransport() {
  const envelopes: Envelope[] = [];
  const transport = (): Transport => ({
    send: (envelope) => {
      envelopes.push(envelope);
      return Promise.resolve({});
    },
    flush: () => Promise.resolve(true),
  });
  /** The events of the envelopes, in the order they were sent. */
  const events = (): Event[] =>
    envelopes.flatMap(([, items]) =>
      // An item of type `event` carries an event; the envelope's type unites every kind of item.
      items.flatMap(([header, payload]) => (header.type === 'event' ? [payload as Event] : [])),
    );
  return { transport, events };
}

describe('createSentrySender', () => {
  it('sends an error with where it was seen and its component stack', async () => {
    const { transport, events } = recordingTransport();
    const sender = createSentrySender(DSN, transport);

    sender.send(new Error('Boom'), { source: 'react', componentStack: '\n    at GameView' });
    await vi.waitFor(() => {
      expect(events()).toHaveLength(1);
    });

    const [event] = events();
    expect(event?.exception?.values?.[0]).toMatchObject({ type: 'Error', value: 'Boom' });
    expect(event?.tags).toMatchObject({ source: 'react' });
    expect(event?.contexts?.['react']).toEqual({ componentStack: '\n    at GameView' });
  });

  it('sends nothing that names the player, and asks Sentry not to infer the IP address', async () => {
    const { transport, events } = recordingTransport();
    const sender = createSentrySender(DSN, transport);

    sender.send(new Error('Boom'), { source: 'window' });
    await vi.waitFor(() => {
      expect(events()).toHaveLength(1);
    });

    const [event] = events();
    expect(event?.user).toBeUndefined();
    expect(event?.sdk?.settings).toEqual({ infer_ip: 'never' });
  });

  it('sends a value that is not an Error too', async () => {
    const { transport, events } = recordingTransport();
    const sender = createSentrySender(DSN, transport);

    sender.send('Lost promise', { source: 'window' });
    await vi.waitFor(() => {
      expect(events()).toHaveLength(1);
    });

    expect(JSON.stringify(events()[0])).toContain('Lost promise');
  });
});
