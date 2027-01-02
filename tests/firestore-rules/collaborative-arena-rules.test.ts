import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  clearIsolatedFirestore,
  createIsolatedRulesTestEnv,
} from './rulesTestEnv';

const TEAM_A = 'team-alpha';
const TEAM_B = 'team-beta';
const ADMIN_A = 'admin-a';
const MEMBER_1 = 'member-a1';
const MEMBER_2 = 'member-a2';
const REMOVED_A = 'removed-a';
const MEMBER_B = 'member-b1';
const SESSION_ID = 'sess-1';

let testEnv: RulesTestEnvironment;

function authDb(uid: string) {
  return testEnv
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true })
    .firestore();
}

describe('v0.2.2 Collaborative Arena Firestore Rules', () => {
  beforeAll(async () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    testEnv = await createIsolatedRulesTestEnv(rules);
  });

  beforeEach(async () => {
    await clearIsolatedFirestore(testEnv);
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(db, `teams/${TEAM_A}`), {
        teamId: TEAM_A,
        name: 'Alpha',
        createdBy: ADMIN_A,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
      await setDoc(doc(db, `teams/${TEAM_B}`), {
        teamId: TEAM_B,
        name: 'Beta',
        createdBy: MEMBER_B,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
      for (const [uid, teamId, role, status] of [
        [ADMIN_A, TEAM_A, 'admin', 'active'],
        [MEMBER_1, TEAM_A, 'member', 'active'],
        [MEMBER_2, TEAM_A, 'member', 'active'],
        [REMOVED_A, TEAM_A, 'member', 'removed'],
        [MEMBER_B, TEAM_B, 'member', 'active'],
      ] as const) {
        await setDoc(doc(db, `teamMembers/${uid}`), {
          uid,
          teamId,
          role,
          status,
          joinedAt: now,
          updatedAt: now,
          schemaVersion: 1,
        });
      }
      await setDoc(doc(db, `teams/${TEAM_A}/sessions/${SESSION_ID}`), {
        teamId: TEAM_A,
        createdBy: ADMIN_A,
        title: 'Shared Practice',
        status: 'active',
        outcome: '',
        scheduledStartAt: null,
        startedAt: now,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it('allows active members to add problems with immutable addedBy, while blocking forgery, cross-member edit/delete, and unauthorized access', async () => {
    const m1Db = authDb(MEMBER_1);
    const m2Db = authDb(MEMBER_2);
    const removedDb = authDb(REMOVED_A);
    const otherTeamDb = authDb(MEMBER_B);
    const adminDb = authDb(ADMIN_A);
    const probPath = `teams/${TEAM_A}/sessions/${SESSION_ID}/problems/prob-m1`;

    // Member 1 can add a problem attributed strictly to themselves
    await assertSucceeds(
      setDoc(doc(m1Db, probPath), {
        title: 'Tree Diameter',
        url: 'https://cses.fi/problemset/task/1131',
        order: 0,
        addedBy: MEMBER_1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Forged addedBy is rejected
    await assertFails(
      setDoc(doc(m1Db, `teams/${TEAM_A}/sessions/${SESSION_ID}/problems/prob-forge`), {
        title: 'Forged',
        url: 'https://cses.fi/problemset/task/1068',
        order: 1,
        addedBy: MEMBER_2,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Member 1 cannot reassign addedBy on update
    await assertFails(
      updateDoc(doc(m1Db, probPath), {
        addedBy: MEMBER_2,
        updatedAt: serverTimestamp(),
      }),
    );

    // Member 1 can update own problem title/url
    await assertSucceeds(
      updateDoc(doc(m1Db, probPath), {
        title: 'Tree Diameter (CSES)',
        updatedAt: serverTimestamp(),
      }),
    );

    // Member 2 cannot edit or delete Member 1's problem
    await assertFails(
      updateDoc(doc(m2Db, probPath), {
        title: 'Hijacked',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(deleteDoc(doc(m2Db, probPath)));

    // Removed and cross-team users denied read/create/delete
    await assertFails(getDoc(doc(removedDb, probPath)));
    await assertFails(getDoc(doc(otherTeamDb, probPath)));
    await assertFails(
      setDoc(doc(removedDb, `teams/${TEAM_A}/sessions/${SESSION_ID}/problems/prob-rem`), {
        title: 'No',
        url: '',
        order: 2,
        addedBy: REMOVED_A,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Admin can delete any problem in own team
    await assertSucceeds(deleteDoc(doc(adminDb, probPath)));
  });

  it('enforces strict active-member text-only discussion rules with immutable messages and authorUid checks', async () => {
    const m1Db = authDb(MEMBER_1);
    const m2Db = authDb(MEMBER_2);
    const adminDb = authDb(ADMIN_A);
    const removedDb = authDb(REMOVED_A);
    const otherTeamDb = authDb(MEMBER_B);
    const msgPath = `teams/${TEAM_A}/sessions/${SESSION_ID}/messages/msg-1`;

    // Member 1 can post a valid message
    await assertSucceeds(
      setDoc(doc(m1Db, msgPath), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_1,
        body: 'Watch out for 64-bit overflow!',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Active teammate can read
    await assertSucceeds(getDoc(doc(m2Db, msgPath)));

    // Forged authorUid rejected
    await assertFails(
      setDoc(doc(m1Db, `teams/${TEAM_A}/sessions/${SESSION_ID}/messages/msg-forge`), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_2,
        body: 'Impersonation',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Empty / blank / oversized body rejected
    await assertFails(
      setDoc(doc(m1Db, `teams/${TEAM_A}/sessions/${SESSION_ID}/messages/msg-empty`), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_1,
        body: '   ',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );
    await assertFails(
      setDoc(doc(m1Db, `teams/${TEAM_A}/sessions/${SESSION_ID}/messages/msg-big`), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_1,
        body: 'x'.repeat(1001),
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Updates are immutable (denied even for author and Admin)
    await assertFails(
      updateDoc(doc(m1Db, msgPath), { body: 'Edited' }),
    );
    await assertFails(
      updateDoc(doc(adminDb, msgPath), { body: 'Edited' }),
    );

    // Member 2 cannot delete Member 1's message
    await assertFails(deleteDoc(doc(m2Db, msgPath)));

    // Removed and cross-team denied read/create/delete
    await assertFails(getDoc(doc(removedDb, msgPath)));
    await assertFails(getDoc(doc(otherTeamDb, msgPath)));
    await assertFails(deleteDoc(doc(otherTeamDb, msgPath)));

    // Admin can delete any message in own team
    await assertSucceeds(deleteDoc(doc(adminDb, msgPath)));
  });

  it('rejects mismatched teamId/sessionId, extra fields, cross-team create, and writes during deleting lock', async () => {
    const m1Db = authDb(MEMBER_1);
    const adminDb = authDb(ADMIN_A);
    const otherTeamDb = authDb(MEMBER_B);
    const sessPath = `teams/${TEAM_A}/sessions/${SESSION_ID}`;
    const msgBase = `teams/${TEAM_A}/sessions/${SESSION_ID}/messages`;

    // Mismatched teamId
    await assertFails(
      setDoc(doc(m1Db, `${msgBase}/bad-team`), {
        teamId: TEAM_B,
        sessionId: SESSION_ID,
        authorUid: MEMBER_1,
        body: 'Wrong team',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Mismatched sessionId
    await assertFails(
      setDoc(doc(m1Db, `${msgBase}/bad-sess`), {
        teamId: TEAM_A,
        sessionId: 'other-session',
        authorUid: MEMBER_1,
        body: 'Wrong session',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Unexpected extra field
    await assertFails(
      setDoc(doc(m1Db, `${msgBase}/extra-field`), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_1,
        body: 'Extra field',
        attachmentUrl: 'https://example.com/file.png',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Cross-team message create denied
    await assertFails(
      setDoc(doc(otherTeamDb, `${msgBase}/cross-team`), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_B,
        body: 'Cross-team intruder',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Non-admin cannot set deleting lock
    await assertFails(
      updateDoc(doc(m1Db, sessPath), {
        status: 'deleting',
        updatedAt: serverTimestamp(),
      }),
    );

    // Admin sets deleting lock
    await assertSucceeds(
      updateDoc(doc(adminDb, sessPath), {
        status: 'deleting',
        updatedAt: serverTimestamp(),
      }),
    );

    // Once locked to deleting, new messages and new problems are rejected
    await assertFails(
      setDoc(doc(m1Db, `${msgBase}/after-lock`), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_1,
        body: 'Too late',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );
    await assertFails(
      setDoc(doc(m1Db, `teams/${TEAM_A}/sessions/${SESSION_ID}/problems/after-lock`), {
        title: 'Too late',
        url: '',
        order: 9,
        addedBy: MEMBER_1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('validates optional problemId reference integrity on session messages (v0.3-A)', async () => {
    const m1Db = authDb(MEMBER_1);
    const otherSessionId = 'sess-other';
    const probA = 'prob-a';
    const probOtherSession = 'prob-other-sess';
    const probOtherTeam = 'prob-other-team';

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(db, `teams/${TEAM_A}/sessions/${SESSION_ID}/problems/${probA}`), {
        title: 'Problem A',
        url: '',
        order: 0,
        addedBy: MEMBER_1,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, `teams/${TEAM_A}/sessions/${otherSessionId}`), {
        teamId: TEAM_A,
        createdBy: ADMIN_A,
        title: 'Other Session',
        status: 'active',
        outcome: '',
        scheduledStartAt: null,
        startedAt: now,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
      await setDoc(doc(db, `teams/${TEAM_A}/sessions/${otherSessionId}/problems/${probOtherSession}`), {
        title: 'Other Session Problem',
        url: '',
        order: 0,
        addedBy: MEMBER_1,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, `teams/${TEAM_B}/sessions/${SESSION_ID}`), {
        teamId: TEAM_B,
        createdBy: MEMBER_B,
        title: 'Team B Session',
        status: 'active',
        outcome: '',
        scheduledStartAt: null,
        startedAt: now,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
      await setDoc(doc(db, `teams/${TEAM_B}/sessions/${SESSION_ID}/problems/${probOtherTeam}`), {
        title: 'Team B Problem',
        url: '',
        order: 0,
        addedBy: MEMBER_B,
        createdAt: now,
        updatedAt: now,
      });
    });

    const msgBase = `teams/${TEAM_A}/sessions/${SESSION_ID}/messages`;

    // Valid problem-specific message referencing existing problem in same team+session
    await assertSucceeds(
      setDoc(doc(m1Db, `${msgBase}/msg-valid-prob`), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_1,
        body: 'Great edge case on Problem A!',
        problemId: probA,
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Valid legacy session-wide message (no problemId)
    await assertSucceeds(
      setDoc(doc(m1Db, `${msgBase}/msg-legacy`), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_1,
        body: 'Session-wide note.',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Missing problem reference rejected
    await assertFails(
      setDoc(doc(m1Db, `${msgBase}/msg-missing-prob`), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_1,
        body: 'Missing ref',
        problemId: 'does-not-exist',
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Cross-session problem reference rejected
    await assertFails(
      setDoc(doc(m1Db, `${msgBase}/msg-cross-sess`), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_1,
        body: 'Wrong session',
        problemId: probOtherSession,
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Cross-team problem reference rejected
    await assertFails(
      setDoc(doc(m1Db, `${msgBase}/msg-cross-team-prob`), {
        teamId: TEAM_A,
        sessionId: SESSION_ID,
        authorUid: MEMBER_1,
        body: 'Wrong team problem',
        problemId: probOtherTeam,
        createdAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Invalid problemId types, blankness, length, and slash path traversal rejected
    for (const [idx, badId] of [
      '',
      '   ',
      null,
      123,
      'x'.repeat(129),
      `../${otherSessionId}/problems/${probOtherSession}`,
    ].entries()) {
      await assertFails(
        setDoc(doc(m1Db, `${msgBase}/msg-bad-id-${idx}`), {
          teamId: TEAM_A,
          sessionId: SESSION_ID,
          authorUid: MEMBER_1,
          body: 'Invalid problemId',
          problemId: badId,
          createdAt: serverTimestamp(),
          schemaVersion: 1,
        }),
      );
    }
  });
});
