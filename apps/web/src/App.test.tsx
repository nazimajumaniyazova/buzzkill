import type { AssetFailure } from '@buzzkill/engine';
import type { GamepadLike } from '@buzzkill/engine/browser';
import {
  type AchievementId,
  type AchievementProgress,
  dailySeed,
  type GameMode,
  type Replay,
  REPLAY_FORMAT_VERSION,
  type RunResult,
} from '@buzzkill/game';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import type { Analytics } from './analytics/analytics';
import { App } from './App';
import type { AchievementSync } from './backend/achievement-sync';
import type { StoredReplay } from './backend/replays';
import { reportError } from './errors/report-error';
import { importGameChunk } from './game/import-chunk';
import type { GameAssetsResult } from './game/load-assets';
import { loadGameAssets } from './game/load-assets';
import { createUpdates } from './offline/updates';
import type { GameEvent } from './state/bridge';
import { createAppStore, type GameAssets, type Run } from './state/machine';
import { DEFAULT_SETTINGS } from './state/settings/schema';
import { createSettingsStore } from './state/settings/store';

const setVolume = vi.hoisted(() => vi.fn());
const followMusic = vi.hoisted(() => vi.fn());
// The shell calls setVolume and the music; the game view, which uses the rest, is replaced below.
const assets = vi.hoisted(
  () =>
    ({
      sprites: {},
      audio: { setVolume },
      music: { follow: followMusic },
    }) as unknown as GameAssets,
);

const failure: AssetFailure = {
  id: 'projectile',
  kind: 'image',
  url: '/projectile.png',
  reason: 'http',
  message: 'HTTP 404',
};

function resultWith(status: RunResult['status']): RunResult {
  return { score: 42, level: 1, ticks: 600, livesLeft: 0, status, hash: '0badf00d' };
}

/** What the game would have recorded of `run`; the shell only carries it. */
function replayOf(run: Run): Replay {
  return {
    formatVersion: 3,
    gameVersion: 'test',
    seed: run.seed,
    heroId: run.heroId,
    mode: run.mode,
    difficulty: run.difficulty,
    daily: run.daily,
    inputs: [],
  };
}

// The game chunk with the two modules below replaced, as a download that arrives at once. The
// calls are counted: the menu must not download the game.
vi.mock('./game/import-chunk', async () => {
  const chunk = await import('./game/game-chunk');
  return { importGameChunk: vi.fn(() => Promise.resolve(chunk)) };
});

// The game chunk itself: files that load at once unless a test says otherwise.
vi.mock('./game/load-assets', () => ({
  loadGameAssets: vi.fn((_context: AudioContext | null, onProgress: (fraction: number) => void) => {
    onProgress(1);
    return Promise.resolve<GameAssetsResult>({ ok: true, assets });
  }),
}));

vi.mock('./errors/report-error', () => ({ reportError: vi.fn() }));

// The game view has effects of its own; here it is buttons that report what the real one would,
// and one that breaks its next render, as a failed run would.
vi.mock('./GameView', async () => {
  const { useState } = await import('react');
  return {
    GameView: function FakeGameView({
      run,
      paused,
      hidden,
      betweenLevels,
      onEvent,
      achievements,
      onAchievements,
    }: {
      run: Run;
      paused: boolean;
      hidden: boolean;
      betweenLevels: boolean;
      onEvent: (event: GameEvent) => void;
      achievements: AchievementProgress;
      onAchievements: (progress: AchievementProgress, earned: readonly AchievementId[]) => void;
    }) {
      const [broken, setBroken] = useState(false);
      if (broken) {
        throw new Error('The game view broke');
      }
      return (
        <main aria-label="Game" hidden={hidden}>
          <p>
            Game view: {run.heroId} {run.mode} seed {run.seed}
            {paused ? ', held' : ''}
            {betweenLevels ? ', between levels' : ''}
          </p>
          <p>Speed {run.speed}</p>
          <p>Difficulty {run.difficulty}</p>
          <p>Daily {run.daily ?? 'none'}</p>
          <button
            type="button"
            onClick={() => {
              onEvent({ type: 'gamePaused' });
            }}
          >
            Game pauses itself
          </button>
          <button
            type="button"
            onClick={() => {
              onAchievements({ ...achievements, firstSwat: 1, swatter: achievements.swatter + 1 }, [
                'firstSwat',
              ]);
            }}
          >
            Swat an insect
          </button>
          <button
            type="button"
            onClick={() => {
              onAchievements({ ...achievements, regicide: 1 }, ['regicide']);
            }}
          >
            Beat the queen
          </button>
          <button
            type="button"
            onClick={() => {
              onEvent({ type: 'gamepadLost' });
            }}
          >
            Gamepad disconnects
          </button>
          <button
            type="button"
            onClick={() => {
              onEvent({ type: 'runEnded', result: resultWith('lost'), replay: replayOf(run) });
            }}
          >
            Lose
          </button>
          <button
            type="button"
            onClick={() => {
              onEvent({ type: 'runEnded', result: resultWith('won'), replay: replayOf(run) });
            }}
          >
            Win
          </button>
          <button
            type="button"
            onClick={() => {
              onEvent({ type: 'levelCleared', level: 3, score: 120, nextTime: 'night' });
            }}
          >
            Clear level 3
          </button>
          <button
            type="button"
            onClick={() => {
              setBroken(true);
            }}
          >
            Break the run
          </button>
        </main>
      );
    },
  };
});

