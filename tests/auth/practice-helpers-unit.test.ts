import { describe, expect, it } from 'vitest';
import type {
  IndividualProblemRecord,
  IndividualSessionRecord,
} from '../../src/features/practice/individualValidation';
import {
  countSolvedProblems,
  extractProblemHostname,
  filterIndividualSessions,
  filterTeamSessions,
  summarizeParticipantStatuses,
} from '../../src/features/practice/practiceHelpers';
import type {
  TeamParticipantRecord,
  TeamSessionRecord,
} from '../../src/features/practice/teamValidation';

describe('practiceHelpers', () => {
  describe('extractProblemHostname', () => {
    it('extracts normalized hostnames for valid http/https URLs', () => {
      expect(extractProblemHostname('https://www.codeforces.com/problemset/problem/1/A')).toBe('codeforces.com');
      expect(extractProblemHostname('https://leetcode.com/problems/two-sum/')).toBe('leetcode.com');
      expect(extractProblemHostname('http://cses.fi/problemset/task/1068')).toBe('cses.fi');
    });

    it('rejects empty, malformed, and unsafe schemes', () => {
      expect(extractProblemHostname('')).toBeNull();
      expect(extractProblemHostname('not-a-url')).toBeNull();
      expect(extractProblemHostname('javascript:alert(1)')).toBeNull();
    });
  });

  describe('filterIndividualSessions', () => {
    const sessions: IndividualSessionRecord[] = [
      { id: '1', ownerUid: 'u1', title: 'Graphs BFS', status: 'active', outcome: '', createdAtMs: 1, updatedAtMs: 1, completedAtMs: null, schemaVersion: 1 },
      { id: '2', ownerUid: 'u1', title: 'DP Trees', status: 'planned', outcome: '', createdAtMs: 2, updatedAtMs: 2, completedAtMs: null, schemaVersion: 1 },
      { id: '3', ownerUid: 'u1', title: 'Binary Search', status: 'completed', outcome: '', createdAtMs: 3, updatedAtMs: 3, completedAtMs: 3, schemaVersion: 1 },
      { id: '4', ownerUid: 'u1', title: 'Old Drill', status: 'archived', outcome: '', createdAtMs: 4, updatedAtMs: 4, completedAtMs: null, schemaVersion: 1 },
    ];

    it('filters by status and case-insensitive title search', () => {
      expect(filterIndividualSessions(sessions, 'all', '').map((s) => s.id)).toEqual(['1', '2', '3', '4']);
      expect(filterIndividualSessions(sessions, 'active', '').map((s) => s.id)).toEqual(['1']);
      expect(filterIndividualSessions(sessions, 'all', 'dp').map((s) => s.id)).toEqual(['2']);
      expect(filterIndividualSessions(sessions, 'completed', 'graphs')).toEqual([]);
    });
  });

  describe('filterTeamSessions', () => {
    const sessions: TeamSessionRecord[] = [
      { id: 't1', teamId: 'tm', createdBy: 'u1', title: 'Weekly Trees', status: 'scheduled', outcome: '', scheduledStartAtMs: null, startedAtMs: null, completedAtMs: null, createdAtMs: 1, updatedAtMs: 1, schemaVersion: 1 },
      { id: 't2', teamId: 'tm', createdBy: 'u2', title: 'Graph Contest Prep', status: 'active', outcome: '', scheduledStartAtMs: null, startedAtMs: null, completedAtMs: null, createdAtMs: 2, updatedAtMs: 2, schemaVersion: 1 },
      { id: 't3', teamId: 'tm', createdBy: 'u1', title: 'Greedy Review', status: 'completed', outcome: '', scheduledStartAtMs: null, startedAtMs: null, completedAtMs: 3, createdAtMs: 3, updatedAtMs: 3, schemaVersion: 1 },
    ];

    it('filters team sessions by status and search query', () => {
      expect(filterTeamSessions(sessions, 'all', 'trees').map((s) => s.id)).toEqual(['t1']);
      expect(filterTeamSessions(sessions, 'active', '').map((s) => s.id)).toEqual(['t2']);
      expect(filterTeamSessions(sessions, 'completed', 'greedy').map((s) => s.id)).toEqual(['t3']);
      expect(filterTeamSessions(sessions, 'scheduled', 'nope')).toEqual([]);
    });
  });

  describe('countSolvedProblems', () => {
    it('counts only solved status against total loaded problems', () => {
      const problems: IndividualProblemRecord[] = [
        { id: 'p1', title: 'A', url: '', status: 'solved', order: 0, updatedAtMs: null },
        { id: 'p2', title: 'B', url: '', status: 'attempting', order: 1, updatedAtMs: null },
        { id: 'p3', title: 'C', url: '', status: 'solved', order: 2, updatedAtMs: null },
        { id: 'p4', title: 'D', url: '', status: 'skipped', order: 3, updatedAtMs: null },
        { id: 'p5', title: 'E', url: '', status: 'todo', order: 4, updatedAtMs: null },
      ];
      expect(countSolvedProblems(problems)).toEqual({ solved: 2, total: 5 });
      expect(countSolvedProblems([])).toEqual({ solved: 0, total: 0 });
    });
  });

  describe('summarizeParticipantStatuses', () => {
    it('aggregates non-zero statuses in stable readable order', () => {
      const participants: TeamParticipantRecord[] = [
        { uid: 'u1', status: 'solving', joinedAtMs: null, updatedAtMs: null },
        { uid: 'u2', status: 'solved', joinedAtMs: null, updatedAtMs: null },
        { uid: 'u3', status: 'solving', joinedAtMs: null, updatedAtMs: null },
        { uid: 'u4', status: 'stuck', joinedAtMs: null, updatedAtMs: null },
        { uid: 'u5', status: 'left', joinedAtMs: null, updatedAtMs: null },
      ];
      expect(summarizeParticipantStatuses(participants)).toEqual([
        { status: 'solving', count: 2 },
        { status: 'solved', count: 1 },
        { status: 'stuck', count: 1 },
        { status: 'left', count: 1 },
      ]);
      expect(summarizeParticipantStatuses([])).toEqual([]);
    });
  });
});
