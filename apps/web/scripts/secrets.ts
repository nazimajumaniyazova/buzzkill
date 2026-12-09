import type { Plugin } from 'vite';

import { isSecretKey } from '../src/backend/config';

/**
 * A Sentry auth token (ADR-0021): an organization's starts with `sntrys_`, a user's with `sntryu_`.
 * Either can upload source maps, and more, to the project.
 */
const SENTRY_TOKEN = /^sntry[su]_/;

/**
 * The variables of `env` that hold a secret and that a build would ship (#316): a secret key of
 * Supabase, or an auth token of Sentry. Vite writes every `VITE_` variable the code reads into the
 * bundle as it is, so the app refusing to use a secret is too late: its text would already be in
 * every browser.
 */
export function secretsIn(env: Readonly<Record<string, unknown>>): string[] {
  return Object.entries(env)
    .filter(([name, value]) => name.startsWith('VITE_') && typeof value === 'string')
    .filter(([, value]) => {
      const text = String(value).trim();
      return isSecretKey(text) || SENTRY_TOKEN.test(text);
    })
    .map(([name]) => name);
}

/** Fails the build, and the development server, given a secret in a `VITE_` variable. */
export function refuseSecretsPlugin(): Plugin {
  return {
    name: 'buzzkill:refuse-secrets',
    configResolved(config) {
      const found = secretsIn(config.env);
      if (found.length > 0) {
        throw new Error(
          `${found.join(', ')} holds a secret, which would ship to every browser: give the build the publishable key, and the Sentry token only without the VITE_ prefix`,
        );
      }
    },
  };
}
