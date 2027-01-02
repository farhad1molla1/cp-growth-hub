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
  query,
  serverTimestamp,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTeamProblem,
  createTeamSession,
  createTeamSessionMessage,
  deleteTeamProblem,
  deleteTeamSessionAsAdmin,
  getTeamSession,
  joinTeamSession,
  listTeamParticipants,
  listTeamProblems,
  listTeamSessionMessages,
  listTeamSessions,
  updateOwnParticipantStatus,
  updateTeamProblem,
  updateTeamSession,
} from '../../src/features/practice/teamService';
import { filterTeamSessionMessages } from '../../src/features/practice/teamValidation';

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
      appId: '1:000000000000:web:demo000000000003',
    },
    'team-practice-app',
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

describe('Milestone 5: Team Practice permissions & boundaries (Emulators)', () => {
  it('allows creator to create/edit shared session & problems; denies other member edits & non-admin delete', async () => {
    const creatorUid = await verifyUserInEmulator('creator@example.test');
    await seedTeamMember(creatorUid, 'member', 'active');

    const sessionId = await createTeamSession(db, TEAM_ID, creatorUid, {
      title: 'Segment Tree Practice',
      status: 'scheduled',
    });

    const sessions = await listTeamSessions(db, TEAM_ID);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.createdBy).toBe(creatorUid);

    await updateTeamSession(db, TEAM_ID, sessionId, {
      title: 'Segment Tree Practice (Live)',
      status: 'active',
      outcome: 'Started on time',
    });

    const problemId = await createTeamProblem(db, TEAM_ID, sessionId, creatorUid, {
      title: 'Range Sum',
      url: 'https://example.test/range-sum',
      order: 0,
    });
    await updateTeamProblem(db, TEAM_ID, sessionId, problemId, {
      title: 'Range Sum Query',
      url: 'https://example.test/range-sum',
      order: 0,
    });

    // Creator (non-admin) cannot delete a team session.
    await expect(
      deleteTeamSessionAsAdmin(db, TEAM_ID, creatorUid, sessionId),
    ).rejects.toThrow();

    // Another active member can read & join, CANNOT edit session/problems.
    await signOut(auth);
    const otherUid = await verifyUserInEmulator('teammate@example.test');
    await seedTeamMember(otherUid, 'member', 'active');

    expect((await getTeamSession(db, TEAM_ID, sessionId))?.title).toBe(
      'Segment Tree Practice (Live)',
    );
    expect(await listTeamProblems(db, TEAM_ID, sessionId)).toHaveLength(1);

    await expect(
      updateTeamSession(db, TEAM_ID, sessionId, {
        title: 'Hijacked',
        status: 'cancelled',
        outcome: '',
      }),
    ).rejects.toThrow();
    // Active member can add own problem with immutable addedBy (v0.2.2),
    // but cannot update the session or delete the creator's problem.
    await expect(
      createTeamProblem(db, TEAM_ID, sessionId, otherUid, {
        title: 'Member Added Problem',
        order: 1,
      }),
    ).resolves.toBeTruthy();
    await expect(
      deleteTeamProblem(db, TEAM_ID, sessionId, problemId),
    ).rejects.toThrow();

    // Creator can delete own problem later — verify Admin can manage & delete session + problems + audit log.
    await signOut(auth);
    const adminUid = await verifyUserInEmulator('team-admin@example.test');
    await seedTeamMember(adminUid, 'admin', 'active');

    const adminProbId = await createTeamProblem(db, TEAM_ID, sessionId, adminUid, {
      title: 'Admin Added Problem',
      order: 1,
    });
    await createTeamSessionMessage(db, TEAM_ID, sessionId, adminUid, 'First note');
    await createTeamSessionMessage(db, TEAM_ID, sessionId, adminUid, 'Second note');
    await createTeamSessionMessage(
      db,
      TEAM_ID,
      sessionId,
      adminUid,
      'Problem-specific note',
      adminProbId,
    );
    await expect(
      createTeamSessionMessage(
        db,
        TEAM_ID,
        sessionId,
        adminUid,
        'Missing problem ref',
        'non-existent-problem',
      ),
    ).rejects.toThrow();
    const msgsBeforeDelete = await listTeamSessionMessages(db, TEAM_ID, sessionId);
    // Firestore breaks equal-timestamp ties by auto-generated document ID,
    // so verify completeness, non-decreasing timestamps, scoping, and filtering
    // rather than assuming strict insertion order within the same millisecond.
    expect(msgsBeforeDelete).toHaveLength(3);
    expect(new Set(msgsBeforeDelete.map((m) => m.body))).toEqual(
      new Set(['First note', 'Second note', 'Problem-specific note']),
    );
    for (let i = 1; i < msgsBeforeDelete.length; i++) {
      const prevMs = msgsBeforeDelete[i - 1]!.createdAtMs;
      const currMs = msgsBeforeDelete[i]!.createdAtMs;
      if (prevMs !== null && currMs !== null) {
        expect(currMs).toBeGreaterThanOrEqual(prevMs);
      }
    }
    const firstMsg = msgsBeforeDelete.find((m) => m.body === 'First note');
    const secondMsg = msgsBeforeDelete.find((m) => m.body === 'Second note');
    const probMsg = msgsBeforeDelete.find((m) => m.body === 'Problem-specific note');
    expect(firstMsg?.problemId).toBeUndefined();
    expect(secondMsg?.problemId).toBeUndefined();
    expect(probMsg?.problemId).toBe(adminProbId);

    expect(filterTeamSessionMessages(msgsBeforeDelete, 'all')).toHaveLength(3);
    expect(
      new Set(filterTeamSessionMessages(msgsBeforeDelete, 'session').map((m) => m.body)),
    ).toEqual(new Set(['First note', 'Second note']));
    expect(
      filterTeamSessionMessages(msgsBeforeDelete, adminProbId).map((m) => m.body),
    ).toEqual(['Problem-specific note']);

    await deleteTeamSessionAsAdmin(db, TEAM_ID, adminUid, sessionId);

    // Verify parent session, nested problems, and nested messages are deleted, and audit log written.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const parentSnap = await getDoc(
        doc(adminDb, 'teams', TEAM_ID, 'sessions', sessionId),
      );
      expect(parentSnap.exists()).toBe(false);

      const nestedProbs = await getDocs(
        collection(adminDb, 'teams', TEAM_ID, 'sessions', sessionId, 'problems'),
      );
      expect(nestedProbs.size).toBe(0);

      const nestedMsgs = await getDocs(
        collection(adminDb, 'teams', TEAM_ID, 'sessions', sessionId, 'messages'),
      );
      expect(nestedMsgs.size).toBe(0);
    });

    const auditSnap = await getDocs(
      query(collection(db, 'auditLogs'), where('teamId', '==', TEAM_ID)),
    );
    expect(auditSnap.size).toBe(1);
    expect(auditSnap.docs[0]?.data()['action']).toBe('session_deleted');
  });

  it('enforces participant own-status only and rejects private notes on team docs', async () => {
    const creatorUid = await verifyUserInEmulator('p-creator@example.test');
    await seedTeamMember(creatorUid, 'member', 'active');

    const sessionId = await createTeamSession(db, TEAM_ID, creatorUid, {
      title: 'Participation Test',
      status: 'active',
    });

    await joinTeamSession(db, TEAM_ID, sessionId, creatorUid);
    await updateOwnParticipantStatus(
      db,
      TEAM_ID,
      sessionId,
      creatorUid,
      'solving',
    );

    // Extra privateNotes field on shared participant doc must be rejected by rules.
    await expect(
      setDoc(
        doc(
          db,
          'teams',
          TEAM_ID,
          'sessions',
          sessionId,
          'participants',
          creatorUid,
        ),
        {
          uid: creatorUid,
          status: 'solving',
          privateNotes: 'should never be allowed here',
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      ),
    ).rejects.toThrow();

    // Another participant joins & updates own status, cannot update creator's status.
    await signOut(auth);
    const secondUid = await verifyUserInEmulator('p-second@example.test');
    await seedTeamMember(secondUid, 'member', 'active');

    await joinTeamSession(db, TEAM_ID, sessionId, secondUid);
    await updateOwnParticipantStatus(
      db,
      TEAM_ID,
      sessionId,
      secondUid,
      'solved',
    );
    await expect(
      updateOwnParticipantStatus(
        db,
        TEAM_ID,
        sessionId,
        creatorUid,
        'stuck',
      ),
    ).rejects.toThrow();

    const participants = await listTeamParticipants(db, TEAM_ID, sessionId);
    expect(participants).toHaveLength(2);

    // Even Admin cannot modify another participant's status.
    await signOut(auth);
    const adminUid = await verifyUserInEmulator('p-admin@example.test');
    await seedTeamMember(adminUid, 'admin', 'active');
    await expect(
      updateOwnParticipantStatus(
        db,
        TEAM_ID,
        sessionId,
        creatorUid,
        'left',
      ),
    ).rejects.toThrow();
  });

  it('denies unauthenticated, non-member, removed member, and forged ownership', async () => {
    const ownerUid = await verifyUserInEmulator('sec-creator@example.test');
    await seedTeamMember(ownerUid, 'member', 'active');
    const sessionId = await createTeamSession(db, TEAM_ID, ownerUid, {
      title: 'Protected Team Session',
      status: 'active',
    });

    // Forged createdBy on create
    await expect(
      setDoc(doc(db, 'teams', TEAM_ID, 'sessions', 'forged-sess'), {
        teamId: TEAM_ID,
        createdBy: 'someone-else',
        title: 'Forged',
        status: 'active',
        outcome: '',
        scheduledStartAt: null,
        startedAt: null,
        completedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    ).rejects.toThrow();

    // Unauthenticated
    await signOut(auth);
    await expect(listTeamSessions(db, TEAM_ID)).rejects.toThrow();

    // Verified non-member
    await verifyUserInEmulator('sec-nonmember@example.test');
    await expect(listTeamSessions(db, TEAM_ID)).rejects.toThrow();
    await expect(getTeamSession(db, TEAM_ID, sessionId)).rejects.toThrow();

    // Removed member
    await signOut(auth);
    const removedUid = await verifyUserInEmulator('sec-removed@example.test');
    await seedTeamMember(removedUid, 'member', 'removed');
    await expect(listTeamSessions(db, TEAM_ID)).rejects.toThrow();
    await expect(
      joinTeamSession(db, TEAM_ID, sessionId, removedUid),
    ).rejects.toThrow();
  });
});
