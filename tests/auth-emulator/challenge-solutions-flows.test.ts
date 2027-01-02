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
  getDocs,
  initializeFirestore,
  memoryLocalCache,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createChallenge,
  deleteChallengeAsAdmin,
  deleteOwnSolution,
  getOwnSolution,
  getSharedSolution,
  joinChallenge,
  listSharedSolutions,
  saveOwnSolution,
  setOwnSolutionVisibility,
  updateChallenge,
} from '../../src/features/challenges/challengeService';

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
  await fetch(
    `${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/accounts`,
    { method: 'DELETE' },
  );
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
      // Ignore already signed-out.
    }
    await deleteApp(app);
  }
}

async function seedTeamAndMembers(
  members: Array<{ uid: string; role: 'admin' | 'member' }>,
): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(db, 'teams', TEAM_A), {
      teamId: TEAM_A,
      name: 'Alpha Team',
      createdBy: members[0]!.uid,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
    for (const m of members) {
      await setDoc(doc(db, 'teamMembers', m.uid), {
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

describe('Challenge Solutions Workspace flows (Stage 5-B)', () => {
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

  it('supports structured problem fields, private save, explicit share/unshare, teammate read, delete, and challenge cleanup', async () => {
    const admin = await createClient('sol-admin', 'sadmin@example.test');
    const member = await createClient('sol-member', 'smember@example.test');
    await seedTeamAndMembers([
      { uid: admin.uid, role: 'admin' },
      { uid: member.uid, role: 'member' },
    ]);

    const created = await createChallenge(member.db, {
      teamId: TEAM_A,
      actorUid: member.uid,
      title: 'Two Sum Extended',
      platform: 'codeforces',
      note: 'Good hash map drill.',
      description: 'Find two indices summing to target.',
      constraints: '2 <= n <= 1e5',
      inputSpec: 'n, target, array a.',
      outputSpec: 'Two indices.',
      sampleInput: '4 9\n2 7 11 15',
      sampleOutput: '1 2',
    });

    await updateChallenge(member.db, TEAM_A, created.id, {
      title: 'Two Sum Extended',
      platform: 'codeforces',
      note: 'Good hash map drill.',
      description: 'Updated statement.',
      constraints: '2 <= n <= 2e5',
      inputSpec: 'n, target, array a.',
      outputSpec: 'Two indices.',
      sampleInput: '4 9\n2 7 11 15',
      sampleOutput: '1 2',
    });

    await joinChallenge(member.db, TEAM_A, created.id, member.uid);

    // Save private solution
    const saved = await saveOwnSolution(member.db, TEAM_A, created.id, member.uid, {
      authorDisplayName: 'Member One',
      language: 'cpp',
      code: 'int main() { return 0; }',
      note: 'Draft note.',
    });
    expect(saved.visibility).toBe('private');
    expect((await getOwnSolution(member.db, TEAM_A, created.id, member.uid))?.code).toBe(
      'int main() { return 0; }',
    );
    expect(await listSharedSolutions(admin.db, TEAM_A, created.id)).toEqual([]);

    // Share explicitly
    await setOwnSolutionVisibility(member.db, TEAM_A, created.id, member.uid, 'shared');
    const shared = await listSharedSolutions(admin.db, TEAM_A, created.id);
    expect(shared).toHaveLength(1);
    expect(shared[0]?.authorDisplayName).toBe('Member One');
    expect((await getSharedSolution(admin.db, TEAM_A, created.id, member.uid))?.language).toBe(
      'cpp',
    );

    // Make private again -> disappears from shared list
    await setOwnSolutionVisibility(member.db, TEAM_A, created.id, member.uid, 'private');
    expect(await listSharedSolutions(admin.db, TEAM_A, created.id)).toEqual([]);

    // Delete own solution
    await deleteOwnSolution(member.db, TEAM_A, created.id, member.uid);
    expect(await getOwnSolution(member.db, TEAM_A, created.id, member.uid)).toBeNull();

    // Save another private solution and verify Admin challenge deletion drains both participants & solutions
    await saveOwnSolution(member.db, TEAM_A, created.id, member.uid, {
      authorDisplayName: 'Member One',
      language: 'python',
      code: 'print(1)',
    });
    await deleteChallengeAsAdmin(admin.db, TEAM_A, created.id, admin.uid);

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      expect(
        (await getDocs(collection(db, 'teams', TEAM_A, 'challenges', created.id, 'participants'))).empty,
      ).toBe(true);
      expect(
        (await getDocs(collection(db, 'teams', TEAM_A, 'challenges', created.id, 'solutions'))).empty,
      ).toBe(true);
    });
  });
});
