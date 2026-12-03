/**
 * The dependency audit of CI (#315): which advisories of `pnpm audit` fail a pull request, and the
 * table of all of them for the job's summary.
 */

interface Advisory {
  readonly module_name: string;
  readonly severity: string;
  readonly url: string;
  readonly patched_versions: string;
  readonly findings: readonly { readonly paths: readonly string[] }[];
}

/** The part of `pnpm audit --json` read here. */
export interface AuditReport {
  readonly advisories: Readonly<Record<string, Advisory>>;
}

/**
 * The workspace packages whose production dependencies reach players: the app in the browser,
 * the packages it bundles, and the server in the Edge Function. `packages/config` holds the test
 * presets and `packages/art` draws at build time, so neither ships, nor does the root.
 */
const SHIPPED = [
  'apps__web',
  'packages__engine',
  'packages__game',
  'packages__ui',
  'packages__server',
];

/** Severities that fail a pull request when they reach the game. */
const FAILING = new Set(['high', 'critical']);

interface Row {
  readonly module: string;
  readonly severity: string;
  readonly url: string;
  readonly patched: string;
  /** Whether a production dependency of a shipped package leads to it. */
  readonly ships: boolean;
  readonly fails: boolean;
}

export interface AuditJudgement {
  readonly rows: readonly Row[];
  readonly failing: readonly Row[];
}

const ships = (advisory: Advisory): boolean =>
  advisory.findings.some(({ paths }) =>
    paths.some((path) => SHIPPED.includes(path.split('>')[0] ?? '')),
  );

/**
 * Judges the advisories of `everything` (`pnpm audit --json`), using `production` (`pnpm audit
 * --prod --json`) to tell which reach the game: one found there through a shipped package fails
 * when it is high or critical; the rest are reported.
 */
export function judgeAudit(production: AuditReport, everything: AuditReport): AuditJudgement {
  const rows = Object.entries(everything.advisories).map(([id, advisory]): Row => {
    const shipped = production.advisories[id];
    const reaches = shipped !== undefined && ships(shipped);
    return {
      module: advisory.module_name,
      severity: advisory.severity,
      url: advisory.url,
      patched: advisory.patched_versions,
      ships: reaches,
      fails: reaches && FAILING.has(advisory.severity),
    };
  });
  return { rows, failing: rows.filter((row) => row.fails) };
}

/** The judgement as a Markdown table, for the summary of the CI job. */
export function summaryOf({ rows }: AuditJudgement): string {
  const title = '### Dependency audit (#315)';
  if (rows.length === 0) {
    return `${title}\n\nNo known advisory.\n`;
  }
  return [
    title,
    '',
    '| Package | Severity | Fixed in | Reaches the game | |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map(
      (row) =>
        `| [${row.module}](${row.url}) | ${row.severity} | ${row.patched} | ${row.ships ? 'yes' : 'no, tools only'} | ${row.fails ? '❌ fails' : 'reported'} |`,
    ),
    '',
  ].join('\n');
}
