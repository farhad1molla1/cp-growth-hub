/**
 * Firestore service layer for CP Academia structured topic lessons
 * (`teams/{teamId}/curriculumTopics/{topicId}/lessons/{lessonId}`).
 *
 * Security & architecture boundaries:
 * - Firestore Security Rules remain the authorization authority.
 * - Non-Admin callers MUST query `where('publicationStatus', '==', 'published')`
 *   so Rules allow list reads cleanly while blocking draft lessons.
 * - Uses existing memory-only Firestore client (no IndexedDB / no localStorage).
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import {
  isSolutionLanguage,
  type SolutionLanguage,
} from '../challenges/challengeValidation';
import {
  isLessonPublicationStatus,
  isLessonSectionType,
  validateLessonInput,
  type LessonInputLike,
  type LessonPublicationStatus,
  type LessonSectionType,
} from './academiaLessonValidation';
import { AcademiaError } from './academiaService';

export const DEFAULT_LESSON_LIST_LIMIT = 50;
export const MAX_LESSON_LIST_LIMIT = 100;
const DOC_ID_MAX = 128;

export interface AcademiaLessonRecord {
  id: string;
  teamId: string;
  topicId: string;
  sectionType: LessonSectionType;
  heading: string;
  body: string;
  codeSnippet: string;
  codeLanguage: SolutionLanguage;
  referenceUrls: string[];
  order: number;
  contentVersion: number;
  publicationStatus: LessonPublicationStatus;
  createdBy: string;
  createdAt: number | null;
  updatedAt: number | null;
  schemaVersion: 1;
}

export type AcademiaLessonInput = LessonInputLike;

export interface ListTopicLessonsOptions {
  /** Only Admins may pass `true`; ordinary members are restricted by Rules to published lessons. */
  includeDrafts?: boolean;
  maxResults?: number;
}

