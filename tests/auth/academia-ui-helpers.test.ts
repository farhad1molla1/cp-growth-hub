import { describe, expect, it } from 'vitest';
import { V01_NAV_ITEMS, getNavItem } from '../../src/app/navigation';
import type {
  AcademiaAssessmentRecord,
  AcademiaProblemStateRecord,
  ProblemBankItemRecord,
  RevisionItemRecord,
} from '../../src/features/academia/academiaService';
import {
  allowedAssistanceTypesForStatus,
  computeProblemBankSummary,
  countMistakesForProblem,
  deriveTopicAssistedOnly,
  filterProblemBank,
  findActiveRevisionForProblem,
  formatUtcDate,
  getAcademiaErrorMessage,
  getNextLevelGuidance,
  getPrerequisiteReadiness,
  groupProblemsByMilestone,
  isRevisionItemEffectivelyDue,
  parseDateInputToUtcMs,
  parseRevisionIntervalsInput,
  partitionRevisionItems,
  sortProblemBank,
} from '../../src/features/academia/academiaUiHelpers';

const MS_DAY = 24 * 60 * 60 * 1000;

function makeRevision(overrides: Partial<RevisionItemRecord>): RevisionItemRecord {
  return {
    id: 'r1',
    ownerUid: 'u1',
    topicId: 't1',
    problemId: 'p1',
    intervalDays: 1,
    reviewAt: null,
    dueAt: Date.UTC(2027, 0, 10),
    reviewCount: 0,
    lastOutcome: null,
    status: 'due',
    createdAt: null,
    updatedAt: null,
    schemaVersion: 1,
    ...overrides,
  };
}

function makeProblem(overrides: Partial<ProblemBankItemRecord>): ProblemBankItemRecord {
  return {
    id: 'p1',
    teamId: 'team1',
    milestoneId: 'M1',
    topicIds: ['t1'],
    prerequisiteTopicIds: [],
    title: 'Sample',
    platform: 'cses',
    externalId: '1068',
    url: 'https://cses.fi/problemset/task/1068',
    difficultyBand: 'foundational',
    learningGoal: 'Practice',
    statement: '',
    inputSpec: '',
    outputSpec: '',
    constraints: '',
    sampleInput: '',
    sampleOutput: '',
    order: 0,
    createdBy: 'admin',
    createdAt: null,
    updatedAt: null,
    schemaVersion: 1,
    ...overrides,
  };
}

function makeState(
  overrides: Partial<AcademiaProblemStateRecord>,
): AcademiaProblemStateRecord {
  return {
    problemId: 'p1',
    ownerUid: 'u1',
    status: 'not_started',
    assistanceType: 'none',
    needsUpsolve: false,
    firstAttemptAt: null,
    solvingTimeMinutes: null,
    wrongSubmissions: null,
    mistakeCategories: [],
    explanation: '',
    upsolveCode: '',
    upsolveLanguage: 'cpp',
    updatedAt: null,
    schemaVersion: 1,
    ...overrides,
  };
}

