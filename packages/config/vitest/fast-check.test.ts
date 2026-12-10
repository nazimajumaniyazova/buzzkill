import { describe, expect, it } from 'vitest';

import { CI_SEED, fastCheckSeed } from './fast-check';
import { jsdomProject, nodeProject } from './index';

/** The setup files of a preset's project, which `defineProject` returns as a plain object. */
function setupFilesOf(project: ReturnType<typeof nodeProject>): unknown {
  return typeof project === 'object' && 'test' in project ? project.test.setupFiles : undefined;
}

describe('the seed of the property-based tests', () => {
  it('is random on a machine of our own, to try new examples at each run', () => {
    expect(fastCheckSeed({})).toBeUndefined();
  });

  it('is fixed in CI, so that a build is red only for a change of its own', () => {
    expect(fastCheckSeed({ CI: 'true' })).toBe(CI_SEED);
  });

  it('is the one of FC_SEED anywhere, to play a failure again', () => {
    expect(fastCheckSeed({ FC_SEED: '-1923456' })).toBe(-1_923_456);
    expect(fastCheckSeed({ CI: 'true', FC_SEED: '42' })).toBe(42);
  });

  it('refuses an FC_SEED that is not an integer', () => {
    expect(() => fastCheckSeed({ FC_SEED: 'yesterday' })).toThrow(/FC_SEED/);
    expect(() => fastCheckSeed({ FC_SEED: '1.5' })).toThrow(/FC_SEED/);
  });

  it('is set for every project of both presets', () => {
    const setup = '@buzzkill/config/vitest/setup-fast-check';

    expect(setupFilesOf(nodeProject('node'))).toContain(setup);
    expect(setupFilesOf(jsdomProject('jsdom'))).toContain(setup);
  });
});
