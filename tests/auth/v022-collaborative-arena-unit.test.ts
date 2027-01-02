import { describe, expect, it } from 'vitest';
import {
  TEAM_MESSAGE_MAX,
  TEAM_MESSAGE_PROBLEM_ID_MAX,
  filterTeamSessionMessages,
  findDuplicateTeamProblem,
  isValidTeamMessageProblemId,
  isValidTeamProblemUrl,
  isValidTeamSessionMessageBody,
  normalizeTeamProblemUrl,
  parseTeamSessionMessage,
} from '../../src/features/practice/teamValidation';

describe('v0.2.2 Collaborative Arena validation & duplicate helpers', () => {
  it('normalizes equivalent problem URLs while keeping distinct problems distinct', () => {
    expect(
      normalizeTeamProblemUrl('https://www.Codeforces.com/problemset/problem/1000/A/#top'),
    ).toBe('codeforces.com/problemset/problem/1000/A');
    expect(
      normalizeTeamProblemUrl('http://codeforces.com/problemset/problem/1000/A/'),
    ).toBe('codeforces.com/problemset/problem/1000/A');

    // Distinct path case and query parameters remain distinct
    expect(
      normalizeTeamProblemUrl('https://example.com/Problem?id=1'),
    ).not.toBe(normalizeTeamProblemUrl('https://example.com/problem?id=1'));
    expect(
      normalizeTeamProblemUrl('https://example.com/problem?id=1'),
    ).not.toBe(normalizeTeamProblemUrl('https://example.com/problem?id=2'));

    // Empty / malformed / non-http(s) return null
    expect(normalizeTeamProblemUrl('')).toBeNull();
    expect(normalizeTeamProblemUrl('   ')).toBeNull();
    expect(normalizeTeamProblemUrl('not-a-url')).toBeNull();
    expect(normalizeTeamProblemUrl('javascript:alert(1)')).toBeNull();
  });

  it('detects duplicate URLs inside a session and respects excludeProblemId', () => {
    const existing = [
      { id: 'p1', title: 'Tree Diameter', url: 'https://cses.fi/problemset/task/1131/' },
      { id: 'p2', title: 'Weird Algorithm', url: 'https://cses.fi/problemset/task/1068' },
    ];
    expect(
      findDuplicateTeamProblem(existing, 'http://www.cses.fi/problemset/task/1131#s')?.id,
    ).toBe('p1');
    expect(
      findDuplicateTeamProblem(existing, 'https://cses.fi/problemset/task/1131', 'p1'),
    ).toBeNull();
    expect(
      findDuplicateTeamProblem(existing, 'https://cses.fi/problemset/task/9999'),
    ).toBeNull();
    expect(findDuplicateTeamProblem(existing, '')).toBeNull();
  });

  it('validates and parses team session discussion messages safely', () => {
    expect(isValidTeamSessionMessageBody('')).toBe(false);
    expect(isValidTeamSessionMessageBody('   \n  ')).toBe(false);
    expect(isValidTeamSessionMessageBody('a'.repeat(TEAM_MESSAGE_MAX + 1))).toBe(false);
    expect(isValidTeamSessionMessageBody('Check integer overflow on line 12.')).toBe(true);
    expect(isValidTeamSessionMessageBody('a'.repeat(TEAM_MESSAGE_MAX))).toBe(true);

    expect(
      parseTeamSessionMessage('m1', 't1', 's1', {
        teamId: 't1',
        sessionId: 's1',
        authorUid: 'u1',
        body: 'Great problem!',
        createdAt: { toMillis: () => 1700000000000 },
        schemaVersion: 1,
      }),
    ).toEqual({
      id: 'm1',
      teamId: 't1',
      sessionId: 's1',
      authorUid: 'u1',
      body: 'Great problem!',
      createdAtMs: 1700000000000,
      schemaVersion: 1,
    });

    // Rejects mismatched team/session and blank body
    expect(
      parseTeamSessionMessage('m2', 't1', 's1', {
        teamId: 'other-team',
        sessionId: 's1',
        authorUid: 'u1',
        body: 'Hello',
        schemaVersion: 1,
      }),
    ).toBeNull();
    expect(
      parseTeamSessionMessage('m3', 't1', 's1', {
        teamId: 't1',
        sessionId: 's1',
        authorUid: 'u1',
        body: '   ',
        schemaVersion: 1,
      }),
    ).toBeNull();
  });

  it('validates problem URLs using standard URL parser', () => {
    expect(isValidTeamProblemUrl('')).toBe(true);
    expect(isValidTeamProblemUrl('https://cses.fi/problemset/task/1068')).toBe(true);
    expect(isValidTeamProblemUrl('http://codeforces.com/problemset/problem/1/A')).toBe(true);

    expect(isValidTeamProblemUrl('https://')).toBe(false);
    expect(isValidTeamProblemUrl('http://')).toBe(false);
    expect(isValidTeamProblemUrl('ftp://example.com/file')).toBe(false);
    expect(isValidTeamProblemUrl('javascript:alert(1)')).toBe(false);
    expect(isValidTeamProblemUrl('not a url')).toBe(false);
    expect(isValidTeamProblemUrl(`https://example.com/${'a'.repeat(500)}`)).toBe(false);
  });

  it('validates optional problemId and filters session-wide vs problem-specific messages', () => {
    expect(isValidTeamMessageProblemId('prob-1')).toBe(true);
    expect(isValidTeamMessageProblemId('a'.repeat(TEAM_MESSAGE_PROBLEM_ID_MAX))).toBe(true);
    expect(isValidTeamMessageProblemId('')).toBe(false);
    expect(isValidTeamMessageProblemId('   ')).toBe(false);
    expect(isValidTeamMessageProblemId('bad/id')).toBe(false);
    expect(isValidTeamMessageProblemId('a'.repeat(TEAM_MESSAGE_PROBLEM_ID_MAX + 1))).toBe(false);
    expect(isValidTeamMessageProblemId(123)).toBe(false);

    // Parses valid problem-specific message
    expect(
      parseTeamSessionMessage('m-prob', 't1', 's1', {
        teamId: 't1',
        sessionId: 's1',
        authorUid: 'u1',
        body: 'Try prefix sums here.',
        problemId: 'prob-1',
        createdAt: { toMillis: () => 1700000000001 },
        schemaVersion: 1,
      }),
    ).toEqual({
      id: 'm-prob',
      teamId: 't1',
      sessionId: 's1',
      authorUid: 'u1',
      body: 'Try prefix sums here.',
      problemId: 'prob-1',
      createdAtMs: 1700000000001,
      schemaVersion: 1,
    });

    // Rejects invalid problemId on parse
    expect(
      parseTeamSessionMessage('m-bad', 't1', 's1', {
        teamId: 't1',
        sessionId: 's1',
        authorUid: 'u1',
        body: 'Bad ref',
        problemId: '   ',
        schemaVersion: 1,
      }),
    ).toBeNull();

    const list = [
      { id: 'm1', teamId: 't1', sessionId: 's1', authorUid: 'u1', body: 'General', createdAtMs: 1, schemaVersion: 1 as const },
      { id: 'm2', teamId: 't1', sessionId: 's1', authorUid: 'u2', body: 'P1 note', problemId: 'p1', createdAtMs: 2, schemaVersion: 1 as const },
      { id: 'm3', teamId: 't1', sessionId: 's1', authorUid: 'u1', body: 'Deleted P note', problemId: 'p-old', createdAtMs: 3, schemaVersion: 1 as const },
    ];
    expect(filterTeamSessionMessages(list, 'all').map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
    expect(filterTeamSessionMessages(list, 'session').map((m) => m.id)).toEqual(['m1']);
    expect(filterTeamSessionMessages(list, 'p1').map((m) => m.id)).toEqual(['m2']);
    expect(filterTeamSessionMessages(list, 'p-old').map((m) => m.id)).toEqual(['m3']);
    expect(filterTeamSessionMessages(list, 'missing').map((m) => m.id)).toEqual([]);
  });
});
