/**
 * CP Academia Firestore Service Layer (v0.2 Foundation — M-C).
 *
 * Security & architecture boundaries:
 * - Firestore Security Rules remain the authoritative access-control layer.
 * - Uses existing memory-only Firestore client; never uses IndexedDB,
 *   localStorage, or sessionStorage.
 * - Audit timestamps (`createdAt`, `updatedAt`, `recordedAt`) use
 *   `serverTimestamp()`.
 * - Scheduling/event timestamps (`reviewAt`, `dueAt`, `firstAttemptAt`) use
 *   concrete client-generated UTC Firestore `Timestamp` values. Never performs
 *   date arithmetic on `serverTimestamp()` sentinels.
 * - Zero writes to Pulse or shared team documents from private learner data.
 */

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import {
  isChallengePlatform,
  isSolutionLanguage,
  type ChallengePlatform,
  type SolutionLanguage,
} from '../challenges/challengeValidation';
import {
  ASSESSMENT_REFLECTION_MAX,
  DEFAULT_REVISION_INTERVALS_DAYS,
  MISTAKE_LESSON_MAX,
  MISTAKE_SECONDARY_MAX,
  MISTAKE_SUMMARY_MAX,
  PRIVATE_NOTE_MAX,
  PROBLEM_BEFORE_YOU_SOLVE_MAX,
  PROBLEM_EDITORIAL_SUMMARY_MAX,
  PROBLEM_EXPLANATION_MAX,
  PROBLEM_EXTERNAL_ID_MAX,
  PROBLEM_HINTS_MAX,
  PROBLEM_LEARNING_GOAL_MAX,
  PROBLEM_MISTAKE_CATEGORIES_MAX,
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
  TOPIC_PROGRESS_STATUSES,
  UPSOLVE_CODE_MAX,
  getInitialRevisionIntervalDays,
  isAcademiaProblemStatus,
  isAssistanceType,
  isDifficultyBand,
  isLearningResourceKind,
  isMilestoneId,
  isMistakeCategory,
  isProblemPurposeRole,
  isRevisionItemStatus,
  isRevisionOutcome,
  isValidAcademiaUrl,
  isValidMasteryDimensions,
  isValidMasteryScore,
  isValidStatusAssistancePair,
  nextRevisionIntervalDays,
  validateAcademiaText,
  validateMistakeCategories,
  validateProblemHints,
  validateRevisionIntervalsDays,
  validateTopicPrerequisites,
  type AcademiaProblemStatus,
  type AssessmentKind,
  type AssistanceType,
  type DifficultyBand,
  type LearningResourceKind,
  type MasteryDimensions,
  type MasteryLevel,
  type MilestoneId,
  type MistakeCategory,
  type ProblemPurposeRole,
  type RevisionItemStatus,
  type RevisionOutcome,
  type TopicGraphNode,
  type TopicProgressStatus,
} from './academiaValidation';

export const DEFAULT_ACADEMIA_LIST_LIMIT = 50;
export const MAX_ACADEMIA_LIST_LIMIT = 200;
export const DEFAULT_SNOOZE_DAYS = 2;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DOC_ID_MAX = 128;

export class AcademiaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AcademiaError';
  }
}

// ---------------------------------------------------------------------------
// Record Types (epoch ms for timestamps to stay decoupled in callers/UI)
// ---------------------------------------------------------------------------

export interface CurriculumTopicRecord {
  id: string;
  teamId: string;
  milestoneId: MilestoneId;
  title: string;
  summary: string;
  prerequisiteTopicIds: string[];
  order: number;
  createdBy: string;
  createdAt: number | null;
  updatedAt: number | null;
  schemaVersion: 1;
}

export interface ProblemBankItemRecord {
  id: string;
  teamId: string;
  milestoneId: MilestoneId;
  topicIds: string[];
  prerequisiteTopicIds: string[];
  title: string;
  platform: ChallengePlatform;
  externalId: string;
  url: string;
  difficultyBand: DifficultyBand;
  learningGoal: string;
  statement: string;
  inputSpec: string;
  outputSpec: string;
  constraints: string;
  sampleInput: string;
  sampleOutput: string;
  purposeRole?: '' | ProblemPurposeRole;
  targetMinutes?: number | null;
  beforeYouSolve?: string;
  hints?: string[];
  editorialSummary?: string;
  order: number;
  createdBy: string;
  createdAt: number | null;
  updatedAt: number | null;
  schemaVersion: 1;
}

export interface LearningResourceRecord {
  id: string;
  teamId: string;
  topicId: string;
  title: string;
  url: string;
  kind: LearningResourceKind;
  order: number;
  createdBy: string;
  createdAt: number | null;
  updatedAt: number | null;
  schemaVersion: 1;
}

export interface AcademiaProgressRecord {
  topicId: string;
  ownerUid: string;
  dimensions: MasteryDimensions;
  overallLevel: MasteryLevel;
  status: TopicProgressStatus;
  privateNote: string;
  updatedAt: number | null;
  schemaVersion: 1;
}

export interface AcademiaProblemStateRecord {
  problemId: string;
  ownerUid: string;
  status: AcademiaProblemStatus;
  assistanceType: AssistanceType;
  needsUpsolve: boolean;
  firstAttemptAt: number | null;
  solvingTimeMinutes: number | null;
  wrongSubmissions: number | null;
  mistakeCategories: MistakeCategory[];
  explanation: string;
  upsolveCode: string;
  upsolveLanguage: SolutionLanguage;
  updatedAt: number | null;
  schemaVersion: 1;
}

export interface MistakeLogRecord {
  id: string;
  ownerUid: string;
  topicId: string;
  problemId: string;
  primaryCategory: MistakeCategory;
  secondaryCategories: MistakeCategory[];
  summary: string;
  lesson: string;
  createdAt: number | null;
  updatedAt: number | null;
  schemaVersion: 1;
}

export interface RevisionItemRecord {
  id: string;
  ownerUid: string;
  topicId: string;
  problemId: string;
  intervalDays: number;
  reviewAt: number | null;
  dueAt: number;
  reviewCount: number;
  lastOutcome: RevisionOutcome | null;
  status: RevisionItemStatus;
  createdAt: number | null;
  updatedAt: number | null;
  schemaVersion: 1;
}

export interface AcademiaAssessmentRecord {
  id: string;
  ownerUid: string;
  kind: AssessmentKind;
  targetId: string;
  dimensions: MasteryDimensions;
  assisted: boolean;
  reflection: string;
  recordedAt: number | null;
  schemaVersion: 1;
}

export interface AcademiaSettingsRecord {
  ownerUid: string;
  revisionIntervalsDays: number[];
  updatedAt: number | null;
  schemaVersion: 1;
}

// ---------------------------------------------------------------------------
// Input Types
// ---------------------------------------------------------------------------

export interface CurriculumTopicInput {
  milestoneId: MilestoneId;
  title: string;
  summary: string;
  prerequisiteTopicIds?: readonly string[];
  order: number;
}

export interface ProblemBankItemInput {
  milestoneId: MilestoneId;
  topicIds: readonly string[];
  prerequisiteTopicIds?: readonly string[];
  title: string;
  platform: ChallengePlatform;
  externalId?: string;
  url?: string;
  difficultyBand: DifficultyBand;
  learningGoal: string;
  statement?: string;
  inputSpec?: string;
  outputSpec?: string;
  constraints?: string;
  sampleInput?: string;
  sampleOutput?: string;
  purposeRole?: '' | ProblemPurposeRole;
  targetMinutes?: number | null;
  beforeYouSolve?: string;
  hints?: readonly string[];
  editorialSummary?: string;
  order: number;
}