// The replay view has a canvas and a loop of its own; here it says what it plays, and has the
// buttons of a level at night and of Back.
vi.mock('./ReplayView', () => ({
  ReplayView: function FakeReplayView({
    replay,
    onTime,
    onBack,
  }: {
    replay: Replay;
    onTime: (time: GameMode) => void;
    onBack: () => void;
  }) {
    return (
      <main aria-label="Replay">
        <p>Replay of seed {replay.seed}</p>
        <button
          type="button"
          onClick={() => {
            onTime('night');
          }}
        >
          Night falls in the replay
        </button>
        <button type="button" onClick={onBack}>
          Leave the replay
        </button>
      </main>
    );
  },
}));

/** A load of the files that the test finishes: its progress, then success or failure. */
function holdTheFiles() {
  let report: (fraction: number) => void = () => undefined;
  let settle: (result: GameAssetsResult) => void = () => undefined;
  vi.mocked(loadGameAssets).mockImplementationOnce((_context, onProgress) => {
    report = onProgress;
    return new Promise((resolve) => {
      settle = resolve;
    });
  });
  return {
    progress: (fraction: number) => {
      act(() => {
        report(fraction);
      });
    },
    finish: async (result: GameAssetsResult) => {
      await act(async () => {
        settle(result);
        await Promise.resolve();
      });
    },
  };
}

/** Enough of an AudioContext for the loader, with its resume watched. */
class FakeAudioContext {
  static created: FakeAudioContext[] = [];
  state = 'suspended';
  resume = vi.fn(() => Promise.resolve());
  constructor() {
    FakeAudioContext.created.push(this);
  }
}

const click = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};

const heading = (name: string): HTMLElement => screen.getByRole('heading', { level: 1, name });

/** The alert that says `text`: the toasts keep an empty alert region of their own in the page. */
const alertSaying = (text: string): HTMLElement | undefined =>
  screen.getAllByRole('alert').find((alert) => alert.textContent.includes(text));

/** Waits for the game view: the chunk and the files load, and React renders the lazy view. */
const gameView = (): Promise<HTMLElement> => screen.findByText(/^Game view:/);

/** Starts a run with the defaults, Mike and day, and waits until it is on screen. */
async function startRun(): Promise<void> {
  click('Play');
  click('Start');
  await gameView();
}

/** A gamepad in the standard mapping, and frames that run when the test says so. */
function installGamepad() {
  const pad = {
    index: 0,
    connected: true,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    axes: [0, 0, 0, 0],
  };
  const pads: (GamepadLike | null)[] = [pad];
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback): number => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const frame = (): void => {
    const due = frames.splice(0);
    act(() => {
      for (const callback of due) {
        callback(0);
      }
    });
  };
  /** Presses a button for one frame and releases it in the next. */
  const tap = (button: number): void => {
    const control = pad.buttons[button];
    if (control === undefined) {
      throw new Error(`no button ${String(button)}`);
    }
    control.pressed = true;
    frame();
    control.pressed = false;
    frame();
  };
  return { tap };
}

