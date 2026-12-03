import { noProgress } from '@buzzkill/game';
import { ToastProvider } from '@buzzkill/ui';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { createUploadNews } from './backend/upload-notices';
import { EarnedToasts } from './EarnedToasts';
import { noAchievements } from './state/achievements/progress';
import { createAchievementsStore } from './state/achievements/store';
import { UploadToasts } from './UploadToasts';

describe('the toasts of the shell (#308)', () => {
  it('shows an achievement earned and what became of the runs sent, with no axe violation', async () => {
    const store = createAchievementsStore(noAchievements());
    const news = createUploadNews();
    const { container } = render(
      <ToastProvider label="Notifications">
        <EarnedToasts store={store} />
        <UploadToasts news={news} />
      </ToastProvider>,
    );
    act(() => {
      store.send({
        type: 'counted',
        progress: noProgress(),
        earned: ['regicide'],
        at: '2026-11-23T10:00:00.000Z',
      });
      news.report({ stored: ['run-1'], refused: 1, left: 1 }, 'finished');
    });

    // The achievement, the run stored and the run refused.
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(await axe(container)).toHaveNoViolations();
  });
});
