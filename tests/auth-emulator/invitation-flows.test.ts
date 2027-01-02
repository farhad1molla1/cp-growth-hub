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
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  connectFirestoreEmulator,
  doc,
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
  fetchTeamMembership,
  resolveAccessState,
} from '../../src/features/auth/access';
import {
  acceptInvitation,
  issueMemberInvitation,
  listTeamInvitations,
  revokeInvitation,
} from '../../src/features/invitations/service';

import { resolveIsolatedAuthEmulatorConfig } from './authEmulatorEnv';
const _emu = resolveIsolatedAuthEmulatorConfig();
const PROJECT_ID = _emu.projectId;
const AUTH_EMULATOR_URL = _emu.authEmulatorUrl;
const FIRESTORE_HOST = _emu.firestoreHost;
const FIRESTORE_PORT = _emu.firestorePort;
const TEAM_ID = 'team-alpha';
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

async function verifyUserInEmulator(email: string): Promise<string> {
  const cred = await createUserWithEmailAndPassword(auth, email, TEST_PASSWORD);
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
    throw new Error(`No VERIFY_EMAIL code for ${email}`);
  }
  await applyActionCode(auth, match.oobCode);
  await reload(cred.user);
  // Refresh ID token so Firestore Rules receive email_verified: true immediately.
  await cred.user.getIdToken(true);
  return cred.user.uid;
}

async function seedTeamMember(
  uid: string,
  role: 'admin' | 'member',
  status: 'active' | 'removed' = 'active',
): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(adminDb, 'teamMembers', uid), {
      uid,
      teamId: TEAM_ID,
      role,
      status,
      joinedAt: now,
      updatedAt: now,
      schemaVersion: 1,
    });
  });
}

async function seedExpiredInvitation(
  inviteId: string,
  emailNormalized: string,
  adminUid: string,
): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const past = Timestamp.fromMillis(Date.now() - 2 * 60 * 60 * 1000);
    await setDoc(doc(adminDb, 'invitations', inviteId), {
      teamId: TEAM_ID,
      emailNormalized,
      role: 'member',
      status: 'pending',
      expiresAt: past,
      createdBy: adminUid,
      createdAt: Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000),
      usedBy: null,
      usedAt: null,
      revokedBy: null,
      revokedAt: null,
      schemaVersion: 1,
    });
  });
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

  app = initializeApp(
    {
      apiKey: 'demo-api-key',
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
      projectId: PROJECT_ID,
      appId: '1:000000000000:web:demo000000000001',
    },
    'invitation-flows-app',
  );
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

