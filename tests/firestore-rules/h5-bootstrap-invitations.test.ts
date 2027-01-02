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
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const TEAM_ID = 'team-alpha';
const OTHER_TEAM_ID = 'team-beta';

const ADMIN_UID = 'admin-uid-1';
const ADMIN_EMAIL = 'admin@example.test';
const ADMIN_2_UID = 'admin-uid-2';
const ADMIN_2_EMAIL = 'admin2@example.test';

const MEMBER_UID = 'member-uid-1';
const MEMBER_EMAIL = 'member1@example.test';

const CREATOR_UID = 'creator-uid-1';
const CREATOR_EMAIL = 'creator@example.test';

const REMOVED_UID = 'removed-uid-1';
const REMOVED_EMAIL = 'removed@example.test';

const INVITEE_UID = 'invitee-uid-1';
const INVITEE_EMAIL = 'invitee@example.test';

const WRONG_UID = 'wrong-uid-1';
const WRONG_EMAIL = 'wrong@example.test';

const SECOND_RACER_UID = 'racer-uid-2';

const INVITE_VALID = 'inv-opaque-valid-000000000001';
const INVITE_EXPIRED = 'inv-opaque-expired-0000000002';
const INVITE_REVOKED = 'inv-opaque-revoked-0000000003';
const INVITE_USED = 'inv-opaque-used-0000000000004';
const INVITE_RACE = 'inv-opaque-race-0000000000005';

let testEnv: RulesTestEnvironment;

function futureTs(days = 7): Timestamp {
  return Timestamp.fromMillis(Date.now() + days * 24 * 60 * 60 * 1000);
}

function pastTs(hours = 2): Timestamp {
  return Timestamp.fromMillis(Date.now() - hours * 60 * 60 * 1000);
}

function authDb(uid: string, email: string, emailVerified = true) {
  return testEnv
    .authenticatedContext(uid, { email, email_verified: emailVerified })
    .firestore();
}

function unauthDb() {
  return testEnv.unauthenticatedContext().firestore();
}

