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
  isValidOutcome,
  isValidProblemOrder,
  isValidProblemStatus,
  isValidProblemTitle,
  isValidProblemUrl,
  isValidSessionStatus,
  isValidSessionTitle,
  parseIndividualProblem,
  parseIndividualSession,
  type IndividualProblemRecord,
  type IndividualProblemStatus,
  type IndividualSessionRecord,
  type IndividualSessionStatus,
} from './individualValidation';

export class IndividualPracticeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IndividualPracticeError';
  }
}

function sessionsCollection(db: Firestore, ownerUid: string) {
  return collection(db, 'users', ownerUid, 'individualSessions');
}

function sessionDoc(db: Firestore, ownerUid: string, sessionId: string) {
  return doc(db, 'users', ownerUid, 'individualSessions', sessionId);
}

function problemsCollection(db: Firestore, ownerUid: string, sessionId: string) {
  return collection(
    db,
    'users',
    ownerUid,
    'individualSessions',
    sessionId,
    'problems',
  );
}

function problemDoc(
  db: Firestore,
  ownerUid: string,
  sessionId: string,
  problemId: string,
) {
  return doc(
    db,
    'users',
    ownerUid,
    'individualSessions',
    sessionId,
    'problems',
    problemId,
  );
}

export async function listIndividualSessions(
  db: Firestore,
  ownerUid: string,
): Promise<IndividualSessionRecord[]> {
  const q = query(
    sessionsCollection(db, ownerUid),
    orderBy('createdAt', 'desc'),
    limit(25),
  );
  const snapshot = await getDocs(q);
  const records: IndividualSessionRecord[] = [];
  for (const snap of snapshot.docs) {
    const parsed = parseIndividualSession(
      snap.id,
      ownerUid,
      snap.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  return records;
}

export async function getIndividualSession(
  db: Firestore,
  ownerUid: string,
  sessionId: string,
): Promise<IndividualSessionRecord | null> {
  const snap = await getDoc(sessionDoc(db, ownerUid, sessionId));
  if (!snap.exists()) return null;
  return parseIndividualSession(
    snap.id,
    ownerUid,
    snap.data() as Record<string, unknown>,
  );
}

export async function createIndividualSession(
  db: Firestore,
  ownerUid: string,
  input: { title: string; status?: IndividualSessionStatus },
): Promise<string> {
  const title = input.title.trim();
  if (!isValidSessionTitle(title)) {
    throw new IndividualPracticeError(
      'Session title must be between 1 and 120 characters.',
    );
  }

  const status = input.status ?? 'planned';
  if (!isValidSessionStatus(status)) {
    throw new IndividualPracticeError('Invalid session status.');
  }

  const ref = await addDoc(sessionsCollection(db, ownerUid), {
    ownerUid,
    title,
    status,
    outcome: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: status === 'completed' ? serverTimestamp() : null,
    schemaVersion: 1,
  });

  return ref.id;
}

export async function updateIndividualSession(
  db: Firestore,
  ownerUid: string,
  sessionId: string,
  input: {
    title: string;
    status: IndividualSessionStatus;
    outcome: string;
  },
): Promise<void> {
  const title = input.title.trim();
  if (!isValidSessionTitle(title)) {
    throw new IndividualPracticeError(
      'Session title must be between 1 and 120 characters.',
    );
  }
  if (!isValidSessionStatus(input.status)) {
    throw new IndividualPracticeError('Invalid session status.');
  }
  if (!isValidOutcome(input.outcome)) {
    throw new IndividualPracticeError(
      'Outcome must be 500 characters or fewer.',
    );
  }

  await updateDoc(sessionDoc(db, ownerUid, sessionId), {
    title,
    status: input.status,
    outcome: input.outcome,
    completedAt: input.status === 'completed' ? serverTimestamp() : null,
    updatedAt: serverTimestamp(),
  });
}

const DELETE_BATCH_LIMIT = 400; // Safely below Firestore's 500-operation batch limit.

/**
 * Spark-compatible deletion of an owner's Individual Practice session and all
 * nested `problems` documents (permitted by H3 §3.5 & H4 §4).
 *
 * Deletes nested problems in bounded batches first and deletes the parent
 * session document only after all child batches succeed. If any step fails,
 * the error propagates so callers never report a false successful delete.
 */
export async function deleteIndividualSession(
  db: Firestore,
  ownerUid: string,
  sessionId: string,
): Promise<void> {
  const problemsRef = problemsCollection(db, ownerUid, sessionId);

  while (true) {
    const snap = await getDocs(query(problemsRef, limit(DELETE_BATCH_LIMIT)));
    if (snap.empty) {
      break;
    }
    const batch = writeBatch(db);
    for (const problemSnap of snap.docs) {
      batch.delete(problemSnap.ref);
    }
    await batch.commit();

    if (snap.size < DELETE_BATCH_LIMIT) {
      break;
    }
  }

  await deleteDoc(sessionDoc(db, ownerUid, sessionId));
}

export async function listIndividualProblems(
  db: Firestore,
  ownerUid: string,
  sessionId: string,
): Promise<IndividualProblemRecord[]> {
  const q = query(
    problemsCollection(db, ownerUid, sessionId),
    orderBy('order', 'asc'),
    limit(100),
  );
  const snapshot = await getDocs(q);
  const records: IndividualProblemRecord[] = [];
  for (const snap of snapshot.docs) {
    const parsed = parseIndividualProblem(
      snap.id,
      snap.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  return records;
}

export async function createIndividualProblem(
  db: Firestore,
  ownerUid: string,
  sessionId: string,
  input: {
    title: string;
    url?: string;
    order: number;
    status?: IndividualProblemStatus;
  },
): Promise<string> {
  const title = input.title.trim();
  const url = (input.url ?? '').trim();
  const status = input.status ?? 'todo';

  if (!isValidProblemTitle(title)) {
    throw new IndividualPracticeError(
      'Problem title must be between 1 and 160 characters.',
    );
  }
  if (!isValidProblemUrl(url)) {
    throw new IndividualPracticeError(
      'Problem URL must be empty or start with http:// or https:// (max 500 characters).',
    );
  }
  if (!isValidProblemStatus(status)) {
    throw new IndividualPracticeError('Invalid problem status.');
  }
  if (!isValidProblemOrder(input.order)) {
    throw new IndividualPracticeError('Problem order must be a non-negative integer.');
  }

  const ref = await addDoc(problemsCollection(db, ownerUid, sessionId), {
    title,
    url,
    status,
    order: input.order,
    updatedAt: serverTimestamp(),
  });

  return ref.id;
}

export async function updateIndividualProblem(
  db: Firestore,
  ownerUid: string,
  sessionId: string,
  problemId: string,
  input: {
    title: string;
    url: string;
    status: IndividualProblemStatus;
    order: number;
  },
): Promise<void> {
  const title = input.title.trim();
  const url = input.url.trim();

  if (!isValidProblemTitle(title)) {
    throw new IndividualPracticeError(
      'Problem title must be between 1 and 160 characters.',
    );
  }
  if (!isValidProblemUrl(url)) {
    throw new IndividualPracticeError(
      'Problem URL must be empty or start with http:// or https:// (max 500 characters).',
    );
  }
  if (!isValidProblemStatus(input.status)) {
    throw new IndividualPracticeError('Invalid problem status.');
  }
  if (!isValidProblemOrder(input.order)) {
    throw new IndividualPracticeError('Problem order must be a non-negative integer.');
  }

  await updateDoc(problemDoc(db, ownerUid, sessionId, problemId), {
    title,
    url,
    status: input.status,
    order: input.order,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteIndividualProblem(
  db: Firestore,
  ownerUid: string,
  sessionId: string,
  problemId: string,
): Promise<void> {
  await deleteDoc(problemDoc(db, ownerUid, sessionId, problemId));
}
