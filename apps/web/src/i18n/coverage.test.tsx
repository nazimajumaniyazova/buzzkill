import { DEFAULT_KEY_BINDINGS, type Game, type GameHud as Hud, noProgress } from '@buzzkill/game';
import { ToastProvider } from '@buzzkill/ui';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { JSX, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AchievementsScreen } from '../AchievementsScreen';
import type { GitHubReturn } from '../backend/player';
import { createUploadNews } from '../backend/upload-notices';
import { BoardsScreen } from '../boards/BoardsScreen';
import { KEY_SYMBOLS } from '../controls';
import { EarnedToasts } from '../EarnedToasts';
import { ErrorScreen } from '../ErrorScreen';
import { GameHud } from '../GameHud';
import { GameView } from '../GameView';
import { HelpScreen } from '../HelpScreen';
import { HeroSelectScreen } from '../HeroSelectScreen';
import { LoadingScreen } from '../LoadingScreen';
import { MenuScreen } from '../MenuScreen';
import { NicknameDialog } from '../NicknameDialog';
import { PauseDialog } from '../PauseDialog';
import { RunOverDialog } from '../RunOverDialog';
import { SettingsScreen } from '../SettingsScreen';
import { noAchievements } from '../state/achievements/progress';
import { createAchievementsStore } from '../state/achievements/store';
import type { GameLoad } from '../state/game-loader';
import type { GameAssets } from '../state/machine';
import { DEFAULT_SETTINGS } from '../state/settings/schema';
import { StoredReplayScreen } from '../StoredReplayScreen';
import { UploadToasts } from '../UploadToasts';
import { en, type Messages } from './en';
import { createI18n, I18nProvider, LANGUAGE_NAMES } from './i18n';

/**
 * A pseudo-language: English with every string of the dictionary, and every result of its
 * messages, marked as ⟦…⟧. A text on screen that keeps a letter outside the marks did not come
 * from the dictionary. Marks nest when a message takes another message ("⟦⟦Shoot⟧ now uses…⟧").
 */
function mark(value: unknown): unknown {
  if (typeof value === 'string') {
    return `⟦${value}⟧`;
  }
  if (typeof value === 'function') {
    const message = value as (...args: readonly unknown[]) => string;
    return (...args: readonly unknown[]) => `⟦${message(...args)}⟧`;
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, mark(inner)]));
  }
  return value;
}

const marked = createI18n('en', (format) => mark(en(format)) as Messages);

/**
 * Text that is not the dictionary's on purpose: each language's own name, the symbols printed on
 * key caps, and a single character, which is a key's own label ("W", "1").
 */
const OWN_TEXT = new Set<string>([
  ...Object.values(LANGUAGE_NAMES),
  ...Object.values(KEY_SYMBOLS).filter((symbol) => symbol !== undefined),
]);

/** The attributes that assistive technology reads out. */
const READ_ATTRIBUTES = ['aria-label', 'aria-valuetext', 'alt', 'placeholder', 'title'];

/** What is left of a text once every marked part is taken out, innermost first. */
function unmarked(text: string): string {
  let rest = text;
  for (;;) {
    const next = rest.replace(/⟦[^⟦⟧]*⟧/gu, '');
    if (next === rest) {
      return rest.trim();
    }
    rest = next;
  }
}

/** Every text and read-out attribute on the page with a letter outside the dictionary. */
function foreignText(): string[] {
  const found: string[] = [];
  const check = (text: string): void => {
    const rest = unmarked(text);
    if (/\p{L}/u.test(rest) && !/^.$/u.test(rest) && !OWN_TEXT.has(rest)) {
      found.push(rest);
    }
  };
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  );
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Element) {
      for (const name of READ_ATTRIBUTES) {
        check(node.getAttribute(name) ?? '');
      }
    } else {
      check(node.nodeValue ?? '');
    }
  }
  return found;
}

function renderMarked(ui: ReactNode) {
  return render(<I18nProvider i18n={marked}>{ui}</I18nProvider>);
}

