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
  ChallengeError,
  createChallenge,
  listChallenges,
  updateChallenge,
} from '../../src/features/challenges/challengeService';

import { resolveIsolatedAuthEmulatorConfig } from './authEmulatorEnv';
const _emu = resolveIsolatedAuthEmulatorConfig();
const PROJECT_ID = _emu.projectId;
const AUTH_EMULATOR_URL = _emu.authEmulatorUrl;
const FIRESTORE_HOST = _emu.firestoreHost;
const FIRESTORE_PORT = _emu.firestorePort;
const TEAM_A = 'team-alpha';
const TEAM_B = 'team-beta';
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

async function createVerifiedUser(email: string): Promise<string> {
  const cred = await createUserWithEmailAndPassword(auth, email, TEST_PASSWORD);
  await sendEmailVerification(cred.user);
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
    throw new Error(`No verification oobCode found for ${email}`);
  }
  await applyActionCode(auth, match.oobCode);
  await reload(cred.user);
  await cred.user.getIdToken(true);
  return cred.user.uid;
}

async function seedMembership(uid: string, teamId: string, role: 'admin' | 'member') {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(adminDb, 'teams', teamId), {
      teamId,
      name: teamId,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
    await setDoc(doc(adminDb, 'teamMembers', uid), {
      uid,
      teamId,
      role,
      status: 'active',
      joinedAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
  });
}

describe('Team Challenge core service flows (M3-A)', () => {
  beforeAll(async () => {
    const rules = readFileSync(resolve('firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules, host: FIRESTORE_HOST, port: FIRESTORE_PORT },
    });
    app = initializeApp({
      apiKey: 'demo-api-key',
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
      projectId: PROJECT_ID,
    });
    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_EMULATOR_URL, { disableWarnings: true });
    db = initializeFirestore(app, { localCache: memoryLocalCache() });
    connectFirestoreEmulator(db, FIRESTORE_HOST, FIRESTORE_PORT);
  });

  afterAll(async () => {
    await signOut(auth);
    await deleteApp(app);
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await signOut(auth);
    await clearAuthEmulator();
    await testEnv.clearFirestore();
  });

  it('creates challenge + zeroed counts atomically and rejects invalid/unauth input', async () => {
    // Missing actorUid rejected before Firestore write
    await expect(
      createChallenge(db, {
        teamId: TEAM_A,
        actorUid: '',
        title: 'Valid',
        platform: 'codeforces',
        note: 'Good problem.',
      }),
    ).rejects.toThrow(ChallengeError);

    const uid = await createVerifiedUser('creator@example.test');
    await seedMembership(uid, TEAM_A, 'member');

    // Invalid inputs rejected cleanly
    await expect(
      createChallenge(db, {
        teamId: TEAM_A,
        actorUid: uid,
        title: '   ',
        platform: 'codeforces',
        note: 'Good problem.',
      }),
    ).rejects.toThrow(ChallengeError);
    await expect(
      createChallenge(db, {
        teamId: TEAM_A,
        actorUid: uid,
        title: 'Valid',
        url: 'javascript:alert(1)',
        platform: 'codeforces',
        note: 'Good problem.',
      }),
    ).rejects.toThrow(ChallengeError);
    await expect(
      createChallenge(db, {
        teamId: TEAM_A,
        actorUid: uid,
        title: 'Valid',
        platform: 'vjudge' as 'other',
        note: 'Good problem.',
      }),
    ).rejects.toThrow(ChallengeError);
    await expect(
      createChallenge(db, {
        teamId: TEAM_A,
        actorUid: uid,
        title: 'Valid',
        platform: 'cses',
        note: '   ',
      }),
    ).rejects.toThrow(ChallengeError);

    const result = await createChallenge(db, {
      teamId: TEAM_A,
      actorUid: uid,
      title: 'Binary Lifting Drill',
      url: 'https://cses.fi/problemset/task/1687',
      platform: 'cses',
      note: 'Classic ancestor query problem.',
      difficulty: '1600',
    });

    expect(result.id.length).toBeGreaterThan(0);
    expect(result.challenge.status).toBe('active');
    expect(result.challenge.outcome).toBe('');

    const chalSnap = await getDoc(doc(db, 'teams', TEAM_A, 'challenges', result.id));
    expect(chalSnap.exists()).toBe(true);
    expect(chalSnap.data()?.['createdBy']).toBe(uid);
    expect(chalSnap.data()?.['schemaVersion']).toBe(1);
    expect(chalSnap.data()?.['endedAt']).toBeNull();

    const countsSnap = await getDoc(
      doc(db, 'teams', TEAM_A, 'challenges', result.id, 'meta', 'counts'),
    );
    expect(countsSnap.exists()).toBe(true);
    expect(countsSnap.data()?.['interestedCount']).toBe(0);
    expect(countsSnap.data()?.['tryingCount']).toBe(0);
    expect(countsSnap.data()?.['solvedCount']).toBe(0);
  });

  it('lists challenges with empty result, team isolation, status filter, timestamps, and limit', async () => {
    const uid = await createVerifiedUser('member@example.test');
    await seedMembership(uid, TEAM_A, 'member');

    // Empty result
    expect(await listChallenges(db, TEAM_A)).toEqual([]);

    const c1 = await createChallenge(db, {
      teamId: TEAM_A,
      actorUid: uid,
      title: 'First Challenge',
      platform: 'atcoder',
      note: 'Note 1',
    });
    const c2 = await createChallenge(db, {
      teamId: TEAM_A,
      actorUid: uid,
      title: 'Second Challenge',
      platform: 'leetcode',
      note: 'Note 2',
    });

    // Seed a Team B challenge that must never appear
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(adminDb, 'teams', TEAM_B, 'challenges', 'other-c'), {
        teamId: TEAM_B,
        createdBy: 'other-uid',
        title: 'Other Team',
        url: '',
        platform: 'other',
        note: 'Other note',
        difficulty: '',
        status: 'active',
        outcome: '',
        createdAt: now,
        updatedAt: now,
        endedAt: null,
        schemaVersion: 1,
      });
    });

    const all = await listChallenges(db, TEAM_A);
    expect(all.map((c) => c.id)).toContain(c1.id);
    expect(all.map((c) => c.id)).toContain(c2.id);
    expect(all.every((c) => c.teamId === TEAM_A)).toBe(true);
    expect(all.every((c) => typeof c.createdAtMs === 'number')).toBe(true);

    const limited = await listChallenges(db, TEAM_A, {
      status: 'active',
      maxResults: 1,
    });
    expect(limited).toHaveLength(1);
    expect(limited[0]?.status).toBe('active');
  });

  it('updates active challenge fields only and rejects invalid input or missing doc', async () => {
    const uid = await createVerifiedUser('editor@example.test');
    await seedMembership(uid, TEAM_A, 'member');

    const created = await createChallenge(db, {
      teamId: TEAM_A,
      actorUid: uid,
      title: 'Original Title',
      platform: 'codeforces',
      note: 'Original note.',
      difficulty: '1200',
    });

    const beforeSnap = await getDoc(
      doc(db, 'teams', TEAM_A, 'challenges', created.id),
    );
    const beforeUpdatedMs = beforeSnap.data()?.['updatedAt'].toMillis() as number;

    await updateChallenge(db, TEAM_A, created.id, {
      title: 'Edited Title',
      url: 'https://codeforces.com/problemset/problem/1000/A',
      platform: 'codechef',
      note: 'Updated note.',
      difficulty: 'Div. 2 C',
    });

    const afterSnap = await getDoc(
      doc(db, 'teams', TEAM_A, 'challenges', created.id),
    );
    const afterData = afterSnap.data()!;
    expect(afterData['title']).toBe('Edited Title');
    expect(afterData['platform']).toBe('codechef');
    expect(afterData['difficulty']).toBe('Div. 2 C');
    expect(afterData['status']).toBe('active');
    expect(afterData['createdBy']).toBe(uid);
    expect(afterData['outcome']).toBe('');
    expect(afterData['endedAt']).toBeNull();
    expect(afterData['updatedAt'].toMillis()).toBeGreaterThanOrEqual(
      beforeUpdatedMs,
    );

    // Invalid value rejected
    await expect(
      updateChallenge(db, TEAM_A, created.id, {
        title: '   ',
        platform: 'codechef',
        note: 'Valid',
      }),
    ).rejects.toThrow(ChallengeError);

    // Missing challenge rejects clearly
    await expect(
      updateChallenge(db, TEAM_A, 'does-not-exist', {
        title: 'Valid',
        platform: 'codechef',
        note: 'Valid',
      }),
    ).rejects.toThrow();
  });
});
