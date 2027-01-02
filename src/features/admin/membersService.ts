import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import type { MembershipStatus, TeamRole } from '../auth/access';
import {
  readTimestampMs,
  type InvitationRecord,
} from '../invitations/validation';

export interface TeamMemberRecord {
  uid: string;
  teamId: string;
  role: TeamRole;
  status: MembershipStatus;
  joinedAtMs: number | null;
  updatedAtMs: number | null;
  invitationId: string | null;
  shareDisplayName: boolean;
  sharedDisplayName: string | null;
  schemaVersion: 1;
}

export interface MemberDisplayLabel {
  primary: string;
  isCurrentUser: boolean;
  isUidFallback: boolean;
  fullUid: string;
}

export interface RemoveTeamMemberInput {
  teamId: string;
  adminUid: string;
  targetUid: string;
}

export class TeamMemberError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TeamMemberError';
  }
}

export function parseTeamMemberRecord(
  docId: string,
  raw: Record<string, unknown> | undefined,
): TeamMemberRecord | null {
  if (!raw) return null;

  const uid = raw['uid'];
  const teamId = raw['teamId'];
  const role = raw['role'];
  const status = raw['status'];
  const schemaVersion = raw['schemaVersion'];

  if (typeof uid !== 'string' || uid.trim().length === 0 || uid !== docId) {
    return null;
  }
  if (typeof teamId !== 'string' || teamId.trim().length === 0) return null;
  if (role !== 'admin' && role !== 'member') return null;
  if (status !== 'active' && status !== 'removed') return null;
  if (schemaVersion !== 1) return null;

  const invitationId = raw['invitationId'];
  const shareDisplayName = raw['shareDisplayName'] === true;
  const rawSharedName = raw['sharedDisplayName'];
  const sharedDisplayName =
    shareDisplayName &&
    typeof rawSharedName === 'string' &&
    rawSharedName.trim().length > 0
      ? rawSharedName
      : null;

  return {
    uid,
    teamId,
    role,
    status,
    joinedAtMs: readTimestampMs(raw['joinedAt']),
    updatedAtMs: readTimestampMs(raw['updatedAt']),
    invitationId:
      typeof invitationId === 'string' && invitationId.trim().length > 0
        ? invitationId
        : null,
    shareDisplayName,
    sharedDisplayName,
    schemaVersion: 1,
  };
}

/**
 * Deterministic sort order:
 * 1. Active before removed
 * 2. Admin before member
 * 3. Oldest joinedAt first (nulls last), then UID ascending
 */
export function sortTeamMembers(
  members: readonly TeamMemberRecord[],
): TeamMemberRecord[] {
  return [...members].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'active' ? -1 : 1;
    }
    if (a.role !== b.role) {
      return a.role === 'admin' ? -1 : 1;
    }
    if (a.joinedAtMs !== b.joinedAtMs) {
      if (a.joinedAtMs === null) return 1;
      if (b.joinedAtMs === null) return -1;
      return a.joinedAtMs - b.joinedAtMs;
    }
    return a.uid.localeCompare(b.uid);
  });
}

export function truncateUid(uid: string): string {
  if (uid.length <= 14) return uid;
  return `${uid.slice(0, 8)}...${uid.slice(-4)}`;
}

/**
 * Resolves a member display label strictly honoring opt-in consent:
 * 1. Consented `sharedDisplayName` when `shareDisplayName === true`.
 * 2. Neutral fallback (`Member · <shortUid>`) — never exposes another member's
 *    private email address as a fallback.
 */
export function resolveMemberDisplayLabel(
  member: Pick<
    TeamMemberRecord,
    'uid' | 'invitationId' | 'shareDisplayName' | 'sharedDisplayName'
  >,
  currentAdmin: { uid: string; email: string | null },
  _invitations: readonly Pick<InvitationRecord, 'id' | 'emailNormalized'>[],
): MemberDisplayLabel {
  const isCurrentUser = member.uid === currentAdmin.uid;

  if (member.shareDisplayName && member.sharedDisplayName) {
    return {
      primary: member.sharedDisplayName,
      isCurrentUser,
      isUidFallback: false,
      fullUid: member.uid,
    };
  }

  if (isCurrentUser) {
    return {
      primary: 'You (name not shared)',
      isCurrentUser: true,
      isUidFallback: true,
      fullUid: member.uid,
    };
  }

  return {
    primary: `Member · ${truncateUid(member.uid)}`,
    isCurrentUser: false,
    isUidFallback: true,
    fullUid: member.uid,
  };
}

export function validateRemoveTeamMemberTarget(
  input: RemoveTeamMemberInput,
  target: TeamMemberRecord | null,
): void {
  const teamId = input.teamId.trim();
  const adminUid = input.adminUid.trim();
  const targetUid = input.targetUid.trim();

  if (!teamId || !adminUid) {
    throw new TeamMemberError('Admin authorization is required.');
  }
  if (!targetUid) {
    throw new TeamMemberError('Select a valid member to remove.');
  }
  if (targetUid === adminUid) {
    throw new TeamMemberError('You cannot remove your own account.');
  }
  if (!target || target.teamId !== teamId) {
    throw new TeamMemberError('Member record not found for this team.');
  }
  if (target.role !== 'member') {
    throw new TeamMemberError('Admins cannot remove another Admin.');
  }
  if (target.status !== 'active') {
    throw new TeamMemberError('This member has already been removed.');
  }
}

export async function listTeamMembers(
  db: Firestore,
  teamId: string,
): Promise<TeamMemberRecord[]> {
  const q = query(
    collection(db, 'teamMembers'),
    where('teamId', '==', teamId),
  );
  const snapshot = await getDocs(q);
  const records: TeamMemberRecord[] = [];
  for (const docSnap of snapshot.docs) {
    const parsed = parseTeamMemberRecord(
      docSnap.id,
      docSnap.data() as Record<string, unknown>,
    );
    if (parsed) {
      records.push(parsed);
    }
  }
  return sortTeamMembers(records);
}

/**
 * Safely removes an active non-Admin member and appends a metadata-only
 * `member_removed` audit log entry in one atomic writeBatch.
 * Never deletes user documents, Individual Practice, or shared contributions.
 * Firestore Security Rules remain authoritative.
 */
export async function removeTeamMember(
  db: Firestore,
  input: RemoveTeamMemberInput,
): Promise<void> {
  const teamId = input.teamId.trim();
  const adminUid = input.adminUid.trim();
  const targetUid = input.targetUid.trim();

  if (!teamId || !adminUid) {
    throw new TeamMemberError('Admin authorization is required.');
  }
  if (!targetUid) {
    throw new TeamMemberError('Select a valid member to remove.');
  }
  if (targetUid === adminUid) {
    throw new TeamMemberError('You cannot remove your own account.');
  }

  const targetRef = doc(db, 'teamMembers', targetUid);
  const targetSnap = await getDoc(targetRef);
  const parsedTarget = targetSnap.exists()
    ? parseTeamMemberRecord(
        targetSnap.id,
        targetSnap.data() as Record<string, unknown>,
      )
    : null;

  validateRemoveTeamMemberTarget(
    { teamId, adminUid, targetUid },
    parsedTarget,
  );

  const auditRef = doc(collection(db, 'auditLogs'));
  const batch = writeBatch(db);
  batch.update(targetRef, {
    status: 'removed',
    updatedAt: serverTimestamp(),
  });
  batch.set(auditRef, {
    teamId,
    actorUid: adminUid,
    action: 'member_removed',
    targetType: 'team_member',
    targetId: targetUid,
    createdAt: serverTimestamp(),
    schemaVersion: 1,
  });

  await batch.commit();
}
