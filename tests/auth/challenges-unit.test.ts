import { describe, expect, it } from 'vitest';
import {
  CHALLENGE_PARTICIPANT_STATUSES,
  CHALLENGE_PLATFORMS,
  CHALLENGE_STATUSES,
  SOLUTION_LANGUAGES,
  SOLUTION_VISIBILITIES,
  canTransitionChallengeStatus,
  challengeDeleteAuditId,
  isChallengeParticipantStatus,
  isChallengePlatform,
  isChallengeStatus,
  isSolutionLanguage,
  isSolutionVisibility,
  isValidChallengeConstraints,
  isValidChallengeCounts,
  isValidChallengeDescription,
  isValidChallengeDifficulty,
  isValidChallengeInputSpec,
  isValidChallengeNote,
  isValidChallengeOutcome,
  isValidChallengeOutputSpec,
  isValidChallengeParticipantStatus,
  isValidChallengeSampleInput,
  isValidChallengeSampleOutput,
  isValidChallengeTitle,
  isValidChallengeUrl,
  isValidSolutionAuthorName,
  isValidSolutionCode,
  isValidSolutionNote,
  statusToCountField,
} from '../../src/features/challenges/challengeValidation';

describe('Team Challenge validation & pure helpers (M1)', () => {
  describe('platform guards', () => {
    it('accepts exactly the six approved platform values', () => {
      expect(CHALLENGE_PLATFORMS).toEqual([
        'codeforces',
        'leetcode',
        'cses',
        'atcoder',
        'codechef',
        'other',
      ]);
      for (const platform of CHALLENGE_PLATFORMS) {
        expect(isChallengePlatform(platform)).toBe(true);
      }
    });

    it('rejects unknown, uppercase, and non-string platform values', () => {
      expect(isChallengePlatform('vjudge')).toBe(false);
      expect(isChallengePlatform('Codeforces')).toBe(false);
      expect(isChallengePlatform('LEETCODE')).toBe(false);
      expect(isChallengePlatform('')).toBe(false);
      expect(isChallengePlatform(null)).toBe(false);
      expect(isChallengePlatform(undefined)).toBe(false);
      expect(isChallengePlatform(123)).toBe(false);
    });
  });

  describe('status guards', () => {
    it('accepts only approved challenge statuses', () => {
      expect(CHALLENGE_STATUSES).toEqual([
        'active',
        'completed',
        'closed',
        'deleting',
      ]);
      for (const status of CHALLENGE_STATUSES) {
        expect(isChallengeStatus(status)).toBe(true);
      }
      expect(isChallengeStatus('ACTIVE')).toBe(false);
      expect(isChallengeStatus('archived')).toBe(false);
      expect(isChallengeStatus('cancelled')).toBe(false);
      expect(isChallengeStatus(null)).toBe(false);
    });
  });

  describe('title validation', () => {
    it('enforces raw 1–160 character bounds and rejects whitespace-only titles', () => {
      expect(isValidChallengeTitle('')).toBe(false);
      expect(isValidChallengeTitle('   \t\n  ')).toBe(false);
      expect(isValidChallengeTitle('A')).toBe(true);
      expect(isValidChallengeTitle('  Valid Title  ')).toBe(true);
      expect(isValidChallengeTitle('t'.repeat(160))).toBe(true);
      expect(isValidChallengeTitle('t'.repeat(161))).toBe(false);
      // Raw length > 160 must fail even if trimming would yield <= 160
      expect(isValidChallengeTitle(` ${'t'.repeat(160)}`)).toBe(false);
      expect(isValidChallengeTitle(`${'t'.repeat(160)} `)).toBe(false);
      expect(isValidChallengeTitle(null)).toBe(false);
      expect(isValidChallengeTitle(42)).toBe(false);
    });
  });

  describe('URL validation', () => {
    it('accepts empty string or valid http/https URLs up to 500 chars', () => {
      expect(isValidChallengeUrl('')).toBe(true);
      expect(isValidChallengeUrl('http://example.com/problem/1')).toBe(true);
      expect(
        isValidChallengeUrl('https://codeforces.com/problemset/problem/1900/C'),
      ).toBe(true);
    });

    it('rejects unsafe schemes, malformed URLs, and oversized URLs', () => {
      expect(isValidChallengeUrl('javascript:alert(1)')).toBe(false);
      expect(isValidChallengeUrl('ftp://example.com/file')).toBe(false);
      expect(isValidChallengeUrl('data:text/html,hello')).toBe(false);
      expect(isValidChallengeUrl('not-a-url')).toBe(false);
      expect(isValidChallengeUrl('https://')).toBe(false);
      expect(
        isValidChallengeUrl(`https://example.com/${'a'.repeat(481)}`),
      ).toBe(false);
      expect(isValidChallengeUrl(null)).toBe(false);
    });
  });

  describe('note validation', () => {
    it('requires 1–500 raw chars with at least one non-whitespace char', () => {
      expect(isValidChallengeNote('')).toBe(false);
      expect(isValidChallengeNote('   \n\t ')).toBe(false);
      expect(isValidChallengeNote('Great DP transition exercise.')).toBe(true);
      expect(isValidChallengeNote('  Keep leading/trailing spaces  ')).toBe(
        true,
      );
      expect(isValidChallengeNote('n'.repeat(500))).toBe(true);
      expect(isValidChallengeNote('n'.repeat(501))).toBe(false);
      expect(isValidChallengeNote(` ${'n'.repeat(500)}`)).toBe(false);
      expect(isValidChallengeNote(undefined)).toBe(false);
    });
  });

  describe('difficulty validation', () => {
    it('allows empty string (default when omitted) and free text up to 40 chars', () => {
      expect(isValidChallengeDifficulty('')).toBe(true);
      expect(isValidChallengeDifficulty('800')).toBe(true);
      expect(isValidChallengeDifficulty('Div. 2 C')).toBe(true);
      expect(isValidChallengeDifficulty('1900')).toBe(true);
      expect(isValidChallengeDifficulty('Hard')).toBe(true);
      expect(isValidChallengeDifficulty('d'.repeat(40))).toBe(true);
      expect(isValidChallengeDifficulty('d'.repeat(41))).toBe(false);
      expect(isValidChallengeDifficulty(null)).toBe(false);
    });
  });

  describe('outcome validation', () => {
    it('allows empty string and up to 1000 characters', () => {
      expect(isValidChallengeOutcome('')).toBe(true);
      expect(isValidChallengeOutcome('Key insight: prefix sums.')).toBe(true);
      expect(isValidChallengeOutcome('o'.repeat(1000))).toBe(true);
      expect(isValidChallengeOutcome('o'.repeat(1001))).toBe(false);
      expect(isValidChallengeOutcome(null)).toBe(false);
    });
  });

  describe('lifecycle transitions', () => {
    it('allows all approved transitions (authorization checked elsewhere)', () => {
      expect(canTransitionChallengeStatus('active', 'completed')).toBe(true);
      expect(canTransitionChallengeStatus('active', 'closed')).toBe(true);
      expect(canTransitionChallengeStatus('active', 'deleting')).toBe(true);
      expect(canTransitionChallengeStatus('completed', 'deleting')).toBe(true);
      expect(canTransitionChallengeStatus('closed', 'deleting')).toBe(true);
    });

    it('rejects all forbidden and invalid transitions', () => {
      expect(canTransitionChallengeStatus('active', 'active')).toBe(false);
      expect(canTransitionChallengeStatus('completed', 'active')).toBe(false);
      expect(canTransitionChallengeStatus('closed', 'active')).toBe(false);
      expect(canTransitionChallengeStatus('completed', 'closed')).toBe(false);
      expect(canTransitionChallengeStatus('closed', 'completed')).toBe(false);
      expect(canTransitionChallengeStatus('deleting', 'active')).toBe(false);
      expect(canTransitionChallengeStatus('deleting', 'completed')).toBe(false);
      expect(canTransitionChallengeStatus('deleting', 'closed')).toBe(false);
      expect(canTransitionChallengeStatus('deleting', 'deleting')).toBe(false);
      expect(canTransitionChallengeStatus('unknown', 'active')).toBe(false);
      expect(canTransitionChallengeStatus('active', 'archived')).toBe(false);
    });
  });

  describe('participant status & counter mapping', () => {
    it('accepts only interested, trying, and solved', () => {
      expect(CHALLENGE_PARTICIPANT_STATUSES).toEqual([
        'interested',
        'trying',
        'solved',
      ]);
      for (const status of CHALLENGE_PARTICIPANT_STATUSES) {
        expect(isChallengeParticipantStatus(status)).toBe(true);
        expect(isValidChallengeParticipantStatus(status)).toBe(true);
      }
      expect(isChallengeParticipantStatus('done')).toBe(false);
      expect(isChallengeParticipantStatus('SOLVED')).toBe(false);
      expect(isChallengeParticipantStatus('')).toBe(false);
      expect(isChallengeParticipantStatus(null)).toBe(false);
    });

    it('maps valid statuses and returns null for invalid input (never solvedCount)', () => {
      expect(statusToCountField('interested')).toBe('interestedCount');
      expect(statusToCountField('trying')).toBe('tryingCount');
      expect(statusToCountField('solved')).toBe('solvedCount');

      expect(statusToCountField('done')).toBeNull();
      expect(statusToCountField('SOLVED')).toBeNull();
      expect(statusToCountField('')).toBeNull();
      expect(statusToCountField(null)).toBeNull();
      expect(statusToCountField(undefined)).toBeNull();
      expect(statusToCountField(123)).toBeNull();
    });
  });

  describe('aggregate counts validation', () => {
    it('accepts zero and positive integers', () => {
      expect(
        isValidChallengeCounts({
          interestedCount: 0,
          tryingCount: 0,
          solvedCount: 0,
        }),
      ).toBe(true);
      expect(
        isValidChallengeCounts({
          interestedCount: 3,
          tryingCount: 5,
          solvedCount: 12,
        }),
      ).toBe(true);
    });

    it('rejects negative, fractional, non-finite, missing, or non-number counts', () => {
      expect(
        isValidChallengeCounts({
          interestedCount: -1,
          tryingCount: 0,
          solvedCount: 0,
        }),
      ).toBe(false);
      expect(
        isValidChallengeCounts({
          interestedCount: 1.5,
          tryingCount: 0,
          solvedCount: 0,
        }),
      ).toBe(false);
      expect(
        isValidChallengeCounts({
          interestedCount: Number.NaN,
          tryingCount: 0,
          solvedCount: 0,
        }),
      ).toBe(false);
      expect(
        isValidChallengeCounts({
          interestedCount: Number.POSITIVE_INFINITY,
          tryingCount: 0,
          solvedCount: 0,
        }),
      ).toBe(false);
      expect(
        isValidChallengeCounts({
          interestedCount: '0',
          tryingCount: 0,
          solvedCount: 0,
        }),
      ).toBe(false);
      expect(isValidChallengeCounts({ interestedCount: 0 })).toBe(false);
      expect(isValidChallengeCounts(null)).toBe(false);
    });
  });

  describe('challengeDeleteAuditId', () => {
    it('builds deterministic length-prefixed IDs for ASCII, underscores, colons, hyphens, and Unicode', () => {
      expect(challengeDeleteAuditId('team-alpha', 'chal-1')).toBe(
        'challenge_deleted:10:team-alpha:chal-1',
      );
      expect(challengeDeleteAuditId('team_1', 'c')).toBe(
        'challenge_deleted:6:team_1:c',
      );
      expect(challengeDeleteAuditId('a:b', 'c')).toBe(
        'challenge_deleted:3:a:b:c',
      );
      // UTF-16 code units match Firestore Rules CEL string.size() (verified in M2-C)
      expect(challengeDeleteAuditId('টিম', 'c1')).toBe(
        'challenge_deleted:3:টিম:c1',
      );
      expect(challengeDeleteAuditId('🚀', 'c1')).toBe(
        'challenge_deleted:2:🚀:c1',
      );
      expect(challengeDeleteAuditId('টিম🚀', 'c1')).toBe(
        'challenge_deleted:5:টিম🚀:c1',
      );
      // Max allowed length (128 code points)
      const maxTeamId = 't'.repeat(128);
      expect(challengeDeleteAuditId(maxTeamId, 'c1')).toBe(
        `challenge_deleted:128:${maxTeamId}:c1`,
      );
    });

    it('guarantees distinct IDs for pairs that collide under naive concatenation', () => {
      expect(challengeDeleteAuditId('team_1', 'c')).not.toBe(
        challengeDeleteAuditId('team', '1_c'),
      );
      expect(challengeDeleteAuditId('a:b', 'c')).not.toBe(
        challengeDeleteAuditId('a', 'b:c'),
      );
    });

    it('throws explicitly on invalid teamId or challengeId', () => {
      expect(() => challengeDeleteAuditId('', 'c1')).toThrow();
      expect(() => challengeDeleteAuditId('team-a', '')).toThrow();
      expect(() => challengeDeleteAuditId('team/a', 'c1')).toThrow();
      expect(() => challengeDeleteAuditId('team-a', 'c/1')).toThrow();
      expect(() => challengeDeleteAuditId('.', 'c1')).toThrow();
      expect(() => challengeDeleteAuditId('..', 'c1')).toThrow();
      expect(() => challengeDeleteAuditId('__reserved__', 'c1')).toThrow();
      expect(() => challengeDeleteAuditId('t'.repeat(129), 'c1')).toThrow();
      expect(() => challengeDeleteAuditId('team-a', 'c'.repeat(129))).toThrow();
    });
  });

  describe('structured problem fields (Stage 5-B)', () => {
    it('enforces optional field bounds accurately', () => {
      expect(isValidChallengeDescription('')).toBe(true);
      expect(isValidChallengeDescription('d'.repeat(6000))).toBe(true);
      expect(isValidChallengeDescription('d'.repeat(6001))).toBe(false);

      expect(isValidChallengeInputSpec('i'.repeat(1500))).toBe(true);
      expect(isValidChallengeInputSpec('i'.repeat(1501))).toBe(false);

      expect(isValidChallengeOutputSpec('o'.repeat(1500))).toBe(true);
      expect(isValidChallengeOutputSpec('o'.repeat(1501))).toBe(false);

      expect(isValidChallengeConstraints('c'.repeat(1500))).toBe(true);
      expect(isValidChallengeConstraints('c'.repeat(1501))).toBe(false);

      expect(isValidChallengeSampleInput('s'.repeat(2000))).toBe(true);
      expect(isValidChallengeSampleInput('s'.repeat(2001))).toBe(false);

      expect(isValidChallengeSampleOutput('s'.repeat(2000))).toBe(true);
      expect(isValidChallengeSampleOutput('s'.repeat(2001))).toBe(false);
    });
  });

  describe('solution validation (Stage 5-B)', () => {
    it('validates language enum, visibility enum, author name, code, and note', () => {
      expect(SOLUTION_LANGUAGES).toEqual([
        'cpp',
        'python',
        'java',
        'javascript',
        'typescript',
        'c',
        'rust',
        'go',
        'other',
      ]);
      for (const lang of SOLUTION_LANGUAGES) {
        expect(isSolutionLanguage(lang)).toBe(true);
      }
      expect(isSolutionLanguage('ruby')).toBe(false);
      expect(isSolutionLanguage('CPP')).toBe(false);

      expect(SOLUTION_VISIBILITIES).toEqual(['private', 'shared']);
      expect(isSolutionVisibility('private')).toBe(true);
      expect(isSolutionVisibility('shared')).toBe(true);
      expect(isSolutionVisibility('public')).toBe(false);

      expect(isValidSolutionAuthorName('Alice')).toBe(true);
      expect(isValidSolutionAuthorName('   ')).toBe(false);
      expect(isValidSolutionAuthorName('a'.repeat(81))).toBe(false);

      expect(isValidSolutionCode('int main() {}')).toBe(true);
      expect(isValidSolutionCode('')).toBe(false);
      expect(isValidSolutionCode('   \n\t  ')).toBe(false);
      expect(isValidSolutionCode('x'.repeat(50000))).toBe(true);
      expect(isValidSolutionCode('x'.repeat(50001))).toBe(false);

      expect(isValidSolutionNote('')).toBe(true);
      expect(isValidSolutionNote('n'.repeat(2000))).toBe(true);
      expect(isValidSolutionNote('n'.repeat(2001))).toBe(false);
    });
  });
});