async function seedBaseline() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = Timestamp.now();

    // Operator-bootstrapped team & admin
    await setDoc(doc(db, 'teams', TEAM_ID), {
      teamId: TEAM_ID,
      name: 'Alpha Team',
      createdBy: ADMIN_UID,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });

    await setDoc(doc(db, 'teams', OTHER_TEAM_ID), {
      teamId: OTHER_TEAM_ID,
      name: 'Beta Team',
      createdBy: 'beta-admin',
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });

    await setDoc(doc(db, 'teamMembers', ADMIN_UID), {
      uid: ADMIN_UID,
      teamId: TEAM_ID,
      role: 'admin',
      status: 'active',
      joinedAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });

    await setDoc(doc(db, 'teamMembers', ADMIN_2_UID), {
      uid: ADMIN_2_UID,
      teamId: TEAM_ID,
      role: 'admin',
      status: 'active',
      joinedAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });

    await setDoc(doc(db, 'teamMembers', MEMBER_UID), {
      uid: MEMBER_UID,
      teamId: TEAM_ID,
      role: 'member',
      status: 'active',
      joinedAt: now,
      invitationId: 'inv-seed-member-0000000000001',
      updatedAt: now,
      schemaVersion: 1,
    });

    await setDoc(doc(db, 'teamMembers', CREATOR_UID), {
      uid: CREATOR_UID,
      teamId: TEAM_ID,
      role: 'member',
      status: 'active',
      joinedAt: now,
      invitationId: 'inv-seed-creator-000000000001',
      updatedAt: now,
      schemaVersion: 1,
    });

    await setDoc(doc(db, 'teamMembers', REMOVED_UID), {
      uid: REMOVED_UID,
      teamId: TEAM_ID,
      role: 'member',
      status: 'removed',
      joinedAt: now,
      invitationId: 'inv-seed-removed-000000000001',
      updatedAt: now,
      schemaVersion: 1,
    });

    // Invitations
    await setDoc(doc(db, 'invitations', INVITE_VALID), {
      teamId: TEAM_ID,
      emailNormalized: INVITEE_EMAIL,
      role: 'member',
      status: 'pending',
      expiresAt: futureTs(7),
      createdBy: ADMIN_UID,
      createdAt: now,
      usedBy: null,
      usedAt: null,
      revokedBy: null,
      revokedAt: null,
      schemaVersion: 1,
    });

    await setDoc(doc(db, 'invitations', INVITE_EXPIRED), {
      teamId: TEAM_ID,
      emailNormalized: INVITEE_EMAIL,
      role: 'member',
      status: 'pending',
      expiresAt: pastTs(2),
      createdBy: ADMIN_UID,
      createdAt: pastTs(24),
      usedBy: null,
      usedAt: null,
      revokedBy: null,
      revokedAt: null,
      schemaVersion: 1,
    });

    await setDoc(doc(db, 'invitations', INVITE_REVOKED), {
      teamId: TEAM_ID,
      emailNormalized: INVITEE_EMAIL,
      role: 'member',
      status: 'revoked',
      expiresAt: futureTs(7),
      createdBy: ADMIN_UID,
      createdAt: now,
      usedBy: null,
      usedAt: null,
      revokedBy: ADMIN_UID,
      revokedAt: now,
      schemaVersion: 1,
    });

    await setDoc(doc(db, 'invitations', INVITE_USED), {
      teamId: TEAM_ID,
      emailNormalized: INVITEE_EMAIL,
      role: 'member',
      status: 'used',
      expiresAt: futureTs(7),
      createdBy: ADMIN_UID,
      createdAt: now,
      usedBy: MEMBER_UID,
      usedAt: now,
      revokedBy: null,
      revokedAt: null,
      schemaVersion: 1,
    });

    await setDoc(doc(db, 'invitations', INVITE_RACE), {
      teamId: TEAM_ID,
      emailNormalized: INVITEE_EMAIL,
      role: 'member',
      status: 'pending',
      expiresAt: futureTs(7),
      createdBy: ADMIN_UID,
      createdAt: now,
      usedBy: null,
      usedAt: null,
      revokedBy: null,
      revokedAt: null,
      schemaVersion: 1,
    });

    // Seed Team Practice session created by CREATOR_UID
    await setDoc(doc(db, 'teams', TEAM_ID, 'sessions', 'sess-team-1'), {
      teamId: TEAM_ID,
      createdBy: CREATOR_UID,
      title: 'Binary Search Drill',
      status: 'active',
      outcome: '',
      scheduledStartAt: null,
      startedAt: now,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });

    await setDoc(
      doc(db, 'teams', TEAM_ID, 'sessions', 'sess-team-1', 'problems', 'prob-1'),
      {
        title: 'Problem A',
        url: 'https://example.test/problem-a',
        order: 0,
        addedBy: CREATOR_UID,
        createdAt: now,
        updatedAt: now,
      },
    );

    await setDoc(
      doc(
        db,
        'teams',
        TEAM_ID,
        'sessions',
        'sess-team-1',
        'participants',
        MEMBER_UID,
      ),
      {
        uid: MEMBER_UID,
        status: 'joined',
        joinedAt: now,
        updatedAt: now,
      },
    );

    // Seed Individual Practice session owned by MEMBER_UID
    await setDoc(
      doc(db, 'users', MEMBER_UID, 'individualSessions', 'ind-1'),
      {
        ownerUid: MEMBER_UID,
        title: 'Private DP Practice',
        status: 'active',
        outcome: '',
        createdAt: now,
        updatedAt: now,
        completedAt: null,
        schemaVersion: 1,
      },
    );

    // Seed audit log
    await setDoc(doc(db, 'auditLogs', 'log-seed-1'), {
      teamId: TEAM_ID,
      actorUid: ADMIN_UID,
      action: 'invitation_created',
      targetType: 'invitation',
      targetId: INVITE_VALID,
      createdAt: now,
      schemaVersion: 1,
    });
  });
}

