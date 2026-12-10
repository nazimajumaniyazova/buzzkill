// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { createUpdates, NO_UPDATES, type RegisterServiceWorker } from './updates';

/** A registration whose "a new version waits" the test calls. */
function fakeRegister() {
  let needRefresh: () => void = () => undefined;
  const update = vi.fn((_reload?: boolean) => Promise.resolve());
  const register = vi.fn((options: Parameters<RegisterServiceWorker>[0]) => {
    needRefresh = options.onNeedRefresh;
    return update;
  });
  return {
    register,
    update,
    newVersion: () => {
      needRefresh();
    },
  };
}

describe('createUpdates (ADR-0022)', () => {
  it('registers the service worker once, in prompt mode, with nothing waiting', () => {
    const { register } = fakeRegister();

    const updates = createUpdates(register);

    expect(register).toHaveBeenCalledOnce();
    expect(updates.getState()).toEqual({ waiting: false });
  });

  it('says when a new version waits, and tells the listeners', () => {
    const { register, newVersion } = fakeRegister();
    const updates = createUpdates(register);
    const listener = vi.fn();
    updates.subscribe(listener);

    newVersion();

    expect(updates.getState()).toEqual({ waiting: true });
    expect(listener).toHaveBeenCalledOnce();
  });

  it('lets the waiting version take over and reloads the page only when asked', () => {
    const { register, update, newVersion } = fakeRegister();
    const updates = createUpdates(register);

    newVersion();
    expect(update).not.toHaveBeenCalled();
    updates.apply();

    expect(update).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('does nothing when asked with no version waiting', () => {
    const { register, update } = fakeRegister();

    createUpdates(register).apply();

    expect(update).not.toHaveBeenCalled();
  });
});

describe('NO_UPDATES', () => {
  it('never has a version waiting, for development and tests', () => {
    expect(NO_UPDATES.getState()).toEqual({ waiting: false });
    expect(() => {
      NO_UPDATES.apply();
    }).not.toThrow();
  });
});
