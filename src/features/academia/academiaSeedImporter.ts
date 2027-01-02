/**
 * Safe, non-overwriting CP Academia Curriculum Seed Importer (local/emulator).
 *
 * Security & architecture boundaries:
 * - Zero service-account keys, zero Admin SDK, zero Rules bypass.
 * - Reuses existing `academiaService.ts` and `academiaValidation.ts`.
 * - Default mode is strictly `'dry-run'` (performs zero Firestore writes).
 * - Never overwrites existing documents; content mismatches are reported as
 *   blocking conflicts requiring explicit human review.
 * - Refuses production project IDs (`cp-growth-hub`) and non-emulator targets.
 * - Operations are NOT transactional/atomic across documents; partial failures
 *   are reported transparently so subsequent runs resume safely.
 */

import type { Firestore } from 'firebase/firestore';
import {
  isChallengePlatform,
  type ChallengePlatform,
} from '../challenges/challengeValidation';
import { isLocalHost } from '../../lib/firebase/config';
import {
  createTopicLesson,
  getTopicLesson,
  type AcademiaLessonInput,
  type AcademiaLessonRecord,
} from './academiaLessonService';
import { validateLessonInput } from './academiaLessonValidation';
import {
  createCurriculumTopic,
  createLearningResource,
  createProblemBankItem,
  getCurriculumTopic,
  getLearningResource,
  getProblemBankItem,
  type CurriculumTopicInput,
  type CurriculumTopicRecord,
  type LearningResourceInput,
  type LearningResourceRecord,
  type ProblemBankItemInput,
  type ProblemBankItemRecord,
} from './academiaService';
import {
  PROBLEM_BEFORE_YOU_SOLVE_MAX,
  PROBLEM_EDITORIAL_SUMMARY_MAX,
  PROBLEM_EXTERNAL_ID_MAX,
  PROBLEM_LEARNING_GOAL_MAX,
  PROBLEM_SAMPLE_MAX,
  PROBLEM_SPEC_MAX,
  PROBLEM_STATEMENT_MAX,
  PROBLEM_TARGET_MINUTES_MAX,
  PROBLEM_TARGET_MINUTES_MIN,
  PROBLEM_TITLE_MAX,
  PROBLEM_TOPIC_IDS_MAX,
  PROBLEM_TOPIC_IDS_MIN,
  PROBLEM_URL_MAX,
  RESOURCE_TITLE_MAX,
  RESOURCE_URL_MAX,
  TOPIC_PREREQUISITES_MAX,
  TOPIC_SUMMARY_MAX,
  TOPIC_TITLE_MAX,
  hasPrerequisiteCycle,
  isDifficultyBand,
  isLearningResourceKind,
  isMilestoneId,
  isProblemPurposeRole,
  isValidAcademiaUrl,
  validateAcademiaText,
  validateProblemHints,
  type DifficultyBand,
  type LearningResourceKind,
} from './academiaValidation';

export const PRODUCTION_PROJECT_ID = 'cp-growth-hub';

export type SeedImportMode = 'dry-run' | 'import';
export type SeedCollectionName =
  | 'curriculumTopics'
  | 'problemBank'
  | 'learningResources'
  | 'lessons';
export type SeedItemOutcome =
  | 'create'
  | 'would_create'
  | 'unchanged'
  | 'conflict'
  | 'invalid'
  | 'error';

export interface SeedTopicEntry extends CurriculumTopicInput {
  id: string;
}

export interface SeedProblemEntry extends ProblemBankItemInput {
  id: string;
}

export interface SeedResourceEntry extends LearningResourceInput {
  id: string;
}

export interface SeedLessonEntry extends AcademiaLessonInput {
  id: string;
  topicId: string;
}

export interface AcademiaSeedPackage {
  topics: readonly SeedTopicEntry[];
  problems: readonly SeedProblemEntry[];
  resources: readonly SeedResourceEntry[];
  lessons?: readonly SeedLessonEntry[];
}

export interface SeedValidationIssue {
  collection: SeedCollectionName;
  id: string;
  code:
    | 'duplicate_id'
    | 'invalid_field'
    | 'unsupported_field'
    | 'missing_reference'
    | 'cycle';
  message: string;
}

export interface SeedValidationResult {
  valid: boolean;
  issues: SeedValidationIssue[];
}

export interface SeedTargetConfig {
  projectId: string;
  useEmulators: boolean;
  emulatorHost?: string;
}

