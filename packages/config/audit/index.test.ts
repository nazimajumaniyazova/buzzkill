import { describe, expect, it } from 'vitest';

import { type AuditReport, judgeAudit, summaryOf } from './index';

/** An advisory of `pnpm audit --json`, found at `paths`. */
const advisory = (id: number, module: string, severity: string, paths: string[]) => ({
  [String(id)]: {
    id,
    module_name: module,
    severity,
    title: `${module} is broken`,
    url: `https://github.com/advisories/GHSA-${String(id)}`,
    vulnerable_versions: '<2.0.0',
    patched_versions: '>=2.0.0',
    findings: [{ version: '1.0.0', paths }],
  },
});

const report = (advisories: AuditReport['advisories']): AuditReport => ({ advisories });

describe('judgeAudit', () => {
  it('fails on a high or critical advisory in a dependency the game ships', () => {
    const production = report({
      ...advisory(1, 'ws', 'high', ['apps__web>@supabase/supabase-js>ws']),
      ...advisory(2, 'tiny', 'critical', ['packages__server>tiny']),
    });

    const judged = judgeAudit(production, production);

    expect(judged.failing.map(({ module }) => module)).toEqual(['ws', 'tiny']);
  });

  it('reports what reaches only the tools, and what is moderate, without failing', () => {
    const production = report({
      // The presets of the config package run tests; nothing the game ships imports them.
      ...advisory(1, 'ws', 'high', ['packages__config>vitest>@vitest/browser>ws']),
      ...advisory(3, 'glob', 'moderate', ['apps__web>glob']),
    });
    const everything = report({
      ...production.advisories,
      ...advisory(4, 'cross-spawn', 'critical', ['.>eslint>cross-spawn']),
    });

    const judged = judgeAudit(production, everything);

    expect(judged.failing).toEqual([]);
    expect(judged.rows.map(({ module, ships }) => [module, ships])).toEqual([
      ['ws', false],
      ['glob', true],
      ['cross-spawn', false],
    ]);
  });
});

describe('summaryOf', () => {
  it('writes a table of every advisory, and says which ones fail', () => {
    const production = report(advisory(1, 'ws', 'high', ['apps__web>ws']));
    const everything = report({
      ...production.advisories,
      ...advisory(4, 'cross-spawn', 'critical', ['.>eslint>cross-spawn']),
    });

    expect(summaryOf(judgeAudit(production, everything)).split('\n')).toEqual([
      '### Dependency audit (#315)',
      '',
      '| Package | Severity | Fixed in | Reaches the game | |',
      '| --- | --- | --- | --- | --- |',
      '| [ws](https://github.com/advisories/GHSA-1) | high | >=2.0.0 | yes | ❌ fails |',
      '| [cross-spawn](https://github.com/advisories/GHSA-4) | critical | >=2.0.0 | no, tools only | reported |',
      '',
    ]);
  });

  it('says so when there is nothing to report', () => {
    const empty = report({});

    expect(summaryOf(judgeAudit(empty, empty))).toBe(
      '### Dependency audit (#315)\n\nNo known advisory.\n',
    );
  });
});
