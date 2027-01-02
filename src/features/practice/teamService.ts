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
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  isValidParticipantStatus,
  isValidTeamMessageProblemId,
  isValidTeamOutcome,
  isValidTeamProblemOrder,
  isValidTeamProblemTitle,
  isValidTeamProblemUrl,
  isValidTeamSessionMessageBody,
  isValidTeamSessionStatus,
  isValidTeamSessionTitle,
  parseTeamParticipant,
  parseTeamProblem,
  parseTeamSession,
  parseTeamSessionMessage,
  type ParticipantStatus,
  type TeamParticipantRecord,
  type TeamProblemRecord,
  type TeamSessionMessageRecord,
  type TeamSessionRecord,
  type TeamSessionStatus,
} from './teamValidation';

const DELETE_BATCH_LIMIT = 400; // Safely below Firestore's 500-op batch limit.

export class TeamPracticeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TeamPracticeError';
  }
}

function sessionsCol(db: Firestore, teamId: string) {
  return collection(db, 'teams', teamId, 'sessions');
}

function sessionDocRef(db: Firestore, teamId: string, sessionId: string) {
  return doc(db, 'teams', teamId, 'sessions', sessionId);
}

function problemsCol(db: Firestore, teamId: string, sessionId: string) {
  return collection(db, 'teams', teamId, 'sessions', sessionId, 'problems');
}

function problemDocRef(
  db: Firestore,
  teamId: string,
  sessionId: string,
  problemId: string,
) {
  return doc(db, 'teams', teamId, 'sessions', sessionId, 'problems', problemId);
}

function participantsCol(db: Firestore, teamId: string, sessionId: string) {
  return collection(db, 'teams', teamId, 'sessions', sessionId, 'participants');
}

function messagesCol(db: Firestore, teamId: string, sessionId: string) {
  return collection(db, 'teams', teamId, 'sessions', sessionId, 'messages');
}

function messageDocRef(
  db: Firestore,
  teamId: string,
  sessionId: string,
  messageId: string,
) {
  return doc(db, 'teams', teamId, 'sessions', sessionId, 'messages', messageId);
}

function participantDocRef(
  db: Firestore,
  teamId: string,
  sessionId: string,
  participantUid: string,
) {
  return doc(
    db,
    'teams',
    teamId,
    'sessions',
    sessionId,
    'participants',
    participantUid,
  );
}

