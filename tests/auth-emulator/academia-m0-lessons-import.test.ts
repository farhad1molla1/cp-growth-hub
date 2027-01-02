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
import {
  createTopicLesson,
  listTopicLessons,
} from '../../src/features/academia/academiaLessonService';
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
const TEAM_ID = 'team-m0';
const PASSWORD = 'TestPassword-123!';

let testEnv: RulesTestEnvironment;
let app: FirebaseApp;
let auth: Auth;
let db: Firestore;

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(resolve(process.cwd(), relPath), 'utf8')) as T;
}

function loadFullM0SeedPackage(): AcademiaSeedPackage {
  return {
    topics: loadJson<SeedTopicEntry[]>('docs/academia-seed/curriculum-topics.json'),
    problems: [
      ...loadJson<SeedProblemEntry[]>('docs/academia-seed/m0-exercises.json'),
      ...loadJson<SeedProblemEntry[]>('docs/academia-seed/problem-bank.json'),
    ],
    resources: loadJson<SeedResourceEntry[]>(
      'docs/academia-seed/learning-resources.json',
    ),
    lessons: loadJson<SeedLessonEntry[]>('docs/academia-seed/m0-lessons.json'),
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

describe('M0 authored lesson emulator integration', () => {
  let adminUid = '';
  let memberUid = '';
  let removedUid = '';
  const pkg = loadFullM0SeedPackage();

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

    adminUid = await createVerifiedUser('m0-admin@team.test');
    memberUid = await createVerifiedUser('m0-member@team.test');
    removedUid = await createVerifiedUser('m0-removed@team.test');

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(adminDb, 'teams', TEAM_ID), {
        teamId: TEAM_ID,
        name: 'M0 Team',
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

  it('dry-runs, imports all 86 docs (20 M0 lessons), is idempotent, and enforces published/draft/removed access', async () => {
    await signInWithEmailAndPassword(auth, 'm0-admin@team.test', PASSWORD);

    // Dry-run: 86 wouldCreate, 0 writes
    const dryRun = await runAcademiaSeedImport(
      db,
      {
        projectId: PROJECT_ID,
        useEmulators: true,
        emulatorHost: FIRESTORE_HOST,
        teamId: TEAM_ID,
        actorUid: adminUid,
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

    // First import: 86 created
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

    // Second run: 86 unchanged, 0 duplicates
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

    // Admin adds a draft section and sees 11 sections on M0-T1
    await createTopicLesson(db, TEAM_ID, 'm0-io-types-flow', adminUid, 'm0-t1-draft-note', {
      sectionType: 'concept',
      heading: 'Admin Draft Note',
      body: 'Not published yet.',
      order: 10,
      contentVersion: 1,
      publicationStatus: 'draft',
    });
    const adminT1 = await listTopicLessons(db, TEAM_ID, 'm0-io-types-flow', {
      includeDrafts: true,
    });
    expect(adminT1).toHaveLength(11);

    // Ordinary active member sees exactly 10 published sections in order for both M0 topics
    await signInWithEmailAndPassword(auth, 'm0-member@team.test', PASSWORD);
    const memberT1 = await listTopicLessons(db, TEAM_ID, 'm0-io-types-flow');
    const memberT2 = await listTopicLessons(db, TEAM_ID, 'm0-functions-debug-overflow');
    expect(memberT1).toHaveLength(10);
    expect(memberT2).toHaveLength(10);
    expect(memberT1.map((l) => l.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(memberT2.map((l) => l.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(memberT1.some((l) => l.heading === 'Admin Draft Note')).toBe(false);

    // Removed member denied
    await signInWithEmailAndPassword(auth, 'm0-removed@team.test', PASSWORD);
    await expect(
      listTopicLessons(db, TEAM_ID, 'm0-io-types-flow'),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  });
});
