/**
 * Pure UI formatting, filtering, and scheduling-view helpers for CP Academia.
 *
 * Security & dependency boundary:
 * - Zero Firebase, React, or I/O imports.
 * - Reuses authoritative validation and mastery logic from academiaValidation.ts.
 */

import type {
  AcademiaAssessmentRecord,
  AcademiaProblemStateRecord,
  AcademiaProgressRecord,
  CurriculumTopicRecord,
  ProblemBankItemRecord,
  RevisionItemRecord,
} from './academiaService';
import {
  DEFAULT_REVISION_INTERVALS_DAYS,
  MILESTONE_IDS,
  computeHonestOverallLevel,
  deriveAssistedOnly,
  validateRevisionIntervalsDays,
  type AcademiaProblemStatus,
  type AssistanceType,
  type DifficultyBand,
  type LearningResourceKind,
  type MasteryDimensions,
  type MasteryLevel,
  type MilestoneId,
  type MistakeCategory,
  type ProblemPurposeRole,
  type RevisionOutcome,
  type TopicProgressStatus,
} from './academiaValidation';

export const PROBLEM_STATUS_LABELS: Readonly<Record<AcademiaProblemStatus, string>> = {
  not_started: 'Not started',
  attempted: 'Attempted',
  solved_independently: 'Solved independently',
  solved_with_hint: 'Solved with hint',
  solved_after_editorial: 'Solved after editorial',
};

export const ASSISTANCE_TYPE_LABELS: Readonly<Record<AssistanceType, string>> = {
  none: 'None (independent)',
  hint: 'Hint',
  editorial: 'Editorial',
  teammate_walkthrough: 'Teammate walkthrough',
};

export const DIFFICULTY_BAND_LABELS: Readonly<Record<DifficultyBand, string>> = {
  foundational: 'Foundational',
  core: 'Core',
  stretch: 'Stretch',
};

export const PURPOSE_ROLE_LABELS: Readonly<Record<ProblemPurposeRole, string>> = {
  guided: 'Guided practice',
  independent: 'Independent practice',
  challenge: 'Challenge',
};

export function formatTargetMinutes(minutes: number | null | undefined): string | null {
  if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes <= 0) {
    return null;
  }
  return `~${minutes} min`;
}

export const RESOURCE_KIND_LABELS: Readonly<Record<LearningResourceKind, string>> = {
  article: 'Article',
  book_chapter: 'Book chapter',
  reference: 'Reference',
  video: 'Video',
};

export const TOPIC_STATUS_LABELS: Readonly<Record<TopicProgressStatus, string>> = {
  not_started: 'Not started',
  learning: 'Learning',
  assisted: 'Assisted',
  practicing: 'Practicing',
  independent: 'Independent',
  transfer_ready: 'Transfer-ready',
};

export const MASTERY_LEVEL_LABELS: Readonly<Record<MasteryLevel, string>> = {
  0: 'Level 0 — Not demonstrated',
  1: 'Level 1 — Assisted',
  2: 'Level 2 — Developing',
  3: 'Level 3 — Independent',
  4: 'Level 4 — Transfer-ready',
};

export const MISTAKE_CATEGORY_LABELS: Readonly<Record<MistakeCategory, string>> = {
  conceptual_gap: 'Conceptual gap',
  observation_mistake: 'Observation mistake',
  algorithm_selection: 'Algorithm selection',
  complexity_analysis: 'Complexity analysis',
  implementation_bug: 'Implementation bug',
  edge_case: 'Edge case',
  overflow: 'Integer overflow',
  debugging: 'Debugging',
  proof_reasoning: 'Proof / reasoning',
  contest_execution: 'Contest execution',
};

export const REVISION_OUTCOME_LABELS: Readonly<Record<RevisionOutcome, string>> = {
  confident: 'Confident',
  partial: 'Partial',
  still_shaky: 'Still shaky',
};

export const DIMENSION_LABELS: Readonly<Record<keyof MasteryDimensions, string>> = {
  conceptual: 'Conceptual understanding',
  implementation: 'Implementation ability',
  independent: 'Independent solving',
  transfer: 'Transfer ability',
};

