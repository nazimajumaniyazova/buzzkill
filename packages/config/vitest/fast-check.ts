/** The seed of every property-based test in CI: any fixed integer does; this one is the year. */
export const CI_SEED = 2026;

type Env = Readonly<Record<string, string | undefined>>;

/**
 * The seed fast-check starts from (docs/testing.md).
 *
 * - **On a machine of our own,** none: each run tries new examples, so the properties keep
 *   looking for a counterexample.
 * - **In CI,** `CI_SEED`: a build is red only for a change of its own, never for a new example
 *   that an unrelated pull request happened to draw.
 * - **`FC_SEED`,** anywhere, replays a failure: fast-check prints the seed of every failing
 *   property, and the counterexample it found becomes an example of the test.
 */
export function fastCheckSeed(env: Env): number | undefined {
  const replay = env['FC_SEED'];
  if (replay !== undefined) {
    if (!/^-?\d+$/.test(replay) || !Number.isSafeInteger(Number(replay))) {
      throw new Error(`FC_SEED must be an integer, the seed fast-check printed; got "${replay}".`);
    }
    return Number(replay);
  }
  return env['CI'] === undefined ? undefined : CI_SEED;
}
