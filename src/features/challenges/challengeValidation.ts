/**
 * Pure types, schema constants, validators, and deterministic helpers for
 * Team Challenge (additive v0.1.5 milestone).
 *
 * Security & dependency boundary:
 * - Zero Firebase, React, or I/O imports.
 * - Client/service helpers here do NOT replace Firestore Security Rules.
 * - Lifecycle helpers validate state transitions ONLY; they do NOT verify
 *   caller roles or Admin authorization.
 * - Timestamp fields use epoch milliseconds (`number | null`) to match
 *   existing project validation records without coupling to Firebase types.
 */

export type ChallengePlatform =
  | 'codeforces'
  | 'leetcode'
  | 'cses'
  | 'atcoder'
  | 'codechef'
  | 'other';

export type ChallengeStatus = 'active' | 'completed' | 'closed' | 'deleting';

export type ChallengeParticipantStatus = 'interested' | 'trying' | 'solved';

export type ChallengeCountField =
  | 'interestedCount'
  | 'tryingCount'
  | 'solvedCount';

export const CHALLENGE_PLATFORMS: readonly ChallengePlatform[] = [
  'codeforces',
  'leetcode',
  'cses',
  'atcoder',
  'codechef',
  'other',
] as const;

export const CHALLENGE_STATUSES: readonly ChallengeStatus[] = [
  'active',
  'completed',
  'closed',
  'deleting',
] as const;

export const CHALLENGE_PARTICIPANT_STATUSES: readonly ChallengeParticipantStatus[] =
  ['interested', 'trying', 'solved'] as const;

export const CHALLENGE_AUDIT_ACTION = 'challenge_deleted' as const;
export const CHALLENGE_AUDIT_TARGET_TYPE = 'team_challenge' as const;

export const CHALLENGE_TITLE_MIN = 1;
export const CHALLENGE_TITLE_MAX = 160;
export const CHALLENGE_URL_MAX = 500;
export const CHALLENGE_NOTE_MIN = 1;
export const CHALLENGE_NOTE_MAX = 500;
export const CHALLENGE_DIFFICULTY_MAX = 40;
export const CHALLENGE_OUTCOME_MAX = 1000;
export const CHALLENGE_DESCRIPTION_MAX = 6000;
export const CHALLENGE_INPUT_SPEC_MAX = 1500;
export const CHALLENGE_OUTPUT_SPEC_MAX = 1500;
export const CHALLENGE_CONSTRAINTS_MAX = 1500;
export const CHALLENGE_SAMPLE_INPUT_MAX = 2000;
export const CHALLENGE_SAMPLE_OUTPUT_MAX = 2000;
export const CHALLENGE_DOC_ID_MIN = 1;
export const CHALLENGE_DOC_ID_MAX = 128;

export type SolutionLanguage =
  | 'cpp'
  | 'python'
  | 'java'
  | 'javascript'
  | 'typescript'
  | 'c'
  | 'rust'
  | 'go'
  | 'other';

export type SolutionVisibility = 'private' | 'shared';

export const SOLUTION_LANGUAGES: readonly SolutionLanguage[] = [
  'cpp',
  'python',
  'java',
  'javascript',
  'typescript',
  'c',
  'rust',
  'go',
  'other',
] as const;

export const SOLUTION_VISIBILITIES: readonly SolutionVisibility[] = [
  'private',
  'shared',
] as const;

export const SOLUTION_AUTHOR_NAME_MIN = 1;
export const SOLUTION_AUTHOR_NAME_MAX = 80;
export const SOLUTION_CODE_MIN = 1;
export const SOLUTION_CODE_MAX = 50000;
export const SOLUTION_NOTE_MAX = 2000;

/**
 * Approved parent challenge document (`teams/{teamId}/challenges/{challengeId}`).
 * Optional inputs (`url`, `difficulty`, and structured problem fields) normalize
 * to `''` when omitted.
 */
export interface ChallengeRecord {
  id: string;
  teamId: string;
  createdBy: string;
  title: string;
  url: string;
  platform: ChallengePlatform;
  note: string;
  difficulty: string;
  description: string;
  inputSpec: string;
  outputSpec: string;
  constraints: string;
  sampleInput: string;
  sampleOutput: string;
  status: ChallengeStatus;
  outcome: string;
  createdAtMs: number | null;
  updatedAtMs: number | null;
  endedAtMs: number | null;
  schemaVersion: 1;
}

/**
 * Member solution document
 * (`teams/{teamId}/challenges/{challengeId}/solutions/{authorUid}`).
 * Private by default; shared only via explicit user action.
 */
export interface ChallengeSolutionRecord {
  uid: string;
  authorDisplayName: string;
  language: SolutionLanguage;
  code: string;
  note: string;
  visibility: SolutionVisibility;
  createdAtMs: number | null;
  updatedAtMs: number | null;
  schemaVersion: 1;
}

