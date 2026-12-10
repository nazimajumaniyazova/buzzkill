import type { CLSMetric, INPMetric, LCPMetric } from 'web-vitals';

import type { Analytics } from './analytics';

/** What a metric's callback is given: the part of web-vitals' report the event keeps. */
type Report = (
  metric: Pick<LCPMetric | INPMetric | CLSMetric, 'name' | 'value' | 'rating'>,
) => void;

/** The three functions of web-vitals the page uses: each calls back with its metric's value. */
export interface VitalsSource {
  readonly onLCP: (report: Report) => void;
  readonly onINP: (report: Report) => void;
  readonly onCLS: (report: Report) => void;
}

/**
 * Counts the page's core web vitals (ADR-0021, #333): LCP, INP and CLS, each as one event when
 * web-vitals settles it, which is when the page is hidden for the first time. LCP and INP are
 * rounded to the millisecond and CLS to three decimals, enough for a percentile and no more.
 */
export function trackVitals(analytics: Analytics, source: VitalsSource): void {
  const report: Report = ({ name, value, rating }) => {
    const rounded = name === 'CLS' ? Math.round(value * 1000) / 1000 : Math.round(value);
    analytics.track('web_vital', { metric: name, value: rounded, rating });
  };
  source.onLCP(report);
  source.onINP(report);
  source.onCLS(report);
}
