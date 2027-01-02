import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ProblemDrawerPanel } from '../../src/features/academia/ProblemDrawerPanel';
import type {
  ProblemBankItemRecord,
  RevisionItemRecord,
} from '../../src/features/academia/academiaService';

const BASE_PROBLEM: ProblemBankItemRecord = {
  id: 'cses-1754',
  teamId: 'team-local-dev',
  milestoneId: 'M2',
  topicIds: ['m2-complexity-math-patterns'],
  prerequisiteTopicIds: [],
  title: 'Coin Piles',
  platform: 'cses',
  externalId: '1754',
  url: 'https://cses.fi/problemset/task/1754',
  difficultyBand: 'foundational',
  purposeRole: 'guided',
  targetMinutes: 20,
  learningGoal: 'Derive O(1) parity and balance conditions.',
  statement: '',
  inputSpec: '',
  outputSpec: '',
  constraints: '',
  sampleInput: '',
  sampleOutput: '',
  beforeYouSolve: 'Check invariants after each move.',
  hints: ['Each move removes 3 coins.', 'Check balance bounds.'],
  editorialSummary: 'Check sum mod 3 and balance.',
  order: 4,
  createdBy: 'admin',
  createdAt: null,
  updatedAt: null,
  schemaVersion: 1,
};

const ACTIVE_REVISION: RevisionItemRecord = {
  id: 'rev-1',
  ownerUid: 'u1',
  topicId: 'm2-complexity-math-patterns',
  problemId: 'cses-1754',
  intervalDays: 3,
  reviewAt: null,
  dueAt: Date.UTC(2027, 0, 15),
  reviewCount: 1,
  lastOutcome: 'partial',
  status: 'due',
  createdAt: null,
  updatedAt: null,
  schemaVersion: 1,
};

describe('ProblemDrawerPanel conditional revision & mistake button states', () => {
  it('renders empty state buttons when no active revision or mistakes exist', () => {
    const html = renderToStaticMarkup(
      createElement(ProblemDrawerPanel, {
        problem: BASE_PROBLEM,
        state: undefined,
        activeRevision: null,
        mistakeCount: 0,
        onBack: () => {},
        onSaveState: async () => {},
        onAddToRevision: async () => {},
        onOpenReview: () => {},
        onLogMistake: () => {},
        onOpenIndividualPractice: () => {},
      }),
    );

    expect(html).toContain('Add to Revision');
    expect(html).not.toContain('In Revision');
    expect(html).toContain('Log mistake');
    expect(html).not.toContain('Log mistake (');
  });

  it('renders In Revision with formatted due date and Log mistake (N) when populated', () => {
    const html = renderToStaticMarkup(
      createElement(ProblemDrawerPanel, {
        problem: BASE_PROBLEM,
        state: undefined,
        activeRevision: ACTIVE_REVISION,
        mistakeCount: 2,
        onBack: () => {},
        onSaveState: async () => {},
        onAddToRevision: async () => {},
        onOpenReview: () => {},
        onLogMistake: () => {},
        onOpenIndividualPractice: () => {},
      }),
    );

    expect(html).toContain('In Revision · Due 2027-01-15');
    expect(html).not.toContain('Add to Revision');
    expect(html).toContain('Log mistake (2)');
  });
});
