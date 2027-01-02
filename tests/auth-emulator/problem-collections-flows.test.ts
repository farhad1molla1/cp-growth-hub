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
  type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  addCollectionItem,
  createProblemCollection,
  deleteProblemCollectionSafe,
  importCollectionIntoSession,
  listCollectionItems,
  listProblemCollections,
  startCollaborativeWarmupSession,
  updateProblemCollection,
} from '../../src/features/practice/collectionService';
import { COLLECTION_ITEMS_MAX } from '../../src/features/practice/collectionValidation';
import {
  createTeamProblem,
  createTeamSession,
  listTeamProblems,
} from '../../src/features/practice/teamService';
import { resolveIsolatedAuthEmulatorConfig } from './authEmulatorEnv';

const _emu = resolveIsolatedAuthEmulatorConfig();
const PROJECT_ID = _emu.projectId;
const AUTH_EMULATOR_URL = _emu.authEmulatorUrl;
const FIRESTORE_HOST = _emu.firestoreHost;
const FIRESTORE_PORT = _emu.firestorePort;
const TEAM_ID = 'team-collections-test';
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
    appId: '1:000000000000:web:demo000000000004',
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

describe('v0.3-B Shared Problem Collections flows', () => {
  it('supports create, update, item cap validation, import with duplicate skipping & addedBy attribution, and safe lock-and-drain deletion', async () => {
    const creatorUid = await createVerifiedUser('creator@example.test');
    await seedMembership(creatorUid, 'member', 'active');

    const colId = await createProblemCollection(db, TEAM_ID, creatorUid, {
      title: 'Two Pointers Warm-up',
      description: 'Core problems',
    });
    expect(await listProblemCollections(db, TEAM_ID)).toHaveLength(1);

    await updateProblemCollection(db, TEAM_ID, colId, {
      title: 'Two Pointers Set',
      description: 'Updated description',
    });

    await addCollectionItem(db, TEAM_ID, colId, creatorUid, {
      title: 'Subarray Sums I',
      url: 'https://cses.fi/problemset/task/1660',
      note: 'Positive elements only',
      order: 0,
    });
    await addCollectionItem(db, TEAM_ID, colId, creatorUid, {
      title: 'Ferris Wheel',
      url: 'https://cses.fi/problemset/task/1090',
      order: 1,
    });

    // Rejects adding past 50-item client cap
    await expect(
      addCollectionItem(db, TEAM_ID, colId, creatorUid, {
        title: 'Overflow Item',
        url: '',
        order: 50,
        currentItemCount: COLLECTION_ITEMS_MAX,
      }),
    ).rejects.toThrow(/limited to 50 items/i);

    const items = await listCollectionItems(db, TEAM_ID, colId);
    expect(items.map((i) => i.title)).toEqual(['Subarray Sums I', 'Ferris Wheel']);

    // Switch to a different active member who imports the collection into a session
    await signOut(auth);
    const importerUid = await createVerifiedUser('importer@example.test');
    await seedMembership(importerUid, 'member', 'active');

    const sessionId = await createTeamSession(db, TEAM_ID, importerUid, {
      title: 'Friday Practice',
      status: 'active',
    });
    // Pre-existing duplicate URL (different scheme/www/trailing slash)
    await createTeamProblem(db, TEAM_ID, sessionId, importerUid, {
      title: 'Existing Subarray Sums',
      url: 'http://www.cses.fi/problemset/task/1660/',
      order: 0,
    });

    const result = await importCollectionIntoSession(
      db,
      TEAM_ID,
      sessionId,
      importerUid,
      items,
    );
    expect(result).toEqual({
      imported: 1,
      skippedDuplicates: 1,
      skippedInvalid: 0,
      failed: 0,
    });

    const sessionProblems = await listTeamProblems(db, TEAM_ID, sessionId);
    expect(sessionProblems).toHaveLength(2);
    const importedProb = sessionProblems.find((p) => p.title === 'Ferris Wheel');
    expect(importedProb?.addedBy).toBe(importerUid);

    // Non-creator member cannot delete the collection
    await expect(
      deleteProblemCollectionSafe(db, TEAM_ID, importerUid, colId),
    ).rejects.toThrow(/creator or a Team Admin/i);

    // Switch to Admin and safely delete (locks -> drains items -> deletes parent)
    await signOut(auth);
    const adminUid = await createVerifiedUser('admin@example.test');
    await seedMembership(adminUid, 'admin', 'active');

    await deleteProblemCollectionSafe(db, TEAM_ID, adminUid, colId);

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const parentSnap = await getDoc(
        doc(adminDb, 'teams', TEAM_ID, 'problemCollections', colId),
      );
      expect(parentSnap.exists()).toBe(false);
      const nestedItems = await getDocs(
        collection(adminDb, 'teams', TEAM_ID, 'problemCollections', colId, 'items'),
      );
      expect(nestedItems.size).toBe(0);
    });
  });

  it('recovers deterministically when retrying deletion of a collection left in deleting state and blocks unauthorized resume', async () => {
    const creatorUid = await createVerifiedUser('recover-creator@example.test');
    await seedMembership(creatorUid, 'member', 'active');
    const colId = await createProblemCollection(db, TEAM_ID, creatorUid, {
      title: 'Interrupted Delete Set',
      description: 'Simulates partial deletion drain',
    });
    await addCollectionItem(db, TEAM_ID, colId, creatorUid, {
      title: 'Item One',
      url: 'https://cses.fi/problemset/task/1068',
      order: 0,
    });
    await addCollectionItem(db, TEAM_ID, colId, creatorUid, {
      title: 'Item Two',
      url: 'https://cses.fi/problemset/task/1069',
      order: 1,
    });

    // Simulate interruption right after parent was locked to 'deleting' with items remaining
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await setDoc(
        doc(adminDb, 'teams', TEAM_ID, 'problemCollections', colId),
        {
          teamId: TEAM_ID,
          title: 'Interrupted Delete Set',
          description: 'Simulates partial deletion drain',
          createdBy: creatorUid,
          status: 'deleting',
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
          schemaVersion: 1,
        },
      );
    });

    // Unauthorized active member cannot resume/bypass deletion
    await signOut(auth);
    const otherUid = await createVerifiedUser('recover-other@example.test');
    await seedMembership(otherUid, 'member', 'active');

    await expect(
      deleteProblemCollectionSafe(db, TEAM_ID, otherUid, colId),
    ).rejects.toThrow(/creator or a Team Admin/i);

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const parentSnap = await getDoc(
        doc(adminDb, 'teams', TEAM_ID, 'problemCollections', colId),
      );
      expect(parentSnap.exists()).toBe(true);
      expect(parentSnap.data()?.['status']).toBe('deleting');
      const remaining = await getDocs(
        collection(adminDb, 'teams', TEAM_ID, 'problemCollections', colId, 'items'),
      );
      expect(remaining.size).toBe(2);
    });

    // Authorized Admin retries deletion -> drains remaining items and deletes parent
    await signOut(auth);
    const adminUid = await createVerifiedUser('recover-admin@example.test');
    await seedMembership(adminUid, 'admin', 'active');

    await deleteProblemCollectionSafe(db, TEAM_ID, adminUid, colId);

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const parentSnap = await getDoc(
        doc(adminDb, 'teams', TEAM_ID, 'problemCollections', colId),
      );
      expect(parentSnap.exists()).toBe(false);
      const remaining = await getDocs(
        collection(adminDb, 'teams', TEAM_ID, 'problemCollections', colId, 'items'),
      );
      expect(remaining.size).toBe(0);
    });
  });

  it('creates a normal Team Practice session via collaborative warm-up with attribution, deduping, empty-collection handling, and removed-member denial (v0.3-C)', async () => {
    const starterUid = await createVerifiedUser('warmup-starter@example.test');
    await seedMembership(starterUid, 'member', 'active');

    const colId = await createProblemCollection(db, TEAM_ID, starterUid, {
      title: 'DP Warm-ups',
      description: 'Friday warm-up set',
    });
    await addCollectionItem(db, TEAM_ID, colId, starterUid, {
      title: 'Dice Combinations',
      url: 'https://cses.fi/problemset/task/1633',
      order: 0,
    });
    await addCollectionItem(db, TEAM_ID, colId, starterUid, {
      title: 'Dice Combinations Duplicate',
      url: 'http://www.cses.fi/problemset/task/1633/',
      order: 1,
    });
    const items = await listCollectionItems(db, TEAM_ID, colId);

    const warmup = await startCollaborativeWarmupSession(db, TEAM_ID, starterUid, {
      title: 'DP Warm-ups — Live',
      status: 'active',
      items: [
        ...items,
        {
          id: 'bad-item',
          title: '   ',
          url: 'javascript:alert(1)',
          order: 2,
          note: '',
          addedBy: starterUid,
          createdAtMs: null,
          updatedAtMs: null,
          schemaVersion: 1,
        },
      ],
    });
    expect(warmup.importResult).toEqual({
      imported: 1,
      skippedDuplicates: 1,
      skippedInvalid: 1,
      failed: 0,
    });

    const sessionSnap = await getDoc(
      doc(db, 'teams', TEAM_ID, 'sessions', warmup.sessionId),
    );
    expect(sessionSnap.exists()).toBe(true);
    expect(sessionSnap.data()).toMatchObject({
      teamId: TEAM_ID,
      title: 'DP Warm-ups — Live',
      status: 'active',
      createdBy: starterUid,
      schemaVersion: 1,
    });
    const probs = await listTeamProblems(db, TEAM_ID, warmup.sessionId);
    expect(probs).toHaveLength(1);
    expect(probs[0]?.title).toBe('Dice Combinations');
    expect(probs[0]?.addedBy).toBe(starterUid);

    // Empty collection creates a valid empty Team Practice session
    const emptyWarmup = await startCollaborativeWarmupSession(db, TEAM_ID, starterUid, {
      title: 'Empty Warm-up',
      status: 'scheduled',
      items: [],
    });
    expect(emptyWarmup.importResult).toEqual({
      imported: 0,
      skippedDuplicates: 0,
      skippedInvalid: 0,
      failed: 0,
    });
    expect(await listTeamProblems(db, TEAM_ID, emptyWarmup.sessionId)).toHaveLength(0);

    // Removed member cannot start a warm-up session
    await signOut(auth);
    const removedUid = await createVerifiedUser('warmup-removed@example.test');
    await seedMembership(removedUid, 'member', 'removed');
    await expect(
      startCollaborativeWarmupSession(db, TEAM_ID, removedUid, {
        title: 'Unauthorized Warm-up',
        status: 'active',
        items,
      }),
    ).rejects.toThrow();
  });
});
