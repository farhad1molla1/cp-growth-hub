import {
  Timestamp,
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  DEFAULT_EXPIRY_DAYS,
  generateInviteId,
  isValidEmail,
  isValidExpiryDays,
  isValidInviteId,
  normalizeEmail,
  parseInvitationRecord,
  type InvitationRecord,
} from './validation';

export interface IssueInvitationInput {
  teamId: string;
  adminUid: string;
  email: string;
  expiresInDays?: number;
}

export interface IssueInvitationResult {
  inviteId: string;
  emailNormalized: string;
  expiresAtMs: number;
}

export interface RevokeInvitationInput {
  teamId: string;
  adminUid: string;
  inviteId: string;
}

export interface AcceptInvitationInput {
  inviteId: string;
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export class InvitationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvitationError';
  }
}

export async function listTeamInvitations(
  db: Firestore,
  teamId: string,
): Promise<InvitationRecord[]> {
  const q = query(
    collection(db, 'invitations'),
    where('teamId', '==', teamId),
    orderBy('createdAt', 'desc'),
  );
  const snapshot = await getDocs(q);
  const records: InvitationRecord[] = [];
  for (const docSnap of snapshot.docs) {
    const parsed = parseInvitationRecord(
      docSnap.id,
      docSnap.data() as Record<string, unknown>,
    );
    if (parsed) {
      records.push(parsed);
    }
  }
  return records;
}

/**
 * Issues a single-use member-only invitation and appends a metadata-only
 * audit log entry in one atomic batch (H3 §3.4, §3.9 & H5 §3.1).
 * Never stores the invited email or token in auditLogs.
 */
export async function issueMemberInvitation(
  db: Firestore,
  input: IssueInvitationInput,
): Promise<IssueInvitationResult> {
  const emailNormalized = normalizeEmail(input.email);
  if (!isValidEmail(emailNormalized)) {
    throw new InvitationError('Enter a valid email address.');
  }

  const days = input.expiresInDays ?? DEFAULT_EXPIRY_DAYS;
  if (!isValidExpiryDays(days)) {
    throw new InvitationError('Expiry must be between 1 and 30 days.');
  }

  const inviteId = generateInviteId();
  const expiresAtMs = Date.now() + days * 24 * 60 * 60 * 1000;
  const inviteRef = doc(db, 'invitations', inviteId);
  const auditRef = doc(collection(db, 'auditLogs'));

  const batch = writeBatch(db);
  batch.set(inviteRef, {
    teamId: input.teamId,
    emailNormalized,
    role: 'member',
    status: 'pending',
    expiresAt: Timestamp.fromMillis(expiresAtMs),
    createdBy: input.adminUid,
    createdAt: serverTimestamp(),
    usedBy: null,
    usedAt: null,
    revokedBy: null,
    revokedAt: null,
    schemaVersion: 1,
  });

  batch.set(auditRef, {
    teamId: input.teamId,
    actorUid: input.adminUid,
    action: 'invitation_created',
    targetType: 'invitation',
    targetId: inviteId,
    createdAt: serverTimestamp(),
    schemaVersion: 1,
  });

  await batch.commit();

  return {
    inviteId,
    emailNormalized,
    expiresAtMs,
  };
}

/**
 * Revokes a pending invitation and appends a metadata-only audit log entry.
 */
export async function revokeInvitation(
  db: Firestore,
  input: RevokeInvitationInput,
): Promise<void> {
  const inviteId = input.inviteId.trim();
  if (!isValidInviteId(inviteId)) {
    throw new InvitationError('Invalid invitation ID.');
  }

  const inviteRef = doc(db, 'invitations', inviteId);
  const auditRef = doc(collection(db, 'auditLogs'));

  const batch = writeBatch(db);
  batch.update(inviteRef, {
    status: 'revoked',
    revokedBy: input.adminUid,
    revokedAt: serverTimestamp(),
  });
  batch.set(auditRef, {
    teamId: input.teamId,
    actorUid: input.adminUid,
    action: 'invitation_revoked',
    targetType: 'invitation',
    targetId: inviteId,
    createdAt: serverTimestamp(),
    schemaVersion: 1,
  });

  await batch.commit();
}

/**
 * Atomically accepts a single-use, verified-email, member-only invitation
 * per H3 §3.3–3.4 and H5 §3.2. Security Rules enforce both writes atomically.
 */
export async function acceptInvitation(
  db: Firestore,
  input: AcceptInvitationInput,
): Promise<{ teamId: string; role: 'member' }> {
  const inviteId = input.inviteId.trim();
  if (!isValidInviteId(inviteId)) {
    throw new InvitationError('Enter a valid invitation code.');
  }

  if (!input.emailVerified || !input.email) {
    throw new InvitationError(
      'Your email address must be verified before accepting an invitation.',
    );
  }

  const authEmailNormalized = normalizeEmail(input.email);
  const inviteRef = doc(db, 'invitations', inviteId);
  const memberRef = doc(db, 'teamMembers', input.uid);

  return runTransaction(db, async (tx) => {
    const inviteSnap = await tx.get(inviteRef);
    if (!inviteSnap.exists()) {
      throw new InvitationError('Invitation not found or not eligible for this account.');
    }

    const invite = parseInvitationRecord(
      inviteSnap.id,
      inviteSnap.data() as Record<string, unknown>,
    );
    if (!invite) {
      throw new InvitationError('Invitation record is invalid or unavailable.');
    }

    if (invite.emailNormalized !== authEmailNormalized) {
      throw new InvitationError('This invitation was issued for a different email address.');
    }
    if (invite.status === 'revoked') {
      throw new InvitationError('This invitation has been revoked.');
    }
    if (invite.status === 'used') {
      throw new InvitationError('This invitation has already been used.');
    }
    if (invite.expiresAtMs <= Date.now()) {
      throw new InvitationError('This invitation has expired.');
    }

    const existingMemberSnap = await tx.get(memberRef);
    if (existingMemberSnap.exists()) {
      throw new InvitationError('This account already has a membership record.');
    }

    tx.update(inviteRef, {
      status: 'used',
      usedBy: input.uid,
      usedAt: serverTimestamp(),
    });

    tx.set(memberRef, {
      uid: input.uid,
      teamId: invite.teamId,
      role: 'member',
      status: 'active',
      joinedAt: serverTimestamp(),
      invitationId: inviteId,
      updatedAt: serverTimestamp(),
      schemaVersion: 1,
    });

    return {
      teamId: invite.teamId,
      role: 'member',
    };
  });
}
