import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import {
  isValidParticipantStatus,
  isValidTeamOutcome,
  isValidTeamProblemOrder,
  isValidTeamProblemTitle,
  isValidTeamProblemUrl,
  isValidTeamSessionStatus,
  isValidTeamSessionTitle,
  parseTeamParticipant,
  parseTeamProblem,
  parseTeamSession,
} from '../../src/features/practice/teamValidation';

describe('Team Practice validation', () => {
  it('validates team session title, status, and outcome', () => {
    expect(isValidTeamSessionTitle('Weekly Team Drill')).toBe(true);
    expect(isValidTeamSessionTitle('   ')).toBe(false);
    expect(isValidTeamSessionTitle('x'.repeat(121))).toBe(false);

    expect(isValidTeamSessionStatus('scheduled')).toBe(true);
    expect(isValidTeamSessionStatus('active')).toBe(true);
    expect(isValidTeamSessionStatus('completed')).toBe(true);
    expect(isValidTeamSessionStatus('cancelled')).toBe(true);
    expect(isValidTeamSessionStatus('archived')).toBe(false);

    expect(isValidTeamOutcome('')).toBe(true);
    expect(isValidTeamOutcome('o'.repeat(500))).toBe(true);
    expect(isValidTeamOutcome('o'.repeat(501))).toBe(false);
  });

  it('validates shared problem fields and URL scheme safety', () => {
    expect(isValidTeamProblemTitle('Tree Diameter')).toBe(true);
    expect(isValidTeamProblemTitle('')).toBe(false);
    expect(isValidTeamProblemTitle('p'.repeat(161))).toBe(false);

    expect(isValidTeamProblemUrl('')).toBe(true);
    expect(isValidTeamProblemUrl('https://example.test/prob')).toBe(true);
    expect(isValidTeamProblemUrl('javascript:alert(1)')).toBe(false);

    expect(isValidTeamProblemOrder(0)).toBe(true);
    expect(isValidTeamProblemOrder(-1)).toBe(false);
    expect(isValidTeamProblemOrder(2.2)).toBe(false);
  });

  it('validates participant statuses and rejects mismatched IDs', () => {
    expect(isValidParticipantStatus('joined')).toBe(true);
    expect(isValidParticipantStatus('solving')).toBe(true);
    expect(isValidParticipantStatus('solved')).toBe(true);
    expect(isValidParticipantStatus('stuck')).toBe(true);
    expect(isValidParticipantStatus('left')).toBe(true);
    expect(isValidParticipantStatus('admin')).toBe(false);

    const now = Timestamp.now();
    expect(
      parseTeamParticipant('u1', { uid: 'u1', status: 'solving', joinedAt: now, updatedAt: now })?.status,
    ).toBe('solving');
    expect(
      parseTeamParticipant('u1', { uid: 'u2', status: 'solving', joinedAt: now, updatedAt: now }),
    ).toBeNull();

    expect(
      parseTeamSession('s1', 'team-a', {
        teamId: 'team-b',
        createdBy: 'u1',
        title: 'Wrong Team',
        status: 'active',
        outcome: '',
        scheduledStartAt: null,
        startedAt: null,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      }),
    ).toBeNull();

    expect(
      parseTeamProblem('p1', {
        title: 'Valid',
        url: '',
        order: 0,
        addedBy: 'u1',
        createdAt: now,
        updatedAt: now,
      })?.addedBy,
    ).toBe('u1');
    expect(
      parseTeamProblem('p1', {
        title: 'Bad URL',
        url: 'data:text/html,x',
        order: 0,
        addedBy: 'u1',
        createdAt: now,
        updatedAt: now,
      }),
    ).toBeNull();
  });
});
