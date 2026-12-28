import { describe, expect, it } from 'vitest';
import type { IndividualSessionRecord } from '../../src/features/practice/individualValidation';
import type { TeamSessionRecord } from '../../src/features/practice/teamValidation';
import {
  summarizeIndividualSessions,
  summarizeTeamSessions,
} from '../../src/features/pulse/pulseService';

describe('Pulse overview summarization', () => {
  it('summarizes only the expected owner individual sessions and caps recent list at 3', () => {
    const base: Omit<IndividualSessionRecord, 'id' | 'ownerUid' | 'status' | 'title'> = {
      outcome: '',
      createdAtMs: 1,
      updatedAtMs: 1,
      completedAtMs: null,
      schemaVersion: 1,
    };

    const records: IndividualSessionRecord[] = [
      { ...base, id: '1', ownerUid: 'u1', title: 'S1', status: 'planned' },
      { ...base, id: '2', ownerUid: 'u1', title: 'S2', status: 'active' },
      { ...base, id: '3', ownerUid: 'u1', title: 'S3', status: 'completed' },
      { ...base, id: '4', ownerUid: 'u1', title: 'S4', status: 'completed' },
      // Record belonging to another user must be filtered out defensively.
      { ...base, id: '5', ownerUid: 'u2', title: 'Other', status: 'active' },
    ];

    const summary = summarizeIndividualSessions(records, 'u1');
    expect(summary.total).toBe(4);
    expect(summary.planned).toBe(1);
    expect(summary.active).toBe(1);
    expect(summary.completed).toBe(2);
    expect(summary.recent.map((r) => r.id)).toEqual(['1', '2', '3']);
  });

  it('summarizes only the expected team sessions and caps recent list at 5', () => {
    const base: Omit<TeamSessionRecord, 'id' | 'teamId' | 'status' | 'title'> = {
      createdBy: 'u1',
      outcome: '',
      scheduledStartAtMs: null,
      startedAtMs: null,
      completedAtMs: null,
      createdAtMs: 1,
      updatedAtMs: 1,
      schemaVersion: 1,
    };

    const records: TeamSessionRecord[] = [
      { ...base, id: 't1', teamId: 'team-a', title: 'T1', status: 'scheduled' },
      { ...base, id: 't2', teamId: 'team-a', title: 'T2', status: 'active' },
      { ...base, id: 't3', teamId: 'team-a', title: 'T3', status: 'completed' },
      { ...base, id: 't4', teamId: 'team-a', title: 'T4', status: 'completed' },
      { ...base, id: 't5', teamId: 'team-a', title: 'T5', status: 'cancelled' },
      { ...base, id: 't6', teamId: 'team-a', title: 'T6', status: 'active' },
      { ...base, id: 't7', teamId: 'team-b', title: 'Other Team', status: 'active' },
    ];

    const summary = summarizeTeamSessions(records, 'team-a');
    expect(summary.total).toBe(6);
    expect(summary.scheduled).toBe(1);
    expect(summary.active).toBe(2);
    expect(summary.completed).toBe(2);
    expect(summary.recent.map((r) => r.id)).toEqual(['t1', 't2', 't3', 't4', 't5']);
  });

  it('handles empty session lists cleanly', () => {
    expect(summarizeIndividualSessions([], 'u1')).toEqual({
      total: 0,
      planned: 0,
      active: 0,
      completed: 0,
      recent: [],
    });
    expect(summarizeTeamSessions([], 'team-a')).toEqual({
      total: 0,
      scheduled: 0,
      active: 0,
      completed: 0,
      recent: [],
    });
  });
});
