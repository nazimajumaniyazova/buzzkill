// @vitest-environment node
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/** The headers Vercel sends with every page and file (`vercel.json`). */
const headers = (
  JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[];
  }
).headers.find(({ source }) => source === '/(.*)')?.headers;

const header = (key: string): string | undefined =>
  headers?.find((entry) => entry.key === key)?.value;

describe('the headers of the hosting (#314)', () => {
  it('lets no other site frame the game, in the policy a meta tag cannot carry', () => {
    expect(header('Content-Security-Policy')).toBe("frame-ancestors 'none'");
    expect(header('X-Frame-Options')).toBe('DENY');
  });

  it('keeps the page and its files to its own origin', () => {
    expect(header('Cross-Origin-Opener-Policy')).toBe('same-origin');
    expect(header('Cross-Origin-Resource-Policy')).toBe('same-origin');
  });

  it('keeps the headers that were there', () => {
    expect(header('X-Content-Type-Options')).toBe('nosniff');
    expect(header('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(header('Permissions-Policy')).toMatch(/^camera=\(\), microphone=\(\)/);
  });
});
