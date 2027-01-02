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
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  initializeFirestore,
  memoryLocalCache,
  setDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ChallengeError,
  closeChallenge,
  completeChallenge,
  createChallenge,
  deleteChallengeAsAdmin,
  joinChallenge,
} from '../../src/features/challenges/challengeService';
import { challengeDeleteAuditId } from '../../src/features/challenges/challengeValidation';

import { resolveIsolatedAuthEmulatorConfig } from './authEmulatorEnv';
const _emu = resolveIsolatedAuthEmulatorConfig();
const PROJECT_ID = _emu.projectId;
const AUTH_EMULATOR_URL = _emu.authEmulatorUrl;
const FIRESTORE_HOST = _emu.firestoreHost;
const FIRESTORE_PORT = _emu.firestorePort;
const TEAM_A = 'team-alpha';
const TEST_PASSWORD = 'TestPassword-123!';

let testEnv: RulesTestEnvironment;
const createdApps: FirebaseApp[] = [];

interface OobCodeEntry {
  email?: string;
  requestType?: string;
  oobCode?: string;
}

interface TestClient {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  uid: string;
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

async function createClient(name: string, email: string): Promise<TestClient> {
  const app = initializeApp(
    {
      apiKey: 'demo-api-key',
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
      projectId: PROJECT_ID,
    },
    name,
  );
  createdApps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, AUTH_EMULATOR_URL, { disableWarnings: true });
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  connectFirestoreEmulator(db, FIRESTORE_HOST, FIRESTORE_PORT);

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

  return { app, auth, db, uid: cred.user.uid };
}

async function disposeClients(): Promise<void> {
  while (createdApps.length > 0) {
    const app = createdApps.pop()!;
    try {
      await signOut(getAuth(app));
    } catch {
      // Ignore already signed-out state during cleanup.
    }
    await deleteApp(app);
  }
}

async function seedTeamAndMembers(
  members: Array<{ uid: string; role: 'admin' | 'member' }>,
): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(adminDb, 'teams', TEAM_A), {
      teamId: TEAM_A,
      name: 'Alpha Team',
      createdBy: members[0]!.uid,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
    for (const m of members) {
      await setDoc(doc(adminDb, 'teamMembers', m.uid), {
        uid: m.uid,
        teamId: TEAM_A,
        role: m.role,
        status: 'active',
        joinedAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
    }
  });
}

