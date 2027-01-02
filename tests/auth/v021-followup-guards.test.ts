import { describe, expect, it } from 'vitest';
import { isPermissionDeniedError } from '../../src/features/auth/authHelpers';
import { resolveIsolatedE2eEmulatorConfig } from '../e2e/e2eEmulatorEnv';

const VALID_E2E_ENV = {
  GCLOUD_PROJECT: 'demo-cp-growth-hub-e2e',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8090',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9101',
};

describe('v0.2.1 follow-up hardening guards', () => {
  it('accepts strictly valid isolated E2E emulator env', () => {
    expect(resolveIsolatedE2eEmulatorConfig(VALID_E2E_ENV)).toEqual({
      projectId: 'demo-cp-growth-hub-e2e',
      firestoreEmulatorUrl: 'http://127.0.0.1:8090',
      authEmulatorUrl: 'http://127.0.0.1:9101',
    });
  });

  it('refuses missing env vars, non-loopback hosts, forbidden ports, and wrong projects', () => {
    expect(() => resolveIsolatedE2eEmulatorConfig({})).toThrow(/FIRESTORE_EMULATOR_HOST/);
    expect(() =>
      resolveIsolatedE2eEmulatorConfig({
        ...VALID_E2E_ENV,
        FIREBASE_AUTH_EMULATOR_HOST: '',
      }),
    ).toThrow(/FIREBASE_AUTH_EMULATOR_HOST/);
    expect(() =>
      resolveIsolatedE2eEmulatorConfig({
        ...VALID_E2E_ENV,
        FIRESTORE_EMULATOR_HOST: 'example.com:8090',
      }),
    ).toThrow(/non-loopback/);
    expect(() =>
      resolveIsolatedE2eEmulatorConfig({
        ...VALID_E2E_ENV,
        FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
      }),
    ).toThrow(/8080/);
    expect(() =>
      resolveIsolatedE2eEmulatorConfig({
        ...VALID_E2E_ENV,
        FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      }),
    ).toThrow(/9099/);
    for (const badProject of [
      'cp-growth-hub',
      'demo-cp-growth-hub',
      'demo-cp-growth-hub-rules',
      'demo-cp-growth-hub-auth-test',
      '',
    ]) {
      expect(() =>
        resolveIsolatedE2eEmulatorConfig({
          ...VALID_E2E_ENV,
          GCLOUD_PROJECT: badProject,
        }),
      ).toThrow(/Refused E2E test run/);
    }
  });

  it('matches only permission-denied error codes', () => {
    expect(isPermissionDeniedError({ code: 'permission-denied' })).toBe(true);
    expect(isPermissionDeniedError({ code: 'unavailable' })).toBe(false);
    expect(isPermissionDeniedError({ code: 'auth/network-request-failed' })).toBe(false);
    expect(isPermissionDeniedError(new Error('permission-denied'))).toBe(false);
    expect(isPermissionDeniedError(null)).toBe(false);
  });
});
