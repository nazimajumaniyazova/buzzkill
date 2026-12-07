import '../src/tokens/tokens.css';
import './preview.css';

import type { Decorator, Preview } from '@storybook/react-vite';

import type { ThemeName } from '../src';

/** What the Theme toolbar offers: the system preference, or one theme pinned. */
type ThemeGlobal = 'system' | ThemeName;

const THEME_ITEMS = [
  { value: 'system', title: 'Match the system', icon: 'browser' },
  { value: 'day', title: 'Day', icon: 'sun' },
  { value: 'night', title: 'Night', icon: 'moon' },
] as const satisfies readonly { value: ThemeGlobal; title: string; icon: string }[];

/**
 * Sets `data-theme` on the root of the preview frame the way the shell does on the page: no
 * attribute means "follow prefers-color-scheme", a theme name pins it (ADR-0005, #75).
 */
const withTheme: Decorator = (Story, { globals }) => {
  const theme: unknown = globals['theme'];
  const root = document.documentElement;
  if (theme === 'day' || theme === 'night') {
    root.setAttribute('data-theme', theme);
  } else {
    root.removeAttribute('data-theme');
  }
  return <Story />;
};

/**
 * Under forced colors (#312) the system's palette sets the contrast, not the page's, and axe
 * misjudges it: it reads `-webkit-text-fill-color`, which keeps the page's text color while the
 * text is drawn in the system's. The forced-colors run of the stories skips that one rule.
 */
const forcedColors = window.matchMedia('(forced-colors: active)').matches;

const preview: Preview = {
  decorators: [withTheme],
  globalTypes: {
    theme: {
      description: 'Theme of the preview',
      toolbar: {
        title: 'Theme',
        icon: 'contrast',
        items: [...THEME_ITEMS],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'system' },
  parameters: {
    // Every story is an accessibility test: a violation fails it in the UI and under Vitest.
    a11y: {
      test: 'error',
      ...(forcedColors && { config: { rules: [{ id: 'color-contrast', enabled: false }] } }),
    },
    // The theme sets the canvas color; the backgrounds toolbar would fight it.
    backgrounds: { disable: true },
    layout: 'padded',
  },
  tags: ['autodocs'],
};

export default preview;
