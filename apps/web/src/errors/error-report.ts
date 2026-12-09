/** The part of the page an error boundary guards: the whole shell, or a run of the game. */
export type ErrorArea = 'shell' | 'game';

/** Where an unexpected error was seen, and what React knows about it. */
export interface ErrorReport {
  /** The boundary that caught it, React's root for an error none caught, or the window. */
  readonly source: ErrorArea | 'react' | 'window';
  /** The components from the root down to the one that threw, when React knows them. */
  readonly componentStack?: string | undefined;
}
