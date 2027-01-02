import { readTimestampMs } from '../invitations/validation';
import {
  isValidTeamProblemOrder,
  isValidTeamProblemTitle,
  isValidTeamProblemUrl,
} from './teamValidation';

export type ProblemCollectionStatus = 'active' | 'deleting';

export const COLLECTION_TITLE_MAX = 120;
export const COLLECTION_DESCRIPTION_MAX = 500;
export const COLLECTION_ITEM_NOTE_MAX = 300;
/**
 * Approved MVP client/UI cap. Firestore Rules cannot reliably enforce an
 * arbitrary subcollection count, so this is enforced in client validation and UI.
 */
export const COLLECTION_ITEMS_MAX = 50;

export interface ProblemCollectionRecord {
  id: string;
  teamId: string;
  title: string;
  description: string;
  createdBy: string;
  status: ProblemCollectionStatus;
  createdAtMs: number | null;
  updatedAtMs: number | null;
  schemaVersion: 1;
}

export interface ProblemCollectionItemRecord {
  id: string;
  title: string;
  url: string;
  order: number;
  note: string;
  addedBy: string;
  createdAtMs: number | null;
  updatedAtMs: number | null;
  schemaVersion: 1;
}

export function isValidCollectionStatus(
  value: unknown,
): value is ProblemCollectionStatus {
  return value === 'active' || value === 'deleting';
}

export function isValidCollectionTitle(title: string): boolean {
  const len = title.trim().length;
  return len >= 1 && title.length <= COLLECTION_TITLE_MAX;
}

export function isValidCollectionDescription(description: string): boolean {
  return description.length <= COLLECTION_DESCRIPTION_MAX;
}

export function isValidCollectionItemNote(note: string): boolean {
  return note.length <= COLLECTION_ITEM_NOTE_MAX;
}

export function canAddCollectionItem(currentItemCount: number): boolean {
  return currentItemCount < COLLECTION_ITEMS_MAX;
}

export function parseProblemCollection(
  id: string,
  expectedTeamId: string,
  raw: Record<string, unknown> | undefined,
): ProblemCollectionRecord | null {
  if (!raw) return null;
  const teamId = raw['teamId'];
  const title = raw['title'];
  const description = raw['description'];
  const createdBy = raw['createdBy'];
  const status = raw['status'];
  const schemaVersion = raw['schemaVersion'];

  if (typeof teamId !== 'string' || teamId !== expectedTeamId) return null;
  if (typeof title !== 'string' || !isValidCollectionTitle(title)) return null;
  if (
    typeof description !== 'string' ||
    !isValidCollectionDescription(description)
  ) {
    return null;
  }
  if (typeof createdBy !== 'string' || createdBy.trim().length === 0) {
    return null;
  }
  if (!isValidCollectionStatus(status)) return null;
  if (schemaVersion !== 1) return null;

  return {
    id,
    teamId,
    title,
    description,
    createdBy,
    status,
    createdAtMs: readTimestampMs(raw['createdAt']),
    updatedAtMs: readTimestampMs(raw['updatedAt']),
    schemaVersion: 1,
  };
}

export function parseProblemCollectionItem(
  id: string,
  raw: Record<string, unknown> | undefined,
): ProblemCollectionItemRecord | null {
  if (!raw) return null;
  const title = raw['title'];
  const url = raw['url'];
  const order = raw['order'];
  const note = raw['note'];
  const addedBy = raw['addedBy'];
  const schemaVersion = raw['schemaVersion'];

  if (typeof title !== 'string' || !isValidTeamProblemTitle(title)) return null;
  if (typeof url !== 'string' || !isValidTeamProblemUrl(url)) return null;
  if (typeof order !== 'number' || !isValidTeamProblemOrder(order)) return null;
  if (typeof note !== 'string' || !isValidCollectionItemNote(note)) return null;
  if (typeof addedBy !== 'string' || addedBy.trim().length === 0) return null;
  if (schemaVersion !== 1) return null;

  return {
    id,
    title,
    url,
    order,
    note,
    addedBy,
    createdAtMs: readTimestampMs(raw['createdAt']),
    updatedAtMs: readTimestampMs(raw['updatedAt']),
    schemaVersion: 1,
  };
}
