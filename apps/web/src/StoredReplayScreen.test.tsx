import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import { StoredReplayScreen } from './StoredReplayScreen';

describe('StoredReplayScreen', () => {
  it('says the replay is loading, as a status, with no violation (#308)', async () => {
    const { container } = render(
      <StoredReplayScreen problem={null} onRetry={vi.fn()} onBack={vi.fn()} />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Loading the replay…');
    expect(await axe(container)).toHaveNoViolations();
  });

  it.each(['not-found', 'offline', 'unreadable', 'other-version'] as const)(
    'says why a replay %s cannot play, as an alert, with no violation (#308)',
    async (problem) => {
      const { container } = render(
        <StoredReplayScreen problem={problem} onRetry={vi.fn()} onBack={vi.fn()} />,
      );

      expect(screen.getByRole('alert')).not.toBeEmptyDOMElement();
      expect(await axe(container)).toHaveNoViolations();
      // Only a network failure is worth trying again.
      expect(screen.queryByRole('button', { name: 'Try again' }) !== null).toBe(
        problem === 'offline',
      );
    },
  );

  it('tries again after a network failure', () => {
    const onRetry = vi.fn();
    render(<StoredReplayScreen problem="offline" onRetry={onRetry} onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });
});
