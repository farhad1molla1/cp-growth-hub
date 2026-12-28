export type TeamSessionStatus =
  | 'scheduled'
  | 'active'
  | 'completed'
  | 'cancelled';

export type ParticipantStatus =
  | 'joined'
  | 'solving'
  | 'solved'
  | 'stuck'
  | 'left';

export const TEAM_SESSION_STATUSES: readonly TeamSessionStatus[] = [
  'scheduled',
  'active',
  'completed',
  'cancelled',
] as const;

export const TEAM_SESSION_CREATE_STATUSES: readonly TeamSessionStatus[] = [
  'scheduled',
  'active',
] as const;

export const PARTICIPANT_STATUSES: readonly ParticipantStatus[] = [
  'joined',
  'solving',
  'solved',
  'stuck',
  'left',
] as const;

export interface TeamSessionRecord {
  id: string;
  teamId: string;
  createdBy: string;
  title: string;
  status: TeamSessionStatus;
  outcome: string;
  scheduledStartAtMs: number | null;
  startedAtMs: number | null;
  completedAtMs: number | null;
  createdAtMs: number | null;
  updatedAtMs: number | null;
  schemaVersion: 1;
}

export interface TeamProblemRecord {
  id: string;
  title: string;
  url: string;
  order: number;
  addedBy: string;
  createdAtMs: number | null;
  updatedAtMs: number | null;
}

export interface TeamParticipantRecord {
  uid: string;
  status: ParticipantStatus;
  joinedAtMs: number | null;
  updatedAtMs: number | null;
}

export function isValidTeamSessionStatus(
  value: unknown,
): value is TeamSessionStatus {
  return (
    value === 'scheduled' ||
    value === 'active' ||
    value === 'completed' ||
    value === 'cancelled'
  );
}

export function isValidParticipantStatus(
  value: unknown,
): value is ParticipantStatus {
  return (
    value === 'joined' ||
    value === 'solving' ||
    value === 'solved' ||
    value === 'stuck' ||
    value === 'left'
  );
}

export function isValidTeamSessionTitle(title: string): boolean {
  const len = title.trim().length;
  return len >= 1 && len <= 120;
}

export function isValidTeamOutcome(outcome: string): boolean {
  return outcome.length <= 500;
}

export function isValidTeamProblemTitle(title: string): boolean {
  const len = title.trim().length;
  return len >= 1 && len <= 160;
}

export function isValidTeamProblemUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.length === 0) return true;
  if (trimmed.length > 500) return false;
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

export function isValidTeamProblemOrder(order: number): boolean {
  return Number.isInteger(order) && order >= 0;
}

function readTimestampMs(value: unknown): number | null {
  if (
    typeof value === 'object' &&
    value !== null &&
    'toMillis' in value &&
    typeof (value as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return null;
}

export function parseTeamSession(
  id: string,
  expectedTeamId: string,
  raw: Record<string, unknown> | undefined,
): TeamSessionRecord | null {
  if (!raw) return null;

  const teamId = raw['teamId'];
  const createdBy = raw['createdBy'];
  const title = raw['title'];
  const status = raw['status'];
  const outcome = raw['outcome'];
  const schemaVersion = raw['schemaVersion'];

  if (typeof teamId !== 'string' || teamId !== expectedTeamId) return null;
  if (typeof createdBy !== 'string' || createdBy.trim().length === 0) return null;
  if (typeof title !== 'string' || !isValidTeamSessionTitle(title)) return null;
  if (!isValidTeamSessionStatus(status)) return null;
  if (typeof outcome !== 'string' || !isValidTeamOutcome(outcome)) return null;
  if (schemaVersion !== 1) return null;

  return {
    id,
    teamId,
    createdBy,
    title,
    status,
    outcome,
    scheduledStartAtMs: readTimestampMs(raw['scheduledStartAt']),
    startedAtMs: readTimestampMs(raw['startedAt']),
    completedAtMs: readTimestampMs(raw['completedAt']),
    createdAtMs: readTimestampMs(raw['createdAt']),
    updatedAtMs: readTimestampMs(raw['updatedAt']),
    schemaVersion: 1,
  };
}

export function parseTeamProblem(
  id: string,
  raw: Record<string, unknown> | undefined,
): TeamProblemRecord | null {
  if (!raw) return null;

  const title = raw['title'];
  const url = raw['url'];
  const order = raw['order'];
  const addedBy = raw['addedBy'];

  if (typeof title !== 'string' || !isValidTeamProblemTitle(title)) return null;
  if (url !== undefined && (typeof url !== 'string' || !isValidTeamProblemUrl(url))) {
    return null;
  }
  if (typeof order !== 'number' || !isValidTeamProblemOrder(order)) return null;
  if (typeof addedBy !== 'string' || addedBy.trim().length === 0) return null;

  return {
    id,
    title,
    url: typeof url === 'string' ? url : '',
    order,
    addedBy,
    createdAtMs: readTimestampMs(raw['createdAt']),
    updatedAtMs: readTimestampMs(raw['updatedAt']),
  };
}

export function parseTeamParticipant(
  id: string,
  raw: Record<string, unknown> | undefined,
): TeamParticipantRecord | null {
  if (!raw) return null;

  const uid = raw['uid'];
  const status = raw['status'];

  if (typeof uid !== 'string' || uid !== id) return null;
  if (!isValidParticipantStatus(status)) return null;

  return {
    uid,
    status,
    joinedAtMs: readTimestampMs(raw['joinedAt']),
    updatedAtMs: readTimestampMs(raw['updatedAt']),
  };
}
