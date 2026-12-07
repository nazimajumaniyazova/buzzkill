// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { backendConfig, isSecretKey } from './config';

const URL = 'https://abcdefghijklmnopqrst.supabase.co';
const KEY = 'sb_publishable_0123456789abcdef';

/** A JWT of the legacy keys: header, payload and signature, the payload naming the role. */
const jwt = (payload: object): string =>
  ['{"alg":"HS256","typ":"JWT"}', JSON.stringify(payload)]
    .map((part) => btoa(part).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''))
    .concat('signature')
    .join('.');
const SERVICE_ROLE_JWT = jwt({ iss: 'supabase', role: 'service_role', exp: 1999999999 });
const ANON_JWT = jwt({ iss: 'supabase', role: 'anon', exp: 1999999999 });

describe('backendConfig', () => {
  it('reads the project URL and the public key from the environment of the build', () => {
    expect(
      backendConfig({ VITE_SUPABASE_URL: `${URL}/`, VITE_SUPABASE_PUBLISHABLE_KEY: KEY }),
    ).toEqual({ url: URL, key: KEY });
  });

  it('leaves the backend off without either value, as in development, previews and tests', () => {
    expect(backendConfig({})).toBeNull();
    expect(backendConfig({ VITE_SUPABASE_URL: URL })).toBeNull();
    expect(backendConfig({ VITE_SUPABASE_PUBLISHABLE_KEY: KEY })).toBeNull();
    expect(
      backendConfig({ VITE_SUPABASE_URL: ' ', VITE_SUPABASE_PUBLISHABLE_KEY: KEY }),
    ).toBeNull();
  });

  it('takes HTTPS, and plain HTTP only from the local stack', () => {
    const config = (url: string) =>
      backendConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: KEY });

    expect(config('http://127.0.0.1:54321')).toEqual({ url: 'http://127.0.0.1:54321', key: KEY });
    expect(config('http://localhost:54321')).toEqual({ url: 'http://localhost:54321', key: KEY });
    expect(config('http://abcdefghijklmnopqrst.supabase.co')).toBeNull();
    expect(config('not a url')).toBeNull();
    expect(config(`${URL}/rest/v1`)).toBeNull();
  });

  it('never takes a secret key, which must not reach a browser', () => {
    expect(
      backendConfig({ VITE_SUPABASE_URL: URL, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_0123' }),
    ).toBeNull();
    expect(
      backendConfig({ VITE_SUPABASE_URL: URL, VITE_SUPABASE_PUBLISHABLE_KEY: SERVICE_ROLE_JWT }),
    ).toBeNull();
  });
});

describe('isSecretKey (#316)', () => {
  it('knows a secret key and a legacy service role key, which pass Row Level Security', () => {
    expect(isSecretKey('sb_secret_0123')).toBe(true);
    expect(
      isSecretKey(` ${SERVICE_ROLE_JWT}
`),
    ).toBe(true);
  });

  it('lets the public keys through, the legacy anon key included, and what is no key', () => {
    expect(isSecretKey(KEY)).toBe(false);
    expect(isSecretKey(ANON_JWT)).toBe(false);
    expect(isSecretKey('eyJ.not-base64.x')).toBe(false);
    expect(isSecretKey('')).toBe(false);
  });
});
