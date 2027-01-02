import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  applyActionCode,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  Timestamp,
  connectFirestoreEmulator,
  doc,
  initializeFirestore,
  memoryLocalCache,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  fetchTeamMembership,
  resolveAccessState,
} from '../../src/features/auth/access';

import { resolveIsolatedAuthEmulatorConfig } from './authEmulatorEnv';
const _emu = resolveIsolatedAuthEmulatorConfig();
const PROJECT_ID = _emu.projectId;
const AUTH_EMULATOR_URL = _emu.authEmulatorUrl;
const FIRESTORE_HOST = _emu.firestoreHost;
const FIRESTORE_PORT = _emu.firestorePort;
const TEAM_ID = 'team-alpha';
const TEST_PASSWORD = 'TestPassword-123!';

let testEnv: RulesTestEnvironment;
let app: FirebaseApp;
let auth: Auth;
let db: Firestore;

interface OobCodeEntry {
  email?: string;
  requestType?: string;
  oobCode?: string;
}

async function clearAuthEmulator(): Promise<void> {
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/accounts`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    throw new Error(`Failed to clear Auth Emulator accounts: ${res.status}`);
  }
}

async function getLatestVerificationCode(email: string): Promise<string> {
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`,
  );
  if (!res.ok) {
    throw new Error(`Failed to read Auth Emulator oobCodes: ${res.status}`);
  }
  const data = (await res.json()) as { oobCodes?: OobCodeEntry[] };
  const match = (data.oobCodes ?? [])
    .reverse()
    .find(
      (entry) =>
        entry.email?.toLowerCase() === email.toLowerCase() &&
        entry.requestType === 'VERIFY_EMAIL' &&
        typeof entry.oobCode === 'string',
    );
  if (!match?.oobCode) {
    throw new Error(`No VERIFY_EMAIL oobCode found for ${email}`);
  }
  return match.oobCode;
}

async function seedMembership(
  uid: string,
  role: 'admin' | 'member',
  status: 'active' | 'removed',
): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(adminDb, 'teamMembers', uid), {
      uid,
      teamId: TEAM_ID,
      role,
      status,
      joinedAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
  });
}

beforeAll(async () => {
  const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: FIRESTORE_HOST,
      port: FIRESTORE_PORT,
    },
  });

  app = initializeApp({
    apiKey: 'demo-api-key',
    authDomain: `${PROJECT_ID}.firebaseapp.com`,
    projectId: PROJECT_ID,
    appId: '1:000000000000:web:demo000000000000',
  });
  auth = getAuth(app);
  db = initializeFirestore(app, {
    localCache: memoryLocalCache(),
  });
  connectAuthEmulator(auth, AUTH_EMULATOR_URL, { disableWarnings: true });
  connectFirestoreEmulator(db, FIRESTORE_HOST, FIRESTORE_PORT);
});

beforeEach(async () => {
  await signOut(auth);
  await clearAuthEmulator();
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await signOut(auth);
  await clearAuthEmulator();
  await testEnv.clearFirestore();
  await deleteApp(app);
  await testEnv.cleanup();
});

describe('Auth & Firestore Emulator integration flows', () => {
  it('signs in with email/password, notifies auth listener, and clears on sign-out', async () => {
    const email = 'listener@example.test';
    await createUserWithEmailAndPassword(auth, email, TEST_PASSWORD);
    await signOut(auth);

    const observed: Array<string | null> = [];
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      observed.push(user ? user.uid : null);
    });

    try {
      const cred = await signInWithEmailAndPassword(auth, email, TEST_PASSWORD);
      expect(cred.user.email).toBe(email);
      expect(cred.user.emailVerified).toBe(false);

      await signOut(auth);
      expect(auth.currentUser).toBeNull();
      expect(observed).toContain(cred.user.uid);
      expect(observed[observed.length - 1]).toBeNull();
    } finally {
      unsubscribe();
    }
  });

  it('keeps unverified user denied, then unlocks after Emulator verification + reload', async () => {
    const email = 'verify-flow@example.test';
    const cred = await createUserWithEmailAndPassword(auth, email, TEST_PASSWORD);
    const uid = cred.user.uid;
    await seedMembership(uid, 'member', 'active');

    // Before verification: access must remain unverified.
    expect(cred.user.emailVerified).toBe(false);
    const before = resolveAccessState(
      {
        uid,
        email: cred.user.email,
        emailVerified: cred.user.emailVerified,
      },
      null,
    );
    expect(before.state).toBe('unverified');

    // Verify via Auth Emulator OOB code (no real email delivery).
    await sendEmailVerification(cred.user);
    const oobCode = await getLatestVerificationCode(email);
    await applyActionCode(auth, oobCode);
    await reload(cred.user);

    expect(auth.currentUser?.emailVerified).toBe(true);

    const membership = await fetchTeamMembership(db, uid);
    const after = resolveAccessState(
      {
        uid,
        email: auth.currentUser?.email ?? null,
        emailVerified: Boolean(auth.currentUser?.emailVerified),
      },
      membership,
    );
    expect(after).toEqual({
      state: 'active-member',
      uid,
      email,
      teamId: TEAM_ID,
      role: 'member',
    });
  });

  it('resolves verified non-member, active member, active admin, and removed member via rules', async () => {
    const cases: Array<{
      email: string;
      seed?: { role: 'admin' | 'member'; status: 'active' | 'removed' };
      expectedState: string;
      expectedRole?: 'admin' | 'member';
    }> = [
      { email: 'nonmember@example.test', expectedState: 'non-member' },
      {
        email: 'member@example.test',
        seed: { role: 'member', status: 'active' },
        expectedState: 'active-member',
        expectedRole: 'member',
      },
      {
        email: 'admin@example.test',
        seed: { role: 'admin', status: 'active' },
        expectedState: 'active-member',
        expectedRole: 'admin',
      },
      {
        email: 'removed@example.test',
        seed: { role: 'member', status: 'removed' },
        expectedState: 'removed',
      },
    ];

    for (const c of cases) {
      const cred = await createUserWithEmailAndPassword(
        auth,
        c.email,
        TEST_PASSWORD,
      );
      await sendEmailVerification(cred.user);
      const oobCode = await getLatestVerificationCode(c.email);
      await applyActionCode(auth, oobCode);
      await reload(cred.user);

      if (c.seed) {
        await seedMembership(cred.user.uid, c.seed.role, c.seed.status);
      }

      const membership = await fetchTeamMembership(db, cred.user.uid);
      const resolved = resolveAccessState(
        {
          uid: cred.user.uid,
          email: auth.currentUser?.email ?? null,
          emailVerified: Boolean(auth.currentUser?.emailVerified),
        },
        membership,
      );

      expect(resolved.state).toBe(c.expectedState);
      if (resolved.state === 'active-member' && c.expectedRole) {
        expect(resolved.role).toBe(c.expectedRole);
      }

      await signOut(auth);
      expect(resolveAccessState(null, membership)).toEqual({
        state: 'unauthenticated',
      });
    }
  });
});
