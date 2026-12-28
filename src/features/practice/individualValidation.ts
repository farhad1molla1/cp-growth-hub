export type IndividualSessionStatus =
  | 'planned'
  | 'active'
  | 'completed'
  | 'archived';

export type IndividualProblemStatus =
  | 'todo'
  | 'attempting'
  | 'solved'
  | 'skipped';

export const INDIVIDUAL_SESSION_STATUSES: readonly IndividualSessionStatus[] = [
  'planned',
  'active',
  'completed',
  'archived',
] as const;

export const INDIVIDUAL_PROBLEM_STATUSES: readonly IndividualProblemStatus[] = [
  'todo',
  'attempting',
  'solved',
  'skipped',
] as const;

export interface IndividualSessionRecord {
  id: string;
  ownerUid: string;
  title: string;
  status: IndividualSessionStatus;
  outcome: string;
  createdAtMs: number | null;
  updatedAtMs: number | null;
  completedAtMs: number | null;
  schemaVersion: 1;
}

export interface IndividualProblemRecord {
  id: string;
  title: string;
  url: string;
  status: IndividualProblemStatus;
  order: number;
  updatedAtMs: number | null;
}

export function isValidSessionStatus(
  value: unknown,
): value is IndividualSessionStatus {
  return (
    value === 'planned' ||
    value === 'active' ||
    value === 'completed' ||
    value === 'archived'
  );
}

export function isValidProblemStatus(
  value: unknown,
): value is IndividualProblemStatus {
  return (
    value === 'todo' ||
    value === 'attempting' ||
    value === 'solved' ||
    value === 'skipped'
  );
}

export function isValidSessionTitle(title: string): boolean {
  const len = title.trim().length;
  return len >= 1 && len <= 120;
}

export function isValidOutcome(outcome: string): boolean {
  return outcome.length <= 500;
}

export function isValidProblemTitle(title: string): boolean {
  const len = title.trim().length;
  return len >= 1 && len <= 160;
}

export function isValidProblemUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.length === 0) return true;
  if (trimmed.length > 500) return false;
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

export function isValidProblemOrder(order: number): boolean {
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

export function parseIndividualSession(
  id: string,
  expectedOwnerUid: string,
  raw: Record<string, unknown> | undefined,
): IndividualSessionRecord | null {
  if (!raw) return null;

  const ownerUid = raw['ownerUid'];
  const title = raw['title'];
  const status = raw['status'];
  const outcome = raw['outcome'];
  const schemaVersion = raw['schemaVersion'];

  if (typeof ownerUid !== 'string' || ownerUid !== expectedOwnerUid) {
    return null;
  }
  if (typeof title !== 'string' || !isValidSessionTitle(title)) return null;
  if (!isValidSessionStatus(status)) return null;
  if (typeof outcome !== 'string' || !isValidOutcome(outcome)) return null;
  if (schemaVersion !== 1) return null;

  return {
    id,
    ownerUid,
    title,
    status,
    outcome,
    createdAtMs: readTimestampMs(raw['createdAt']),
    updatedAtMs: readTimestampMs(raw['updatedAt']),
    completedAtMs: readTimestampMs(raw['completedAt']),
    schemaVersion: 1,
  };
}

export function parseIndividualProblem(
  id: string,
  raw: Record<string, unknown> | undefined,
): IndividualProblemRecord | null {
  if (!raw) return null;

  const title = raw['title'];
  const url = raw['url'];
  const status = raw['status'];
  const order = raw['order'];

  if (typeof title !== 'string' || !isValidProblemTitle(title)) return null;
  if (url !== undefined && (typeof url !== 'string' || !isValidProblemUrl(url))) {
    return null;
  }
  if (!isValidProblemStatus(status)) return null;
  if (typeof order !== 'number' || !isValidProblemOrder(order)) return null;

  return {
    id,
    title,
    url: typeof url === 'string' ? url : '',
    status,
    order,
    updatedAtMs: readTimestampMs(raw['updatedAt']),
  };
}
