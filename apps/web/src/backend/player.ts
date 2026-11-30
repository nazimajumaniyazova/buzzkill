/** An account of another service linked to the player, such as GitHub (#217). */
interface PlayerIdentity {
  readonly provider: string;
  readonly identity_data?: Readonly<Record<string, unknown>>;
}

/** A session of the backend's auth, as far as the game reads it. */
interface PlayerSession {
  readonly access_token: string;
  readonly user: {
    readonly id: string;
    readonly identities?: readonly PlayerIdentity[] | undefined;
  };
}

/** An answer of the auth: a session or none, or an error with the HTTP status it came with. */
interface AuthAnswer {
  readonly data: { readonly session: PlayerSession | null };
  readonly error: { readonly status?: number | undefined } | null;
}

/** Where GitHub sends the player, and where the backend sends them back afterwards. */
interface GitHubRequest {
  readonly provider: 'github';
  readonly options: { readonly redirectTo: string; readonly skipBrowserRedirect: true };
}

/** An answer of the auth to a GitHub request: the address of GitHub's page, or an error. */
interface OAuthAnswer {
  readonly data: { readonly url?: string | null };
  readonly error: { readonly status?: number | undefined } | null;
}

/** The part of supabase-js's `auth` the player needs; the real client's `auth` is one. */
export interface PlayerAuth {
  getSession(): Promise<AuthAnswer>;
  signInAnonymously(): Promise<AuthAnswer>;
  linkIdentity(request: GitHubRequest): Promise<OAuthAnswer>;
  signInWithOAuth(request: GitHubRequest): Promise<OAuthAnswer>;
  exchangeCodeForSession(code: string): Promise<AuthAnswer>;
}

/**
 * Why there is no player:
 * - `signed-out`: this browser has no session, and none was asked for;
 * - `offline`: the backend could not be reached, or the client could not be downloaded;
 * - `unavailable`: the backend answered no, such as anonymous sign-ins turned off or too many of
 *   them from one address.
 */
type PlayerProblem = 'signed-out' | 'offline' | 'unavailable';

type PlayerResult =
  | { readonly ok: true; readonly token: string; readonly userId: string }
  | { readonly ok: false; readonly problem: PlayerProblem };

/** Whether the player's account is linked to GitHub, and under which login (#217). */
type GitHubLink =
  { readonly linked: false } | { readonly linked: true; readonly name: string | null };

type GitHubResult =
  | { readonly ok: true; readonly userId: string; readonly link: GitHubLink }
  | { readonly ok: false; readonly problem: PlayerProblem };

/**
 * How to go to GitHub: `link` adds it to the session this browser has, so the player keeps their
 * runs and achievements; `sign-in` signs in with it, as on a second device.
 */
export type GitHubMode = 'link' | 'sign-in';

/**
 * The way back from GitHub (#217): `pending` while its code is exchanged, then `done`, `taken`
 * (the GitHub account belongs to another player, so it cannot be linked) or `failed`.
 */
export interface GitHubReturn {
  readonly mode: GitHubMode;
  readonly outcome: 'pending' | 'done' | 'taken' | 'failed';
}

/** The parameters of the game's address that GitHub's way back adds, and nothing else uses. */
const GITHUB_PARAMETERS = [
  'github',
  'code',
  'error',
  'error_code',
  'error_description',
  'sb_flow_id',
];

/**
 * The way back from GitHub in the query of the page's address (`location.search`), or `null`
 * when the page did not open from it. The game asks to come back at `?github=link` or
 * `?github=sign-in`; the backend adds a code, or an error.
 */
export function gitHubBackOf(search: string): {
  readonly mode: GitHubMode;
  readonly code: string | null;
  readonly errorCode: string | null;
  /** The address's query without the way back's parameters, `?…` or empty. */
  readonly rest: string;
} | null {
  const params = new URLSearchParams(search);
  const mode = params.get('github');
  if (mode !== 'link' && mode !== 'sign-in') {
    return null;
  }
  const code = params.get('code');
  const errorCode = params.get('error_code') ?? params.get('error');
  for (const name of GITHUB_PARAMETERS) {
    params.delete(name);
  }
  const rest = params.toString();
  return { mode, code, errorCode, rest: rest === '' ? '' : `?${rest}` };
}

