// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { createPlayer, gitHubBackOf, type PlayerAuth } from './player';

type Answer = Awaited<ReturnType<PlayerAuth['getSession']>>;

const session = (id: string) => ({ access_token: `token-${id}`, user: { id } });
const signedIn = (id: string): Answer => ({ data: { session: session(id) }, error: null });
const signedOut: Answer = { data: { session: null }, error: null };
const failed = (status?: number): Answer => ({
  data: { session: null },
  error: status === undefined ? {} : { status },
});

type OAuthAnswer = Awaited<ReturnType<PlayerAuth['linkIdentity']>>;

const GITHUB_URL = 'https://ejdzucsnddjlnykpoyis.supabase.co/auth/v1/authorize?provider=github';
const toGitHub: OAuthAnswer = { data: { url: GITHUB_URL }, error: null };

/** An auth whose session is `current`, and whose anonymous sign-in answers `anonymous`. */
function fakeAuth(current: Answer, anonymous: Answer = signedIn('new')) {
  return {
    getSession: vi.fn(() => Promise.resolve(current)),
    signInAnonymously: vi.fn(() => Promise.resolve(anonymous)),
    linkIdentity: vi.fn((_credentials: Parameters<PlayerAuth['linkIdentity']>[0]) =>
      Promise.resolve(toGitHub),
    ),
    signInWithOAuth: vi.fn((_credentials: Parameters<PlayerAuth['signInWithOAuth']>[0]) =>
      Promise.resolve(toGitHub),
    ),
    exchangeCodeForSession: vi.fn((_code: string) => Promise.resolve(signedIn('mike'))),
  } satisfies PlayerAuth;
}

/** A session of `id`, anonymous or linked to the GitHub account `login`. */
const sessionOf = (id: string, login: string | null): Answer => ({
  data: {
    session: {
      access_token: `token-${id}`,
      user: {
        id,
        identities:
          login === null ? [] : [{ provider: 'github', identity_data: { user_name: login } }],
      },
    },
  },
  error: null,
});

