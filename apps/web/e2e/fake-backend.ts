import { gzipSync } from 'node:zlib';

import { parseReplay, serializeReplay, simulate } from '@buzzkill/game';
import type { Page, Request, Route } from '@playwright/test';

/**
 * Where the end-to-end build with a backend looks for it (#329): the address of the local stack,
 * on which nothing listens in the tests. Every request to it is answered by `FakeBackend`.
 */
export const FAKE_BACKEND_URL = 'http://127.0.0.1:54321';

/** What the submit-run function was sent: the request's text, as the browser wrote it. */
export interface Submission {
  readonly token: string | null;
  readonly body: string;
}

/** A row of the `runs` table, as much of it as the web app reads. */
interface RunRow {
  readonly id: string;
  readonly user_id: string;
  readonly mode: string;
  readonly difficulty: string;
  readonly daily_date: string | null;
  readonly speed: number;
  readonly score: number;
  readonly level: number;
  readonly created_at: string;
  readonly game_version: string;
  /** The replay, gzipped, as PostgREST gives a `bytea`: `\x` and hex. */
  readonly replay: string;
}

type Row = Readonly<Record<string, unknown>>;

const PLAYER_ID = '22222222-2222-4222-8222-222222222222';

/** A JWT the client can read; the fake checks only that a request carries it. */
function accessToken(): string {
  const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return [
    part({ alg: 'HS256', typ: 'JWT' }),
    part({
      sub: PLAYER_ID,
      role: 'authenticated',
      aud: 'authenticated',
      is_anonymous: true,
      iat: now,
      exp: now + 3600,
    }),
    'fake-signature',
  ].join('.');
}

/** The session of the anonymous player, as GoTrue answers a sign-in. */
function session(): Row {
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: accessToken(),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: 'fake-refresh-token',
    user: {
      id: PLAYER_ID,
      aud: 'authenticated',
      role: 'authenticated',
      is_anonymous: true,
      app_metadata: {},
      user_metadata: {},
      identities: [],
      created_at: new Date().toISOString(),
    },
  };
}

/** The rows of `rows` that PostgREST's query in `search` keeps, in its order and up to its limit. */
function query(rows: readonly Row[], search: URLSearchParams): Row[] {
  let kept = rows.filter((row) =>
    [...search].every(([column, condition]) => {
      if (['select', 'order', 'limit'].includes(column)) {
        return true;
      }
      if (!condition.startsWith('eq.')) {
        throw new Error(`the fake backend reads only eq. filters, not ${column}=${condition}`);
      }
      return String(row[column]) === condition.slice('eq.'.length);
    }),
  );
  for (const order of (search.get('order') ?? '').split(',').filter(Boolean).reverse()) {
    const [column = '', direction] = order.split('.');
    const sign = direction === 'desc' ? -1 : 1;
    kept = kept.toSorted((a, b) => (String(a[column]) < String(b[column]) ? -sign : sign));
    if (kept.every((row) => typeof row[column] === 'number')) {
      kept = kept.toSorted((a, b) => sign * (Number(a[column]) - Number(b[column])));
    }
  }
  const limit = search.get('limit');
  kept = limit === null ? kept : kept.slice(0, Number(limit));
  const select = search.get('select');
  return select === null || select === '*'
    ? kept
    : kept.map((row) =>
        Object.fromEntries(select.split(',').map((column) => [column, row[column]])),
      );
}

/**
 * Supabase as far as a run's way needs it (#329), in the page's network: an anonymous sign-in,
 * the submit-run function, which plays the replay again as the server does and stores the run,
 * the `best_runs` view, the `runs` and `profiles` tables and the achievements' function. Its
 * tables start empty; what the app sent is kept for the test to read.
 */
export class FakeBackend {
  readonly submissions: Submission[] = [];
  readonly runs: RunRow[] = [];
  readonly profiles = new Map<string, string>();

  /** Answers every request of `page` to the backend from now on. */
  async attach(page: Page): Promise<void> {
    await page.route(`${FAKE_BACKEND_URL}/**`, (route) => this.answer(route));
  }