type GitHubUrl =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly problem: 'offline' | 'unavailable' };

export interface Player {
  /** The session this browser already has. Never starts one, so it is safe at any time. */
  session(): Promise<PlayerResult>;
  /**
   * The session this browser has, or a new anonymous one (#217). Only sending a run calls it, so
   * nobody gets an account by opening the game. Never answers `signed-out`.
   */
  signIn(): Promise<PlayerResult>;
  /** The session this browser has and whether it is linked to GitHub. Never starts one. */
  gitHub(): Promise<GitHubResult>;
  /**
   * The address of GitHub's page to link or sign in (#217), which sends the player back to
   * `redirectTo` with a code. The caller goes there; nothing here leaves the page.
   */
  gitHubUrl(mode: GitHubMode, redirectTo: string): Promise<GitHubUrl>;
  /** The session for the code GitHub's way back brought, exchanged with the backend. */
  finishGitHub(code: string): Promise<PlayerResult>;
}

/** The GitHub account among `identities`, if any. */
function gitHubLinkOf(identities: readonly PlayerIdentity[] | undefined): GitHubLink {
  const identity = identities?.find(({ provider }) => provider === 'github');
  if (identity === undefined) {
    return { linked: false };
  }
  const login = identity.identity_data?.['user_name'];
  return { linked: true, name: typeof login === 'string' ? login : null };
}

/** No answer, or a 5xx: the backend is out of reach; any other refusal is a no. */
const problemOf = (status: number | undefined): 'offline' | 'unavailable' => {
  const code = status ?? 0;
  return code === 0 || code >= 500 ? 'offline' : 'unavailable';
};

function resultOf({ data, error }: AuthAnswer): PlayerResult {
  if (error !== null) {
    // No status: the request never got an answer. 5xx: a gateway with no project behind it, as
    // while a paused free project wakes up.
    return { ok: false, problem: problemOf(error.status) };
  }
  return data.session === null
    ? { ok: false, problem: 'signed-out' }
    : { ok: true, token: data.session.access_token, userId: data.session.user.id };
}

/**
 * The player of this browser, through `load`, which gives the auth of the backend's client and is
 * called on the first question only, never on load. A failed load or a throw counts as offline,
 * and the next question tries again.
 */
export function createPlayer(load: () => Promise<PlayerAuth>): Player {
  let signingIn: Promise<PlayerResult> | null = null;

  const ask = async (question: (auth: PlayerAuth) => Promise<AuthAnswer>) => {
    try {
      return resultOf(await question(await load()));
    } catch {
      return { ok: false, problem: 'offline' } as const;
    }
  };

  const signIn = async (): Promise<PlayerResult> => {
    const current = await ask((auth) => auth.getSession());
    if (current.ok || current.problem !== 'signed-out') {
      return current;
    }
    return ask((auth) => auth.signInAnonymously());
  };

  const gitHub = async (): Promise<GitHubResult> => {
    try {
      const { data, error } = await (await load()).getSession();
      const result = resultOf({ data, error });
      if (!result.ok || data.session === null) {
        return result.ok ? { ok: false, problem: 'signed-out' } : result;
      }
      return { ok: true, userId: result.userId, link: gitHubLinkOf(data.session.user.identities) };
    } catch {
      return { ok: false, problem: 'offline' };
    }
  };

  const gitHubUrl = async (mode: GitHubMode, redirectTo: string): Promise<GitHubUrl> => {
    const request: GitHubRequest = {
      provider: 'github',
      options: { redirectTo, skipBrowserRedirect: true },
    };
    try {
      const auth = await load();
      const { data, error } =
        mode === 'link' ? await auth.linkIdentity(request) : await auth.signInWithOAuth(request);
      if (error !== null || typeof data.url !== 'string') {
        return { ok: false, problem: problemOf(error?.status) };
      }
      return { ok: true, url: data.url };
    } catch {
      return { ok: false, problem: 'offline' };
    }
  };

  return {
    session: () => ask((auth) => auth.getSession()),
    gitHub,
    gitHubUrl,
    finishGitHub: (code) => ask((auth) => auth.exchangeCodeForSession(code)),
    signIn() {
      // Two runs that end together would otherwise make two anonymous players.
      signingIn ??= signIn().finally(() => {
        signingIn = null;
      });
      return signingIn;
    },
  };
}
