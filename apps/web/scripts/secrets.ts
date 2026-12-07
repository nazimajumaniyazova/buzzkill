import type { Plugin } from 'vite';

import { isSecretKey } from '../src/backend/config';

/**
 * The variables of `env` that hold a secret key and that a build would ship (#316). Vite writes
 * every `VITE_` variable the code reads into the bundle as it is, so the app refusing to use a
 * secret key is too late: its text would already be in every browser.
 */
export function secretsIn(env: Readonly<Record<string, unknown>>): string[] {
  return Object.entries(env)
    .filter(([name, value]) => name.startsWith('VITE_') && typeof value === 'string')
    .filter(([, value]) => isSecretKey(String(value)))
    .map(([name]) => name);
}

/** Fails the build, and the development server, given a secret key in a `VITE_` variable. */
export function refuseSecretsPlugin(): Plugin {
  return {
    name: 'buzzkill:refuse-secrets',
    configResolved(config) {
      const found = secretsIn(config.env);
      if (found.length > 0) {
        throw new Error(
          `${found.join(', ')} holds a secret key, which would ship to every browser: give the build the publishable key`,
        );
      }
    },
  };
}