/**
 * Valid assistance choices allowed by the v0.2 status ↔ assistance invariants.
 */
export function allowedAssistanceTypesForStatus(
  status: AcademiaProblemStatus,
): readonly AssistanceType[] {
  switch (status) {
    case 'not_started':
    case 'solved_independently':
      return ['none'];
    case 'solved_with_hint':
      return ['hint', 'teammate_walkthrough'];
    case 'solved_after_editorial':
      return ['editorial'];
    case 'attempted':
      return ['none', 'hint', 'editorial', 'teammate_walkthrough'];
  }
}

export function deriveTopicAssistedOnly(
  topicId: string,
  problems: readonly ProblemBankItemRecord[],
  problemStatesById: ReadonlyMap<string, AcademiaProblemStateRecord>,
  assessments: readonly AcademiaAssessmentRecord[],
): boolean {
  const topicProblemIds = new Set(
    problems
      .filter((p) => p.topicIds.includes(topicId))
      .map((p) => p.id),
  );

  const problemEvidence = [...topicProblemIds]
    .map((id) => problemStatesById.get(id))
    .filter((s): s is AcademiaProblemStateRecord => s !== undefined)
    .map((s) => ({
      status: s.status,
      assistanceType: s.assistanceType,
    }));

  const assessmentEvidence = assessments
    .filter((a) => a.kind === 'topic' && a.targetId === topicId)
    .map((a) => ({
      assisted: a.assisted,
      dimensions: a.dimensions,
    }));

  return deriveAssistedOnly(problemEvidence, assessmentEvidence);
}

export function getNextLevelGuidance(
  dimensions: MasteryDimensions,
  assistedOnly: boolean,
): string {
  const level = computeHonestOverallLevel(dimensions, assistedOnly);
  switch (level) {
    case 0:
      return 'Record an initial attempt or topic assessment with positive evidence to move beyond Level 0.';
    case 1:
      return 'Current evidence is assisted-only. Solve at least one problem independently (or record an unassisted assessment) to unlock Level 2+.';
    case 2:
      return 'Reach at least 3/4 on all four dimensions (conceptual, implementation, independent, transfer) with independent evidence to earn Level 3.';
    case 3:
      return 'Reach 4/4 on all four dimensions with consistent transfer evidence to earn Level 4.';
    case 4:
      return 'All four dimensions are at 4/4 with independent evidence (transfer-ready).';
  }
}

export function isRevisionItemEffectivelyDue(
  item: Pick<RevisionItemRecord, 'status' | 'dueAt'>,
  nowMs: number,
): boolean {
  if (item.status === 'completed') return false;
  if (item.status === 'due') return item.dueAt <= nowMs;
  // Snoozed items become effectively due once their due date passes (no cron needed).
  return item.dueAt <= nowMs;
}

export interface PartitionedRevisionItems {
  due: RevisionItemRecord[];
  upcoming: RevisionItemRecord[];
  completed: RevisionItemRecord[];
}

export function partitionRevisionItems(
  items: readonly RevisionItemRecord[],
  nowMs: number = Date.now(),
): PartitionedRevisionItems {
  const due: RevisionItemRecord[] = [];
  const upcoming: RevisionItemRecord[] = [];
  const completed: RevisionItemRecord[] = [];

  for (const item of items) {
    if (item.status === 'completed') {
      completed.push(item);
    } else if (isRevisionItemEffectivelyDue(item, nowMs)) {
      due.push(item);
    } else {
      upcoming.push(item);
    }
  }

  due.sort((a, b) => a.dueAt - b.dueAt);
  upcoming.sort((a, b) => a.dueAt - b.dueAt);
  completed.sort((a, b) => (b.updatedAt ?? b.dueAt) - (a.updatedAt ?? a.dueAt));

  return { due, upcoming, completed };
}

export interface ProblemBankFilters {
  milestoneId: 'all' | MilestoneId;
  topicId: 'all' | string;
  difficultyBand: 'all' | DifficultyBand;
  status: 'all' | AcademiaProblemStatus;
  search?: string;
  needsUpsolveOnly?: boolean;
}

