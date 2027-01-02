export type TeamSessionStatus =
  | 'scheduled'
  | 'active'
  | 'completed'
  | 'cancelled'
  | 'deleting';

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
    value === 'cancelled' ||
    value === 'deleting'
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
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.hostname.trim().length > 0
    );
  } catch {
    return false;
  }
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

export const TEAM_MESSAGE_MAX = 1000;
export const TEAM_MESSAGE_PROBLEM_ID_MAX = 128;

export interface TeamSessionMessageRecord {
  id: string;
  teamId: string;
  sessionId: string;
  authorUid: string;
  body: string;
  problemId?: string;
  createdAtMs: number | null;
  schemaVersion: 1;
}

export function isValidTeamSessionMessageBody(body: string): boolean {
  const trimmed = body.trim();
  return trimmed.length >= 1 && body.length <= TEAM_MESSAGE_MAX;
}

export function isValidTeamMessageProblemId(
  problemId: unknown,
): problemId is string {
  if (typeof problemId !== 'string') return false;
  const trimmed = problemId.trim();
  return (
    trimmed.length >= 1 &&
    problemId.length <= TEAM_MESSAGE_PROBLEM_ID_MAX &&
    !problemId.includes('/')
  );
}

/**
 * Filters session discussion messages:
 * - `'all'`: all messages (legacy session-wide and problem-specific)
 * - `'session'`: session-wide messages only (no `problemId`)
 * - any other string: messages matching that exact `problemId`
 */
export function filterTeamSessionMessages(
  messages: readonly TeamSessionMessageRecord[],
  filter: string,
): TeamSessionMessageRecord[] {
  if (filter === 'all') return [...messages];
  if (filter === 'session') {
    return messages.filter((msg) => !msg.problemId);
  }
  return messages.filter((msg) => msg.problemId === filter);
}

/**
 * Safely normalizes a problem URL for duplicate detection within a Team
 * Practice session. Preserves path/query case so distinct problems are never
 * mistakenly treated as identical. Returns `null` when empty or malformed.
 */
export function normalizeTeamProblemUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!host) return null;
    const pathname =
      parsed.pathname.length > 1 && parsed.pathname.endsWith('/')
        ? parsed.pathname.slice(0, -1)
        : parsed.pathname;
    const portPart = parsed.port ? `:${parsed.port}` : '';
    return `${host}${portPart}${pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

export function findDuplicateTeamProblem(
  existing: readonly Pick<TeamProblemRecord, 'id' | 'title' | 'url'>[],
  candidateUrl: string,
  excludeProblemId?: string,
): Pick<TeamProblemRecord, 'id' | 'title' | 'url'> | null {
  const normalized = normalizeTeamProblemUrl(candidateUrl);
  if (!normalized) return null;
  for (const item of existing) {
    if (excludeProblemId && item.id === excludeProblemId) continue;
    if (normalizeTeamProblemUrl(item.url) === normalized) {
      return item;
    }
  }
  return null;
}

export function parseTeamSessionMessage(
  id: string,
  expectedTeamId: string,
  expectedSessionId: string,
  raw: Record<string, unknown> | undefined,
): TeamSessionMessageRecord | null {
  if (!raw) return null;
  const teamId = raw['teamId'];
  const sessionId = raw['sessionId'];
  const authorUid = raw['authorUid'];
  const body = raw['body'];
  const schemaVersion = raw['schemaVersion'];

  if (typeof teamId !== 'string' || teamId !== expectedTeamId) return null;
  if (typeof sessionId !== 'string' || sessionId !== expectedSessionId) return null;
  if (typeof authorUid !== 'string' || authorUid.trim().length === 0) return null;
  if (typeof body !== 'string' || !isValidTeamSessionMessageBody(body)) return null;
  if (schemaVersion !== 1) return null;

  const rawProblemId = raw['problemId'];
  let problemId: string | undefined;
  if (rawProblemId !== undefined) {
    if (!isValidTeamMessageProblemId(rawProblemId)) return null;
    problemId = rawProblemId;
  }

  return {
    id,
    teamId,
    sessionId,
    authorUid,
    body,
    ...(problemId !== undefined ? { problemId } : {}),
    createdAtMs: readTimestampMs(raw['createdAt']),
    schemaVersion: 1,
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