export async function listTeamSessions(
  db: Firestore,
  teamId: string,
): Promise<TeamSessionRecord[]> {
  const q = query(
    sessionsCol(db, teamId),
    orderBy('createdAt', 'desc'),
    limit(25),
  );
  const snapshot = await getDocs(q);
  const records: TeamSessionRecord[] = [];
  for (const snap of snapshot.docs) {
    const parsed = parseTeamSession(
      snap.id,
      teamId,
      snap.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  return records;
}

export async function getTeamSession(
  db: Firestore,
  teamId: string,
  sessionId: string,
): Promise<TeamSessionRecord | null> {
  const snap = await getDoc(sessionDocRef(db, teamId, sessionId));
  if (!snap.exists()) return null;
  return parseTeamSession(
    snap.id,
    teamId,
    snap.data() as Record<string, unknown>,
  );
}

export async function createTeamSession(
  db: Firestore,
  teamId: string,
  actorUid: string,
  input: { title: string; status?: 'scheduled' | 'active' },
): Promise<string> {
  const title = input.title.trim();
  if (!isValidTeamSessionTitle(title)) {
    throw new TeamPracticeError(
      'Session title must be between 1 and 120 characters.',
    );
  }

  const status = input.status ?? 'scheduled';
  if (status !== 'scheduled' && status !== 'active') {
    throw new TeamPracticeError(
      'New team sessions must start as scheduled or active.',
    );
  }

  const ref = await addDoc(sessionsCol(db, teamId), {
    teamId,
    createdBy: actorUid,
    title,
    status,
    outcome: '',
    scheduledStartAt: null,
    startedAt: status === 'active' ? serverTimestamp() : null,
    completedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  });

  return ref.id;
}

export async function updateTeamSession(
  db: Firestore,
  teamId: string,
  sessionId: string,
  input: { title: string; status: TeamSessionStatus; outcome: string },
): Promise<void> {
  const title = input.title.trim();
  if (!isValidTeamSessionTitle(title)) {
    throw new TeamPracticeError(
      'Session title must be between 1 and 120 characters.',
    );
  }
  if (!isValidTeamSessionStatus(input.status)) {
    throw new TeamPracticeError('Invalid session status.');
  }
  if (!isValidTeamOutcome(input.outcome)) {
    throw new TeamPracticeError('Outcome must be 500 characters or fewer.');
  }

  await updateDoc(sessionDocRef(db, teamId, sessionId), {
    title,
    status: input.status,
    outcome: input.outcome,
    completedAt: input.status === 'completed' ? serverTimestamp() : null,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Admin-only deletion of a Team Practice session (enforced by firestore.rules).
 *
 * Deletion sequence (closes message/problem creation race):
 * 1. Pre-flight check that the caller is an active Team Admin.
 * 2. Lock the parent session to `status: 'deleting'` so Firestore Rules block
 *    all new problem/message writes immediately (idempotent on retry).
 * 3. Drain nested `problems` and `messages` subcollections in bounded
 *    `limit(400)` batches.
 * 4. Atomically delete the parent session and append a metadata-only
 *    `session_deleted` audit log entry.
 *
 * Note: `participants` docs are non-deletable by clients under H3 §3.8.
 */
export async function deleteTeamSessionAsAdmin(
  db: Firestore,
  teamId: string,
  adminUid: string,
  sessionId: string,
): Promise<void> {
  // Pre-flight check so a non-admin session creator never wipes nested data
  // before hitting the Admin-only rule on the parent session document.
  const memberSnap = await getDoc(doc(db, 'teamMembers', adminUid));
  const memberData = memberSnap.exists()
    ? (memberSnap.data() as Record<string, unknown>)
    : null;
  if (
    !memberData ||
    memberData['teamId'] !== teamId ||
    memberData['status'] !== 'active' ||
    memberData['role'] !== 'admin'
  ) {
    throw new TeamPracticeError(
      'Only an active Team Admin can delete a team session.',
    );
  }

  // Step 2: lock session to 'deleting' (idempotent if retrying after partial failure).
  const sRef = sessionDocRef(db, teamId, sessionId);
  const sSnap = await getDoc(sRef);
  if (!sSnap.exists()) {
    throw new TeamPracticeError('Team session not found.');
  }
  if (sSnap.data()['status'] !== 'deleting') {
    await updateDoc(sRef, {
      status: 'deleting',
      updatedAt: serverTimestamp(),
    });
  }

  const probsRef = problemsCol(db, teamId, sessionId);

  while (true) {
    const snap = await getDocs(query(probsRef, limit(DELETE_BATCH_LIMIT)));
    if (snap.empty) {
      break;
    }
    const batch = writeBatch(db);
    for (const probSnap of snap.docs) {
      batch.delete(probSnap.ref);
    }
    await batch.commit();
    if (snap.size < DELETE_BATCH_LIMIT) {
      break;
    }
  }

  const msgsRef = messagesCol(db, teamId, sessionId);
  while (true) {
    const snap = await getDocs(query(msgsRef, limit(DELETE_BATCH_LIMIT)));
    if (snap.empty) {
      break;
    }
    const batch = writeBatch(db);
    for (const msgSnap of snap.docs) {
      batch.delete(msgSnap.ref);
    }
    await batch.commit();
    if (snap.size < DELETE_BATCH_LIMIT) {
      break;
    }
  }

  const batch = writeBatch(db);
  batch.delete(sessionDocRef(db, teamId, sessionId));
  batch.set(doc(collection(db, 'auditLogs')), {
    teamId,
    actorUid: adminUid,
    action: 'session_deleted',
    targetType: 'team_session',
    targetId: sessionId,
    createdAt: serverTimestamp(),
    schemaVersion: 1,
  });
  await batch.commit();
}

export async function listTeamProblems(
  db: Firestore,
  teamId: string,
  sessionId: string,
): Promise<TeamProblemRecord[]> {
  const q = query(
    problemsCol(db, teamId, sessionId),
    orderBy('order', 'asc'),
    limit(100),
  );
  const snapshot = await getDocs(q);
  const records: TeamProblemRecord[] = [];
  for (const snap of snapshot.docs) {
    const parsed = parseTeamProblem(
      snap.id,
      snap.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  return records;
}

export async function createTeamProblem(
  db: Firestore,
  teamId: string,
  sessionId: string,
  actorUid: string,
  input: { title: string; url?: string; order: number },
): Promise<string> {
  const title = input.title.trim();
  const url = (input.url ?? '').trim();

  if (!isValidTeamProblemTitle(title)) {
    throw new TeamPracticeError(
      'Problem title must be between 1 and 160 characters.',
    );
  }
  if (!isValidTeamProblemUrl(url)) {
    throw new TeamPracticeError(
      'Problem URL must be empty or start with http:// or https:// (max 500 characters).',
    );
  }
  if (!isValidTeamProblemOrder(input.order)) {
    throw new TeamPracticeError('Problem order must be a non-negative integer.');
  }

  const ref = await addDoc(problemsCol(db, teamId, sessionId), {
    title,
    url,
    order: input.order,
    addedBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return ref.id;
}

export async function updateTeamProblem(
  db: Firestore,
  teamId: string,
  sessionId: string,
  problemId: string,
  input: { title: string; url: string; order: number },
): Promise<void> {
  const title = input.title.trim();
  const url = input.url.trim();

  if (!isValidTeamProblemTitle(title)) {
    throw new TeamPracticeError(
      'Problem title must be between 1 and 160 characters.',
    );
  }
  if (!isValidTeamProblemUrl(url)) {
    throw new TeamPracticeError(
      'Problem URL must be empty or start with http:// or https:// (max 500 characters).',
    );
  }
  if (!isValidTeamProblemOrder(input.order)) {
    throw new TeamPracticeError('Problem order must be a non-negative integer.');
  }

  await updateDoc(problemDocRef(db, teamId, sessionId, problemId), {
    title,
    url,
    order: input.order,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteTeamProblem(
  db: Firestore,
  teamId: string,
  sessionId: string,
  problemId: string,
): Promise<void> {
  await deleteDoc(problemDocRef(db, teamId, sessionId, problemId));
}

export async function listTeamParticipants(
  db: Firestore,
  teamId: string,
  sessionId: string,
): Promise<TeamParticipantRecord[]> {
  const q = query(participantsCol(db, teamId, sessionId), limit(100));
  const snapshot = await getDocs(q);
  const records: TeamParticipantRecord[] = [];
  for (const snap of snapshot.docs) {
    const parsed = parseTeamParticipant(
      snap.id,
      snap.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  return records;
}

export async function joinTeamSession(
  db: Firestore,
  teamId: string,
  sessionId: string,
  participantUid: string,
): Promise<void> {
  await setDoc(participantDocRef(db, teamId, sessionId, participantUid), {
    uid: participantUid,
    status: 'joined',
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateOwnParticipantStatus(
  db: Firestore,
  teamId: string,
  sessionId: string,
  participantUid: string,
  status: ParticipantStatus,
): Promise<void> {
  if (!isValidParticipantStatus(status)) {
    throw new TeamPracticeError('Invalid participant status.');
  }
  await updateDoc(participantDocRef(db, teamId, sessionId, participantUid), {
    status,
    updatedAt: serverTimestamp(),
  });
}

export async function listTeamSessionMessages(
  db: Firestore,
  teamId: string,
  sessionId: string,
): Promise<TeamSessionMessageRecord[]> {
  // Query newest 100 messages descending, then reverse for chronological display.
  const q = query(
    messagesCol(db, teamId, sessionId),
    orderBy('createdAt', 'desc'),
    limit(100),
  );
  const snapshot = await getDocs(q);
  const records: TeamSessionMessageRecord[] = [];
  for (const snap of snapshot.docs) {
    const parsed = parseTeamSessionMessage(
      snap.id,
      teamId,
      sessionId,
      snap.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  records.reverse();
  return records;
}

export async function createTeamSessionMessage(
  db: Firestore,
  teamId: string,
  sessionId: string,
  authorUid: string,
  rawBody: string,
  rawProblemId?: string,
): Promise<string> {
  const body = rawBody.trim();
  if (!isValidTeamSessionMessageBody(body)) {
    throw new TeamPracticeError(
      'Message cannot be empty and must be 1000 characters or fewer.',
    );
  }
  const hasProblemId = rawProblemId !== undefined && rawProblemId.trim().length > 0;
  let problemId: string | undefined;
  if (hasProblemId) {
    const trimmedProblemId = rawProblemId!.trim();
    if (!isValidTeamMessageProblemId(trimmedProblemId)) {
      throw new TeamPracticeError('Select a valid session problem.');
    }
    problemId = trimmedProblemId;
  }
  const ref = await addDoc(messagesCol(db, teamId, sessionId), {
    teamId,
    sessionId,
    authorUid,
    body,
    ...(problemId !== undefined ? { problemId } : {}),
    createdAt: serverTimestamp(),
    schemaVersion: 1,
  });
  return ref.id;
}

export async function deleteTeamSessionMessage(
  db: Firestore,
  teamId: string,
  sessionId: string,
  messageId: string,
): Promise<void> {
  await deleteDoc(messageDocRef(db, teamId, sessionId, messageId));
}