export interface SeedImportItemResult {
  collection: SeedCollectionName;
  id: string;
  outcome: SeedItemOutcome;
  detail?: string;
}

export interface SeedImportSummary {
  mode: SeedImportMode;
  ok: boolean;
  validationIssues: SeedValidationIssue[];
  counts: {
    examined: number;
    created: number;
    wouldCreate: number;
    unchanged: number;
    conflicts: number;
    invalid: number;
    errors: number;
  };
  items: SeedImportItemResult[];
}

const ALLOWED_TOPIC_KEYS = new Set([
  'id',
  'milestoneId',
  'title',
  'summary',
  'prerequisiteTopicIds',
  'order',
]);
const ALLOWED_PROBLEM_KEYS = new Set([
  'id',
  'milestoneId',
  'topicIds',
  'prerequisiteTopicIds',
  'title',
  'platform',
  'externalId',
  'url',
  'difficultyBand',
  'learningGoal',
  'statement',
  'inputSpec',
  'outputSpec',
  'constraints',
  'sampleInput',
  'sampleOutput',
  'purposeRole',
  'targetMinutes',
  'beforeYouSolve',
  'hints',
  'editorialSummary',
  'order',
]);
const ALLOWED_RESOURCE_KEYS = new Set([
  'id',
  'topicId',
  'title',
  'url',
  'kind',
  'order',
]);

function checkAllowedKeys(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  collection: SeedCollectionName,
  id: string,
  issues: SeedValidationIssue[],
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      issues.push({
        collection,
        id,
        code: 'unsupported_field',
        message: `Unsupported field "${key}".`,
      });
    }
  }
}

function isValidDocId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 128 &&
    value.trim().length > 0 &&
    !value.includes('/')
  );
}

/**
 * Guards against accidentally running the local/emulator seed importer against
 * production Firebase (`cp-growth-hub`) or any non-emulator target.
 */
export function assertSafeSeedTarget(target: SeedTargetConfig): void {
  const projectId = target.projectId.trim();
  if (!projectId) {
    throw new Error('Seed import refused: Firebase projectId is missing.');
  }
  if (projectId === PRODUCTION_PROJECT_ID) {
    throw new Error(
      `Seed import refused: "${PRODUCTION_PROJECT_ID}" is a production project target.`,
    );
  }
  if (!target.useEmulators) {
    throw new Error(
      'Seed import refused: emulator mode must be explicitly enabled (useEmulators: true).',
    );
  }
  const host = (target.emulatorHost ?? '127.0.0.1').trim();
  if (!isLocalHost(host)) {
    throw new Error(
      `Seed import refused: emulator host "${host}" is not a loopback address.`,
    );
  }
}

/**
 * Validates the complete CP Academia seed package before any Firestore read or write.
 */
