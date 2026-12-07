// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/** The stylesheet of the app, where the queen's bar is drawn (#152). */
const css = readFileSync(fileURLToPath(new URL('index.css', import.meta.url)), 'utf8');

/** The declarations of the first rule with exactly this selector, a comment before it or not. */
function declarations(selector: string): string {
  const escaped = selector.replace(/[.[\]'()]/g, (character) => `\\${character}`);
  return new RegExp(`(?:^|\\}|\\*/)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
}

describe('what only a color would tell (#313)', () => {
  it("draws the queen's rage on her bar as a pattern as well as a color", () => {
    const calm = declarations('.boss-bar-fill');
    const enraged = declarations(".boss-bar[data-enraged='true'] .boss-bar-fill");

    // Red against green is the pair that protanopia and deuteranopia lose; stripes stay.
    expect(calm).not.toMatch(/gradient\(/);
    expect(enraged).toMatch(/background:\s*repeating-linear-gradient\(/);
  });
});
