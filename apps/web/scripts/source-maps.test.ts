// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { sentryOptionsOf } from './source-maps';

const UPLOAD = {
  SENTRY_ORG: 'buzzkill',
  SENTRY_PROJECT: 'web',
  SENTRY_AUTH_TOKEN: 'sntrys_token',
};

describe('sentryOptionsOf (ADR-0021)', () => {
  it('uploads the source maps of a build that has the token, and keeps none in the output', () => {
    expect(sentryOptionsOf(UPLOAD)).toMatchObject({
      org: 'buzzkill',
      project: 'web',
      authToken: 'sntrys_token',
      sourcemaps: { delete: true },
    });
  });

  it('sends Sentry nothing about the build but the maps: no telemetry and no release', () => {
    expect(sentryOptionsOf(UPLOAD)).toMatchObject({
      telemetry: false,
      release: { create: false, finalize: false },
    });
  });

  it.each(['SENTRY_ORG', 'SENTRY_PROJECT', 'SENTRY_AUTH_TOKEN'] as const)(
    'makes no source map without %s: every build but production',
    (name) => {
      expect(sentryOptionsOf({ ...UPLOAD, [name]: undefined })).toBeNull();
      expect(sentryOptionsOf({ ...UPLOAD, [name]: ' ' })).toBeNull();
    },
  );
});
