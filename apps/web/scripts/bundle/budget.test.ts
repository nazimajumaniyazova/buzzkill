import { describe, expect, it } from 'vitest';

import { BUDGETS, checkBudgets, summaryOf } from './budget';

const SHELL = { name: 'shell', gzip: 116_000 };

describe('checkBudgets', () => {
  it('passes chunks within their budgets, and tells each change from main', () => {
    const check = checkBudgets(
      [SHELL, { name: 'game-chunk', gzip: 24_500 }],
      { shell: 115_000, 'game-chunk': 24_500 },
      { shell: 150_000, 'game-chunk': 30_000 },
    );

    expect(check.ok).toBe(true);
    expect(check.rows).toEqual([
      { name: 'shell', gzip: 116_000, main: 115_000, budget: 150_000, problem: null },
      { name: 'game-chunk', gzip: 24_500, main: 24_500, budget: 30_000, problem: null },
    ]);
  });

  it('fails a chunk over its budget, and one that has none', () => {
    const check = checkBudgets(
      [
        { name: 'shell', gzip: 150_001 },
        { name: 'new-screen', gzip: 2000 },
      ],
      null,
      { shell: 150_000 },
    );

    expect(check.ok).toBe(false);
    expect(check.rows.map(({ name, main, problem }) => ({ name, main, problem }))).toEqual([
      { name: 'shell', main: null, problem: 'over' },
      { name: 'new-screen', main: null, problem: 'no budget' },
    ]);
  });

  it('has a budget for the shell of 150 kB, as ADR-0004 and docs/performance.md set', () => {
    expect(BUDGETS['shell']).toBe(150_000);
  });
});

describe('summaryOf', () => {
  it('writes a table of the chunks against main and their budgets', () => {
    const check = checkBudgets(
      [SHELL, { name: 'boards', gzip: 21_000 }],
      { shell: 114_976 },
      { shell: 150_000, boards: 20_000 },
    );

    expect(summaryOf(check).split('\n')).toEqual([
      '### Bundle budgets (#285)',
      '',
      '| Chunk | gzip | Against main | Budget | |',
      '| --- | ---: | ---: | ---: | --- |',
      '| shell | 116.0 kB | +1.0 kB | 150.0 kB (77%) | ✅ |',
      '| boards | 21.0 kB | new | 20.0 kB (105%) | ❌ over its budget |',
      '',
    ]);
  });
});
