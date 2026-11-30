import type { Difficulty } from '@buzzkill/game';
import { Button, Stack, type TabItem, Tabs } from '@buzzkill/ui';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { type JSX, useId, useState } from 'react';

import { type Board, BOARD_SIZE, type BoardRow, type BoardsSource } from '../backend/boards';
import type { GitHubMode, GitHubReturn } from '../backend/player';
import { rowsWithWaiting, sameBoard, type WaitingRun } from '../backend/waiting-runs';
import { noonOf } from '../i18n/format';
import { useI18n } from '../i18n/i18n';
import { NicknameDialog } from '../NicknameDialog';

const DIFFICULTIES = ['easy', 'normal', 'hard'] as const satisfies readonly Difficulty[];

type BoardTab = Difficulty | 'today';

const NONE_WAITING: readonly WaitingRun[] = [];

const leaveFor = (url: string): void => {
  window.location.assign(url);
};

export interface BoardsScreenProps {
  /** Where the boards come from: the backend, or a fake in a test. */
  readonly source: BoardsSource;
  /** The UTC date of today's daily challenge (#165). */
  readonly today: string;
  /** The difficulty of the player's settings, whose board opens first. */
  readonly difficulty: Difficulty;
  /** The player's runs still in the queue (#220), shown where the server will rank them. */
  readonly waiting?: readonly WaitingRun[];
  /** Opens the replay of a run (#219); without it, the boards offer none. */
  readonly onWatch?: (runId: string) => void;
  /** What came of the way back from GitHub, when the page opened from it (#217). */
  readonly gitHubReturn?: GitHubReturn | null;
  /** Leaves for GitHub's page; a test watches it instead. */
  readonly goTo?: (url: string) => void;
  readonly onBack: () => void;
  /** The cache of the boards; the screen makes its own when none is given. */
  readonly queryClient?: QueryClient;
}

/**
 * The cache of the boards (#220). A board stays fresh for a minute, so moving between the tabs
 * does not ask again. Offline, a query fails instead of waiting for the network, so the board
 * says it is offline; it tries twice more first, since a paused free project takes a moment to
 * wake (ADR-0007).
 */
function createBoardsQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        retry: 2,
        networkMode: 'always',
        refetchOnWindowFocus: false,
      },
    },
  });
}

const boardOf = (tab: BoardTab, today: string): Board =>
  tab === 'today' ? { mode: 'daily', day: today } : { mode: 'classic', difficulty: tab };

const keyOf = (board: Board): readonly string[] =>
  board.mode === 'daily' ? ['daily', board.day] : ['classic', board.difficulty];

interface BoardPanelProps {
  readonly source: BoardsSource;
  readonly board: Board;
  readonly caption: string;
  readonly waiting: readonly WaitingRun[];
  readonly onWatch: ((runId: string) => void) | undefined;
}

