/**
 * `pnpm deps:audit`: runs `pnpm audit` on the workspace, fails when a high or critical advisory
 * reaches the game, and reports every advisory, in CI also in the job's summary (#315).
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { env, platform, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';

import { type AuditReport, judgeAudit, summaryOf } from './index';

const REPOSITORY = fileURLToPath(new URL('../../..', import.meta.url));

/** `pnpm audit` with `args`, as JSON; it exits non-zero when it finds anything, which is no error. */
function audit(args: readonly string[]): AuditReport {
  const command = ['audit', '--json', ...args];
  // pnpm is a script on Windows, which only a shell starts; the arguments are this file's own.
  const result =
    platform === 'win32'
      ? spawnSync(`pnpm ${command.join(' ')}`, { cwd: REPOSITORY, encoding: 'utf8', shell: true })
      : spawnSync('pnpm', command, { cwd: REPOSITORY, encoding: 'utf8' });
  if (result.stdout.trim() === '') {
    throw new Error(`pnpm audit printed nothing: ${result.stderr}`);
  }
  // The output of `pnpm audit --json`, the npm audit format, of which only advisories are read.
  return JSON.parse(result.stdout) as AuditReport;
}

const judgement = judgeAudit(audit(['--prod']), audit([]));
const summary = summaryOf(judgement);
stdout.write(summary);
const summaryFile = env['GITHUB_STEP_SUMMARY'];
if (summaryFile !== undefined) {
  appendFileSync(summaryFile, summary);
}
if (judgement.failing.length > 0) {
  process.exitCode = 1;
}
