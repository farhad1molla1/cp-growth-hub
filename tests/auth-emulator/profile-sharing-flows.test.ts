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
  reload,
  sendEmailVerification,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  Timestamp,
  connectFirestoreEmulator,
  doc,
  getDoc,
  initializeFirestore,
  memoryLocalCache,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  getUserProfileState,
  saveUserDisplayNameAndSharing,
} from '../../src/features/account/profileService';
import { resolveIsolatedAuthEmulatorConfig } from './authEmulatorEnv';

const _emu = resolveIsolatedAuthEmulatorConfig();
const PROJECT_ID = _emu.projectId;
const AUTH_EMULATOR_URL = _emu.authEmulatorUrl;
const FIRESTORE_HOST = _emu.firestoreHost;
const FIRESTORE_PORT = _emu.firestorePort;
const TEAM_ID = 'team-profile-sharing-test';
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

async function getLatestVerifyCode(email: string): Promise<string> {
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`,
  );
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

async function createVerifiedUser(email: string): Promise<string> {
  const cred = await createUserWithEmailAndPassword(auth, email, TEST_PASSWORD);
  await sendEmailVerification(cred.user);
  const code = await getLatestVerifyCode(email);
  await applyActionCode(auth, code);
  await reload(cred.user);
  await cred.user.getIdToken(true);
  return cred.user.uid;
}

async function seedMembership(uid: string, status: 'active' | 'removed'): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(adminDb, 'teamMembers', uid), {
      uid,
      teamId: TEAM_ID,
      role: 'member',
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
    appId: '1:000000000000:web:demo000000000003',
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

describe('v0.2.3 Profile display name & consent sharing batch flows', () => {
  it('handles first-time creation (consent OFF), opt-in, and opt-out with deleteField atomically', async () => {
    const email = 'ada@example.test';
    const uid = await createVerifiedUser(email);
    await seedMembership(uid, 'active');

    // A. First-time profile creation with consent OFF
    const initial = await saveUserDisplayNameAndSharing(db, {
      uid,
      email,
      displayName: '  Ada Lovelace  ',
      shareDisplayName: false,
    });
    expect(initial).toEqual({
      displayName: 'Ada Lovelace',
      shareDisplayName: false,
      sharedDisplayName: null,
    });

    const userAfterCreate = await getDoc(doc(db, 'users', uid));
    const memberAfterCreate = await getDoc(doc(db, 'teamMembers', uid));
    expect(userAfterCreate.exists()).toBe(true);
    expect(userAfterCreate.data()).toMatchObject({
      uid,
      displayName: 'Ada Lovelace',
      emailNormalized: email,
      schemaVersion: 1,
    });
    expect(memberAfterCreate.data()?.['shareDisplayName']).toBe(false);
    expect('sharedDisplayName' in (memberAfterCreate.data() ?? {})).toBe(false);

    // B. Opt-in: enable sharing and read both docs back through SDK
    const optedIn = await saveUserDisplayNameAndSharing(db, {
      uid,
      email,
      displayName: 'Ada L.',
      shareDisplayName: true,
    });
    expect(optedIn).toEqual({
      displayName: 'Ada L.',
      shareDisplayName: true,
      sharedDisplayName: 'Ada L.',
    });

    const stateAfterOptIn = await getUserProfileState(db, uid);
    expect(stateAfterOptIn).toEqual({
      displayName: 'Ada L.',
      shareDisplayName: true,
      sharedDisplayName: 'Ada L.',
    });

    const userAfterOptIn = await getDoc(doc(db, 'users', uid));
    const memberAfterOptIn = await getDoc(doc(db, 'teamMembers', uid));
    expect(userAfterOptIn.data()?.['displayName']).toBe('Ada L.');
    expect(memberAfterOptIn.data()?.['shareDisplayName']).toBe(true);
    expect(memberAfterOptIn.data()?.['sharedDisplayName']).toBe('Ada L.');

    // C. Opt-out: disable sharing, ensure sharedDisplayName is actually deleted, private name intact
    const optedOut = await saveUserDisplayNameAndSharing(db, {
      uid,
      email,
      displayName: 'Ada L.',
      shareDisplayName: false,
    });
    expect(optedOut).toEqual({
      displayName: 'Ada L.',
      shareDisplayName: false,
      sharedDisplayName: null,
    });

    const userAfterOptOut = await getDoc(doc(db, 'users', uid));
    const memberAfterOptOut = await getDoc(doc(db, 'teamMembers', uid));
    expect(userAfterOptOut.data()?.['displayName']).toBe('Ada L.');
    expect(memberAfterOptOut.data()?.['shareDisplayName']).toBe(false);
    expect('sharedDisplayName' in (memberAfterOptOut.data() ?? {})).toBe(false);
  });

  it('rejects missing and removed team membership without creating users/{uid}', async () => {
    const missingEmail = 'nomember@example.test';
    const missingUid = await createVerifiedUser(missingEmail);

    await expect(
      saveUserDisplayNameAndSharing(db, {
        uid: missingUid,
        email: missingEmail,
        displayName: 'No Team',
        shareDisplayName: true,
      }),
    ).rejects.toThrow(/Active team membership is required/i);

    const missingUserDoc = await getDoc(doc(db, 'users', missingUid));
    expect(missingUserDoc.exists()).toBe(false);

    await signOut(auth);

    const removedEmail = 'removed@example.test';
    const removedUid = await createVerifiedUser(removedEmail);
    await seedMembership(removedUid, 'removed');

    await expect(
      saveUserDisplayNameAndSharing(db, {
        uid: removedUid,
        email: removedEmail,
        displayName: 'Removed User',
        shareDisplayName: true,
      }),
    ).rejects.toThrow(/Active team membership is required/i);

    const removedUserDoc = await getDoc(doc(db, 'users', removedUid));
    expect(removedUserDoc.exists()).toBe(false);
  });
});
