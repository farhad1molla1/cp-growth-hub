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
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  Timestamp,
  connectFirestoreEmulator,
  doc,
  getDoc,
  initializeFirestore,
  memoryLocalCache,
  setDoc,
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
  revokeInvitation,
} from '../../src/features/invitations/service';

import { resolveIsolatedAuthEmulatorConfig } from './authEmulatorEnv';
const _emu = resolveIsolatedAuthEmulatorConfig();
const PROJECT_ID = _emu.projectId;
const AUTH_EMULATOR_URL = _emu.authEmulatorUrl;
const FIRESTORE_HOST = _emu.firestoreHost;
const FIRESTORE_PORT = _emu.firestorePort;
const TEAM_ID = 'team-onboarding';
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

async function getLatestOobCode(
  email: string,
  requestType: 'VERIFY_EMAIL' | 'PASSWORD_RESET',
): Promise<string> {
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`,
  );
  if (!res.ok) {
    throw new Error(`Failed to read Auth Emulator oobCodes: ${res.status}`);
  }
  const data = (await res.json()) as { oobCodes?: OobCodeEntry[] };
  const match = (data.oobCodes ?? [])
    .reverse()
    .find(
      (entry) =>
        entry.email?.toLowerCase() === email.toLowerCase() &&
        entry.requestType === requestType &&
        typeof entry.oobCode === 'string',
    );
  if (!match?.oobCode) {
    throw new Error(`No ${requestType} oobCode found for ${email}`);
  }
  return match.oobCode;
}

async function seedTeamAndAdmin(): Promise<{ adminUid: string }> {
  const adminCred = await createUserWithEmailAndPassword(
    auth,
    'admin-onboard@example.test',
    TEST_PASSWORD,
  );
  await sendEmailVerification(adminCred.user);
  const code = await getLatestOobCode('admin-onboard@example.test', 'VERIFY_EMAIL');
  await applyActionCode(auth, code);
  await reload(adminCred.user);
  await adminCred.user.getIdToken(true);

  const adminUid = adminCred.user.uid;
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(adminDb, 'teams', TEAM_ID), {
      teamId: TEAM_ID,
      name: 'Onboarding Team',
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
  });

  return { adminUid };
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
    appId: '1:000000000000:web:demo000000000001',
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

describe('Batch 1: Invite-gated onboarding & password reset flows', () => {
  it('completes full journey: signup unverified -> blocked -> verify -> token refresh -> atomic accept -> replay blocked', async () => {
    const { adminUid } = await seedTeamAndAdmin();
    const inviteeEmail = 'new-member@example.test';
    const issued = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: inviteeEmail,
      expiresInDays: 7,
    });
    await signOut(auth);

    // 1. New account creation starts unverified and grants zero team access.
    const cred = await createUserWithEmailAndPassword(
      auth,
      inviteeEmail,
      TEST_PASSWORD,
    );
    expect(cred.user.emailVerified).toBe(false);
    expect(
      resolveAccessState(
        { uid: cred.user.uid, email: cred.user.email, emailVerified: false },
        null,
      ).state,
    ).toBe('unverified');

    // 2. Unverified user cannot read team document or accept the invitation.
    await expect(getDoc(doc(db, 'teams', TEAM_ID))).rejects.toThrow();
    await expect(
      acceptInvitation(db, {
        inviteId: issued.inviteId,
        uid: cred.user.uid,
        email: cred.user.email,
        emailVerified: cred.user.emailVerified,
      }),
    ).rejects.toThrow(/verified/i);

    // 3. Verify email via Emulator OOB code, reload, and force-refresh token.
    await sendEmailVerification(cred.user);
    const verifyCode = await getLatestOobCode(inviteeEmail, 'VERIFY_EMAIL');
    await applyActionCode(auth, verifyCode);
    await reload(cred.user);
    await cred.user.getIdToken(true);
    expect(auth.currentUser?.emailVerified).toBe(true);

    // 4. Accept invitation atomically -> active member role.
    const accepted = await acceptInvitation(db, {
      inviteId: issued.inviteId,
      uid: cred.user.uid,
      email: auth.currentUser?.email ?? null,
      emailVerified: Boolean(auth.currentUser?.emailVerified),
    });
    expect(accepted).toEqual({ teamId: TEAM_ID, role: 'member' });

    const membership = await fetchTeamMembership(db, cred.user.uid);
    expect(membership).toEqual({
      uid: cred.user.uid,
      teamId: TEAM_ID,
      role: 'member',
      status: 'active',
    });

    // 5. Invitation cannot be reused.
    await expect(
      acceptInvitation(db, {
        inviteId: issued.inviteId,
        uid: cred.user.uid,
        email: inviteeEmail,
        emailVerified: true,
      }),
    ).rejects.toThrow(/already been used/i);
  });

  it('allows an existing Auth user to sign in and accept a valid invitation without creating a duplicate account', async () => {
    const { adminUid } = await seedTeamAndAdmin();
    const existingEmail = 'existing@example.test';
    const issued = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: existingEmail,
      expiresInDays: 7,
    });
    await signOut(auth);

    // Account already exists and is verified (non-member).
    const existing = await createUserWithEmailAndPassword(
      auth,
      existingEmail,
      TEST_PASSWORD,
    );
    await sendEmailVerification(existing.user);
    const verifyCode = await getLatestOobCode(existingEmail, 'VERIFY_EMAIL');
    await applyActionCode(auth, verifyCode);
    await reload(existing.user);
    await signOut(auth);

    // Attempting duplicate signup fails with auth/email-already-in-use.
    await expect(
      createUserWithEmailAndPassword(auth, existingEmail, TEST_PASSWORD),
    ).rejects.toMatchObject({ code: 'auth/email-already-in-use' });

    // Signing in continues the invitation flow cleanly.
    const signedIn = await signInWithEmailAndPassword(
      auth,
      existingEmail,
      TEST_PASSWORD,
    );
    await signedIn.user.getIdToken(true);
    const accepted = await acceptInvitation(db, {
      inviteId: issued.inviteId,
      uid: signedIn.user.uid,
      email: signedIn.user.email,
      emailVerified: signedIn.user.emailVerified,
    });
    expect(accepted).toEqual({ teamId: TEAM_ID, role: 'member' });
  });

  it('rejects revoked, expired, and email-mismatched invitations', async () => {
    const { adminUid } = await seedTeamAndAdmin();
    const revokedInvite = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: 'revoked@example.test',
      expiresInDays: 7,
    });
    await revokeInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      inviteId: revokedInvite.inviteId,
    });

    const validForOther = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: 'intended@example.test',
      expiresInDays: 7,
    });

    const expiredId = 'expired-invite-code-1234567890';
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      const past = Timestamp.fromMillis(Date.now() - 60_000);
      await setDoc(doc(adminDb, 'invitations', expiredId), {
        teamId: TEAM_ID,
        emailNormalized: 'revoked@example.test',
        role: 'member',
        status: 'pending',
        expiresAt: past,
        createdBy: adminUid,
        createdAt: past,
        usedBy: null,
        usedAt: null,
        revokedBy: null,
        revokedAt: null,
        schemaVersion: 1,
      });
    });

    await signOut(auth);
    const cred = await createUserWithEmailAndPassword(
      auth,
      'revoked@example.test',
      TEST_PASSWORD,
    );
    await sendEmailVerification(cred.user);
    const verifyCode = await getLatestOobCode('revoked@example.test', 'VERIFY_EMAIL');
    await applyActionCode(auth, verifyCode);
    await reload(cred.user);
    await cred.user.getIdToken(true);

    await expect(
      acceptInvitation(db, {
        inviteId: revokedInvite.inviteId,
        uid: cred.user.uid,
        email: cred.user.email,
        emailVerified: true,
      }),
    ).rejects.toThrow(/revoked/i);

    await expect(
      acceptInvitation(db, {
        inviteId: expiredId,
        uid: cred.user.uid,
        email: cred.user.email,
        emailVerified: true,
      }),
    ).rejects.toThrow(/expired/i);

    await expect(
      acceptInvitation(db, {
        inviteId: validForOther.inviteId,
        uid: cred.user.uid,
        email: cred.user.email,
        emailVerified: true,
      }),
    ).rejects.toThrow();
  });

  it('issues PASSWORD_RESET OOB code via sendPasswordResetEmail in Auth Emulator', async () => {
    const email = 'reset-user@example.test';
    await createUserWithEmailAndPassword(auth, email, TEST_PASSWORD);
    await signOut(auth);

    await sendPasswordResetEmail(auth, email);
    const oobCode = await getLatestOobCode(email, 'PASSWORD_RESET');
    expect(oobCode.length).toBeGreaterThan(5);
  });

  it('rejects acceptance with stale ID token after external verification, then succeeds after reload + getIdToken(true)', async () => {
    const { adminUid } = await seedTeamAndAdmin();
    const inviteeEmail = 'stale-token@example.test';
    const issued = await issueMemberInvitation(db, {
      teamId: TEAM_ID,
      adminUid,
      email: inviteeEmail,
      expiresInDays: 7,
    });
    await signOut(auth);

    const cred = await createUserWithEmailAndPassword(
      auth,
      inviteeEmail,
      TEST_PASSWORD,
    );
    await sendEmailVerification(cred.user);
    const verifyCode = await getLatestOobCode(inviteeEmail, 'VERIFY_EMAIL');

    // Before verification: reload + force token refresh still reports unverified.
    await reload(cred.user);
    await cred.user.getIdToken(true);
    expect(auth.currentUser?.emailVerified).toBe(false);
    await expect(
      acceptInvitation(db, {
        inviteId: issued.inviteId,
        uid: cred.user.uid,
        email: cred.user.email,
        emailVerified: Boolean(auth.currentUser?.emailVerified),
      }),
    ).rejects.toThrow(/verified/i);

    // Simulate verifying via email link without refreshing the cached JWT yet.
    await applyActionCode(auth, verifyCode);
    await expect(
      acceptInvitation(db, {
        inviteId: issued.inviteId,
        uid: cred.user.uid,
        email: cred.user.email,
        emailVerified: true,
      }),
    ).rejects.toThrow();

    // After reload + forced ID token refresh (same sequence as acceptTeamInvitation), acceptance succeeds.
    await reload(cred.user);
    await cred.user.getIdToken(true);
    expect(auth.currentUser?.emailVerified).toBe(true);
    const accepted = await acceptInvitation(db, {
      inviteId: issued.inviteId,
      uid: cred.user.uid,
      email: auth.currentUser?.email ?? null,
      emailVerified: Boolean(auth.currentUser?.emailVerified),
    });
    expect(accepted).toEqual({ teamId: TEAM_ID, role: 'member' });
  });
});
