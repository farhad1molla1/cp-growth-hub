import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  clearIsolatedFirestore,
  createIsolatedRulesTestEnv,
} from './rulesTestEnv';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const TEAM_A = 'team-alpha';
const TEAM_B = 'team-beta';
const ADMIN_A = 'admin-a';
const MEMBER_1 = 'member-a1';
const MEMBER_2 = 'member-a2';
const REMOVED_A = 'removed-a';
const MEMBER_B = 'member-b1';
const NON_MEMBER = 'non-member';

const TOPIC_ID = 'topic-m1-arrays';
const PROBLEM_ID = 'prob-cses-1068';
const RESOURCE_ID = 'res-cses-book';
const MISTAKE_ID = 'mistake-1';
const REVISION_ID = 'rev-1';
const ASSESSMENT_ID = 'assess-1';

let testEnv: RulesTestEnvironment;

function authDb(uid: string) {
  return testEnv
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true })
    .firestore();
}

function unauthDb() {
  return testEnv.unauthenticatedContext().firestore();
}

function validTopic(teamId: string, createdBy: string, overrides: Record<string, unknown> = {}) {
  return {
    teamId,
    milestoneId: 'M1',
    title: 'Arrays & Vectors',
    summary: 'Core implementation fluency with arrays and vectors.',
    prerequisiteTopicIds: ['topic-m0-basics'],
    order: 1,
    createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
    ...overrides,
  };
}

function validProblem(teamId: string, createdBy: string, overrides: Record<string, unknown> = {}) {
  return {
    teamId,
    milestoneId: 'M1',
    topicIds: [TOPIC_ID],
    prerequisiteTopicIds: [],
    title: 'Weird Algorithm',
    platform: 'cses',
    externalId: '1068',
    url: 'https://cses.fi/problemset/task/1068',
    difficultyBand: 'foundational',
    learningGoal: 'Practice simulation and watch out for 64-bit integer overflow.',
    statement: '',
    inputSpec: '',
    outputSpec: '',
    constraints: '',
    sampleInput: '',
    sampleOutput: '',
    order: 1,
    createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
    ...overrides,
  };
}

function validResource(teamId: string, createdBy: string, overrides: Record<string, unknown> = {}) {
  return {
    teamId,
    topicId: TOPIC_ID,
    title: 'CP Handbook — Introduction',
    url: 'https://cses.fi/book/book.pdf',
    kind: 'book_chapter',
    order: 1,
    createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
    ...overrides,
  };
}

function validProgress(ownerUid: string, overrides: Record<string, unknown> = {}) {
  return {
    ownerUid,
    topicId: TOPIC_ID,
    dimensions: { conceptual: 3, implementation: 3, independent: 2, transfer: 2 },
    overallLevel: 2,
    status: 'practicing',
    privateNote: 'Need more practice with edge cases.',
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
    ...overrides,
  };
}

function validProblemState(ownerUid: string, overrides: Record<string, unknown> = {}) {
  return {
    ownerUid,
    problemId: PROBLEM_ID,
    status: 'solved_with_hint',
    assistanceType: 'teammate_walkthrough',
    needsUpsolve: true,
    firstAttemptAt: Timestamp.fromMillis(Date.UTC(2026, 11, 30, 10, 0, 0)),
    solvingTimeMinutes: 25,
    wrongSubmissions: 2,
    mistakeCategories: ['overflow', 'edge_case'],
    explanation: 'Use long long to avoid overflow on 3n + 1.',
    upsolveCode: '#include <iostream>\nint main() { return 0; }\n',
    upsolveLanguage: 'cpp',
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
    ...overrides,
  };
}

function validMistake(ownerUid: string, overrides: Record<string, unknown> = {}) {
  return {
    ownerUid,
    topicId: TOPIC_ID,
    problemId: PROBLEM_ID,
    primaryCategory: 'overflow',
    secondaryCategories: ['edge_case'],
    summary: 'Used int instead of long long.',
    lesson: 'Check upper bounds for 3n + 1 trajectory.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
    ...overrides,
  };
}

function validRevision(ownerUid: string, overrides: Record<string, unknown> = {}) {
  return {
    ownerUid,
    topicId: TOPIC_ID,
    problemId: PROBLEM_ID,
    intervalDays: 1,
    reviewAt: null,
    dueAt: Timestamp.fromMillis(Date.UTC(2027, 0, 1, 10, 0, 0)),
    reviewCount: 0,
    lastOutcome: null,
    status: 'due',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
    ...overrides,
  };
}

function validAssessment(ownerUid: string, overrides: Record<string, unknown> = {}) {
  return {
    ownerUid,
    kind: 'topic',
    targetId: TOPIC_ID,
    dimensions: { conceptual: 3, implementation: 3, independent: 3, transfer: 3 },
    assisted: false,
    reflection: 'Solved cleanly and transferred to a similar simulation problem.',
    recordedAt: serverTimestamp(),
    schemaVersion: 1,
    ...overrides,
  };
}