export function validateSeedPackage(
  pkg: AcademiaSeedPackage,
): SeedValidationResult {
  const issues: SeedValidationIssue[] = [];
  const topicIds = new Set<string>();
  const problemIds = new Set<string>();
  const resourceIds = new Set<string>();

  // 1. Validate topics
  for (const raw of pkg.topics) {
    const obj = raw as unknown as Record<string, unknown>;
    const id = typeof obj['id'] === 'string' ? obj['id'] : '<missing-id>';
    if (!isValidDocId(obj['id'])) {
      issues.push({
        collection: 'curriculumTopics',
        id,
        code: 'invalid_field',
        message: 'Invalid topic document ID.',
      });
      continue;
    }
    if (topicIds.has(id)) {
      issues.push({
        collection: 'curriculumTopics',
        id,
        code: 'duplicate_id',
        message: `Duplicate topic ID "${id}".`,
      });
    } else {
      topicIds.add(id);
    }

    checkAllowedKeys(obj, ALLOWED_TOPIC_KEYS, 'curriculumTopics', id, issues);

    if (!isMilestoneId(raw.milestoneId)) {
      issues.push({
        collection: 'curriculumTopics',
        id,
        code: 'invalid_field',
        message: `Invalid milestoneId "${String(raw.milestoneId)}".`,
      });
    }
    const titleErr = validateAcademiaText(raw.title, {
      minLength: 1,
      maxLength: TOPIC_TITLE_MAX,
      requireNonBlank: true,
      rejectRawHtml: true,
    });
    if (titleErr) {
      issues.push({ collection: 'curriculumTopics', id, code: 'invalid_field', message: titleErr });
    }
    const summaryErr = validateAcademiaText(raw.summary, {
      minLength: 1,
      maxLength: TOPIC_SUMMARY_MAX,
      requireNonBlank: true,
      rejectRawHtml: true,
    });
    if (summaryErr) {
      issues.push({ collection: 'curriculumTopics', id, code: 'invalid_field', message: summaryErr });
    }
    if (!Number.isInteger(raw.order) || raw.order < 0) {
      issues.push({
        collection: 'curriculumTopics',
        id,
        code: 'invalid_field',
        message: 'order must be a non-negative integer.',
      });
    }
    if ((raw.prerequisiteTopicIds ?? []).length > TOPIC_PREREQUISITES_MAX) {
      issues.push({
        collection: 'curriculumTopics',
        id,
        code: 'invalid_field',
        message: `Too many prerequisiteTopicIds (max ${TOPIC_PREREQUISITES_MAX}).`,
      });
    }
  }

  // Topic prerequisite references + DAG cycle check
  for (const raw of pkg.topics) {
    for (const prereq of raw.prerequisiteTopicIds ?? []) {
      if (!topicIds.has(prereq)) {
        issues.push({
          collection: 'curriculumTopics',
          id: raw.id,
          code: 'missing_reference',
          message: `Missing prerequisite topic "${prereq}".`,
        });
      }
    }
  }
  const uniqueTopicsForDag: Array<{ id: string; prerequisiteTopicIds: readonly string[] }> = [];
  const seenForDag = new Set<string>();
  for (const t of pkg.topics) {
    if (!seenForDag.has(t.id)) {
      seenForDag.add(t.id);
      uniqueTopicsForDag.push({
        id: t.id,
        prerequisiteTopicIds: t.prerequisiteTopicIds ?? [],
      });
    }
  }
  if (hasPrerequisiteCycle(uniqueTopicsForDag)) {
    issues.push({
      collection: 'curriculumTopics',
      id: '<dag>',
      code: 'cycle',
      message: 'Curriculum topic prerequisite graph contains a cycle.',
    });
  }

  // 2. Validate problems
  for (const raw of pkg.problems) {
    const obj = raw as unknown as Record<string, unknown>;
    const id = typeof obj['id'] === 'string' ? obj['id'] : '<missing-id>';
    if (!isValidDocId(obj['id'])) {
      issues.push({
        collection: 'problemBank',
        id,
        code: 'invalid_field',
        message: 'Invalid problem document ID.',
      });
      continue;
    }
    if (problemIds.has(id)) {
      issues.push({
        collection: 'problemBank',
        id,
        code: 'duplicate_id',
        message: `Duplicate problem ID "${id}".`,
      });
    } else {
      problemIds.add(id);
    }

    checkAllowedKeys(obj, ALLOWED_PROBLEM_KEYS, 'problemBank', id, issues);

    if (!isMilestoneId(raw.milestoneId)) {
      issues.push({
        collection: 'problemBank',
        id,
        code: 'invalid_field',
        message: `Invalid milestoneId "${String(raw.milestoneId)}".`,
      });
    }
    if (
      !Array.isArray(raw.topicIds) ||
      raw.topicIds.length < PROBLEM_TOPIC_IDS_MIN ||
      raw.topicIds.length > PROBLEM_TOPIC_IDS_MAX
    ) {
      issues.push({
        collection: 'problemBank',
        id,
        code: 'invalid_field',
        message: `topicIds must contain ${PROBLEM_TOPIC_IDS_MIN}–${PROBLEM_TOPIC_IDS_MAX} entries.`,
      });
    } else {
      for (const tid of raw.topicIds) {
        if (!topicIds.has(tid)) {
          issues.push({
            collection: 'problemBank',
            id,
            code: 'missing_reference',
            message: `Problem references missing topic "${tid}".`,
          });
        }
      }
    }
    for (const pid of raw.prerequisiteTopicIds ?? []) {
      if (!topicIds.has(pid)) {
        issues.push({
          collection: 'problemBank',
          id,
          code: 'missing_reference',
          message: `Problem references missing prerequisite topic "${pid}".`,
        });
      }
    }
    if (!isChallengePlatform(raw.platform as ChallengePlatform)) {
      issues.push({
        collection: 'problemBank',
        id,
        code: 'invalid_field',
        message: `Invalid platform "${String(raw.platform)}".`,
      });
    }
    if (!isDifficultyBand(raw.difficultyBand as DifficultyBand)) {
      issues.push({
        collection: 'problemBank',
        id,
        code: 'invalid_field',
        message: `Invalid difficultyBand "${String(raw.difficultyBand)}".`,
      });
    }
    if ((raw.externalId ?? '').length > PROBLEM_EXTERNAL_ID_MAX) {
      issues.push({
        collection: 'problemBank',
        id,
        code: 'invalid_field',
        message: `externalId exceeds ${PROBLEM_EXTERNAL_ID_MAX} characters.`,
      });
    }
    if (!isValidAcademiaUrl(raw.url ?? '', false, PROBLEM_URL_MAX)) {
      issues.push({
        collection: 'problemBank',
        id,
        code: 'invalid_field',
        message: `Invalid problem URL "${String(raw.url)}".`,
      });
    }
    const textChecks: Array<[string, string | undefined, number, boolean, boolean]> = [
      ['title', raw.title, PROBLEM_TITLE_MAX, true, true],
      ['learningGoal', raw.learningGoal, PROBLEM_LEARNING_GOAL_MAX, true, true],
      ['statement', raw.statement ?? '', PROBLEM_STATEMENT_MAX, false, true],
      ['inputSpec', raw.inputSpec ?? '', PROBLEM_SPEC_MAX, false, true],
      ['outputSpec', raw.outputSpec ?? '', PROBLEM_SPEC_MAX, false, true],
      ['constraints', raw.constraints ?? '', PROBLEM_SPEC_MAX, false, true],
      ['sampleInput', raw.sampleInput ?? '', PROBLEM_SAMPLE_MAX, false, false],
      ['sampleOutput', raw.sampleOutput ?? '', PROBLEM_SAMPLE_MAX, false, false],
      ['beforeYouSolve', raw.beforeYouSolve ?? '', PROBLEM_BEFORE_YOU_SOLVE_MAX, false, true],
      ['editorialSummary', raw.editorialSummary ?? '', PROBLEM_EDITORIAL_SUMMARY_MAX, false, true],
    ];
    if (
      raw.purposeRole !== undefined &&
      raw.purposeRole !== '' &&
      !isProblemPurposeRole(raw.purposeRole)
    ) {
      issues.push({
        collection: 'problemBank',
        id,
        code: 'invalid_field',
        message: `Invalid purposeRole "${String(raw.purposeRole)}".`,
      });
    }
    if (
      raw.targetMinutes !== undefined &&
      raw.targetMinutes !== null &&
      (!Number.isInteger(raw.targetMinutes) ||
        raw.targetMinutes < PROBLEM_TARGET_MINUTES_MIN ||
        raw.targetMinutes > PROBLEM_TARGET_MINUTES_MAX)
    ) {
      issues.push({
        collection: 'problemBank',
        id,
        code: 'invalid_field',
        message: `targetMinutes must be an integer between ${PROBLEM_TARGET_MINUTES_MIN} and ${PROBLEM_TARGET_MINUTES_MAX}.`,
      });
    }
    if (raw.hints !== undefined) {
      const hintsErr = validateProblemHints(raw.hints);
      if (hintsErr) {
        issues.push({
          collection: 'problemBank',
          id,
          code: 'invalid_field',
          message: hintsErr,
        });
      }
    }
    for (const [field, val, maxLen, reqNonBlank, rejectHtml] of textChecks) {
      const err = validateAcademiaText(val, {
        minLength: reqNonBlank ? 1 : 0,
        maxLength: maxLen,
        requireNonBlank: reqNonBlank,
        rejectRawHtml: rejectHtml,
      });
      if (err) {
        issues.push({
          collection: 'problemBank',
          id,
          code: 'invalid_field',
          message: `${field}: ${err}`,
        });
      }
    }
    if (!Number.isInteger(raw.order) || raw.order < 0) {
      issues.push({
        collection: 'problemBank',
        id,
        code: 'invalid_field',
        message: 'order must be a non-negative integer.',
      });
    }
  }

  // 3. Validate resources
  for (const raw of pkg.resources) {
    const obj = raw as unknown as Record<string, unknown>;
    const id = typeof obj['id'] === 'string' ? obj['id'] : '<missing-id>';
    if (!isValidDocId(obj['id'])) {
      issues.push({
        collection: 'learningResources',
        id,
        code: 'invalid_field',
        message: 'Invalid resource document ID.',
      });
      continue;
    }
    if (resourceIds.has(id)) {
      issues.push({
        collection: 'learningResources',
        id,
        code: 'duplicate_id',
        message: `Duplicate resource ID "${id}".`,
      });
    } else {
      resourceIds.add(id);
    }

    checkAllowedKeys(obj, ALLOWED_RESOURCE_KEYS, 'learningResources', id, issues);

    if (!topicIds.has(raw.topicId)) {
      issues.push({
        collection: 'learningResources',
        id,
        code: 'missing_reference',
        message: `Resource references missing topic "${raw.topicId}".`,
      });
    }
    const titleErr = validateAcademiaText(raw.title, {
      minLength: 1,
      maxLength: RESOURCE_TITLE_MAX,
      requireNonBlank: true,
      rejectRawHtml: true,
    });
    if (titleErr) {
      issues.push({
        collection: 'learningResources',
        id,
        code: 'invalid_field',
        message: titleErr,
      });
    }
    if (!isValidAcademiaUrl(raw.url, true, RESOURCE_URL_MAX)) {
      issues.push({
        collection: 'learningResources',
        id,
        code: 'invalid_field',
        message: `Invalid resource URL "${String(raw.url)}".`,
      });
    }
    if (!isLearningResourceKind(raw.kind as LearningResourceKind)) {
      issues.push({
        collection: 'learningResources',
        id,
        code: 'invalid_field',
        message: `Invalid resource kind "${String(raw.kind)}".`,
      });
    }
    if (!Number.isInteger(raw.order) || raw.order < 0) {
      issues.push({
        collection: 'learningResources',
        id,
        code: 'invalid_field',
        message: 'order must be a non-negative integer.',
      });
    }
  }

  // 4. Validate optional structured lesson sections
  const lessonKeys = new Set<string>();
  for (const raw of pkg.lessons ?? []) {
    const id = isValidDocId(raw.id) ? raw.id : '<missing-id>';
    const compositeKey = `${raw.topicId}/${id}`;
    if (!isValidDocId(raw.id)) {
      issues.push({
        collection: 'lessons',
        id,
        code: 'invalid_field',
        message: 'Invalid lesson document ID.',
      });
      continue;
    }
    if (lessonKeys.has(compositeKey)) {
      issues.push({
        collection: 'lessons',
        id: compositeKey,
        code: 'duplicate_id',
        message: `Duplicate lesson ID "${id}" for topic "${raw.topicId}".`,
      });
    } else {
      lessonKeys.add(compositeKey);
    }
    if (!topicIds.has(raw.topicId)) {
      issues.push({
        collection: 'lessons',
        id: compositeKey,
        code: 'missing_reference',
        message: `Lesson references missing topic "${raw.topicId}".`,
      });
    }
    const err = validateLessonInput(raw);
    if (err) {
      issues.push({
        collection: 'lessons',
        id: compositeKey,
        code: 'invalid_field',
        message: err,
      });
    }
  }

  return { valid: issues.length === 0, issues };
}

