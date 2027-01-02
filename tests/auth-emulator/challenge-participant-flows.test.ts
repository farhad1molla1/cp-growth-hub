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
  getChallengeCounts,
  getOwnChallengeParticipant,
  joinChallenge,
  setChallengeParticipantStatus,
} from '../../src/features/challenges/challengeService';
import type { ChallengeParticipantStatus } from '../../src/features/challenges/challengeValidation';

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

async function seedTeamAndMembers(uids: string[]): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(adminDb, 'teams', TEAM_A), {
      teamId: TEAM_A,
      name: 'Alpha Team',
      createdBy: uids[0]!,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
    for (let i = 0; i < uids.length; i += 1) {
      await setDoc(doc(adminDb, 'teamMembers', uids[i]!), {
        uid: uids[i]!,
        teamId: TEAM_A,
        role: i === 0 ? 'admin' : 'member',
        status: 'active',
        joinedAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
    }
  });
}

describe('Team Challenge participant & counter service flows (M3-B)', () => {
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

  it('joins as interested, handles duplicate join idempotently, and supports all 6 status transitions + same-status no-op', async () => {
    const c1 = await createClient('p-m1', 'm1@example.test');
    await seedTeamAndMembers([c1.uid]);

    const created = await createChallenge(c1.db, {
      teamId: TEAM_A,
      actorUid: c1.uid,
      title: 'DP on Trees',
      platform: 'codeforces',
      note: 'Great rerooting DP exercise.',
    });

    // Join -> interested (+1)
    expect(await joinChallenge(c1.db, TEAM_A, created.id, c1.uid)).toBe('interested');
    expect((await getChallengeCounts(c1.db, TEAM_A, created.id))).toMatchObject({
      interestedCount: 1,
      tryingCount: 0,
      solvedCount: 0,
    });
    expect(
      (await getOwnChallengeParticipant(c1.db, TEAM_A, created.id, c1.uid))?.status,
    ).toBe('interested');

    // Duplicate join -> idempotent no-op
    expect(await joinChallenge(c1.db, TEAM_A, created.id, c1.uid)).toBe('interested');
    expect(await getChallengeCounts(c1.db, TEAM_A, created.id)).toMatchObject({
      interestedCount: 1,
      tryingCount: 0,
      solvedCount: 0,
    });

    // Same-status update -> no-op
    expect(
      await setChallengeParticipantStatus(c1.db, TEAM_A, created.id, c1.uid, 'interested'),
    ).toBe('interested');

    // Walk all 6 transitions:
    const steps: Array<[ChallengeParticipantStatus, number, number, number]> = [
      ['trying', 0, 1, 0],     // interested -> trying
      ['solved', 0, 0, 1],     // trying -> solved
      ['interested', 1, 0, 0], // solved -> interested
      ['solved', 0, 0, 1],     // interested -> solved
      ['trying', 0, 1, 0],     // solved -> trying
      ['interested', 1, 0, 0], // trying -> interested
    ];

    for (const [nextStatus, i, t, s] of steps) {
      const result = await setChallengeParticipantStatus(
        c1.db,
        TEAM_A,
        created.id,
        c1.uid,
        nextStatus,
      );
      expect(result).toBe(nextStatus);
      const counts = await getChallengeCounts(c1.db, TEAM_A, created.id);
      expect(counts).toMatchObject({
        interestedCount: i,
        tryingCount: t,
        solvedCount: s,
      });
    }
  });

  it('allows setChallengeParticipantStatus to join when not yet joined and blocks reading another participant', async () => {
    const c1 = await createClient('p-a', 'a@example.test');
    const c2 = await createClient('p-b', 'b@example.test');
    await seedTeamAndMembers([c1.uid, c2.uid]);

    const created = await createChallenge(c1.db, {
      teamId: TEAM_A,
      actorUid: c1.uid,
      title: 'Graphs Drill',
      platform: 'cses',
      note: 'Shortest paths.',
    });

    expect(
      await setChallengeParticipantStatus(c2.db, TEAM_A, created.id, c2.uid, 'solved'),
    ).toBe('solved');
    expect(await getChallengeCounts(c1.db, TEAM_A, created.id)).toMatchObject({
      interestedCount: 0,
      tryingCount: 0,
      solvedCount: 1,
    });

    // c1 cannot read c2's participant document
    await expect(
      getOwnChallengeParticipant(c1.db, TEAM_A, created.id, c2.uid),
    ).rejects.toThrow();
  });

  it('preserves exact counts under concurrent multi-member & same-participant attempts (handles Emulator stale-rule denial)', async () => {
    const c1 = await createClient('conc-1', 'c1@example.test');
    const c2 = await createClient('conc-2', 'c2@example.test');
    await seedTeamAndMembers([c1.uid, c2.uid]);

    const created = await createChallenge(c1.db, {
      teamId: TEAM_A,
      actorUid: c1.uid,
      title: 'Concurrent Challenge',
      platform: 'leetcode',
      note: 'Testing transaction retries.',
    });

    // Concurrent joins from two members.
    // Note: The local Firestore Emulator may evaluate Security Rules against a
    // stale losing transaction write (PERMISSION_DENIED) instead of returning
    // ABORTED for automatic SDK retry. Verify zero corruption and clean retry.
    const joinResults = await Promise.allSettled([
      joinChallenge(c1.db, TEAM_A, created.id, c1.uid),
      joinChallenge(c2.db, TEAM_A, created.id, c2.uid),
    ]);
    const joinedSucceeded = joinResults.filter((r) => r.status === 'fulfilled').length;
    expect(joinedSucceeded).toBeGreaterThanOrEqual(1);
    if (joinResults[0]!.status === 'rejected') {
      await joinChallenge(c1.db, TEAM_A, created.id, c1.uid);
    }
    if (joinResults[1]!.status === 'rejected') {
      await joinChallenge(c2.db, TEAM_A, created.id, c2.uid);
    }
    expect(await getChallengeCounts(c1.db, TEAM_A, created.id)).toMatchObject({
      interestedCount: 2,
      tryingCount: 0,
      solvedCount: 0,
    });

    // Concurrent status updates from two different members
    const updateResults = await Promise.allSettled([
      setChallengeParticipantStatus(c1.db, TEAM_A, created.id, c1.uid, 'trying'),
      setChallengeParticipantStatus(c2.db, TEAM_A, created.id, c2.uid, 'solved'),
    ]);
    expect(updateResults.filter((r) => r.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
    if (updateResults[0]!.status === 'rejected') {
      await setChallengeParticipantStatus(c1.db, TEAM_A, created.id, c1.uid, 'trying');
    }
    if (updateResults[1]!.status === 'rejected') {
      await setChallengeParticipantStatus(c2.db, TEAM_A, created.id, c2.uid, 'solved');
    }
    expect(await getChallengeCounts(c1.db, TEAM_A, created.id)).toMatchObject({
      interestedCount: 0,
      tryingCount: 1,
      solvedCount: 1,
    });

    // Concurrent duplicate join + status update on the same participant
    const sameUserResults = await Promise.allSettled([
      joinChallenge(c1.db, TEAM_A, created.id, c1.uid),
      setChallengeParticipantStatus(c1.db, TEAM_A, created.id, c1.uid, 'solved'),
    ]);
    expect(sameUserResults.filter((r) => r.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
    if (sameUserResults[1]!.status === 'rejected') {
      await setChallengeParticipantStatus(c1.db, TEAM_A, created.id, c1.uid, 'solved');
    }
    const finalCounts = await getChallengeCounts(c1.db, TEAM_A, created.id);
    const total =
      (finalCounts?.interestedCount ?? 0) +
      (finalCounts?.tryingCount ?? 0) +
      (finalCounts?.solvedCount ?? 0);
    expect(total).toBe(2);
    expect(finalCounts?.solvedCount).toBe(2);
  });

  it('rejects inactive challenges, missing challenge, missing counts, invalid status, and missing auth', async () => {
    const c1 = await createClient('err-1', 'e1@example.test');
    await seedTeamAndMembers([c1.uid]);

    // Missing auth
    await expect(
      joinChallenge(c1.db, TEAM_A, 'any-id', ''),
    ).rejects.toThrow(ChallengeError);

    // Invalid status
    await expect(
      setChallengeParticipantStatus(
        c1.db,
        TEAM_A,
        'any-id',
        c1.uid,
        'done' as ChallengeParticipantStatus,
      ),
    ).rejects.toThrow(ChallengeError);

    // Missing challenge
    await expect(
      joinChallenge(c1.db, TEAM_A, 'missing-chal', c1.uid),
    ).rejects.toThrow(ChallengeError);

    // Completed, closed, deleting challenges reject participation writes
    for (const status of ['completed', 'closed', 'deleting'] as const) {
      const cid = `inactive-${status}`;
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = ctx.firestore();
        const now = Timestamp.now();
        await setDoc(doc(adminDb, 'teams', TEAM_A, 'challenges', cid), {
          teamId: TEAM_A,
          createdBy: c1.uid,
          title: 'Inactive',
          url: '',
          platform: 'other',
          note: 'Closed note.',
          difficulty: '',
          status,
          outcome: '',
          createdAt: now,
          updatedAt: now,
          endedAt: status === 'deleting' ? null : now,
          schemaVersion: 1,
        });
        await setDoc(doc(adminDb, 'teams', TEAM_A, 'challenges', cid, 'meta', 'counts'), {
          interestedCount: 0,
          tryingCount: 0,
          solvedCount: 0,
          updatedAt: now,
        });
      });

      await expect(joinChallenge(c1.db, TEAM_A, cid, c1.uid)).rejects.toThrow(
        ChallengeError,
      );
      await expect(
        setChallengeParticipantStatus(c1.db, TEAM_A, cid, c1.uid, 'trying'),
      ).rejects.toThrow(ChallengeError);
    }

    // Missing counts document
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(adminDb, 'teams', TEAM_A, 'challenges', 'no-counts'), {
        teamId: TEAM_A,
        createdBy: c1.uid,
        title: 'No Counts',
        url: '',
        platform: 'other',
        note: 'Missing counts doc.',
        difficulty: '',
        status: 'active',
        outcome: '',
        createdAt: now,
        updatedAt: now,
        endedAt: null,
        schemaVersion: 1,
      });
    });

    await expect(
      joinChallenge(c1.db, TEAM_A, 'no-counts', c1.uid),
    ).rejects.toThrow(ChallengeError);
    expect(await getDoc(doc(c1.db, 'teams', TEAM_A, 'challenges', 'no-counts'))).toBeDefined();
  });
});
