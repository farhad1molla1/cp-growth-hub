/**
 * Pure types, schema constants, validators, DAG checks, mastery calculations,
 * and revision interval helpers for CP Academia (v0.2 Foundation — M-A).
 *
 * Security & dependency boundary:
 * - Zero Firebase, React, or I/O imports.
 * - No Firestore Timestamp arithmetic or server clock assumptions.
 * - Client helpers do NOT replace Firestore Security Rules.
 */

// ---------------------------------------------------------------------------
// Milestones & Curriculum DAG
// ---------------------------------------------------------------------------

export type MilestoneId = 'M0' | 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6' | 'M7';

export const MILESTONE_IDS: readonly MilestoneId[] = [
  'M0',
  'M1',
  'M2',
  'M3',
  'M4',
  'M5',
  'M6',
  'M7',
] as const;

export interface MilestoneMeta {
  id: MilestoneId;
  title: string;
  order: number;
  recommendedPrerequisites: readonly MilestoneId[];
}

export const MILESTONE_CATALOG: Readonly<Record<MilestoneId, MilestoneMeta>> = {
  M0: {
    id: 'M0',
    title: 'Programming Readiness',
    order: 0,
    recommendedPrerequisites: [],
  },
  M1: {
    id: 'M1',
    title: 'Programming Fluency',
    order: 1,
    recommendedPrerequisites: ['M0'],
  },
  M2: {
    id: 'M2',
    title: 'Mathematics & Complexity',
    order: 2,
    recommendedPrerequisites: ['M1'],
  },
  M3: {
    id: 'M3',
    title: 'Array & String Techniques',
    order: 3,
    recommendedPrerequisites: ['M2'],
  },
  M4: {
    id: 'M4',
    title: 'Algorithmic Thinking',
    order: 4,
    recommendedPrerequisites: ['M3'],
  },
  M5: {
    id: 'M5',
    title: 'Core Data Structures',
    order: 5,
    recommendedPrerequisites: ['M1', 'M2', 'M3'],
  },
  M6: {
    id: 'M6',
    title: 'Graphs & Trees',
    order: 6,
    recommendedPrerequisites: ['M5'],
  },
  M7: {
    id: 'M7',
    title: 'Dynamic Programming',
    order: 7,
    recommendedPrerequisites: ['M4'],
  },
};

export function isMilestoneId(value: unknown): value is MilestoneId {
  return (
    typeof value === 'string' &&
    (MILESTONE_IDS as readonly string[]).includes(value)
  );
}

export interface TopicGraphNode {
  id: string;
  prerequisiteTopicIds: readonly string[];
}

export const TOPIC_TITLE_MAX = 120;
export const TOPIC_SUMMARY_MAX = 600;
export const TOPIC_PREREQUISITES_MAX = 10;
export const PROBLEM_TOPIC_IDS_MIN = 1;
export const PROBLEM_TOPIC_IDS_MAX = 6;
export const PROBLEM_TITLE_MAX = 160;
export const PROBLEM_EXTERNAL_ID_MAX = 40;
export const PROBLEM_URL_MAX = 500;
export const PROBLEM_LEARNING_GOAL_MAX = 300;
export const PROBLEM_STATEMENT_MAX = 4000;
export const PROBLEM_SPEC_MAX = 1000;
export const PROBLEM_SAMPLE_MAX = 1000;
export const PROBLEM_TARGET_MINUTES_MIN = 1;
export const PROBLEM_TARGET_MINUTES_MAX = 600;
export const PROBLEM_BEFORE_YOU_SOLVE_MAX = 1500;
export const PROBLEM_HINTS_MAX = 5;
export const PROBLEM_HINT_MAX = 500;
export const PROBLEM_EDITORIAL_SUMMARY_MAX = 3000;
export const RESOURCE_TITLE_MAX = 160;
export const RESOURCE_URL_MAX = 500;
export const PRIVATE_NOTE_MAX = 1000;
export const PROBLEM_EXPLANATION_MAX = 2000;
export const UPSOLVE_CODE_MAX = 20000;
export const MISTAKE_SUMMARY_MAX = 200;
export const MISTAKE_LESSON_MAX = 1000;
export const MISTAKE_SECONDARY_MAX = 3;
export const PROBLEM_MISTAKE_CATEGORIES_MAX = 5;
export const ASSESSMENT_REFLECTION_MAX = 1000;