describe('CP Academia navigation & UI helpers', () => {
  it('registers academia route in workspace group without altering existing routes', () => {
    const ids = V01_NAV_ITEMS.map((item) => item.id);
    expect(ids).toEqual(['pulse', 'arena', 'academia', 'admin', 'account']);
    const academia = getNavItem('academia');
    expect(academia.group).toBe('workspace');
    expect(academia.adminOnly).toBeFalsy();
  });

  it('enforces allowed assistance types per problem status', () => {
    expect(allowedAssistanceTypesForStatus('not_started')).toEqual(['none']);
    expect(allowedAssistanceTypesForStatus('solved_independently')).toEqual(['none']);
    expect(allowedAssistanceTypesForStatus('solved_with_hint')).toEqual([
      'hint',
      'teammate_walkthrough',
    ]);
    expect(allowedAssistanceTypesForStatus('solved_after_editorial')).toEqual([
      'editorial',
    ]);
    expect(allowedAssistanceTypesForStatus('attempted')).toEqual([
      'none',
      'hint',
      'editorial',
      'teammate_walkthrough',
    ]);
  });

  it('derives assistedOnly from topic problems and assessments honestly', () => {
    const problems = [makeProblem({ id: 'p1', topicIds: ['t1'] })];
    const assistedMap = new Map([
      [
        'p1',
        makeState({
          problemId: 'p1',
          status: 'solved_with_hint',
          assistanceType: 'teammate_walkthrough',
        }),
      ],
    ]);
    expect(deriveTopicAssistedOnly('t1', problems, assistedMap, [])).toBe(true);

    const independentAssessment: AcademiaAssessmentRecord = {
      id: 'a1',
      ownerUid: 'u1',
      kind: 'topic',
      targetId: 't1',
      dimensions: { conceptual: 3, implementation: 3, independent: 3, transfer: 3 },
      assisted: false,
      reflection: '',
      recordedAt: null,
      schemaVersion: 1,
    };
    expect(
      deriveTopicAssistedOnly('t1', problems, assistedMap, [independentAssessment]),
    ).toBe(false);
  });

  it('returns clear next-level guidance for levels 0 through 4', () => {
    expect(
      getNextLevelGuidance(
        { conceptual: 0, implementation: 0, independent: 0, transfer: 0 },
        false,
      ),
    ).toContain('Level 0');
    expect(
      getNextLevelGuidance(
        { conceptual: 3, implementation: 3, independent: 3, transfer: 3 },
        true,
      ),
    ).toContain('assisted-only');
    expect(
      getNextLevelGuidance(
        { conceptual: 3, implementation: 3, independent: 2, transfer: 2 },
        false,
      ),
    ).toContain('Level 3');
    expect(
      getNextLevelGuidance(
        { conceptual: 3, implementation: 3, independent: 3, transfer: 3 },
        false,
      ),
    ).toContain('Level 4');
    expect(
      getNextLevelGuidance(
        { conceptual: 4, implementation: 4, independent: 4, transfer: 4 },
        false,
      ),
    ).toContain('transfer-ready');
  });

  it('treats past-due snoozed revision items as effectively due and partitions queues', () => {
    const now = Date.UTC(2027, 0, 10, 12, 0, 0);
    const items = [
      makeRevision({ id: 'due', status: 'due', dueAt: now - MS_DAY }),
      makeRevision({ id: 'snoozed-due', status: 'snoozed', dueAt: now - 1000 }),
      makeRevision({ id: 'upcoming', status: 'snoozed', dueAt: now + MS_DAY }),
      makeRevision({ id: 'done', status: 'completed', dueAt: now - 5 * MS_DAY }),
    ];

    expect(isRevisionItemEffectivelyDue(items[1]!, now)).toBe(true);
    expect(isRevisionItemEffectivelyDue(items[2]!, now)).toBe(false);
    expect(isRevisionItemEffectivelyDue(items[3]!, now)).toBe(false);

    const partitioned = partitionRevisionItems(items, now);
    expect(partitioned.due.map((i) => i.id)).toEqual(['due', 'snoozed-due']);
    expect(partitioned.upcoming.map((i) => i.id)).toEqual(['upcoming']);
    expect(partitioned.completed.map((i) => i.id)).toEqual(['done']);
  });

  it('filters problem bank by milestone, topic, difficulty, and personal status', () => {
    const problems = [
      makeProblem({ id: 'p1', milestoneId: 'M0', topicIds: ['t0'], difficultyBand: 'foundational' }),
      makeProblem({ id: 'p2', milestoneId: 'M1', topicIds: ['t1'], difficultyBand: 'core' }),
    ];
    const states = new Map([
      ['p2', makeState({ problemId: 'p2', status: 'solved_independently' })],
    ]);

    expect(
      filterProblemBank(problems, states, {
        milestoneId: 'M1',
        topicId: 'all',
        difficultyBand: 'all',
        status: 'all',
      }).map((p) => p.id),
    ).toEqual(['p2']);

    expect(
      filterProblemBank(problems, states, {
        milestoneId: 'all',
        topicId: 'all',
        difficultyBand: 'all',
        status: 'not_started',
      }).map((p) => p.id),
    ).toEqual(['p1']);
  });

  it('parses and validates revision interval preferences and UTC dates', () => {
    expect(parseRevisionIntervalsInput('1, 3, 7, 14')).toEqual({
      intervals: [1, 3, 7, 14],
      error: null,
    });
    expect(parseRevisionIntervalsInput('7, 3').error).not.toBeNull();
    expect(parseRevisionIntervalsInput('1, abc').error).not.toBeNull();
    expect(parseRevisionIntervalsInput('  ').error).not.toBeNull();

    const ms = parseDateInputToUtcMs('2027-01-15');
    expect(ms).toBe(Date.UTC(2027, 0, 15));
    expect(formatUtcDate(ms)).toBe('2027-01-15');
    expect(parseDateInputToUtcMs('bad-date')).toBeNull();

    expect(
      getAcademiaErrorMessage({ code: 'permission-denied' }, 'Fallback'),
    ).toContain('Permission denied');
  });

  it('orders and groups problems deterministically milestone-first, resolving order collisions', () => {
    const topics = [
      { id: 't0', order: 0 },
      { id: 't1-a', order: 2 },
      { id: 't1-b', order: 3 },
    ];
    const problems = [
      makeProblem({ id: 'cses-1069', milestoneId: 'M1', topicIds: ['t1-b'], order: 0, title: 'Repetitions' }),
      makeProblem({ id: 'm0-ex-02', milestoneId: 'M0', topicIds: ['t0'], order: 1, title: 'Overflow Product' }),
      makeProblem({ id: 'cses-1068', milestoneId: 'M1', topicIds: ['t1-a'], order: 0, title: 'Weird Algorithm' }),
      makeProblem({ id: 'm0-ex-01', milestoneId: 'M0', topicIds: ['t0'], order: 0, title: 'Sum and Difference' }),
      makeProblem({ id: 'p-tie-b', milestoneId: 'M2', topicIds: ['unknown'], order: 0, title: 'Beta' }),
      makeProblem({ id: 'p-tie-a', milestoneId: 'M2', topicIds: ['unknown'], order: 0, title: 'Alpha' }),
    ];

    const sorted = sortProblemBank(problems, topics);
    expect(sorted.map((p) => p.id)).toEqual([
      'm0-ex-01',
      'm0-ex-02',
      'cses-1068',
      'cses-1069',
      'p-tie-a',
      'p-tie-b',
    ]);

    const grouped = groupProblemsByMilestone(problems, topics);
    expect(grouped.map((g) => g.milestoneId)).toEqual(['M0', 'M1', 'M2']);
    expect(grouped.map((g) => g.problems.length)).toEqual([2, 2, 2]);
  });

  it('supports case-insensitive search and needsUpsolve filter combined with existing filters', () => {
    const problems = [
      makeProblem({
        id: 'cses-1068',
        externalId: '1068',
        title: 'Weird Algorithm',
        learningGoal: 'Direct simulation with long long',
        milestoneId: 'M1',
      }),
      makeProblem({
        id: 'cses-1640',
        externalId: '1640',
        title: 'Sum of Two Values',
        learningGoal: 'Two pointers or map lookup',
        milestoneId: 'M3',
      }),
    ];
    const states = new Map([
      ['cses-1068', makeState({ problemId: 'cses-1068', status: 'attempted', needsUpsolve: true })],
      ['cses-1640', makeState({ problemId: 'cses-1640', status: 'solved_with_hint', assistanceType: 'hint', needsUpsolve: false })],
    ]);
    const base = { milestoneId: 'all' as const, topicId: 'all', difficultyBand: 'all' as const, status: 'all' as const };

    expect(filterProblemBank(problems, states, { ...base, search: '  weird ' }).map((p) => p.id)).toEqual(['cses-1068']);
    expect(filterProblemBank(problems, states, { ...base, search: '1640' }).map((p) => p.id)).toEqual(['cses-1640']);
    expect(filterProblemBank(problems, states, { ...base, search: 'MAP LOOKUP' }).map((p) => p.id)).toEqual(['cses-1640']);
    expect(filterProblemBank(problems, states, { ...base, search: 'cses-1068' }).map((p) => p.id)).toEqual(['cses-1068']);
    expect(filterProblemBank(problems, states, { ...base, needsUpsolveOnly: true }).map((p) => p.id)).toEqual(['cses-1068']);
    expect(filterProblemBank(problems, states, { ...base, search: '1640', needsUpsolveOnly: true })).toEqual([]);
  });

  it('computes honest personal problem summary without counting attempted as solved', () => {
    const problems = [
      makeProblem({ id: 'p1' }),
      makeProblem({ id: 'p2' }),
      makeProblem({ id: 'p3' }),
      makeProblem({ id: 'p4' }),
      makeProblem({ id: 'p5' }),
    ];
    const states = new Map([
      ['p1', makeState({ problemId: 'p1', status: 'solved_independently' })],
      ['p2', makeState({ problemId: 'p2', status: 'solved_with_hint', assistanceType: 'hint', needsUpsolve: true })],
      ['p3', makeState({ problemId: 'p3', status: 'solved_after_editorial', assistanceType: 'editorial' })],
      ['p4', makeState({ problemId: 'p4', status: 'attempted', needsUpsolve: true })],
    ]);

    expect(computeProblemBankSummary(problems, states)).toEqual({
      solvedIndependently: 1,
      solvedAssisted: 2,
      needsUpsolve: 2,
    });
  });

  it('derives non-blocking prerequisite readiness cues safely', () => {
    expect(getPrerequisiteReadiness([], new Map())).toBeNull();
    expect(getPrerequisiteReadiness(['t0'], new Map())).toEqual({
      tone: 'neutral',
      label: 'Prerequisites not yet demonstrated',
    });
    expect(
      getPrerequisiteReadiness(
        ['t0', 't1'],
        new Map([
          ['t0', { overallLevel: 3 }],
          ['t1', { overallLevel: 1 }],
        ]),
      ),
    ).toEqual({
      tone: 'warning',
      label: 'Prerequisites developing',
    });
    expect(
      getPrerequisiteReadiness(
        ['t0', 't1'],
        new Map([
          ['t0', { overallLevel: 3 }],
          ['t1', { overallLevel: 4 }],
        ]),
      ),
    ).toEqual({
      tone: 'success',
      label: 'Prerequisites ready',
    });
  });

  it('finds active revision for selected problem while excluding completed and other problems', () => {
    const dueEarly = makeRevision({
      id: 'r-early',
      problemId: 'p1',
      status: 'due',
      dueAt: Date.UTC(2027, 0, 12),
    });
    const snoozedLater = makeRevision({
      id: 'r-late',
      problemId: 'p1',
      status: 'snoozed',
      dueAt: Date.UTC(2027, 0, 20),
    });
    const completed = makeRevision({
      id: 'r-done',
      problemId: 'p1',
      status: 'completed',
      dueAt: Date.UTC(2027, 0, 1),
    });
    const otherProblem = makeRevision({
      id: 'r-other',
      problemId: 'p2',
      status: 'due',
      dueAt: Date.UTC(2027, 0, 5),
    });

    // Empty list
    expect(findActiveRevisionForProblem([], 'p1')).toBeNull();
    // Only completed or other problem
    expect(findActiveRevisionForProblem([completed, otherProblem], 'p1')).toBeNull();
    // Picks earliest active (due/snoozed) item matching p1
    expect(
      findActiveRevisionForProblem([completed, otherProblem, snoozedLater, dueEarly], 'p1')?.id,
    ).toBe('r-early');
    // Still matches snoozed item when it is the only active one
    expect(findActiveRevisionForProblem([completed, snoozedLater], 'p1')?.id).toBe('r-late');
  });

  it('counts only mistakes belonging to the selected problem', () => {
    const mistakes = [
      { problemId: 'p1' },
      { problemId: 'p2' },
      { problemId: 'p1' },
      { problemId: '' }, // topic-only mistake
    ];
    expect(countMistakesForProblem([], 'p1')).toBe(0);
    expect(countMistakesForProblem(mistakes, 'p1')).toBe(2);
    expect(countMistakesForProblem(mistakes, 'p2')).toBe(1);
    expect(countMistakesForProblem(mistakes, 'p3')).toBe(0);
  });
});
