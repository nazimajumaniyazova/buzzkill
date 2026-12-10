import { afterEach, describe, expect, it, vi } from 'vitest';

import { isCounting } from './analytics';
import { browserAnalytics } from './browser-analytics';
import type { VitalsSource } from './vitals';

const COUNTING = { VITE_UMAMI_WEBSITE_ID: '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e' };

/** A loader of web-vitals whose functions record which metrics the page listens to. */
function fakeVitals() {
  const listened: string[] = [];
  const source: VitalsSource = {
    onLCP: () => listened.push('LCP'),
    onINP: () => listened.push('INP'),
    onCLS: () => listened.push('CLS'),
  };
  const load = vi.fn(() => Promise.resolve(source));
  return { listened, load };
}

describe('browserAnalytics', () => {
  afterEach(() => {
    Reflect.deleteProperty(window.navigator, 'globalPrivacyControl');
  });

  it('measures the web vitals of a page that counts (#333)', async () => {
    const { listened, load } = fakeVitals();

    const analytics = browserAnalytics(COUNTING, load);

    expect(isCounting(analytics)).toBe(true);
    await vi.waitFor(() => {
      expect(listened).toEqual(['LCP', 'INP', 'CLS']);
    });
    expect(load).toHaveBeenCalledOnce();
  });

  it('downloads nothing to measure for a page that counts nothing', async () => {
    const { load } = fakeVitals();

    const analytics = browserAnalytics({}, load);
    await Promise.resolve();

    expect(isCounting(analytics)).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it("follows the browser's Global Privacy Control", async () => {
    // Not in jsdom, as in browsers that do not send it.
    Object.defineProperty(window.navigator, 'globalPrivacyControl', {
      value: true,
      configurable: true,
    });
    const { load } = fakeVitals();

    const analytics = browserAnalytics(COUNTING, load);
    await Promise.resolve();

    expect(isCounting(analytics)).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it('counts on without the vitals when they do not load', async () => {
    const load = vi.fn(() => Promise.reject(new Error('Offline')));

    const analytics = browserAnalytics(COUNTING, load);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(isCounting(analytics)).toBe(true);
  });
});
