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
  getDoc,
  initializeFirestore,
  memoryLocalCache,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AcademiaError,
  completeRevisionItem,
  createAcademiaAssessment,
  createCurriculumTopic,
  createLearningResource,
  createMistakeLog,
  createProblemBankItem,
  createRevisionItem,
  deleteAcademiaAssessment,
  deleteAcademiaProblemState,
  deleteAcademiaProgress,
  deleteCurriculumTopic,
  deleteLearningResource,
  deleteMistakeLog,
  deleteProblemBankItem,
  deleteRevisionItem,
  getAcademiaAssessment,
  getAcademiaProblemState,
  getAcademiaProgress,
  getAcademiaSettings,
  getCurriculumTopic,
  getLearningResource,
  getMistakeLog,
  getProblemBankItem,
  getRevisionItem,
  listAcademiaAssessments,
  listAcademiaProblemStates,
  listAcademiaProgress,
  listCurriculumTopics,
  listLearningResources,
  listMistakeLogs,
  listProblemBank,
  listRevisionItems,
  recordRevisionReview,
  reopenRevisionItem,
  snoozeRevisionItem,
  updateCurriculumTopic,
  updateLearningResource,
  updateMistakeLog,
  updateProblemBankItem,
  updateRevisionDueDate,
  upsertAcademiaProblemState,
  upsertAcademiaProgress,
  upsertAcademiaSettings,
} from '../../src/features/academia/academiaService';

import { resolveIsolatedAuthEmulatorConfig } from './authEmulatorEnv';
const _emu = resolveIsolatedAuthEmulatorConfig();
const PROJECT_ID = _emu.projectId;
const AUTH_EMULATOR_URL = _emu.authEmulatorUrl;
const FIRESTORE_HOST = _emu.firestoreHost;
const FIRESTORE_PORT = _emu.firestorePort;
const TEAM_A = 'team-alpha';
const TEAM_B = 'team-beta';
const PASSWORD = 'TestPassword-123!';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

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

async function createVerifiedUser(email: string): Promise<string> {
  const cred = await createUserWithEmailAndPassword(auth, email, PASSWORD);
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
  return cred.user.uid;
}

async function seedTeam(teamId: string, creatorUid: string): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(adminDb, 'teams', teamId), {
      teamId,
      name: teamId,
      createdBy: creatorUid,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
  });
}

async function seedMembership(
  uid: string,
  teamId: string,
  role: 'admin' | 'member',
  status: 'active' | 'removed' = 'active',
): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(adminDb, 'teamMembers', uid), {
      uid,
      teamId,
      role,
      status,
      joinedAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
  });
}

async function expectPermissionDenied(promise: Promise<unknown>): Promise<void> {
  await expect(promise).rejects.toMatchObject({ code: 'permission-denied' });
}

