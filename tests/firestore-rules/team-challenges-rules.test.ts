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
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { challengeDeleteAuditId } from '../../src/features/challenges/challengeValidation';

const PROJECT_ID = 'demo-cp-growth-hub';
const TEAM_A = 'team-alpha';
const TEAM_B = 'team-beta';

const ADMIN_UID = 'admin-uid-1';
const ADMIN_2_UID = 'admin-uid-2';
const CREATOR_UID = 'creator-uid-1';
const MEMBER_UID = 'member-uid-1';
const MEMBER_2_UID = 'member-uid-2';
const OTHER_TEAM_ADMIN_UID = 'beta-admin-uid-1';
const OTHER_TEAM_MEMBER_UID = 'beta-member-uid-1';
const NON_MEMBER_UID = 'non-member-uid-1';

const CHAL_ID = 'chal-1';

let testEnv: RulesTestEnvironment;

function authDb(uid: string, email = `${uid}@example.test`) {
  return testEnv
    .authenticatedContext(uid, { email, email_verified: true })
    .firestore();
}

function unauthDb() {
  return testEnv.unauthenticatedContext().firestore();
}

function challengePath(teamId: string, challengeId: string) {
  return `teams/${teamId}/challenges/${challengeId}`;
}

function countsPath(teamId: string, challengeId: string) {
  return `teams/${teamId}/challenges/${challengeId}/meta/counts`;
}

function participantPath(
  teamId: string,
  challengeId: string,
  uid: string,
) {
  return `teams/${teamId}/challenges/${challengeId}/participants/${uid}`;
}

function validChallengePayload(
  teamId: string,
  createdBy: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    teamId,
    createdBy,
    title: 'Convex Hull Trick Drill',
    url: 'https://codeforces.com/problemset/problem/1900/C',
    platform: 'codeforces',
    note: 'Great intro problem for CHT.',
    difficulty: '1900',
    status: 'active',
    outcome: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    endedAt: null,
    schemaVersion: 1,
    ...overrides,
  };
}

function zeroCountsPayload(overrides: Record<string, unknown> = {}) {
  return {
    interestedCount: 0,
    tryingCount: 0,
    solvedCount: 0,
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

async function seedTeamsAndMembers() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = Timestamp.now();

    for (const [teamId, adminUid] of [
      [TEAM_A, ADMIN_UID],
      [TEAM_B, OTHER_TEAM_ADMIN_UID],
    ] as const) {
      await setDoc(doc(db, 'teams', teamId), {
        teamId,
        name: `Team ${teamId}`,
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
    }

    const members: Array<[string, string, 'admin' | 'member']> = [
      [ADMIN_UID, TEAM_A, 'admin'],
      [ADMIN_2_UID, TEAM_A, 'admin'],
      [CREATOR_UID, TEAM_A, 'member'],
      [MEMBER_UID, TEAM_A, 'member'],
      [MEMBER_2_UID, TEAM_A, 'member'],
      [OTHER_TEAM_ADMIN_UID, TEAM_B, 'admin'],
      [OTHER_TEAM_MEMBER_UID, TEAM_B, 'member'],
    ];

    for (const [uid, teamId, role] of members) {
      await setDoc(doc(db, 'teamMembers', uid), {
        uid,
        teamId,
        role,
        status: 'active',
        joinedAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
    }
  });
}

async function seedChallenge(
  teamId: string,
  challengeId: string,
  options: {
    createdBy?: string;
    status?: 'active' | 'completed' | 'closed' | 'deleting';
    endedAt?: Timestamp | null;
    counts?: { interestedCount: number; tryingCount: number; solvedCount: number };
    participants?: Array<{ uid: string; status: 'interested' | 'trying' | 'solved' }>;
  } = {},
) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = Timestamp.now();
    const status = options.status ?? 'active';
    const endedAt =
      options.endedAt !== undefined
        ? options.endedAt
        : status === 'completed' || status === 'closed'
          ? now
          : null;

    await setDoc(doc(db, challengePath(teamId, challengeId)), {
      teamId,
      createdBy: options.createdBy ?? CREATOR_UID,
      title: 'Seeded Challenge',
      url: 'https://cses.fi/problemset/task/1068',
      platform: 'cses',
      note: 'Seeded problem note.',
      difficulty: 'Easy',
      status,
      outcome: status === 'completed' ? 'Solved via simulation.' : '',
      createdAt: now,
      updatedAt: now,
      endedAt,
      schemaVersion: 1,
    });

    await setDoc(doc(db, countsPath(teamId, challengeId)), {
      interestedCount: options.counts?.interestedCount ?? 0,
      tryingCount: options.counts?.tryingCount ?? 0,
      solvedCount: options.counts?.solvedCount ?? 0,
      updatedAt: now,
    });

    for (const p of options.participants ?? []) {
      await setDoc(doc(db, participantPath(teamId, challengeId, p.uid)), {
        uid: p.uid,
        status: p.status,
        joinedAt: now,
        updatedAt: now,
      });
    }
  });
}

