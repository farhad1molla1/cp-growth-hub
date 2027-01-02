import { describe, expect, it } from 'vitest';
import {
  formatRouteHash,
  parseRouteFromHash,
} from '../../src/app/routePersistence';
import {
  DISPLAY_NAME_MAX,
  validateDisplayName,
} from '../../src/features/account/profileService';
import {
  AUDIT_ACTION_LABELS,
  parseAuditLogRecord,
} from '../../src/features/admin/auditLogsService';

describe('v0.2.1 Polish & Hygiene helpers', () => {
  it('parses and formats URL hash routes safely without touching query params', () => {
    expect(parseRouteFromHash('')).toBe('pulse');
    expect(parseRouteFromHash('#/academia')).toBe('academia');
    expect(parseRouteFromHash('#arena')).toBe('arena');
    expect(parseRouteFromHash('#/ADMIN')).toBe('admin');
    expect(parseRouteFromHash('#/account')).toBe('account');
    expect(parseRouteFromHash('#/unknown-route')).toBe('pulse');
    expect(formatRouteHash('academia')).toBe('#/academia');
  });

  it('validates user displayName bounds matching firestore.rules', () => {
    expect(validateDisplayName('')).not.toBeNull();
    expect(validateDisplayName('   ')).not.toBeNull();
    expect(validateDisplayName('a'.repeat(DISPLAY_NAME_MAX + 1))).not.toBeNull();
    expect(validateDisplayName('Ada Lovelace')).toBeNull();
    expect(validateDisplayName('a'.repeat(DISPLAY_NAME_MAX))).toBeNull();
  });

  it('parses valid audit log records and rejects malformed or unknown actions', () => {
    const valid = parseAuditLogRecord('log-1', {
      teamId: 'team-1',
      actorUid: 'admin-1',
      action: 'member_removed',
      targetType: 'member',
      targetId: 'member-2',
      createdAt: { toMillis: () => 1700000000000 },
    });
    expect(valid).toEqual({
      id: 'log-1',
      teamId: 'team-1',
      actorUid: 'admin-1',
      action: 'member_removed',
      targetType: 'member',
      targetId: 'member-2',
      createdAtMs: 1700000000000,
    });
    expect(AUDIT_ACTION_LABELS['member_removed']).toBe('Member removed');

    expect(
      parseAuditLogRecord('log-2', {
        teamId: 'team-1',
        actorUid: 'admin-1',
        action: 'unknown_action',
        targetType: 'member',
        targetId: 'member-2',
      }),
    ).toBeNull();
    expect(parseAuditLogRecord('log-3', undefined)).toBeNull();
  });
});