describe('Milestone 3: Invitation issuance, management & acceptance (Emulators)', () => {
  it('allows Admin to issue, list, and revoke member invitations with metadata-only auditLogs', async () => {
    const adminUid = await verifyUserInEmulator('admin@example.test');
    await seedTeamMember(adminUid, 'admin');

    const issued = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: '  NewMember@Example.test ',
      expiresInDays: 7,
    });

    expect(issued.inviteId.length).toBeGreaterThanOrEqual(24);
    expect(issued.emailNormalized).toBe('newmember@example.test');

    const list = await listTeamInvitations(db, TEAM_ID);
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(issued.inviteId);
    expect(list[0]?.role).toBe('member');
    expect(list[0]?.status).toBe('pending');

    await revokeInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      inviteId: issued.inviteId,
    });

    const afterRevoke = await listTeamInvitations(db, TEAM_ID);
    expect(afterRevoke[0]?.status).toBe('revoked');

    // Audit logs must contain metadata only (no email address).
    const logsSnap = await getDocs(
      query(collection(db, 'auditLogs'), where('teamId', '==', TEAM_ID)),
    );
    expect(logsSnap.size).toBe(2);
    for (const logDoc of logsSnap.docs) {
      const data = logDoc.data() as Record<string, unknown>;
      expect(data['emailNormalized']).toBeUndefined();
      expect(data['email']).toBeUndefined();
      expect(['invitation_created', 'invitation_revoked']).toContain(data['action']);
    }
  });

  it('rejects invalid invitation input before writing', async () => {
    const adminUid = await verifyUserInEmulator('admin-val@example.test');
    await seedTeamMember(adminUid, 'admin');

    await expect(
      issueMemberInvitation(db, {
        teamId: TEAM_ID,
        adminUid,
        email: 'bad-email',
        expiresInDays: 7,
      }),
    ).rejects.toThrow(/valid email/i);

    await expect(
      issueMemberInvitation(db, {
        teamId: TEAM_ID,
        adminUid,
        email: 'ok@example.test',
        expiresInDays: 99,
      }),
    ).rejects.toThrow(/between 1 and 30/i);
  });

  it('denies normal members and non-members from issuing or listing invitations', async () => {
    const memberUid = await verifyUserInEmulator('member@example.test');
    await seedTeamMember(memberUid, 'member');

    await expect(
      issueMemberInvitation(db, {
        teamId: TEAM_ID,
        adminUid: memberUid,
        email: 'other@example.test',
        expiresInDays: 7,
      }),
    ).rejects.toThrow();

    await expect(listTeamInvitations(db, TEAM_ID)).rejects.toThrow();

    await signOut(auth);
    await verifyUserInEmulator('nonmember@example.test');
    await expect(listTeamInvitations(db, TEAM_ID)).rejects.toThrow();
  });

  it('allows verified matching invitee to accept atomically and become active member', async () => {
    const adminUid = await verifyUserInEmulator('admin-accept@example.test');
    await seedTeamMember(adminUid, 'admin');

    const issued = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: 'invitee@example.test',
      expiresInDays: 7,
    });

    await signOut(auth);
    const inviteeUid = await verifyUserInEmulator('invitee@example.test');

    const result = await acceptInvitation(db, {
      inviteId: issued.inviteId,
      uid: inviteeUid,
      email: 'invitee@example.test',
      emailVerified: true,
    });
    expect(result).toEqual({ teamId: TEAM_ID, role: 'member' });

    const membership = await fetchTeamMembership(db, inviteeUid);
    const access = resolveAccessState(
      { uid: inviteeUid, email: 'invitee@example.test', emailVerified: true },
      membership,
    );
    expect(access).toEqual({
      state: 'active-member',
      uid: inviteeUid,
      email: 'invitee@example.test',
      teamId: TEAM_ID,
      role: 'member',
    });

    // Replay must fail.
    await expect(
      acceptInvitation(db, {
        inviteId: issued.inviteId,
        uid: inviteeUid,
        email: 'invitee@example.test',
        emailVerified: true,
      }),
    ).rejects.toThrow();
  });

  it('rejects unverified, wrong-email, invalid, expired, and revoked invitations', async () => {
    const adminUid = await verifyUserInEmulator('admin-neg@example.test');
    await seedTeamMember(adminUid, 'admin');

    const validInvite = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: 'target@example.test',
      expiresInDays: 7,
    });
    const revokedInvite = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: 'target@example.test',
      expiresInDays: 7,
    });
    await revokeInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      inviteId: revokedInvite.inviteId,
    });
    await seedExpiredInvitation(
      'inv-expired-emulator-00000001',
      'target@example.test',
      adminUid,
    );

    // Unverified target user
    await signOut(auth);
    const unverifiedCred = await createUserWithEmailAndPassword(
      auth,
      'target@example.test',
      TEST_PASSWORD,
    );
    await expect(
      acceptInvitation(db, {
        inviteId: validInvite.inviteId,
        uid: unverifiedCred.user.uid,
        email: 'target@example.test',
        emailVerified: false,
      }),
    ).rejects.toThrow(/verified/i);

    // Wrong email (verified)
    await signOut(auth);
    const wrongUid = await verifyUserInEmulator('wrong@example.test');
    await expect(
      acceptInvitation(db, {
        inviteId: validInvite.inviteId,
        uid: wrongUid,
        email: 'wrong@example.test',
        emailVerified: true,
      }),
    ).rejects.toThrow();

    // Non-existent invitation
    await expect(
      acceptInvitation(db, {
        inviteId: 'does-not-exist-0000000000000',
        uid: wrongUid,
        email: 'wrong@example.test',
        emailVerified: true,
      }),
    ).rejects.toThrow();

    // Expired & revoked as verified target user
    await signOut(auth);
    await clearAuthEmulator();
    const verifiedTargetUid = await verifyUserInEmulator('target@example.test');

    await expect(
      acceptInvitation(db, {
        inviteId: 'inv-expired-emulator-00000001',
        uid: verifiedTargetUid,
        email: 'target@example.test',
        emailVerified: true,
      }),
    ).rejects.toThrow(/expired/i);

    await expect(
      acceptInvitation(db, {
        inviteId: revokedInvite.inviteId,
        uid: verifiedTargetUid,
        email: 'target@example.test',
        emailVerified: true,
      }),
    ).rejects.toThrow(/revoked/i);
  });

  it('prevents duplicate membership under concurrent acceptance calls', async () => {
    const adminUid = await verifyUserInEmulator('admin-race@example.test');
    await seedTeamMember(adminUid, 'admin');

    const issued = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: 'racer@example.test',
      expiresInDays: 7,
    });

    await signOut(auth);
    const racerUid = await verifyUserInEmulator('racer@example.test');

    const results = await Promise.allSettled([
      acceptInvitation(db, {
        inviteId: issued.inviteId,
        uid: racerUid,
        email: 'racer@example.test',
        emailVerified: true,
      }),
      acceptInvitation(db, {
        inviteId: issued.inviteId,
        uid: racerUid,
        email: 'racer@example.test',
        emailVerified: true,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });
});
