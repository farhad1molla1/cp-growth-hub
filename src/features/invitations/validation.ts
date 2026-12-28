export type InvitationStatus = 'pending' | 'used' | 'revoked';

export interface InvitationRecord {
  id: string;
  teamId: string;
  emailNormalized: string;
  role: 'member';
  status: InvitationStatus;
  expiresAtMs: number;
  createdBy: string;
  createdAtMs: number | null;
  usedBy: string | null;
  usedAtMs: number | null;
  revokedBy: string | null;
  revokedAtMs: number | null;
  schemaVersion: 1;
}

export type DisplayInvitationStatus = 'pending' | 'expired' | 'used' | 'revoked';

const EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const MIN_EXPIRY_DAYS = 1;
const MAX_EXPIRY_DAYS = 30;
export const DEFAULT_EXPIRY_DAYS = 7;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return (
    normalized.length >= 3 &&
    normalized.length <= 254 &&
    EMAIL_PATTERN.test(normalized)
  );
}

export function isValidExpiryDays(days: number): boolean {
  return (
    Number.isInteger(days) && days >= MIN_EXPIRY_DAYS && days <= MAX_EXPIRY_DAYS
  );
}

export function isValidInviteId(inviteId: string): boolean {
  const trimmed = inviteId.trim();
  return (
    trimmed.length >= 1 &&
    trimmed.length <= 128 &&
    !trimmed.includes('/') &&
    !trimmed.includes(' ')
  );
}

/**
 * Generates a cryptographically random opaque URL-safe invitation ID
 * (32 chars >= 24 chars required by H5 §3.1).
 */
export function generateInviteId(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function getDisplayInvitationStatus(
  invitation: Pick<InvitationRecord, 'status' | 'expiresAtMs'>,
  nowMs: number = Date.now(),
): DisplayInvitationStatus {
  if (invitation.status === 'pending' && invitation.expiresAtMs <= nowMs) {
    return 'expired';
  }
  return invitation.status;
}

export function readTimestampMs(value: unknown): number | null {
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

export function parseInvitationRecord(
  id: string,
  raw: Record<string, unknown> | undefined,
): InvitationRecord | null {
  if (!raw) return null;

  const teamId = raw['teamId'];
  const emailNormalized = raw['emailNormalized'];
  const role = raw['role'];
  const status = raw['status'];
  const expiresAtMs = readTimestampMs(raw['expiresAt']);
  const createdBy = raw['createdBy'];
  const schemaVersion = raw['schemaVersion'];

  if (typeof teamId !== 'string' || teamId.trim().length === 0) return null;
  if (typeof emailNormalized !== 'string' || !isValidEmail(emailNormalized)) {
    return null;
  }
  if (role !== 'member') return null;
  if (status !== 'pending' && status !== 'used' && status !== 'revoked') {
    return null;
  }
  if (expiresAtMs === null) return null;
  if (typeof createdBy !== 'string' || createdBy.trim().length === 0) {
    return null;
  }
  if (schemaVersion !== 1) return null;

  const usedBy = raw['usedBy'];
  const revokedBy = raw['revokedBy'];

  return {
    id,
    teamId,
    emailNormalized,
    role,
    status,
    expiresAtMs,
    createdBy,
    createdAtMs: readTimestampMs(raw['createdAt']),
    usedBy: typeof usedBy === 'string' ? usedBy : null,
    usedAtMs: readTimestampMs(raw['usedAt']),
    revokedBy: typeof revokedBy === 'string' ? revokedBy : null,
    revokedAtMs: readTimestampMs(raw['revokedAt']),
    schemaVersion: 1,
  };
}
