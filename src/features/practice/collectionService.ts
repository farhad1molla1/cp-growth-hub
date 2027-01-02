import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  COLLECTION_ITEMS_MAX,
  canAddCollectionItem,
  isValidCollectionDescription,
  isValidCollectionItemNote,
  isValidCollectionTitle,
  parseProblemCollection,
  parseProblemCollectionItem,
  type ProblemCollectionItemRecord,
  type ProblemCollectionRecord,
} from './collectionValidation';
import {
  createTeamProblem,
  createTeamSession,
  listTeamProblems,
} from './teamService';
import {
  isValidTeamProblemOrder,
  isValidTeamProblemTitle,
  isValidTeamProblemUrl,
  isValidTeamSessionTitle,
  normalizeTeamProblemUrl,
} from './teamValidation';

const DELETE_BATCH_LIMIT = 400; // Safely below Firestore's 500-op batch limit.

export class ProblemCollectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProblemCollectionError';
  }
}

function collectionsCol(db: Firestore, teamId: string) {
  return collection(db, 'teams', teamId, 'problemCollections');
}

function collectionDocRef(
  db: Firestore,
  teamId: string,
  collectionId: string,
) {
  return doc(db, 'teams', teamId, 'problemCollections', collectionId);
}

function itemsCol(db: Firestore, teamId: string, collectionId: string) {
  return collection(
    db,
    'teams',
    teamId,
    'problemCollections',
    collectionId,
    'items',
  );
}

function itemDocRef(
  db: Firestore,
  teamId: string,
  collectionId: string,
  itemId: string,
) {
  return doc(
    db,
    'teams',
    teamId,
    'problemCollections',
    collectionId,
    'items',
    itemId,
  );
}

