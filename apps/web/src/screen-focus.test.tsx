import { render, screen } from '@testing-library/react';
import { type ReactNode, useRef } from 'react';
import { describe, expect, it } from 'vitest';

import { useScreenFocus } from './screen-focus';

function Shell({ screen: name, children }: { screen: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useScreenFocus(root, name);
  return <div ref={root}>{children}</div>;
}

const menu = (
  <section>
    <h1>Buzzkill</h1>
  </section>
);

describe('useScreenFocus', () => {
  it('moves focus to the heading of a new screen (#310)', () => {
    const { rerender } = render(<Shell screen="menu">{menu}</Shell>);
    rerender(
      <Shell screen="help">
        <h1>Help</h1>
      </Shell>,
    );

    expect(screen.getByRole('heading', { name: 'Help' })).toHaveFocus();
  });

  it('moves focus into the game itself, where NVDA leaves browse mode for its keys (#369)', () => {
    const { rerender } = render(<Shell screen="menu">{menu}</Shell>);
    rerender(
      <Shell screen="run">
        <main aria-label="Game">
          <canvas role="application" aria-label="Buzzkill game screen" />
        </main>
      </Shell>,
    );

    expect(screen.getByRole('application', { name: 'Buzzkill game screen' })).toHaveFocus();
  });

  it('moves focus to a named region that takes no keys of its own, such as the replay', () => {
    const { rerender } = render(<Shell screen="menu">{menu}</Shell>);
    rerender(
      <Shell screen="replay">
        <main aria-label="Replay">
          <canvas />
        </main>
      </Shell>,
    );

    expect(screen.getByRole('main', { name: 'Replay' })).toHaveFocus();
  });
});
