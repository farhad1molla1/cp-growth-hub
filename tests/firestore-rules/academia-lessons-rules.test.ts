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
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const TEAM_A = 'team-alpha';
const TEAM_B = 'team-beta';
const ADMIN_A = 'admin-a';
const MEMBER_A = 'member-a';
const MEMBER_B = 'member-b';
const REMOVED_A = 'removed-a';
const TOPIC_ID = 'm0-io-types-flow';

let testEnv: RulesTestEnvironment;

function authDb(uid: string) {
  return testEnv
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true })
    .firestore();
}

function validLesson(
  teamId: string,
  topicId: string,
  createdBy: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    teamId,
    topicId,
    sectionType: 'concept',
    heading: 'Core Concept',
    body: 'Concise structured lesson text.',
    codeSnippet: '#include <iostream>\nint main() { return 0; }',
    codeLanguage: 'cpp',
    referenceUrls: ['https://en.cppreference.com/w/cpp/language/types'],
    order: 0,
    contentVersion: 1,
    publicationStatus: 'published',
    createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
    ...overrides,
  };
}

describe('CP Academia Structured Lesson Rules (Option B)', () => {
  beforeAll(async () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    testEnv = await createIsolatedRulesTestEnv(rules);
  });

  beforeEach(async () => {
    await clearIsolatedFirestore(testEnv);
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
        [MEMBER_A, TEAM_A, 'member', 'active'],
        [MEMBER_B, TEAM_B, 'member', 'active'],
        [REMOVED_A, TEAM_A, 'member', 'removed'],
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
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it('allows Admin full CRUD including drafts, restricts members to published reads, and blocks removed/cross-team', async () => {
    const adminDb = authDb(ADMIN_A);
    const memberDb = authDb(MEMBER_A);
    const otherTeamDb = authDb(MEMBER_B);
    const removedDb = authDb(REMOVED_A);

    const publishedPath = `teams/${TEAM_A}/curriculumTopics/${TOPIC_ID}/lessons/s-published`;
    const draftPath = `teams/${TEAM_A}/curriculumTopics/${TOPIC_ID}/lessons/s-draft`;

    // Admin creates published + draft lesson sections
    await assertSucceeds(
      setDoc(doc(adminDb, publishedPath), validLesson(TEAM_A, TOPIC_ID, ADMIN_A)),
    );
    await assertSucceeds(
      setDoc(
        doc(adminDb, draftPath),
        validLesson(TEAM_A, TOPIC_ID, ADMIN_A, {
          publicationStatus: 'draft',
          heading: 'Unpublished Draft',
          order: 1,
        }),
      ),
    );

    // Admin can read both and list all
    await assertSucceeds(getDoc(doc(adminDb, publishedPath)));
    await assertSucceeds(getDoc(doc(adminDb, draftPath)));
    await assertSucceeds(
      getDocs(collection(adminDb, `teams/${TEAM_A}/curriculumTopics/${TOPIC_ID}/lessons`)),
    );

    // Ordinary active member can read published lesson + query published only
    await assertSucceeds(getDoc(doc(memberDb, publishedPath)));
    await assertSucceeds(
      getDocs(
        query(
          collection(memberDb, `teams/${TEAM_A}/curriculumTopics/${TOPIC_ID}/lessons`),
          where('publicationStatus', '==', 'published'),
        ),
      ),
    );

    // Ordinary member CANNOT read drafts or run unfiltered list containing drafts
    await assertFails(getDoc(doc(memberDb, draftPath)));
    await assertFails(
      getDocs(collection(memberDb, `teams/${TEAM_A}/curriculumTopics/${TOPIC_ID}/lessons`)),
    );

    // Ordinary member CANNOT create, update, or delete lessons
    await assertFails(
      setDoc(
        doc(memberDb, `teams/${TEAM_A}/curriculumTopics/${TOPIC_ID}/lessons/hacked`),
        validLesson(TEAM_A, TOPIC_ID, MEMBER_A),
      ),
    );
    await assertFails(
      updateDoc(doc(memberDb, publishedPath), { heading: 'Tampered', updatedAt: serverTimestamp() }),
    );
    await assertFails(deleteDoc(doc(memberDb, publishedPath)));

    // Removed and cross-team users denied all access
    for (const deniedDb of [removedDb, otherTeamDb]) {
      await assertFails(getDoc(doc(deniedDb, publishedPath)));
      await assertFails(getDoc(doc(deniedDb, draftPath)));
    }

    // Invalid sectionType & invalid contentVersion rejected even for Admin
    await assertFails(
      setDoc(
        doc(adminDb, `teams/${TEAM_A}/curriculumTopics/${TOPIC_ID}/lessons/bad-sec`),
        validLesson(TEAM_A, TOPIC_ID, ADMIN_A, { sectionType: 'invalid_type' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(adminDb, `teams/${TEAM_A}/curriculumTopics/${TOPIC_ID}/lessons/bad-ver`),
        validLesson(TEAM_A, TOPIC_ID, ADMIN_A, { contentVersion: 0 }),
      ),
    );

    // Admin updates & deletes lesson cleanly
    await assertSucceeds(
      updateDoc(doc(adminDb, draftPath), {
        publicationStatus: 'published',
        contentVersion: 2,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(getDoc(doc(memberDb, draftPath)));
    await assertSucceeds(deleteDoc(doc(adminDb, draftPath)));
    await assertSucceeds(deleteDoc(doc(adminDb, publishedPath)));
  });
});
