import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * `docs/threat-model.md` names a test for every attack (#316). This keeps it true: a row without a
 * test fails, and so does a test renamed or removed while the page still names it.
 */
const REPOSITORY = fileURLToPath(new URL('../../..', import.meta.url));

const read = (path: string): string => readFileSync(join(REPOSITORY, path), 'utf8');

const page = read('docs/threat-model.md');
const attacks = page.slice(page.indexOf('## The attacks'), page.indexOf('## Accepted risks'));

/** The rows of the tables of attacks, without their headers and separators. */
const rows = attacks
  .split('\n')
  .filter(
    (line) => line.startsWith('| ') && !line.startsWith('| Attack') && !line.startsWith('| -'),
  )
  .map((line) => line.split(' | ').map((cell) => cell.replace(/^\| |\s*\|$/g, '').trim()));

/** The tests a cell names: `file :: test`, `… :: test` for the file before, or a smoke step. */
function testsOf(cell: string): { readonly file: string; readonly name: string }[] {
  const named: { file: string; name: string }[] = [];
  let last = '';
  for (const match of cell.matchAll(/`([^`]+?) :: ([^`]+)`|smoke: "([^"]+)"/g)) {
    if (match[3] !== undefined) {
      named.push({ file: 'packages/server/scripts/smoke.ts', name: match[3] });
    } else {
      const file = match[1] === '…' ? last : (match[1] ?? '');
      last = file;
      named.push({ file, name: match[2] ?? '' });
    }
  }
  return named;
}

describe('the threat model', () => {
  it('has attacks in every category', () => {
    expect(rows.length).toBeGreaterThanOrEqual(30);
  });

  it('names a test for every attack', () => {
    const untested = rows.filter((cells) => testsOf(cells[2] ?? '').length === 0);

    expect(untested.map((cells) => cells[0])).toEqual([]);
  });

  it('names only tests that exist', () => {
    const missing = rows
      .flatMap((cells) => testsOf(cells[2] ?? ''))
      .filter(({ file, name }) => {
        if (!existsSync(join(REPOSITORY, file))) {
          return true;
        }
        // pgTAP doubles the quotes of its descriptions.
        const text = read(file);
        return !text.includes(name) && !text.includes(name.replaceAll("'", "''"));
      })
      .map(({ file, name }) => `${file} :: ${name}`);

    expect(missing).toEqual([]);
  });
});