export type DifficultyBand = 'foundational' | 'core' | 'stretch';
export const DIFFICULTY_BANDS: readonly DifficultyBand[] = [
  'foundational',
  'core',
  'stretch',
] as const;

export type ProblemPurposeRole = 'guided' | 'independent' | 'challenge';
export const PROBLEM_PURPOSE_ROLES: readonly ProblemPurposeRole[] = [
  'guided',
  'independent',
  'challenge',
] as const;

export type LearningResourceKind =
  | 'article'
  | 'book_chapter'
  | 'reference'
  | 'video';
export const LEARNING_RESOURCE_KINDS: readonly LearningResourceKind[] = [
  'article',
  'book_chapter',
  'reference',
  'video',
] as const;

export function isDifficultyBand(value: unknown): value is DifficultyBand {
  return value === 'foundational' || value === 'core' || value === 'stretch';
}

export function isProblemPurposeRole(value: unknown): value is ProblemPurposeRole {
  return value === 'guided' || value === 'independent' || value === 'challenge';
}

export function validateProblemHints(hints: unknown): string | null {
  if (!Array.isArray(hints)) {
    return 'Hints must be a list of strings.';
  }
  if (hints.length > PROBLEM_HINTS_MAX) {
    return `At most ${PROBLEM_HINTS_MAX} progressive hints are allowed.`;
  }
  for (let i = 0; i < hints.length; i++) {
    const err = validateAcademiaText(hints[i], {
      minLength: 1,
      maxLength: PROBLEM_HINT_MAX,
      requireNonBlank: true,
      rejectRawHtml: true,
    });
    if (err !== null) {
      return `Hint ${i + 1}: ${err}`;
    }
  }
  return null;
}

export function isLearningResourceKind(
  value: unknown,
): value is LearningResourceKind {
  return (
    value === 'article' ||
    value === 'book_chapter' ||
    value === 'reference' ||
    value === 'video'
  );
}

/**
 * Detects whether adding/updating a topic graph introduces any cycle (including
 * self-dependency). Returns `true` if at least one cycle exists.
 */
export function hasPrerequisiteCycle(
  nodes: readonly TopicGraphNode[],
): boolean {
  const adj = new Map<string, readonly string[]>();
  for (const node of nodes) {
    adj.set(node.id, node.prerequisiteTopicIds);
  }

  // 0 = unvisited, 1 = visiting (on stack), 2 = visited (clean)
  const state = new Map<string, 0 | 1 | 2>();

  const dfs = (id: string): boolean => {
    const current = state.get(id) ?? 0;
    if (current === 1) return true;
    if (current === 2) return false;

    state.set(id, 1);
    const prereqs = adj.get(id) ?? [];
    for (const prereqId of prereqs) {
      if (prereqId === id) return true;
      if (adj.has(prereqId) && dfs(prereqId)) {
        return true;
      }
    }
    state.set(id, 2);
    return false;
  };

  for (const node of nodes) {
    if ((state.get(node.id) ?? 0) === 0 && dfs(node.id)) {
      return true;
    }
  }
  return false;
}

/**
 * Validates prerequisite references for a single topic against existing topic IDs.
 * Returns an error message string when invalid, or `null` when valid.
 */
