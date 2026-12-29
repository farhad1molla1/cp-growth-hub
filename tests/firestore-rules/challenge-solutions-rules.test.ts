import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const PROJECT_ID = 'demo-cp-growth-hub';
const TEAM_A = 'team-alpha';
const ADMIN_UID = 'admin-uid-1';
const MEMBER_1 = 'member-uid-1';
const MEMBER_2 = 'member-uid-2';
const NON_MEMBER = 'non-member-uid-1';
const CHAL_ID = 'chal-sol-1';

let testEnv: RulesTestEnvironment;

function authDb(uid: string) {
  return testEnv
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true })
    .firestore();
}

function solPath(teamId: string, challengeId: string, uid: string) {
  return `teams/${teamId}/challenges/${challengeId}/solutions/${uid}`;
}

function validSolution(uid: string, overrides: Record<string, unknown> = {}) {
  return {
    uid,
    authorDisplayName: `User ${uid}`,
    language: 'cpp',
    code: '#include <iostream>\nint main() { return 0; }',
    note: 'Clean O(n) solution.',
    visibility: 'private',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
    ...overrides,
  };
}

async function seedBaseline(chalStatus: 'active' | 'completed' | 'closed' | 'deleting' = 'active') {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(db, 'teams', TEAM_A), {
      teamId: TEAM_A,
      name: 'Alpha Team',
      createdBy: ADMIN_UID,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
    for (const [uid, role] of [
      [ADMIN_UID, 'admin'],
      [MEMBER_1, 'member'],
      [MEMBER_2, 'member'],
    ] as const) {
      await setDoc(doc(db, 'teamMembers', uid), {
        uid,
        teamId: TEAM_A,
        role,
        status: 'active',
        joinedAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
    }
    await setDoc(doc(db, `teams/${TEAM_A}/challenges/${CHAL_ID}`), {
      teamId: TEAM_A,
      createdBy: MEMBER_1,
      title: 'Workspace Challenge',
      url: '',
      platform: 'codeforces',
      note: 'Good DP problem.',
      difficulty: '1600',
      description: 'Given n, compute the answer.',
      constraints: '1 <= n <= 1e5',
      inputSpec: 'One integer n.',
      outputSpec: 'Print one integer.',
      sampleInput: '5',
      sampleOutput: '10',
      status: chalStatus,
      outcome: '',
      createdAt: now,
      updatedAt: now,
      endedAt: chalStatus === 'completed' || chalStatus === 'closed' ? now : null,
      schemaVersion: 1,
    });
    await setDoc(doc(db, `teams/${TEAM_A}/challenges/${CHAL_ID}/meta/counts`), {
      interestedCount: 0,
      tryingCount: 0,
      solvedCount: 0,
      updatedAt: now,
    });
  });
}

describe('Challenge Solutions & Problem Fields Firestore Rules (Stage 5-B)', () => {
  beforeAll(async () => {
    const rules = readFileSync(resolve('firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seedBaseline('active');
  });

  it('enforces private-by-default creation and owner-only read (denies other members AND Admin)', async () => {
    const m1Db = authDb(MEMBER_1);
    const m2Db = authDb(MEMBER_2);
    const adminDb = authDb(ADMIN_UID);
    const nonDb = authDb(NON_MEMBER);

    // Direct create as 'shared' must be denied (private by default)
    await assertFails(
      setDoc(doc(m1Db, solPath(TEAM_A, CHAL_ID, MEMBER_1)), validSolution(MEMBER_1, { visibility: 'shared' })),
    );

    // Valid private create
    await assertSucceeds(
      setDoc(doc(m1Db, solPath(TEAM_A, CHAL_ID, MEMBER_1)), validSolution(MEMBER_1)),
    );

    // Owner can read own private solution
    await assertSucceeds(getDoc(doc(m1Db, solPath(TEAM_A, CHAL_ID, MEMBER_1))));
    // Other member, Admin, and non-member CANNOT read private solution
    await assertFails(getDoc(doc(m2Db, solPath(TEAM_A, CHAL_ID, MEMBER_1))));
    await assertFails(getDoc(doc(adminDb, solPath(TEAM_A, CHAL_ID, MEMBER_1))));
    await assertFails(getDoc(doc(nonDb, solPath(TEAM_A, CHAL_ID, MEMBER_1))));

    // Unfiltered list queries by member OR Admin MUST be denied outside 'deleting'
    const solCol = (db: ReturnType<typeof authDb>) =>
      collection(db, `teams/${TEAM_A}/challenges/${CHAL_ID}/solutions`);
    await assertFails(getDocs(query(solCol(m2Db), limit(50))));
    await assertFails(getDocs(query(solCol(adminDb), limit(50))));

    // Shared-only list succeeds and returns 0 private docs
    const sharedSnap = await assertSucceeds(
      getDocs(query(solCol(m2Db), where('visibility', '==', 'shared'), limit(50))),
    );
    expect(sharedSnap.empty).toBe(true);
  });

  it('allows explicit share/unshare and owner-only update/delete', async () => {
    const m1Db = authDb(MEMBER_1);
    const m2Db = authDb(MEMBER_2);
    const nonDb = authDb(NON_MEMBER);

    await assertSucceeds(
      setDoc(doc(m1Db, solPath(TEAM_A, CHAL_ID, MEMBER_1)), validSolution(MEMBER_1)),
    );

    // Explicit share
    await assertSucceeds(
      updateDoc(doc(m1Db, solPath(TEAM_A, CHAL_ID, MEMBER_1)), {
        visibility: 'shared',
        updatedAt: serverTimestamp(),
      }),
    );

    // Active member can read shared; non-member cannot
    await assertSucceeds(getDoc(doc(m2Db, solPath(TEAM_A, CHAL_ID, MEMBER_1))));
    await assertFails(getDoc(doc(nonDb, solPath(TEAM_A, CHAL_ID, MEMBER_1))));

    // Other member cannot edit or delete
    await assertFails(
      updateDoc(doc(m2Db, solPath(TEAM_A, CHAL_ID, MEMBER_1)), {
        code: 'hacked',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(deleteDoc(doc(m2Db, solPath(TEAM_A, CHAL_ID, MEMBER_1))));

    // Cannot mutate immutable fields or write as another UID
    await assertFails(
      updateDoc(doc(m1Db, solPath(TEAM_A, CHAL_ID, MEMBER_1)), {
        uid: MEMBER_2,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(m1Db, solPath(TEAM_A, CHAL_ID, MEMBER_2)), validSolution(MEMBER_2)),
    );

    // Unshare revokes future access
    await assertSucceeds(
      updateDoc(doc(m1Db, solPath(TEAM_A, CHAL_ID, MEMBER_1)), {
        visibility: 'private',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(getDoc(doc(m2Db, solPath(TEAM_A, CHAL_ID, MEMBER_1))));

    // Owner delete allowed while not deleting
    await assertSucceeds(deleteDoc(doc(m1Db, solPath(TEAM_A, CHAL_ID, MEMBER_1))));
  });

  it('allows Admin cleanup read/list/delete ONLY when challenge is deleting and blocks owner writes', async () => {
    await testEnv.clearFirestore();
    await seedBaseline('deleting');

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(db, solPath(TEAM_A, CHAL_ID, MEMBER_1)), {
        uid: MEMBER_1,
        authorDisplayName: 'Member 1',
        language: 'python',
        code: 'print(42)',
        note: '',
        visibility: 'private',
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
    });

    const m1Db = authDb(MEMBER_1);
    const m2Db = authDb(MEMBER_2);
    const adminDb = authDb(ADMIN_UID);

    // Owner cannot write/update/delete while deleting
    await assertFails(
      updateDoc(doc(m1Db, solPath(TEAM_A, CHAL_ID, MEMBER_1)), {
        code: 'print(43)',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(deleteDoc(doc(m1Db, solPath(TEAM_A, CHAL_ID, MEMBER_1))));

    // Ordinary member cannot list during deleting
    await assertFails(
      getDocs(query(collection(m2Db, `teams/${TEAM_A}/challenges/${CHAL_ID}/solutions`), limit(50))),
    );

    // Admin CAN list and delete during deleting
    const listSnap = await assertSucceeds(
      getDocs(query(collection(adminDb, `teams/${TEAM_A}/challenges/${CHAL_ID}/solutions`), limit(400))),
    );
    expect(listSnap.size).toBe(1);
    await assertSucceeds(deleteDoc(doc(adminDb, solPath(TEAM_A, CHAL_ID, MEMBER_1))));
  });

  it('enforces optional problem field bounds on challenges while keeping backward compatibility', async () => {
    const m1Db = authDb(MEMBER_1);
    const batch = writeBatch(m1Db);
    batch.set(doc(m1Db, `teams/${TEAM_A}/challenges/chal-prob-bad`), {
      teamId: TEAM_A,
      createdBy: MEMBER_1,
      title: 'Too long desc',
      platform: 'codeforces',
      note: 'Note',
      description: 'd'.repeat(6001),
      status: 'active',
      outcome: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      endedAt: null,
      schemaVersion: 1,
    });
    batch.set(doc(m1Db, `teams/${TEAM_A}/challenges/chal-prob-bad/meta/counts`), {
      interestedCount: 0,
      tryingCount: 0,
      solvedCount: 0,
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());

    const good = writeBatch(m1Db);
    good.set(doc(m1Db, `teams/${TEAM_A}/challenges/chal-prob-ok`), {
      teamId: TEAM_A,
      createdBy: MEMBER_1,
      title: 'Valid problem fields',
      platform: 'cses',
      note: 'Note',
      description: 'Statement here.',
      constraints: 'n <= 2e5',
      sampleInput: '1 2',
      sampleOutput: '3',
      status: 'active',
      outcome: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      endedAt: null,
      schemaVersion: 1,
    });
    good.set(doc(m1Db, `teams/${TEAM_A}/challenges/chal-prob-ok/meta/counts`), {
      interestedCount: 0,
      tryingCount: 0,
      solvedCount: 0,
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(good.commit());
  });
});
