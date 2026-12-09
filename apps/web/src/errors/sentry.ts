import {
  BrowserClient,
  type BrowserOptions,
  dedupeIntegration,
  defaultStackParser,
  httpContextIntegration,
  linkedErrorsIntegration,
  makeFetchTransport,
  Scope,
} from '@sentry/browser';

import type { ErrorSender } from './error-tracker';

/**
 * Sends errors to Sentry (ADR-0021). The error tracker imports this module with the first error,
 * so the SDK is a chunk of its own that a page without an error never downloads.
 *
 * A client and a scope of its own rather than `Sentry.init`: no global handler, as
 * `reportWindowErrors` already sends the window's errors, and no breadcrumb, which would keep what
 * the console and the page showed. What goes out is the error, its stack, where it was seen, and
 * the page's address and browser. The SDK asks Sentry not to infer the player's IP address, and the
 * project is set to store none either.
 */
export function createSentrySender(
  dsn: string,
  transport: NonNullable<BrowserOptions['transport']> = makeFetchTransport,
): ErrorSender {
  const client = new BrowserClient({
    dsn,
    transport,
    stackParser: defaultStackParser,
    integrations: [httpContextIntegration(), linkedErrorsIntegration(), dedupeIntegration()],
    // Nothing about the player: no IP address inferred by Sentry, no cookies, and the address of
    // the page without its query.
    dataCollection: { userInfo: false, cookies: false, urlQueryParams: false },
    environment: 'production',
  });
  const scope = new Scope();
  scope.setClient(client);
  client.init();
  return {
    send(error, report) {
      scope.captureException(error, {
        captureContext: {
          tags: { source: report.source },
          ...(report.componentStack !== undefined && {
            contexts: { react: { componentStack: report.componentStack } },
          }),
        },
      });
    },
  };
}
