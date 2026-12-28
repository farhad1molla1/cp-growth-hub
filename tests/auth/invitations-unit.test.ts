import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import {
  generateInviteId,
  getDisplayInvitationStatus,
  isValidEmail,
  isValidExpiryDays,
  isValidInviteId,
  normalizeEmail,
  parseInvitationRecord,
} from '../../src/features/invitations/validation';

describe('Invitation validation helpers', () => {
  it('normalizes and validates email addresses', () => {
    expect(normalizeEmail('  Alice@Example.TEST  ')).toBe('alice@example.test');
    expect(isValidEmail('alice@example.test')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('a@b')).toBe(false);
  });

  it('validates expiry day bounds (1..30)', () => {
    expect(isValidExpiryDays(1)).toBe(true);
    expect(isValidExpiryDays(7)).toBe(true);
    expect(isValidExpiryDays(30)).toBe(true);
    expect(isValidExpiryDays(0)).toBe(false);
    expect(isValidExpiryDays(-1)).toBe(false);
    expect(isValidExpiryDays(31)).toBe(false);
    expect(isValidExpiryDays(7.5)).toBe(false);
  });

  it('validates opaque invite IDs safely', () => {
    const generated = generateInviteId();
    expect(generated.length).toBeGreaterThanOrEqual(24);
    expect(/^[A-Za-z0-9_-]+$/.test(generated)).toBe(true);
    expect(isValidInviteId(generated)).toBe(true);
    expect(isValidInviteId('')).toBe(false);
    expect(isValidInviteId('a/b')).toBe(false);
    expect(isValidInviteId('has space')).toBe(false);
    expect(isValidInviteId('x'.repeat(129))).toBe(false);
  });

  it('generates distinct random invite IDs', () => {
    const ids = new Set(Array.from({ length: 20 }, () => generateInviteId()));
    expect(ids.size).toBe(20);
  });

  it('computes display status including expired pending invites', () => {
    const now = 1_700_000_000_000;
    expect(
      getDisplayInvitationStatus({ status: 'pending', expiresAtMs: now + 1000 }, now),
    ).toBe('pending');
    expect(
      getDisplayInvitationStatus({ status: 'pending', expiresAtMs: now - 1000 }, now),
    ).toBe('expired');
    expect(
      getDisplayInvitationStatus({ status: 'used', expiresAtMs: now - 1000 }, now),
    ).toBe('used');
    expect(
      getDisplayInvitationStatus({ status: 'revoked', expiresAtMs: now + 1000 }, now),
    ).toBe('revoked');
  });

  it('rejects malformed or non-member invitation records', () => {
    const validRaw = {
      teamId: 'team-alpha',
      emailNormalized: 'invitee@example.test',
      role: 'member',
      status: 'pending',
      expiresAt: Timestamp.fromMillis(Date.now() + 86_400_000),
      createdBy: 'admin-1',
      createdAt: Timestamp.fromMillis(Date.now()),
      usedBy: null,
      usedAt: null,
      revokedBy: null,
      revokedAt: null,
      schemaVersion: 1,
    };

    const parsed = parseInvitationRecord('inv-123', validRaw);
    expect(parsed).not.toBeNull();
    expect(parsed?.role).toBe('member');

    expect(parseInvitationRecord('inv-123', { ...validRaw, role: 'admin' })).toBeNull();
    expect(parseInvitationRecord('inv-123', { ...validRaw, status: 'unknown' })).toBeNull();
    expect(parseInvitationRecord('inv-123', { ...validRaw, schemaVersion: 2 })).toBeNull();
    expect(parseInvitationRecord('inv-123', { ...validRaw, teamId: '' })).toBeNull();
    expect(parseInvitationRecord('inv-123', undefined)).toBeNull();
  });
});