function lessonContentMatches(
  existing: AcademiaLessonRecord,
  entry: SeedLessonEntry,
): boolean {
  return (
    existing.sectionType === entry.sectionType &&
    existing.heading === entry.heading &&
    existing.body === entry.body &&
    existing.codeSnippet === (entry.codeSnippet ?? '') &&
    existing.codeLanguage === (entry.codeLanguage ?? 'cpp') &&
    sameStringArray(existing.referenceUrls, entry.referenceUrls ?? []) &&
    existing.order === entry.order &&
    existing.contentVersion === entry.contentVersion &&
    existing.publicationStatus === entry.publicationStatus
  );
}

function sameStringArray(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a.length !== b.length) return false;
  return a.every((val, i) => val === b[i]);
}

function topicContentMatches(
  existing: CurriculumTopicRecord,
  entry: SeedTopicEntry,
): boolean {
  return (
    existing.milestoneId === entry.milestoneId &&
    existing.title === entry.title &&
    existing.summary === entry.summary &&
    sameStringArray(
      existing.prerequisiteTopicIds,
      entry.prerequisiteTopicIds ?? [],
    ) &&
    existing.order === entry.order
  );
}

function problemContentMatches(
  existing: ProblemBankItemRecord,
  entry: SeedProblemEntry,
): boolean {
  return (
    existing.milestoneId === entry.milestoneId &&
    sameStringArray(existing.topicIds, entry.topicIds) &&
    sameStringArray(
      existing.prerequisiteTopicIds,
      entry.prerequisiteTopicIds ?? [],
    ) &&
    existing.title === entry.title &&
    existing.platform === entry.platform &&
    existing.externalId === (entry.externalId ?? '') &&
    existing.url === (entry.url ?? '') &&
    existing.difficultyBand === entry.difficultyBand &&
    existing.learningGoal === entry.learningGoal &&
    existing.statement === (entry.statement ?? '') &&
    existing.inputSpec === (entry.inputSpec ?? '') &&
    existing.outputSpec === (entry.outputSpec ?? '') &&
    existing.constraints === (entry.constraints ?? '') &&
    existing.sampleInput === (entry.sampleInput ?? '') &&
    existing.sampleOutput === (entry.sampleOutput ?? '') &&
    (existing.purposeRole ?? '') === (entry.purposeRole ?? '') &&
    (existing.targetMinutes ?? null) === (entry.targetMinutes ?? null) &&
    (existing.beforeYouSolve ?? '') === (entry.beforeYouSolve ?? '') &&
    sameStringArray(existing.hints ?? [], entry.hints ?? []) &&
    (existing.editorialSummary ?? '') === (entry.editorialSummary ?? '') &&
    existing.order === entry.order
  );
}

