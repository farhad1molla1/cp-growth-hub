import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  deleteField,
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

let testEnv: RulesTestEnvironment;

function authDb(uid: string) {
  return testEnv
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true })
    .firestore();
}

describe('v0.2.3 Member Identity & Consent-Based Profile Rules', () => {
  beforeAll(async () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    testEnv = await createIsolatedRulesTestEnv(rules);
  });

  beforeEach(async () => {
    await clearIsolatedFirestore(testEnv);
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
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
      await setDoc(doc(db, `users/${MEMBER_1}`), {
        uid: MEMBER_1,
        displayName: 'Private Name',
        emailNormalized: `${MEMBER_1}@example.test`,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      });
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it('allows owner opt-in/opt-out of shared display name while enforcing strict field coupling', async () => {
    const m1Db = authDb(MEMBER_1);
    const m2Db = authDb(MEMBER_2);
    const m1Ref = doc(m1Db, `teamMembers/${MEMBER_1}`);

    // Enable sharing with valid non-blank name
    await assertSucceeds(
      updateDoc(m1Ref, {
        shareDisplayName: true,
        sharedDisplayName: 'Ada Lovelace',
        updatedAt: serverTimestamp(),
      }),
    );

    // Active teammate can read team-scoped shared projection
    await assertSucceeds(getDoc(doc(m2Db, `teamMembers/${MEMBER_1}`)));

    // Reject blank or oversized sharedDisplayName
    await assertFails(
      updateDoc(m1Ref, {
        shareDisplayName: true,
        sharedDisplayName: '   ',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(m1Ref, {
        shareDisplayName: true,
        sharedDisplayName: 'x'.repeat(81),
        updatedAt: serverTimestamp(),
      }),
    );

    // Reject leaving sharedDisplayName when turning sharing OFF
    await assertFails(
      updateDoc(m1Ref, {
        shareDisplayName: false,
        updatedAt: serverTimestamp(),
      }),
    );

    // Turning sharing OFF while deleting sharedDisplayName succeeds
    await assertSucceeds(
      updateDoc(m1Ref, {
        shareDisplayName: false,
        sharedDisplayName: deleteField(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('blocks role/status/teamId tampering, Admin edits of others identity, cross-team reads, and keeps users/{uid} private', async () => {
    const m1Db = authDb(MEMBER_1);
    const m2Db = authDb(MEMBER_2);
    const adminDb = authDb(ADMIN_A);
    const removedDb = authDb(REMOVED_A);
    const otherTeamDb = authDb(MEMBER_B);

    // Member cannot promote role, change status, teamId, invitationId, schemaVersion, or add unknown fields
    await assertFails(
      updateDoc(doc(m1Db, `teamMembers/${MEMBER_1}`), {
        shareDisplayName: true,
        sharedDisplayName: 'Ada',
        role: 'admin',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(m1Db, `teamMembers/${MEMBER_1}`), {
        shareDisplayName: true,
        sharedDisplayName: 'Ada',
        status: 'removed',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(m1Db, `teamMembers/${MEMBER_1}`), {
        shareDisplayName: true,
        sharedDisplayName: 'Ada',
        teamId: TEAM_B,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(m1Db, `teamMembers/${MEMBER_1}`), {
        shareDisplayName: true,
        sharedDisplayName: 'Ada',
        invitationId: 'inv-tampered',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(m1Db, `teamMembers/${MEMBER_1}`), {
        shareDisplayName: true,
        sharedDisplayName: 'Ada',
        schemaVersion: 2,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(m1Db, `teamMembers/${MEMBER_1}`), {
        shareDisplayName: true,
        sharedDisplayName: 'Ada',
        unexpectedField: 'nope',
        updatedAt: serverTimestamp(),
      }),
    );

    // Teammate and Admin cannot edit Member 1's shared identity
    await assertFails(
      updateDoc(doc(m2Db, `teamMembers/${MEMBER_1}`), {
        shareDisplayName: true,
        sharedDisplayName: 'Hijacked',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(adminDb, `teamMembers/${MEMBER_1}`), {
        shareDisplayName: true,
        sharedDisplayName: 'Admin Override',
        updatedAt: serverTimestamp(),
      }),
    );

    // Removed member cannot update own sharing or read team members
    await assertFails(
      updateDoc(doc(removedDb, `teamMembers/${REMOVED_A}`), {
        shareDisplayName: true,
        sharedDisplayName: 'Removed',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(getDoc(doc(removedDb, `teamMembers/${MEMBER_1}`)));

    // Cross-team member cannot read Team A member projection
    await assertFails(getDoc(doc(otherTeamDb, `teamMembers/${MEMBER_1}`)));

    // Private users/{uid} (with emailNormalized) remains strictly owner-only — even Admin denied
    await assertSucceeds(getDoc(doc(m1Db, `users/${MEMBER_1}`)));
    await assertFails(getDoc(doc(m2Db, `users/${MEMBER_1}`)));
    await assertFails(getDoc(doc(adminDb, `users/${MEMBER_1}`)));
  });
});