function validPreferences(ownerUid: string, overrides: Record<string, unknown> = {}) {
  return {
    ownerUid,
    revisionIntervalsDays: [1, 3, 7, 14, 30, 60],
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
    ...overrides,
  };
}

async function seedTeamsAndMembers() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = Timestamp.now();
    for (const [teamId, creator] of [
      [TEAM_A, ADMIN_A],
      [TEAM_B, MEMBER_B],
    ] as const) {
      await setDoc(doc(db, 'teams', teamId), {
        teamId,
        name: teamId,
        createdBy: creator,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
    }
    const members: Array<[string, string, 'admin' | 'member', 'active' | 'removed']> = [
      [ADMIN_A, TEAM_A, 'admin', 'active'],
      [MEMBER_1, TEAM_A, 'member', 'active'],
      [MEMBER_2, TEAM_A, 'member', 'active'],
      [REMOVED_A, TEAM_A, 'member', 'removed'],
      [MEMBER_B, TEAM_B, 'member', 'active'],
    ];
    for (const [uid, teamId, role, status] of members) {
      await setDoc(doc(db, 'teamMembers', uid), {
        uid,
        teamId,
        role,
        status,
        joinedAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
    }
  });
}

beforeAll(async () => {
  const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
  testEnv = await createIsolatedRulesTestEnv(rules);
});

beforeEach(async () => {
  await clearIsolatedFirestore(testEnv);
  await seedTeamsAndMembers();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('CP Academia — Shared Team Paths (M-B)', () => {
  it('allows Admin writes and active-member reads; denies members/removed/cross-team/unauth writes & reads', async () => {
    const adminDb = authDb(ADMIN_A);
    const memberDb = authDb(MEMBER_1);
    const removedDb = authDb(REMOVED_A);
    const otherTeamDb = authDb(MEMBER_B);
    const nonMemberDb = authDb(NON_MEMBER);
    const anonDb = unauthDb();

    const topicRef = `teams/${TEAM_A}/curriculumTopics/${TOPIC_ID}`;
    const problemRef = `teams/${TEAM_A}/problemBank/${PROBLEM_ID}`;
    const resourceRef = `teams/${TEAM_A}/learningResources/${RESOURCE_ID}`;

    // Admin creates all 3 shared docs
    await assertSucceeds(setDoc(doc(adminDb, topicRef), validTopic(TEAM_A, ADMIN_A)));
    await assertSucceeds(setDoc(doc(adminDb, problemRef), validProblem(TEAM_A, ADMIN_A)));
    await assertSucceeds(setDoc(doc(adminDb, resourceRef), validResource(TEAM_A, ADMIN_A)));

    // Active member of same team reads all 3
    await assertSucceeds(getDoc(doc(memberDb, topicRef)));
    await assertSucceeds(getDoc(doc(memberDb, problemRef)));
    await assertSucceeds(getDoc(doc(memberDb, resourceRef)));
    await assertSucceeds(getDocs(collection(memberDb, `teams/${TEAM_A}/curriculumTopics`)));
    await assertSucceeds(getDocs(collection(memberDb, `teams/${TEAM_A}/problemBank`)));
    await assertSucceeds(getDocs(collection(memberDb, `teams/${TEAM_A}/learningResources`)));

    // Ordinary member cannot write or delete shared docs
    await assertFails(updateDoc(doc(memberDb, topicRef), { title: 'Tampered', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(memberDb, problemRef)));
    await assertFails(setDoc(doc(memberDb, `teams/${TEAM_A}/learningResources/r2`), validResource(TEAM_A, MEMBER_1)));

    // Removed, cross-team, non-member, and unauthenticated users are denied reads
    for (const deniedDb of [removedDb, otherTeamDb, nonMemberDb, anonDb]) {
      await assertFails(getDoc(doc(deniedDb, topicRef)));
      await assertFails(getDoc(doc(deniedDb, problemRef)));
      await assertFails(getDoc(doc(deniedDb, resourceRef)));
    }

    // Admin updates & deletes shared docs
    await assertSucceeds(updateDoc(doc(adminDb, topicRef), { title: 'Arrays & STL', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(adminDb, problemRef), { learningGoal: 'Updated goal', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(adminDb, resourceRef), { title: 'Updated Resource', updatedAt: serverTimestamp() }));

    // Rejects invalid URL scheme on learningResources & invalid milestoneId on topic
    await assertFails(
      setDoc(
        doc(adminDb, `teams/${TEAM_A}/learningResources/bad-url`),
        validResource(TEAM_A, ADMIN_A, { url: 'javascript:alert(1)' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(adminDb, `teams/${TEAM_A}/curriculumTopics/bad-m`),
        validTopic(TEAM_A, ADMIN_A, { milestoneId: 'M9' }),
      ),
    );

    await assertSucceeds(deleteDoc(doc(adminDb, resourceRef)));
    await assertSucceeds(deleteDoc(doc(adminDb, problemRef)));
    await assertSucceeds(deleteDoc(doc(adminDb, topicRef)));
  });
});

describe('CP Academia — Personal Owner-Only Paths (M-B)', () => {
  it('enforces strict owner-only access on all 6 personal paths (Admin allowed own, denied others)', async () => {
    const ownerDb = authDb(MEMBER_1);
    const otherDb = authDb(MEMBER_2);
    const adminDb = authDb(ADMIN_A);
    const removedDb = authDb(REMOVED_A);
    const anonDb = unauthDb();

    const paths = [
      [`users/${MEMBER_1}/academiaProgress/${TOPIC_ID}`, validProgress(MEMBER_1)],
      [`users/${MEMBER_1}/academiaProblemStates/${PROBLEM_ID}`, validProblemState(MEMBER_1)],
      [`users/${MEMBER_1}/mistakeLogs/${MISTAKE_ID}`, validMistake(MEMBER_1)],
      [`users/${MEMBER_1}/revisionItems/${REVISION_ID}`, validRevision(MEMBER_1)],
      [`users/${MEMBER_1}/academiaAssessments/${ASSESSMENT_ID}`, validAssessment(MEMBER_1)],
      [`users/${MEMBER_1}/academiaSettings/preferences`, validPreferences(MEMBER_1)],
    ] as const;

    // Owner creates and reads all 6 personal docs
    for (const [path, data] of paths) {
      await assertSucceeds(setDoc(doc(ownerDb, path), data));
      await assertSucceeds(getDoc(doc(ownerDb, path)));
    }

    // Other member, Admin (on member's UID), removed member, and unauthenticated are ALL DENIED on all 6
    for (const [path] of paths) {
      for (const deniedDb of [otherDb, adminDb, removedDb, anonDb]) {
        await assertFails(getDoc(doc(deniedDb, path)));
        await assertFails(deleteDoc(doc(deniedDb, path)));
      }
      await assertFails(
        setDoc(doc(adminDb, path), { ownerUid: MEMBER_1, updatedAt: serverTimestamp() }),
      );
      await assertFails(
        setDoc(doc(otherDb, path), { ownerUid: MEMBER_1, updatedAt: serverTimestamp() }),
      );
    }

    // Admin CAN read/write their OWN personal Academia data as owner
    const adminPaths = [
      [`users/${ADMIN_A}/academiaProgress/${TOPIC_ID}`, validProgress(ADMIN_A)],
      [`users/${ADMIN_A}/academiaProblemStates/${PROBLEM_ID}`, validProblemState(ADMIN_A)],
      [`users/${ADMIN_A}/mistakeLogs/${MISTAKE_ID}`, validMistake(ADMIN_A)],
      [`users/${ADMIN_A}/revisionItems/${REVISION_ID}`, validRevision(ADMIN_A)],
      [`users/${ADMIN_A}/academiaAssessments/${ASSESSMENT_ID}`, validAssessment(ADMIN_A)],
      [`users/${ADMIN_A}/academiaSettings/preferences`, validPreferences(ADMIN_A)],
    ] as const;

    for (const [path, data] of adminPaths) {
      await assertSucceeds(setDoc(doc(adminDb, path), data));
      await assertSucceeds(getDoc(doc(adminDb, path)));
      await assertFails(getDoc(doc(ownerDb, path)));
    }

    // Owner updates mutable personal docs (revision item receives concrete client reviewAt Timestamp)
    await assertSucceeds(
      updateDoc(doc(ownerDb, `users/${MEMBER_1}/academiaProgress/${TOPIC_ID}`), {
        overallLevel: 3,
        dimensions: { conceptual: 3, implementation: 3, independent: 3, transfer: 3 },
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, `users/${MEMBER_1}/academiaProblemStates/${PROBLEM_ID}`), {
        status: 'solved_independently',
        assistanceType: 'none',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, `users/${MEMBER_1}/mistakeLogs/${MISTAKE_ID}`), {
        lesson: 'Always double-check constraints.',
        updatedAt: serverTimestamp(),
      }),
    );
    const reviewAt = Timestamp.fromMillis(Date.UTC(2027, 0, 2, 12, 0, 0));
    const nextDueAt = Timestamp.fromMillis(Date.UTC(2027, 0, 5, 12, 0, 0));
    await assertSucceeds(
      updateDoc(doc(ownerDb, `users/${MEMBER_1}/revisionItems/${REVISION_ID}`), {
        intervalDays: 3,
        reviewAt,
        dueAt: nextDueAt,
        reviewCount: 1,
        lastOutcome: 'confident',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, `users/${MEMBER_1}/academiaSettings/preferences`), {
        revisionIntervalsDays: [2, 5, 12, 30],
        updatedAt: serverTimestamp(),
      }),
    );

    // Assessments are immutable historical evidence records (update denied, delete allowed by owner)
    await assertFails(
      updateDoc(doc(ownerDb, `users/${MEMBER_1}/academiaAssessments/${ASSESSMENT_ID}`), {
        reflection: 'Trying to overwrite history',
      }),
    );
    await assertSucceeds(deleteDoc(doc(ownerDb, `users/${MEMBER_1}/academiaAssessments/${ASSESSMENT_ID}`)));
  });

  it('rejects invalid status↔assistanceType pairs, bad scores, and invalid preference bounds', async () => {
    const ownerDb = authDb(MEMBER_1);

    // Conflicting status ↔ assistanceType pairs
    await assertFails(
      setDoc(
        doc(ownerDb, `users/${MEMBER_1}/academiaProblemStates/bad-1`),
        validProblemState(MEMBER_1, {
          problemId: 'bad-1',
          status: 'solved_independently',
          assistanceType: 'hint',
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(ownerDb, `users/${MEMBER_1}/academiaProblemStates/bad-2`),
        validProblemState(MEMBER_1, {
          problemId: 'bad-2',
          status: 'solved_after_editorial',
          assistanceType: 'teammate_walkthrough',
        }),
      ),
    );

    // Dimension score > 4
    await assertFails(
      setDoc(
        doc(ownerDb, `users/${MEMBER_1}/academiaProgress/bad-p`),
        validProgress(MEMBER_1, {
          topicId: 'bad-p',
          dimensions: { conceptual: 5, implementation: 0, independent: 0, transfer: 0 },
        }),
      ),
    );

    // Invalid revisionIntervalsDays length (empty / > 8)
    await assertFails(
      setDoc(
        doc(ownerDb, `users/${MEMBER_1}/academiaSettings/preferences`),
        validPreferences(MEMBER_1, { revisionIntervalsDays: [] }),
      ),
    );
    await assertFails(
      setDoc(
        doc(ownerDb, `users/${MEMBER_1}/academiaSettings/preferences`),
        validPreferences(MEMBER_1, { revisionIntervalsDays: [1, 2, 3, 4, 5, 6, 7, 8, 9] }),
      ),
    );

    // Unseen assessment kind rejected in v0.2
    await assertFails(
      setDoc(
        doc(ownerDb, `users/${MEMBER_1}/academiaAssessments/bad-a`),
        validAssessment(MEMBER_1, { kind: 'unseen' }),
      ),
    );

    // Removed member cannot create personal Academia data while removed
    await assertFails(
      setDoc(
        doc(authDb(REMOVED_A), `users/${REMOVED_A}/academiaProgress/${TOPIC_ID}`),
        validProgress(REMOVED_A),
      ),
    );
  });

  it('validates optional PB-2 problem guidance fields on problemBank documents', async () => {
    const adminDb = authDb(ADMIN_A);

    // Valid with all 5 optional PB-2 fields
    await assertSucceeds(
      setDoc(
        doc(adminDb, `teams/${TEAM_A}/problemBank/pb2-valid`),
        validProblem(TEAM_A, ADMIN_A, {
          purposeRole: 'guided',
          targetMinutes: 20,
          beforeYouSolve: 'Check 64-bit integer overflow before starting.',
          hints: ['Use long long.', 'Print n before updating.'],
          editorialSummary: 'Direct simulation using long long. Time depends on sequence length.',
        }),
      ),
    );

    // Invalid purposeRole
    await assertFails(
      setDoc(
        doc(adminDb, `teams/${TEAM_A}/problemBank/pb2-bad-role`),
        validProblem(TEAM_A, ADMIN_A, { purposeRole: 'invalid_role' }),
      ),
    );

    // Invalid targetMinutes (0 / > 600)
    await assertFails(
      setDoc(
        doc(adminDb, `teams/${TEAM_A}/problemBank/pb2-bad-time-zero`),
        validProblem(TEAM_A, ADMIN_A, { targetMinutes: 0 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(adminDb, `teams/${TEAM_A}/problemBank/pb2-bad-time-high`),
        validProblem(TEAM_A, ADMIN_A, { targetMinutes: 601 }),
      ),
    );

    // Too many hints (> 5)
    await assertFails(
      setDoc(
        doc(adminDb, `teams/${TEAM_A}/problemBank/pb2-bad-hints`),
        validProblem(TEAM_A, ADMIN_A, {
          hints: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
        }),
      ),
    );
  });
});