function resourceContentMatches(
  existing: LearningResourceRecord,
  entry: SeedResourceEntry,
): boolean {
  return (
    existing.topicId === entry.topicId &&
    existing.title === entry.title &&
    existing.url === entry.url &&
    existing.kind === entry.kind &&
    existing.order === entry.order
  );
}

export interface RunSeedImportParams extends SeedTargetConfig {
  teamId: string;
  actorUid: string;
  /** Defaults strictly to `'dry-run'` (zero Firestore writes). */
  mode?: SeedImportMode;
}

export interface RunSeedImportHooks {
  /** Optional fault-injection hook for testing partial failures deterministically. */
  shouldFailWrite?: (collection: SeedCollectionName, id: string) => boolean;
}

/**
 * Runs a safe dry-run or non-overwriting import against an emulator target.
 */
export async function runAcademiaSeedImport(
  db: Firestore,
  params: RunSeedImportParams,
  pkg: AcademiaSeedPackage,
  hooks?: RunSeedImportHooks,
): Promise<SeedImportSummary> {
  assertSafeSeedTarget(params);

  const mode: SeedImportMode = params.mode ?? 'dry-run';
  if (!params.actorUid.trim()) {
    throw new Error('Seed import refused: actorUid is required.');
  }
  if (!params.teamId.trim()) {
    throw new Error('Seed import refused: teamId is required.');
  }

  const validation = validateSeedPackage(pkg);
  const counts = {
    examined:
      pkg.topics.length +
      pkg.problems.length +
      pkg.resources.length +
      (pkg.lessons?.length ?? 0),
    created: 0,
    wouldCreate: 0,
    unchanged: 0,
    conflicts: 0,
    invalid: 0,
    errors: 0,
  };
  const items: SeedImportItemResult[] = [];

  if (!validation.valid) {
    counts.invalid = validation.issues.length;
    return {
      mode,
      ok: false,
      validationIssues: validation.issues,
      counts,
      items,
    };
  }

  // 1. Curriculum Topics
  for (const entry of pkg.topics) {
    try {
      const existing = await getCurriculumTopic(db, params.teamId, entry.id);
      if (existing) {
        if (topicContentMatches(existing, entry)) {
          counts.unchanged++;
          items.push({ collection: 'curriculumTopics', id: entry.id, outcome: 'unchanged' });
        } else {
          counts.conflicts++;
          items.push({
            collection: 'curriculumTopics',
            id: entry.id,
            outcome: 'conflict',
            detail: 'Existing topic content differs from seed entry; not overwritten.',
          });
        }
        continue;
      }
      if (mode === 'dry-run') {
        counts.wouldCreate++;
        items.push({ collection: 'curriculumTopics', id: entry.id, outcome: 'would_create' });
        continue;
      }
      if (hooks?.shouldFailWrite?.('curriculumTopics', entry.id)) {
        throw new Error(`Simulated failure writing curriculumTopics/${entry.id}`);
      }
      await createCurriculumTopic(
        db,
        params.teamId,
        params.actorUid,
        entry.id,
        entry,
        pkg.topics.map((t) => ({
          id: t.id,
          prerequisiteTopicIds: t.prerequisiteTopicIds ?? [],
        })),
      );
      counts.created++;
      items.push({ collection: 'curriculumTopics', id: entry.id, outcome: 'create' });
    } catch (err) {
      counts.errors++;
      items.push({
        collection: 'curriculumTopics',
        id: entry.id,
        outcome: 'error',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 2. Problem Bank
  for (const entry of pkg.problems) {
    try {
      const existing = await getProblemBankItem(db, params.teamId, entry.id);
      if (existing) {
        if (problemContentMatches(existing, entry)) {
          counts.unchanged++;
          items.push({ collection: 'problemBank', id: entry.id, outcome: 'unchanged' });
        } else {
          counts.conflicts++;
          items.push({
            collection: 'problemBank',
            id: entry.id,
            outcome: 'conflict',
            detail: 'Existing problem content differs from seed entry; not overwritten.',
          });
        }
        continue;
      }
      if (mode === 'dry-run') {
        counts.wouldCreate++;
        items.push({ collection: 'problemBank', id: entry.id, outcome: 'would_create' });
        continue;
      }
      if (hooks?.shouldFailWrite?.('problemBank', entry.id)) {
        throw new Error(`Simulated failure writing problemBank/${entry.id}`);
      }
      await createProblemBankItem(
        db,
        params.teamId,
        params.actorUid,
        entry.id,
        entry,
      );
      counts.created++;
      items.push({ collection: 'problemBank', id: entry.id, outcome: 'create' });
    } catch (err) {
      counts.errors++;
      items.push({
        collection: 'problemBank',
        id: entry.id,
        outcome: 'error',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 3. Learning Resources
  for (const entry of pkg.resources) {
    try {
      const existing = await getLearningResource(db, params.teamId, entry.id);
      if (existing) {
        if (resourceContentMatches(existing, entry)) {
          counts.unchanged++;
          items.push({ collection: 'learningResources', id: entry.id, outcome: 'unchanged' });
        } else {
          counts.conflicts++;
          items.push({
            collection: 'learningResources',
            id: entry.id,
            outcome: 'conflict',
            detail: 'Existing resource content differs from seed entry; not overwritten.',
          });
        }
        continue;
      }
      if (mode === 'dry-run') {
        counts.wouldCreate++;
        items.push({ collection: 'learningResources', id: entry.id, outcome: 'would_create' });
        continue;
      }
      if (hooks?.shouldFailWrite?.('learningResources', entry.id)) {
        throw new Error(`Simulated failure writing learningResources/${entry.id}`);
      }
      await createLearningResource(
        db,
        params.teamId,
        params.actorUid,
        entry.id,
        entry,
      );
      counts.created++;
      items.push({ collection: 'learningResources', id: entry.id, outcome: 'create' });
    } catch (err) {
      counts.errors++;
      items.push({
        collection: 'learningResources',
        id: entry.id,
        outcome: 'error',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 4. Optional structured lessons
  for (const entry of pkg.lessons ?? []) {
    const key = `${entry.topicId}/${entry.id}`;
    try {
      const existing = await getTopicLesson(
        db,
        params.teamId,
        entry.topicId,
        entry.id,
      );
      if (existing) {
        if (lessonContentMatches(existing, entry)) {
          counts.unchanged++;
          items.push({ collection: 'lessons', id: key, outcome: 'unchanged' });
        } else {
          counts.conflicts++;
          items.push({
            collection: 'lessons',
            id: key,
            outcome: 'conflict',
            detail: 'Existing lesson content differs from seed entry; not overwritten.',
          });
        }
        continue;
      }
      if (mode === 'dry-run') {
        counts.wouldCreate++;
        items.push({ collection: 'lessons', id: key, outcome: 'would_create' });
        continue;
      }
      if (hooks?.shouldFailWrite?.('lessons', key)) {
        throw new Error(`Simulated failure writing lessons/${key}`);
      }
      await createTopicLesson(
        db,
        params.teamId,
        entry.topicId,
        params.actorUid,
        entry.id,
        entry,
      );
      counts.created++;
      items.push({ collection: 'lessons', id: key, outcome: 'create' });
    } catch (err) {
      counts.errors++;
      items.push({
        collection: 'lessons',
        id: key,
        outcome: 'error',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    mode,
    ok:
      counts.conflicts === 0 &&
      counts.invalid === 0 &&
      counts.errors === 0,
    validationIssues: [],
    counts,
    items,
  };
}
