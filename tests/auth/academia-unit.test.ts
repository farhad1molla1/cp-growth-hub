import { describe, expect, it } from 'vitest';
import {
  ACADEMIA_PROBLEM_STATUSES,
  ASSISTANCE_TYPES,
  DEFAULT_REVISION_INTERVALS_DAYS,
  MILESTONE_CATALOG,
  MILESTONE_IDS,
  MISTAKE_CATEGORIES,
  PROBLEM_STATEMENT_MAX,
  computeHonestOverallLevel,
  containsRawHtml,
  deriveAssistedOnly,
  getInitialRevisionIntervalDays,
  hasPrerequisiteCycle,
  isMilestoneId,
  isMistakeCategory,
  isSolvedProblemStatus,
  isValidAcademiaUrl,
  isValidMasteryDimensions,
  isValidStatusAssistancePair,
  nextRevisionIntervalDays,
  validateAcademiaText,
  validateMistakeCategories,
  validateRevisionIntervalsDays,
  validateTopicPrerequisites,
  type MasteryDimensions,
} from '../../src/features/academia/academiaValidation';

const ZERO_DIMS: MasteryDimensions = {
  conceptual: 0,
  implementation: 0,
  independent: 0,
  transfer: 0,
};

describe('CP Academia curriculum & DAG validation (M-A)', () => {
  it('defines M0–M7 milestones with parallel M6/M7 dependencies', () => {
    expect(MILESTONE_IDS).toEqual(['M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7']);
    expect(MILESTONE_CATALOG.M0.recommendedPrerequisites).toEqual([]);
    expect(MILESTONE_CATALOG.M6.recommendedPrerequisites).toEqual(['M5']);
    expect(MILESTONE_CATALOG.M7.recommendedPrerequisites).toEqual(['M4']);
    expect(isMilestoneId('M0')).toBe(true);
    expect(isMilestoneId('M8')).toBe(false);
  });

  it('accepts valid DAGs and rejects self-loops, missing refs, duplicates, and cycles', () => {
    const existing = [
      { id: 't0', prerequisiteTopicIds: [] },
      { id: 't1', prerequisiteTopicIds: ['t0'] },
      { id: 't2', prerequisiteTopicIds: ['t1'] },
    ];

    expect(hasPrerequisiteCycle(existing)).toBe(false);
    expect(validateTopicPrerequisites('t3', ['t1', 't2'], existing)).toBeNull();

    // Self-dependency
    expect(validateTopicPrerequisites('t1', ['t1'], existing)).toMatch(/itself/i);
    // Missing reference
    expect(validateTopicPrerequisites('t3', ['missing'], existing)).toMatch(/Unknown/i);
    // Duplicate prerequisite
    expect(validateTopicPrerequisites('t3', ['t0', 't0'], existing)).toMatch(/Duplicate/i);
    // Introduces cycle: t0 -> t2 -> t1 -> t0
    expect(validateTopicPrerequisites('t0', ['t2'], existing)).toMatch(/cycle/i);
    expect(
      hasPrerequisiteCycle([
        { id: 'a', prerequisiteTopicIds: ['b'] },
        { id: 'b', prerequisiteTopicIds: ['c'] },
        { id: 'c', prerequisiteTopicIds: ['a'] },
      ]),
    ).toBe(true);
    // Exceeds max prerequisite count
    const manyNodes = Array.from({ length: 12 }, (_, i) => ({
      id: `n${i}`,
      prerequisiteTopicIds: [],
    }));
    expect(
      validateTopicPrerequisites(
        'target',
        manyNodes.slice(0, 11).map((n) => n.id),
        manyNodes,
      ),
    ).toMatch(/at most 10/i);
  });
});

describe('Problem status & assistance invariants (M-A)', () => {
  it('keeps exactly 5 primary statuses and 4 assistance types', () => {
    expect(ACADEMIA_PROBLEM_STATUSES).toHaveLength(5);
    expect(ASSISTANCE_TYPES).toEqual([
      'none',
      'hint',
      'editorial',
      'teammate_walkthrough',
    ]);
  });

  it('enforces every approved status ↔ assistanceType combination', () => {
    // Valid pairs
    expect(isValidStatusAssistancePair('not_started', 'none')).toBe(true);
    expect(isValidStatusAssistancePair('solved_independently', 'none')).toBe(true);
    expect(isValidStatusAssistancePair('solved_with_hint', 'hint')).toBe(true);
    expect(isValidStatusAssistancePair('solved_with_hint', 'teammate_walkthrough')).toBe(true);
    expect(isValidStatusAssistancePair('solved_after_editorial', 'editorial')).toBe(true);
    for (const assistance of ASSISTANCE_TYPES) {
      expect(isValidStatusAssistancePair('attempted', assistance)).toBe(true);
    }

    // Invalid pairs
    expect(isValidStatusAssistancePair('not_started', 'hint')).toBe(false);
    expect(isValidStatusAssistancePair('solved_independently', 'hint')).toBe(false);
    expect(isValidStatusAssistancePair('solved_independently', 'editorial')).toBe(false);
    expect(isValidStatusAssistancePair('solved_independently', 'teammate_walkthrough')).toBe(false);
    expect(isValidStatusAssistancePair('solved_with_hint', 'none')).toBe(false);
    expect(isValidStatusAssistancePair('solved_with_hint', 'editorial')).toBe(false);
    expect(isValidStatusAssistancePair('solved_after_editorial', 'none')).toBe(false);
    expect(isValidStatusAssistancePair('solved_after_editorial', 'hint')).toBe(false);
    expect(isValidStatusAssistancePair('solved_after_editorial', 'teammate_walkthrough')).toBe(false);

    expect(isSolvedProblemStatus('attempted')).toBe(false);
    expect(isSolvedProblemStatus('not_started')).toBe(false);
    expect(isSolvedProblemStatus('solved_with_hint')).toBe(true);
  });
});

