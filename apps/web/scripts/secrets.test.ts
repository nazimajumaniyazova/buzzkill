// @vitest-environment node
import { Buffer } from 'node:buffer';

import { describe, expect, it } from 'vitest';

import { secretsIn } from './secrets';

const SERVICE_ROLE_JWT = ['{"alg":"HS256"}', '{"role":"service_role"}']
  .map((part) => Buffer.from(part).toString('base64url'))
  .concat('signature')
  .join('.');

describe('secretsIn (#316)', () => {
  it('names every VITE_ variable that holds a secret key, which the build would ship', () => {
    expect(
      secretsIn({
        VITE_SUPABASE_URL: 'https://abcdefghijklmnop.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_0123',
        VITE_OTHER: SERVICE_ROLE_JWT,
      }),
    ).toEqual(['VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_OTHER']);
  });

  it('names a VITE_ variable that holds a Sentry auth token, which uploads the source maps', () => {
    expect(
      secretsIn({
        VITE_SENTRY_DSN: 'https://0123456789abcdef@o1.ingest.de.sentry.io/2',
        VITE_SENTRY_AUTH_TOKEN: 'sntrys_eyJpYXQiOjF9_0123',
        VITE_TOKEN: ' sntryu_0123',
      }),
    ).toEqual(['VITE_SENTRY_AUTH_TOKEN', 'VITE_TOKEN']);
  });

  it('leaves the public key and what the build never sees alone', () => {
    expect(
      secretsIn({
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_0123',
        // Without the prefix, Vite gives a variable to no browser.
        SUPABASE_SECRET_KEY: 'sb_secret_0123',
        SENTRY_AUTH_TOKEN: 'sntrys_0123',
      }),
    ).toEqual([]);
  });
});