export interface LearningResourceInput {
  topicId: string;
  title: string;
  url: string;
  kind: LearningResourceKind;
  order: number;
}

export interface AcademiaProgressInput {
  dimensions: MasteryDimensions;
  overallLevel: MasteryLevel;
  status: TopicProgressStatus;
  privateNote?: string;
}

export interface AcademiaProblemStateInput {
  status: AcademiaProblemStatus;
  assistanceType: AssistanceType;
  needsUpsolve: boolean;
  firstAttemptAtMs?: number | null;
  solvingTimeMinutes?: number | null;
  wrongSubmissions?: number | null;
  mistakeCategories?: readonly MistakeCategory[];
  explanation?: string;
  upsolveCode?: string;
  upsolveLanguage?: SolutionLanguage;
}

export interface MistakeLogInput {
  topicId?: string;
  problemId?: string;
  primaryCategory: MistakeCategory;
  secondaryCategories?: readonly MistakeCategory[];
  summary: string;
  lesson: string;
}

export interface RevisionItemCreateInput {
  topicId: string;
  problemId?: string;
  nowMs?: number;
}

export interface AcademiaAssessmentInput {
  kind: AssessmentKind;
  targetId: string;
  dimensions: MasteryDimensions;
  assisted: boolean;
  reflection?: string;
}

export interface AcademiaSettingsInput {
  revisionIntervalsDays: readonly number[];
}

// ---------------------------------------------------------------------------
// Internal Helpers & Path Builders
// ---------------------------------------------------------------------------

function clampLimit(requested?: number): number {
  if (requested === undefined) return DEFAULT_ACADEMIA_LIST_LIMIT;
  if (!Number.isInteger(requested) || requested < 1) {
    throw new AcademiaError('Query limit must be a positive integer.');
  }
  return Math.min(requested, MAX_ACADEMIA_LIST_LIMIT);
}

function assertValidDocId(id: string, label: string): void {
  if (
    typeof id !== 'string' ||
    id.length < 1 ||
    id.length > DOC_ID_MAX ||
    id.trim().length === 0 ||
    id.includes('/')
  ) {
    throw new AcademiaError(`Invalid ${label}.`);
  }
}

function assertNonNegativeInt(val: unknown, label: string): number {
  if (typeof val !== 'number' || !Number.isInteger(val) || val < 0) {
    throw new AcademiaError(`${label} must be a non-negative integer.`);
  }
  return val;
}

function assertOptionalNonNegativeInt(
  val: unknown,
  label: string,
): number | null {
  if (val === undefined || val === null) return null;
  return assertNonNegativeInt(val, label);
}

function assertText(
  value: unknown,
  label: string,
  options: Parameters<typeof validateAcademiaText>[1],
): string {
  const err = validateAcademiaText(value, options);
  if (err !== null) {
    throw new AcademiaError(`${label}: ${err}`);
  }
  return value as string;
}

function toUtcTimestamp(ms: number, label: string): Timestamp {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) {
    throw new AcademiaError(`${label} must be a valid epoch timestamp.`);
  }
  return Timestamp.fromMillis(Math.trunc(ms));
}

function readTimestampMs(value: unknown): number | null {
  if (
    typeof value === 'object' &&
    value !== null &&
    'toMillis' in value &&
    typeof (value as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return null;
}

function isTopicProgressStatus(value: unknown): value is TopicProgressStatus {
  return (
    typeof value === 'string' &&
    (TOPIC_PROGRESS_STATUSES as readonly string[]).includes(value)
  );
}

function isAssessmentKind(value: unknown): value is AssessmentKind {
  return value === 'topic' || value === 'milestone';
}

function readStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    out.push(item);
  }
  return out;
}

function validateIdList(
  value: readonly string[],
  label: string,
  minLen: number,
  maxLen: number,
): string[] {
  if (!Array.isArray(value)) {
    throw new AcademiaError(`${label} must be an array of IDs.`);
  }
  if (value.length < minLen || value.length > maxLen) {
    throw new AcademiaError(
      `${label} must contain between ${minLen} and ${maxLen} entries.`,
    );
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of value) {
    assertValidDocId(id, label);
    if (seen.has(id)) {
      throw new AcademiaError(`${label} cannot contain duplicates.`);
    }
    seen.add(id);
    out.push(id);
  }
  return out;
}

// Team paths
function curriculumTopicsCol(db: Firestore, teamId: string) {
  return collection(db, 'teams', teamId, 'curriculumTopics');
}
function curriculumTopicRef(db: Firestore, teamId: string, topicId: string) {
  return doc(db, 'teams', teamId, 'curriculumTopics', topicId);
}
function problemBankCol(db: Firestore, teamId: string) {
  return collection(db, 'teams', teamId, 'problemBank');
}
function problemBankRef(db: Firestore, teamId: string, problemId: string) {
  return doc(db, 'teams', teamId, 'problemBank', problemId);
}
function learningResourcesCol(db: Firestore, teamId: string) {
  return collection(db, 'teams', teamId, 'learningResources');
}
function learningResourceRef(
  db: Firestore,
  teamId: string,
  resourceId: string,
) {
  return doc(db, 'teams', teamId, 'learningResources', resourceId);
}

// Personal paths
function progressCol(db: Firestore, ownerUid: string) {
  return collection(db, 'users', ownerUid, 'academiaProgress');
}
function progressRef(db: Firestore, ownerUid: string, topicId: string) {
  return doc(db, 'users', ownerUid, 'academiaProgress', topicId);
}
function problemStatesCol(db: Firestore, ownerUid: string) {
  return collection(db, 'users', ownerUid, 'academiaProblemStates');
}
function problemStateRef(db: Firestore, ownerUid: string, problemId: string) {
  return doc(db, 'users', ownerUid, 'academiaProblemStates', problemId);
}
function mistakeLogsCol(db: Firestore, ownerUid: string) {
  return collection(db, 'users', ownerUid, 'mistakeLogs');
}
function mistakeLogRef(db: Firestore, ownerUid: string, entryId: string) {
  return doc(db, 'users', ownerUid, 'mistakeLogs', entryId);
}
function revisionItemsCol(db: Firestore, ownerUid: string) {
  return collection(db, 'users', ownerUid, 'revisionItems');
}
function revisionItemRef(db: Firestore, ownerUid: string, itemId: string) {
  return doc(db, 'users', ownerUid, 'revisionItems', itemId);
}
function assessmentsCol(db: Firestore, ownerUid: string) {
  return collection(db, 'users', ownerUid, 'academiaAssessments');
}
function assessmentRef(db: Firestore, ownerUid: string, assessmentId: string) {
  return doc(db, 'users', ownerUid, 'academiaAssessments', assessmentId);
}
function settingsRef(db: Firestore, ownerUid: string) {
  return doc(db, 'users', ownerUid, 'academiaSettings', 'preferences');
}

// ---------------------------------------------------------------------------
// Document Parsers
// ---------------------------------------------------------------------------