describe('Mistake taxonomy (M-A)', () => {
  it('defines all 10 approved categories and validates subsets', () => {
    expect(MISTAKE_CATEGORIES).toHaveLength(10);
    expect(isMistakeCategory('overflow')).toBe(true);
    expect(isMistakeCategory('teammate_walkthrough')).toBe(false);

    expect(validateMistakeCategories(['edge_case', 'overflow'])).toBeNull();
    expect(validateMistakeCategories(['edge_case', 'edge_case'])).toMatch(/Duplicate/i);
    expect(validateMistakeCategories(['overflow'], 3, 'overflow')).toMatch(/primary/i);
    expect(
      validateMistakeCategories(
        ['edge_case', 'overflow', 'debugging', 'proof_reasoning'],
        3,
      ),
    ).toMatch(/At most 3/i);
  });
});

describe('Mastery levels & assistedOnly derivation (M-A)', () => {
  it('validates 4-dimension score bounds', () => {
    expect(isValidMasteryDimensions(ZERO_DIMS)).toBe(true);
    expect(
      isValidMasteryDimensions({
        conceptual: 3,
        implementation: 4,
        independent: 2,
        transfer: 1,
      }),
    ).toBe(true);
    expect(
      isValidMasteryDimensions({
        conceptual: 5,
        implementation: 0,
        independent: 0,
        transfer: 0,
      }),
    ).toBe(false);
  });

  it('derives assistedOnly honestly across problems and assessments', () => {
    // No meaningful evidence
    expect(deriveAssistedOnly([], [])).toBe(false);
    expect(
      deriveAssistedOnly([{ status: 'attempted', assistanceType: 'none' }], []),
    ).toBe(false);
    expect(
      deriveAssistedOnly([], [{ assisted: false, dimensions: ZERO_DIMS }]),
    ).toBe(false);

    // Assisted-only evidence (attempted+hint, hint, walkthrough, editorial, assisted assessment)
    expect(
      deriveAssistedOnly([{ status: 'attempted', assistanceType: 'hint' }], []),
    ).toBe(true);
    expect(
      deriveAssistedOnly([{ status: 'solved_with_hint', assistanceType: 'hint' }], []),
    ).toBe(true);
    expect(
      deriveAssistedOnly(
        [{ status: 'solved_with_hint', assistanceType: 'teammate_walkthrough' }],
        [],
      ),
    ).toBe(true);
    expect(
      deriveAssistedOnly(
        [{ status: 'solved_after_editorial', assistanceType: 'editorial' }],
        [],
      ),
    ).toBe(true);

    // Invalid (status, assistanceType) pairs are ignored by deriveAssistedOnly
    expect(
      deriveAssistedOnly(
        [
          { status: 'solved_independently', assistanceType: 'hint' },
          { status: 'solved_after_editorial', assistanceType: 'none' },
          { status: 'not_started', assistanceType: 'editorial' },
        ],
        [],
      ),
    ).toBe(false);
    expect(
      deriveAssistedOnly(
        [],
        [
          {
            assisted: true,
            dimensions: { conceptual: 2, implementation: 1, independent: 0, transfer: 0 },
          },
        ],
      ),
    ).toBe(true);

    // Historical assistance does NOT trap topic once independent evidence exists
    expect(
      deriveAssistedOnly(
        [
          { status: 'solved_after_editorial', assistanceType: 'editorial' },
          { status: 'solved_independently', assistanceType: 'none' },
        ],
        [],
      ),
    ).toBe(false);
    expect(
      deriveAssistedOnly(
        [{ status: 'solved_with_hint', assistanceType: 'teammate_walkthrough' }],
        [
          {
            assisted: false,
            dimensions: { conceptual: 3, implementation: 3, independent: 3, transfer: 3 },
          },
        ],
      ),
    ).toBe(false);
  });

  it('computes honest Levels 0–4 with exact four-dimension requirements', () => {
    // Level 0: no meaningful evidence
    expect(computeHonestOverallLevel(ZERO_DIMS, false)).toBe(0);
    expect(computeHonestOverallLevel(ZERO_DIMS, true)).toBe(0);

    // Level 1: assisted-only evidence
    expect(
      computeHonestOverallLevel(
        { conceptual: 4, implementation: 4, independent: 4, transfer: 4 },
        true,
      ),
    ).toBe(1);

    // Level 2: independent evidence exists, even when one dimension < 2
    expect(
      computeHonestOverallLevel(
        { conceptual: 3, implementation: 3, independent: 2, transfer: 1 },
        false,
      ),
    ).toBe(2);
    expect(
      computeHonestOverallLevel(
        { conceptual: 3, implementation: 3, independent: 3, transfer: 2 },
        false,
      ),
    ).toBe(2);

    // Level 3: all four dimensions >= 3 (not all 4)
    expect(
      computeHonestOverallLevel(
        { conceptual: 3, implementation: 3, independent: 3, transfer: 3 },
        false,
      ),
    ).toBe(3);
    expect(
      computeHonestOverallLevel(
        { conceptual: 4, implementation: 4, independent: 4, transfer: 3 },
        false,
      ),
    ).toBe(3);

    // Level 4: all four dimensions == 4
    expect(
      computeHonestOverallLevel(
        { conceptual: 4, implementation: 4, independent: 4, transfer: 4 },
        false,
      ),
    ).toBe(4);
  });
});

