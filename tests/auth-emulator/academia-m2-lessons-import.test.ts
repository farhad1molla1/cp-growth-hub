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
import { listTopicLessons } from '../../src/features/academia/academiaLessonService';
import {
  runAcademiaSeedImport,
  type AcademiaSeedPackage,
  type SeedLessonEntry,
  type SeedProblemEntry,
  type SeedResourceEntry,
  type SeedTopicEntry,
} from '../../src/features/academia/academiaSeedImporter';

import { resolveIsolatedAuthEmulatorConfig } from './authEmulatorEnv';
const _emu = resolveIsolatedAuthEmulatorConfig();
const PROJECT_ID = _emu.projectId;
const AUTH_EMULATOR_URL = _emu.authEmulatorUrl;
const FIRESTORE_HOST = _emu.firestoreHost;
const FIRESTORE_PORT = _emu.firestorePort;
const TEAM_ID = 'team-m2';
const PASSWORD = 'TestPassword-123!';

let testEnv: RulesTestEnvironment;
let app: FirebaseApp;
let auth: Auth;
let db: Firestore;

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(resolve(process.cwd(), relPath), 'utf8')) as T;
}

function loadFullM2SeedPackage(): AcademiaSeedPackage {
  return {
    topics: loadJson<SeedTopicEntry[]>('docs/academia-seed/curriculum-topics.json'),
    problems: [
      ...loadJson<SeedProblemEntry[]>('docs/academia-seed/m0-exercises.json'),
      ...loadJson<SeedProblemEntry[]>('docs/academia-seed/problem-bank.json'),
    ],
    resources: loadJson<SeedResourceEntry[]>(
      'docs/academia-seed/learning-resources.json',
    ),
    lessons: loadJson<SeedLessonEntry[]>('docs/academia-seed/m2-lessons.json'),
  };
}

async function clearAuthEmulator(): Promise<void> {
  await fetch(
    `${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/accounts`,
    { method: 'DELETE' },
  );
}

