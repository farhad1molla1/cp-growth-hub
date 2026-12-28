import { describe, expect, it } from 'vitest';
import {
  parseTeamMembership,
  resolveAccessState,
} from '../../src/features/auth/access';
import {
  isLocalHost,
  readFirebaseClientConfig,
  shouldConnectEmulators,
} from '../../src/lib/firebase/config';
import { getFirebaseClient } from '../../src/lib/firebase/client';

describe('Firebase client configuration & emulator guard', () => {
  const validEnv = {
    VITE_FIREBASE_API_KEY: 'test-api-key',
    VITE_FIREBASE_AUTH_DOMAIN: 'demo-cp-growth-hub.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'demo-cp-growth-hub',
    VITE_FIREBASE_APP_ID: '1:123456789:web:abcdef',
    VITE_USE_FIREBASE_EMULATORS: 'true',
    VITE_FIREBASE_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099',
    VITE_FIREBASE_FIRESTORE_EMULATOR_HOST: '127.0.0.1',
    VITE_FIREBASE_FIRESTORE_EMULATOR_PORT: '8080',
  };

  it('loads valid emulator configuration and allows loopback host', () => {
    const config = readFirebaseClientConfig(validEnv);
    expect(config.projectId).toBe('demo-cp-growth-hub');
    expect(config.useEmulators).toBe(true);
    expect(shouldConnectEmulators(config)).toBe(true);
    expect(isLocalHost('127.0.0.1')).toBe(true);
    expect(isLocalHost('localhost')).toBe(true);
    expect(isLocalHost('prod.example.com')).toBe(false);
  });

  it('throws when required Firebase variables are missing', () => {
    expect(() => readFirebaseClientConfig({})).toThrow(
      /Missing required Firebase configuration/,
    );
  });

  it('refuses to connect Firestore Emulator to a non-local host', () => {
    expect(() =>
      readFirebaseClientConfig({
        ...validEnv,
        VITE_FIREBASE_FIRESTORE_EMULATOR_HOST: 'firestore.googleapis.com',
      }),
    ).toThrow(/non-local host/);
  });

  it('refuses to connect Auth Emulator to a non-local host', () => {
    expect(() =>
      readFirebaseClientConfig({
        ...validEnv,
        VITE_FIREBASE_AUTH_EMULATOR_URL: 'https://example.com:9099',
      }),
    ).toThrow(/non-local host/);
  });

  it('disables emulator connection when VITE_USE_FIREBASE_EMULATORS is not true', () => {
    const config = readFirebaseClientConfig({
      ...validEnv,
      VITE_USE_FIREBASE_EMULATORS: 'false',
    });
    expect(config.useEmulators).toBe(false);
    expect(shouldConnectEmulators(config)).toBe(false);
  });

  it('rejects invalid Firestore Emulator port', () => {
    expect(() =>
      readFirebaseClientConfig({
        ...validEnv,
        VITE_FIREBASE_FIRESTORE_EMULATOR_PORT: '99999',
      }),
    ).toThrow(/Invalid Firestore Emulator port/);
  });

  it('initializes singleton client explicitly with memory-only Firestore cache', () => {
    const config = readFirebaseClientConfig(validEnv);
    const first = getFirebaseClient(config);
    const second = getFirebaseClient(config);

    expect(first).toBe(second);
    expect(first.cacheMode).toBe('memory');
    expect(first.usingEmulators).toBe(true);
  });
});

describe('Auth & membership access resolution', () => {
  it('returns unauthenticated when user is null (including after sign-out)', () => {
    expect(
      resolveAccessState(null, {
        uid: 'u1',
        teamId: 'team-alpha',
        role: 'admin',
        status: 'active',
      }),
    ).toEqual({ state: 'unauthenticated' });
  });

  it('denies member access when email is not verified', () => {
    expect(
      resolveAccessState(
        { uid: 'u1', email: 'user@example.test', emailVerified: false },
        {
          uid: 'u1',
          teamId: 'team-alpha',
          role: 'member',
          status: 'active',
        },
      ),
    ).toEqual({
      state: 'unverified',
      uid: 'u1',
      email: 'user@example.test',
    });
  });

  it('denies access for verified non-member (no membership document)', () => {
    expect(
      resolveAccessState(
        { uid: 'u1', email: 'user@example.test', emailVerified: true },
        null,
      ),
    ).toEqual({
      state: 'non-member',
      uid: 'u1',
      email: 'user@example.test',
    });
  });

  it('denies access for removed membership even with verified email', () => {
    expect(
      resolveAccessState(
        { uid: 'u1', email: 'user@example.test', emailVerified: true },
        {
          uid: 'u1',
          teamId: 'team-alpha',
          role: 'member',
          status: 'removed',
        },
      ),
    ).toEqual({
      state: 'removed',
      uid: 'u1',
      email: 'user@example.test',
      teamId: 'team-alpha',
    });
  });

  it('grants active member and admin roles only from valid membership records', () => {
    expect(
      resolveAccessState(
        { uid: 'u1', email: 'member@example.test', emailVerified: true },
        {
          uid: 'u1',
          teamId: 'team-alpha',
          role: 'member',
          status: 'active',
        },
      ),
    ).toEqual({
      state: 'active-member',
      uid: 'u1',
      email: 'member@example.test',
      teamId: 'team-alpha',
      role: 'member',
    });

    expect(
      resolveAccessState(
        { uid: 'a1', email: 'admin@example.test', emailVerified: true },
        {
          uid: 'a1',
          teamId: 'team-alpha',
          role: 'admin',
          status: 'active',
        },
      ),
    ).toEqual({
      state: 'active-member',
      uid: 'a1',
      email: 'admin@example.test',
      teamId: 'team-alpha',
      role: 'admin',
    });
  });

  it('rejects malformed or escalated membership records', () => {
    expect(parseTeamMembership(undefined, 'u1')).toBeNull();
    expect(
      parseTeamMembership(
        { uid: 'other-uid', teamId: 't1', role: 'admin', status: 'active' },
        'u1',
      ),
    ).toBeNull();
    expect(
      parseTeamMembership(
        { uid: 'u1', teamId: 't1', role: 'superadmin', status: 'active' },
        'u1',
      ),
    ).toBeNull();
    expect(
      parseTeamMembership(
        { uid: 'u1', teamId: 't1', role: 'member', status: 'pending' },
        'u1',
      ),
    ).toBeNull();
    expect(
      parseTeamMembership(
        { uid: 'u1', teamId: '   ', role: 'member', status: 'active' },
        'u1',
      ),
    ).toBeNull();
  });
});