/** One board: its table of the top runs, and the player's own record under it. */
function BoardPanel({ source, board, caption, waiting, onWatch }: BoardPanelProps): JSX.Element {
  const { t, format } = useI18n();
  const runs = useQuery({
    queryKey: ['board', ...keyOf(board)],
    queryFn: () => source.board(board),
  });
  const record = useQuery({
    queryKey: ['personal-best', ...keyOf(board)],
    queryFn: () => source.personalBest(board),
  });
  const me = record.data?.userId ?? null;

  const playerName = (row: BoardRow): string => {
    // The nickname is untrusted text (#217): JSX writes it as text, never as markup.
    const name = row.nickname ?? t.boards.noNickname;
    return row.userId === me ? t.boards.you(name) : name;
  };

  let table: JSX.Element;
  if (runs.isPending) {
    table = <p role="status">{t.boards.loading}</p>;
  } else if (runs.isError) {
    table = (
      <Stack gap="md" align="center">
        <p>{t.boards.offline}</p>
        <Button
          variant="secondary"
          onClick={() => {
            void runs.refetch();
            void record.refetch();
          }}
        >
          {t.boards.retry}
        </Button>
      </Stack>
    );
  } else if (runs.data.length === 0 && !waiting.some((run) => sameBoard(run.board, board))) {
    table = <p>{t.boards.empty}</p>;
  } else {
    const shown = rowsWithWaiting(runs.data, waiting, board, me);
    table = (
      <table className="board">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.boards.columns.place}</th>
            <th scope="col">{t.boards.columns.player}</th>
            <th scope="col">{t.boards.columns.score}</th>
            <th scope="col">{t.boards.columns.level}</th>
            {onWatch !== undefined && <th scope="col">{t.boards.columns.replay}</th>}
          </tr>
        </thead>
        <tbody>
          {shown.map((item, index) =>
            item.waiting ? (
              // Not on the server yet, so it has no id, and no replay to watch.
              <tr key="waiting" data-mine>
                <td>{format.number(index + 1)}</td>
                <td>{t.boards.waitingRun}</td>
                <td>{format.number(item.score)}</td>
                <td>{format.number(item.level)}</td>
                {onWatch !== undefined && <td />}
              </tr>
            ) : (
              <tr key={item.row.id} data-mine={item.row.userId === me}>
                <td>{format.number(index + 1)}</td>
                <td>{playerName(item.row)}</td>
                <td>{format.number(item.row.score)}</td>
                <td>{format.number(item.row.level)}</td>
                {onWatch !== undefined && (
                  <td>
                    {/* The label names the player: a list of buttons all named Watch says nothing. */}
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={t.boards.watchRun(playerName(item.row))}
                      onClick={() => {
                        onWatch(item.row.id);
                      }}
                    >
                      {t.boards.watch}
                    </Button>
                  </td>
                )}
              </tr>
            ),
          )}
        </tbody>
      </table>
    );
  }

  let personal: JSX.Element | null = null;
  if (record.isSuccess) {
    const { best } = record.data;
    personal =
      best === null ? (
        <p>{t.boards.noRecord}</p>
      ) : (
        <p>
          {best.speed === 100
            ? t.boards.personalBest(best.score, best.level)
            : `${t.boards.personalBest(best.score, best.level)} ${t.boards.slower(best.speed / 100)}`}
        </p>
      );
  }

  return (
    <Stack gap="lg" align="center">
      {table}
      {personal}
    </Stack>
  );
}

/**
 * The player's nickname under the boards (#217), and the dialog that picks it. Only a player, who
 * has sent a run, has one to pick. A saved nickname makes the boards read again, so the player's
 * rows show it at once.
 */
interface PanelProps {
  readonly source: BoardsSource;
  /** The query of the profile, which changes when a way back from GitHub ends. */
  readonly profileKey: readonly string[];
}

function NicknamePanel({ source, profileKey }: PanelProps): JSX.Element | null {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [picking, setPicking] = useState(false);
  const profile = useQuery({ queryKey: profileKey, queryFn: () => source.profile() });

  if (!profile.isSuccess || profile.data === null) {
    return null;
  }
  const { nickname } = profile.data;
  return (
    <Stack gap="sm" align="center">
      <p>{nickname === null ? t.boards.noNicknameYet : t.boards.nicknameIs(nickname)}</p>
      <Button
        variant="secondary"
        onClick={() => {
          setPicking(true);
        }}
      >
        {nickname === null ? t.boards.pickNickname : t.boards.changeNickname}
      </Button>
      {picking && (
        <NicknameDialog
          nickname={nickname}
          onSave={async (picked) => {
            const saved = await source.saveNickname(picked);
            if (saved.ok) {
              await queryClient.invalidateQueries();
            }
            return saved;
          }}
          onClose={() => {
            setPicking(false);
          }}
        />
      )}
    </Stack>
  );
}

interface GitHubPanelProps extends PanelProps {
  readonly gitHubReturn: GitHubReturn | null;
  readonly goTo: (url: string) => void;
}

/**
 * The player's link to GitHub (#217). An anonymous player links it, and keeps their runs and
 * achievements, since the account stays the same; a browser without a player signs in with it, as
 * on a second device. GitHub's page is a page of its own: the backend sends the player back to the
 * game, which says here what came of it. A GitHub account that belongs to another player cannot be
 * linked, so the player is offered to sign in with it instead.
 */
