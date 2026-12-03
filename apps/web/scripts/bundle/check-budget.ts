/**
 * `pnpm --filter @buzzkill/web budget`: checks the JavaScript and CSS of the last build against
 * their budgets (#285), and fails above one or for a chunk without one.
 *
 * `--main <file>` reads the sizes of main to compare with, as CI keeps them; `--write <file>` keeps
 * the sizes of this build. In CI, the table goes to the job's summary as well.
 */
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv, env, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

import { chunksOf } from '../measure/analysis';
import { checkBudgets, type Chunk, summaryOf } from './budget';

const ASSETS = fileURLToPath(new URL('../../dist/assets', import.meta.url));

const { values: options } = parseArgs({
  args: argv.slice(2).filter((arg) => arg !== '--'),
  options: { main: { type: 'string' }, write: { type: 'string' } },
});

/** The chunks of the build: the shell first, then the others by name, a name's JS and CSS together. */
function chunksOfBuild(): Chunk[] {
  const { shell, lazy } = chunksOf(
    readdirSync(ASSETS)
      .filter((file) => /\.(js|css)$/.test(file))
      .map((file) => ({
        file,
        gzip: gzipSync(readFileSync(join(ASSETS, file)), { level: 9 }).length,
      })),
  );
  const byName = new Map<string, number>();
  for (const { name, gzip } of lazy) {
    byName.set(name, (byName.get(name) ?? 0) + gzip);
  }
  return [{ name: 'shell', gzip: shell }, ...[...byName].map(([name, gzip]) => ({ name, gzip }))];
}

/** The sizes of main, or `null` when there are none to read. */
function sizesOfMain(file: string | undefined): Record<string, number> | null {
  if (file === undefined || !existsSync(file)) {
    return null;
  }
  // The file is the output of `--write` of an earlier run of this script.
  return JSON.parse(readFileSync(file, 'utf8')) as Record<string, number>;
}

if (existsSync(ASSETS)) {
  const chunks = chunksOfBuild();
  const check = checkBudgets(chunks, sizesOfMain(options.main));
  const summary = summaryOf(check);
  stdout.write(summary);
  const summaryFile = env['GITHUB_STEP_SUMMARY'];
  if (summaryFile !== undefined) {
    appendFileSync(summaryFile, summary);
  }
  if (options.write !== undefined) {
    writeFileSync(
      options.write,
      `${JSON.stringify(Object.fromEntries(chunks.map(({ name, gzip }) => [name, gzip])), null, 2)}\n`,
    );
  }
  if (!check.ok) {
    process.exitCode = 1;
  }
} else {
  // A pull request that leaves the app alone does not build it (`--affected`).
  stdout.write('No build of the web app to check.\n');
}
