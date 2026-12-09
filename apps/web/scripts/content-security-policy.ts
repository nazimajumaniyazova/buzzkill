import type { Plugin } from 'vite';

import { ANALYTICS_ENDPOINT, websiteIdOf } from '../src/analytics/analytics';
import { backendConfig } from '../src/backend/config';
import { errorTrackerOf } from '../src/errors/error-tracker';

type BuildEnv = Readonly<Record<string, unknown>>;

/**
 * What every build allows, before `connect-src` (#314): nothing by default, and each kind of file
 * the app loads from its own origin only. Scripts and stylesheets are the build's files, so no
 * inline script or style and no `eval`; the game's images arrive by `fetch` and its music in an
 * `<audio>` element; no plugin, no `<base>` and no form sent anywhere. `frame-ancestors`, which a
 * meta tag cannot carry, is a header of `vercel.json`.
 */
const STRICT = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "media-src 'self'",
  "font-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
];

/**
 * The content security policy of a build (ADR-0019, #314): everything from the app's own origin
 * only, and connections to it, to the build's Supabase project, to the analytics host and to the
 * error tracker's ingest host (ADR-0021), and nowhere else. A host is listed only when the app
 * itself would use it: the same checks decide, so a preview without a backend, a website id or a
 * DSN allows none of them.
 *
 * The game's images and sounds are files of the build, never inlined as `data:` URLs
 * (`inlineAsset`): a fetch of one would be refused, and the end-to-end tests, which play a built
 * game, would fail.
 */
export function contentSecurityPolicy(env: BuildEnv): string {
  const sources = ["'self'"];
  const backend = backendConfig(env);
  if (backend !== null) {
    sources.push(backend.url);
  }
  if (websiteIdOf(env) !== null) {
    sources.push(new URL(ANALYTICS_ENDPOINT).origin);
  }
  const tracker = errorTrackerOf(env);
  if (tracker !== null) {
    sources.push(tracker.origin);
  }
  return [...STRICT, `connect-src ${sources.join(' ')}`].join('; ');
}

/** The `<meta charset>` of the page: the policy goes right after it. */
const CHARSET = /<meta charset="[^"]*"\s*\/?>/i;

const ATTRIBUTE_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '"': '&quot;',
  "'": '&#39;',
  '<': '&lt;',
  '>': '&gt;',
};

/**
 * The page with the policy as a `<meta>` right after its charset. A meta tag rather than a header
 * in `vercel.json`: the hosts come from the environment of each build, which a static header
 * cannot follow, and a production build and a preview have different ones.
 *
 * The tag precedes every script and stylesheet, and it comes after the charset, which a browser
 * looks for only in the first 1024 bytes of the page, however long the policy grows.
 */
export function withContentSecurityPolicy(html: string, policy: string): string {
  const charset = CHARSET.exec(html);
  if (charset === null) {
    throw new Error('index.html has no <meta charset>, after which the security policy goes.');
  }
  const content = policy.replace(/[&"'<>]/g, (character) => ATTRIBUTE_ESCAPES[character] ?? '');
  const indent = /[ \t]*$/.exec(html.slice(0, charset.index))?.[0] ?? '';
  const end = charset.index + charset[0].length;
  const tag = `<meta http-equiv="Content-Security-Policy" content="${content}" />`;
  return `${html.slice(0, end)}\n${indent}${tag}${html.slice(end)}`;
}

/**
 * Writes the policy into the built `index.html`. Only builds: the development server's hot reload
 * connects over a WebSocket of its own.
 */
export function contentSecurityPolicyPlugin(): Plugin {
  let env: BuildEnv = {};
  return {
    name: 'buzzkill:content-security-policy',
    apply: 'build',
    configResolved(config) {
      env = config.env;
    },
    transformIndexHtml(html) {
      return withContentSecurityPolicy(html, contentSecurityPolicy(env));
    },
  };
}