describe('Team Challenge lifecycle & Admin deletion flows (M3-C)', () => {
  beforeAll(async () => {
    const rules = readFileSync(resolve('firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules, host: FIRESTORE_HOST, port: FIRESTORE_PORT },
    });
  });

  afterAll(async () => {
    await disposeClients();
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await disposeClients();
    await clearAuthEmulator();
    await testEnv.clearFirestore();
  });

  it('allows creator and Admin to complete/close active challenges, blocks others and reopening', async () => {
    const admin = await createClient('lc-admin', 'admin@example.test');
    const creator = await createClient('lc-creator', 'creator@example.test');
    const other = await createClient('lc-other', 'other@example.test');
    await seedTeamAndMembers([
      { uid: admin.uid, role: 'admin' },
      { uid: creator.uid, role: 'member' },
      { uid: other.uid, role: 'member' },
    ]);

    const c1 = await createChallenge(creator.db, {
      teamId: TEAM_A,
      actorUid: creator.uid,
      title: 'Complete Me',
      platform: 'codeforces',
      note: 'Good DP problem.',
    });
    const c2 = await createChallenge(creator.db, {
      teamId: TEAM_A,
      actorUid: creator.uid,
      title: 'Close Me',
      platform: 'cses',
      note: 'Graph problem.',
    });
    const c3 = await createChallenge(creator.db, {
      teamId: TEAM_A,
      actorUid: creator.uid,
      title: 'Admin Complete',
      platform: 'atcoder',
      note: 'Math problem.',
    });

    // Invalid outcome rejected
    await expect(
      completeChallenge(creator.db, TEAM_A, c1.id, creator.uid, 'x'.repeat(1001)),
    ).rejects.toThrow(ChallengeError);

    // Unrelated member cannot complete/close
    await expect(
      completeChallenge(other.db, TEAM_A, c1.id, other.uid, 'nope'),
    ).rejects.toThrow();
    await expect(
      closeChallenge(other.db, TEAM_A, c2.id, other.uid, 'nope'),
    ).rejects.toThrow();

    // Creator completes c1 & closes c2
    await completeChallenge(creator.db, TEAM_A, c1.id, creator.uid, 'Solved via greedy.');
    await closeChallenge(creator.db, TEAM_A, c2.id, creator.uid, '');
    // Admin completes c3
    await completeChallenge(admin.db, TEAM_A, c3.id, admin.uid, 'Editorial reviewed.');

    const s1 = (await getDoc(doc(admin.db, 'teams', TEAM_A, 'challenges', c1.id))).data()!;
    expect(s1['status']).toBe('completed');
    expect(s1['outcome']).toBe('Solved via greedy.');
    expect(s1['endedAt']).toBeTruthy();
    expect(s1['updatedAt']).toBeTruthy();

    const s2 = (await getDoc(doc(admin.db, 'teams', TEAM_A, 'challenges', c2.id))).data()!;
    expect(s2['status']).toBe('closed');
    expect(s2['outcome']).toBe('');
    expect(s2['endedAt']).toBeTruthy();

    // Repeated completion/closure rejected
    await expect(
      completeChallenge(admin.db, TEAM_A, c1.id, admin.uid, 'again'),
    ).rejects.toThrow(ChallengeError);
    await expect(
      closeChallenge(admin.db, TEAM_A, c2.id, admin.uid, 'again'),
    ).rejects.toThrow(ChallengeError);
  });

  it('deletes active, completed, and closed challenges; blocks non-Admin; creates exact top-level audit once', async () => {
    const admin = await createClient('del-admin', 'dadmin@example.test');
    const creator = await createClient('del-creator', 'dcreator@example.test');
    await seedTeamAndMembers([
      { uid: admin.uid, role: 'admin' },
      { uid: creator.uid, role: 'member' },
    ]);

    const cActive = await createChallenge(creator.db, {
      teamId: TEAM_A,
      actorUid: creator.uid,
      title: 'Delete Active',
      platform: 'codeforces',
      note: 'Active note.',
    });
    const cCompleted = await createChallenge(creator.db, {
      teamId: TEAM_A,
      actorUid: creator.uid,
      title: 'Delete Completed',
      platform: 'leetcode',
      note: 'Completed note.',
    });
    const cClosed = await createChallenge(creator.db, {
      teamId: TEAM_A,
      actorUid: creator.uid,
      title: 'Delete Closed',
      platform: 'cses',
      note: 'Closed note.',
    });

    await completeChallenge(creator.db, TEAM_A, cCompleted.id, creator.uid, 'Done');
    await closeChallenge(creator.db, TEAM_A, cClosed.id, creator.uid, '');

    // Non-admin creator cannot delete
    await expect(
      deleteChallengeAsAdmin(creator.db, TEAM_A, cActive.id, creator.uid),
    ).rejects.toThrow(ChallengeError);

    for (const c of [cActive, cCompleted, cClosed]) {
      await deleteChallengeAsAdmin(admin.db, TEAM_A, c.id, admin.uid);

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        expect(
          (await getDoc(doc(db, 'teams', TEAM_A, 'challenges', c.id))).exists(),
        ).toBe(false);
        expect(
          (await getDoc(doc(db, 'teams', TEAM_A, 'challenges', c.id, 'meta', 'counts'))).exists(),
        ).toBe(false);
      });

      const expectedAuditId = challengeDeleteAuditId(TEAM_A, c.id);
      const auditSnap = await getDoc(doc(admin.db, 'auditLogs', expectedAuditId));
      expect(auditSnap.exists()).toBe(true);
      expect(auditSnap.data()).toMatchObject({
        teamId: TEAM_A,
        actorUid: admin.uid,
        action: 'challenge_deleted',
        targetType: 'team_challenge',
        targetId: c.id,
        schemaVersion: 1,
      });

      // Repeated deletion on already-deleted challenge throws clear not-found
      await expect(
        deleteChallengeAsAdmin(admin.db, TEAM_A, c.id, admin.uid),
      ).rejects.toThrow(ChallengeError);
    }
  });

  it('drains >400 participants across multiple bounded batches, resumes deleting state, and blocks joins during deleting', async () => {
    const admin = await createClient('bulk-admin', 'badmin@example.test');
    const admin2 = await createClient('bulk-admin2', 'badmin2@example.test');
    const member = await createClient('bulk-member', 'bmember@example.test');
    await seedTeamAndMembers([
      { uid: admin.uid, role: 'admin' },
      { uid: admin2.uid, role: 'admin' },
      { uid: member.uid, role: 'member' },
    ]);

    const c = await createChallenge(admin.db, {
      teamId: TEAM_A,
      actorUid: admin.uid,
      title: 'Bulk Cleanup Challenge',
      platform: 'codeforces',
      note: 'Testing >400 participant drain.',
    });

    // Seed 405 participant docs + simulate challenge already in 'deleting' state
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
      const total = 405;
      for (let start = 0; start < total; start += 400) {
        const batch = writeBatch(db);
        const end = Math.min(start + 400, total);
        for (let i = start; i < end; i += 1) {
          const uid = `seed-user-${i}`;
          batch.set(
            doc(db, 'teams', TEAM_A, 'challenges', c.id, 'participants', uid),
            { uid, status: 'interested', joinedAt: now, updatedAt: now },
          );
        }
        await batch.commit();
      }
      await setDoc(
        doc(db, 'teams', TEAM_A, 'challenges', c.id),
        { status: 'deleting', updatedAt: now },
        { merge: true },
      );
    });

    // Participation rejected during 'deleting' (Rules deny ordinary member read on deleting challenge)
    await expect(
      joinChallenge(member.db, TEAM_A, c.id, member.uid),
    ).rejects.toThrow();

    // Second Admin resumes cleanup across two batches (400 + 5) and finalizes
    await deleteChallengeAsAdmin(admin2.db, TEAM_A, c.id, admin2.uid);

    // Verify 0 participant docs remain, parent & counts deleted, audit created
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const remaining = await getDocs(
        collection(db, 'teams', TEAM_A, 'challenges', c.id, 'participants'),
      );
      expect(remaining.empty).toBe(true);
    });
    expect(
      (await getDoc(doc(admin2.db, 'teams', TEAM_A, 'challenges', c.id))).exists(),
    ).toBe(false);
    expect(
      (await getDoc(doc(admin2.db, 'auditLogs', challengeDeleteAuditId(TEAM_A, c.id)))).exists(),
    ).toBe(true);
  });

  it('fails clearly when meta/counts is missing during deletion finalization', async () => {
    const admin = await createClient('mc-admin', 'mcadmin@example.test');
    await seedTeamAndMembers([{ uid: admin.uid, role: 'admin' }]);

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(db, 'teams', TEAM_A, 'challenges', 'no-counts-del'), {
        teamId: TEAM_A,
        createdBy: admin.uid,
        title: 'Missing Counts',
        url: '',
        platform: 'other',
        note: 'No counts doc.',
        difficulty: '',
        status: 'deleting',
        outcome: '',
        createdAt: now,
        updatedAt: now,
        endedAt: null,
        schemaVersion: 1,
      });
    });

    await expect(
      deleteChallengeAsAdmin(admin.db, TEAM_A, 'no-counts-del', admin.uid),
    ).rejects.toThrow(ChallengeError);
  });
});