export function filterProblemBank(
  problems: readonly ProblemBankItemRecord[],
  problemStatesById: ReadonlyMap<string, AcademiaProblemStateRecord>,
  filters: ProblemBankFilters,
): ProblemBankItemRecord[] {
  const query = (filters.search ?? '').trim().toLowerCase();
  return problems.filter((p) => {
    if (filters.milestoneId !== 'all' && p.milestoneId !== filters.milestoneId) {
      return false;
    }
    if (filters.topicId !== 'all' && !p.topicIds.includes(filters.topicId)) {
      return false;
    }
    if (
      filters.difficultyBand !== 'all' &&
      p.difficultyBand !== filters.difficultyBand
    ) {
      return false;
    }
    const state = problemStatesById.get(p.id);
    if (filters.status !== 'all') {
      const currentStatus = state?.status ?? 'not_started';
      if (currentStatus !== filters.status) {
        return false;
      }
    }
    if (filters.needsUpsolveOnly && state?.needsUpsolve !== true) {
      return false;
    }
    if (query.length > 0) {
      const haystack = [
        p.title,
        p.id,
        p.externalId,
        p.learningGoal,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });
}

const MILESTONE_ORDER_INDEX: Readonly<Record<MilestoneId, number>> = Object.fromEntries(
  MILESTONE_IDS.map((m, i) => [m, i]),
) as Record<MilestoneId, number>;

/**
 * Deterministic milestone-first ordering:
 * 1. Milestone index (M0 -> M7)
 * 2. Primary topic order (if known)
 * 3. Problem order
 * 4. Title then ID (stable tie-breaker)
 */
export function sortProblemBank(
  problems: readonly ProblemBankItemRecord[],
  topics: readonly Pick<CurriculumTopicRecord, 'id' | 'order'>[],
): ProblemBankItemRecord[] {
  const topicOrder = new Map(topics.map((t) => [t.id, t.order]));
  const primaryTopicOrder = (p: ProblemBankItemRecord): number => {
    const first = p.topicIds[0];
    if (!first) return Number.MAX_SAFE_INTEGER;
    return topicOrder.get(first) ?? Number.MAX_SAFE_INTEGER;
  };

  return [...problems].sort((a, b) => {
    const mDiff =
      (MILESTONE_ORDER_INDEX[a.milestoneId] ?? Number.MAX_SAFE_INTEGER) -
      (MILESTONE_ORDER_INDEX[b.milestoneId] ?? Number.MAX_SAFE_INTEGER);
    if (mDiff !== 0) return mDiff;

    const tDiff = primaryTopicOrder(a) - primaryTopicOrder(b);
    if (tDiff !== 0) return tDiff;

    const oDiff = a.order - b.order;
    if (oDiff !== 0) return oDiff;

    const titleDiff = a.title.localeCompare(b.title);
    if (titleDiff !== 0) return titleDiff;

    return a.id.localeCompare(b.id);
  });
}

export interface MilestoneProblemGroup {
  milestoneId: MilestoneId;
  problems: ProblemBankItemRecord[];
}

export function groupProblemsByMilestone(
  problems: readonly ProblemBankItemRecord[],
  topics: readonly Pick<CurriculumTopicRecord, 'id' | 'order'>[],
): MilestoneProblemGroup[] {
  const sorted = sortProblemBank(problems, topics);
  const buckets = new Map<MilestoneId, ProblemBankItemRecord[]>();
  for (const p of sorted) {
    const list = buckets.get(p.milestoneId) ?? [];
    list.push(p);
    buckets.set(p.milestoneId, list);
  }
  return MILESTONE_IDS.filter((m) => buckets.has(m)).map((m) => ({
    milestoneId: m,
    problems: buckets.get(m)!,
  }));
}

export interface ProblemBankSummary {
  solvedIndependently: number;
  solvedAssisted: number;
  needsUpsolve: number;
}

/**
 * Computes compact personal counts strictly from the current user's private states.
 * Never counts `attempted` as solved.
 */
export function computeProblemBankSummary(
  problems: readonly Pick<ProblemBankItemRecord, 'id'>[],
  problemStatesById: ReadonlyMap<string, AcademiaProblemStateRecord>,
): ProblemBankSummary {
  let solvedIndependently = 0;
  let solvedAssisted = 0;
  let needsUpsolve = 0;

  for (const p of problems) {
    const state = problemStatesById.get(p.id);
    if (!state) continue;
    if (state.status === 'solved_independently') {
      solvedIndependently++;
    } else if (
      state.status === 'solved_with_hint' ||
      state.status === 'solved_after_editorial'
    ) {
      solvedAssisted++;
    }
    if (state.needsUpsolve === true) {
      needsUpsolve++;
    }
  }

  return { solvedIndependently, solvedAssisted, needsUpsolve };
}

export interface PrerequisiteReadiness {
  tone: 'neutral' | 'warning' | 'success';
  label: string;
}

/**
 * Non-blocking readiness cue derived strictly from existing private topic progress.
 */
export function getPrerequisiteReadiness(
  prerequisiteTopicIds: readonly string[],
  progressByTopicId: ReadonlyMap<string, Pick<AcademiaProgressRecord, 'overallLevel'>>,
): PrerequisiteReadiness | null {
  if (prerequisiteTopicIds.length === 0) return null;
  let readyCount = 0;
  let anyProgress = false;

  for (const tid of prerequisiteTopicIds) {
    const level = progressByTopicId.get(tid)?.overallLevel ?? 0;
    if (level > 0) anyProgress = true;
    if (level >= 3) readyCount++;
  }

  if (readyCount === prerequisiteTopicIds.length) {
    return { tone: 'success', label: 'Prerequisites ready' };
  }
  if (!anyProgress) {
    return { tone: 'neutral', label: 'Prerequisites not yet demonstrated' };
  }
  return { tone: 'warning', label: 'Prerequisites developing' };
}

export function parseRevisionIntervalsInput(
  raw: string,
): { intervals: number[]; error: null } | { intervals: null; error: string } {
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (parts.length === 0) {
    return { intervals: null, error: 'Enter at least one interval in days.' };
  }

  const parsed: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      return {
        intervals: null,
        error: `"${part}" is not a positive whole number of days.`,
      };
    }
    parsed.push(Number(part));
  }

  const err = validateRevisionIntervalsDays(parsed);
  if (err !== null) {
    return { intervals: null, error: err };
  }
  return { intervals: parsed, error: null };
}

