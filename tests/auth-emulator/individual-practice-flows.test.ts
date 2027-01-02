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
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createIndividualProblem,
  createIndividualSession,
  deleteIndividualProblem,
  deleteIndividualSession,
  getIndividualSession,
  listIndividualProblems,
  listIndividualSessions,
  updateIndividualProblem,
  updateIndividualSession,
} from '../../src/features/practice/individualService';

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
      appId: '1:000000000000:web:demo000000000002',
    },
    'individual-practice-app',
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

describe('Milestone 4: Individual Practice & strict owner-only privacy (Emulators)', () => {
  it('allows active member to create, list, update, delete own session and problems', async () => {
    const ownerUid = await verifyUserInEmulator('owner@example.test');
    await seedTeamMember(ownerUid, 'member', 'active');

    const sessionId = await createIndividualSession(db, ownerUid, {
      title: 'Binary Search Drill',
      status: 'planned',
    });

    const list = await listIndividualSessions(db, ownerUid);
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(sessionId);
    expect(list[0]?.ownerUid).toBe(ownerUid);

    await updateIndividualSession(db, ownerUid, sessionId, {
      title: 'Binary Search Drill (Done)',
      status: 'completed',
      outcome: 'Solved 3 of 4 problems cleanly.',
    });

    const updated = await getIndividualSession(db, ownerUid, sessionId);
    expect(updated?.status).toBe('completed');
    expect(updated?.outcome).toBe('Solved 3 of 4 problems cleanly.');
    expect(updated?.completedAtMs).not.toBeNull();

    const problemId = await createIndividualProblem(db, ownerUid, sessionId, {
      title: 'Problem A',
      url: 'https://example.test/a',
      order: 0,
    });

    const problems = await listIndividualProblems(db, ownerUid, sessionId);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.status).toBe('todo');

    await updateIndividualProblem(db, ownerUid, sessionId, problemId, {
      title: 'Problem A',
      url: 'https://example.test/a',
      status: 'solved',
      order: 0,
    });

    const afterProbUpdate = await listIndividualProblems(db, ownerUid, sessionId);
    expect(afterProbUpdate[0]?.status).toBe('solved');

    await deleteIndividualProblem(db, ownerUid, sessionId, problemId);
    expect(await listIndividualProblems(db, ownerUid, sessionId)).toHaveLength(0);

    await deleteIndividualSession(db, ownerUid, sessionId);
    expect(await listIndividualSessions(db, ownerUid)).toHaveLength(0);
  });

  it('deletes all nested problem documents before removing the parent session', async () => {
    const ownerUid = await verifyUserInEmulator('cascade-owner@example.test');
    await seedTeamMember(ownerUid, 'member', 'active');

    const sessionId = await createIndividualSession(db, ownerUid, {
      title: 'Session With Nested Problems',
      status: 'active',
    });
    await createIndividualProblem(db, ownerUid, sessionId, {
      title: 'Nested Problem 1',
      order: 0,
    });
    await createIndividualProblem(db, ownerUid, sessionId, {
      title: 'Nested Problem 2',
      order: 1,
    });
    await createIndividualProblem(db, ownerUid, sessionId, {
      title: 'Nested Problem 3',
      order: 2,
    });

    await deleteIndividualSession(db, ownerUid, sessionId);

    // Verify directly (bypassing rules) that zero orphaned nested docs remain.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const parentSnap = await getDoc(
        doc(adminDb, 'users', ownerUid, 'individualSessions', sessionId),
      );
      expect(parentSnap.exists()).toBe(false);

      const nestedSnap = await getDocs(
        collection(
          adminDb,
          'users',
          ownerUid,
          'individualSessions',
          sessionId,
          'problems',
        ),
      );
      expect(nestedSnap.size).toBe(0);
    });
  });

  it('rejects malformed session/problem data before writing', async () => {
    const ownerUid = await verifyUserInEmulator('val-owner@example.test');
    await seedTeamMember(ownerUid, 'member', 'active');

    await expect(
      createIndividualSession(db, ownerUid, { title: '   ' }),
    ).rejects.toThrow(/1 and 120/i);

    const sessionId = await createIndividualSession(db, ownerUid, {
      title: 'Valid Session',
    });

    await expect(
      updateIndividualSession(db, ownerUid, sessionId, {
        title: 'Valid Session',
        status: 'active',
        outcome: 'x'.repeat(501),
      }),
    ).rejects.toThrow(/500 characters/i);

    await expect(
      createIndividualProblem(db, ownerUid, sessionId, {
        title: 'Unsafe URL Problem',
        url: 'javascript:alert(1)',
        order: 0,
      }),
    ).rejects.toThrow(/http/i);
  });

  it('denies other members, Admins, removed members, and unauthenticated users', async () => {
    const ownerUid = await verifyUserInEmulator('priv-owner@example.test');
    await seedTeamMember(ownerUid, 'member', 'active');

    const sessionId = await createIndividualSession(db, ownerUid, {
      title: 'Private Mistakes Review',
      status: 'active',
    });
    const problemId = await createIndividualProblem(db, ownerUid, sessionId, {
      title: 'Secret Weak Topic Problem',
      order: 0,
    });

    // Unauthenticated
    await signOut(auth);
    await expect(getIndividualSession(db, ownerUid, sessionId)).rejects.toThrow();
    await expect(listIndividualSessions(db, ownerUid)).rejects.toThrow();

    // Another active member
    const otherUid = await verifyUserInEmulator('other@example.test');
    await seedTeamMember(otherUid, 'member', 'active');
    await expect(getIndividualSession(db, ownerUid, sessionId)).rejects.toThrow();
    await expect(listIndividualSessions(db, ownerUid)).rejects.toThrow();
    await expect(
      updateIndividualSession(db, ownerUid, sessionId, {
        title: 'Tampered',
        status: 'archived',
        outcome: '',
      }),
    ).rejects.toThrow();
    await expect(deleteIndividualSession(db, ownerUid, sessionId)).rejects.toThrow();
    await expect(
      listIndividualProblems(db, ownerUid, sessionId),
    ).rejects.toThrow();
    await expect(
      deleteIndividualProblem(db, ownerUid, sessionId, problemId),
    ).rejects.toThrow();
    // Forged ownership write under another UID
    await expect(
      setDoc(doc(db, 'users', ownerUid, 'individualSessions', 'forged-1'), {
        ownerUid: otherUid,
        title: 'Forged',
        status: 'planned',
        outcome: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        completedAt: null,
        schemaVersion: 1,
      }),
    ).rejects.toThrow();

    // Team Admin must STILL have ZERO access to member-private sessions!
    await signOut(auth);
    const adminUid = await verifyUserInEmulator('admin-priv@example.test');
    await seedTeamMember(adminUid, 'admin', 'active');
    await expect(getIndividualSession(db, ownerUid, sessionId)).rejects.toThrow();
    await expect(listIndividualSessions(db, ownerUid)).rejects.toThrow();
    await expect(deleteIndividualSession(db, ownerUid, sessionId)).rejects.toThrow();
    await expect(
      listIndividualProblems(db, ownerUid, sessionId),
    ).rejects.toThrow();

    // Removed member immediately loses access to their own previous records.
    await signOut(auth);
    const removedOwnerUid = await verifyUserInEmulator('removed-priv@example.test');
    await seedTeamMember(removedOwnerUid, 'member', 'active');
    const removedSessionId = await createIndividualSession(db, removedOwnerUid, {
      title: 'Before Removal',
    });
    await seedTeamMember(removedOwnerUid, 'member', 'removed');
    await expect(
      getIndividualSession(db, removedOwnerUid, removedSessionId),
    ).rejects.toThrow();
    await expect(
      listIndividualSessions(db, removedOwnerUid),
    ).rejects.toThrow();
  });
});
