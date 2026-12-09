// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { MUSIC, OFFLINE } from './offline';

describe('the service worker of the build (ADR-0022, #335)', () => {
  it('waits for the player to update, and never takes over on its own', () => {
    expect(OFFLINE).toMatchObject({ registerType: 'prompt', injectRegister: false });
    expect(OFFLINE.workbox).not.toHaveProperty('skipWaiting', true);
    expect(OFFLINE.workbox).not.toHaveProperty('clientsClaim', true);
  });

  it('keeps the web manifest of #334 as it is, rather than writing one', () => {
    expect(OFFLINE.manifest).toBe(false);
  });

  it('precaches the code, the atlases and the Ogg sounds, but not the music or the WAVs', () => {
    expect(OFFLINE.workbox?.globPatterns).toEqual([
      '**/*.{js,css,html,webp,ogg,png,svg,webmanifest}',
    ]);
    expect(OFFLINE.workbox?.globIgnores).toContain('**/music-*');
  });

  it("leaves out Sentry's SDK, which has nothing to send to offline (ADR-0021)", () => {
    expect(OFFLINE.workbox?.globIgnores).toContain('**/sentry-*');
  });

  it('opens the app offline at any of its addresses, a replay link too', () => {
    expect(OFFLINE.workbox?.navigateFallback).toBe('index.html');
  });

  it('serves the music from the cache in the byte ranges an <audio> element asks for', () => {
    const route = OFFLINE.workbox?.runtimeCaching?.find(
      ({ options }) => options?.cacheName === 'music',
    );

    expect(route).toMatchObject({
      handler: 'CacheFirst',
      options: { rangeRequests: true, cacheableResponse: { statuses: [200] } },
    });
    // A RegExp, which Workbox copies into the worker as it is; a function would lose the scope
    // it closes over when the plugin writes it out as text.
    expect(route?.urlPattern).toBe(MUSIC);
  });

  // Workbox tests a RegExp against the whole address of a request.
  it.each([
    ['https://buzzkill.example/assets/music-pixel-war-1-CJGpgN5C.ogg', true],
    ['https://buzzkill.example/assets/music-pixel-war-1-C4mwz9UE.m4a', true],
    ['https://buzzkill.example/assets/laserSmall_001-DckMEmXh.ogg', false],
    ['https://buzzkill.example/music-pixel-war-1.ogg', false],
  ])('takes %s for the music: %s', (url, isMusic) => {
    expect(MUSIC.test(url)).toBe(isMusic);
  });

  it('caches a WAV fallback where the browser asks for one', () => {
    const route = OFFLINE.workbox?.runtimeCaching?.find(
      ({ options }) => options?.cacheName === 'sounds',
    );

    const pattern = route?.urlPattern;

    expect(route).toMatchObject({ handler: 'CacheFirst' });
    expect(pattern).toBeInstanceOf(RegExp);
    expect(
      pattern instanceof RegExp &&
        pattern.test('https://buzzkill.example/assets/shot-BtASyNcQ.wav'),
    ).toBe(true);
  });
});