/**
 * Owner-only participant document
 * (`teams/{teamId}/challenges/{challengeId}/participants/{participantUid}`).
 */
export interface ChallengeParticipantRecord {
  uid: string;
  status: ChallengeParticipantStatus;
  joinedAtMs: number | null;
  updatedAtMs: number | null;
}

/**
 * Shared aggregate counters (`teams/{teamId}/challenges/{challengeId}/meta/counts`).
 */
export interface ChallengeCountsRecord {
  interestedCount: number;
  tryingCount: number;
  solvedCount: number;
  updatedAtMs: number | null;
}

// ---------------------------------------------------------------------------
// Platform & Status Type Guards
// ---------------------------------------------------------------------------

export function isChallengePlatform(value: unknown): value is ChallengePlatform {
  return (
    value === 'codeforces' ||
    value === 'leetcode' ||
    value === 'cses' ||
    value === 'atcoder' ||
    value === 'codechef' ||
    value === 'other'
  );
}

export function isChallengeStatus(value: unknown): value is ChallengeStatus {
  return (
    value === 'active' ||
    value === 'completed' ||
    value === 'closed' ||
    value === 'deleting'
  );
}

export function isChallengeParticipantStatus(
  value: unknown,
): value is ChallengeParticipantStatus {
  return value === 'interested' || value === 'trying' || value === 'solved';
}

/** Alias matching naming used in other validation modules. */
export const isValidChallengeParticipantStatus = isChallengeParticipantStatus;

// ---------------------------------------------------------------------------
// Field Validators
// ---------------------------------------------------------------------------

/**
 * Validates challenge title without mutating input:
 * 1–160 raw characters and at least one non-whitespace character.
 * Matches Firestore Rules `isValidString(data.title, 1, 160)`.
 */
export function isValidChallengeTitle(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length < CHALLENGE_TITLE_MIN || value.length > CHALLENGE_TITLE_MAX) {
    return false;
  }
  return value.trim().length >= 1;
}

/**
 * Validates optional challenge URL: `''` is valid; otherwise must be a valid
 * `http://` or `https://` URL up to 500 characters.
 */
export function isValidChallengeUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length === 0) return true;
  if (value.length > CHALLENGE_URL_MAX) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validates challenge note without mutating input:
 * 1–500 raw characters and at least one non-whitespace character.
 */
export function isValidChallengeNote(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length < CHALLENGE_NOTE_MIN || value.length > CHALLENGE_NOTE_MAX) {
    return false;
  }
  return value.trim().length >= 1;
}

/**
 * Validates optional free-text difficulty label (0–40 chars).
 * Empty string represents omitted/unspecified difficulty.
 */
export function isValidChallengeDifficulty(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return value.length <= CHALLENGE_DIFFICULTY_MAX;
}

/**
 * Validates challenge outcome string (0–1000 chars).
 * Empty string represents an unset outcome.
 */
export function isValidChallengeOutcome(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return value.length <= CHALLENGE_OUTCOME_MAX;
}

export function isValidChallengeProblemField(
  value: unknown,
  maxLength: number,
): value is string {
  if (typeof value !== 'string') return false;
  return value.length <= maxLength;
}

export function isValidChallengeDescription(value: unknown): value is string {
  return isValidChallengeProblemField(value, CHALLENGE_DESCRIPTION_MAX);
}

export function isValidChallengeInputSpec(value: unknown): value is string {
  return isValidChallengeProblemField(value, CHALLENGE_INPUT_SPEC_MAX);
}

export function isValidChallengeOutputSpec(value: unknown): value is string {
  return isValidChallengeProblemField(value, CHALLENGE_OUTPUT_SPEC_MAX);
}

export function isValidChallengeConstraints(value: unknown): value is string {
  return isValidChallengeProblemField(value, CHALLENGE_CONSTRAINTS_MAX);
}

export function isValidChallengeSampleInput(value: unknown): value is string {
  return isValidChallengeProblemField(value, CHALLENGE_SAMPLE_INPUT_MAX);
}

export function isValidChallengeSampleOutput(value: unknown): value is string {
  return isValidChallengeProblemField(value, CHALLENGE_SAMPLE_OUTPUT_MAX);
}

// ---------------------------------------------------------------------------
// Solution Type Guards & Validators (Stage 5-B)
// ---------------------------------------------------------------------------

export function isSolutionLanguage(value: unknown): value is SolutionLanguage {
  return (
    value === 'cpp' ||
    value === 'python' ||
    value === 'java' ||
    value === 'javascript' ||
    value === 'typescript' ||
    value === 'c' ||
    value === 'rust' ||
    value === 'go' ||
    value === 'other'
  );
}