export function validateTopicPrerequisites(
  topicId: string,
  prerequisiteTopicIds: readonly string[],
  existingNodes: readonly TopicGraphNode[],
): string | null {
  if (!topicId.trim()) {
    return 'Topic ID is required.';
  }
  if (prerequisiteTopicIds.length > TOPIC_PREREQUISITES_MAX) {
    return `A topic can have at most ${TOPIC_PREREQUISITES_MAX} prerequisites.`;
  }

  const knownIds = new Set(existingNodes.map((n) => n.id));
  const seen = new Set<string>();

  for (const prereqId of prerequisiteTopicIds) {
    if (typeof prereqId !== 'string' || !prereqId.trim()) {
      return 'Prerequisite topic IDs must be non-empty strings.';
    }
    if (prereqId === topicId) {
      return 'A topic cannot depend on itself.';
    }
    if (seen.has(prereqId)) {
      return 'Duplicate prerequisite topic IDs are not allowed.';
    }
    if (!knownIds.has(prereqId)) {
      return `Unknown prerequisite topic ID: ${prereqId}.`;
    }
    seen.add(prereqId);
  }

  const candidateNodes: TopicGraphNode[] = [
    ...existingNodes.filter((n) => n.id !== topicId),
    { id: topicId, prerequisiteTopicIds },
  ];
  if (hasPrerequisiteCycle(candidateNodes)) {
    return 'Prerequisite relationship would create a cycle in the curriculum graph.';
  }

  return null;
}

// ---------------------------------------------------------------------------
// Problem Statuses & Assistance Invariants
// ---------------------------------------------------------------------------

export type AcademiaProblemStatus =
  | 'not_started'
  | 'attempted'
  | 'solved_independently'
  | 'solved_with_hint'
  | 'solved_after_editorial';

export const ACADEMIA_PROBLEM_STATUSES: readonly AcademiaProblemStatus[] = [
  'not_started',
  'attempted',
  'solved_independently',
  'solved_with_hint',
  'solved_after_editorial',
] as const;

export type AssistanceType =
  | 'none'
  | 'hint'
  | 'editorial'
  | 'teammate_walkthrough';

export const ASSISTANCE_TYPES: readonly AssistanceType[] = [
  'none',
  'hint',
  'editorial',
  'teammate_walkthrough',
] as const;

export function isAcademiaProblemStatus(
  value: unknown,
): value is AcademiaProblemStatus {
  return (
    value === 'not_started' ||
    value === 'attempted' ||
    value === 'solved_independently' ||
    value === 'solved_with_hint' ||
    value === 'solved_after_editorial'
  );
}

export function isAssistanceType(value: unknown): value is AssistanceType {
  return (
    value === 'none' ||
    value === 'hint' ||
    value === 'editorial' ||
    value === 'teammate_walkthrough'
  );
}

/**
 * Validates the exact approved status ↔ assistanceType invariants:
 * - `solved_independently` requires `none`
 * - `solved_with_hint` accepts `hint` or `teammate_walkthrough`
 * - `solved_after_editorial` requires `editorial`
 * - `not_started` requires `none`
 * - `attempted` accepts any valid assistanceType (never counts as independent)
 */
export function isValidStatusAssistancePair(
  status: unknown,
  assistanceType: unknown,
): boolean {
  if (!isAcademiaProblemStatus(status) || !isAssistanceType(assistanceType)) {
    return false;
  }

  switch (status) {
    case 'not_started':
    case 'solved_independently':
      return assistanceType === 'none';
    case 'solved_with_hint':
      return (
        assistanceType === 'hint' || assistanceType === 'teammate_walkthrough'
      );
    case 'solved_after_editorial':
      return assistanceType === 'editorial';
    case 'attempted':
      return true;
  }
}

export function isSolvedProblemStatus(status: AcademiaProblemStatus): boolean {
  return (
    status === 'solved_independently' ||
    status === 'solved_with_hint' ||
    status === 'solved_after_editorial'
  );
}

// ---------------------------------------------------------------------------
// Mistake Taxonomy (10 Categories)
// ---------------------------------------------------------------------------

export type MistakeCategory =
  | 'conceptual_gap'
  | 'observation_mistake'
  | 'algorithm_selection'
  | 'complexity_analysis'
  | 'implementation_bug'
  | 'edge_case'
  | 'overflow'
  | 'debugging'
  | 'proof_reasoning'
  | 'contest_execution';

