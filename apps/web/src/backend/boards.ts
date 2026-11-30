import type { Difficulty } from '@buzzkill/game';
import type { SupabaseClient } from '@supabase/supabase-js';
import * as z from 'zod/mini';

import type { Backend } from './client';
import type { Database } from './database.gen';
import type { NicknameSaved } from './nickname';
import type { Player } from './player';
import { fetchNickname, saveNickname } from './profile';

/** How many runs a board shows. */
export const BOARD_SIZE = 10;

/** A board (#220): the runs of a difficulty, or of one day of the daily challenge (#165). */
export type Board =
  | { readonly mode: 'classic'; readonly difficulty: Difficulty }
  | { readonly mode: 'daily'; readonly day: string };

/** A run on a board, as the backend sent it. The nickname is untrusted text (#217). */
export interface BoardRow {
  /** The run's id, which fetches its replay (#219). */
  readonly id: string;
  readonly userId: string;
  /** `null` for a player who has not picked one yet. */
  readonly nickname: string | null;
  readonly score: number;
  readonly level: number;
  readonly createdAt: string;
}

/** The player's own best run of a board, at any speed (ADR-0014), with the speed in percent. */
export interface PersonalBest extends Omit<BoardRow, 'nickname'> {
  readonly speed: number;
}

type Client = SupabaseClient<Database>;

const RUN = z.object({
  id: z.string(),
  user_id: z.string(),
  score: z.number(),
  level: z.number(),
  created_at: z.string(),
});
const BOARD_ROW = z.extend(RUN, { nickname: z.nullable(z.string()) });
const PERSONAL_ROW = z.extend(RUN, { speed: z.number() });

/**
 * The rows that read as runs. A row the client cannot read is left out rather than failing the
 * whole board: the backend may be newer than this build.
 */
function readable<T>(rows: readonly unknown[] | null, schema: z.ZodMiniType<T>): T[] {
  const read: T[] = [];
  for (const row of rows ?? []) {
    const parsed = schema.safeParse(row);
    if (parsed.success) {
      read.push(parsed.data);
    }
  }
  return read;
}

/**
 * The top of `board` (#220): each player's best run at 100 %, by score, the earlier run first on
 * a tie, from the `best_runs` view. An answer with an error throws, so that the query shows the
 * board as offline.
 */
export async function fetchBoard(client: Client, board: Board): Promise<BoardRow[]> {
  const query = client
    .from('best_runs')
    .select('id,user_id,nickname,score,level,created_at')
    .eq('mode', board.mode);
  const { data, error } = await (
    board.mode === 'classic'
      ? query.eq('difficulty', board.difficulty)
      : query.eq('daily_date', board.day)
  )
    .order('score', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(BOARD_SIZE)
    // postgrest-js tries a 503 or a failed request again three times, for up to 7 s; TanStack
    // Query has a policy of its own, and two of them would keep the board loading far too long.
    .retry(false);
  if (error !== null) {
    throw new Error(`the board could not be read: ${error.message}`);
  }
  return readable(data, BOARD_ROW).map((row) => ({
    id: row.id,
    userId: row.user_id,
    nickname: row.nickname,
    score: row.score,
    level: row.level,
    createdAt: row.created_at,
  }));
}

/**
 * The best run of `userId` on `board` at any speed, or `null` without one. A slower run never
 * enters a board, but it is the player's own record.
 */
export async function fetchPersonalBest(
  client: Client,
  userId: string,
  board: Board,
): Promise<PersonalBest | null> {
  const query = client
    .from('runs')
    .select('id,user_id,score,level,created_at,speed')
    .eq('user_id', userId)
    .eq('mode', board.mode);
  const { data, error } = await (
    board.mode === 'classic'
      ? query.eq('difficulty', board.difficulty)
      : query.eq('daily_date', board.day)
  )
    .order('score', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(1)
    .retry(false);
  if (error !== null) {
    throw new Error(`the personal record could not be read: ${error.message}`);
  }
  const [best] = readable(data, PERSONAL_ROW);
  return best === undefined
    ? null
    : {
        id: best.id,
        userId: best.user_id,
        score: best.score,
        level: best.level,
        createdAt: best.created_at,
        speed: best.speed,
      };
}

/** The player's own record of a board: whose it is, for their row on the board, and the run. */
interface PersonalRecord {
  /** The player of this browser, or `null` before a run of theirs was ever sent. */
  readonly userId: string | null;
  readonly best: PersonalBest | null;
}

/** The player of this browser, the nickname the boards show, and their link to GitHub (#217). */
interface PlayerProfile {
  readonly userId: string;
  readonly nickname: string | null;
  readonly gitHub: GitHubLink;
}

type GitHubLink = Extract<Awaited<ReturnType<Player['gitHub']>>, { ok: true }>['link'];

/** What the boards screen reads, as promises a query can wait for; a failure rejects. */
export interface BoardsSource {
  board(board: Board): Promise<BoardRow[]>;
  personalBest(board: Board): Promise<PersonalRecord>;
  /** The player's profile, or `null` before a run of theirs was ever sent. */
  profile(): Promise<PlayerProfile | null>;
  /** Saves the player's nickname; a browser without a player cannot. Never rejects. */
  saveNickname(nickname: string): Promise<NicknameSaved>;
  /** The address of GitHub's page to link the player or sign in, back at `redirectTo`. */
  gitHubUrl: Player['gitHubUrl'];
  /** The session for the code GitHub's way back brought. */
  finishGitHub: Player['finishGitHub'];
}

/**
 * The boards of `backend`. The record reads the session this browser already has and never starts
 * one: looking at the boards does not make anyone a player (#217). Without a session there is no
 * record and no profile, and nothing is asked of the backend for them; a nickname cannot be
 * picked either, since runs make a player and a nickname alone does not.
 */
export function boardsSourceOf(backend: Pick<Backend, 'client' | 'player'>): BoardsSource {
  return {
    board: async (board) => fetchBoard(await backend.client(), board),
    personalBest: async (board) => {
      const session = await backend.player.session();
      if (!session.ok) {
        if (session.problem === 'signed-out') {
          return { userId: null, best: null };
        }
        throw new Error(`the player could not be read: ${session.problem}`);
      }
      const best = await fetchPersonalBest(await backend.client(), session.userId, board);
      return { userId: session.userId, best };
    },
    profile: async () => {
      const player = await backend.player.gitHub();
      if (!player.ok) {
        if (player.problem === 'signed-out') {
          return null;
        }
        throw new Error(`the player could not be read: ${player.problem}`);
      }
      const nickname = await fetchNickname(await backend.client(), player.userId);
      return { userId: player.userId, nickname, gitHub: player.link };
    },
    gitHubUrl: (mode, redirectTo) => backend.player.gitHubUrl(mode, redirectTo),
    finishGitHub: (code) => backend.player.finishGitHub(code),
    saveNickname: async (nickname) => {
      try {
        const session = await backend.player.session();
        if (!session.ok) {
          return { ok: false, problem: session.problem === 'offline' ? 'offline' : 'unavailable' };
        }
        return await saveNickname(await backend.client(), session.userId, nickname);
      } catch {
        return { ok: false, problem: 'offline' };
      }
    },
  };
}