describe('Revision scheduling interval math (M-A)', () => {
  it('validates default and custom revision interval sequences', () => {
    expect(DEFAULT_REVISION_INTERVALS_DAYS).toEqual([1, 3, 7, 14, 30, 60]);
    expect(validateRevisionIntervalsDays(DEFAULT_REVISION_INTERVALS_DAYS)).toBeNull();
    expect(validateRevisionIntervalsDays([2, 5, 10, 90])).toBeNull();

    expect(validateRevisionIntervalsDays([])).toMatch(/between 1 and 8/i);
    expect(validateRevisionIntervalsDays([1, 2, 3, 4, 5, 6, 7, 8, 9])).toMatch(/between 1 and 8/i);
    expect(validateRevisionIntervalsDays([0, 3])).toMatch(/between 1 and 90/i);
    expect(validateRevisionIntervalsDays([1, 91])).toMatch(/between 1 and 90/i);
    expect(validateRevisionIntervalsDays([3, 3, 7])).toMatch(/strictly ascending/i);
    expect(validateRevisionIntervalsDays([5, 3])).toMatch(/strictly ascending/i);
    expect(validateRevisionIntervalsDays([1.5, 3])).toMatch(/whole number/i);
  });

  it('computes initial and next intervals deterministically after preference changes', () => {
    expect(getInitialRevisionIntervalDays()).toBe(1);
    expect(getInitialRevisionIntervalDays([2, 5, 12])).toBe(2);

    // Standard confident progression + clamp
    expect(nextRevisionIntervalDays(1, 'confident')).toBe(3);
    expect(nextRevisionIntervalDays(30, 'confident')).toBe(60);
    expect(nextRevisionIntervalDays(60, 'confident')).toBe(60);

    // Current interval absent from newly configured sequence [2, 5, 12, 25]
    expect(nextRevisionIntervalDays(7, 'confident', [2, 5, 12, 25])).toBe(12);
    expect(nextRevisionIntervalDays(30, 'confident', [2, 5, 12, 25])).toBe(25);
    expect(nextRevisionIntervalDays(7, 'partial', [2, 5, 12, 25])).toBe(7);
    expect(nextRevisionIntervalDays(7, 'still_shaky', [2, 5, 12, 25])).toBe(2);
  });
});

describe('Safe text, Markdown & URL validation (M-A)', () => {
  it('rejects raw HTML tags while allowing math comparisons and C++ code spans', () => {
    expect(containsRawHtml('Check if a < b and 1 <= n <= 10^5.')).toBe(false);
    expect(containsRawHtml('Use `vector<int>` and ```cpp\nvector<long long> a;\n```')).toBe(false);
    expect(containsRawHtml('<script>alert(1)</script>')).toBe(true);
    expect(containsRawHtml('<img src="x" onerror="alert(1)">')).toBe(true);

    expect(
      validateAcademiaText('Solve for a < b.', {
        minLength: 1,
        maxLength: PROBLEM_STATEMENT_MAX,
        requireNonBlank: true,
        rejectRawHtml: true,
      }),
    ).toBeNull();
    expect(
      validateAcademiaText('<b>bold</b>', {
        maxLength: PROBLEM_STATEMENT_MAX,
        rejectRawHtml: true,
      }),
    ).toMatch(/Raw HTML/i);
    expect(
      validateAcademiaText('   ', {
        maxLength: 50,
        requireNonBlank: true,
      }),
    ).toMatch(/blank/i);
    expect(
      validateAcademiaText('a'.repeat(51), {
        maxLength: 50,
      }),
    ).toMatch(/at most 50/i);
  });

  it('validates http(s) URLs strictly', () => {
    expect(isValidAcademiaUrl('', false)).toBe(true);
    expect(isValidAcademiaUrl('', true)).toBe(false);
    expect(isValidAcademiaUrl('https://cses.fi/problemset/task/1068', true)).toBe(true);
    expect(isValidAcademiaUrl('javascript:alert(1)', true)).toBe(false);
    expect(isValidAcademiaUrl('ftp://example.com/file', true)).toBe(false);
  });
});