export const MISTAKE_CATEGORIES: readonly MistakeCategory[] = [
  'conceptual_gap',
  'observation_mistake',
  'algorithm_selection',
  'complexity_analysis',
  'implementation_bug',
  'edge_case',
  'overflow',
  'debugging',
  'proof_reasoning',
  'contest_execution',
] as const;

export function isMistakeCategory(value: unknown): value is MistakeCategory {
  return (
    typeof value === 'string' &&
    (MISTAKE_CATEGORIES as readonly string[]).includes(value)
  );
}

export function validateMistakeCategories(
  categories: readonly string[],
  maxCount: number = PROBLEM_MISTAKE_CATEGORIES_MAX,
  primaryCategory?: MistakeCategory,
): string | null {
  if (categories.length > maxCount) {
    return `At most ${maxCount} mistake categories are allowed.`;
  }
  const seen = new Set<string>();
  for (const cat of categories) {
    if (!isMistakeCategory(cat)) {
      return `Invalid mistake category: ${cat}.`;
    }
    if (primaryCategory !== undefined && cat === primaryCategory) {
      return 'Secondary mistake categories must not repeat the primary category.';
    }
    if (seen.has(cat)) {
      return 'Duplicate mistake categories are not allowed.';
    }
    seen.add(cat);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Mastery Framework (4 Dimensions, Levels 0–4)
// ---------------------------------------------------------------------------

export type MasteryDimensionScore = 0 | 1 | 2 | 3 | 4;
export type MasteryLevel = 0 | 1 | 2 | 3 | 4;

export interface MasteryDimensions {
  conceptual: MasteryDimensionScore;
  implementation: MasteryDimensionScore;
  independent: MasteryDimensionScore;
  transfer: MasteryDimensionScore;
}

export type TopicProgressStatus =
  | 'not_started'
  | 'learning'
  | 'assisted'
  | 'practicing'
  | 'independent'
  | 'transfer_ready';

export const TOPIC_PROGRESS_STATUSES: readonly TopicProgressStatus[] = [
  'not_started',
  'learning',
  'assisted',
  'practicing',
  'independent',
  'transfer_ready',
] as const;

export type AssessmentKind = 'topic' | 'milestone';

export interface ProblemEvidenceItem {
  status: AcademiaProblemStatus;
  assistanceType: AssistanceType;
}

export interface AssessmentEvidenceItem {
  assisted: boolean;
  dimensions: MasteryDimensions;
}

export function isValidMasteryScore(
  value: unknown,
): value is MasteryDimensionScore {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 4
  );
}

export function isValidMasteryDimensions(
  value: unknown,
): value is MasteryDimensions {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    isValidMasteryScore(r['conceptual']) &&
    isValidMasteryScore(r['implementation']) &&
    isValidMasteryScore(r['independent']) &&
    isValidMasteryScore(r['transfer'])
  );
}

export function hasAnyPositiveDimension(dimensions: MasteryDimensions): boolean {
  return (
    dimensions.conceptual > 0 ||
    dimensions.implementation > 0 ||
    dimensions.independent > 0 ||
    dimensions.transfer > 0
  );
}

/**
 * Derives whether a topic's meaningful evidence is strictly assisted-only.
 * - Assisted evidence: `solved_with_hint`, `solved_after_editorial`, any record
 *   with `assistanceType` in `['hint', 'editorial', 'teammate_walkthrough']`,
 *   or assessments with `assisted === true` (and positive dimension evidence).
 * - Independent evidence: `solved_independently` (with `assistanceType === 'none'`),
 *   or unassisted assessments (`assisted === false`) with at least one dimension > 0.
 * - Returns `true` ONLY when meaningful evidence exists and ALL of it is assisted.
 * - Non-solved statuses never count as independent evidence.
 */
