import { describe, expect, it } from 'vitest';

import { ICON_SIZE, iconLayout, type IconPurpose, iconSvg } from './index';

const PURPOSES: readonly IconPurpose[] = ['any', 'maskable'];

/** The corners of a box, to measure how far each is from the icon's center. */
function corners(box: { x: number; y: number; width: number; height: number }) {
  return [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x, box.y + box.height],
    [box.x + box.width, box.y + box.height],
  ] as const;
}

describe('the icon of the game (#334)', () => {
  // `art.test.ts` parses it with every other document of the art.
  it.each(PURPOSES)('is a square SVG document for %s', (purpose) => {
    expect(iconSvg(purpose)).toMatch(
      new RegExp(`^<svg [^>]*viewBox="0 0 ${String(ICON_SIZE)} ${String(ICON_SIZE)}"`),
    );
  });

  it('keeps the wasp inside the safe zone of a maskable icon, a circle of 40% of its size', () => {
    const { sprite, cornerRadius } = iconLayout('maskable');
    const center = ICON_SIZE / 2;

    // The system cuts the icon to its own shape, so the background fills the whole square.
    expect(cornerRadius).toBe(0);
    for (const [x, y] of corners(sprite)) {
      expect(Math.hypot(x - center, y - center)).toBeLessThanOrEqual(ICON_SIZE * 0.4);
    }
  });

  it('draws the wasp large on a rounded tile where the icon keeps its own shape', () => {
    const any = iconLayout('any');
    const maskable = iconLayout('maskable');

    expect(any.cornerRadius).toBeGreaterThan(0);
    expect(any.sprite.width).toBeGreaterThan(maskable.sprite.width);
    for (const [x, y] of corners(any.sprite)) {
      expect(Math.min(x, y, ICON_SIZE - x, ICON_SIZE - y)).toBeGreaterThanOrEqual(0);
    }
  });

  it('centers the wasp', () => {
    for (const purpose of PURPOSES) {
      const { sprite } = iconLayout(purpose);

      expect(sprite.x + sprite.width / 2).toBeCloseTo(ICON_SIZE / 2);
      expect(sprite.y + sprite.height / 2).toBeCloseTo(ICON_SIZE / 2);
    }
  });
});