/** A game whose HUD never changes: enough for the HUD to render. */
function createStillGame(): Game {
  const hud: Hud = {
    score: 1234,
    lives: 3,
    ammo: 20,
    level: 1,
    mode: 'day',
    status: 'playing',
    paused: false,
    shield: 4,
    rapidFire: 3,
    bossHealth: 40,
    bossMaxHealth: 60,
    bossEnraged: false,
  };
  return {
    start: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    dispose: vi.fn(),
    subscribe: () => () => undefined,
    nextLevel: vi.fn(),
    getHud: () => hud,
    replay: vi.fn(),
    result: vi.fn(),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('every text on screen comes from the dictionary', () => {
  it('catches a text that does not', () => {
    function HardCoded(): JSX.Element {
      return <p aria-label="Status">Hard-coded</p>;
    }
    renderMarked(<HardCoded />);

    expect(foreignText()).toEqual(['Status', 'Hard-coded']);
  });

  it('in the loading screen, loading and after either failure', () => {
    const loading = (load: GameLoad) => (
      <I18nProvider i18n={marked}>
        <LoadingScreen load={load} onRetry={vi.fn()} onReload={vi.fn()} onBack={vi.fn()} />
      </I18nProvider>
    );
    const view = render(loading({ status: 'loading', fraction: 0.5 }));
    expect(foreignText()).toEqual([]);

    view.rerender(
      loading({
        status: 'assetsFailed',
        failures: [
          { id: 'shot', kind: 'audio', url: '/a/shot.wav', reason: 'decode', message: 'Bad' },
          { id: 'bat', kind: 'image', url: '/a/bat.png', reason: 'network', message: 'Lost' },
        ],
      }),
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(foreignText()).toEqual([]);

    view.rerender(loading({ status: 'codeFailed' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(foreignText()).toEqual([]);
  });

  it('in the achievements, earned and not, and the toast of one earned', () => {
    const store = createAchievementsStore(noAchievements());
    renderMarked(
      <ToastProvider label={marked.t.common.notifications}>
        <AchievementsScreen progress={{ ...noProgress(), firstSwat: 1 }} onBack={vi.fn()} />
        <EarnedToasts store={store} />
      </ToastProvider>,
    );
    act(() => {
      store.send({
        type: 'counted',
        progress: noProgress(),
        earned: ['regicide'],
        at: '2026-11-23T10:00:00.000Z',
      });
    });

    expect(screen.getAllByText(/Achievement unlocked/)).not.toHaveLength(0);
    expect(foreignText()).toEqual([]);
  });

  it('in the toasts of the runs sent', () => {
    const news = createUploadNews();
    renderMarked(
      <ToastProvider label={marked.t.common.notifications}>
        <UploadToasts news={news} />
      </ToastProvider>,
    );
    act(() => {
      news.report({ stored: ['run-1', 'run-2'], refused: 3, left: 1 }, 'finished');
      news.report({ stored: ['run-3'], refused: 1, left: 0 }, 'waiting');
    });

    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(foreignText()).toEqual([]);
  });

  it('in the menu, before and after a daily run of the day', () => {
    const menu = (dailyBest: number | null) => (
      <MenuScreen
        onPlay={vi.fn()}
        onPreload={vi.fn()}
        onDaily={vi.fn()}
        dailyBest={dailyBest}
        onSettings={vi.fn()}
        onAchievements={vi.fn()}
        onHelp={vi.fn()}
      />
    );
    const view = renderMarked(menu(null));
    expect(foreignText()).toEqual([]);

    view.rerender(<I18nProvider i18n={marked}>{menu(1234)}</I18nProvider>);
    expect(foreignText()).toEqual([]);
  });

  it('in the hero select of the daily run', () => {
    renderMarked(
      <HeroSelectScreen
        daily="2026-11-17"
        progress={noProgress()}
        onStart={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    expect(foreignText()).toEqual([]);
  });

  it('in the hero select', () => {
    renderMarked(<HeroSelectScreen progress={noProgress()} onStart={vi.fn()} onBack={vi.fn()} />);

    expect(foreignText()).toEqual([]);
  });

  it('in the help', () => {
    renderMarked(<HelpScreen lives={5} keyBindings={DEFAULT_KEY_BINDINGS} onBack={vi.fn()} />);

    expect(foreignText()).toEqual([]);
  });

  it('in every tab of the settings, the vibration included', () => {
    renderMarked(
      <SettingsScreen settings={DEFAULT_SETTINGS} onChange={vi.fn()} onBack={vi.fn()} canVibrate />,
    );

    for (const tab of screen.getAllByRole('tab')) {
      fireEvent.click(tab);
      expect(foreignText()).toEqual([]);
    }
  });

  it('in every message of the key editor', () => {
    renderMarked(
      <SettingsScreen settings={DEFAULT_SETTINGS} onChange={vi.fn()} onBack={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('tab', { name: '⟦Controls⟧' }));
    const [first, second] = screen.getAllByRole('button', { name: /^⟦⟦Move up⟧/ });
    const press = (code: string): void => {
      fireEvent.keyDown(window, { code });
    };

    fireEvent.click(first as HTMLElement);
    expect(foreignText()).toEqual([]);
    // J belongs to Shoot, so the message names the action that lost it too.
    press('KeyJ');
    expect(screen.getByRole('status')).toHaveTextContent(
      /^⟦⟦Move up⟧ now uses J\.⟧ ⟦J was taken from ⟦Shoot⟧, which now uses ⟦Arrow up⟧\.⟧$/,
    );
    expect(foreignText()).toEqual([]);
    fireEvent.click(second as HTMLElement);
    press('Escape');
    expect(foreignText()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: '⟦Reset keys⟧' }));
    expect(foreignText()).toEqual([]);
  });

  it('in the boards, with a board, the player in it and a slower record', async () => {
    renderMarked(
      <BoardsScreen
        source={{
          board: () =>
            Promise.resolve([
              { id: 'a', userId: 'me', nickname: null, score: 900, level: 3, createdAt: '' },
              { id: 'b', userId: 'other', nickname: null, score: 800, level: 2, createdAt: '' },
            ]),
          personalBest: () =>
            Promise.resolve({
              userId: 'me',
              best: { id: 'a', userId: 'me', score: 950, level: 3, createdAt: '', speed: 75 },
            }),
          profile: () =>
            Promise.resolve({ userId: 'me', nickname: null, gitHub: { linked: false } }),
          gitHubUrl: vi.fn(),
          finishGitHub: vi.fn(),
          saveNickname: vi.fn(),
        }}
        today="2026-11-24"
        difficulty="normal"
        waiting={[
          { board: { mode: 'classic', difficulty: 'normal' }, score: 990, level: 4, speed: 1 },
        ]}
        onWatch={vi.fn()}
        onBack={vi.fn()}
      />,
    );
    await screen.findByRole('table');
    await screen.findByText('⟦Your run, waiting to be sent⟧');
    await screen.findByText(/950/);
    await screen.findByRole('button', { name: '⟦Pick a nickname⟧' });

    expect(foreignText()).toEqual([]);
  });

  it('in the wait for a stored replay, and each reason it cannot be watched (#219)', () => {
    const view = renderMarked(
      <StoredReplayScreen problem={null} onRetry={vi.fn()} onBack={vi.fn()} />,
    );
    expect(foreignText()).toEqual([]);

    for (const problem of ['not-found', 'offline', 'unreadable', 'other-version'] as const) {
      view.rerender(
        <I18nProvider i18n={marked}>
          <StoredReplayScreen problem={problem} onRetry={vi.fn()} onBack={vi.fn()} />
        </I18nProvider>,
      );
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(foreignText()).toEqual([]);
    }
  });

  it('in the link to GitHub, and each way back from it (#217)', async () => {
    const source = {
      board: () => Promise.resolve([]),
      personalBest: () => Promise.resolve({ userId: null, best: null }),
      profile: () => Promise.resolve(null),
      saveNickname: vi.fn(),
      gitHubUrl: vi.fn(),
      finishGitHub: vi.fn(),
    };
    const screenWith = (gitHubReturn: GitHubReturn | null) => (
      <I18nProvider i18n={marked}>
        <BoardsScreen
          source={source}
          today="2026-11-24"
          difficulty="normal"
          gitHubReturn={gitHubReturn}
          onBack={vi.fn()}
        />
      </I18nProvider>
    );
    const view = render(screenWith(null));
    await screen.findByRole('button', { name: '⟦Sign in with GitHub⟧' });
    expect(foreignText()).toEqual([]);

    for (const outcome of ['pending', 'done', 'taken', 'failed'] as const) {
      for (const mode of ['link', 'sign-in'] as const) {
        view.rerender(screenWith({ mode, outcome }));
        expect(foreignText()).toEqual([]);
      }
    }
  });

  it('in the pause dialog', () => {
    renderMarked(<PauseDialog onResume={vi.fn()} onQuit={vi.fn()} />);

    expect(foreignText()).toEqual([]);
  });

  it('in the nickname dialog, with an error', () => {
    renderMarked(<NicknameDialog nickname={null} onSave={vi.fn()} onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'B' } });
    fireEvent.submit(screen.getByRole('textbox'));

    expect(screen.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
    expect(foreignText()).toEqual([]);
  });

  it('in the dialog at the end of a run', () => {
    renderMarked(
      <RunOverDialog
        title={marked.t.runOver.titles.gameOver}
        result={{ score: 1234, level: 1, ticks: 10, livesLeft: 0, status: 'lost', hash: '0' }}
        onPlayAgain={vi.fn()}
        onWatch={vi.fn()}
        onQuit={vi.fn()}
      />,
    );

    expect(foreignText()).toEqual([]);
  });

  it('in the HUD', () => {
    renderMarked(<GameHud maxLives={5} game={createStillGame()} />);

    expect(foreignText()).toEqual([]);
  });

  it('in the error screens of the shell and of a run', () => {
    const view = renderMarked(<ErrorScreen area="shell" onRestart={vi.fn()} />);
    expect(foreignText()).toEqual([]);

    view.rerender(
      <I18nProvider i18n={marked}>
        <ErrorScreen area="game" onRestart={vi.fn()} />
      </I18nProvider>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(foreignText()).toEqual([]);
  });

  it('in the game view of a browser without canvas', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    renderMarked(
      <GameView
        run={{ heroId: 'male', mode: 'day', seed: 1, speed: 1, difficulty: 'normal', daily: null }}
        assets={{} as GameAssets}
        paused={false}
        keyBindings={DEFAULT_KEY_BINDINGS}
        reducedMotion={false}
        particles
        screenShake
        hitFlash
        squashStretch
        hitStop
        vibration
        achievements={noProgress()}
        onAchievements={vi.fn()}
        betweenLevels={false}
        onEvent={vi.fn()}
      />,
    );
    act(() => undefined);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(foreignText()).toEqual([]);
  });
});