export function deriveAssistedOnly(
  problemEvidence: readonly ProblemEvidenceItem[],
  assessmentEvidence: readonly AssessmentEvidenceItem[],
): boolean {
  let hasAssisted = false;
  let hasIndependent = false;

  for (const item of problemEvidence) {
    if (!isValidStatusAssistancePair(item.status, item.assistanceType)) {
      continue;
    }
    if (
      item.status === 'solved_independently' &&
      item.assistanceType === 'none'
    ) {
      hasIndependent = true;
    } else if (
      item.status === 'solved_with_hint' ||
      item.status === 'solved_after_editorial' ||
      item.assistanceType === 'hint' ||
      item.assistanceType === 'editorial' ||
      item.assistanceType === 'teammate_walkthrough'
    ) {
      hasAssisted = true;
    }
  }

  for (const assessment of assessmentEvidence) {
    if (!hasAnyPositiveDimension(assessment.dimensions)) {
      continue;
    }
    if (assessment.assisted) {
      hasAssisted = true;
    } else {
      hasIndependent = true;
    }
  }

  if (!hasAssisted && !hasIndependent) {
    return false;
  }
  return hasAssisted && !hasIndependent;
}

/**
 * Computes honest overall mastery level (0–4):
 * - All 4 dimensions == 0 -> Level 0 (Not demonstrated)
 * - `assistedOnly === true` -> Level 1 (Assisted; never independent mastery)
 * - All 4 dimensions == 4 -> Level 4 (Transfer-ready)
 * - All 4 dimensions >= 3 -> Level 3 (Independent)
 * - Otherwise -> Level 2 (Developing independence)
 */
export function computeHonestOverallLevel(
  dimensions: MasteryDimensions,
  assistedOnly: boolean,
): MasteryLevel {
  if (!hasAnyPositiveDimension(dimensions)) {
    return 0;
  }
  if (assistedOnly) {
    return 1;
  }
  const scores = [
    dimensions.conceptual,
    dimensions.implementation,
    dimensions.independent,
    dimensions.transfer,
  ];
  if (scores.every((s) => s === 4)) {
    return 4;
  }
  if (scores.every((s) => s >= 3)) {
    return 3;
  }
  return 2;
}

// ---------------------------------------------------------------------------
// Revision Scheduling (Pure Interval Math — No Timestamps)
// ---------------------------------------------------------------------------

export type RevisionOutcome = 'confident' | 'partial' | 'still_shaky';
export type RevisionItemStatus = 'due' | 'completed' | 'snoozed';

export const DEFAULT_REVISION_INTERVALS_DAYS: readonly number[] = [
  1, 3, 7, 14, 30, 60,
] as const;

export const REVISION_INTERVALS_MIN_LEN = 1;
export const REVISION_INTERVALS_MAX_LEN = 8;
export const REVISION_INTERVAL_MIN_DAYS = 1;
export const REVISION_INTERVAL_MAX_DAYS = 90;

export function isRevisionOutcome(value: unknown): value is RevisionOutcome {
  return (
    value === 'confident' || value === 'partial' || value === 'still_shaky'
  );
}

export function isRevisionItemStatus(
  value: unknown,
): value is RevisionItemStatus {
  return value === 'due' || value === 'completed' || value === 'snoozed';
}

export function validateRevisionIntervalsDays(
  intervals: unknown,
): string | null {
  if (!Array.isArray(intervals)) {
    return 'Revision intervals must be an array of numbers.';
  }
  if (
    intervals.length < REVISION_INTERVALS_MIN_LEN ||
    intervals.length > REVISION_INTERVALS_MAX_LEN
  ) {
    return `Provide between ${REVISION_INTERVALS_MIN_LEN} and ${REVISION_INTERVALS_MAX_LEN} revision intervals.`;
  }

  let prev = 0;
  for (const val of intervals) {
    if (
      typeof val !== 'number' ||
      !Number.isFinite(val) ||
      !Number.isInteger(val)
    ) {
      return 'Each revision interval must be a whole number of days.';
    }
    if (val < REVISION_INTERVAL_MIN_DAYS || val > REVISION_INTERVAL_MAX_DAYS) {
      return `Each revision interval must be between ${REVISION_INTERVAL_MIN_DAYS} and ${REVISION_INTERVAL_MAX_DAYS} days.`;
    }
    if (val <= prev) {
      return 'Revision intervals must be strictly ascending.';
    }
    prev = val;
  }

  return null;
}

