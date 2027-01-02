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
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  initializeFirestore,
  memoryLocalCache,
  query,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  listTeamMembers,
  removeTeamMember,
} from '../../src/features/admin/membersService';
import {
  acceptInvitation,
  issueMemberInvitation,
} from '../../src/features/invitations/service';

import { resolveIsolatedAuthEmulatorConfig } from './authEmulatorEnv';
const _emu = resolveIsolatedAuthEmulatorConfig();
const PROJECT_ID = _emu.projectId;
const AUTH_EMULATOR_URL = _emu.authEmulatorUrl;
const FIRESTORE_HOST = _emu.firestoreHost;
const FIRESTORE_PORT = _emu.firestorePort;
const TEAM_ID = 'team-members-test';
const TEST_PASSWORD = 'TestPassword-123!';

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

async function getLatestVerifyCode(email: string): Promise<string> {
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
    throw new Error(`No VERIFY_EMAIL oobCode found for ${email}`);
  }
  return match.oobCode;
}

async function createVerifiedUser(email: string): Promise<string> {
  const cred = await createUserWithEmailAndPassword(auth, email, TEST_PASSWORD);
  await sendEmailVerification(cred.user);
  const code = await getLatestVerifyCode(email);
  await applyActionCode(auth, code);
  await reload(cred.user);
  await cred.user.getIdToken(true);
  return cred.user.uid;
}

async function seedTeamAndAdmin(): Promise<{ adminUid: string; admin2Uid: string }> {
  const adminUid = await createVerifiedUser('admin1@example.test');
  await signOut(auth);
  const admin2Uid = await createVerifiedUser('admin2@example.test');
  await signOut(auth);

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(adminDb, 'teams', TEAM_ID), {
      teamId: TEAM_ID,
      name: 'Members Test Team',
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
    await setDoc(doc(adminDb, 'teamMembers', admin2Uid), {
      uid: admin2Uid,
      teamId: TEAM_ID,
      role: 'admin',
      status: 'active',
      joinedAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
  });

  await signInWithEmailAndPassword(auth, 'admin1@example.test', TEST_PASSWORD);
  return { adminUid, admin2Uid };
}

beforeAll(async () => {
  const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: FIRESTORE_HOST,
      port: FIRESTORE_PORT,
    },
  });

  app = initializeApp({
    apiKey: 'demo-api-key',
    authDomain: `${PROJECT_ID}.firebaseapp.com`,
    projectId: PROJECT_ID,
    appId: '1:000000000000:web:demo000000000002',
  });
  auth = getAuth(app);
  db = initializeFirestore(app, {
    localCache: memoryLocalCache(),
  });
  connectAuthEmulator(auth, AUTH_EMULATOR_URL, { disableWarnings: true });
  connectFirestoreEmulator(db, FIRESTORE_HOST, FIRESTORE_PORT);
});

beforeEach(async () => {
  await signOut(auth);
  await clearAuthEmulator();
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await signOut(auth);
  await clearAuthEmulator();
  await testEnv.clearFirestore();
  await deleteApp(app);
  await testEnv.cleanup();
});