describe('App', () => {
  afterEach(async () => {
    // A load that a test started ends here, inside act, before the next test counts the calls.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    vi.unstubAllGlobals();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'getGamepads');
    setVolume.mockClear();
    followMusic.mockClear();
    vi.mocked(importGameChunk).mockClear();
    // Back to the files that load at once, dropping a held load that no call took.
    vi.mocked(loadGameAssets).mockReset();
    FakeAudioContext.created = [];
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('lang');
    document.documentElement.removeAttribute('data-motion');
    window.history.replaceState(null, '', '/');
  });

  it('shows the main menu first, without downloading the game, and passes the accessibility check', async () => {
    const { container } = render(<App />);

    expect(heading('Buzzkill')).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Play',
      'Daily challenge',
      'Settings',
      'Achievements',
      'Help',
    ]);
    expect(await axe(container)).toHaveNoViolations();
    expect(importGameChunk).not.toHaveBeenCalled();
    expect(loadGameAssets).not.toHaveBeenCalled();
  });

  it('starts loading the game when the pointer enters Play or Play gets focus, once', async () => {
    render(<App />);
    const play = screen.getByRole('button', { name: 'Play' });

    fireEvent.pointerEnter(screen.getByRole('button', { name: 'Settings' }));
    expect(importGameChunk).not.toHaveBeenCalled();

    fireEvent.pointerEnter(play);
    expect(importGameChunk).toHaveBeenCalledOnce();
    await waitFor(() => {
      expect(loadGameAssets).toHaveBeenCalledOnce();
    });

    act(() => {
      play.focus();
    });
    click('Play');
    expect(importGameChunk).toHaveBeenCalledOnce();
    expect(heading('Choose your hero')).toBeInTheDocument();
  });

  it('starts loading on the Play click too, which touch screens give without a hover', () => {
    render(<App />);

    click('Play');

    expect(importGameChunk).toHaveBeenCalledOnce();
  });

  it('shows the progress when the run starts before the game has loaded, then starts it', async () => {
    const files = holdTheFiles();
    render(<App />);
    click('Play');
    click('Start');

    const progress = await screen.findByRole('progressbar', { name: 'Loading' });
    files.progress(0.5);
    expect(progress).toHaveAttribute('value', '0.5');

    await files.finish({ ok: true, assets });
    expect(await gameView()).toHaveTextContent('Game view: male day');
  });

  it('lists what failed, loads it again on Try again, and starts the run once it is there', async () => {
    const files = holdTheFiles();
    render(<App />);
    click('Play');
    click('Start');
    await waitFor(() => {
      expect(loadGameAssets).toHaveBeenCalledOnce();
    });

    await files.finish({ ok: false, failures: [failure] });
    expect(alertSaying('projectile.png')).toBeDefined();

    click('Try again');
    expect(await gameView()).toBeInTheDocument();
    expect(loadGameAssets).toHaveBeenCalledTimes(2);
  });

  it('goes back from the loading screen to the hero select with Back or Escape', async () => {
    holdTheFiles();
    render(<App />);
    click('Play');
    click('Start');
    await screen.findByRole('progressbar', { name: 'Loading' });

    click('Back');
    expect(heading('Choose your hero')).toBeInTheDocument();

    click('Start');
    expect(screen.getByRole('progressbar', { name: 'Loading' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(heading('Choose your hero')).toBeInTheDocument();
  });

  it('plays the daily challenge of the UTC day, the same for everyone, and keeps its best (#165)', async () => {
    // Late on the 17th in UTC: already the 18th in Tokyo, still the 17th in California.
    const now = () => new Date('2026-11-17T23:30:00Z');
    render(<App now={now} />);
    // Hard in the settings: the daily run is at the normal difficulty all the same.
    click('Settings');
    fireEvent.click(screen.getByRole('tab', { name: 'Gameplay' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Hard' }));
    click('Back');
    expect(screen.getByRole('button', { name: 'Daily challenge' })).toHaveAccessibleDescription(
      'Not played today yet',
    );

    click('Daily challenge');
    expect(heading('Daily challenge')).toBeInTheDocument();
    click('Start');
    expect(await gameView()).toHaveTextContent(
      `Game view: male day seed ${String(dailySeed('2026-11-17'))}`,
    );
    expect(screen.getByText('Difficulty normal')).toBeInTheDocument();
    expect(screen.getByText('Daily 2026-11-17')).toBeInTheDocument();

    click('Lose');
    click('Play again');
    expect(screen.getByText('Daily 2026-11-17')).toBeInTheDocument();
    click('Game pauses itself');
    click('Quit to menu');

    expect(screen.getByRole('button', { name: 'Daily challenge' })).toHaveAccessibleDescription(
      "Today's best: 42",
    );
  });

  it('lists the achievements in the menu with the progress kept on this device (#163)', () => {
    localStorage.setItem(
      'buzzkill.achievements',
      JSON.stringify({ version: 1, progress: { swatter: 42 } }),
    );
    render(<App />);

    click('Achievements');
    expect(heading('Achievements')).toBeInTheDocument();
    expect(screen.getByText('42 of 500')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(heading('Buzzkill')).toBeInTheDocument();
  });

  it('keeps what a run counts toward the achievements, and says what it earned (#163)', async () => {
    render(<App />);
    await startRun();
    // Only the clock of `Date`, to know the moment an achievement is earned.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-23T10:00:00.000Z') });

    click('Swat an insect');

    const toasts = screen.getByRole('list', { name: 'Notifications' });
    expect(within(toasts).getByText('Achievement unlocked')).toBeInTheDocument();
    expect(within(toasts).getByText('First swat')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('buzzkill.achievements') ?? '{}')).toMatchObject({
      version: 2,
      progress: { firstSwat: 1, swatter: 1 },
      // The moment it was earned, for the merge with an account (#221).
      unlockedAt: { firstSwat: '2026-11-23T10:00:00.000Z' },
    });

    click('Game pauses itself');
    click('Quit to menu');
    click('Achievements');
    expect(screen.getByText('1 of 500')).toBeInTheDocument();
  });

  it('unlocks Sam once the queen falls, and keeps him on this device (#164)', async () => {
    const { unmount } = render(<App />);
    click('Play');
    expect(screen.getByRole('radio', { name: 'Sam' })).toBeDisabled();
    click('Start');
    await gameView();

    click('Beat the queen');
    click('Game pauses itself');
    click('Quit to menu');
    click('Play');
    expect(screen.getByRole('radio', { name: 'Sam' })).toBeEnabled();
    expect(screen.getByRole('radio', { name: 'Leo' })).toBeDisabled();
    unmount();

    render(<App />);
    click('Play');
    fireEvent.click(screen.getByRole('radio', { name: 'Sam' }));
    click('Start');
    expect(await gameView()).toHaveTextContent(/^Game view: sam day/);
  });

  it('pauses a run whose gamepad disconnects and says why, then plays on', async () => {
    render(<App />);
    await startRun();

    click('Gamepad disconnects');
    const dialog = screen.getByRole('dialog', { name: 'Paused' });
    expect(dialog).toHaveAccessibleDescription(/^The gamepad was disconnected\./);
    expect(screen.getByText(/^Game view:.*, held/)).toBeInTheDocument();

    click('Resume');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    click('Game pauses itself');
    expect(screen.getByRole('dialog', { name: 'Paused' })).toHaveAccessibleDescription(
      'The run waits for you.',
    );
  });

  it('offers a new version in the menu only, never during a run (#335, ADR-0022)', async () => {
    let newVersion: () => void = () => undefined;
    const update = vi.fn(() => Promise.resolve());
    const updates = createUpdates((options) => {
      newVersion = options.onNeedRefresh;
      return update;
    });
    render(<App updates={updates} />);
    await startRun();

    act(() => {
      newVersion();
    });
    expect(screen.queryByRole('button', { name: 'Update now' })).not.toBeInTheDocument();
    click('Game pauses itself');
    expect(screen.queryByRole('button', { name: 'Update now' })).not.toBeInTheDocument();
    click('Quit to menu');

    expect(screen.getByText('A new version of the game is ready.')).toBeInTheDocument();
    click('Update now');
    expect(update).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('starts a run at once, in the Start click, when the game has loaded already', async () => {
    render(<App />);
    await startRun();
    click('Game pauses itself');
    click('Quit to menu');

    click('Play');
    click('Start');

    expect(screen.getByText(/^Game view:/)).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('opens the hero select, the settings and the help from the menu; Back and Escape return', () => {
    render(<App />);

    click('Play');
    expect(heading('Choose your hero')).toBeInTheDocument();
    click('Back');
    expect(heading('Buzzkill')).toBeInTheDocument();

    click('Settings');
    expect(heading('Settings')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(heading('Buzzkill')).toBeInTheDocument();

    click('Help');
    expect(heading('Help')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(heading('Buzzkill')).toBeInTheDocument();

    // Escape has no meaning on the main menu.
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(heading('Buzzkill')).toBeInTheDocument();
  });

  it('moves focus to the heading of each new screen, never leaving it on the page (#310)', async () => {
    render(<App />);

    click('Play');
    await waitFor(() => {
      expect(heading('Choose your hero')).toHaveFocus();
    });
    click('Back');
    await waitFor(() => {
      expect(heading('Buzzkill')).toHaveFocus();
    });
    click('Help');
    await waitFor(() => {
      expect(heading('Help')).toHaveFocus();
    });
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(heading('Buzzkill')).toHaveFocus();
    });
  });

  it('leaves focus where it is when the page first opens', () => {
    render(<App />);

    expect(document.body).toHaveFocus();
  });

  it('offers the vibration in the settings only on a device that can vibrate', () => {
    const { unmount } = render(<App />);
    click('Settings');
    fireEvent.click(screen.getByRole('tab', { name: 'Effects' }));
    expect(screen.queryByRole('switch', { name: 'Vibration' })).not.toBeInTheDocument();
    unmount();

    Object.defineProperty(navigator, 'vibrate', { value: vi.fn(() => true), configurable: true });
    try {
      render(<App />);
      click('Settings');
      fireEvent.click(screen.getByRole('tab', { name: 'Effects' }));
      expect(screen.getByRole('switch', { name: 'Vibration' })).toBeChecked();
    } finally {
      Reflect.deleteProperty(navigator, 'vibrate');
    }
  });

  it('offers the vibration too where the browser can rumble a gamepad', () => {
    vi.stubGlobal('GamepadHapticActuator', vi.fn());
    try {
      render(<App />);
      click('Settings');
      fireEvent.click(screen.getByRole('tab', { name: 'Effects' }));
      expect(screen.getByRole('switch', { name: 'Vibration' })).toBeChecked();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sets the mixer from the settings when a run starts, with the settings of that moment', async () => {
    render(<App />);
    expect(setVolume).not.toHaveBeenCalled();

    await startRun();
    expect(setVolume.mock.calls).toEqual([
      ['effects', 0.3],
      ['music', 0.5],
    ]);

    click('Game pauses itself');
    click('Quit to menu');
    click('Settings');
    setVolume.mockClear();
    fireEvent.click(screen.getByRole('switch', { name: 'Sound' }));
    expect(setVolume).not.toHaveBeenCalled();

    click('Back');
    await startRun();
    expect(setVolume.mock.calls).toEqual([
      ['effects', 0],
      ['music', 0],
    ]);
  });

  it('plays the music while a run is on screen, between levels too, and holds it in a pause (#161)', async () => {
    render(<App />);
    await startRun();
    // Once loaded, the music waits for the run; then the run plays it.
    expect(followMusic.mock.calls).toEqual([['stopped'], ['playing']]);

    click('Clear level 3');
    click('Next level');
    click('Game pauses itself');
    click('Resume');
    click('Lose');
    click('Play again');
    click('Game pauses itself');
    click('Quit to menu');

    expect(followMusic.mock.calls.slice(2)).toEqual([
      ['paused'],
      ['playing'],
      ['stopped'],
      ['playing'],
      ['paused'],
      ['stopped'],
    ]);
  });

  it('starts the audio inside the Start click, while the files are still loading', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    holdTheFiles();
    render(<App />);
    click('Play');
    expect(FakeAudioContext.created).toHaveLength(1);
    expect(FakeAudioContext.created[0]?.resume).not.toHaveBeenCalled();

    click('Start');

    expect(FakeAudioContext.created[0]?.resume).toHaveBeenCalledOnce();
    expect(FakeAudioContext.created).toHaveLength(1);
    expect(screen.queryByText(/^Game view:/)).not.toBeInTheDocument();
  });

  it('starts the run the player chose, with the seed of the URL', async () => {
    window.history.replaceState(null, '', '/?seed=7');
    render(<App />);
    click('Play');

    fireEvent.click(screen.getByRole('radio', { name: 'Julie' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Night' }));
    click('Start');

    expect(await gameView()).toHaveTextContent('Game view: female night seed 7');
  });

  it("pauses on the game's report, resumes by button or pause key, and quits to the menu", async () => {
    const { container } = render(<App />);
    await startRun();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    click('Game pauses itself');
    const dialog = screen.getByRole('dialog', { name: 'Paused' });
    expect(within(dialog).getByRole('button', { name: 'Resume' })).toHaveFocus();
    expect(screen.getByText(/, held$/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    click('Resume');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/, held$/)).not.toBeInTheDocument();

    click('Game pauses itself');
    fireEvent.keyDown(document, { key: 'a', code: 'KeyA' });
    expect(screen.getByRole('dialog', { name: 'Paused' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'p', code: 'KeyP' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    click('Game pauses itself');
    click('Quit to menu');
    expect(heading('Buzzkill')).toBeInTheDocument();
  });

  it('ends a lost run as game over and a won run as a victory, over the running view', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    window.history.replaceState(null, '', '/?seed=7');
    const { container } = render(<App />);
    await startRun();

    click('Lose');
    const dialog = screen.getByRole('dialog', { name: 'Game over' });
    expect(dialog).toHaveAccessibleDescription('Score: 42');
    expect(screen.getByText('Game view: male day seed 7')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    click('Play again');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(FakeAudioContext.created[0]?.resume).toHaveBeenCalledTimes(2);
    expect(loadGameAssets).toHaveBeenCalledOnce();

    click('Win');
    expect(screen.getByRole('dialog', { name: 'Victory' })).toBeInTheDocument();

    click('Back to menu');
    expect(heading('Buzzkill')).toBeInTheDocument();
  });

  it('watches the replay of a finished run over it, then goes back to its dialog (#219)', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    window.history.replaceState(null, '', '/?seed=7');
    const { container } = render(<App />);
    await startRun();
    click('Lose');

    click('Watch the replay');

    expect(await screen.findByText('Replay of seed 7')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // The finished run stays under the replay, held and hidden, to go back to.
    expect(screen.getByText('Game view: male day seed 7, held')).not.toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
    // The page's theme follows the time of day of the replay's level.
    click('Night falls in the replay');
    expect(document.documentElement).toHaveAttribute('data-theme', 'night');

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.getByRole('dialog', { name: 'Game over' })).toBeInTheDocument();
    expect(screen.getByText('Game view: male day seed 7')).toBeVisible();
    expect(document.documentElement).toHaveAttribute('data-theme', 'day');
    click('Watch the replay');
    click('Leave the replay');
    expect(screen.getByRole('dialog', { name: 'Game over' })).toBeInTheDocument();
  });

  it('counts the start of each run, a daily run and a replay watched (#223)', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    window.history.replaceState(null, '', '/?seed=7');
    const track = vi.fn<Analytics['track']>();
    render(<App analytics={{ track }} />);

    await startRun();
    expect(track.mock.calls).toEqual([
      ['game_start', { difficulty: 'normal', hero: 'male', slower: false }],
    ]);

    click('Lose');
    click('Watch the replay');
    await screen.findByText('Replay of seed 7');
    expect(track).toHaveBeenLastCalledWith('replay_watched', {});
    click('Leave the replay');

    track.mockClear();
    click('Back to menu');
    click('Daily challenge');
    click('Start');
    await gameView();
    expect(track.mock.calls).toEqual([
      ['game_start', { difficulty: 'normal', hero: 'male', slower: false }],
      ['daily_played', {}],
    ]);
  });

  it('queues each finished run once and sends the queue, then again when back online (#220)', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    window.history.replaceState(null, '', '/?seed=7');
    const add = vi.fn();
    const flush = vi.fn(() => Promise.resolve({ stored: [], refused: 0, left: 0 }));
    render(<App runQueue={{ add, flush }} />);
    // The runs an earlier visit left go first.
    expect(flush).toHaveBeenCalledTimes(1);
    await startRun();

    click('Lose');

    expect(add).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(add.mock.calls[0]?.[0]))).toMatchObject({
      replay: { seed: 7 },
      claimed: { score: 42, level: 1, ticks: 600, hash: '0badf00d' },
      speed: 1,
    });
    expect(flush).toHaveBeenCalledTimes(2);

    // Back from its replay, the run is the same one: it is not queued again.
    click('Watch the replay');
    await screen.findByText('Replay of seed 7');
    click('Leave the replay');
    expect(add).toHaveBeenCalledTimes(1);
    expect(flush).toHaveBeenCalledTimes(2);

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(flush).toHaveBeenCalledTimes(3);
  });

  it('watches a run of the boards, says why it cannot, tries again and goes back (#219)', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const RUN_ID = '11111111-1111-4111-8111-111111111111';
    const stored: Replay = {
      formatVersion: REPLAY_FORMAT_VERSION,
      gameVersion: 'test',
      seed: 31,
      heroId: 'female',
      mode: 'night',
      difficulty: 'hard',
      daily: null,
      inputs: [],
    };
    const fetchReplay = vi
      .fn<(runId: string) => Promise<StoredReplay>>()
      .mockResolvedValueOnce({ ok: false, problem: 'offline' })
      .mockResolvedValueOnce({ ok: true, replay: stored });
    const store = createAppStore({ name: 'menu', panel: 'boards' });
    const track = vi.fn<Analytics['track']>();
    render(<App store={store} backend={null} fetchReplay={fetchReplay} analytics={{ track }} />);

    act(() => {
      store.send({ type: 'watchRun', runId: RUN_ID });
    });
    expect(screen.getByText('Loading the replay…')).toHaveAttribute('role', 'status');
    // The address is the replay's link, to share it.
    expect(window.location.pathname).toBe(`/replay/${RUN_ID}`);

    expect(
      await screen.findByText(
        'The replay cannot be loaded right now. Check the connection and try again.',
      ),
    ).toBeInTheDocument();
    click('Try again');

    // The game loads while the replay comes, then the replay plays at its time of day.
    expect(await screen.findByText('Replay of seed 31')).toBeInTheDocument();
    expect(fetchReplay.mock.calls).toEqual([[RUN_ID], [RUN_ID]]);
    // Counted once it plays, not for the failed try (#223).
    expect(track.mock.calls).toEqual([['replay_watched', {}]]);
    expect(document.documentElement).toHaveAttribute('data-theme', 'night');

    click('Leave the replay');
    expect(await screen.findByRole('heading', { level: 1, name: 'Boards' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });

  it('opens the replay of its link at /replay/:runId, and goes back to the main menu (#219)', async () => {
    const RUN_ID = '33333333-3333-4333-8333-333333333333';
    window.history.replaceState(null, '', `/replay/${RUN_ID}`);
    const fetchReplay = vi
      .fn<(runId: string) => Promise<StoredReplay>>()
      .mockResolvedValue({ ok: false, problem: 'not-found' });
    render(<App backend={null} fetchReplay={fetchReplay} />);

    expect(await screen.findByText('This run is no longer on the boards.')).toBeInTheDocument();
    expect(fetchReplay).toHaveBeenCalledExactlyOnceWith(RUN_ID);
    // A run that is gone stays gone: nothing to try again.
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();

    click('Back');
    expect(heading('Buzzkill')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });

  it("joins the account's achievements on load and after a run is stored, and Sam follows (#221)", async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const QUEEN_FELL = '2026-11-20T10:00:00.000Z';
    const sync = vi
      .fn<AchievementSync>()
      .mockResolvedValueOnce({
        kind: 'merged',
        account: [{ id: 'regicide', unlockedAt: QUEEN_FELL }],
      })
      .mockResolvedValue({ kind: 'failed' });
    const flush = vi
      .fn<() => Promise<{ stored: string[]; refused: number; left: number }>>()
      .mockResolvedValueOnce({ stored: [], refused: 0, left: 0 })
      .mockResolvedValue({ stored: ['run-1'], refused: 0, left: 0 });
    render(<App runQueue={{ add: vi.fn(), flush }} achievementSync={sync} />);

    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('buzzkill.achievements') ?? '{}')).toMatchObject({
        progress: { regicide: 1 },
        unlockedAt: { regicide: QUEEN_FELL },
      });
    });
    expect(sync).toHaveBeenCalledTimes(1);

    // The account had beaten the queen, so this device unlocks Sam too (#164).
    click('Play');
    expect(screen.getByRole('radio', { name: 'Sam' })).toBeEnabled();
    click('Start');
    await gameView();
    click('Lose');

    // The run reached the server, so there is a player: the achievements go along.
    await waitFor(() => {
      expect(sync).toHaveBeenCalledTimes(2);
    });
    expect(sync.mock.calls[1]?.[0].unlockedAt).toEqual({ regicide: QUEEN_FELL });
    expect(screen.getByRole('dialog', { name: 'Game over' })).toBeInTheDocument();
  });

  it('tells the player what became of the runs sent, and never shows an error screen (#222)', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    window.history.replaceState(null, '', '/?seed=7');
    const flush = vi
      .fn<() => Promise<{ stored: string[]; refused: number; left: number }>>()
      // An earlier visit left two runs, and the network is back.
      .mockResolvedValueOnce({ stored: ['run-1', 'run-2'], refused: 0, left: 0 })
      // The server refuses one, and the run just played waits.
      .mockResolvedValueOnce({ stored: [], refused: 1, left: 1 });
    render(<App runQueue={{ add: vi.fn(), flush }} />);

    // Each toast is read out in the live region too, so its words are on the page twice.
    expect(await screen.findAllByText('Sent 2 runs that waited for the network.')).not.toHaveLength(
      0,
    );

    await startRun();
    click('Lose');

    expect(await screen.findAllByText('Run kept on this device')).not.toHaveLength(0);
    expect(
      screen.getAllByText('It goes to the boards once the game reaches the server.'),
    ).not.toHaveLength(0);
    expect(
      screen.getAllByText('The server could not confirm a run, so it is not on the boards.'),
    ).not.toHaveLength(0);
    expect(screen.getByRole('dialog', { name: 'Game over' })).toBeInTheDocument();
  });

  it('opens the boards from the menu in a build with a backend, and goes back (#220)', async () => {
    const backend = {
      config: { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_0123' },
      client: () => new Promise<never>(() => undefined),
      player: {
        session: () => Promise.resolve({ ok: false, problem: 'signed-out' } as const),
        signIn: vi.fn(),
        gitHub: () => Promise.resolve({ ok: false, problem: 'signed-out' } as const),
        gitHubUrl: vi.fn(),
        finishGitHub: vi.fn(),
      },
    };
    render(<App backend={backend} />);

    click('Boards');

    expect(await screen.findByRole('heading', { level: 1, name: 'Boards' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Normal' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Loading the board…')).toBeInTheDocument();
    // Looking at the boards never makes anyone a player (#217).
    expect(backend.player.signIn).not.toHaveBeenCalled();

    click('Back');
    expect(heading('Buzzkill')).toBeInTheDocument();
  });

  it('finishes the way back from GitHub on the boards, then syncs what needs a player (#217)', async () => {
    window.history.replaceState(null, '', '/?seed=7&github=link&code=code-1');
    const finishGitHub = vi.fn((_code: string) =>
      Promise.resolve({ ok: true, token: 'token-ann', userId: 'ann' } as const),
    );
    const backend = {
      config: { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_0123' },
      client: () => new Promise<never>(() => undefined),
      player: {
        session: () => Promise.resolve({ ok: true, token: 'token-ann', userId: 'ann' } as const),
        signIn: vi.fn(),
        gitHub: () => new Promise<never>(() => undefined),
        gitHubUrl: vi.fn(),
        finishGitHub,
      },
    };
    const sync = vi.fn<AchievementSync>(() => Promise.resolve({ kind: 'failed' }));
    render(<App backend={backend} runQueue={null} achievementSync={sync} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Boards' })).toBeInTheDocument();
    // The code is used once, and leaves the address at once; the rest of it stays.
    expect(window.location.search).toBe('?seed=7');
    expect(
      await screen.findByText('GitHub is linked: your runs and achievements follow you now.'),
    ).toBeInTheDocument();
    expect(finishGitHub).toHaveBeenCalledExactlyOnceWith('code-1');
    // On load, then as the player GitHub brought back.
    await waitFor(() => {
      expect(sync).toHaveBeenCalledTimes(2);
    });
  });

  it('says a GitHub account of another player cannot be linked, without a code to use (#217)', async () => {
    window.history.replaceState(
      null,
      '',
      '/?github=link&error=server_error&error_code=identity_already_exists&error_description=Identity+is+already+linked',
    );
    const backend = {
      config: { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_0123' },
      client: () => new Promise<never>(() => undefined),
      player: {
        session: () => Promise.resolve({ ok: false, problem: 'signed-out' } as const),
        signIn: vi.fn(),
        gitHub: () => new Promise<never>(() => undefined),
        gitHubUrl: vi.fn(),
        finishGitHub: vi.fn(),
      },
    };
    render(<App backend={backend} runQueue={null} achievementSync={null} />);

    expect(
      await screen.findByText(/This GitHub account already belongs to another player\./),
    ).toHaveAttribute('role', 'alert');
    expect(backend.player.finishGitHub).not.toHaveBeenCalled();
    expect(window.location.search).toBe('');
  });

  it('has no boards in a build without a backend', () => {
    render(<App backend={null} />);

    expect(screen.queryByRole('button', { name: 'Boards' })).toBeNull();
  });

  it('follows the system theme until the player picks one in the settings, then remembers it', () => {
    render(<App />);
    expect(document.documentElement).not.toHaveAttribute('data-theme');
    expect(localStorage.getItem('buzzkill.settings')).toBeNull();

    click('Settings');
    fireEvent.click(screen.getByRole('tab', { name: 'Display' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Always night' }));

    expect(document.documentElement).toHaveAttribute('data-theme', 'night');
    expect(screen.getByRole('radio', { name: 'Always night' })).toBeChecked();
    expect(JSON.parse(localStorage.getItem('buzzkill.settings') ?? '{}')).toMatchObject({
      version: 1,
      theme: 'night',
    });
  });

  it('keeps every setting across a reload', () => {
    const view = render(<App />);
    click('Settings');
    fireEvent.click(screen.getByRole('tab', { name: 'Gameplay' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Hard' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Controls' }));
    fireEvent.click(screen.getByRole('button', { name: 'Shoot, key 2: J' }));
    fireEvent.keyDown(document.body, { key: 'f', code: 'KeyF' });
    view.unmount();

    render(<App />);
    click('Settings');
    fireEvent.click(screen.getByRole('tab', { name: 'Gameplay' }));
    expect(screen.getByRole('radio', { name: 'Hard' })).toBeChecked();
    fireEvent.click(screen.getByRole('tab', { name: 'Controls' }));
    expect(screen.getByRole('button', { name: 'Shoot, key 2: F' })).toBeInTheDocument();
  });

  it('switches the language at once, without a reload, and the lang of the page follows', () => {
    render(<App />);
    expect(document.documentElement).toHaveAttribute('lang', 'en');

    click('Settings');
    fireEvent.click(screen.getByRole('tab', { name: 'Display' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Русский' }));

    expect(document.documentElement).toHaveAttribute('lang', 'ru');
    expect(heading('Настройки')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Экран' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('radio', { name: 'Русский' })).toBeChecked();
    expect(JSON.parse(localStorage.getItem('buzzkill.settings') ?? '{}')).toMatchObject({
      language: 'ru',
    });

    click('Назад');
    expect(screen.getByRole('button', { name: 'Играть' })).toBeInTheDocument();
  });

  it("starts in the browser's language until the player picks one", () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ru-RU', 'en-US']);
    const view = render(<App />);

    expect(screen.getByRole('button', { name: 'Играть' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('lang', 'ru');
    expect(localStorage.getItem('buzzkill.settings')).toBeNull();
    view.unmount();

    localStorage.setItem(
      'buzzkill.settings',
      JSON.stringify({ version: 1, ...DEFAULT_SETTINGS, language: 'en' }),
    );
    render(<App />);
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('titles the end of a run and writes its score in the language of the settings', async () => {
    render(<App settings={createSettingsStore({ ...DEFAULT_SETTINGS, language: 'ru' })} />);
    click('Играть');
    click('Начать');
    await gameView();

    click('Lose');
    expect(screen.getByRole('dialog', { name: 'Игра окончена' })).toHaveAccessibleDescription(
      'Счёт: 42',
    );
    click('Играть снова');
    click('Win');
    expect(screen.getByRole('dialog', { name: 'Победа' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Закрыть' })).toBeInTheDocument();
  });

  it("shows the player's keys in the help", () => {
    render(
      <App
        settings={createSettingsStore({
          ...DEFAULT_SETTINGS,
          keyBindings: { ...DEFAULT_SETTINGS.keyBindings, fire: ['KeyF', 'KeyJ'] },
        })}
      />,
    );
    click('Help');

    expect(screen.getByRole('region', { name: 'Keyboard' })).toHaveTextContent('F or J');
  });

  it("resumes on the player's pause key, not on the default one it replaced", () => {
    const run: Run = {
      heroId: 'male',
      mode: 'day',
      seed: 3,
      speed: 1,
      difficulty: 'normal',
      daily: null,
    };
    render(
      <App
        store={createAppStore({ name: 'paused', assets, run, time: run.mode, reason: 'player' })}
        settings={createSettingsStore({
          ...DEFAULT_SETTINGS,
          keyBindings: { ...DEFAULT_SETTINGS.keyBindings, pause: ['KeyQ', 'KeyE'] },
        })}
      />,
    );

    fireEvent.keyDown(document, { key: 'p', code: 'KeyP' });
    expect(screen.getByRole('dialog', { name: 'Paused' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'q', code: 'KeyQ' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("moves the theme of #75 into the settings and uses the run's time of day while a run is on screen", async () => {
    localStorage.setItem('buzzkill.theme', 'night');
    render(<App />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'night');
    expect(localStorage.getItem('buzzkill.theme')).toBeNull();
    expect(JSON.parse(localStorage.getItem('buzzkill.settings') ?? '{}')).toMatchObject({
      version: 1,
      theme: 'night',
    });

    await startRun();
    expect(document.documentElement).toHaveAttribute('data-theme', 'day');

    click('Lose');
    expect(document.documentElement).toHaveAttribute('data-theme', 'day');

    click('Back to menu');
    expect(document.documentElement).toHaveAttribute('data-theme', 'night');
  });

  it('takes the difficulty of the settings for the help and the next run', async () => {
    render(<App />);
    click('Help');
    expect(screen.getByText(/5 hits and the run is over.$/)).toBeInTheDocument();
    click('Back');

    click('Settings');
    fireEvent.click(screen.getByRole('tab', { name: 'Gameplay' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Hard' }));
    click('Back');
    click('Help');
    expect(screen.getByText(/3 hits and the run is over.$/)).toBeInTheDocument();
    click('Back');
    await startRun();

    expect(screen.getByText('Difficulty hard')).toBeInTheDocument();
  });

  it('holds the run between levels, says that night falls, and goes on at night', async () => {
    render(<App />);
    await startRun();
    expect(document.documentElement).toHaveAttribute('data-theme', 'day');

    click('Clear level 3');
    const dialog = screen.getByRole('dialog', { name: 'Level 3 cleared' });
    expect(dialog).toHaveAccessibleDescription('Score: 120. Night falls over the city.');
    expect(screen.getByText(/between levels/)).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('data-theme', 'day');

    click('Next level');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/between levels/)).not.toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('data-theme', 'night');
  });

  it('renders the state of the stores it is given, the game view once its code is in place', async () => {
    const run: Run = {
      heroId: 'female',
      mode: 'night',
      seed: 3,
      speed: 1,
      difficulty: 'normal',
      daily: null,
    };
    render(
      <App
        store={createAppStore({ name: 'paused', assets, run, time: run.mode, reason: 'player' })}
        settings={createSettingsStore({ ...DEFAULT_SETTINGS, muted: true })}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Paused' })).toBeInTheDocument();
    expect(setVolume).toHaveBeenCalledWith('effects', 0);
    expect(await screen.findByText('Game view: female night seed 3, held')).toBeInTheDocument();
  });

  it('shows the error screen when a run fails, and Restart or Escape returns to the menu', async () => {
    // As in main.tsx: the boundary reports what it catches.
    const { container } = render(<App />, { onCaughtError: () => undefined });
    await startRun();

    click('Break the run');

    expect(heading('Something went wrong')).toBeInTheDocument();
    expect(alertSaying('The run stopped on an error')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Restart' })).toHaveFocus();
    expect(screen.queryByRole('main', { name: 'Game' })).not.toBeInTheDocument();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      new Error('The game view broke'),
      expect.objectContaining({ source: 'game' }),
    );
    expect(await axe(container)).toHaveNoViolations();

    click('Restart');
    expect(heading('Buzzkill')).toBeInTheDocument();

    // A run that fails while paused takes its dialog with it.
    await startRun();
    click('Game pauses itself');
    click('Break the run');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(heading('Buzzkill')).toBeInTheDocument();
    vi.mocked(reportError).mockClear();
  });

  it('keeps the live regions on every screen, applies the motion setting and paces the next run', async () => {
    render(<App />);
    expect(screen.getAllByRole('log')).toHaveLength(2);
    expect(document.documentElement).not.toHaveAttribute('data-motion');

    click('Settings');
    fireEvent.click(screen.getByRole('tab', { name: 'Display' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Reduced' }));
    expect(document.documentElement).toHaveAttribute('data-motion', 'reduced');
    expect(screen.getAllByRole('log')).toHaveLength(2);

    fireEvent.click(screen.getByRole('tab', { name: 'Gameplay' }));
    fireEvent.click(screen.getByRole('radio', { name: '50%' }));
    click('Back');
    await startRun();

    expect(screen.getByText('Speed 0.5')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('buzzkill.settings') ?? '{}')).toMatchObject({
      motion: 'reduced',
      gameSpeed: 0.5,
    });
  });

  it('lets a gamepad leave the error screen of a failed run with B', () => {
    const { tap } = installGamepad();
    render(<App store={createAppStore({ name: 'failed' })} />);
    expect(heading('Something went wrong')).toBeInTheDocument();

    tap(1);

    expect(heading('Buzzkill')).toBeInTheDocument();
  });

  it('lets a gamepad move focus in the menu, select with A and go back with B', () => {
    const { tap } = installGamepad();
    render(<App />);

    tap(13);
    expect(screen.getByRole('button', { name: 'Play' })).toHaveFocus();
    tap(13);
    expect(screen.getByRole('button', { name: 'Daily challenge' })).toHaveFocus();
    tap(12);
    expect(screen.getByRole('button', { name: 'Play' })).toHaveFocus();
    // Focus on Play preloads the game, from the pad as from the keyboard.
    expect(importGameChunk).toHaveBeenCalledOnce();

    tap(0);
    expect(heading('Choose your hero')).toBeInTheDocument();

    tap(1);
    expect(heading('Buzzkill')).toBeInTheDocument();
  });
});