export function getInitialRevisionIntervalDays(
  configuredIntervals: readonly number[] = DEFAULT_REVISION_INTERVALS_DAYS,
): number {
  const err = validateRevisionIntervalsDays(configuredIntervals);
  const seq = err === null ? configuredIntervals : DEFAULT_REVISION_INTERVALS_DAYS;
  return seq[0]!;
}

/**
 * Deterministic next-interval selection without requiring the current interval
 * to exist in the newly configured sequence:
 * - `confident`: smallest configured interval strictly greater than `currentIntervalDays`;
 *   clamps to the largest configured interval if none exists.
 * - `partial`: retains `currentIntervalDays` (clamped safely to 1..90).
 * - `still_shaky`: resets to the first configured interval.
 */
export function nextRevisionIntervalDays(
  currentIntervalDays: number,
  outcome: RevisionOutcome,
  configuredIntervals: readonly number[] = DEFAULT_REVISION_INTERVALS_DAYS,
): number {
  const err = validateRevisionIntervalsDays(configuredIntervals);
  const seq = err === null ? configuredIntervals : DEFAULT_REVISION_INTERVALS_DAYS;

  if (outcome === 'still_shaky') {
    return seq[0]!;
  }

  if (outcome === 'partial') {
    if (
      !Number.isInteger(currentIntervalDays) ||
      currentIntervalDays < REVISION_INTERVAL_MIN_DAYS
    ) {
      return seq[0]!;
    }
    return Math.min(currentIntervalDays, REVISION_INTERVAL_MAX_DAYS);
  }

  // outcome === 'confident'
  for (const interval of seq) {
    if (interval > currentIntervalDays) {
      return interval;
    }
  }
  return seq[seq.length - 1]!;
}

// ---------------------------------------------------------------------------
// Safe Text, Markdown & URL Validation (No Renderer / No Dependencies)
// ---------------------------------------------------------------------------

/**
 * Detects raw HTML tags while allowing normal math comparisons (e.g. `a < b`)
 * and C++ template syntax inside fenced or inline code spans (e.g. `` `vector<int>` ``).
 */
const CODE_BLOCK_OR_SPAN_PATTERN = /```[\s\S]*?```|`[^`\n]+`/g;
const RAW_HTML_TAG_PATTERN = /<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s[^>]*)?\/?>/;

export function containsRawHtml(value: string): boolean {
  const withoutCode = value.replace(CODE_BLOCK_OR_SPAN_PATTERN, '');
  return RAW_HTML_TAG_PATTERN.test(withoutCode);
}

export interface TextValidationOptions {
  minLength?: number;
  maxLength: number;
  requireNonBlank?: boolean;
  rejectRawHtml?: boolean;
}

export function validateAcademiaText(
  value: unknown,
  options: TextValidationOptions,
): string | null {
  if (typeof value !== 'string') {
    return 'Expected text value.';
  }
  const minLen = options.minLength ?? 0;
  if (value.length < minLen) {
    return `Text must be at least ${minLen} characters.`;
  }
  if (value.length > options.maxLength) {
    return `Text must be at most ${options.maxLength} characters.`;
  }
  if (options.requireNonBlank && value.trim().length === 0) {
    return 'Text cannot be blank.';
  }
  if (options.rejectRawHtml && containsRawHtml(value)) {
    return 'Raw HTML is not allowed. Use plain text or safe Markdown.';
  }
  return null;
}

export function isValidAcademiaUrl(
  value: unknown,
  required: boolean = false,
  maxLength: number = PROBLEM_URL_MAX,
): boolean {
  if (typeof value !== 'string') return false;
  if (value.length === 0) return !required;
  if (value.length > maxLength) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
