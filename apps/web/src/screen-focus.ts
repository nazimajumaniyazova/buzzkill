import { type RefObject, useEffect, useRef } from 'react';

/** Where focus lands on a new screen: its heading, or the game's own region during a run. */
const TARGET = 'h1, main[aria-label]';

/**
 * Moves focus to the heading of each new screen (#310), as a page of its own would start there.
 * Without it, the button that changed the screen leaves the page with it, and focus falls back to
 * the body: a keyboard starts again from the top, and a screen reader says nothing of where it is.
 *
 * `screen` names what is on screen; focus moves when it changes, never on the first render, where
 * the browser's own start is right. A screen that moves focus itself, such as the error screen,
 * and a modal dialog, which moves focus into itself, are left alone. A screen that loads on demand, such as the boards, is waited for until its
 * heading appears. The heading becomes focusable for this alone (`tabindex="-1"`), so Tab still
 * goes from it to the first control.
 */
export function useScreenFocus(root: RefObject<HTMLElement | null>, screen: string): void {
  const shown = useRef<string | null>(null);

  useEffect(() => {
    const previous = shown.current;
    shown.current = screen;
    const container = root.current;
    if (previous === null || previous === screen || container === null) {
      return undefined;
    }
    const focusTarget = (): boolean => {
      // A screen that placed focus itself, such as the error screen on Restart, keeps it.
      const active = document.activeElement;
      if (active !== null && active !== document.body && container.contains(active)) {
        return true;
      }
      if (container.querySelector('dialog[open]') !== null) {
        return true;
      }
      // The finished run waits hidden under its replay (#219), so the first one shown is meant.
      const target = Array.from(container.querySelectorAll<HTMLElement>(TARGET)).find(
        (candidate) => candidate.closest('[hidden]') === null,
      );
      if (target === undefined) {
        return false;
      }
      if (!target.hasAttribute('tabindex')) {
        target.tabIndex = -1;
      }
      target.focus({ preventScroll: true });
      return true;
    };
    if (focusTarget()) {
      return undefined;
    }
    const observer = new MutationObserver(() => {
      if (focusTarget()) {
        observer.disconnect();
      }
    });
    observer.observe(container, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
    };
  }, [root, screen]);
}
