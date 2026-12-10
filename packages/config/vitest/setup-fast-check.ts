// Gives every property-based test of a project the seed of `fastCheckSeed`: fixed in CI, random
// on a machine of our own, and the one of FC_SEED to replay a failure. `fc.assert`, which
// `@fast-check/vitest` calls, reads this global configuration.
import { fc } from '@fast-check/vitest';

import { fastCheckSeed } from './fast-check';

const seed = fastCheckSeed(process.env);
if (seed !== undefined) {
  fc.configureGlobal({ ...fc.readConfigureGlobal(), seed });
}
