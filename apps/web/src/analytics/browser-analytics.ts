import { type Analytics, createAnalytics, isCounting } from './analytics';
import { trackVitals, type VitalsSource } from './vitals';

/**
 * The analytics of this page (ADR-0019): nothing counts without the build's website id, or under
 * Do Not Track or Global Privacy Control, which are read here once.
 *
 * A page that counts also measures its web vitals (ADR-0021, #333): web-vitals downloads then, as
 * a chunk of its own, and a page that counts nothing never downloads it. If it does not load, the
 * game's events still count. `Root` calls this once for the page, so a restart of the shell after
 * an error does not measure the vitals twice.
 */
export function browserAnalytics(
  env: Readonly<Record<string, unknown>> = import.meta.env,
  loadVitals: () => Promise<VitalsSource> = () => import('web-vitals'),
): Analytics {
  // Not in TypeScript's DOM types yet; only `true` means the player opted out.
  const gpc: unknown = Reflect.get(window.navigator, 'globalPrivacyControl');
  const analytics = createAnalytics({
    env,
    hostname: window.location.hostname,
    privacy: {
      doNotTrack: window.navigator.doNotTrack,
      globalPrivacyControl: typeof gpc === 'boolean' ? gpc : undefined,
    },
    fetch: (url, init) => window.fetch(url, init),
  });
  if (isCounting(analytics)) {
    loadVitals().then(
      (source) => {
        trackVitals(analytics, source);
      },
      () => undefined,
    );
  }
  return analytics;
}