export function isSolutionVisibility(
  value: unknown,
): value is SolutionVisibility {
  return value === 'private' || value === 'shared';
}

export function isValidSolutionAuthorName(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (
    value.length < SOLUTION_AUTHOR_NAME_MIN ||
    value.length > SOLUTION_AUTHOR_NAME_MAX
  ) {
    return false;
  }
  return value.trim().length >= 1;
}

export function isValidSolutionCode(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length < SOLUTION_CODE_MIN || value.length > SOLUTION_CODE_MAX) {
    return false;
  }
  return value.trim().length >= 1;
}

export function isValidSolutionNote(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return value.length <= SOLUTION_NOTE_MAX;
}

/**
 * Validates aggregate counter shape: all three counters must be finite
 * non-negative integers.
 */
export function isValidChallengeCounts(
  value: unknown,
): value is Pick<
  ChallengeCountsRecord,
  'interestedCount' | 'tryingCount' | 'solvedCount'
> {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  const isNonNegInt = (n: unknown): n is number =>
    typeof n === 'number' && Number.isFinite(n) && Number.isInteger(n) && n >= 0;

  return (
    isNonNegInt(record['interestedCount']) &&
    isNonNegInt(record['tryingCount']) &&
    isNonNegInt(record['solvedCount'])
  );
}

// ---------------------------------------------------------------------------
// Lifecycle Transition Helper
// ---------------------------------------------------------------------------

/**
 * Validates allowed challenge lifecycle transitions ONLY:
 * - `active` -> `completed` | `closed` | `deleting`
 * - `completed` -> `deleting`
 * - `closed` -> `deleting`
 * - `deleting` -> (none; terminal pending final deletion)
 *
 * Security boundary: This helper does NOT check caller role or Admin
 * authorization. Callers and Firestore Security Rules must enforce who is
 * permitted to perform each transition.
 */
export function canTransitionChallengeStatus(
  from: unknown,
  to: unknown,
): boolean {
  if (!isChallengeStatus(from) || !isChallengeStatus(to)) return false;
  if (from === 'active') {
    return to === 'completed' || to === 'closed' || to === 'deleting';
  }
  if (from === 'completed' || from === 'closed') {
    return to === 'deleting';
  }
  return false;
}

// ---------------------------------------------------------------------------
// Counter Mapping Helper
// ---------------------------------------------------------------------------

/**
 * Maps a valid participant status to its corresponding `meta/counts` field.
 * Returns `null` for any invalid input so unknown statuses can NEVER fall
 * through to `solvedCount`.
 */
export function statusToCountField(
  status: unknown,
): ChallengeCountField | null {
  if (status === 'interested') return 'interestedCount';
  if (status === 'trying') return 'tryingCount';
  if (status === 'solved') return 'solvedCount';
  return null;
}

// ---------------------------------------------------------------------------
// Audit ID Helper
// ---------------------------------------------------------------------------

function isValidFirestoreSegmentId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  if (id.length < CHALLENGE_DOC_ID_MIN || id.length > CHALLENGE_DOC_ID_MAX) {
    return false;
  }
  if (id.includes('/')) return false;
  if (id === '.' || id === '..') return false;
  if (/^__.*__$/.test(id)) return false;
  return true;
}

/**
 * Produces the deterministic, collision-free audit document ID for challenge
 * deletion:
 *
 *   `challenge_deleted:{len(teamId)}:{teamId}:{challengeId}`
 *
 * Why the length prefix exists:
 * Existing `teamId` values are not restricted to exclude `_` or `:`.
 * Prefixing `teamId` with `teamId.length` (UTF-16 code units, matching
 * Firestore Rules CEL `string.size()`, verified in M2-C Emulator testing)
 * makes the encoding mathematically injective — distinct `(teamId, challengeId)`
 * pairs such as `("team_1", "c")` vs `("team", "1_c")` or `("a:b", "c")` vs
 * `("a", "b:c")` can never collide, without imposing a restrictive `teamId` regex.
 *
 * Throws an explicit Error if `teamId` or `challengeId` is invalid.
 */
export function challengeDeleteAuditId(
  teamId: string,
  challengeId: string,
): string {
  if (!isValidFirestoreSegmentId(teamId)) {
    throw new Error(
      'Invalid teamId: must be 1–128 UTF-16 code units and a valid Firestore document ID.',
    );
  }
  if (!isValidFirestoreSegmentId(challengeId)) {
    throw new Error(
      'Invalid challengeId: must be 1–128 UTF-16 code units and a valid Firestore document ID.',
    );
  }
  return `${CHALLENGE_AUDIT_ACTION}:${teamId.length}:${teamId}:${challengeId}`;
}
