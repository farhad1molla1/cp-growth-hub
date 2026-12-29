import { describe, expect, it } from 'vitest';
import {
  parseChallenge,
  parseChallengeCounts,
  parseChallengeParticipant,
  parseChallengeSolution,
} from '../../src/features/challenges/challengeService';

describe('Team Challenge service mapping (M3-A unit)', () => {
  const baseRaw = {
    teamId: 'team-alpha',
    createdBy: 'uid-1',
    title: 'Segment Tree Practice',
    url: 'https://cses.fi/problemset/task/1648',
    platform: 'cses',
    note: 'Classic range sum query problem.',
    difficulty: '1500',
    status: 'active',
    outcome: '',
    createdAt: { toMillis: () => 1700000000000 },
    updatedAt: { toMillis: () => 1700000001000 },
    endedAt: null,
    schemaVersion: 1,
  };

  it('maps a valid Firestore document into a plain ChallengeRecord', () => {
    const parsed = parseChallenge('chal-1', 'team-alpha', baseRaw);
    expect(parsed).toEqual({
      id: 'chal-1',
      teamId: 'team-alpha',
      createdBy: 'uid-1',
      title: 'Segment Tree Practice',
      url: 'https://cses.fi/problemset/task/1648',
      platform: 'cses',
      note: 'Classic range sum query problem.',
      difficulty: '1500',
      description: '',
      inputSpec: '',
      outputSpec: '',
      constraints: '',
      sampleInput: '',
      sampleOutput: '',
      status: 'active',
      outcome: '',
      createdAtMs: 1700000000000,
      updatedAtMs: 1700000001000,
      endedAtMs: null,
      schemaVersion: 1,
    });
  });

  it('normalizes omitted optional url and difficulty to empty strings', () => {
    const raw = { ...baseRaw } as Record<string, unknown>;
    delete raw['url'];
    delete raw['difficulty'];
    const parsed = parseChallenge('chal-2', 'team-alpha', raw);
    expect(parsed?.url).toBe('');
    expect(parsed?.difficulty).toBe('');
  });

  it('rejects mismatched teamId, invalid enums, invalid fields, and bad schemaVersion', () => {
    expect(parseChallenge('c1', 'team-beta', baseRaw)).toBeNull();
    expect(parseChallenge('c1', 'team-alpha', undefined)).toBeNull();
    expect(parseChallenge('c1', 'team-alpha', { ...baseRaw, platform: 'bad' })).toBeNull();
    expect(parseChallenge('c1', 'team-alpha', { ...baseRaw, status: 'bad' })).toBeNull();
    expect(parseChallenge('c1', 'team-alpha', { ...baseRaw, title: '   ' })).toBeNull();
    expect(parseChallenge('c1', 'team-alpha', { ...baseRaw, note: '' })).toBeNull();
    expect(parseChallenge('c1', 'team-alpha', { ...baseRaw, schemaVersion: 2 })).toBeNull();
  });

  it('parses valid participant docs and rejects invalid UID, status, or timestamps', () => {
    const valid = {
      uid: 'uid-1',
      status: 'trying',
      joinedAt: { toMillis: () => 1700000000000 },
      updatedAt: { toMillis: () => 1700000001000 },
    };
    expect(parseChallengeParticipant('uid-1', valid)).toEqual({
      uid: 'uid-1',
      status: 'trying',
      joinedAtMs: 1700000000000,
      updatedAtMs: 1700000001000,
    });
    expect(parseChallengeParticipant('uid-2', valid)).toBeNull();
    expect(parseChallengeParticipant('uid-1', { ...valid, status: 'done' })).toBeNull();
    expect(parseChallengeParticipant('uid-1', { ...valid, joinedAt: null })).toBeNull();
    expect(parseChallengeParticipant('uid-1', { ...valid, updatedAt: 'bad' })).toBeNull();
    expect(parseChallengeParticipant('uid-1', undefined)).toBeNull();
  });

  it('parses valid counts docs and rejects missing, negative, fractional, or bad updatedAt', () => {
    const valid = {
      interestedCount: 1,
      tryingCount: 2,
      solvedCount: 3,
      updatedAt: { toMillis: () => 1700000002000 },
    };
    expect(parseChallengeCounts(valid)).toEqual({
      interestedCount: 1,
      tryingCount: 2,
      solvedCount: 3,
      updatedAtMs: 1700000002000,
    });
    expect(parseChallengeCounts({ interestedCount: 0, updatedAt: valid.updatedAt })).toBeNull();
    expect(parseChallengeCounts({ ...valid, interestedCount: -1 })).toBeNull();
    expect(parseChallengeCounts({ ...valid, tryingCount: 1.5 })).toBeNull();
    expect(parseChallengeCounts({ ...valid, updatedAt: null })).toBeNull();
    expect(parseChallengeCounts(undefined)).toBeNull();
  });

  it('parses valid solution docs and rejects UID mismatch, blank code, bad language/visibility', () => {
    const valid = {
      uid: 'uid-1',
      authorDisplayName: 'Member One',
      language: 'cpp',
      code: 'int main() { return 0; }',
      note: 'O(n) solution.',
      visibility: 'private',
      createdAt: { toMillis: () => 1700000000000 },
      updatedAt: { toMillis: () => 1700000001000 },
      schemaVersion: 1,
    };
    expect(parseChallengeSolution('uid-1', valid)).toEqual({
      uid: 'uid-1',
      authorDisplayName: 'Member One',
      language: 'cpp',
      code: 'int main() { return 0; }',
      note: 'O(n) solution.',
      visibility: 'private',
      createdAtMs: 1700000000000,
      updatedAtMs: 1700000001000,
      schemaVersion: 1,
    });
    expect(parseChallengeSolution('uid-2', valid)).toBeNull();
    expect(parseChallengeSolution('uid-1', { ...valid, code: '   ' })).toBeNull();
    expect(parseChallengeSolution('uid-1', { ...valid, language: 'ruby' })).toBeNull();
    expect(parseChallengeSolution('uid-1', { ...valid, visibility: 'public' })).toBeNull();
    expect(parseChallengeSolution('uid-1', { ...valid, schemaVersion: 2 })).toBeNull();
    expect(parseChallengeSolution('uid-1', undefined)).toBeNull();
  });
});
