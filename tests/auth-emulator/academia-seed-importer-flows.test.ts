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
  PRODUCTION_PROJECT_ID,
  runAcademiaSeedImport,
  type AcademiaSeedPackage,
  type SeedProblemEntry,
  type SeedResourceEntry,
  type SeedTopicEntry,
} from '../../src/features/academia/academiaSeedImporter';
import {
  getCurriculumTopic,
  listCurriculumTopics,
  listLearningResources,
  listProblemBank,
  updateCurriculumTopic,
} from '../../src/features/academia/academiaService';

import { resolveIsolatedAuthEmulatorConfig } from './authEmulatorEnv';
const _emu = resolveIsolatedAuthEmulatorConfig();
const PROJECT_ID = _emu.projectId;
const AUTH_EMULATOR_URL = _emu.authEmulatorUrl;
const FIRESTORE_HOST = _emu.firestoreHost;
const FIRESTORE_PORT = _emu.firestorePort;
const TEAM_ID = 'team-seed';
const PASSWORD = 'TestPassword-123!';

let testEnv: RulesTestEnvironment;
let app: FirebaseApp;
let auth: Auth;
let db: Firestore;

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(resolve(process.cwd(), relPath), 'utf8')) as T;
}

function loadSeedPackage(): AcademiaSeedPackage {
  return {
    topics: loadJson<SeedTopicEntry[]>('docs/academia-seed/curriculum-topics.json'),
    problems: [
      ...loadJson<SeedProblemEntry[]>('docs/academia-seed/m0-exercises.json'),
      ...loadJson<SeedProblemEntry[]>('docs/academia-seed/problem-bank.json'),
    ],
    resources: loadJson<SeedResourceEntry[]>(
      'docs/academia-seed/learning-resources.json',
    ),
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

describe('CP Academia safe seed importer (Auth + Firestore Emulator)', () => {
  let adminUid = '';
  let memberUid = '';
  const pkg = loadSeedPackage();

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

    adminUid = await createVerifiedUser('seed-admin@team.test');
    memberUid = await createVerifiedUser('seed-member@team.test');
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(adminDb, 'teams', TEAM_ID), {
        teamId: TEAM_ID,
        name: 'Seed Team',
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
      await setDoc(doc(adminDb, 'teamMembers', adminUid), {
        uid: adminUid,
        teamId: TEAM_ID,
        role: 'admin',
        status: 'active',
        joinedAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
      await setDoc(doc(adminDb, 'teamMembers', memberUid), {
        uid: memberUid,
        teamId: TEAM_ID,
        role: 'member',
        status: 'active',
        joinedAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
    });
  });

  it('defaults to dry-run with zero writes, imports all 66 docs, is idempotent, and detects conflicts without overwriting', async () => {
    await signInWithEmailAndPassword(auth, 'seed-admin@team.test', PASSWORD);

    // 1. Default mode is dry-run (performs zero writes)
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
    expect(dryRun.mode).toBe('dry-run');
    expect(dryRun.ok).toBe(true);
    expect(dryRun.counts).toMatchObject({
      examined: 66,
      created: 0,
      wouldCreate: 66,
      unchanged: 0,
      conflicts: 0,
      invalid: 0,
      errors: 0,
    });
    expect(await listCurriculumTopics(db, TEAM_ID)).toHaveLength(0);
    expect(await listProblemBank(db, TEAM_ID)).toHaveLength(0);
    expect(await listLearningResources(db, TEAM_ID)).toHaveLength(0);

    // 2. First import creates all 66 docs
    const first = await runAcademiaSeedImport(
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
    expect(first.ok).toBe(true);
    expect(first.counts).toMatchObject({
      examined: 66,
      created: 66,
      unchanged: 0,
      conflicts: 0,
      errors: 0,
    });
    expect(await listCurriculumTopics(db, TEAM_ID)).toHaveLength(16);
    expect(await listProblemBank(db, TEAM_ID)).toHaveLength(39);
    expect(await listLearningResources(db, TEAM_ID)).toHaveLength(11);

    // 3. Second identical import creates zero duplicates (all 66 unchanged)
    const second = await runAcademiaSeedImport(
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
    expect(second.ok).toBe(true);
    expect(second.counts).toMatchObject({
      examined: 66,
      created: 0,
      unchanged: 66,
      conflicts: 0,
      errors: 0,
    });

    // 4. Modify one existing doc and verify conflict detection WITHOUT overwriting
    await updateCurriculumTopic(db, TEAM_ID, 'm0-io-types-flow', {
      milestoneId: 'M0',
      title: 'Manually Customized Title',
      summary: 'Human-edited summary that must NOT be overwritten.',
      prerequisiteTopicIds: [],
      order: 0,
    });

    const third = await runAcademiaSeedImport(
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
    expect(third.ok).toBe(false);
    expect(third.counts).toMatchObject({
      examined: 66,
      created: 0,
      unchanged: 65,
      conflicts: 1,
      errors: 0,
    });
    const kept = await getCurriculumTopic(db, TEAM_ID, 'm0-io-types-flow');
    expect(kept?.title).toBe('Manually Customized Title');
  });

  it('reports partial failures transparently and resumes safely without duplicates', async () => {
    await signInWithEmailAndPassword(auth, 'seed-admin@team.test', PASSWORD);

    const partial = await runAcademiaSeedImport(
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
      {
        shouldFailWrite: (col, id) =>
          (col === 'problemBank' && id === 'cses-1068') ||
          (col === 'learningResources' && id === 'res-m0-cppref'),
      },
    );
    expect(partial.ok).toBe(false);
    expect(partial.counts).toMatchObject({
      examined: 66,
      created: 64,
      unchanged: 0,
      conflicts: 0,
      errors: 2,
    });

    const resumed = await runAcademiaSeedImport(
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
    expect(resumed.ok).toBe(true);
    expect(resumed.counts).toMatchObject({
      examined: 66,
      created: 2,
      unchanged: 64,
      conflicts: 0,
      errors: 0,
    });
  });

  it('blocks invalid packages, production targets, and ordinary member imports', async () => {
    await signInWithEmailAndPassword(auth, 'seed-admin@team.test', PASSWORD);

    // Production target refused
    await expect(
      runAcademiaSeedImport(
        db,
        {
          projectId: PRODUCTION_PROJECT_ID,
          useEmulators: true,
          emulatorHost: FIRESTORE_HOST,
          teamId: TEAM_ID,
          actorUid: adminUid,
          mode: 'dry-run',
        },
        pkg,
      ),
    ).rejects.toThrow(/production/i);

    // Invalid package (duplicate ID + missing reference) stops before any write
    const invalidRes = await runAcademiaSeedImport(
      db,
      {
        projectId: PROJECT_ID,
        useEmulators: true,
        emulatorHost: FIRESTORE_HOST,
        teamId: TEAM_ID,
        actorUid: adminUid,
        mode: 'import',
      },
      {
        topics: [pkg.topics[0]!, pkg.topics[0]!],
        problems: [],
        resources: [pkg.resources[0]!],
      },
    );
    expect(invalidRes.ok).toBe(false);
    expect(invalidRes.counts.created).toBe(0);
    expect(invalidRes.counts.invalid).toBeGreaterThan(0);

    // Ordinary member is denied writes by Firestore Rules
    await signInWithEmailAndPassword(auth, 'seed-member@team.test', PASSWORD);
    const memberAttempt = await runAcademiaSeedImport(
      db,
      {
        projectId: PROJECT_ID,
        useEmulators: true,
        emulatorHost: FIRESTORE_HOST,
        teamId: TEAM_ID,
        actorUid: memberUid,
        mode: 'import',
      },
      {
        topics: [pkg.topics[0]!],
        problems: [],
        resources: [],
      },
    );
    expect(memberAttempt.ok).toBe(false);
    expect(memberAttempt.counts.created).toBe(0);
    expect(memberAttempt.counts.errors).toBe(1);
    expect(await listCurriculumTopics(db, TEAM_ID)).toHaveLength(0);
  });
});