function GitHubPanel({
  source,
  profileKey,
  gitHubReturn,
  goTo,
}: GitHubPanelProps): JSX.Element | null {
  const { t } = useI18n();
  const [going, setGoing] = useState(false);
  const [problem, setProblem] = useState<'offline' | 'unavailable' | null>(null);
  const profile = useQuery({ queryKey: profileKey, queryFn: () => source.profile() });

  const go = (mode: GitHubMode): void => {
    setGoing(true);
    setProblem(null);
    void source.gitHubUrl(mode, `${window.location.origin}/?github=${mode}`).then((result) => {
      if (result.ok) {
        goTo(result.url);
        return;
      }
      setProblem(result.problem);
      setGoing(false);
    });
  };

  const outcome = gitHubReturn?.outcome ?? null;
  let notice: JSX.Element | null = null;
  if (outcome === 'pending') {
    notice = <p role="status">{t.gitHub.pending}</p>;
  } else if (outcome === 'done') {
    notice = (
      <p role="status">
        {gitHubReturn?.mode === 'link' ? t.gitHub.linkedNow : t.gitHub.signedInNow}
      </p>
    );
  } else if (outcome === 'taken' || outcome === 'failed') {
    notice = <p role="alert">{outcome === 'taken' ? t.gitHub.taken : t.gitHub.failed}</p>;
  }

  // What came of the way back shows at once, while the profile is read again.
  if (!profile.isSuccess) {
    return notice;
  }
  const player = profile.data;
  let action: JSX.Element;
  if (player?.gitHub.linked === true) {
    action = <p>{t.gitHub.linked(player.gitHub.name)}</p>;
  } else {
    const mode: GitHubMode = player === null || outcome === 'taken' ? 'sign-in' : 'link';
    action = (
      <>
        {outcome !== 'taken' && <p>{mode === 'link' ? t.gitHub.linkWhy : t.gitHub.signInWhy}</p>}
        <Button
          variant="secondary"
          loading={going}
          onClick={() => {
            go(mode);
          }}
        >
          {mode === 'link' ? t.gitHub.link : t.gitHub.signIn}
        </Button>
      </>
    );
  }

  return (
    <Stack gap="sm" align="center">
      {notice}
      {action}
      {problem !== null && (
        <p role="alert">{problem === 'offline' ? t.gitHub.unreachable : t.gitHub.unavailable}</p>
      )}
    </Stack>
  );
}

/**
 * The `boards` panel of the menu (#220): the top runs of each difficulty and of today's daily
 * challenge, and the player's own record of each. It downloads as a chunk of its own, with
 * TanStack Query, when the player opens it; the menu never waits for it.
 */
export function BoardsScreen({
  source,
  today,
  difficulty,
  waiting = NONE_WAITING,
  onWatch,
  gitHubReturn = null,
  goTo = leaveFor,
  onBack,
  queryClient,
}: BoardsScreenProps): JSX.Element {
  const titleId = useId();
  const { t } = useI18n();
  const [client] = useState(() => queryClient ?? createBoardsQueryClient());
  // A way back from GitHub reads the profile again once its code is exchanged.
  const profileKey = ['profile', gitHubReturn?.outcome ?? 'none'];

  const panel = (tab: BoardTab, caption: string): TabItem<BoardTab> => ({
    value: tab,
    label: tab === 'today' ? t.boards.today : t.settings.difficulties[tab],
    panel: (
      <BoardPanel
        source={source}
        board={boardOf(tab, today)}
        caption={caption}
        waiting={waiting}
        onWatch={onWatch}
      />
    ),
  });

  return (
    <QueryClientProvider client={client}>
      <section className="screen" aria-labelledby={titleId}>
        <Stack gap="xl" align="center">
          <Stack gap="sm" align="center">
            <h1 id={titleId}>{t.boards.title}</h1>
            <p>{t.boards.intro}</p>
          </Stack>
          <Tabs
            label={t.boards.tabs}
            defaultValue={difficulty}
            items={[
              ...DIFFICULTIES.map((tab) =>
                panel(tab, t.boards.caption(BOARD_SIZE, t.settings.difficulties[tab])),
              ),
              panel('today', t.boards.dailyCaption(BOARD_SIZE, noonOf(today))),
            ]}
          />
          <NicknamePanel source={source} profileKey={profileKey} />
          <GitHubPanel
            source={source}
            profileKey={profileKey}
            gitHubReturn={gitHubReturn}
            goTo={goTo}
          />
          <Button variant="secondary" onClick={onBack}>
            {t.common.back}
          </Button>
        </Stack>
      </section>
    </QueryClientProvider>
  );
}