type RulesDb = ReturnType<typeof authDb>;

async function createChallengeBatch(
  db: RulesDb,
  teamId: string,
  challengeId: string,
  uid: string,
  challengeOverrides: Record<string, unknown> = {},
  countsOverrides: Record<string, unknown> = {},
) {
  const batch = writeBatch(db);
  batch.set(
    doc(db, challengePath(teamId, challengeId)),
    validChallengePayload(teamId, uid, challengeOverrides),
  );
  batch.set(
    doc(db, countsPath(teamId, challengeId)),
    zeroCountsPayload(countsOverrides),
  );
  return batch.commit();
}

describe('Team Challenge Firestore Rules (M2-B)', () => {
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
    await seedTeamsAndMembers();
  });

  // -------------------------------------------------------------------------
  // 1. Parent Creation & Schema Validation
  // -------------------------------------------------------------------------
  describe('Parent challenge creation & schema', () => {
    it('allows any active member to atomically create challenge + zeroed counts', async () => {
      const db = authDb(MEMBER_UID);
      await assertSucceeds(createChallengeBatch(db, TEAM_A, CHAL_ID, MEMBER_UID));
    });

    it('allows omitting optional url and difficulty fields', async () => {
      const db = authDb(CREATOR_UID);
      const batch = writeBatch(db);
      const data = validChallengePayload(TEAM_A, CREATOR_UID);
      delete data['url'];
      delete data['difficulty'];
      batch.set(doc(db, challengePath(TEAM_A, 'chal-min')), data);
      batch.set(doc(db, countsPath(TEAM_A, 'chal-min')), zeroCountsPayload());
      await assertSucceeds(batch.commit());
    });

    it('denies non-member and unauthenticated creation', async () => {
      await assertFails(
        createChallengeBatch(authDb(NON_MEMBER_UID), TEAM_A, CHAL_ID, NON_MEMBER_UID),
      );
      await assertFails(
        createChallengeBatch(unauthDb(), TEAM_A, CHAL_ID, 'anon'),
      );
    });

    it('denies parent-only create and counts-only create', async () => {
      const db = authDb(CREATOR_UID);
      await assertFails(
        setDoc(
          doc(db, challengePath(TEAM_A, 'chal-only')),
          validChallengePayload(TEAM_A, CREATOR_UID),
        ),
      );
      await assertFails(
        setDoc(doc(db, countsPath(TEAM_A, 'chal-cnt')), zeroCountsPayload()),
      );
    });

    it('denies invalid initial counts (nonzero, negative, fractional, extra field)', async () => {
      const db = authDb(CREATOR_UID);
      await assertFails(
        createChallengeBatch(db, TEAM_A, 'c1', CREATOR_UID, {}, { interestedCount: 1 }),
      );
      await assertFails(
        createChallengeBatch(db, TEAM_A, 'c2', CREATOR_UID, {}, { tryingCount: -1 }),
      );
      await assertFails(
        createChallengeBatch(db, TEAM_A, 'c3', CREATOR_UID, {}, { solvedCount: 0.5 }),
      );
      await assertFails(
        createChallengeBatch(db, TEAM_A, 'c4', CREATOR_UID, {}, { extra: 0 }),
      );
    });

    it('rejects unknown/missing fields, wrong teamId/createdBy, invalid enums/URL/timestamps/schemaVersion', async () => {
      const db = authDb(CREATOR_UID);
      const badCases: Array<Record<string, unknown>> = [
        { extraField: 'nope' },
        { teamId: TEAM_B },
        { createdBy: MEMBER_UID },
        { platform: 'vjudge' },
        { status: 'completed' },
        { outcome: 'premature' },
        { endedAt: Timestamp.now() },
        { schemaVersion: 2 },
        { url: 'javascript:alert(1)' },
        { url: 'ftp://example.com/a' },
        { url: 'data:text/html,hi' },
        { title: 't'.repeat(161) },
        { title: '   \t\n  ' },
        { note: 'n'.repeat(501) },
        { note: '  \n\t  ' },
        { difficulty: 'd'.repeat(41) },
        { outcome: 'o'.repeat(1001) },
        { createdAt: Timestamp.fromMillis(Date.now() - 60_000) },
        { updatedAt: Timestamp.fromMillis(Date.now() - 60_000) },
      ];

      for (let i = 0; i < badCases.length; i += 1) {
        await assertFails(
          createChallengeBatch(db, TEAM_A, `bad-${i}`, CREATOR_UID, badCases[i]!),
        );
      }

      // Missing required field ('note')
      const missingNote = validChallengePayload(TEAM_A, CREATOR_UID);
      delete missingNote['note'];
      const batch = writeBatch(db);
      batch.set(doc(db, challengePath(TEAM_A, 'missing-note')), missingNote);
      batch.set(doc(db, countsPath(TEAM_A, 'missing-note')), zeroCountsPayload());
      await assertFails(batch.commit());
    });
  });

  // -------------------------------------------------------------------------
  // 2. Authorization & Lifecycle
  // -------------------------------------------------------------------------
  describe('Update authorization & lifecycle', () => {
    it('allows creator and Admin to edit active challenge; denies others', async () => {
      await seedChallenge(TEAM_A, CHAL_ID, { createdBy: CREATOR_UID, status: 'active' });

      await assertSucceeds(
        updateDoc(doc(authDb(CREATOR_UID), challengePath(TEAM_A, CHAL_ID)), {
          title: 'Updated by creator',
          updatedAt: serverTimestamp(),
        }),
      );
      await assertSucceeds(
        updateDoc(doc(authDb(ADMIN_UID), challengePath(TEAM_A, CHAL_ID)), {
          title: 'Updated by admin',
          outcome: 'a'.repeat(1000),
          updatedAt: serverTimestamp(),
        }),
      );
      await assertFails(
        updateDoc(doc(authDb(MEMBER_UID), challengePath(TEAM_A, CHAL_ID)), {
          title: 'Unauthorized edit',
          updatedAt: serverTimestamp(),
        }),
      );
      await assertFails(
        updateDoc(doc(authDb(NON_MEMBER_UID), challengePath(TEAM_A, CHAL_ID)), {
          title: 'Non-member edit',
          updatedAt: serverTimestamp(),
        }),
      );
      await assertFails(
        updateDoc(doc(unauthDb(), challengePath(TEAM_A, CHAL_ID)), {
          title: 'Unauth edit',
          updatedAt: serverTimestamp(),
        }),
      );
    });

    it('enforces active -> completed|closed with endedAt == request.time and blocks reopening', async () => {
      await seedChallenge(TEAM_A, 'c-comp', { createdBy: CREATOR_UID, status: 'active' });
      await seedChallenge(TEAM_A, 'c-close', { createdBy: CREATOR_UID, status: 'active' });

      // Missing endedAt on completion denied
      await assertFails(
        updateDoc(doc(authDb(CREATOR_UID), challengePath(TEAM_A, 'c-comp')), {
          status: 'completed',
          updatedAt: serverTimestamp(),
        }),
      );
      // Valid completion
      await assertSucceeds(
        updateDoc(doc(authDb(CREATOR_UID), challengePath(TEAM_A, 'c-comp')), {
          status: 'completed',
          endedAt: serverTimestamp(),
          outcome: 'Key idea: monotonic stack.',
          updatedAt: serverTimestamp(),
        }),
      );
      // Reopening completed denied (even by Admin)
      await assertFails(
        updateDoc(doc(authDb(ADMIN_UID), challengePath(TEAM_A, 'c-comp')), {
          status: 'active',
          endedAt: null,
          updatedAt: serverTimestamp(),
        }),
      );
      // Switching completed -> closed denied
      await assertFails(
        updateDoc(doc(authDb(ADMIN_UID), challengePath(TEAM_A, 'c-comp')), {
          status: 'closed',
          endedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      // Rewriting endedAt on completed denied
      await assertFails(
        updateDoc(doc(authDb(ADMIN_UID), challengePath(TEAM_A, 'c-comp')), {
          endedAt: Timestamp.now(),
          updatedAt: serverTimestamp(),
        }),
      );
      // Valid closure
      await assertSucceeds(
        updateDoc(doc(authDb(ADMIN_UID), challengePath(TEAM_A, 'c-close')), {
          status: 'closed',
          endedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      // Reopening closed denied
      await assertFails(
        updateDoc(doc(authDb(CREATOR_UID), challengePath(TEAM_A, 'c-close')), {
          status: 'active',
          endedAt: null,
          updatedAt: serverTimestamp(),
        }),
      );
    });

    it('restricts -> deleting to Admin and preserves endedAt', async () => {
      const ended = Timestamp.fromMillis(Date.now() - 10_000);
      await seedChallenge(TEAM_A, CHAL_ID, {
        createdBy: CREATOR_UID,
        status: 'completed',
        endedAt: ended,
      });

      // Non-admin creator cannot lock for deletion
      await assertFails(
        updateDoc(doc(authDb(CREATOR_UID), challengePath(TEAM_A, CHAL_ID)), {
          status: 'deleting',
          updatedAt: serverTimestamp(),
        }),
      );
      // Admin cannot rewrite endedAt while locking
      await assertFails(
        updateDoc(doc(authDb(ADMIN_UID), challengePath(TEAM_A, CHAL_ID)), {
          status: 'deleting',
          endedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      // Valid Admin lock preserving endedAt
      await assertSucceeds(
        updateDoc(doc(authDb(ADMIN_UID), challengePath(TEAM_A, CHAL_ID)), {
          status: 'deleting',
          updatedAt: serverTimestamp(),
        }),
      );
      // No transition out of deleting
      await assertFails(
        updateDoc(doc(authDb(ADMIN_UID), challengePath(TEAM_A, CHAL_ID)), {
          status: 'active',
          updatedAt: serverTimestamp(),
        }),
      );
    });
  });

  // -------------------------------------------------------------------------
  // 3. Participant Privacy (Option B) & Post-Closure Freeze
  // -------------------------------------------------------------------------
  describe('Participant privacy (Option B)', () => {
    it('enforces owner-only get and blocks list outside deleting', async () => {
      await seedChallenge(TEAM_A, CHAL_ID, {
        createdBy: CREATOR_UID,
        status: 'active',
        counts: { interestedCount: 1, tryingCount: 1, solvedCount: 0 },
        participants: [
          { uid: MEMBER_UID, status: 'interested' },
          { uid: MEMBER_2_UID, status: 'trying' },
        ],
      });

      // Owner can get own doc
      await assertSucceeds(
        getDoc(doc(authDb(MEMBER_UID), participantPath(TEAM_A, CHAL_ID, MEMBER_UID))),
      );
      // Owner cannot get another participant's doc
      await assertFails(
        getDoc(doc(authDb(MEMBER_UID), participantPath(TEAM_A, CHAL_ID, MEMBER_2_UID))),
      );
      // Admin cannot get another participant's doc while active
      await assertFails(
        getDoc(doc(authDb(ADMIN_UID), participantPath(TEAM_A, CHAL_ID, MEMBER_UID))),
      );
      // Ordinary member, creator, and Admin CANNOT list while active
      const colRef = (db: RulesDb) =>
        query(collection(db, `teams/${TEAM_A}/challenges/${CHAL_ID}/participants`), limit(400));
      await assertFails(getDocs(colRef(authDb(MEMBER_UID))));
      await assertFails(getDocs(colRef(authDb(CREATOR_UID))));
      await assertFails(getDocs(colRef(authDb(ADMIN_UID))));
      await assertFails(getDocs(colRef(authDb(NON_MEMBER_UID))));
      await assertFails(getDocs(colRef(unauthDb())));
    });

    it('allows Admin get/list(limit(400)) ONLY while status == deleting', async () => {
      await seedChallenge(TEAM_A, CHAL_ID, {
        status: 'deleting',
        counts: { interestedCount: 1, tryingCount: 0, solvedCount: 0 },
        participants: [{ uid: MEMBER_UID, status: 'interested' }],
      });

      await assertSucceeds(
        getDoc(doc(authDb(ADMIN_UID), participantPath(TEAM_A, CHAL_ID, MEMBER_UID))),
      );
      const snap = await assertSucceeds(
        getDocs(
          query(
            collection(authDb(ADMIN_UID), `teams/${TEAM_A}/challenges/${CHAL_ID}/participants`),
            limit(400),
          ),
        ),
      );
      expect(snap.size).toBe(1);

      // Ordinary member STILL cannot list during deleting
      await assertFails(
        getDocs(
          query(
            collection(authDb(MEMBER_UID), `teams/${TEAM_A}/challenges/${CHAL_ID}/participants`),
            limit(400),
          ),
        ),
      );
    });

    it('blocks participant writes after completed, closed, or deleting', async () => {
      for (const status of ['completed', 'closed', 'deleting'] as const) {
        const cid = `frozen-${status}`;
        await seedChallenge(TEAM_A, cid, { status });
        const db = authDb(MEMBER_UID);
        const batch = writeBatch(db);
        batch.set(doc(db, participantPath(TEAM_A, cid, MEMBER_UID)), {
          uid: MEMBER_UID,
          status: 'interested',
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, countsPath(TEAM_A, cid)), {
          interestedCount: 1,
          updatedAt: serverTimestamp(),
        });
        await assertFails(batch.commit());
      }
    });
  });

  // -------------------------------------------------------------------------
  // 4. Counter Integrity & Atomic Participant Transactions
  // -------------------------------------------------------------------------
  describe('Counter integrity', () => {
    it('maintains exact counters across interested -> trying -> solved -> interested', async () => {
      await seedChallenge(TEAM_A, CHAL_ID, { status: 'active' });
      const db = authDb(MEMBER_UID);
      const pRef = doc(db, participantPath(TEAM_A, CHAL_ID, MEMBER_UID));
      const cRef = doc(db, countsPath(TEAM_A, CHAL_ID));

      // Create: interested
      await assertSucceeds(
        runTransaction(db, async (tx) => {
          const c = (await tx.get(cRef)).data()!;
          tx.set(pRef, {
            uid: MEMBER_UID,
            status: 'interested',
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          tx.update(cRef, {
            interestedCount: (c['interestedCount'] as number) + 1,
            updatedAt: serverTimestamp(),
          });
        }),
      );

      const transition = async (
        fromField: string,
        toStatus: 'interested' | 'trying' | 'solved',
        toField: string,
      ) => {
        await assertSucceeds(
          runTransaction(db, async (tx) => {
            const c = (await tx.get(cRef)).data()!;
            tx.update(pRef, { status: toStatus, updatedAt: serverTimestamp() });
            tx.update(cRef, {
              [fromField]: (c[fromField] as number) - 1,
              [toField]: (c[toField] as number) + 1,
              updatedAt: serverTimestamp(),
            });
          }),
        );
      };

      await transition('interestedCount', 'trying', 'tryingCount');
      await transition('tryingCount', 'solved', 'solvedCount');
      await transition('solvedCount', 'interested', 'interestedCount');

      const finalCounts = (await getDoc(cRef)).data()!;
      expect(finalCounts['interestedCount']).toBe(1);
      expect(finalCounts['tryingCount']).toBe(0);
      expect(finalCounts['solvedCount']).toBe(0);
    });

    it('rejects unpaired writes, wrong deltas, invalid status, same-status, and cross-user writes', async () => {
      await seedChallenge(TEAM_A, CHAL_ID, {
        status: 'active',
        counts: { interestedCount: 1, tryingCount: 0, solvedCount: 0 },
        participants: [{ uid: MEMBER_UID, status: 'interested' }],
      });

      const db = authDb(MEMBER_UID);
      const pRef = doc(db, participantPath(TEAM_A, CHAL_ID, MEMBER_UID));
      const cRef = doc(db, countsPath(TEAM_A, CHAL_ID));

      // Direct counter manipulation
      await assertFails(updateDoc(cRef, { solvedCount: 99, updatedAt: serverTimestamp() }));
      // Participant-only update without counter update
      await assertFails(updateDoc(pRef, { status: 'trying', updatedAt: serverTimestamp() }));
      // Same-status update
      await assertFails(
        runTransaction(db, async (tx) => {
          tx.update(pRef, { status: 'interested', updatedAt: serverTimestamp() });
          tx.update(cRef, { updatedAt: serverTimestamp() });
        }),
      );
      // Invalid status ('done' must never fall through to solvedCount)
      const invalidBatch = writeBatch(db);
      invalidBatch.update(pRef, { status: 'done', updatedAt: serverTimestamp() });
      invalidBatch.update(cRef, {
        interestedCount: 0,
        solvedCount: 1,
        updatedAt: serverTimestamp(),
      });
      await assertFails(invalidBatch.commit());
      // Wrong delta (+2 instead of +1)
      const badDelta = writeBatch(db);
      badDelta.update(pRef, { status: 'trying', updatedAt: serverTimestamp() });
      badDelta.update(cRef, {
        interestedCount: 0,
        tryingCount: 2,
        updatedAt: serverTimestamp(),
      });
      await assertFails(badDelta.commit());
      // Member 2 writing Member 1's participant doc
      await assertFails(
        updateDoc(doc(authDb(MEMBER_2_UID), participantPath(TEAM_A, CHAL_ID, MEMBER_UID)), {
          status: 'solved',
          updatedAt: serverTimestamp(),
        }),
      );
    });
  });

  // -------------------------------------------------------------------------
  // 5. Counts Read Privacy
  // -------------------------------------------------------------------------
  describe('Counts read privacy', () => {
    it('allows member read for active/completed/closed, denies deleting; Admin allowed in deleting', async () => {
      for (const status of ['active', 'completed', 'closed'] as const) {
        await seedChallenge(TEAM_A, `cnt-${status}`, { status });
        await assertSucceeds(getDoc(doc(authDb(MEMBER_UID), countsPath(TEAM_A, `cnt-${status}`))));
      }
      await seedChallenge(TEAM_A, 'cnt-deleting', { status: 'deleting' });
      await assertFails(getDoc(doc(authDb(MEMBER_UID), countsPath(TEAM_A, 'cnt-deleting'))));
      await assertSucceeds(getDoc(doc(authDb(ADMIN_UID), countsPath(TEAM_A, 'cnt-deleting'))));
      await assertFails(getDoc(doc(authDb(NON_MEMBER_UID), countsPath(TEAM_A, 'cnt-deleting'))));
      await assertFails(getDoc(doc(unauthDb(), countsPath(TEAM_A, 'cnt-deleting'))));
    });
  });

  // -------------------------------------------------------------------------
  // 6. Deletion, Recovery, Audit & Mandatory Security Investigation
  // -------------------------------------------------------------------------
  describe('Deletion, recovery & audit log', () => {
    it('supports full Admin cleanup + atomic finalization and blocks partial/duplicate ops', async () => {
      await seedChallenge(TEAM_A, CHAL_ID, {
        status: 'active',
        counts: { interestedCount: 1, tryingCount: 0, solvedCount: 0 },
        participants: [{ uid: MEMBER_UID, status: 'interested' }],
      });
      const adminDb = authDb(ADMIN_UID);
      const admin2Db = authDb(ADMIN_2_UID);

      // Admin cannot delete participant before 'deleting'
      await assertFails(deleteDoc(doc(adminDb, participantPath(TEAM_A, CHAL_ID, MEMBER_UID))));

      // Lock for deletion
      await assertSucceeds(
        updateDoc(doc(adminDb, challengePath(TEAM_A, CHAL_ID)), {
          status: 'deleting',
          updatedAt: serverTimestamp(),
        }),
      );

      // Second Admin resumes cleanup
      await assertSucceeds(deleteDoc(doc(admin2Db, participantPath(TEAM_A, CHAL_ID, MEMBER_UID))));

      // Partial finalization: parent-only, counts-only, audit-only ALL denied
      await assertFails(deleteDoc(doc(admin2Db, challengePath(TEAM_A, CHAL_ID))));
      await assertFails(deleteDoc(doc(admin2Db, countsPath(TEAM_A, CHAL_ID))));
      const auditId = challengeDeleteAuditId(TEAM_A, CHAL_ID);
      await assertFails(
        setDoc(doc(admin2Db, 'auditLogs', auditId), {
          teamId: TEAM_A,
          actorUid: ADMIN_2_UID,
          action: 'challenge_deleted',
          targetType: 'team_challenge',
          targetId: CHAL_ID,
          createdAt: serverTimestamp(),
          schemaVersion: 1,
        }),
      );

      // Valid 3-doc atomic finalization
      const finalBatch = writeBatch(admin2Db);
      finalBatch.delete(doc(admin2Db, countsPath(TEAM_A, CHAL_ID)));
      finalBatch.delete(doc(admin2Db, challengePath(TEAM_A, CHAL_ID)));
      finalBatch.set(doc(admin2Db, 'auditLogs', auditId), {
        teamId: TEAM_A,
        actorUid: ADMIN_2_UID,
        action: 'challenge_deleted',
        targetType: 'team_challenge',
        targetId: CHAL_ID,
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      });
      await assertSucceeds(finalBatch.commit());

      // Audit is immutable and non-deletable
      await assertFails(
        updateDoc(doc(admin2Db, 'auditLogs', auditId), { targetType: 'other' }),
      );
      await assertFails(deleteDoc(doc(admin2Db, 'auditLogs', auditId)));
    });

    it('DOCUMENTS SPARK LIMITATION: Rules allow orphan participant & nonzero counts during Admin finalization', async () => {
      await seedChallenge(TEAM_A, 'chal-orphan', {
        status: 'deleting',
        counts: { interestedCount: 1, tryingCount: 0, solvedCount: 0 },
        participants: [{ uid: MEMBER_UID, status: 'interested' }],
      });
      const adminDb = authDb(ADMIN_UID);
      const auditId = challengeDeleteAuditId(TEAM_A, 'chal-orphan');

      // Intentionally skip deleting participant doc AND leave nonzero count
      const finalBatch = writeBatch(adminDb);
      finalBatch.delete(doc(adminDb, countsPath(TEAM_A, 'chal-orphan')));
      finalBatch.delete(doc(adminDb, challengePath(TEAM_A, 'chal-orphan')));
      finalBatch.set(doc(adminDb, 'auditLogs', auditId), {
        teamId: TEAM_A,
        actorUid: ADMIN_UID,
        action: 'challenge_deleted',
        targetType: 'team_challenge',
        targetId: 'chal-orphan',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      });

      // Firestore Rules cannot query subcollections to verify empty participants;
      // the Admin cleanup service is responsible for draining participants first.
      await assertSucceeds(finalBatch.commit());
    });

    it('rejects wrong audit targetType/ID and prevents cross-team collisions (underscores, colons, Unicode)', async () => {
      await seedChallenge(TEAM_A, 'bad-audit', { status: 'deleting' });
      const adminDb = authDb(ADMIN_UID);
      const wrongTarget = writeBatch(adminDb);
      wrongTarget.delete(doc(adminDb, countsPath(TEAM_A, 'bad-audit')));
      wrongTarget.delete(doc(adminDb, challengePath(TEAM_A, 'bad-audit')));
      wrongTarget.set(doc(adminDb, 'auditLogs', challengeDeleteAuditId(TEAM_A, 'bad-audit')), {
        teamId: TEAM_A,
        actorUid: ADMIN_UID,
        action: 'challenge_deleted',
        targetType: 'challenge', // Wrong: must be 'team_challenge'
        targetId: 'bad-audit',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      });
      await assertFails(wrongTarget.commit());

      // Collision-free ASCII/underscore/colon audit ID pairs
      const pairs: Array<[string, string]> = [
        ['team_1', 'c'],
        ['team', '1_c'],
        ['a:b', 'c'],
        ['a', 'b:c'],
      ];

      for (const [tid, cid] of pairs) {
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          const db = ctx.firestore();
          const now = Timestamp.now();
          await setDoc(doc(db, 'teams', tid), {
            teamId: tid,
            name: tid,
            createdBy: `adm-${tid}`,
            createdAt: now,
            updatedAt: now,
            schemaVersion: 1,
          });
          await setDoc(doc(db, 'teamMembers', `adm-${tid}`), {
            uid: `adm-${tid}`,
            teamId: tid,
            role: 'admin',
            status: 'active',
            joinedAt: now,
            updatedAt: now,
            schemaVersion: 1,
          });
        });
        await seedChallenge(tid, cid, { status: 'deleting' });
        const db = authDb(`adm-${tid}`);
        const aid = challengeDeleteAuditId(tid, cid);
        const batch = writeBatch(db);
        batch.delete(doc(db, countsPath(tid, cid)));
        batch.delete(doc(db, challengePath(tid, cid)));
        batch.set(doc(db, 'auditLogs', aid), {
          teamId: tid,
          actorUid: `adm-${tid}`,
          action: 'challenge_deleted',
          targetType: 'team_challenge',
          targetId: cid,
          createdAt: serverTimestamp(),
          schemaVersion: 1,
        });
        await assertSucceeds(batch.commit());
      }
    });

    it('verifies Unicode (Bangla, emoji, mixed) audit ID parity between JS String.length and Rules .size()', async () => {
      const cases: Array<[string, string]> = [
        ['টিম', 'চ্যালেঞ্জ-1'],
        ['🚀', 'chal-emoji'],
        ['টিম🚀', 'চ্যালেঞ্জ-2'],
      ];

      for (const [tid, cid] of cases) {
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          const db = ctx.firestore();
          const now = Timestamp.now();
          await setDoc(doc(db, 'teams', tid), {
            teamId: tid,
            name: tid,
            createdBy: 'adm-unicode',
            createdAt: now,
            updatedAt: now,
            schemaVersion: 1,
          });
          await setDoc(doc(db, 'teamMembers', 'adm-unicode'), {
            uid: 'adm-unicode',
            teamId: tid,
            role: 'admin',
            status: 'active',
            joinedAt: now,
            updatedAt: now,
            schemaVersion: 1,
          });
        });

        await seedChallenge(tid, cid, { status: 'deleting' });
        const db = authDb('adm-unicode');
        const aid = challengeDeleteAuditId(tid, cid);
        const batch = writeBatch(db);
        batch.delete(doc(db, countsPath(tid, cid)));
        batch.delete(doc(db, challengePath(tid, cid)));
        batch.set(doc(db, 'auditLogs', aid), {
          teamId: tid,
          actorUid: 'adm-unicode',
          action: 'challenge_deleted',
          targetType: 'team_challenge',
          targetId: cid,
          createdAt: serverTimestamp(),
          schemaVersion: 1,
        });
        await assertSucceeds(batch.commit());
      }
    });
  });

  // -------------------------------------------------------------------------
  // 7. Cross-Team Isolation
  // -------------------------------------------------------------------------
  describe('Cross-team isolation', () => {
    it('denies Team B members and Admins from accessing Team A challenge data', async () => {
      await seedChallenge(TEAM_A, CHAL_ID, { status: 'active' });
      await assertFails(getDoc(doc(authDb(OTHER_TEAM_MEMBER_UID), challengePath(TEAM_A, CHAL_ID))));
      await assertFails(getDoc(doc(authDb(OTHER_TEAM_ADMIN_UID), challengePath(TEAM_A, CHAL_ID))));
      await assertFails(getDoc(doc(authDb(OTHER_TEAM_ADMIN_UID), countsPath(TEAM_A, CHAL_ID))));
      await assertFails(
        createChallengeBatch(authDb(OTHER_TEAM_ADMIN_UID), TEAM_A, 'evil', OTHER_TEAM_ADMIN_UID),
      );
    });
  });
});
