import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';
import { readTimestampMs } from '../invitations/validation';

export type AuditLogAction =
  | 'invitation_created'
  | 'invitation_revoked'
  | 'member_removed'
  | 'team_settings_updated'
  | 'session_deleted'
  | 'challenge_deleted';

export interface AuditLogRecord {
  id: string;
  teamId: string;
  actorUid: string;
  action: AuditLogAction;
  targetType: string;
  targetId: string;
  createdAtMs: number | null;
}

const VALID_ACTIONS = new Set<string>([
  'invitation_created',
  'invitation_revoked',
  'member_removed',
  'team_settings_updated',
  'session_deleted',
  'challenge_deleted',
]);

export const AUDIT_ACTION_LABELS: Readonly<Record<AuditLogAction, string>> = {
  invitation_created: 'Invitation created',
  invitation_revoked: 'Invitation revoked',
  member_removed: 'Member removed',
  team_settings_updated: 'Team settings updated',
  session_deleted: 'Session deleted',
  challenge_deleted: 'Challenge deleted',
};

export function parseAuditLogRecord(
  id: string,
  raw: Record<string, unknown> | undefined,
): AuditLogRecord | null {
  if (!raw) return null;
  const teamId = raw['teamId'];
  const actorUid = raw['actorUid'];
  const action = raw['action'];
  const targetType = raw['targetType'];
  const targetId = raw['targetId'];

  if (typeof teamId !== 'string' || !teamId.trim()) return null;
  if (typeof actorUid !== 'string' || !actorUid.trim()) return null;
  if (typeof action !== 'string' || !VALID_ACTIONS.has(action)) return null;
  if (typeof targetType !== 'string' || !targetType.trim()) return null;
  if (typeof targetId !== 'string' || !targetId.trim()) return null;

  return {
    id,
    teamId,
    actorUid,
    action: action as AuditLogAction,
    targetType,
    targetId,
    createdAtMs: readTimestampMs(raw['createdAt']),
  };
}

/**
 * Lists recent metadata-only audit log entries for the team.
 * Matches existing composite index: `auditLogs (teamId ASC, createdAt DESC)`.
 */
export async function listTeamAuditLogs(
  db: Firestore,
  teamId: string,
  maxResults = 20,
): Promise<AuditLogRecord[]> {
  const q = query(
    collection(db, 'auditLogs'),
    where('teamId', '==', teamId),
    orderBy('createdAt', 'desc'),
    limit(Math.min(Math.max(maxResults, 1), 50)),
  );
  const snap = await getDocs(q);
  const entries: AuditLogRecord[] = [];
  for (const d of snap.docs) {
    const parsed = parseAuditLogRecord(
      d.id,
      d.data() as Record<string, unknown>,
    );
    if (parsed && parsed.teamId === teamId) {
      entries.push(parsed);
    }
  }
  return entries;
}