function parseCurriculumTopic(
  id: string,
  teamId: string,
  data: Record<string, unknown>,
): CurriculumTopicRecord | null {
  const prereqs = readStringArray(data['prerequisiteTopicIds']);
  if (
    data['teamId'] !== teamId ||
    !isMilestoneId(data['milestoneId']) ||
    typeof data['title'] !== 'string' ||
    typeof data['summary'] !== 'string' ||
    prereqs === null ||
    typeof data['order'] !== 'number' ||
    typeof data['createdBy'] !== 'string' ||
    data['schemaVersion'] !== 1
  ) {
    return null;
  }
  return {
    id,
    teamId,
    milestoneId: data['milestoneId'],
    title: data['title'],
    summary: data['summary'],
    prerequisiteTopicIds: prereqs,
    order: data['order'],
    createdBy: data['createdBy'],
    createdAt: readTimestampMs(data['createdAt']),
    updatedAt: readTimestampMs(data['updatedAt']),
    schemaVersion: 1,
  };
}

function parseProblemBankItem(
  id: string,
  teamId: string,
  data: Record<string, unknown>,
): ProblemBankItemRecord | null {
  const topicIds = readStringArray(data['topicIds']);
  const prereqs = readStringArray(data['prerequisiteTopicIds']);
  if (
    data['teamId'] !== teamId ||
    !isMilestoneId(data['milestoneId']) ||
    topicIds === null ||
    prereqs === null ||
    typeof data['title'] !== 'string' ||
    !isChallengePlatform(data['platform']) ||
    typeof data['externalId'] !== 'string' ||
    typeof data['url'] !== 'string' ||
    !isDifficultyBand(data['difficultyBand']) ||
    typeof data['learningGoal'] !== 'string' ||
    typeof data['statement'] !== 'string' ||
    typeof data['inputSpec'] !== 'string' ||
    typeof data['outputSpec'] !== 'string' ||
    typeof data['constraints'] !== 'string' ||
    typeof data['sampleInput'] !== 'string' ||
    typeof data['sampleOutput'] !== 'string' ||
    typeof data['order'] !== 'number' ||
    typeof data['createdBy'] !== 'string' ||
    data['schemaVersion'] !== 1
  ) {
    return null;
  }
  const rawPurpose = data['purposeRole'];
  const purposeRole: '' | ProblemPurposeRole =
    rawPurpose === undefined || rawPurpose === ''
      ? ''
      : isProblemPurposeRole(rawPurpose)
        ? rawPurpose
        : '';
  const rawTargetMinutes = data['targetMinutes'];
  const targetMinutes =
    typeof rawTargetMinutes === 'number' &&
    Number.isInteger(rawTargetMinutes) &&
    rawTargetMinutes >= PROBLEM_TARGET_MINUTES_MIN &&
    rawTargetMinutes <= PROBLEM_TARGET_MINUTES_MAX
      ? rawTargetMinutes
      : null;
  const beforeYouSolve =
    typeof data['beforeYouSolve'] === 'string' ? data['beforeYouSolve'] : '';
  const hints = readStringArray(data['hints']) ?? [];
  const editorialSummary =
    typeof data['editorialSummary'] === 'string'
      ? data['editorialSummary']
      : '';

  return {
    id,
    teamId,
    milestoneId: data['milestoneId'],
    topicIds,
    prerequisiteTopicIds: prereqs,
    title: data['title'],
    platform: data['platform'],
    externalId: data['externalId'],
    url: data['url'],
    difficultyBand: data['difficultyBand'],
    learningGoal: data['learningGoal'],
    statement: data['statement'],
    inputSpec: data['inputSpec'],
    outputSpec: data['outputSpec'],
    constraints: data['constraints'],
    sampleInput: data['sampleInput'],
    sampleOutput: data['sampleOutput'],
    purposeRole,
    targetMinutes,
    beforeYouSolve,
    hints,
    editorialSummary,
    order: data['order'],
    createdBy: data['createdBy'],
    createdAt: readTimestampMs(data['createdAt']),
    updatedAt: readTimestampMs(data['updatedAt']),
    schemaVersion: 1,
  };
}

function parseLearningResource(
  id: string,
  teamId: string,
  data: Record<string, unknown>,
): LearningResourceRecord | null {
  if (
    data['teamId'] !== teamId ||
    typeof data['topicId'] !== 'string' ||
    typeof data['title'] !== 'string' ||
    typeof data['url'] !== 'string' ||
    !isLearningResourceKind(data['kind']) ||
    typeof data['order'] !== 'number' ||
    typeof data['createdBy'] !== 'string' ||
    data['schemaVersion'] !== 1
  ) {
    return null;
  }
  return {
    id,
    teamId,
    topicId: data['topicId'],
    title: data['title'],
    url: data['url'],
    kind: data['kind'],
    order: data['order'],
    createdBy: data['createdBy'],
    createdAt: readTimestampMs(data['createdAt']),
    updatedAt: readTimestampMs(data['updatedAt']),
    schemaVersion: 1,
  };
}

function parseAcademiaProgress(
  topicId: string,
  ownerUid: string,
  data: Record<string, unknown>,
): AcademiaProgressRecord | null {
  if (
    data['ownerUid'] !== ownerUid ||
    data['topicId'] !== topicId ||
    !isValidMasteryDimensions(data['dimensions']) ||
    !isValidMasteryScore(data['overallLevel']) ||
    !isTopicProgressStatus(data['status']) ||
    typeof data['privateNote'] !== 'string' ||
    data['schemaVersion'] !== 1
  ) {
    return null;
  }
  return {
    topicId,
    ownerUid,
    dimensions: data['dimensions'],
    overallLevel: data['overallLevel'],
    status: data['status'],
    privateNote: data['privateNote'],
    updatedAt: readTimestampMs(data['updatedAt']),
    schemaVersion: 1,
  };
}

function parseAcademiaProblemState(
  problemId: string,
  ownerUid: string,
  data: Record<string, unknown>,
): AcademiaProblemStateRecord | null {
  const rawCats = readStringArray(data['mistakeCategories']);
  if (
    data['ownerUid'] !== ownerUid ||
    data['problemId'] !== problemId ||
    !isAcademiaProblemStatus(data['status']) ||
    !isAssistanceType(data['assistanceType']) ||
    typeof data['needsUpsolve'] !== 'boolean' ||
    rawCats === null ||
    !rawCats.every(isMistakeCategory) ||
    typeof data['explanation'] !== 'string' ||
    typeof data['upsolveCode'] !== 'string' ||
    !isSolutionLanguage(data['upsolveLanguage']) ||
    data['schemaVersion'] !== 1
  ) {
    return null;
  }
  return {
    problemId,
    ownerUid,
    status: data['status'],
    assistanceType: data['assistanceType'],
    needsUpsolve: data['needsUpsolve'],
    firstAttemptAt: readTimestampMs(data['firstAttemptAt']),
    solvingTimeMinutes:
      typeof data['solvingTimeMinutes'] === 'number'
        ? data['solvingTimeMinutes']
        : null,
    wrongSubmissions:
      typeof data['wrongSubmissions'] === 'number'
        ? data['wrongSubmissions']
        : null,
    mistakeCategories: rawCats,
    explanation: data['explanation'],
    upsolveCode: data['upsolveCode'],
    upsolveLanguage: data['upsolveLanguage'],
    updatedAt: readTimestampMs(data['updatedAt']),
    schemaVersion: 1,
  };
}