export async function listProblemCollections(
  db: Firestore,
  teamId: string,
): Promise<ProblemCollectionRecord[]> {
  const q = query(
    collectionsCol(db, teamId),
    orderBy('createdAt', 'desc'),
    limit(50),
  );
  const snapshot = await getDocs(q);
  const records: ProblemCollectionRecord[] = [];
  for (const snap of snapshot.docs) {
    const parsed = parseProblemCollection(
      snap.id,
      teamId,
      snap.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  return records;
}

export async function createProblemCollection(
  db: Firestore,
  teamId: string,
  createdBy: string,
  input: { title: string; description?: string },
): Promise<string> {
  const title = input.title.trim();
  const description = (input.description ?? '').trim();
  if (!isValidCollectionTitle(title)) {
    throw new ProblemCollectionError(
      'Collection title is required and must be 120 characters or fewer.',
    );
  }
  if (!isValidCollectionDescription(description)) {
    throw new ProblemCollectionError(
      'Description must be 500 characters or fewer.',
    );
  }
  const ref = await addDoc(collectionsCol(db, teamId), {
    teamId,
    title,
    description,
    createdBy,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  });
  return ref.id;
}

export async function updateProblemCollection(
  db: Firestore,
  teamId: string,
  collectionId: string,
  input: { title: string; description?: string },
): Promise<void> {
  const title = input.title.trim();
  const description = (input.description ?? '').trim();
  if (!isValidCollectionTitle(title)) {
    throw new ProblemCollectionError(
      'Collection title is required and must be 120 characters or fewer.',
    );
  }
  if (!isValidCollectionDescription(description)) {
    throw new ProblemCollectionError(
      'Description must be 500 characters or fewer.',
    );
  }
  await updateDoc(collectionDocRef(db, teamId, collectionId), {
    title,
    description,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Safe lock-and-drain deletion of a Shared Problem Collection (creator or Admin).
 *
 * Sequence (closes concurrent item-creation race):
 * 1. Pre-flight check that caller is active member and (collection creator or Admin).
 * 2. Lock parent collection to `status: 'deleting'` so Rules reject new items/edits
 *    immediately (idempotent when retrying after a partial failure).
 * 3. Drain nested `items` subcollection in bounded `limit(400)` batches.
 * 4. Delete the parent collection document.
 */
export async function deleteProblemCollectionSafe(
  db: Firestore,
  teamId: string,
  actorUid: string,
  collectionId: string,
): Promise<void> {
  const cRef = collectionDocRef(db, teamId, collectionId);
  const [memberSnap, colSnap] = await Promise.all([
    getDoc(doc(db, 'teamMembers', actorUid)),
    getDoc(cRef),
  ]);

  if (!colSnap.exists()) {
    throw new ProblemCollectionError('Collection not found.');
  }
  const memberData = memberSnap.exists()
    ? (memberSnap.data() as Record<string, unknown>)
    : null;
  const isActive =
    memberData !== null &&
    memberData['teamId'] === teamId &&
    memberData['status'] === 'active';
  const isAdmin = isActive && memberData['role'] === 'admin';
  const isCreator = isActive && colSnap.data()['createdBy'] === actorUid;

  if (!isAdmin && !isCreator) {
    throw new ProblemCollectionError(
      'Only the collection creator or a Team Admin can delete this collection.',
    );
  }

  // Step 2: lock to 'deleting' (idempotent on retry)
  if (colSnap.data()['status'] !== 'deleting') {
    await updateDoc(cRef, {
      status: 'deleting',
      updatedAt: serverTimestamp(),
    });
  }

  // Step 3: drain nested items in bounded batches
  const nestedRef = itemsCol(db, teamId, collectionId);
  while (true) {
    const snap = await getDocs(query(nestedRef, limit(DELETE_BATCH_LIMIT)));
    if (snap.empty) break;
    const batch = writeBatch(db);
    for (const itemSnap of snap.docs) {
      batch.delete(itemSnap.ref);
    }
    await batch.commit();
    if (snap.size < DELETE_BATCH_LIMIT) break;
  }

  // Step 4: delete locked parent
  await deleteDoc(cRef);
}

export async function listCollectionItems(
  db: Firestore,
  teamId: string,
  collectionId: string,
): Promise<ProblemCollectionItemRecord[]> {
  const q = query(
    itemsCol(db, teamId, collectionId),
    orderBy('order', 'asc'),
    limit(100),
  );
  const snapshot = await getDocs(q);
  const records: ProblemCollectionItemRecord[] = [];
  for (const snap of snapshot.docs) {
    const parsed = parseProblemCollectionItem(
      snap.id,
      snap.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  return records;
}

export async function addCollectionItem(
  db: Firestore,
  teamId: string,
  collectionId: string,
  addedBy: string,
  input: {
    title: string;
    url?: string;
    note?: string;
    order: number;
    currentItemCount?: number;
  },
): Promise<string> {
  const title = input.title.trim();
  const url = (input.url ?? '').trim();
  const note = (input.note ?? '').trim();
  if (!isValidTeamProblemTitle(title)) {
    throw new ProblemCollectionError(
      'Problem title is required and must be 160 characters or fewer.',
    );
  }
  if (!isValidTeamProblemUrl(url)) {
    throw new ProblemCollectionError(
      'Problem URL must be empty or a valid http(s) URL (max 500 characters).',
    );
  }
  if (!isValidCollectionItemNote(note)) {
    throw new ProblemCollectionError('Note must be 300 characters or fewer.');
  }
  if (!isValidTeamProblemOrder(input.order)) {
    throw new ProblemCollectionError('Order must be a non-negative integer.');
  }

  let count = input.currentItemCount;
  if (count === undefined) {
    const existing = await getDocs(
      query(itemsCol(db, teamId, collectionId), limit(COLLECTION_ITEMS_MAX + 1)),
    );
    count = existing.size;
  }
  if (!canAddCollectionItem(count)) {
    throw new ProblemCollectionError(
      `Collections are limited to ${COLLECTION_ITEMS_MAX} items.`,
    );
  }

  const ref = await addDoc(itemsCol(db, teamId, collectionId), {
    title,
    url,
    order: input.order,
    note,
    addedBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  });
  return ref.id;
}

export async function updateCollectionItem(
  db: Firestore,
  teamId: string,
  collectionId: string,
  itemId: string,
  input: { title: string; url?: string; note?: string; order: number },
): Promise<void> {
  const title = input.title.trim();
  const url = (input.url ?? '').trim();
  const note = (input.note ?? '').trim();
  if (!isValidTeamProblemTitle(title)) {
    throw new ProblemCollectionError(
      'Problem title is required and must be 160 characters or fewer.',
    );
  }
  if (!isValidTeamProblemUrl(url)) {
    throw new ProblemCollectionError(
      'Problem URL must be empty or a valid http(s) URL (max 500 characters).',
    );
  }
  if (!isValidCollectionItemNote(note)) {
    throw new ProblemCollectionError('Note must be 300 characters or fewer.');
  }
  if (!isValidTeamProblemOrder(input.order)) {
    throw new ProblemCollectionError('Order must be a non-negative integer.');
  }
  await updateDoc(itemDocRef(db, teamId, collectionId, itemId), {
    title,
    url,
    note,
    order: input.order,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCollectionItem(
  db: Firestore,
  teamId: string,
  collectionId: string,
  itemId: string,
): Promise<void> {
  await deleteDoc(itemDocRef(db, teamId, collectionId, itemId));
}

export interface ImportCollectionResult {
  imported: number;
  skippedDuplicates: number;
  skippedInvalid: number;
  failed: number;
}

/**
 * Imports collection items into an existing active Team Practice session:
 * - Reuses `createTeamProblem` (so `addedBy` is bound strictly to `importerUid`).
 * - Never overwrites existing session problems.
 * - Skips duplicate URLs (normalized) or matching case-insensitive titles when URL is empty.
 * - Skips invalid entries and captures per-item failures cleanly.
 */
export async function importCollectionIntoSession(
  db: Firestore,
  teamId: string,
  sessionId: string,
  importerUid: string,
  items: readonly ProblemCollectionItemRecord[],
): Promise<ImportCollectionResult> {
  const existing = await listTeamProblems(db, teamId, sessionId);
  const existingUrls = new Set<string>();
  const existingNoUrlTitles = new Set<string>();
  let nextOrder = 0;

  for (const prob of existing) {
    const norm = normalizeTeamProblemUrl(prob.url);
    if (norm) {
      existingUrls.add(norm);
    } else {
      existingNoUrlTitles.add(prob.title.trim().toLowerCase());
    }
    if (prob.order >= nextOrder) {
      nextOrder = prob.order + 1;
    }
  }

  let imported = 0;
  let skippedDuplicates = 0;
  let skippedInvalid = 0;
  let failed = 0;

  for (const item of items) {
    const title = item.title.trim();
    const url = item.url.trim();
    if (!isValidTeamProblemTitle(title) || !isValidTeamProblemUrl(url)) {
      skippedInvalid++;
      continue;
    }

    const norm = normalizeTeamProblemUrl(url);
    if (norm) {
      if (existingUrls.has(norm)) {
        skippedDuplicates++;
        continue;
      }
    } else {
      const titleKey = title.toLowerCase();
      if (existingNoUrlTitles.has(titleKey)) {
        skippedDuplicates++;
        continue;
      }
    }

    try {
      await createTeamProblem(db, teamId, sessionId, importerUid, {
        title,
        url,
        order: nextOrder,
      });
      nextOrder++;
      if (norm) {
        existingUrls.add(norm);
      } else {
        existingNoUrlTitles.add(title.toLowerCase());
      }
      imported++;
    } catch {
      failed++;
    }
  }

  return { imported, skippedDuplicates, skippedInvalid, failed };
}

export interface StartCollaborativeWarmupResult {
  sessionId: string;
  importResult: ImportCollectionResult | null;
  importError?: string;
}

export interface StartCollaborativeWarmupDeps {
  createSession?: typeof createTeamSession;
  importItems?: typeof importCollectionIntoSession;
}

/**
 * Creates a standard Team Practice session pre-populated with valid items from
 * a Shared Problem Collection (v0.3-C).
 *
 * Reuses `createTeamSession()` and `importCollectionIntoSession()` directly:
 * zero new backend model, zero new lifecycle state, and `addedBy` is bound
 * strictly to `actorUid`.
 *
 * Failure contract:
 * - If `createTeamSession()` fails, throws immediately without attempting import.
 * - If `createTeamSession()` succeeds but `importCollectionIntoSession()` throws
 *   before completing, preserves and returns `sessionId` with `importResult: null`
 *   and `importError` so the UI can select and load the created session cleanly.
 */
export async function startCollaborativeWarmupSession(
  db: Firestore,
  teamId: string,
  actorUid: string,
  input: {
    title: string;
    status: 'scheduled' | 'active';
    items: readonly ProblemCollectionItemRecord[];
  },
  deps?: StartCollaborativeWarmupDeps,
): Promise<StartCollaborativeWarmupResult> {
  const title = input.title.trim();
  if (!isValidTeamSessionTitle(title)) {
    throw new ProblemCollectionError(
      'Session title is required and must be 120 characters or fewer.',
    );
  }
  const status = input.status === 'scheduled' ? 'scheduled' : 'active';
  const createSession = deps?.createSession ?? createTeamSession;
  const importItems = deps?.importItems ?? importCollectionIntoSession;

  const sessionId = await createSession(db, teamId, actorUid, {
    title,
    status,
  });

  try {
    const importResult = await importItems(
      db,
      teamId,
      sessionId,
      actorUid,
      input.items,
    );
    return { sessionId, importResult };
  } catch (error) {
    return {
      sessionId,
      importResult: null,
      importError:
        error instanceof Error && error.message
          ? error.message
          : 'Unable to import collection items.',
    };
  }
}
