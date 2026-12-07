import { fileURLToPath } from 'node:url';

import { ESLint, Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

/**
 * The lint rules that keep markup out of the code (#316): a string of HTML put into the page is
 * where an injected script would run. The rules are read from the repository's own config, as
 * `pnpm lint` applies them to a file of each package, and run on code that breaks them.
 */
const REPOSITORY = fileURLToPath(new URL('../../..', import.meta.url));

const eslint = new ESLint({ cwd: REPOSITORY });

/** The messages the rules of `file`'s config give `code`, parsed as TSX without type checks. */
async function lintAs(file: string, code: string): Promise<string[]> {
  const config = (await eslint.calculateConfigForFile(file)) as Linter.Config;
  const rules = config.rules ?? {};
  const linter = new Linter({ configType: 'flat' });
  return linter
    .verify(
      code,
      {
        files: ['**/*.tsx'],
        languageOptions: {
          ...config.languageOptions,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        ...(config.plugins === undefined ? {} : { plugins: config.plugins }),
        rules: {
          'no-restricted-syntax': rules['no-restricted-syntax'] ?? 'off',
          'react/no-danger': rules['react/no-danger'] ?? 'off',
        },
      },
      { filename: 'fixture.tsx' },
    )
    .map(({ ruleId, message }) => `${ruleId ?? 'parse'}: ${message}`);
}

const HTML_STRINGS = [
  ['an assignment to innerHTML', 'element.innerHTML = nickname;'],
  ['an assignment to outerHTML', 'element.outerHTML = nickname;'],
  ['insertAdjacentHTML', "element.insertAdjacentHTML('beforeend', nickname);"],
] as const;

// The first file loads the whole config and its plugins, which takes seconds on a busy machine.
describe('the lint rules against markup in strings', { timeout: 60_000 }, () => {
  it.each([
    'apps/web/src/App.tsx',
    'packages/ui/src/index.ts',
    'packages/server/src/verify.ts',
    'packages/engine/src/index.ts',
  ])('refuse every way to write HTML into the page in %s', async (file) => {
    for (const [, code] of HTML_STRINGS) {
      const messages = await lintAs(
        file,
        `declare const element: Element, nickname: string;\n${code}`,
      );

      expect(messages).toEqual([expect.stringMatching(/^no-restricted-syntax: Do not/)]);
    }
  });

  it.each(['apps/web/src/App.tsx', 'packages/ui/src/index.ts'])(
    'refuse dangerouslySetInnerHTML in the React code of %s',
    async (file) => {
      const messages = await lintAs(
        file,
        'declare const nickname: string;\nexport const Name = () => <b dangerouslySetInnerHTML={{ __html: nickname }} />;',
      );

      expect(messages).toEqual([expect.stringMatching(/^react\/no-danger:/)]);
    },
  );

  it('let the DOM and JSX put text into the page', async () => {
    const messages = await lintAs(
      'apps/web/src/App.tsx',
      'declare const element: Element, nickname: string;\nelement.textContent = nickname;\nexport const Name = () => <b>{nickname}</b>;',
    );

    expect(messages).toEqual([]);
  });
});