beforeAll(async () => {
  const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
  testEnv = await createIsolatedRulesTestEnv(rules);
});

beforeEach(async () => {
  await clearIsolatedFirestore(testEnv);
  await seedBaseline();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('H5: Unauthenticated & Non-member isolation', () => {
  it('denies unauthenticated reads/writes on protected collections', async () => {
    const db = unauthDb();
    await assertFails(getDoc(doc(db, 'teams', TEAM_ID)));
    await assertFails(getDoc(doc(db, 'teamMembers', ADMIN_UID)));
    await assertFails(getDoc(doc(db, 'invitations', INVITE_VALID)));
    await assertFails(getDoc(doc(db, 'auditLogs', 'log-seed-1')));
    await assertFails(getDoc(doc(db, 'teams', TEAM_ID, 'sessions', 'sess-team-1')));
    await assertFails(
      getDoc(doc(db, 'users', MEMBER_UID, 'individualSessions', 'ind-1')),
    );
  });

  it('denies authenticated non-member access to all team data and listing invitations', async () => {
    const db = authDb(WRONG_UID, WRONG_EMAIL, true);
    await assertFails(getDoc(doc(db, 'teams', TEAM_ID)));
    await assertFails(getDoc(doc(db, 'teamMembers', ADMIN_UID)));
    await assertFails(
      getDocs(query(collection(db, 'teamMembers'), where('teamId', '==', TEAM_ID))),
    );
    await assertFails(
      getDocs(query(collection(db, 'invitations'), where('teamId', '==', TEAM_ID))),
    );
    await assertFails(getDoc(doc(db, 'teams', TEAM_ID, 'sessions', 'sess-team-1')));
    await assertFails(getDoc(doc(db, 'auditLogs', 'log-seed-1')));
    await assertFails(
      setDoc(doc(db, 'users', WRONG_UID, 'individualSessions', 'ind-non-member'), {
        ownerUid: WRONG_UID,
        title: 'Should be denied',
        status: 'planned',
        outcome: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        completedAt: null,
        schemaVersion: 1,
      }),
    );
  });

  it('denies removed member access to team resources immediately', async () => {
    const db = authDb(REMOVED_UID, REMOVED_EMAIL, true);
    await assertFails(getDoc(doc(db, 'teams', TEAM_ID)));
    await assertFails(getDoc(doc(db, 'teams', TEAM_ID, 'sessions', 'sess-team-1')));
    await assertFails(
      getDocs(query(collection(db, 'teamMembers'), where('teamId', '==', TEAM_ID))),
    );
  });
});

describe('H5: Admin bootstrap & privilege escalation protection', () => {
  it('denies client creation of teams', async () => {
    const db = authDb(INVITEE_UID, INVITEE_EMAIL, true);
    await assertFails(
      setDoc(doc(db, 'teams', 'rogue-team'), {
        teamId: 'rogue-team',
        name: 'Rogue',
        createdBy: INVITEE_UID,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );
  });

  it('denies non-member creating own admin membership directly', async () => {
    const db = authDb(INVITEE_UID, INVITEE_EMAIL, true);
    await assertFails(
      setDoc(doc(db, 'teamMembers', INVITEE_UID), {
        uid: INVITEE_UID,
        teamId: TEAM_ID,
        role: 'admin',
        status: 'active',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );
  });

  it('denies member self-promoting to admin', async () => {
    const db = authDb(MEMBER_UID, MEMBER_EMAIL, true);
    await assertFails(
      updateDoc(doc(db, 'teamMembers', MEMBER_UID), {
        role: 'admin',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('denies Admin creating an admin-role invitation', async () => {
    const db = authDb(ADMIN_UID, ADMIN_EMAIL, true);
    await assertFails(
      setDoc(doc(db, 'invitations', 'inv-opaque-admin-attempt-001'), {
        teamId: TEAM_ID,
        emailNormalized: 'candidate@example.test',
        role: 'admin',
        status: 'pending',
        expiresAt: futureTs(7),
        createdBy: ADMIN_UID,
        createdAt: serverTimestamp(),
        usedBy: null,
        usedAt: null,
        revokedBy: null,
        revokedAt: null,
        schemaVersion: 1,
      }),
    );
  });

  it('denies Admin removing another Admin', async () => {
    const db = authDb(ADMIN_UID, ADMIN_EMAIL, true);
    await assertFails(
      updateDoc(doc(db, 'teamMembers', ADMIN_2_UID), {
        status: 'removed',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('denies adding role/teamId fields on users/{uid}', async () => {
    const db = authDb(INVITEE_UID, INVITEE_EMAIL, true);
    await assertFails(
      setDoc(doc(db, 'users', INVITEE_UID), {
        uid: INVITEE_UID,
        displayName: 'Invitee',
        emailNormalized: INVITEE_EMAIL,
        role: 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );
  });
});

describe('H5: Invitations lifecycle & atomic acceptance', () => {
  it('allows Admin to issue and revoke a member invitation', async () => {
    const db = authDb(ADMIN_UID, ADMIN_EMAIL, true);
    const id = 'inv-opaque-new-member-0000001';
    await assertSucceeds(
      setDoc(doc(db, 'invitations', id), {
        teamId: TEAM_ID,
        emailNormalized: 'newperson@example.test',
        role: 'member',
        status: 'pending',
        expiresAt: futureTs(7),
        createdBy: ADMIN_UID,
        createdAt: serverTimestamp(),
        usedBy: null,
        usedAt: null,
        revokedBy: null,
        revokedAt: null,
        schemaVersion: 1,
      }),
    );
    await assertSucceeds(
      updateDoc(doc(db, 'invitations', id), {
        status: 'revoked',
        revokedBy: ADMIN_UID,
        revokedAt: serverTimestamp(),
      }),
    );
  });

  it('allows valid verified matching email to atomically accept invitation', async () => {
    const db = authDb(INVITEE_UID, INVITEE_EMAIL, true);
    await assertSucceeds(getDoc(doc(db, 'invitations', INVITE_VALID)));

    const batch = writeBatch(db);
    batch.update(doc(db, 'invitations', INVITE_VALID), {
      status: 'used',
      usedBy: INVITEE_UID,
      usedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'teamMembers', INVITEE_UID), {
      uid: INVITEE_UID,
      teamId: TEAM_ID,
      role: 'member',
      status: 'active',
      joinedAt: serverTimestamp(),
      invitationId: INVITE_VALID,
      updatedAt: serverTimestamp(),
      schemaVersion: 1,
    });
    await assertSucceeds(batch.commit());
  });

  it('denies unverified email from reading or accepting invitation', async () => {
    const db = authDb(INVITEE_UID, INVITEE_EMAIL, false);
    await assertFails(getDoc(doc(db, 'invitations', INVITE_VALID)));

    const batch = writeBatch(db);
    batch.update(doc(db, 'invitations', INVITE_VALID), {
      status: 'used',
      usedBy: INVITEE_UID,
      usedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'teamMembers', INVITEE_UID), {
      uid: INVITEE_UID,
      teamId: TEAM_ID,
      role: 'member',
      status: 'active',
      joinedAt: serverTimestamp(),
      invitationId: INVITE_VALID,
      updatedAt: serverTimestamp(),
      schemaVersion: 1,
    });
    await assertFails(batch.commit());
  });

  it('denies wrong email from accepting invitation', async () => {
    const db = authDb(WRONG_UID, WRONG_EMAIL, true);
    const batch = writeBatch(db);
    batch.update(doc(db, 'invitations', INVITE_VALID), {
      status: 'used',
      usedBy: WRONG_UID,
      usedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'teamMembers', WRONG_UID), {
      uid: WRONG_UID,
      teamId: TEAM_ID,
      role: 'member',
      status: 'active',
      joinedAt: serverTimestamp(),
      invitationId: INVITE_VALID,
      updatedAt: serverTimestamp(),
      schemaVersion: 1,
    });
    await assertFails(batch.commit());
  });

  it('denies expired, revoked, and already-used invitations', async () => {
    const db = authDb(INVITEE_UID, INVITEE_EMAIL, true);
    for (const invId of [INVITE_EXPIRED, INVITE_REVOKED, INVITE_USED]) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'invitations', invId), {
        status: 'used',
        usedBy: INVITEE_UID,
        usedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'teamMembers', INVITEE_UID), {
        uid: INVITEE_UID,
        teamId: TEAM_ID,
        role: 'member',
        status: 'active',
        joinedAt: serverTimestamp(),
        invitationId: invId,
        updatedAt: serverTimestamp(),
        schemaVersion: 1,
      });
      await assertFails(batch.commit());
    }
  });

  it('denies role tampering and team tampering during invitation accept', async () => {
    const db = authDb(INVITEE_UID, INVITEE_EMAIL, true);

    // Role tamper
    const roleBatch = writeBatch(db);
    roleBatch.update(doc(db, 'invitations', INVITE_VALID), {
      status: 'used',
      usedBy: INVITEE_UID,
      usedAt: serverTimestamp(),
    });
    roleBatch.set(doc(db, 'teamMembers', INVITEE_UID), {
      uid: INVITEE_UID,
      teamId: TEAM_ID,
      role: 'admin',
      status: 'active',
      joinedAt: serverTimestamp(),
      invitationId: INVITE_VALID,
      updatedAt: serverTimestamp(),
      schemaVersion: 1,
    });
    await assertFails(roleBatch.commit());

    // Team tamper
    const teamBatch = writeBatch(db);
    teamBatch.update(doc(db, 'invitations', INVITE_VALID), {
      status: 'used',
      usedBy: INVITEE_UID,
      usedAt: serverTimestamp(),
    });
    teamBatch.set(doc(db, 'teamMembers', INVITEE_UID), {
      uid: INVITEE_UID,
      teamId: OTHER_TEAM_ID,
      role: 'member',
      status: 'active',
      joinedAt: serverTimestamp(),
      invitationId: INVITE_VALID,
      updatedAt: serverTimestamp(),
      schemaVersion: 1,
    });
    await assertFails(teamBatch.commit());
  });

  it('denies single-side (non-atomic) invitation acceptance writes', async () => {
    const db = authDb(INVITEE_UID, INVITEE_EMAIL, true);
    await assertFails(
      updateDoc(doc(db, 'invitations', INVITE_VALID), {
        status: 'used',
        usedBy: INVITEE_UID,
        usedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(db, 'teamMembers', INVITEE_UID), {
        uid: INVITEE_UID,
        teamId: TEAM_ID,
        role: 'member',
        status: 'active',
        joinedAt: serverTimestamp(),
        invitationId: INVITE_VALID,
        updatedAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );
  });

  it('allows only one of two concurrent acceptance attempts', async () => {
    const db1 = authDb(INVITEE_UID, INVITEE_EMAIL, true);
    const db2 = authDb(SECOND_RACER_UID, INVITEE_EMAIL, true);

    const attempt = (db: typeof db1, uid: string) =>
      runTransaction(db, async (tx) => {
        const invRef = doc(db, 'invitations', INVITE_RACE);
        const snap = await tx.get(invRef);
        if (!snap.exists() || snap.data().status !== 'pending') {
          throw new Error('invite-unavailable');
        }
        tx.update(invRef, {
          status: 'used',
          usedBy: uid,
          usedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'teamMembers', uid), {
          uid,
          teamId: TEAM_ID,
          role: 'member',
          status: 'active',
          joinedAt: serverTimestamp(),
          invitationId: INVITE_RACE,
          updatedAt: serverTimestamp(),
          schemaVersion: 1,
        });
      });

    const results = await Promise.allSettled([
      attempt(db1, INVITEE_UID),
      attempt(db2, SECOND_RACER_UID),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
  });
});

describe('H5: Privacy, Team Practice & Audit Log boundaries', () => {
  it('denies Admin and other members from reading a member Individual Practice session', async () => {
    const adminDb = authDb(ADMIN_UID, ADMIN_EMAIL, true);
    const otherDb = authDb(CREATOR_UID, CREATOR_EMAIL, true);
    const ownerDb = authDb(MEMBER_UID, MEMBER_EMAIL, true);

    await assertSucceeds(
      getDoc(doc(ownerDb, 'users', MEMBER_UID, 'individualSessions', 'ind-1')),
    );
    await assertFails(
      getDoc(doc(adminDb, 'users', MEMBER_UID, 'individualSessions', 'ind-1')),
    );
    await assertFails(
      getDoc(doc(otherDb, 'users', MEMBER_UID, 'individualSessions', 'ind-1')),
    );
  });

  it('allows active members to add own problems (v0.2.2), and restricts editing others problems to creator and Admin', async () => {
    const creatorDb = authDb(CREATOR_UID, CREATOR_EMAIL, true);
    const adminDb = authDb(ADMIN_UID, ADMIN_EMAIL, true);
    const otherDb = authDb(MEMBER_UID, MEMBER_EMAIL, true);
    const probPath = `teams/${TEAM_ID}/sessions/sess-team-1/problems/prob-2`;
    const memberProbPath = `teams/${TEAM_ID}/sessions/sess-team-1/problems/prob-member-own`;

    // Active member can add a problem attributed strictly to themselves
    await assertSucceeds(
      setDoc(doc(otherDb, memberProbPath), {
        title: 'Member Added Problem',
        url: '',
        order: 2,
        addedBy: MEMBER_UID,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(
      setDoc(doc(creatorDb, probPath), {
        title: 'Creator Problem',
        url: '',
        order: 1,
        addedBy: CREATOR_UID,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Other participant cannot edit the creator's problem
    await assertFails(
      updateDoc(doc(otherDb, probPath), {
        title: 'Unauthorized Edit',
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(
      updateDoc(doc(adminDb, probPath), {
        title: 'Admin Updated Problem',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('allows participant to update own shared status only', async () => {
    const memberDb = authDb(MEMBER_UID, MEMBER_EMAIL, true);
    const creatorDb = authDb(CREATOR_UID, CREATOR_EMAIL, true);
    const statusRef = `teams/${TEAM_ID}/sessions/sess-team-1/participants/${MEMBER_UID}`;

    await assertSucceeds(
      updateDoc(doc(memberDb, statusRef), {
        status: 'solving',
        updatedAt: serverTimestamp(),
      }),
    );

    await assertFails(
      updateDoc(doc(creatorDb, statusRef), {
        status: 'stuck',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('keeps auditLogs append-only and Admin-only', async () => {
    const adminDb = authDb(ADMIN_UID, ADMIN_EMAIL, true);
    const memberDb = authDb(MEMBER_UID, MEMBER_EMAIL, true);

    await assertFails(getDoc(doc(memberDb, 'auditLogs', 'log-seed-1')));
    await assertSucceeds(getDoc(doc(adminDb, 'auditLogs', 'log-seed-1')));
    await assertFails(
      updateDoc(doc(adminDb, 'auditLogs', 'log-seed-1'), { action: 'tampered' }),
    );
    await assertFails(deleteDoc(doc(adminDb, 'auditLogs', 'log-seed-1')));
  });
});