export function formatRevisionIntervals(
  intervals: readonly number[] = DEFAULT_REVISION_INTERVALS_DAYS,
): string {
  return intervals.join(', ');
}

export function formatUtcDate(ms: number | null): string {
  if (ms === null) return '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(0, 10);
}

export function parseDateInputToUtcMs(dateStr: string): number | null {
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const ms = Date.parse(`${trimmed}T00:00:00.000Z`);
  return Number.isNaN(ms) ? null : ms;
}

export function findActiveRevisionForProblem(
  revisions: readonly RevisionItemRecord[],
  problemId: string,
): RevisionItemRecord | null {
  let best: RevisionItemRecord | null = null;
  for (const r of revisions) {
    if (r.problemId !== problemId || r.status === 'completed') {
      continue;
    }
    if (best === null || (r.dueAt ?? Number.POSITIVE_INFINITY) < (best.dueAt ?? Number.POSITIVE_INFINITY)) {
      best = r;
    }
  }
  return best;
}

export function countMistakesForProblem(
  mistakes: readonly { readonly problemId: string }[],
  problemId: string,
): number {
  let count = 0;
  for (const m of mistakes) {
    if (m.problemId === problemId) {
      count += 1;
    }
  }
  return count;
}

export function getAcademiaErrorMessage(err: unknown, fallback: string): string {
  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'permission-denied'
  ) {
    return 'Permission denied by Firestore Security Rules. Verify you are signed in as an active member with the required role.';
  }
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}
