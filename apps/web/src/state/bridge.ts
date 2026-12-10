import { type Game, isRunOver, timeAfterLevel } from '@buzzkill/game';

import type { AppEvent } from './machine';

/** The events the game itself causes, and the loss of its gamepad, which the game view notices. */
export type GameEvent = Extract<
  AppEvent,
  { type: 'gamePaused' | 'gameResumed' | 'gamepadLost' | 'levelCleared' | 'runEnded' }
>;

/**
 * The bridge from a run to the machine: a pause or a resume of the game, a cleared level with the
 * time of day of the next one, and the end of the run with its replay become events. Score, lives and ammo never reach the machine; the HUD reads them from
 * `game.getHud()` with its own `useSyncExternalStore`. Returns the function that disconnects.
 *
 * The game starts, and reads the keys, before the effect that connects the bridge runs. A pause it
 * took in between is reported at once: the paused game publishes nothing more, so the machine would
 * otherwise stay in `playing`, where no key resumes it (#351).
 */
export function connectGame(game: Game, send: (event: GameEvent) => void): () => void {
  let last = game.getHud();
  if (last.paused) {
    send({ type: 'gamePaused' });
  }
  return game.subscribe((hud) => {
    if (hud.paused !== last.paused) {
      send({ type: hud.paused ? 'gamePaused' : 'gameResumed' });
    }
    if (hud.status !== last.status && hud.status === 'levelCleared') {
      // The game holds the run here until `nextLevel()` (ADR-0017).
      send({
        type: 'levelCleared',
        level: hud.level,
        score: hud.score,
        nextTime: timeAfterLevel(hud.level, hud.mode),
      });
    }
    // The world moves on for the picture after the end, so the status changes exactly once. The
    // replay stops at the end too, so this one is the whole run, to watch it (#219).
    if (hud.status !== last.status && isRunOver(hud.status)) {
      send({ type: 'runEnded', result: game.result(), replay: game.replay() });
    }
    last = hud;
  });
}
