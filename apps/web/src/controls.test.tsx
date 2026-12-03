import { describe, expect, it } from 'vitest';

import { KEY_SYMBOLS, keyName } from './controls';
import { en } from './i18n/en';
import { createFormat } from './i18n/format';
import { ru } from './i18n/ru';

const LANGUAGES = [en(createFormat('en')), ru(createFormat('ru'))];

describe('KEY_SYMBOLS', () => {
  it('prints no word on a key cap that its name lacks, so voice control finds it (WCAG 2.5.3)', () => {
    // A cap that prints letters is read as a visible label: a button named after the key must
    // contain those letters as a word. Arrows are symbols, which the rule leaves alone.
    for (const [code, symbol] of Object.entries(KEY_SYMBOLS)) {
      if (symbol === undefined || !/\p{L}/u.test(symbol)) {
        continue;
      }
      for (const { keys } of LANGUAGES) {
        const words = keyName(code, keys).toLowerCase().split(/\s+/);
        expect(words, `${code} prints ${symbol}`).toContain(symbol.toLowerCase());
      }
    }
  });
});
