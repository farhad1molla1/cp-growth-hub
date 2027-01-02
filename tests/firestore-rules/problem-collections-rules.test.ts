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
const CREATOR = 'member-creator';
const OTHER_MEMBER = 'member-other';
const REMOVED = 'member-removed';
const MEMBER_B = 'member-b1';
const COL_ID = 'col-1';

let testEnv: RulesTestEnvironment;

function authDb(uid: string) {
  return testEnv
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true })
    .firestore();
}

describe('v0.3-B Shared Problem Collections Firestore Rules', () => {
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
        [CREATOR, TEAM_A, 'member', 'active'],
        [OTHER_MEMBER, TEAM_A, 'member', 'active'],
        [REMOVED, TEAM_A, 'member', 'removed'],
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
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it('enforces collection create, edit, deletion-lock, team isolation, and removed-member denials', async () => {
    const creatorDb = authDb(CREATOR);
    const otherDb = authDb(OTHER_MEMBER);
    const adminDb = authDb(ADMIN_A);
    const removedDb = authDb(REMOVED);
    const teamBDb = authDb(MEMBER_B);
    const colPath = `teams/${TEAM_A}/problemCollections/${COL_ID}`;

    // Active member can create collection
    await assertSucceeds(
      setDoc(doc(creatorDb, colPath), {
        teamId: TEAM_A,
        title: 'Prefix Sums',
        description: 'Warm-up problems',
        createdBy: CREATOR,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Active teammate can read; removed and cross-team denied
    await assertSucceeds(getDoc(doc(otherDb, colPath)));
    await assertFails(getDoc(doc(removedDb, colPath)));
    await assertFails(getDoc(doc(teamBDb, colPath)));

    // Forged createdBy rejected
    await assertFails(
      setDoc(doc(otherDb, `teams/${TEAM_A}/problemCollections/forged`), {
        teamId: TEAM_A,
        title: 'Forged',
        description: '',
        createdBy: CREATOR,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Non-creator member cannot edit or delete-lock
    await assertFails(
      updateDoc(doc(otherDb, colPath), {
        title: 'Hijacked',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(otherDb, colPath), {
        status: 'deleting',
        updatedAt: serverTimestamp(),
      }),
    );

    // Creator can edit title/description, cannot change createdBy
    await assertSucceeds(
      updateDoc(doc(creatorDb, colPath), {
        title: 'Prefix Sums v2',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(creatorDb, colPath), {
        createdBy: OTHER_MEMBER,
        updatedAt: serverTimestamp(),
      }),
    );

    // Cannot hard-delete before locking to deleting
    await assertFails(deleteDoc(doc(adminDb, colPath)));

    // Creator adds item; other member adds own item
    const itemByOtherPath = `${colPath}/items/item-other`;
    await assertSucceeds(
      setDoc(doc(otherDb, itemByOtherPath), {
        title: 'Subarray Sums I',
        url: 'https://cses.fi/problemset/task/1660',
        order: 0,
        note: 'Positive elements only',
        addedBy: OTHER_MEMBER,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Invalid item URL rejected
    await assertFails(
      setDoc(doc(otherDb, `${colPath}/items/bad-url`), {
        title: 'Bad',
        url: 'javascript:alert(1)',
        order: 1,
        note: '',
        addedBy: OTHER_MEMBER,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );

    // Item owner cannot tamper with immutable addedBy field (even Admin cannot)
    await assertFails(
      updateDoc(doc(otherDb, itemByOtherPath), {
        addedBy: CREATOR,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(adminDb, itemByOtherPath), {
        addedBy: ADMIN_A,
        updatedAt: serverTimestamp(),
      }),
    );

    // Item owner can edit; collection creator and Admin can edit/delete
    await assertSucceeds(
      updateDoc(doc(otherDb, itemByOtherPath), {
        note: 'Updated note',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(creatorDb, itemByOtherPath), {
        note: 'Creator updated note',
        updatedAt: serverTimestamp(),
      }),
    );

    // Lock collection to deleting (blocks new items and edits)
    await assertSucceeds(
      updateDoc(doc(creatorDb, colPath), {
        status: 'deleting',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(otherDb, `${colPath}/items/after-lock`), {
        title: 'Too late',
        url: '',
        order: 2,
        note: '',
        addedBy: OTHER_MEMBER,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        schemaVersion: 1,
      }),
    );
    await assertFails(
      updateDoc(doc(otherDb, itemByOtherPath), {
        note: 'Edit during lock',
        updatedAt: serverTimestamp(),
      }),
    );

    // Drain item succeeds while locked; parent delete succeeds once locked
    await assertSucceeds(deleteDoc(doc(adminDb, itemByOtherPath)));
    await assertSucceeds(deleteDoc(doc(creatorDb, colPath)));
  });
});
