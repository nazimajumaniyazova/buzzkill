import { sentryVitePlugin, type SentryVitePluginOptions } from '@sentry/vite-plugin';
import type { PluginOption } from 'vite';

type Env = Readonly<Record<string, string | undefined>>;

/** A variable's value, or `null` when it is missing or blank. */
function valueOf(env: Env, name: string): string | null {
  const value = env[name]?.trim();
  return value === undefined || value === '' ? null : value;
}

/**
 * How the build uploads its source maps to Sentry (ADR-0021), or `null` for a build that makes
 * none. Only Vercel's production builds have `SENTRY_AUTH_TOKEN`, a secret with no `VITE_` prefix
 * that Vite never puts in the bundle; `SENTRY_ORG` and `SENTRY_PROJECT` name where the maps go.
 *
 * The plugin turns hidden source maps on, uploads them and never writes them to the output, so
 * they are never served. It creates no release and sends no telemetry: Sentry matches a stack to
 * its map by the debug ID the plugin writes into each file.
 */
export function sentryOptionsOf(env: Env): SentryVitePluginOptions | null {
  const org = valueOf(env, 'SENTRY_ORG');
  const project = valueOf(env, 'SENTRY_PROJECT');
  const authToken = valueOf(env, 'SENTRY_AUTH_TOKEN');
  if (org === null || project === null || authToken === null) {
    return null;
  }
  return {
    org,
    project,
    authToken,
    telemetry: false,
    release: { create: false, finalize: false },
    sourcemaps: { delete: true },
  };
}

/** Sentry's plugin for a build that uploads its source maps, nothing for any other. */
export function sourceMapPlugins(env: Env): PluginOption[] {
  const options = sentryOptionsOf(env);
  return options === null ? [] : [sentryVitePlugin(options)];
}