describe('Batch 2: Team Members listing & safe removal flows', () => {
  it('lets Admin list members, remove an active member with atomic audit log, revokes access, preserves private data, and blocks replay', async () => {
    const { adminUid, admin2Uid } = await seedTeamAndAdmin();
    const memberEmail = 'member@example.test';
    const invite = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: memberEmail,
      expiresInDays: 7,
    });
    await signOut(auth);

    // Member accepts invitation normally.
    const memberUid = await createVerifiedUser(memberEmail);
    const accepted = await acceptInvitation(db, {
      inviteId: invite.inviteId,
      uid: memberUid,
      email: memberEmail,
      emailVerified: true,
    });
    expect(accepted).toEqual({ teamId: TEAM_ID, role: 'member' });

    // Seed member's private Individual Practice session.
    const privateSessionId = 'priv-session-1';
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(
        doc(adminDb, 'users', memberUid, 'individualSessions', privateSessionId),
        {
          ownerUid: memberUid,
          title: 'Private Prep',
          status: 'planned',
          outcome: '',
          createdAt: now,
          updatedAt: now,
          completedAt: null,
          schemaVersion: 1,
        },
      );
    });

    // Member cannot remove anyone (even themselves).
    await expect(
      removeTeamMember(db, {
        teamId: TEAM_ID,
        adminUid: memberUid,
        targetUid: admin2Uid,
      }),
    ).rejects.toThrow();

    await signOut(auth);
    await signInWithEmailAndPassword(auth, 'admin1@example.test', TEST_PASSWORD);

    // Admin can list all members (2 admins + 1 member).
    const beforeMembers = await listTeamMembers(db, TEAM_ID);
    expect(beforeMembers).toHaveLength(3);
    expect(beforeMembers.slice(0, 2).every((m) => m.role === 'admin')).toBe(true);
    expect(beforeMembers[2]?.uid).toBe(memberUid);

    // Admin cannot remove another Admin.
    await expect(
      removeTeamMember(db, {
        teamId: TEAM_ID,
        adminUid,
        targetUid: admin2Uid,
      }),
    ).rejects.toThrow(/another Admin/i);

    // Admin removes eligible active Member atomically.
    await removeTeamMember(db, {
      teamId: TEAM_ID,
      adminUid,
      targetUid: memberUid,
    });

    // Status becomes 'removed' and list sorts active before removed.
    const afterMembers = await listTeamMembers(db, TEAM_ID);
    const removed = afterMembers.find((m) => m.uid === memberUid);
    expect(removed?.status).toBe('removed');
    expect(afterMembers[afterMembers.length - 1]?.uid).toBe(memberUid);

    // Atomic member_removed audit log created.
    const auditSnap = await getDocs(
      query(
        collection(db, 'auditLogs'),
        where('teamId', '==', TEAM_ID),
        where('action', '==', 'member_removed'),
      ),
    );
    expect(auditSnap.docs).toHaveLength(1);
    expect(auditSnap.docs[0]?.data()).toMatchObject({
      teamId: TEAM_ID,
      actorUid: adminUid,
      action: 'member_removed',
      targetType: 'team_member',
      targetId: memberUid,
      schemaVersion: 1,
    });

    // Admin still cannot read removed member's private Individual Practice doc.
    await expect(
      getDoc(doc(db, 'users', memberUid, 'individualSessions', privateSessionId)),
    ).rejects.toThrow();

    // Private Individual Practice doc remains intact in Firestore.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const privSnap = await getDoc(
        doc(adminDb, 'users', memberUid, 'individualSessions', privateSessionId),
      );
      expect(privSnap.exists()).toBe(true);
      expect(privSnap.data()?.title).toBe('Private Prep');
    });

    // Issue a brand-new invitation for the removed member's email to test re-entry block.
    const newInvite = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: memberEmail,
      expiresInDays: 7,
    });

    // Sign back in as removed member.
    await signOut(auth);
    await signInWithEmailAndPassword(auth, memberEmail, TEST_PASSWORD);

    // Removed member immediately loses team-owned read access.
    await expect(getDoc(doc(db, 'teams', TEAM_ID))).rejects.toThrow();

    // Cannot replay old invitation OR accept a new invitation.
    await expect(
      acceptInvitation(db, {
        inviteId: invite.inviteId,
        uid: memberUid,
        email: memberEmail,
        emailVerified: true,
      }),
    ).rejects.toThrow();

    await expect(
      acceptInvitation(db, {
        inviteId: newInvite.inviteId,
        uid: memberUid,
        email: memberEmail,
        emailVerified: true,
      }),
    ).rejects.toThrow(/already has a membership record/i);
  });
});
