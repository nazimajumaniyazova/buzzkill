// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { keepForOffline } from './keep-offline';

const MUSIC = '/assets/music-pixel-war-1-C4mwz9UE.ogg';

describe('keepForOffline (#335)', () => {
  it('downloads the whole file once through the service worker, which caches it', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response('ogg')));

    keepForOffline(MUSIC, { controlled: true, fetch });
    await Promise.resolve();

    // A plain request, without the byte range of the <audio> element, so the answer is a 200 the
    // worker may keep and later cut into ranges.
    expect(fetch).toHaveBeenCalledExactlyOnceWith(MUSIC);
  });

  it('downloads nothing on a page no service worker controls, as in development', () => {
    const fetch = vi.fn(() => Promise.resolve(new Response('ogg')));

    keepForOffline(MUSIC, { controlled: false, fetch });

    expect(fetch).not.toHaveBeenCalled();
  });

  it('lets a failed download be: the music still streams online', async () => {
    const fetch = vi.fn(() => Promise.reject(new TypeError('Offline')));

    expect(() => {
      keepForOffline(MUSIC, { controlled: true, fetch });
    }).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});
