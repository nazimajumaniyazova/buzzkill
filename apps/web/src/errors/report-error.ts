import type { ErrorReport } from './error-report';
import { createErrorTracker, type ErrorTracker, errorTrackerOf } from './error-tracker';

/**
 * The error tracker of this build (ADR-0021): Sentry in a production build given a DSN, nothing
 * otherwise. Built once from the build's constants, as `reportError` is called from anywhere,
 * even before React renders; it loads the SDK only with the first error.
 */
const BUILD_TRACKER = createErrorTracker({
  dsn: errorTrackerOf(import.meta.env)?.dsn ?? null,
  load: async (dsn) => (await import('./sentry')).createSentrySender(dsn),
});

/**
 * The one way out for an unexpected error (#113): the console, and the error tracker of the
 * build. Expected failures, such as a file that did not load, are results the player sees instead
 * (CLAUDE.md).
 */
export function reportError(
  error: unknown,
  report: ErrorReport,
  tracker: ErrorTracker = BUILD_TRACKER,
): void {
  const details = report.componentStack === undefined ? [] : [report.componentStack];
  console.error(`[buzzkill] Unexpected error (${report.source})`, error, ...details);
  tracker.capture(error, report);
}

/**
 * Sends the errors that no boundary sees, from event listeners, timers and promises, through
 * `reportError`. Each event's own report is cancelled, so the console shows the error once.
 * Returns the function that stops listening.
 */
export function reportWindowErrors(target: Window = window): () => void {
  const onError = (event: ErrorEvent): void => {
    event.preventDefault();
    reportError(event.error ?? event.message, { source: 'window' });
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    event.preventDefault();
    reportError(event.reason, { source: 'window' });
  };
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
  };
}