function assertValidId(id: string, label: string): void {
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

function lessonsCol(db: Firestore, teamId: string, topicId: string) {
  return collection(db, 'teams', teamId, 'curriculumTopics', topicId, 'lessons');
}

function lessonRef(
  db: Firestore,
  teamId: string,
  topicId: string,
  lessonId: string,
) {
  return doc(
    db,
    'teams',
    teamId,
    'curriculumTopics',
    topicId,
    'lessons',
    lessonId,
  );
}

function parseLesson(
  id: string,
  teamId: string,
  topicId: string,
  data: Record<string, unknown>,
): AcademiaLessonRecord | null {
  const rawUrls = data['referenceUrls'];
  const urls: string[] = [];
  if (!Array.isArray(rawUrls)) return null;
  for (const item of rawUrls) {
    if (typeof item !== 'string') return null;
    urls.push(item);
  }

  if (
    data['teamId'] !== teamId ||
    data['topicId'] !== topicId ||
    !isLessonSectionType(data['sectionType']) ||
    typeof data['heading'] !== 'string' ||
    typeof data['body'] !== 'string' ||
    typeof data['codeSnippet'] !== 'string' ||
    !isSolutionLanguage(data['codeLanguage']) ||
    typeof data['order'] !== 'number' ||
    typeof data['contentVersion'] !== 'number' ||
    !isLessonPublicationStatus(data['publicationStatus']) ||
    typeof data['createdBy'] !== 'string' ||
    data['schemaVersion'] !== 1
  ) {
    return null;
  }

  return {
    id,
    teamId,
    topicId,
    sectionType: data['sectionType'],
    heading: data['heading'],
    body: data['body'],
    codeSnippet: data['codeSnippet'],
    codeLanguage: data['codeLanguage'],
    referenceUrls: urls,
    order: data['order'],
    contentVersion: data['contentVersion'],
    publicationStatus: data['publicationStatus'],
    createdBy: data['createdBy'],
    createdAt: readTimestampMs(data['createdAt']),
    updatedAt: readTimestampMs(data['updatedAt']),
    schemaVersion: 1,
  };
}

export async function listTopicLessons(
  db: Firestore,
  teamId: string,
  topicId: string,
  options: ListTopicLessonsOptions = {},
): Promise<AcademiaLessonRecord[]> {
  assertValidId(teamId, 'team ID');
  assertValidId(topicId, 'topic ID');

  const maxResults = Math.min(
    options.maxResults ?? DEFAULT_LESSON_LIST_LIMIT,
    MAX_LESSON_LIST_LIMIT,
  );
  if (!Number.isInteger(maxResults) || maxResults < 1) {
    throw new AcademiaError('Query limit must be a positive integer.');
  }

  const q = options.includeDrafts
    ? query(lessonsCol(db, teamId, topicId), limit(maxResults))
    : query(
        lessonsCol(db, teamId, topicId),
        where('publicationStatus', '==', 'published'),
        limit(maxResults),
      );

  const snap = await getDocs(q);
  const records: AcademiaLessonRecord[] = [];
  for (const d of snap.docs) {
    const parsed = parseLesson(
      d.id,
      teamId,
      topicId,
      d.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  records.sort((a, b) => a.order - b.order || a.heading.localeCompare(b.heading));
  return records;
}

export async function getTopicLesson(
  db: Firestore,
  teamId: string,
  topicId: string,
  lessonId: string,
): Promise<AcademiaLessonRecord | null> {
  assertValidId(teamId, 'team ID');
  assertValidId(topicId, 'topic ID');
  assertValidId(lessonId, 'lesson ID');

  const snap = await getDoc(lessonRef(db, teamId, topicId, lessonId));
  if (!snap.exists()) return null;
  return parseLesson(
    snap.id,
    teamId,
    topicId,
    snap.data() as Record<string, unknown>,
  );
}

export async function createTopicLesson(
  db: Firestore,
  teamId: string,
  topicId: string,
  actorUid: string,
  lessonId: string,
  input: AcademiaLessonInput,
): Promise<void> {
  assertValidId(teamId, 'team ID');
  assertValidId(topicId, 'topic ID');
  assertValidId(actorUid, 'actor UID');
  assertValidId(lessonId, 'lesson ID');

  const err = validateLessonInput(input);
  if (err !== null) throw new AcademiaError(err);

  await setDoc(lessonRef(db, teamId, topicId, lessonId), {
    teamId,
    topicId,
    sectionType: input.sectionType,
    heading: input.heading,
    body: input.body,
    codeSnippet: input.codeSnippet ?? '',
    codeLanguage: input.codeLanguage ?? 'cpp',
    referenceUrls: [...(input.referenceUrls ?? [])],
    order: input.order,
    contentVersion: input.contentVersion,
    publicationStatus: input.publicationStatus,
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  });
}

export async function updateTopicLesson(
  db: Firestore,
  teamId: string,
  topicId: string,
  lessonId: string,
  input: AcademiaLessonInput,
): Promise<void> {
  assertValidId(teamId, 'team ID');
  assertValidId(topicId, 'topic ID');
  assertValidId(lessonId, 'lesson ID');

  const err = validateLessonInput(input);
  if (err !== null) throw new AcademiaError(err);

  await updateDoc(lessonRef(db, teamId, topicId, lessonId), {
    sectionType: input.sectionType,
    heading: input.heading,
    body: input.body,
    codeSnippet: input.codeSnippet ?? '',
    codeLanguage: input.codeLanguage ?? 'cpp',
    referenceUrls: [...(input.referenceUrls ?? [])],
    order: input.order,
    contentVersion: input.contentVersion,
    publicationStatus: input.publicationStatus,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteTopicLesson(
  db: Firestore,
  teamId: string,
  topicId: string,
  lessonId: string,
): Promise<void> {
  assertValidId(teamId, 'team ID');
  assertValidId(topicId, 'topic ID');
  assertValidId(lessonId, 'lesson ID');
  await deleteDoc(lessonRef(db, teamId, topicId, lessonId));
}
