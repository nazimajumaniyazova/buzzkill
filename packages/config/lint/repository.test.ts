import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * The settings of the repository that keep a compromised dependency, action or key out (#316):
 * configuration, so a test is what keeps a change from loosening them unnoticed.
 */
const REPOSITORY = fileURLToPath(new URL('../../..', import.meta.url));

const read = (path: string): string => readFileSync(join(REPOSITORY, path), 'utf8');

/** Every workflow and composite action of `.github`, by its path. */
const workflows = [
  ...readdirSync(join(REPOSITORY, '.github/workflows')).map((file) => `.github/workflows/${file}`),
  ...readdirSync(join(REPOSITORY, '.github/actions')).map(
    (action) => `.github/actions/${action}/action.yml`,
  ),
].map((path) => ({ path, text: read(path) }));

describe('the supply chain', () => {
  it('pins every action of another repository to a commit, which a tag is not', () => {
    const unpinned = workflows.flatMap(({ path, text }) =>
      [...text.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)]
        .map((match) => match[1] ?? '')
        .filter((action) => !action.startsWith('./') && !/@[0-9a-f]{40}$/.test(action))
        .map((action) => `${path}: ${action}`),
    );

    expect(workflows.length).toBeGreaterThan(1);
    expect(unpinned).toEqual([]);
  });

  it("runs no workflow on pull_request_target, where a fork's code meets the secrets", () => {
    expect(
      workflows.filter(({ text }) => text.includes('pull_request_target')).map(({ path }) => path),
    ).toEqual([]);
  });

  it('installs the dependencies of the lockfile as they are, in CI', () => {
    expect(read('.github/actions/setup/action.yml')).toMatch(/pnpm install --frozen-lockfile/);
  });

  it('lets a new release wait three days before Renovate proposes it', () => {
    const renovate = JSON.parse(read('renovate.json')) as { minimumReleaseAge?: string };

    expect(renovate.minimumReleaseAge).toBe('3 days');
  });
});

describe('the secrets', () => {
  it.each([
    '.env',
    'apps/web/.env',
    'apps/web/.env.production.local',
    'supabase/.env.local',
    'supabase/.env.keys',
  ])('keeps %s out of git, where a key would be public', (path) => {
    // `git check-ignore` exits 0 for an ignored path and fails for any other.
    expect(() =>
      execFileSync('git', ['check-ignore', '--quiet', '--no-index', path], { cwd: REPOSITORY }),
    ).not.toThrow();
  });

  it('keeps the example of the variables in git, which holds no key', () => {
    expect(() =>
      execFileSync('git', ['check-ignore', '--quiet', '--no-index', 'apps/web/.env.example'], {
        cwd: REPOSITORY,
      }),
    ).toThrow();
  });
});
