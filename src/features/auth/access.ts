import { doc, getDoc, type Firestore } from 'firebase/firestore';

export type TeamRole = 'admin' | 'member';
export type MembershipStatus = 'active' | 'removed';

/**
 * Approved v0.1 membership document shape (H3 §3.3 & firestore.rules).
 * Authoritative access is enforced by Firestore Security Rules.
 */
export interface TeamMembership {
  uid: string;
  teamId: string;
  role: TeamRole;
  status: MembershipStatus;
}

export interface AuthUserSnapshot {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export type AccessState =
  | { state: 'unauthenticated' }
  | { state: 'unverified'; uid: string; email: string | null }
  | { state: 'non-member'; uid: string; email: string | null }
  | { state: 'removed'; uid: string; email: string | null; teamId: string }
  | {
      state: 'active-member';
      uid: string;
      email: string | null;
      teamId: string;
      role: TeamRole;
    };

export function parseTeamMembership(
  raw: Record<string, unknown> | undefined,
  expectedUid: string,
): TeamMembership | null {
  if (!raw) return null;

  const uid = raw['uid'];
  const teamId = raw['teamId'];
  const role = raw['role'];
  const status = raw['status'];

  if (typeof uid !== 'string' || uid !== expectedUid) return null;
  if (typeof teamId !== 'string' || teamId.trim().length === 0) return null;
  if (role !== 'admin' && role !== 'member') return null;
  if (status !== 'active' && status !== 'removed') return null;

  return { uid, teamId, role, status };
}

export function resolveAccessState(
  user: AuthUserSnapshot | null,
  membership: TeamMembership | null,
): AccessState {
  if (!user) {
    return { state: 'unauthenticated' };
  }

  if (!user.emailVerified) {
    return {
      state: 'unverified',
      uid: user.uid,
      email: user.email,
    };
  }

  if (!membership) {
    return {
      state: 'non-member',
      uid: user.uid,
      email: user.email,
    };
  }

  if (membership.status === 'removed') {
    return {
      state: 'removed',
      uid: user.uid,
      email: user.email,
      teamId: membership.teamId,
    };
  }

  return {
    state: 'active-member',
    uid: user.uid,
    email: user.email,
    teamId: membership.teamId,
    role: membership.role,
  };
}

export async function fetchTeamMembership(
  db: Firestore,
  uid: string,
): Promise<TeamMembership | null> {
  const snapshot = await getDoc(doc(db, 'teamMembers', uid));
  if (!snapshot.exists()) {
    return null;
  }
  return parseTeamMembership(snapshot.data() as Record<string, unknown>, uid);
}