function parseMistakeLog(
  id: string,
  ownerUid: string,
  data: Record<string, unknown>,
): MistakeLogRecord | null {
  const rawSecondary = readStringArray(data['secondaryCategories']);
  if (
    data['ownerUid'] !== ownerUid ||
    typeof data['topicId'] !== 'string' ||
    typeof data['problemId'] !== 'string' ||
    !isMistakeCategory(data['primaryCategory']) ||
    rawSecondary === null ||
    !rawSecondary.every(isMistakeCategory) ||
    typeof data['summary'] !== 'string' ||
    typeof data['lesson'] !== 'string' ||
    data['schemaVersion'] !== 1
  ) {
    return null;
  }
  return {
    id,
    ownerUid,
    topicId: data['topicId'],
    problemId: data['problemId'],
    primaryCategory: data['primaryCategory'],
    secondaryCategories: rawSecondary,
    summary: data['summary'],
    lesson: data['lesson'],
    createdAt: readTimestampMs(data['createdAt']),
    updatedAt: readTimestampMs(data['updatedAt']),
    schemaVersion: 1,
  };
}

function parseRevisionItem(
  id: string,
  ownerUid: string,
  data: Record<string, unknown>,
): RevisionItemRecord | null {
  const dueAt = readTimestampMs(data['dueAt']);
  const lastOutcome =
    data['lastOutcome'] === null
      ? null
      : isRevisionOutcome(data['lastOutcome'])
        ? data['lastOutcome']
        : undefined;
  if (
    data['ownerUid'] !== ownerUid ||
    typeof data['topicId'] !== 'string' ||
    typeof data['problemId'] !== 'string' ||
    typeof data['intervalDays'] !== 'number' ||
    dueAt === null ||
    typeof data['reviewCount'] !== 'number' ||
    lastOutcome === undefined ||
    !isRevisionItemStatus(data['status']) ||
    data['schemaVersion'] !== 1
  ) {
    return null;
  }
  return {
    id,
    ownerUid,
    topicId: data['topicId'],
    problemId: data['problemId'],
    intervalDays: data['intervalDays'],
    reviewAt: readTimestampMs(data['reviewAt']),
    dueAt,
    reviewCount: data['reviewCount'],
    lastOutcome,
    status: data['status'],
    createdAt: readTimestampMs(data['createdAt']),
    updatedAt: readTimestampMs(data['updatedAt']),
    schemaVersion: 1,
  };
}

function parseAcademiaAssessment(
  id: string,
  ownerUid: string,
  data: Record<string, unknown>,
): AcademiaAssessmentRecord | null {
  if (
    data['ownerUid'] !== ownerUid ||
    !isAssessmentKind(data['kind']) ||
    typeof data['targetId'] !== 'string' ||
    !isValidMasteryDimensions(data['dimensions']) ||
    typeof data['assisted'] !== 'boolean' ||
    typeof data['reflection'] !== 'string' ||
    data['schemaVersion'] !== 1
  ) {
    return null;
  }
  return {
    id,
    ownerUid,
    kind: data['kind'],
    targetId: data['targetId'],
    dimensions: data['dimensions'],
    assisted: data['assisted'],
    reflection: data['reflection'],
    recordedAt: readTimestampMs(data['recordedAt']),
    schemaVersion: 1,
  };
}

function parseAcademiaSettings(
  ownerUid: string,
  data: Record<string, unknown>,
): AcademiaSettingsRecord | null {
  if (
    data['ownerUid'] !== ownerUid ||
    validateRevisionIntervalsDays(data['revisionIntervalsDays']) !== null ||
    data['schemaVersion'] !== 1
  ) {
    return null;
  }
  return {
    ownerUid,
    revisionIntervalsDays: [...(data['revisionIntervalsDays'] as number[])],
    updatedAt: readTimestampMs(data['updatedAt']),
    schemaVersion: 1,
  };
}

// ---------------------------------------------------------------------------
// Shared Team Operations — Curriculum Topics
// ---------------------------------------------------------------------------

function validateTopicInput(
  input: CurriculumTopicInput,
  topicIdForDag?: string,
  existingTopics?: readonly TopicGraphNode[],
) {
  if (!isMilestoneId(input.milestoneId)) {
    throw new AcademiaError('Invalid milestone ID.');
  }
  const title = assertText(input.title, 'Topic title', {
    minLength: 1,
    maxLength: TOPIC_TITLE_MAX,
    requireNonBlank: true,
    rejectRawHtml: true,
  });
  const summary = assertText(input.summary, 'Topic summary', {
    minLength: 1,
    maxLength: TOPIC_SUMMARY_MAX,
    requireNonBlank: true,
    rejectRawHtml: true,
  });
  const prerequisiteTopicIds = validateIdList(
    input.prerequisiteTopicIds ?? [],
    'Prerequisite topic IDs',
    0,
    TOPIC_PREREQUISITES_MAX,
  );
  if (topicIdForDag !== undefined && existingTopics !== undefined) {
    const dagErr = validateTopicPrerequisites(
      topicIdForDag,
      prerequisiteTopicIds,
      existingTopics,
    );
    if (dagErr !== null) {
      throw new AcademiaError(dagErr);
    }
  }
  const order = assertNonNegativeInt(input.order, 'Topic order');
  return {
    milestoneId: input.milestoneId,
    title,
    summary,
    prerequisiteTopicIds,
    order,
  };
}

export async function listCurriculumTopics(
  db: Firestore,
  teamId: string,
  maxResults?: number,
): Promise<CurriculumTopicRecord[]> {
  assertValidDocId(teamId, 'team ID');
  const snap = await getDocs(
    query(curriculumTopicsCol(db, teamId), limit(clampLimit(maxResults))),
  );
  const records: CurriculumTopicRecord[] = [];
  for (const d of snap.docs) {
    const parsed = parseCurriculumTopic(
      d.id,
      teamId,
      d.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  records.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  return records;
}

export async function getCurriculumTopic(
  db: Firestore,
  teamId: string,
  topicId: string,
): Promise<CurriculumTopicRecord | null> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(topicId, 'topic ID');
  const snap = await getDoc(curriculumTopicRef(db, teamId, topicId));
  if (!snap.exists()) return null;
  return parseCurriculumTopic(
    snap.id,
    teamId,
    snap.data() as Record<string, unknown>,
  );
}

export async function createCurriculumTopic(
  db: Firestore,
  teamId: string,
  actorUid: string,
  topicId: string,
  input: CurriculumTopicInput,
  existingTopics?: readonly TopicGraphNode[],
): Promise<void> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(actorUid, 'actor UID');
  assertValidDocId(topicId, 'topic ID');
  const validated = validateTopicInput(input, topicId, existingTopics);
  await setDoc(curriculumTopicRef(db, teamId, topicId), {
    teamId,
    ...validated,
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  });
}