describe('createPlayer', () => {
  it('loads nothing and signs no one in until it is asked', () => {
    const load = vi.fn(() => Promise.resolve(fakeAuth(signedOut)));

    createPlayer(load);

    expect(load).not.toHaveBeenCalled();
  });

  it('gives the token of the session this browser has, without starting one', async () => {
    const auth = fakeAuth(signedIn('mike'));
    const player = createPlayer(() => Promise.resolve(auth));

    expect(await player.session()).toEqual({ ok: true, token: 'token-mike', userId: 'mike' });
    expect(await player.signIn()).toEqual({ ok: true, token: 'token-mike', userId: 'mike' });
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it('reads no session as signed out, and starts an anonymous one only to sign in', async () => {
    const auth = fakeAuth(signedOut);
    const player = createPlayer(() => Promise.resolve(auth));

    expect(await player.session()).toEqual({ ok: false, problem: 'signed-out' });
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(await player.signIn()).toEqual({ ok: true, token: 'token-new', userId: 'new' });
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('starts one anonymous session for two sign-ins at once', async () => {
    const auth = fakeAuth(signedOut);
    const player = createPlayer(() => Promise.resolve(auth));

    const [first, second] = await Promise.all([player.signIn(), player.signIn()]);

    expect(first).toEqual(second);
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('tells a backend it cannot reach from one that says no', async () => {
    const signIn = (anonymous: Answer) =>
      createPlayer(() => Promise.resolve(fakeAuth(signedOut, anonymous))).signIn();

    // No answer, or a gateway that has none: the network, or a project paused or restarting.
    expect(await signIn(failed())).toEqual({ ok: false, problem: 'offline' });
    expect(await signIn(failed(0))).toEqual({ ok: false, problem: 'offline' });
    expect(await signIn(failed(503))).toEqual({ ok: false, problem: 'offline' });
    // Anonymous sign-ins turned off, or too many from this address.
    expect(await signIn(failed(422))).toEqual({ ok: false, problem: 'unavailable' });
    expect(await signIn(failed(429))).toEqual({ ok: false, problem: 'unavailable' });
  });

  it('reads a client that does not download, or that throws, as offline, and tries again', async () => {
    const load = vi
      .fn<() => Promise<PlayerAuth>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
      .mockResolvedValue(fakeAuth(signedIn('mike')));
    const player = createPlayer(load);

    expect(await player.signIn()).toEqual({ ok: false, problem: 'offline' });
    expect(await player.signIn()).toEqual({ ok: true, token: 'token-mike', userId: 'mike' });

    const fails = () => Promise.reject(new TypeError('Failed to fetch'));
    const throwing = createPlayer(() =>
      Promise.resolve({
        getSession: fails,
        signInAnonymously: fails,
        linkIdentity: fails,
        signInWithOAuth: fails,
        exchangeCodeForSession: fails,
      }),
    );
    expect(await throwing.session()).toEqual({ ok: false, problem: 'offline' });
  });

  it('tells an anonymous player from one linked to GitHub, and who has neither (#217)', async () => {
    const gitHubOf = (answer: Answer) =>
      createPlayer(() => Promise.resolve(fakeAuth(answer))).gitHub();

    expect(await gitHubOf(sessionOf('ann', null))).toEqual({
      ok: true,
      userId: 'ann',
      link: { linked: false },
    });
    expect(await gitHubOf(sessionOf('ann', 'ann-dev'))).toEqual({
      ok: true,
      userId: 'ann',
      link: { linked: true, name: 'ann-dev' },
    });
    expect(await gitHubOf(signedOut)).toEqual({ ok: false, problem: 'signed-out' });
  });

  it('links GitHub to the session it has, or signs in with it, and goes nowhere itself', async () => {
    const auth = fakeAuth(sessionOf('ann', null));
    const player = createPlayer(() => Promise.resolve(auth));
    const back = 'https://buzzkill-five.vercel.app/?auth=github-link';

    expect(await player.gitHubUrl('link', back)).toEqual({ ok: true, url: GITHUB_URL });
    expect(auth.linkIdentity).toHaveBeenCalledExactlyOnceWith({
      provider: 'github',
      options: { redirectTo: back, skipBrowserRedirect: true },
    });

    expect(await player.gitHubUrl('sign-in', back)).toEqual({ ok: true, url: GITHUB_URL });
    expect(auth.signInWithOAuth).toHaveBeenCalledExactlyOnceWith({
      provider: 'github',
      options: { redirectTo: back, skipBrowserRedirect: true },
    });
    // Neither starts an anonymous player on the way.
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it('says why GitHub cannot be reached, as a sign-in does', async () => {
    const auth = fakeAuth(sessionOf('ann', null));
    auth.linkIdentity.mockResolvedValueOnce({ data: { url: null }, error: { status: 422 } });
    auth.signInWithOAuth.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const player = createPlayer(() => Promise.resolve(auth));

    expect(await player.gitHubUrl('link', 'https://example.test/')).toEqual({
      ok: false,
      problem: 'unavailable',
    });
    expect(await player.gitHubUrl('sign-in', 'https://example.test/')).toEqual({
      ok: false,
      problem: 'offline',
    });
  });

  it('finishes the way back from GitHub by exchanging its code for the session', async () => {
    const auth = fakeAuth(signedOut);
    const player = createPlayer(() => Promise.resolve(auth));

    expect(await player.finishGitHub('code-1')).toEqual({
      ok: true,
      token: 'token-mike',
      userId: 'mike',
    });
    expect(auth.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith('code-1');
  });
});

describe('gitHubBackOf', () => {
  it('reads the way back from GitHub, its code or its error, and what else the address has', () => {
    expect(gitHubBackOf('?seed=7&github=link&code=code-1&sb_flow_id=f-1')).toEqual({
      mode: 'link',
      code: 'code-1',
      errorCode: null,
      rest: '?seed=7',
    });
    expect(
      gitHubBackOf('?github=sign-in&error=access_denied&error_description=The+user+declined'),
    ).toEqual({ mode: 'sign-in', code: null, errorCode: 'access_denied', rest: '' });
    expect(
      gitHubBackOf('?github=link&error=server_error&error_code=identity_already_exists'),
    ).toEqual({ mode: 'link', code: null, errorCode: 'identity_already_exists', rest: '' });
  });

  it('is no way back at any other address, a code alone included', () => {
    for (const search of ['', '?seed=7', '?code=code-1', '?github=other&code=code-1']) {
      expect(gitHubBackOf(search)).toBeNull();
    }
  });
});