describe('CP Academia service integration flows (M-C)', () => {
  let adminUid: string;
  let member1Uid: string;
  let member2Uid: string;
  let otherTeamUid: string;
  let removedUid: string;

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

    adminUid = await createVerifiedUser('admin@team.test');
    member1Uid = await createVerifiedUser('member1@team.test');
    member2Uid = await createVerifiedUser('member2@team.test');
    otherTeamUid = await createVerifiedUser('other@team.test');
    removedUid = await createVerifiedUser('removed@team.test');

    await seedTeam(TEAM_A, adminUid);
    await seedTeam(TEAM_B, otherTeamUid);
    await seedMembership(adminUid, TEAM_A, 'admin', 'active');
    await seedMembership(member1Uid, TEAM_A, 'member', 'active');
    await seedMembership(member2Uid, TEAM_A, 'member', 'active');
    await seedMembership(otherTeamUid, TEAM_B, 'member', 'active');
    await seedMembership(removedUid, TEAM_A, 'member', 'removed');
  });

  it('supports shared curriculum CRUD for Admin, read-only for members, and denies cross-team/removed', async () => {
    await signInWithEmailAndPassword(auth, 'admin@team.test', PASSWORD);

    // Admin creates topic, problem bank item, and learning resource
    await createCurriculumTopic(db, TEAM_A, adminUid, 'm0-basics', {
      milestoneId: 'M0',
      title: 'C++ Readiness Basics',
      summary: 'Input/output, types, loops, and overflow awareness.',
      prerequisiteTopicIds: [],
      order: 0,
    });

    await createCurriculumTopic(
      db,
      TEAM_A,
      adminUid,
      'm1-arrays',
      {
        milestoneId: 'M1',
        title: 'Arrays & Vectors',
        summary: 'Core STL vectors and loops.',
        prerequisiteTopicIds: ['m0-basics'],
        order: 1,
      },
      [{ id: 'm0-basics', prerequisiteTopicIds: [] }],
    );

    // Rejects prerequisite cycle in service validation
    await expect(
      updateCurriculumTopic(
        db,
        TEAM_A,
        'm0-basics',
        {
          milestoneId: 'M0',
          title: 'C++ Readiness Basics',
          summary: 'Cycle attempt.',
          prerequisiteTopicIds: ['m1-arrays'],
          order: 0,
        },
        [
          { id: 'm0-basics', prerequisiteTopicIds: [] },
          { id: 'm1-arrays', prerequisiteTopicIds: ['m0-basics'] },
        ],
      ),
    ).rejects.toThrow(AcademiaError);

    // Rejects invalid URL & raw HTML
    await expect(
      createLearningResource(db, TEAM_A, adminUid, 'bad-res', {
        topicId: 'm0-basics',
        title: 'Bad',
        url: 'javascript:alert(1)',
        kind: 'article',
        order: 0,
      }),
    ).rejects.toThrow(AcademiaError);

    await expect(
      createProblemBankItem(db, TEAM_A, adminUid, 'bad-prob', {
        milestoneId: 'M0',
        topicIds: ['m0-basics'],
        title: 'Bad <script>alert(1)</script>',
        platform: 'other',
        difficultyBand: 'foundational',
        learningGoal: 'Should fail raw HTML check.',
        order: 0,
      }),
    ).rejects.toThrow(AcademiaError);

    await createProblemBankItem(db, TEAM_A, adminUid, 'cses-1068', {
      milestoneId: 'M1',
      topicIds: ['m1-arrays'],
      title: 'Weird Algorithm',
      platform: 'cses',
      externalId: '1068',
      url: 'https://cses.fi/problemset/task/1068',
      difficultyBand: 'foundational',
      learningGoal: 'Practice simulation and 64-bit integers.',
      order: 0,
    });

    await createLearningResource(db, TEAM_A, adminUid, 'res-cp-book', {
      topicId: 'm1-arrays',
      title: 'CP Handbook — Introduction',
      url: 'https://cses.fi/book/book.pdf',
      kind: 'book_chapter',
      order: 0,
    });

    // Admin updates shared docs
    await updateCurriculumTopic(db, TEAM_A, 'm1-arrays', {
      milestoneId: 'M1',
      title: 'Arrays, Vectors & Strings',
      summary: 'Updated summary.',
      prerequisiteTopicIds: ['m0-basics'],
      order: 1,
    });
    await updateProblemBankItem(db, TEAM_A, 'cses-1068', {
      milestoneId: 'M1',
      topicIds: ['m1-arrays'],
      title: 'Weird Algorithm',
      platform: 'cses',
      externalId: '1068',
      url: 'https://cses.fi/problemset/task/1068',
      difficultyBand: 'foundational',
      learningGoal: 'Use `long long` for intermediate values.',
      order: 0,
    });
    await updateLearningResource(db, TEAM_A, 'res-cp-book', {
      topicId: 'm1-arrays',
      title: 'CP Handbook — Ch. 1',
      url: 'https://cses.fi/book/book.pdf',
      kind: 'book_chapter',
      order: 0,
    });

    // Member reads all shared collections, denied writes/deletes
    await signInWithEmailAndPassword(auth, 'member1@team.test', PASSWORD);
    const topics = await listCurriculumTopics(db, TEAM_A);
    expect(topics).toHaveLength(2);
    expect(topics[0]?.id).toBe('m0-basics');
    expect((await getCurriculumTopic(db, TEAM_A, 'm1-arrays'))?.title).toBe(
      'Arrays, Vectors & Strings',
    );
    expect(await listProblemBank(db, TEAM_A)).toHaveLength(1);
    expect((await getProblemBankItem(db, TEAM_A, 'cses-1068'))?.platform).toBe(
      'cses',
    );
    expect(await listLearningResources(db, TEAM_A)).toHaveLength(1);
    expect((await getLearningResource(db, TEAM_A, 'res-cp-book'))?.title).toBe(
      'CP Handbook — Ch. 1',
    );

    await expectPermissionDenied(
      createCurriculumTopic(db, TEAM_A, member1Uid, 'hacked', {
        milestoneId: 'M0',
        title: 'Nope',
        summary: 'Nope',
        order: 9,
      }),
    );
    await expectPermissionDenied(deleteProblemBankItem(db, TEAM_A, 'cses-1068'));
    await expectPermissionDenied(deleteLearningResource(db, TEAM_A, 'res-cp-book'));

    // Cross-team & removed member denied reads
    await signInWithEmailAndPassword(auth, 'other@team.test', PASSWORD);
    await expectPermissionDenied(listCurriculumTopics(db, TEAM_A));
    await expectPermissionDenied(listProblemBank(db, TEAM_A));
    await expectPermissionDenied(listLearningResources(db, TEAM_A));

    await signInWithEmailAndPassword(auth, 'removed@team.test', PASSWORD);
    await expectPermissionDenied(listCurriculumTopics(db, TEAM_A));

    // Admin deletes shared docs cleanly
    await signInWithEmailAndPassword(auth, 'admin@team.test', PASSWORD);
    await deleteLearningResource(db, TEAM_A, 'res-cp-book');
    await deleteProblemBankItem(db, TEAM_A, 'cses-1068');
    await deleteCurriculumTopic(db, TEAM_A, 'm1-arrays');
    await deleteCurriculumTopic(db, TEAM_A, 'm0-basics');
    expect(await listCurriculumTopics(db, TEAM_A)).toHaveLength(0);
  });

  it('supports full personal CRUD, revision scheduling, immutable assessments, and strict owner isolation', async () => {
    await signInWithEmailAndPassword(auth, 'member1@team.test', PASSWORD);

    // Settings / preferences
    expect(await getAcademiaSettings(db, member1Uid)).toBeNull();
    await expect(
      upsertAcademiaSettings(db, member1Uid, {
        revisionIntervalsDays: [7, 3, 14],
      }),
    ).rejects.toThrow(AcademiaError);

    const customIntervals = [2, 5, 10, 20];
    await upsertAcademiaSettings(db, member1Uid, {
      revisionIntervalsDays: customIntervals,
    });
    expect(
      (await getAcademiaSettings(db, member1Uid))?.revisionIntervalsDays,
    ).toEqual(customIntervals);

    // Topic progress (create & update)
    await upsertAcademiaProgress(db, member1Uid, 'm1-arrays', {
      dimensions: { conceptual: 2, implementation: 2, independent: 1, transfer: 1 },
      overallLevel: 1,
      status: 'assisted',
      privateNote: 'Initial assisted pass.',
    });
    await upsertAcademiaProgress(db, member1Uid, 'm1-arrays', {
      dimensions: { conceptual: 3, implementation: 3, independent: 3, transfer: 3 },
      overallLevel: 3,
      status: 'independent',
      privateNote: 'Now solved cleanly.',
    });
    const prog = await getAcademiaProgress(db, member1Uid, 'm1-arrays');
    expect(prog?.overallLevel).toBe(3);
    expect(prog?.updatedAt).not.toBeNull();
    expect(await listAcademiaProgress(db, member1Uid)).toHaveLength(1);

    // Problem state (validation + create + update)
    await expect(
      upsertAcademiaProblemState(db, member1Uid, 'cses-1068', {
        status: 'solved_independently',
        assistanceType: 'hint',
        needsUpsolve: false,
      }),
    ).rejects.toThrow(AcademiaError);

    const firstAttemptMs = Date.UTC(2026, 11, 20, 9, 0, 0);
    await upsertAcademiaProblemState(db, member1Uid, 'cses-1068', {
      status: 'solved_with_hint',
      assistanceType: 'teammate_walkthrough',
      needsUpsolve: true,
      firstAttemptAtMs: firstAttemptMs,
      solvingTimeMinutes: 25,
      wrongSubmissions: 2,
      mistakeCategories: ['overflow', 'edge_case'],
      explanation: 'Need 64-bit integer.',
      upsolveCode: '#include <iostream>\nint main() { return 0; }',
      upsolveLanguage: 'cpp',
    });
    const ps = await getAcademiaProblemState(db, member1Uid, 'cses-1068');
    expect(ps?.firstAttemptAt).toBe(firstAttemptMs);
    expect(ps?.assistanceType).toBe('teammate_walkthrough');
    expect(await listAcademiaProblemStates(db, member1Uid)).toHaveLength(1);

    // Mistake logs (validation + CRUD)
    await expect(
      createMistakeLog(db, member1Uid, {
        primaryCategory: 'overflow',
        secondaryCategories: ['overflow'],
        summary: 'Duplicate category',
        lesson: 'Should fail.',
      }),
    ).rejects.toThrow(AcademiaError);

    const mistakeId = await createMistakeLog(db, member1Uid, {
      topicId: 'm1-arrays',
      problemId: 'cses-1068',
      primaryCategory: 'overflow',
      secondaryCategories: ['edge_case'],
      summary: 'Used 32-bit int for Collatz trajectory.',
      lesson: 'Always check intermediate bounds.',
    });
    await updateMistakeLog(db, member1Uid, mistakeId, {
      topicId: 'm1-arrays',
      problemId: 'cses-1068',
      primaryCategory: 'overflow',
      secondaryCategories: ['edge_case'],
      summary: 'Used 32-bit int for 3n + 1.',
      lesson: 'Check upper bounds for intermediate values.',
    });
    expect((await getMistakeLog(db, member1Uid, mistakeId))?.summary).toBe(
      'Used 32-bit int for 3n + 1.',
    );
    expect(await listMistakeLogs(db, member1Uid)).toHaveLength(1);

    // Revision items (scheduling math + snooze + due-date + complete + reopen)
    const t0 = Date.UTC(2027, 0, 1, 10, 0, 0);
    const revId = await createRevisionItem(
      db,
      member1Uid,
      { topicId: 'm1-arrays', problemId: 'cses-1068', nowMs: t0 },
      customIntervals,
    );
    const createdRev = await getRevisionItem(db, member1Uid, revId);
    expect(createdRev?.intervalDays).toBe(2);
    expect(createdRev?.reviewAt).toBeNull();
    expect(createdRev?.dueAt).toBe(t0 + 2 * MS_PER_DAY);

    const t1 = Date.UTC(2027, 0, 3, 12, 0, 0);
    await recordRevisionReview(db, member1Uid, revId, 'confident', customIntervals, t1);
    const afterConfident = await getRevisionItem(db, member1Uid, revId);
    expect(afterConfident?.intervalDays).toBe(5);
    expect(afterConfident?.reviewAt).toBe(t1);
    expect(afterConfident?.dueAt).toBe(t1 + 5 * MS_PER_DAY);
    expect(afterConfident?.reviewCount).toBe(1);
    expect(afterConfident?.lastOutcome).toBe('confident');

    const t2 = Date.UTC(2027, 0, 8, 12, 0, 0);
    await recordRevisionReview(db, member1Uid, revId, 'partial', customIntervals, t2);
    expect((await getRevisionItem(db, member1Uid, revId))?.intervalDays).toBe(5);

    const t3 = Date.UTC(2027, 0, 13, 12, 0, 0);
    await recordRevisionReview(db, member1Uid, revId, 'still_shaky', customIntervals, t3);
    expect((await getRevisionItem(db, member1Uid, revId))?.intervalDays).toBe(2);

    const snoozeNow = Date.UTC(2027, 0, 14, 0, 0, 0);
    await snoozeRevisionItem(db, member1Uid, revId, 2, snoozeNow);
    const snoozed = await getRevisionItem(db, member1Uid, revId);
    expect(snoozed?.status).toBe('snoozed');
    expect(snoozed?.dueAt).toBe(snoozeNow + 2 * MS_PER_DAY);

    const customDue = Date.UTC(2027, 0, 20, 0, 0, 0);
    await updateRevisionDueDate(db, member1Uid, revId, customDue);
    const afterManualDue = await getRevisionItem(db, member1Uid, revId);
    expect(afterManualDue?.dueAt).toBe(customDue);
    expect(afterManualDue?.intervalDays).toBe(2);

    await completeRevisionItem(db, member1Uid, revId);
    expect((await getRevisionItem(db, member1Uid, revId))?.status).toBe('completed');

    await reopenRevisionItem(db, member1Uid, revId);
    const reopened = await getRevisionItem(db, member1Uid, revId);
    expect(reopened?.status).toBe('due');
    expect(reopened?.intervalDays).toBe(2);
    expect(reopened?.dueAt).toBe(customDue);
    expect(reopened?.reviewCount).toBe(3);
    expect(reopened?.lastOutcome).toBe('still_shaky');
    expect(await listRevisionItems(db, member1Uid)).toHaveLength(1);

    // Assessments (create/read/delete; updates denied by Rules)
    const assessId = await createAcademiaAssessment(db, member1Uid, {
      kind: 'topic',
      targetId: 'm1-arrays',
      dimensions: { conceptual: 3, implementation: 3, independent: 3, transfer: 3 },
      assisted: false,
      reflection: 'Solid independent performance.',
    });
    expect((await getAcademiaAssessment(db, member1Uid, assessId))?.assisted).toBe(
      false,
    );
    expect(await listAcademiaAssessments(db, member1Uid)).toHaveLength(1);
    await expectPermissionDenied(
      updateDoc(doc(db, 'users', member1Uid, 'academiaAssessments', assessId), {
        reflection: 'Tampered',
      }),
    );

    // Admin CANNOT read/write/delete Member 1's personal data, but CAN access Admin's own
    await signInWithEmailAndPassword(auth, 'admin@team.test', PASSWORD);
    await expectPermissionDenied(getAcademiaProgress(db, member1Uid, 'm1-arrays'));
    await expectPermissionDenied(getAcademiaProblemState(db, member1Uid, 'cses-1068'));
    await expectPermissionDenied(getMistakeLog(db, member1Uid, mistakeId));
    await expectPermissionDenied(getRevisionItem(db, member1Uid, revId));
    await expectPermissionDenied(getAcademiaAssessment(db, member1Uid, assessId));
    await expectPermissionDenied(getAcademiaSettings(db, member1Uid));
    await expectPermissionDenied(deleteAcademiaProgress(db, member1Uid, 'm1-arrays'));

    await upsertAcademiaProgress(db, adminUid, 'm1-arrays', {
      dimensions: { conceptual: 4, implementation: 4, independent: 4, transfer: 4 },
      overallLevel: 4,
      status: 'transfer_ready',
      privateNote: 'Admin own private note.',
    });
    expect((await getAcademiaProgress(db, adminUid, 'm1-arrays'))?.overallLevel).toBe(
      4,
    );

    // Other member CANNOT read Member 1's personal data
    await signInWithEmailAndPassword(auth, 'member2@team.test', PASSWORD);
    await expectPermissionDenied(getAcademiaProgress(db, member1Uid, 'm1-arrays'));
    await expectPermissionDenied(listMistakeLogs(db, member1Uid));

    // Removed member CANNOT read/create own personal data under current isAnyActiveMember() gate
    await signInWithEmailAndPassword(auth, 'removed@team.test', PASSWORD);
    await expectPermissionDenied(
      upsertAcademiaProgress(db, removedUid, 'm1-arrays', {
        dimensions: { conceptual: 1, implementation: 1, independent: 0, transfer: 0 },
        overallLevel: 1,
        status: 'learning',
      }),
    );

    // Shared team doc contains no private Academia fields
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const teamSnap = await getDoc(doc(ctx.firestore(), 'teams', TEAM_A));
      expect(Object.keys(teamSnap.data() ?? {})).not.toContain('academiaProgress');
      expect(Object.keys(teamSnap.data() ?? {})).not.toContain('privateNote');
    });

    // Member 1 deletes personal records cleanly
    await signInWithEmailAndPassword(auth, 'member1@team.test', PASSWORD);
    await deleteAcademiaAssessment(db, member1Uid, assessId);
    await deleteRevisionItem(db, member1Uid, revId);
    await deleteMistakeLog(db, member1Uid, mistakeId);
    await deleteAcademiaProblemState(db, member1Uid, 'cses-1068');
    await deleteAcademiaProgress(db, member1Uid, 'm1-arrays');
    expect(await listAcademiaAssessments(db, member1Uid)).toHaveLength(0);
    expect(await listRevisionItems(db, member1Uid)).toHaveLength(0);
    expect(await listMistakeLogs(db, member1Uid)).toHaveLength(0);
    expect(await listAcademiaProblemStates(db, member1Uid)).toHaveLength(0);
    expect(await listAcademiaProgress(db, member1Uid)).toHaveLength(0);
  });
});
