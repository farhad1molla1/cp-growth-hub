import { describe, expect, it } from 'vitest';
import {
  parseTeamMemberRecord,
  resolveMemberDisplayLabel,
  sortTeamMembers,
  truncateUid,
  validateRemoveTeamMemberTarget,
  type TeamMemberRecord,
} from '../../src/features/admin/membersService';

function fakeTimestamp(ms: number) {
  return { toMillis: () => ms };
}

function makeMember(overrides: Partial<TeamMemberRecord> = {}): TeamMemberRecord {
  return {
    uid: 'member-1',
    teamId: 'team-alpha',
    role: 'member',
    status: 'active',
    joinedAtMs: 1_000,
    updatedAtMs: 1_000,
    invitationId: 'inv-1',
    shareDisplayName: false,
    sharedDisplayName: null,
    schemaVersion: 1,
    ...overrides,
  };
}

describe('Team members service helpers', () => {
  it('parses valid membership records with and without optional invitationId', () => {
    const withInvite = parseTeamMemberRecord('u1', {
      uid: 'u1',
      teamId: 'team-alpha',
      role: 'member',
      status: 'active',
      joinedAt: fakeTimestamp(1000),
      updatedAt: fakeTimestamp(2000),
      invitationId: 'inv-abc',
      schemaVersion: 1,
    });
    expect(withInvite).toEqual({
      uid: 'u1',
      teamId: 'team-alpha',
      role: 'member',
      status: 'active',
      joinedAtMs: 1000,
      updatedAtMs: 2000,
      invitationId: 'inv-abc',
      shareDisplayName: false,
      sharedDisplayName: null,
      schemaVersion: 1,
    });

    const withConsent = parseTeamMemberRecord('u2', {
      uid: 'u2',
      teamId: 'team-alpha',
      role: 'member',
      status: 'active',
      joinedAt: fakeTimestamp(1000),
      updatedAt: fakeTimestamp(2000),
      shareDisplayName: true,
      sharedDisplayName: 'Ada Lovelace',
      schemaVersion: 1,
    });
    expect(withConsent?.shareDisplayName).toBe(true);
    expect(withConsent?.sharedDisplayName).toBe('Ada Lovelace');

    // Never surfaces stale sharedDisplayName when consent is false
    const consentOff = parseTeamMemberRecord('u3', {
      uid: 'u3',
      teamId: 'team-alpha',
      role: 'member',
      status: 'active',
      joinedAt: fakeTimestamp(1000),
      updatedAt: fakeTimestamp(2000),
      shareDisplayName: false,
      sharedDisplayName: 'ShouldBeIgnored',
      schemaVersion: 1,
    });
    expect(consentOff?.shareDisplayName).toBe(false);
    expect(consentOff?.sharedDisplayName).toBeNull();

    const bootstrapAdmin = parseTeamMemberRecord('admin-1', {
      uid: 'admin-1',
      teamId: 'team-alpha',
      role: 'admin',
      status: 'active',
      joinedAt: fakeTimestamp(500),
      updatedAt: fakeTimestamp(500),
      schemaVersion: 1,
    });
    expect(bootstrapAdmin?.invitationId).toBeNull();
  });

  it('rejects malformed or mismatched membership records', () => {
    expect(parseTeamMemberRecord('u1', undefined)).toBeNull();
    expect(
      parseTeamMemberRecord('u1', {
        uid: 'other',
        teamId: 'team-alpha',
        role: 'member',
        status: 'active',
        schemaVersion: 1,
      }),
    ).toBeNull();
    expect(
      parseTeamMemberRecord('u1', {
        uid: 'u1',
        teamId: '   ',
        role: 'member',
        status: 'active',
        schemaVersion: 1,
      }),
    ).toBeNull();
    expect(
      parseTeamMemberRecord('u1', {
        uid: 'u1',
        teamId: 'team-alpha',
        role: 'superadmin',
        status: 'active',
        schemaVersion: 1,
      }),
    ).toBeNull();
    expect(
      parseTeamMemberRecord('u1', {
        uid: 'u1',
        teamId: 'team-alpha',
        role: 'member',
        status: 'pending',
        schemaVersion: 1,
      }),
    ).toBeNull();
    expect(
      parseTeamMemberRecord('u1', {
        uid: 'u1',
        teamId: 'team-alpha',
        role: 'member',
        status: 'active',
        schemaVersion: 2,
      }),
    ).toBeNull();
  });

  it('sorts active before removed, admin before member, then joinedAt and uid', () => {
    const sorted = sortTeamMembers([
      makeMember({ uid: 'rem-1', status: 'removed', role: 'member', joinedAtMs: 100 }),
      makeMember({ uid: 'mem-b', status: 'active', role: 'member', joinedAtMs: 300 }),
      makeMember({ uid: 'adm-1', status: 'active', role: 'admin', joinedAtMs: 500 }),
      makeMember({ uid: 'mem-a', status: 'active', role: 'member', joinedAtMs: 200 }),
      makeMember({ uid: 'mem-null', status: 'active', role: 'member', joinedAtMs: null }),
    ]);

    expect(sorted.map((m) => m.uid)).toEqual([
      'adm-1',
      'mem-a',
      'mem-b',
      'mem-null',
      'rem-1',
    ]);
  });

  it('resolves display labels from consented shared name or neutral fallback (never exposing private emails)', () => {
    const invitations = [
      { id: 'inv-1', emailNormalized: 'invited@example.com' },
    ];
    const currentAdmin = { uid: 'admin-uid', email: 'admin@example.com' };

    expect(
      resolveMemberDisplayLabel(
        {
          uid: 'admin-uid',
          invitationId: null,
          shareDisplayName: true,
          sharedDisplayName: 'Team Admin',
        },
        currentAdmin,
        invitations,
      ),
    ).toEqual({
      primary: 'Team Admin',
      isCurrentUser: true,
      isUidFallback: false,
      fullUid: 'admin-uid',
    });

    expect(
      resolveMemberDisplayLabel(
        {
          uid: 'admin-uid',
          invitationId: null,
          shareDisplayName: false,
          sharedDisplayName: null,
        },
        currentAdmin,
        invitations,
      ),
    ).toEqual({
      primary: 'You (name not shared)',
      isCurrentUser: true,
      isUidFallback: true,
      fullUid: 'admin-uid',
    });

    // Does NOT expose another member's email even if invitation matches
    expect(
      resolveMemberDisplayLabel(
        {
          uid: 'u-1',
          invitationId: 'inv-1',
          shareDisplayName: false,
          sharedDisplayName: null,
        },
        currentAdmin,
        invitations,
      ),
    ).toEqual({
      primary: `Member · ${truncateUid('u-1')}`,
      isCurrentUser: false,
      isUidFallback: true,
      fullUid: 'u-1',
    });

    const longUid = 'abcdefghijklmnopqrstuvwxyz123456';
    expect(
      resolveMemberDisplayLabel(
        {
          uid: longUid,
          invitationId: 'missing-inv',
          shareDisplayName: false,
          sharedDisplayName: null,
        },
        currentAdmin,
        invitations,
      ),
    ).toEqual({
      primary: `Member · ${truncateUid(longUid)}`,
      isCurrentUser: false,
      isUidFallback: true,
      fullUid: longUid,
    });
  });

  it('rejects empty, self, missing, cross-team, admin, and already-removed removal targets', () => {
    const base = { teamId: 'team-alpha', adminUid: 'admin-1', targetUid: 'member-1' };

    expect(() =>
      validateRemoveTeamMemberTarget({ ...base, targetUid: '   ' }, makeMember()),
    ).toThrow(/valid member/i);

    expect(() =>
      validateRemoveTeamMemberTarget(
        { ...base, targetUid: 'admin-1' },
        makeMember({ uid: 'admin-1', role: 'admin' }),
      ),
    ).toThrow(/own account/i);

    expect(() => validateRemoveTeamMemberTarget(base, null)).toThrow(/not found/i);

    expect(() =>
      validateRemoveTeamMemberTarget(
        base,
        makeMember({ teamId: 'other-team' }),
      ),
    ).toThrow(/not found/i);

    expect(() =>
      validateRemoveTeamMemberTarget(base, makeMember({ role: 'admin' })),
    ).toThrow(/another Admin/i);

    expect(() =>
      validateRemoveTeamMemberTarget(base, makeMember({ status: 'removed' })),
    ).toThrow(/already been removed/i);

    expect(() =>
      validateRemoveTeamMemberTarget(base, makeMember()),
    ).not.toThrow();
  });
});
