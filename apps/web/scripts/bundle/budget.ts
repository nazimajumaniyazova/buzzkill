/**
 * The budgets of the build's JavaScript and CSS (#285), in gzip bytes at level 9, as `pnpm measure`
 * counts them. The shell is the main chunk and its stylesheet, everything the start page loads
 * before Play (ADR-0004, docs/performance.md). Every other chunk loads later and has a budget of
 * its own, set on 2026-12-02 about a fifth above its size then, so that a change which makes one
 * grow says so in its pull request.
 */
export const BUDGETS: Readonly<Record<string, number>> = {
  shell: 150_000,
  // The run: the game, the engine, the drawing and the HUD (#112).
  'game-chunk': 30_000,
  // The boards and the profile (#220), with TanStack Query.
  BackendBoards: 16_000,
  // supabase-js, which Vite names after the folder of its entry, `dist`.
  dist: 70_000,
  replays: 2000,
  // Only at ?debug=1 (#278).
  'debug-overlay': 2000,
  // Sentry's SDK, only with the first error a page reports (ADR-0021).
  sentry: 27_000,
  // The web vitals, only on a page that counts (#333).
  'web-vitals': 4000,
  // Registers the service worker after the page has loaded (ADR-0022), by its file's name.
  'workbox-window.prod.es5': 3000,
};

/** A chunk of the build, by its name without the hash, and its size in gzip bytes. */
export interface Chunk {
  readonly name: string;
  readonly gzip: number;
}

/** What went wrong with a chunk: larger than its budget, or new and without one. */
type Problem = 'over' | 'no budget';

interface Row extends Chunk {
  /** Its size on `main`, or `null` when main had no such chunk or no sizes were found. */
  readonly main: number | null;
  readonly budget: number | null;
  readonly problem: Problem | null;
}

export interface BudgetCheck {
  readonly ok: boolean;
  readonly rows: readonly Row[];
}

/** Checks `chunks` against `budgets`, beside their sizes on main when those are known. */
export function checkBudgets(
  chunks: readonly Chunk[],
  main: Readonly<Record<string, number>> | null,
  budgets: Readonly<Record<string, number>> = BUDGETS,
): BudgetCheck {
  const rows = chunks.map(({ name, gzip }): Row => {
    const budget = budgets[name] ?? null;
    let problem: Problem | null = null;
    if (budget === null) {
      problem = 'no budget';
    } else if (gzip > budget) {
      problem = 'over';
    }
    return { name, gzip, main: main?.[name] ?? null, budget, problem };
  });
  return { ok: rows.every((row) => row.problem === null), rows };
}

const kilobytes = (bytes: number): string => `${(bytes / 1000).toFixed(1)} kB`;

const changeOf = ({ gzip, main }: Row): string => {
  if (main === null) {
    return 'new';
  }
  const change = gzip - main;
  if (change === 0) {
    return 'same';
  }
  return `${change > 0 ? '+' : '−'}${kilobytes(Math.abs(change))}`;
};

const PROBLEMS: Readonly<Record<Problem, string>> = {
  over: '❌ over its budget',
  'no budget': '❌ no budget in `scripts/bundle/budget.ts`',
};

/** The check as a Markdown table, for the summary of the CI job. */
export function summaryOf(check: BudgetCheck): string {
  const lines = [
    '### Bundle budgets (#285)',
    '',
    '| Chunk | gzip | Against main | Budget | |',
    '| --- | ---: | ---: | ---: | --- |',
  ];
  for (const row of check.rows) {
    const budget =
      row.budget === null
        ? '—'
        : `${kilobytes(row.budget)} (${String(Math.round((row.gzip / row.budget) * 100))}%)`;
    const verdict = row.problem === null ? '✅' : PROBLEMS[row.problem];
    lines.push(
      `| ${row.name} | ${kilobytes(row.gzip)} | ${changeOf(row)} | ${budget} | ${verdict} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