export async function updateCurriculumTopic(
  db: Firestore,
  teamId: string,
  topicId: string,
  input: CurriculumTopicInput,
  existingTopics?: readonly TopicGraphNode[],
): Promise<void> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(topicId, 'topic ID');
  const validated = validateTopicInput(input, topicId, existingTopics);
  await updateDoc(curriculumTopicRef(db, teamId, topicId), {
    ...validated,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCurriculumTopic(
  db: Firestore,
  teamId: string,
  topicId: string,
): Promise<void> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(topicId, 'topic ID');
  await deleteDoc(curriculumTopicRef(db, teamId, topicId));
}

// ---------------------------------------------------------------------------
// Shared Team Operations — Problem Bank
// ---------------------------------------------------------------------------

function validateProblemBankInput(input: ProblemBankItemInput) {
  if (!isMilestoneId(input.milestoneId)) {
    throw new AcademiaError('Invalid milestone ID.');
  }
  const topicIds = validateIdList(
    input.topicIds,
    'Problem topic IDs',
    PROBLEM_TOPIC_IDS_MIN,
    PROBLEM_TOPIC_IDS_MAX,
  );
  const prerequisiteTopicIds = validateIdList(
    input.prerequisiteTopicIds ?? [],
    'Prerequisite topic IDs',
    0,
    TOPIC_PREREQUISITES_MAX,
  );
  const title = assertText(input.title, 'Problem title', {
    minLength: 1,
    maxLength: PROBLEM_TITLE_MAX,
    requireNonBlank: true,
    rejectRawHtml: true,
  });
  if (!isChallengePlatform(input.platform)) {
    throw new AcademiaError('Invalid problem platform.');
  }
  const externalId = assertText(input.externalId ?? '', 'External ID', {
    maxLength: PROBLEM_EXTERNAL_ID_MAX,
  });
  const url = input.url ?? '';
  if (!isValidAcademiaUrl(url, false, PROBLEM_URL_MAX)) {
    throw new AcademiaError(
      'Problem URL must be empty or a valid http(s) URL (max 500 characters).',
    );
  }
  if (!isDifficultyBand(input.difficultyBand)) {
    throw new AcademiaError('Invalid difficulty band.');
  }
  const learningGoal = assertText(input.learningGoal, 'Learning goal', {
    minLength: 1,
    maxLength: PROBLEM_LEARNING_GOAL_MAX,
    requireNonBlank: true,
    rejectRawHtml: true,
  });
  const statement = assertText(input.statement ?? '', 'Problem statement', {
    maxLength: PROBLEM_STATEMENT_MAX,
    rejectRawHtml: true,
  });
  const inputSpec = assertText(input.inputSpec ?? '', 'Input spec', {
    maxLength: PROBLEM_SPEC_MAX,
    rejectRawHtml: true,
  });
  const outputSpec = assertText(input.outputSpec ?? '', 'Output spec', {
    maxLength: PROBLEM_SPEC_MAX,
    rejectRawHtml: true,
  });
  const constraints = assertText(input.constraints ?? '', 'Constraints', {
    maxLength: PROBLEM_SPEC_MAX,
    rejectRawHtml: true,
  });
  const sampleInput = assertText(input.sampleInput ?? '', 'Sample input', {
    maxLength: PROBLEM_SAMPLE_MAX,
  });
  const sampleOutput = assertText(input.sampleOutput ?? '', 'Sample output', {
    maxLength: PROBLEM_SAMPLE_MAX,
  });
  const purposeRole = input.purposeRole ?? '';
  if (purposeRole !== '' && !isProblemPurposeRole(purposeRole)) {
    throw new AcademiaError('Invalid problem purpose role.');
  }
  const targetMinutes =
    input.targetMinutes === undefined ? null : input.targetMinutes;
  if (
    targetMinutes !== null &&
    (!Number.isInteger(targetMinutes) ||
      targetMinutes < PROBLEM_TARGET_MINUTES_MIN ||
      targetMinutes > PROBLEM_TARGET_MINUTES_MAX)
  ) {
    throw new AcademiaError(
      `Target minutes must be an integer between ${PROBLEM_TARGET_MINUTES_MIN} and ${PROBLEM_TARGET_MINUTES_MAX}.`,
    );
  }
  const beforeYouSolve = assertText(
    input.beforeYouSolve ?? '',
    'Before You Solve',
    { maxLength: PROBLEM_BEFORE_YOU_SOLVE_MAX, rejectRawHtml: true },
  );
  const hintsInput = input.hints ?? [];
  const hintsErr = validateProblemHints(hintsInput);
  if (hintsErr !== null) {
    throw new AcademiaError(hintsErr);
  }
  if (hintsInput.length > PROBLEM_HINTS_MAX) {
    throw new AcademiaError(`At most ${PROBLEM_HINTS_MAX} hints are allowed.`);
  }
  const editorialSummary = assertText(
    input.editorialSummary ?? '',
    'Editorial summary',
    { maxLength: PROBLEM_EDITORIAL_SUMMARY_MAX, rejectRawHtml: true },
  );
  const order = assertNonNegativeInt(input.order, 'Problem order');
  return {
    milestoneId: input.milestoneId,
    topicIds,
    prerequisiteTopicIds,
    title,
    platform: input.platform,
    externalId,
    url,
    difficultyBand: input.difficultyBand,
    learningGoal,
    statement,
    inputSpec,
    outputSpec,
    constraints,
    sampleInput,
    sampleOutput,
    purposeRole,
    targetMinutes,
    beforeYouSolve,
    hints: [...hintsInput],
    editorialSummary,
    order,
  };
}

export async function listProblemBank(
  db: Firestore,
  teamId: string,
  maxResults?: number,
): Promise<ProblemBankItemRecord[]> {
  assertValidDocId(teamId, 'team ID');
  const snap = await getDocs(
    query(problemBankCol(db, teamId), limit(clampLimit(maxResults))),
  );
  const records: ProblemBankItemRecord[] = [];
  for (const d of snap.docs) {
    const parsed = parseProblemBankItem(
      d.id,
      teamId,
      d.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  records.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  return records;
}

export async function getProblemBankItem(
  db: Firestore,
  teamId: string,
  problemId: string,
): Promise<ProblemBankItemRecord | null> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(problemId, 'problem ID');
  const snap = await getDoc(problemBankRef(db, teamId, problemId));
  if (!snap.exists()) return null;
  return parseProblemBankItem(
    snap.id,
    teamId,
    snap.data() as Record<string, unknown>,
  );
}

export async function createProblemBankItem(
  db: Firestore,
  teamId: string,
  actorUid: string,
  problemId: string,
  input: ProblemBankItemInput,
): Promise<void> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(actorUid, 'actor UID');
  assertValidDocId(problemId, 'problem ID');
  const validated = validateProblemBankInput(input);
  await setDoc(problemBankRef(db, teamId, problemId), {
    teamId,
    ...validated,
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  });
}

export async function updateProblemBankItem(
  db: Firestore,
  teamId: string,
  problemId: string,
  input: ProblemBankItemInput,
): Promise<void> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(problemId, 'problem ID');
  const validated = validateProblemBankInput(input);
  await updateDoc(problemBankRef(db, teamId, problemId), {
    ...validated,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteProblemBankItem(
  db: Firestore,
  teamId: string,
  problemId: string,
): Promise<void> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(problemId, 'problem ID');
  await deleteDoc(problemBankRef(db, teamId, problemId));
}

// ---------------------------------------------------------------------------
// Shared Team Operations — Learning Resources
// ---------------------------------------------------------------------------

function validateResourceInput(input: LearningResourceInput) {
  assertValidDocId(input.topicId, 'topic ID');
  const title = assertText(input.title, 'Resource title', {
    minLength: 1,
    maxLength: RESOURCE_TITLE_MAX,
    requireNonBlank: true,
    rejectRawHtml: true,
  });
  if (!isValidAcademiaUrl(input.url, true, RESOURCE_URL_MAX)) {
    throw new AcademiaError(
      'Resource URL must be a valid http(s) URL (max 500 characters).',
    );
  }
  if (!isLearningResourceKind(input.kind)) {
    throw new AcademiaError('Invalid learning resource kind.');
  }
  const order = assertNonNegativeInt(input.order, 'Resource order');
  return {
    topicId: input.topicId,
    title,
    url: input.url,
    kind: input.kind,
    order,
  };
}

export async function listLearningResources(
  db: Firestore,
  teamId: string,
  maxResults?: number,
): Promise<LearningResourceRecord[]> {
  assertValidDocId(teamId, 'team ID');
  const snap = await getDocs(
    query(learningResourcesCol(db, teamId), limit(clampLimit(maxResults))),
  );
  const records: LearningResourceRecord[] = [];
  for (const d of snap.docs) {
    const parsed = parseLearningResource(
      d.id,
      teamId,
      d.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  records.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  return records;
}

export async function getLearningResource(
  db: Firestore,
  teamId: string,
  resourceId: string,
): Promise<LearningResourceRecord | null> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(resourceId, 'resource ID');
  const snap = await getDoc(learningResourceRef(db, teamId, resourceId));
  if (!snap.exists()) return null;
  return parseLearningResource(
    snap.id,
    teamId,
    snap.data() as Record<string, unknown>,
  );
}

export async function createLearningResource(
  db: Firestore,
  teamId: string,
  actorUid: string,
  resourceId: string,
  input: LearningResourceInput,
): Promise<void> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(actorUid, 'actor UID');
  assertValidDocId(resourceId, 'resource ID');
  const validated = validateResourceInput(input);
  await setDoc(learningResourceRef(db, teamId, resourceId), {
    teamId,
    ...validated,
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  });
}

export async function updateLearningResource(
  db: Firestore,
  teamId: string,
  resourceId: string,
  input: LearningResourceInput,
): Promise<void> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(resourceId, 'resource ID');
  const validated = validateResourceInput(input);
  await updateDoc(learningResourceRef(db, teamId, resourceId), {
    ...validated,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteLearningResource(
  db: Firestore,
  teamId: string,
  resourceId: string,
): Promise<void> {
  assertValidDocId(teamId, 'team ID');
  assertValidDocId(resourceId, 'resource ID');
  await deleteDoc(learningResourceRef(db, teamId, resourceId));
}

// ---------------------------------------------------------------------------
// Personal Owner-Only Operations — Topic Progress & Mastery
// ---------------------------------------------------------------------------

export async function listAcademiaProgress(
  db: Firestore,
  ownerUid: string,
  maxResults?: number,
): Promise<AcademiaProgressRecord[]> {
  assertValidDocId(ownerUid, 'owner UID');
  const snap = await getDocs(
    query(progressCol(db, ownerUid), limit(clampLimit(maxResults))),
  );
  const records: AcademiaProgressRecord[] = [];
  for (const d of snap.docs) {
    const parsed = parseAcademiaProgress(
      d.id,
      ownerUid,
      d.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  return records;
}

export async function getAcademiaProgress(
  db: Firestore,
  ownerUid: string,
  topicId: string,
): Promise<AcademiaProgressRecord | null> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(topicId, 'topic ID');
  const snap = await getDoc(progressRef(db, ownerUid, topicId));
  if (!snap.exists()) return null;
  return parseAcademiaProgress(
    snap.id,
    ownerUid,
    snap.data() as Record<string, unknown>,
  );
}

export async function upsertAcademiaProgress(
  db: Firestore,
  ownerUid: string,
  topicId: string,
  input: AcademiaProgressInput,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(topicId, 'topic ID');
  if (!isValidMasteryDimensions(input.dimensions)) {
    throw new AcademiaError(
      'Mastery dimensions must contain integer scores from 0 to 4.',
    );
  }
  if (!isValidMasteryScore(input.overallLevel)) {
    throw new AcademiaError('Overall mastery level must be an integer 0 to 4.');
  }
  if (!isTopicProgressStatus(input.status)) {
    throw new AcademiaError('Invalid topic progress status.');
  }
  const privateNote = assertText(input.privateNote ?? '', 'Private note', {
    maxLength: PRIVATE_NOTE_MAX,
  });

  const ref = progressRef(db, ownerUid, topicId);
  const existing = await getDoc(ref);
  const payload = {
    dimensions: {
      conceptual: input.dimensions.conceptual,
      implementation: input.dimensions.implementation,
      independent: input.dimensions.independent,
      transfer: input.dimensions.transfer,
    },
    overallLevel: input.overallLevel,
    status: input.status,
    privateNote,
    updatedAt: serverTimestamp(),
  };

  if (existing.exists()) {
    await updateDoc(ref, payload);
  } else {
    await setDoc(ref, {
      ownerUid,
      topicId,
      ...payload,
      schemaVersion: 1,
    });
  }
}

export async function deleteAcademiaProgress(
  db: Firestore,
  ownerUid: string,
  topicId: string,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(topicId, 'topic ID');
  await deleteDoc(progressRef(db, ownerUid, topicId));
}

// ---------------------------------------------------------------------------
// Personal Owner-Only Operations — Problem States
// ---------------------------------------------------------------------------

export async function listAcademiaProblemStates(
  db: Firestore,
  ownerUid: string,
  maxResults?: number,
): Promise<AcademiaProblemStateRecord[]> {
  assertValidDocId(ownerUid, 'owner UID');
  const snap = await getDocs(
    query(problemStatesCol(db, ownerUid), limit(clampLimit(maxResults))),
  );
  const records: AcademiaProblemStateRecord[] = [];
  for (const d of snap.docs) {
    const parsed = parseAcademiaProblemState(
      d.id,
      ownerUid,
      d.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  return records;
}

export async function getAcademiaProblemState(
  db: Firestore,
  ownerUid: string,
  problemId: string,
): Promise<AcademiaProblemStateRecord | null> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(problemId, 'problem ID');
  const snap = await getDoc(problemStateRef(db, ownerUid, problemId));
  if (!snap.exists()) return null;
  return parseAcademiaProblemState(
    snap.id,
    ownerUid,
    snap.data() as Record<string, unknown>,
  );
}

export async function upsertAcademiaProblemState(
  db: Firestore,
  ownerUid: string,
  problemId: string,
  input: AcademiaProblemStateInput,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(problemId, 'problem ID');
  if (!isAcademiaProblemStatus(input.status)) {
    throw new AcademiaError('Invalid problem status.');
  }
  if (!isAssistanceType(input.assistanceType)) {
    throw new AcademiaError('Invalid assistance type.');
  }
  if (!isValidStatusAssistancePair(input.status, input.assistanceType)) {
    throw new AcademiaError(
      `Invalid status/assistance pair: ${input.status} cannot use ${input.assistanceType}.`,
    );
  }
  if (typeof input.needsUpsolve !== 'boolean') {
    throw new AcademiaError('needsUpsolve must be a boolean.');
  }
  const firstAttemptAt =
    input.firstAttemptAtMs === undefined || input.firstAttemptAtMs === null
      ? null
      : toUtcTimestamp(input.firstAttemptAtMs, 'firstAttemptAt');
  const solvingTimeMinutes = assertOptionalNonNegativeInt(
    input.solvingTimeMinutes,
    'solvingTimeMinutes',
  );
  const wrongSubmissions = assertOptionalNonNegativeInt(
    input.wrongSubmissions,
    'wrongSubmissions',
  );
  const mistakeCategories = input.mistakeCategories ?? [];
  const catErr = validateMistakeCategories(
    mistakeCategories,
    PROBLEM_MISTAKE_CATEGORIES_MAX,
  );
  if (catErr !== null) {
    throw new AcademiaError(catErr);
  }
  const explanation = assertText(input.explanation ?? '', 'Explanation', {
    maxLength: PROBLEM_EXPLANATION_MAX,
  });
  const upsolveCode = assertText(input.upsolveCode ?? '', 'Upsolve code', {
    maxLength: UPSOLVE_CODE_MAX,
  });
  const upsolveLanguage = input.upsolveLanguage ?? 'cpp';
  if (!isSolutionLanguage(upsolveLanguage)) {
    throw new AcademiaError('Invalid upsolve code language.');
  }

  const ref = problemStateRef(db, ownerUid, problemId);
  const existing = await getDoc(ref);
  const payload = {
    status: input.status,
    assistanceType: input.assistanceType,
    needsUpsolve: input.needsUpsolve,
    firstAttemptAt,
    solvingTimeMinutes,
    wrongSubmissions,
    mistakeCategories: [...mistakeCategories],
    explanation,
    upsolveCode,
    upsolveLanguage,
    updatedAt: serverTimestamp(),
  };

  if (existing.exists()) {
    await updateDoc(ref, payload);
  } else {
    await setDoc(ref, {
      ownerUid,
      problemId,
      ...payload,
      schemaVersion: 1,
    });
  }
}

export async function deleteAcademiaProblemState(
  db: Firestore,
  ownerUid: string,
  problemId: string,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(problemId, 'problem ID');
  await deleteDoc(problemStateRef(db, ownerUid, problemId));
}

// ---------------------------------------------------------------------------
// Personal Owner-Only Operations — Mistake Logs
// ---------------------------------------------------------------------------

function validateMistakeLogInput(input: MistakeLogInput) {
  const topicId = input.topicId ?? '';
  if (topicId.length > DOC_ID_MAX || topicId.includes('/')) {
    throw new AcademiaError('Invalid topic ID.');
  }
  const problemId = input.problemId ?? '';
  if (problemId.length > DOC_ID_MAX || problemId.includes('/')) {
    throw new AcademiaError('Invalid problem ID.');
  }
  if (!isMistakeCategory(input.primaryCategory)) {
    throw new AcademiaError('Invalid primary mistake category.');
  }
  const secondaryCategories = input.secondaryCategories ?? [];
  const secErr = validateMistakeCategories(
    secondaryCategories,
    MISTAKE_SECONDARY_MAX,
    input.primaryCategory,
  );
  if (secErr !== null) {
    throw new AcademiaError(secErr);
  }
  const summary = assertText(input.summary, 'Mistake summary', {
    minLength: 1,
    maxLength: MISTAKE_SUMMARY_MAX,
    requireNonBlank: true,
    rejectRawHtml: true,
  });
  const lesson = assertText(input.lesson, 'Mistake lesson', {
    minLength: 1,
    maxLength: MISTAKE_LESSON_MAX,
    requireNonBlank: true,
    rejectRawHtml: true,
  });
  return {
    topicId,
    problemId,
    primaryCategory: input.primaryCategory,
    secondaryCategories: [...secondaryCategories],
    summary,
    lesson,
  };
}

export async function listMistakeLogs(
  db: Firestore,
  ownerUid: string,
  maxResults?: number,
): Promise<MistakeLogRecord[]> {
  assertValidDocId(ownerUid, 'owner UID');
  const snap = await getDocs(
    query(mistakeLogsCol(db, ownerUid), limit(clampLimit(maxResults))),
  );
  const records: MistakeLogRecord[] = [];
  for (const d of snap.docs) {
    const parsed = parseMistakeLog(
      d.id,
      ownerUid,
      d.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  records.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  return records;
}

export async function getMistakeLog(
  db: Firestore,
  ownerUid: string,
  entryId: string,
): Promise<MistakeLogRecord | null> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(entryId, 'mistake log ID');
  const snap = await getDoc(mistakeLogRef(db, ownerUid, entryId));
  if (!snap.exists()) return null;
  return parseMistakeLog(
    snap.id,
    ownerUid,
    snap.data() as Record<string, unknown>,
  );
}

export async function createMistakeLog(
  db: Firestore,
  ownerUid: string,
  input: MistakeLogInput,
): Promise<string> {
  assertValidDocId(ownerUid, 'owner UID');
  const validated = validateMistakeLogInput(input);
  const ref = await addDoc(mistakeLogsCol(db, ownerUid), {
    ownerUid,
    ...validated,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  });
  return ref.id;
}

export async function updateMistakeLog(
  db: Firestore,
  ownerUid: string,
  entryId: string,
  input: MistakeLogInput,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(entryId, 'mistake log ID');
  const validated = validateMistakeLogInput(input);
  await updateDoc(mistakeLogRef(db, ownerUid, entryId), {
    ...validated,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteMistakeLog(
  db: Firestore,
  ownerUid: string,
  entryId: string,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(entryId, 'mistake log ID');
  await deleteDoc(mistakeLogRef(db, ownerUid, entryId));
}

// ---------------------------------------------------------------------------
// Personal Owner-Only Operations — Revision Items
// ---------------------------------------------------------------------------

export async function listRevisionItems(
  db: Firestore,
  ownerUid: string,
  maxResults?: number,
): Promise<RevisionItemRecord[]> {
  assertValidDocId(ownerUid, 'owner UID');
  const snap = await getDocs(
    query(revisionItemsCol(db, ownerUid), limit(clampLimit(maxResults))),
  );
  const records: RevisionItemRecord[] = [];
  for (const d of snap.docs) {
    const parsed = parseRevisionItem(
      d.id,
      ownerUid,
      d.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  records.sort((a, b) => a.dueAt - b.dueAt);
  return records;
}

export async function getRevisionItem(
  db: Firestore,
  ownerUid: string,
  itemId: string,
): Promise<RevisionItemRecord | null> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(itemId, 'revision item ID');
  const snap = await getDoc(revisionItemRef(db, ownerUid, itemId));
  if (!snap.exists()) return null;
  return parseRevisionItem(
    snap.id,
    ownerUid,
    snap.data() as Record<string, unknown>,
  );
}

export async function createRevisionItem(
  db: Firestore,
  ownerUid: string,
  input: RevisionItemCreateInput,
  configuredIntervals: readonly number[] = DEFAULT_REVISION_INTERVALS_DAYS,
): Promise<string> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(input.topicId, 'topic ID');
  const problemId = input.problemId ?? '';
  if (problemId.length > DOC_ID_MAX || problemId.includes('/')) {
    throw new AcademiaError('Invalid problem ID.');
  }
  const intervalDays = getInitialRevisionIntervalDays(configuredIntervals);
  const baseMs = input.nowMs ?? Date.now();
  const dueAt = toUtcTimestamp(baseMs + intervalDays * MS_PER_DAY, 'dueAt');

  const ref = await addDoc(revisionItemsCol(db, ownerUid), {
    ownerUid,
    topicId: input.topicId,
    problemId,
    intervalDays,
    reviewAt: null,
    dueAt,
    reviewCount: 0,
    lastOutcome: null,
    status: 'due',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  });
  return ref.id;
}

export async function recordRevisionReview(
  db: Firestore,
  ownerUid: string,
  itemId: string,
  outcome: RevisionOutcome,
  configuredIntervals: readonly number[] = DEFAULT_REVISION_INTERVALS_DAYS,
  reviewAtMs: number = Date.now(),
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(itemId, 'revision item ID');
  if (!isRevisionOutcome(outcome)) {
    throw new AcademiaError('Invalid revision outcome.');
  }
  const ref = revisionItemRef(db, ownerUid, itemId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new AcademiaError('Revision item not found.');
  }
  const current = parseRevisionItem(
    snap.id,
    ownerUid,
    snap.data() as Record<string, unknown>,
  );
  if (!current) {
    throw new AcademiaError('Revision item has an invalid schema.');
  }

  const nextInterval = nextRevisionIntervalDays(
    current.intervalDays,
    outcome,
    configuredIntervals,
  );
  const reviewAt = toUtcTimestamp(reviewAtMs, 'reviewAt');
  const dueAt = toUtcTimestamp(
    reviewAt.toMillis() + nextInterval * MS_PER_DAY,
    'dueAt',
  );

  await updateDoc(ref, {
    intervalDays: nextInterval,
    reviewAt,
    dueAt,
    reviewCount: current.reviewCount + 1,
    lastOutcome: outcome,
    status: 'due',
    updatedAt: serverTimestamp(),
  });
}

export async function snoozeRevisionItem(
  db: Firestore,
  ownerUid: string,
  itemId: string,
  snoozeDays: number = DEFAULT_SNOOZE_DAYS,
  nowMs: number = Date.now(),
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(itemId, 'revision item ID');
  if (!Number.isInteger(snoozeDays) || snoozeDays < 1 || snoozeDays > 90) {
    throw new AcademiaError('Snooze days must be an integer between 1 and 90.');
  }
  const dueAt = toUtcTimestamp(nowMs + snoozeDays * MS_PER_DAY, 'dueAt');
  await updateDoc(revisionItemRef(db, ownerUid, itemId), {
    dueAt,
    status: 'snoozed',
    updatedAt: serverTimestamp(),
  });
}

export async function updateRevisionDueDate(
  db: Firestore,
  ownerUid: string,
  itemId: string,
  dueAtMs: number,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(itemId, 'revision item ID');
  const dueAt = toUtcTimestamp(dueAtMs, 'dueAt');
  await updateDoc(revisionItemRef(db, ownerUid, itemId), {
    dueAt,
    updatedAt: serverTimestamp(),
  });
}

export async function completeRevisionItem(
  db: Firestore,
  ownerUid: string,
  itemId: string,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(itemId, 'revision item ID');
  await updateDoc(revisionItemRef(db, ownerUid, itemId), {
    status: 'completed',
    updatedAt: serverTimestamp(),
  });
}

export async function reopenRevisionItem(
  db: Firestore,
  ownerUid: string,
  itemId: string,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(itemId, 'revision item ID');
  await updateDoc(revisionItemRef(db, ownerUid, itemId), {
    status: 'due',
    updatedAt: serverTimestamp(),
  });
}

export async function deleteRevisionItem(
  db: Firestore,
  ownerUid: string,
  itemId: string,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(itemId, 'revision item ID');
  await deleteDoc(revisionItemRef(db, ownerUid, itemId));
}

// ---------------------------------------------------------------------------
// Personal Owner-Only Operations — Assessments (Immutable Evidence)
// ---------------------------------------------------------------------------

export async function listAcademiaAssessments(
  db: Firestore,
  ownerUid: string,
  maxResults?: number,
): Promise<AcademiaAssessmentRecord[]> {
  assertValidDocId(ownerUid, 'owner UID');
  const snap = await getDocs(
    query(assessmentsCol(db, ownerUid), limit(clampLimit(maxResults))),
  );
  const records: AcademiaAssessmentRecord[] = [];
  for (const d of snap.docs) {
    const parsed = parseAcademiaAssessment(
      d.id,
      ownerUid,
      d.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  records.sort((a, b) => (b.recordedAt ?? 0) - (a.recordedAt ?? 0));
  return records;
}

export async function getAcademiaAssessment(
  db: Firestore,
  ownerUid: string,
  assessmentId: string,
): Promise<AcademiaAssessmentRecord | null> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(assessmentId, 'assessment ID');
  const snap = await getDoc(assessmentRef(db, ownerUid, assessmentId));
  if (!snap.exists()) return null;
  return parseAcademiaAssessment(
    snap.id,
    ownerUid,
    snap.data() as Record<string, unknown>,
  );
}

export async function createAcademiaAssessment(
  db: Firestore,
  ownerUid: string,
  input: AcademiaAssessmentInput,
): Promise<string> {
  assertValidDocId(ownerUid, 'owner UID');
  if (!isAssessmentKind(input.kind)) {
    throw new AcademiaError('Assessment kind must be "topic" or "milestone".');
  }
  assertValidDocId(input.targetId, 'assessment target ID');
  if (input.kind === 'milestone' && !isMilestoneId(input.targetId)) {
    throw new AcademiaError('Milestone assessment targetId must be M0–M7.');
  }
  if (!isValidMasteryDimensions(input.dimensions)) {
    throw new AcademiaError(
      'Mastery dimensions must contain integer scores from 0 to 4.',
    );
  }
  if (typeof input.assisted !== 'boolean') {
    throw new AcademiaError('assisted must be a boolean.');
  }
  const reflection = assertText(input.reflection ?? '', 'Reflection', {
    maxLength: ASSESSMENT_REFLECTION_MAX,
  });

  const ref = await addDoc(assessmentsCol(db, ownerUid), {
    ownerUid,
    kind: input.kind,
    targetId: input.targetId,
    dimensions: {
      conceptual: input.dimensions.conceptual,
      implementation: input.dimensions.implementation,
      independent: input.dimensions.independent,
      transfer: input.dimensions.transfer,
    },
    assisted: input.assisted,
    reflection,
    recordedAt: serverTimestamp(),
    schemaVersion: 1,
  });
  return ref.id;
}

export async function deleteAcademiaAssessment(
  db: Firestore,
  ownerUid: string,
  assessmentId: string,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  assertValidDocId(assessmentId, 'assessment ID');
  await deleteDoc(assessmentRef(db, ownerUid, assessmentId));
}

// ---------------------------------------------------------------------------
// Personal Owner-Only Operations — Settings / Preferences
// ---------------------------------------------------------------------------

export async function getAcademiaSettings(
  db: Firestore,
  ownerUid: string,
): Promise<AcademiaSettingsRecord | null> {
  assertValidDocId(ownerUid, 'owner UID');
  const snap = await getDoc(settingsRef(db, ownerUid));
  if (!snap.exists()) return null;
  return parseAcademiaSettings(ownerUid, snap.data() as Record<string, unknown>);
}

export async function upsertAcademiaSettings(
  db: Firestore,
  ownerUid: string,
  input: AcademiaSettingsInput,
): Promise<void> {
  assertValidDocId(ownerUid, 'owner UID');
  const err = validateRevisionIntervalsDays(input.revisionIntervalsDays);
  if (err !== null) {
    throw new AcademiaError(err);
  }
  const ref = settingsRef(db, ownerUid);
  const existing = await getDoc(ref);
  const payload = {
    revisionIntervalsDays: [...input.revisionIntervalsDays],
    updatedAt: serverTimestamp(),
  };
  if (existing.exists()) {
    await updateDoc(ref, payload);
  } else {
    await setDoc(ref, {
      ownerUid,
      ...payload,
      schemaVersion: 1,
    });
  }
}
