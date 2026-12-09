import type { ErrorReport } from './error-report';

/** Where a production build sends its errors (ADR-0021): Sentry's DSN, and the origin it posts to. */
export interface ErrorTrackerConfig {
  readonly dsn: string;
  /** For the content security policy's `connect-src`. */
  readonly origin: string;
}

/** What sends one error to the tracker: Sentry's SDK, loaded on demand (`sentry.ts`). */
export interface ErrorSender {
  readonly send: (error: unknown, report: ErrorReport) => void;
}

export interface ErrorTracker {
  /** Sends an error. Never throws and never waits; may do nothing at all. */
  readonly capture: (error: unknown, report: ErrorReport) => void;
}

/** A DSN's project: the last part of its path, a number. */
const PROJECT = /^\/\d+$/;

/**
 * The error tracker of a production build, or `null`: `VITE_SENTRY_DSN`, when it is a DSN of
 * Sentry over HTTPS (ADR-0021). Development, previews, tests and end-to-end runs send nothing.
 * The build's content security policy asks the same question, so it allows the origin exactly
 * when the app would use it.
 */
export function errorTrackerOf(env: Readonly<Record<string, unknown>>): ErrorTrackerConfig | null {
  const value = env['VITE_SENTRY_DSN'];
  if (env['PROD'] !== true || typeof value !== 'string') {
    return null;
  }
  const dsn = value.trim();
  let url: URL;
  try {
    url = new URL(dsn);
  } catch {
    return null;
  }
  const isSentry = url.hostname === 'sentry.io' || url.hostname.endsWith('.sentry.io');
  if (
    url.protocol !== 'https:' ||
    url.username === '' ||
    !isSentry ||
    !PROJECT.test(url.pathname)
  ) {
    return null;
  }
  return { dsn, origin: url.origin };
}

interface ErrorTrackerOptions {
  readonly dsn: string | null;
  /** Loads the sender: a dynamic import, so the SDK stays out of the main chunk. */
  readonly load: (dsn: string) => Promise<ErrorSender>;
}

const NOTHING: ErrorTracker = { capture: () => undefined };

/**
 * The error tracker (ADR-0021). The SDK loads on the first error, once, and the errors seen while
 * it loads are sent after it in order. If it does not load, as offline, the errors stay in the
 * console only: the tracker never retries, never throws and never shows the player anything.
 */
export function createErrorTracker({ dsn, load }: ErrorTrackerOptions): ErrorTracker {
  if (dsn === null) {
    return NOTHING;
  }
  let sender: Promise<ErrorSender | null> | null = null;
  return {
    capture(error, report) {
      sender ??= load(dsn).catch(() => null);
      void sender.then((loaded) => {
        try {
          loaded?.send(error, report);
        } catch {
          // The tracker failing must not become another error to report.
        }
      });
    },
  };
}