async function createVerifiedUser(email: string): Promise<string> {
  const cred = await createUserWithEmailAndPassword(auth, email, PASSWORD);
  await sendEmailVerification(cred.user);
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`,
  );
  const data = (await res.json()) as {
    oobCodes?: Array<{ email?: string; requestType?: string; oobCode?: string }>;
  };
  const match = (data.oobCodes ?? [])
    .reverse()
    .find(
      (e) =>
        e.email?.toLowerCase() === email.toLowerCase() &&
        e.requestType === 'VERIFY_EMAIL' &&
        typeof e.oobCode === 'string',
    );
  if (!match?.oobCode) {
    throw new Error(`No verification oobCode for ${email}`);
  }
  await applyActionCode(auth, match.oobCode);
  await reload(cred.user);
  await cred.user.getIdToken(true);
  return cred.user.uid;
}

describe('M2 authored lesson emulator integration', () => {
  let adminUid = '';
  let memberUid = '';
  let removedUid = '';
  const pkg = loadFullM2SeedPackage();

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
    await testEnv.clearFirestore();
    await clearAuthEmulator();

    adminUid = await createVerifiedUser('m2-admin@team.test');
    memberUid = await createVerifiedUser('m2-member@team.test');
    removedUid = await createVerifiedUser('m2-removed@team.test');

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(adminDb, 'teams', TEAM_ID), {
        teamId: TEAM_ID,
        name: 'M2 Team',
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
      for (const [uid, role, status] of [
        [adminUid, 'admin', 'active'],
        [memberUid, 'member', 'active'],
        [removedUid, 'member', 'removed'],
      ] as const) {
        await setDoc(doc(adminDb, 'teamMembers', uid), {
          uid,
          teamId: TEAM_ID,
          role,
          status,
          joinedAt: now,
          updatedAt: now,
          schemaVersion: 1,
        });
      }
    });
  });

  it('dry-runs with zero writes, imports all 86 docs (20 M2 lessons), verifies idempotency, conflict preservation & access', async () => {
    await signInWithEmailAndPassword(auth, 'm2-admin@team.test', PASSWORD);

    // 1. Dry-run: 86 wouldCreate (including 20 M2 lessons), 0 writes
    const dryRun = await runAcademiaSeedImport(
      db,
      {
        projectId: PROJECT_ID,
        useEmulators: true,
        emulatorHost: FIRESTORE_HOST,
        teamId: TEAM_ID,
        actorUid: adminUid,
        mode: 'dry-run',
      },
      pkg,
    );
    expect(dryRun.ok).toBe(true);
    expect(dryRun.counts).toMatchObject({
      examined: 86,
      wouldCreate: 86,
      created: 0,
      unchanged: 0,
      conflicts: 0,
      invalid: 0,
      errors: 0,
    });
    expect(
      dryRun.items.filter(
        (i) => i.collection === 'lessons' && i.outcome === 'would_create',
      ),
    ).toHaveLength(20);
    expect(await listTopicLessons(db, TEAM_ID, 'm2-complexity-math-patterns', { includeDrafts: true })).toHaveLength(0);
    expect(await listTopicLessons(db, TEAM_ID, 'm2-divisibility-gcd-primes', { includeDrafts: true })).toHaveLength(0);

    // 2. Actual import against emulator only
    const imported = await runAcademiaSeedImport(
      db,
      {
        projectId: PROJECT_ID,
        useEmulators: true,
        emulatorHost: FIRESTORE_HOST,
        teamId: TEAM_ID,
        actorUid: adminUid,
        mode: 'import',
      },
      pkg,
    );
    expect(imported.ok).toBe(true);
    expect(imported.counts).toMatchObject({
      examined: 86,
      created: 86,
      unchanged: 0,
      conflicts: 0,
      errors: 0,
    });

    // 3. Read-back verification of all 20 M2 lessons
    const expectedT1 = (pkg.lessons ?? []).filter((l) => l.topicId === 'm2-complexity-math-patterns');
    const expectedT2 = (pkg.lessons ?? []).filter((l) => l.topicId === 'm2-divisibility-gcd-primes');
    const storedT1 = await listTopicLessons(db, TEAM_ID, 'm2-complexity-math-patterns', { includeDrafts: true });
    const storedT2 = await listTopicLessons(db, TEAM_ID, 'm2-divisibility-gcd-primes', { includeDrafts: true });

    expect(storedT1).toHaveLength(10);
    expect(storedT2).toHaveLength(10);
    expect(storedT1.map((l) => l.id)).toEqual(expectedT1.map((l) => l.id));
    expect(storedT2.map((l) => l.id)).toEqual(expectedT2.map((l) => l.id));
    expect(storedT1.map((l) => l.heading)).toEqual(expectedT1.map((l) => l.heading));
    expect(storedT2.map((l) => l.heading)).toEqual(expectedT2.map((l) => l.heading));
    expect(storedT1.map((l) => l.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(storedT2.map((l) => l.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

    // 4. Second import run: idempotent
    const rerun = await runAcademiaSeedImport(
      db,
      {
        projectId: PROJECT_ID,
        useEmulators: true,
        emulatorHost: FIRESTORE_HOST,
        teamId: TEAM_ID,
        actorUid: adminUid,
        mode: 'import',
      },
      pkg,
    );
    expect(rerun.ok).toBe(true);
    expect(rerun.counts).toMatchObject({
      examined: 86,
      created: 0,
      unchanged: 86,
      conflicts: 0,
      errors: 0,
    });

    // 5. Conflict / no-overwrite protection
    const modifiedLessons = (pkg.lessons ?? []).map((l) =>
      l.id === 'm2-t1-01-concept' ? { ...l, heading: 'Attempted Overwrite Heading' } : l,
    );
    const conflictRun = await runAcademiaSeedImport(
      db,
      {
        projectId: PROJECT_ID,
        useEmulators: true,
        emulatorHost: FIRESTORE_HOST,
        teamId: TEAM_ID,
        actorUid: adminUid,
        mode: 'import',
      },
      { ...pkg, lessons: modifiedLessons },
    );
    expect(conflictRun.ok).toBe(false);
    expect(conflictRun.counts.conflicts).toBe(1);
    expect(conflictRun.counts.unchanged).toBe(85);
    expect(conflictRun.counts.created).toBe(0);

    const afterConflict = await listTopicLessons(db, TEAM_ID, 'm2-complexity-math-patterns', { includeDrafts: true });
    expect(afterConflict.find((l) => l.id === 'm2-t1-01-concept')?.heading).toBe(
      expectedT1[0]!.heading,
    );

    // 6. Active member reads all 20 published M2 lessons; removed member denied
    await signInWithEmailAndPassword(auth, 'm2-member@team.test', PASSWORD);
    expect(await listTopicLessons(db, TEAM_ID, 'm2-complexity-math-patterns')).toHaveLength(10);
    expect(await listTopicLessons(db, TEAM_ID, 'm2-divisibility-gcd-primes')).toHaveLength(10);

    await signInWithEmailAndPassword(auth, 'm2-removed@team.test', PASSWORD);
    await expect(
      listTopicLessons(db, TEAM_ID, 'm2-complexity-math-patterns'),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  });
});
