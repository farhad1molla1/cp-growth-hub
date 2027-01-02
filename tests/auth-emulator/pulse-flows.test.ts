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
  initializeFirestore,
  memoryLocalCache,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  completeChallenge,
  createChallenge,
  joinChallenge,
} from '../../src/features/challenges/challengeService';
import { createIndividualSession } from '../../src/features/practice/individualService';
import { createTeamSession } from '../../src/features/practice/teamService';
import { loadPulseOverview } from '../../src/features/pulse/pulseService';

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

async function verifyUserInEmulator(email: string): Promise<string> {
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
    throw new Error(`No VERIFY_EMAIL code for ${email}`);
  }
  await applyActionCode(auth, match.oobCode);
  await reload(cred.user);
  await cred.user.getIdToken(true);
  return cred.user.uid;
}

async function seedTeam(adminUid: string): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(adminDb, 'teams', TEAM_ID), {
      teamId: TEAM_ID,
      name: 'Alpha CP Team',
      createdBy: adminUid,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
  });
}

async function seedTeamMember(
  uid: string,
  role: 'admin' | 'member',
  status: 'active' | 'removed' = 'active',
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

  app = initializeApp(
    {
      apiKey: 'demo-api-key',
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
      projectId: PROJECT_ID,
      appId: '1:000000000000:web:demo000000000004',
    },
    'pulse-flows-app',
  );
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

describe('Milestone 6: Pulse privacy & overview (Emulators)', () => {
  it('loads permitted team summary and strictly own individual summary (no cross-user leakage)', async () => {
    const memberAUid = await verifyUserInEmulator('pulse-a@example.test');
    await seedTeam(memberAUid);
    await seedTeamMember(memberAUid, 'member', 'active');

    await createIndividualSession(db, memberAUid, {
      title: 'Member A Private DP',
      status: 'active',
    });
    await createTeamSession(db, TEAM_ID, memberAUid, {
      title: 'Shared Graphs Session',
      status: 'scheduled',
    });

    const overviewA = await loadPulseOverview(db, {
      uid: memberAUid,
      teamId: TEAM_ID,
    });
    expect(overviewA.teamName).toBe('Alpha CP Team');
    expect(overviewA.activeMemberCount).toBe(1);
    expect(overviewA.team.scheduled).toBe(1);
    expect(overviewA.individual.active).toBe(1);
    expect(overviewA.individual.recent[0]?.title).toBe('Member A Private DP');

    // Admin sees shared team data + ONLY Admin's own individual sessions (0 here).
    await signOut(auth);
    const adminUid = await verifyUserInEmulator('pulse-admin@example.test');
    await seedTeamMember(adminUid, 'admin', 'active');

    const overviewAdmin = await loadPulseOverview(db, {
      uid: adminUid,
      teamId: TEAM_ID,
    });
    expect(overviewAdmin.teamName).toBe('Alpha CP Team');
    expect(overviewAdmin.activeMemberCount).toBe(2);
    expect(overviewAdmin.team.scheduled).toBe(1);
    expect(overviewAdmin.individual.total).toBe(0);
    expect(overviewAdmin.individual.recent).toHaveLength(0);

    // Admin attempting to load Pulse impersonating Member A's UID must be denied by rules.
    await expect(
      loadPulseOverview(db, { uid: memberAUid, teamId: TEAM_ID }),
    ).rejects.toThrow();
  });

  it('denies Pulse overview to unauthenticated, non-member, and removed users', async () => {
    const seedUid = await verifyUserInEmulator('pulse-seed@example.test');
    await seedTeam(seedUid);
    await seedTeamMember(seedUid, 'admin', 'active');

    await signOut(auth);
    await expect(
      loadPulseOverview(db, { uid: seedUid, teamId: TEAM_ID }),
    ).rejects.toThrow();

    const nonMemberUid = await verifyUserInEmulator('pulse-non@example.test');
    await expect(
      loadPulseOverview(db, { uid: nonMemberUid, teamId: TEAM_ID }),
    ).rejects.toThrow();

    await signOut(auth);
    const removedUid = await verifyUserInEmulator('pulse-rem@example.test');
    await seedTeamMember(removedUid, 'member', 'removed');
    await expect(
      loadPulseOverview(db, { uid: removedUid, teamId: TEAM_ID }),
    ).rejects.toThrow();
  });

  it('loads at most 2 active challenges with aggregate counts and excludes completed challenges', async () => {
    const uid = await verifyUserInEmulator('pulse-chal@example.test');
    await seedTeam(uid);
    await seedTeamMember(uid, 'member', 'active');

    // 0 active challenges
    const empty = await loadPulseOverview(db, { uid, teamId: TEAM_ID });
    expect(empty.activeChallenges.error).toBeNull();
    expect(empty.activeChallenges.items).toEqual([]);

    // 3 active + 1 completed -> Pulse returns at most 2 active with aggregate counts
    const c1 = await createChallenge(db, {
      teamId: TEAM_ID,
      actorUid: uid,
      title: 'Active One',
      platform: 'codeforces',
      note: 'First active',
      difficulty: '1500',
    });
    await joinChallenge(db, TEAM_ID, c1.id, uid);
    await createChallenge(db, {
      teamId: TEAM_ID,
      actorUid: uid,
      title: 'Active Two',
      platform: 'cses',
      note: 'Second active',
    });
    await createChallenge(db, {
      teamId: TEAM_ID,
      actorUid: uid,
      title: 'Active Three',
      platform: 'leetcode',
      note: 'Third active',
    });
    const done = await createChallenge(db, {
      teamId: TEAM_ID,
      actorUid: uid,
      title: 'Done Challenge',
      platform: 'atcoder',
      note: 'Completed',
    });
    await completeChallenge(db, TEAM_ID, done.id, uid, 'Done');

    const overview = await loadPulseOverview(db, { uid, teamId: TEAM_ID });
    expect(overview.activeChallenges.error).toBeNull();
    expect(overview.activeChallenges.items).toHaveLength(2);
    expect(
      overview.activeChallenges.items.every(
        (item) => item.challenge.status === 'active',
      ),
    ).toBe(true);
    const matchingC1 = overview.activeChallenges.items.find(
      (i) => i.challenge.id === c1.id,
    );
    if (matchingC1) {
      expect(matchingC1.counts?.interestedCount).toBe(1);
    }
  });
});