  /** The `best_runs` view: each player's best run at full speed, with the nickname. */
  private bestRuns(): Row[] {
    const best = new Map<string, RunRow>();
    for (const run of this.runs) {
      const key = [run.user_id, run.mode, run.difficulty, run.daily_date].join('|');
      const kept = best.get(key);
      if (run.speed === 100 && (kept === undefined || run.score > kept.score)) {
        best.set(key, run);
      }
    }
    return [...best.values()].map((run) => ({
      ...run,
      nickname: this.profiles.get(run.user_id) ?? null,
    }));
  }

  /** Plays the submitted replay again and stores the run when it reaches what the client claims. */
  private submit(request: Request): { status: number; body: Row } {
    const body = request.postData() ?? '';
    this.submissions.push({ token: request.headers()['authorization'] ?? null, body });
    // The app's own submission, whose replay `parseReplay` checks below; the fake trusts the rest.
    const submission = JSON.parse(body) as {
      replay: unknown;
      claimed: { score: number; level: number; ticks: number; hash: string };
      speed: number;
    };
    const parsed = parseReplay(submission.replay);
    if (!parsed.ok) {
      return { status: 400, body: { reason: 'invalid' } };
    }
    const result = simulate(parsed.replay, { maxTicks: 1_000_000 });
    const { claimed } = submission;
    if (
      result.score !== claimed.score ||
      result.level !== claimed.level ||
      result.ticks !== claimed.ticks ||
      result.hash !== claimed.hash
    ) {
      return { status: 422, body: { reason: 'mismatch' } };
    }
    const { replay } = parsed;
    const id = `33333333-3333-4333-8333-${String(this.runs.length + 1).padStart(12, '0')}`;
    this.runs.push({
      id,
      user_id: PLAYER_ID,
      mode: replay.daily === null ? 'classic' : 'daily',
      difficulty: replay.difficulty,
      daily_date: replay.daily,
      speed: Math.round(submission.speed * 100),
      score: result.score,
      level: result.level,
      created_at: new Date().toISOString(),
      game_version: replay.gameVersion,
      replay: `\\x${gzipSync(serializeReplay(replay)).toString('hex')}`,
    });
    return { status: 201, body: { id } };
  }

  /** Updates or inserts the player's profile; answers as PostgREST does. */
  private profile(request: Request, search: URLSearchParams): { status: number; body: unknown } {
    const id = (search.get('id') ?? '').replace(/^eq\./, '') || PLAYER_ID;
    // The app's own update of the profile, read only to keep the nickname.
    const { nickname } = request.postDataJSON() as { nickname: string; id?: string };
    if (request.method() === 'PATCH') {
      if (!this.profiles.has(id)) {
        return { status: 200, body: [] };
      }
      this.profiles.set(id, nickname);
      return { status: 200, body: [{ id }] };
    }
    this.profiles.set(id, nickname);
    return { status: 201, body: null };
  }

  private async answer(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const headers = {
      'access-control-allow-origin': request.headers()['origin'] ?? '*',
      'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
      'access-control-allow-headers':
        request.headers()['access-control-request-headers'] ?? 'authorization, apikey',
      'access-control-expose-headers': 'content-range',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    const reply = (status: number, body: unknown): Promise<void> =>
      route.fulfill({ status, headers, json: body });
    const { pathname, searchParams } = url;

    if (pathname === '/auth/v1/signup' || pathname === '/auth/v1/token') {
      await reply(200, session());
    } else if (pathname === '/auth/v1/user') {
      await reply(200, session()['user']);
    } else if (pathname === '/functions/v1/submit-run') {
      const { status, body } = this.submit(request);
      await reply(status, body);
    } else if (pathname === '/rest/v1/best_runs') {
      await reply(200, query(this.bestRuns(), searchParams));
    } else if (pathname === '/rest/v1/runs') {
      await reply(
        200,
        query(
          this.runs.map((run) => ({ ...run })),
          searchParams,
        ),
      );
    } else if (pathname === '/rest/v1/profiles' && request.method() === 'GET') {
      const rows = [...this.profiles].map(([id, nickname]) => ({ id, nickname }));
      await reply(200, query(rows, searchParams));
    } else if (pathname === '/rest/v1/profiles') {
      const { status, body } = this.profile(request, searchParams);
      await reply(status, body);
    } else if (pathname === '/rest/v1/rpc/merge_achievements') {
      await reply(200, []);
    } else {
      await reply(404, { message: `the fake backend has no ${request.method()} ${pathname}` });
    }
  }
}
