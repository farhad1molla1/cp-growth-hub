import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  CHALLENGE_AUDIT_ACTION,
  CHALLENGE_AUDIT_TARGET_TYPE,
  CHALLENGE_DOC_ID_MAX,
  CHALLENGE_DOC_ID_MIN,
  challengeDeleteAuditId,
  isChallengeParticipantStatus,
  isChallengePlatform,
  isChallengeStatus,
  isValidChallengeCounts,
  isValidChallengeDifficulty,
  isValidChallengeNote,
  isValidChallengeOutcome,
  isValidChallengeTitle,
  isValidChallengeUrl,
  statusToCountField,
  type ChallengeCountsRecord,
  type ChallengeParticipantRecord,
  type ChallengeParticipantStatus,
  type ChallengePlatform,
  type ChallengeRecord,
  type ChallengeStatus,
} from './challengeValidation';

export const DEFAULT_CHALLENGE_LIST_LIMIT = 25;
export const MAX_CHALLENGE_LIST_LIMIT = 100;

/**
 * Default visible statuses for ordinary team members.
 * Excludes `deleting` so Firestore list queries satisfy Security Rules cleanly.
 */
export const DEFAULT_VISIBLE_CHALLENGE_STATUSES: readonly ChallengeStatus[] = [
  'active',
  'completed',
  'closed',
] as const;

export class ChallengeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChallengeError';
  }
}

export interface CreateChallengeInput {
  teamId: string;
  actorUid: string;
  title: string;
  url?: string;
  platform: ChallengePlatform;
  note: string;
  difficulty?: string;
}

export interface CreateChallengeResult {
  id: string;
  challenge: ChallengeRecord;
}

export interface ListChallengesOptions {
  status?: ChallengeStatus | readonly ChallengeStatus[];
  maxResults?: number;
}

export interface UpdateChallengeInput {
  title: string;
  url?: string;
  platform: ChallengePlatform;
  note: string;
  difficulty?: string;
}

function challengesCol(db: Firestore, teamId: string) {
  return collection(db, 'teams', teamId, 'challenges');
}

function challengeDocRef(db: Firestore, teamId: string, challengeId: string) {
  return doc(db, 'teams', teamId, 'challenges', challengeId);
}

function challengeCountsDocRef(
  db: Firestore,
  teamId: string,
  challengeId: string,
) {
  return doc(db, 'teams', teamId, 'challenges', challengeId, 'meta', 'counts');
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

function assertValidDocId(id: string, label: string): void {
  if (
    typeof id !== 'string' ||
    id.length < CHALLENGE_DOC_ID_MIN ||
    id.length > CHALLENGE_DOC_ID_MAX ||
    id.includes('/')
  ) {
    throw new ChallengeError(`Invalid ${label}.`);
  }
}

function validateEditableFields(input: {
  title: string;
  url?: string;
  platform: ChallengePlatform;
  note: string;
  difficulty?: string;
}): {
  title: string;
  url: string;
  platform: ChallengePlatform;
  note: string;
  difficulty: string;
} {
  const url = input.url ?? '';
  const difficulty = input.difficulty ?? '';

  if (!isValidChallengeTitle(input.title)) {
    throw new ChallengeError(
      'Challenge title must be 1–160 characters and cannot be whitespace-only.',
    );
  }
  if (!isValidChallengeUrl(url)) {
    throw new ChallengeError(
      'Challenge URL must be empty or a valid http:// or https:// URL (max 500 characters).',
    );
  }
  if (!isChallengePlatform(input.platform)) {
    throw new ChallengeError('Invalid challenge platform.');
  }
  if (!isValidChallengeNote(input.note)) {
    throw new ChallengeError(
      'Challenge note must be 1–500 characters and cannot be whitespace-only.',
    );
  }
  if (!isValidChallengeDifficulty(difficulty)) {
    throw new ChallengeError(
      'Challenge difficulty must be 40 characters or fewer.',
    );
  }

  return {
    title: input.title,
    url,
    platform: input.platform,
    note: input.note,
    difficulty,
  };
}

/**
 * Safely maps a raw Firestore challenge document into a plain ChallengeRecord.
 * Returns null if required fields or types do not match the approved schema.
 */
export function parseChallenge(
  id: string,
  expectedTeamId: string,
  raw: Record<string, unknown> | undefined,
): ChallengeRecord | null {
  if (!raw) return null;

  const teamId = raw['teamId'];
  const createdBy = raw['createdBy'];
  const title = raw['title'];
  const url = raw['url'];
  const platform = raw['platform'];
  const note = raw['note'];
  const difficulty = raw['difficulty'];
  const status = raw['status'];
  const outcome = raw['outcome'];
  const schemaVersion = raw['schemaVersion'];

  if (typeof teamId !== 'string' || teamId !== expectedTeamId) return null;
  if (typeof createdBy !== 'string' || createdBy.length === 0) return null;
  if (!isValidChallengeTitle(title)) return null;
  if (url !== undefined && !isValidChallengeUrl(url)) return null;
  if (!isChallengePlatform(platform)) return null;
  if (!isValidChallengeNote(note)) return null;
  if (difficulty !== undefined && !isValidChallengeDifficulty(difficulty)) {
    return null;
  }
  if (!isChallengeStatus(status)) return null;
  if (!isValidChallengeOutcome(outcome)) return null;
  if (schemaVersion !== 1) return null;

  return {
    id,
    teamId,
    createdBy,
    title,
    url: typeof url === 'string' ? url : '',
    platform,
    note,
    difficulty: typeof difficulty === 'string' ? difficulty : '',
    status,
    outcome,
    createdAtMs: readTimestampMs(raw['createdAt']),
    updatedAtMs: readTimestampMs(raw['updatedAt']),
    endedAtMs: readTimestampMs(raw['endedAt']),
    schemaVersion: 1,
  };
}

/**
 * Atomically creates a new active challenge and its zero-initialized
 * `meta/counts` document using a single Firestore writeBatch.
 *
 * Service-controlled fields (`createdBy`, `status`, `outcome`, timestamps,
 * `endedAt`, `schemaVersion`, and initial counts) cannot be injected by callers.
 * Firestore Security Rules remain the authoritative authorization boundary.
 */
export async function createChallenge(
  db: Firestore,
  input: CreateChallengeInput,
): Promise<CreateChallengeResult> {
  if (typeof input.actorUid !== 'string' || input.actorUid.trim().length === 0) {
    throw new ChallengeError('Authentication required to create a challenge.');
  }
  assertValidDocId(input.teamId, 'teamId');

  const fields = validateEditableFields(input);
  const cRef = doc(challengesCol(db, input.teamId));
  const countsRef = challengeCountsDocRef(db, input.teamId, cRef.id);

  const batch = writeBatch(db);
  batch.set(cRef, {
    teamId: input.teamId,
    createdBy: input.actorUid,
    title: fields.title,
    url: fields.url,
    platform: fields.platform,
    note: fields.note,
    difficulty: fields.difficulty,
    status: 'active',
    outcome: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    endedAt: null,
    schemaVersion: 1,
  });
  batch.set(countsRef, {
    interestedCount: 0,
    tryingCount: 0,
    solvedCount: 0,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  return {
    id: cRef.id,
    challenge: {
      id: cRef.id,
      teamId: input.teamId,
      createdBy: input.actorUid,
      title: fields.title,
      url: fields.url,
      platform: fields.platform,
      note: fields.note,
      difficulty: fields.difficulty,
      status: 'active',
      outcome: '',
      createdAtMs: null,
      updatedAtMs: null,
      endedAtMs: null,
      schemaVersion: 1,
    },
  };
}

/**
 * Lists challenges for a single team using the approved composite index
 * (`status ASC`, `createdAt DESC`).
 *
 * Defaults to `['active', 'completed', 'closed']` so ordinary members satisfy
 * Security Rules without matching `deleting` documents. Never reads
 * `participants/*` subcollections.
 */
export async function listChallenges(
  db: Firestore,
  teamId: string,
  options: ListChallengesOptions = {},
): Promise<ChallengeRecord[]> {
  assertValidDocId(teamId, 'teamId');

  const maxResults = options.maxResults ?? DEFAULT_CHALLENGE_LIST_LIMIT;
  if (
    !Number.isInteger(maxResults) ||
    maxResults < 1 ||
    maxResults > MAX_CHALLENGE_LIST_LIMIT
  ) {
    throw new ChallengeError(
      `maxResults must be an integer between 1 and ${MAX_CHALLENGE_LIST_LIMIT}.`,
    );
  }

  const colRef = challengesCol(db, teamId);
  const statusFilter = options.status ?? DEFAULT_VISIBLE_CHALLENGE_STATUSES;

  let q;
  if (typeof statusFilter === 'string') {
    if (!isChallengeStatus(statusFilter)) {
      throw new ChallengeError('Invalid challenge status filter.');
    }
    q = query(
      colRef,
      where('status', '==', statusFilter),
      orderBy('createdAt', 'desc'),
      limit(maxResults),
    );
  } else {
    if (
      statusFilter.length === 0 ||
      statusFilter.length > 10 ||
      !statusFilter.every(isChallengeStatus)
    ) {
      throw new ChallengeError('Invalid challenge status filter list.');
    }
    q = query(
      colRef,
      where('status', 'in', [...statusFilter]),
      orderBy('createdAt', 'desc'),
      limit(maxResults),
    );
  }

  const snapshot = await getDocs(q);
  const records: ChallengeRecord[] = [];
  for (const snap of snapshot.docs) {
    const parsed = parseChallenge(
      snap.id,
      teamId,
      snap.data() as Record<string, unknown>,
    );
    if (parsed) records.push(parsed);
  }
  return records;
}

/**
 * Updates only the editable metadata fields of an active challenge.
 * Does NOT modify `teamId`, `createdBy`, `status`, `outcome`, `createdAt`,
 * `endedAt`, or `schemaVersion`.
 *
 * Firestore Security Rules enforce creator/Admin permission and active-only
 * mutability. Missing challenges surface Firestore's `not-found` error.
 */
export async function updateChallenge(
  db: Firestore,
  teamId: string,
  challengeId: string,
  input: UpdateChallengeInput,
): Promise<void> {
  assertValidDocId(teamId, 'teamId');
  assertValidDocId(challengeId, 'challengeId');

  const fields = validateEditableFields(input);

  await updateDoc(challengeDocRef(db, teamId, challengeId), {
    title: fields.title,
    url: fields.url,
    platform: fields.platform,
    note: fields.note,
    difficulty: fields.difficulty,
    updatedAt: serverTimestamp(),
  });
}

// ---------------------------------------------------------------------------
// M3-B: Participant & Aggregate Counter Operations
// ---------------------------------------------------------------------------

function challengeParticipantDocRef(
  db: Firestore,
  teamId: string,
  challengeId: string,
  participantUid: string,
) {
  return doc(
    db,
    'teams',
    teamId,
    'challenges',
    challengeId,
    'participants',
    participantUid,
  );
}

/**
 * Safely parses a raw participant document into a plain
 * ChallengeParticipantRecord. Returns null if malformed or UID mismatched.
 */
export function parseChallengeParticipant(
  expectedUid: string,
  raw: Record<string, unknown> | undefined,
): ChallengeParticipantRecord | null {
  if (!raw) return null;
  const uid = raw['uid'];
  const status = raw['status'];
  if (typeof uid !== 'string' || uid !== expectedUid || uid.length === 0) {
    return null;
  }
  if (!isChallengeParticipantStatus(status)) return null;

  const joinedAtMs = readTimestampMs(raw['joinedAt']);
  const updatedAtMs = readTimestampMs(raw['updatedAt']);
  if (joinedAtMs === null || updatedAtMs === null) return null;

  return { uid, status, joinedAtMs, updatedAtMs };
}

/**
 * Safely parses a raw `meta/counts` document into a plain
 * ChallengeCountsRecord. Returns null if missing, negative, fractional,
 * or missing a valid `updatedAt` timestamp.
 */
export function parseChallengeCounts(
  raw: Record<string, unknown> | undefined,
): ChallengeCountsRecord | null {
  if (!raw) return null;
  const updatedAtMs = readTimestampMs(raw['updatedAt']);
  if (updatedAtMs === null) return null;
  if (!isValidChallengeCounts(raw)) return null;

  return {
    interestedCount: raw['interestedCount'],
    tryingCount: raw['tryingCount'],
    solvedCount: raw['solvedCount'],
    updatedAtMs,
  };
}

/**
 * Reads only the specified participant document (never lists the collection).
 * Firestore Security Rules enforce owner-only read access.
 */
export async function getOwnChallengeParticipant(
  db: Firestore,
  teamId: string,
  challengeId: string,
  participantUid: string,
): Promise<ChallengeParticipantRecord | null> {
  assertValidDocId(teamId, 'teamId');
  assertValidDocId(challengeId, 'challengeId');
  assertValidDocId(participantUid, 'participantUid');

  const snap = await getDoc(
    challengeParticipantDocRef(db, teamId, challengeId, participantUid),
  );
  if (!snap.exists()) return null;
  const parsed = parseChallengeParticipant(
    participantUid,
    snap.data() as Record<string, unknown>,
  );
  if (!parsed) {
    throw new ChallengeError('Malformed participant record.');
  }
  return parsed;
}

/**
 * Reads the shared `meta/counts` aggregate document for a challenge.
 * Returns null if missing; throws ChallengeError if malformed.
 */
export async function getChallengeCounts(
  db: Firestore,
  teamId: string,
  challengeId: string,
): Promise<ChallengeCountsRecord | null> {
  assertValidDocId(teamId, 'teamId');
  assertValidDocId(challengeId, 'challengeId');

  const snap = await getDoc(challengeCountsDocRef(db, teamId, challengeId));
  if (!snap.exists()) return null;
  const parsed = parseChallengeCounts(snap.data() as Record<string, unknown>);
  if (!parsed) {
    throw new ChallengeError('Challenge counters are invalid.');
  }
  return parsed;
}

/**
 * Atomically joins an active challenge with initial status `'interested'`.
 * Idempotent: if the caller already joined, returns their existing valid
 * status without writing or incrementing counters.
 */
export async function joinChallenge(
  db: Firestore,
  teamId: string,
  challengeId: string,
  actorUid: string,
): Promise<ChallengeParticipantStatus> {
  if (typeof actorUid !== 'string' || actorUid.trim().length === 0) {
    throw new ChallengeError('Authentication required to join a challenge.');
  }
  assertValidDocId(teamId, 'teamId');
  assertValidDocId(challengeId, 'challengeId');

  const chalRef = challengeDocRef(db, teamId, challengeId);
  const partRef = challengeParticipantDocRef(db, teamId, challengeId, actorUid);
  const countsRef = challengeCountsDocRef(db, teamId, challengeId);

  return runTransaction(db, async (tx) => {
    const chalSnap = await tx.get(chalRef);
    if (!chalSnap.exists()) {
      throw new ChallengeError('Challenge not found.');
    }
    if (chalSnap.data()['status'] !== 'active') {
      throw new ChallengeError('Only active challenges can be joined.');
    }

    const [partSnap, countsSnap] = await Promise.all([
      tx.get(partRef),
      tx.get(countsRef),
    ]);

    if (partSnap.exists()) {
      const existing = parseChallengeParticipant(
        actorUid,
        partSnap.data() as Record<string, unknown>,
      );
      if (!existing) {
        throw new ChallengeError('Malformed participant record.');
      }
      return existing.status;
    }

    if (!countsSnap.exists()) {
      throw new ChallengeError('Challenge counters are unavailable.');
    }
    const rawCounts = countsSnap.data() as Record<string, unknown>;
    if (!isValidChallengeCounts(rawCounts)) {
      throw new ChallengeError('Challenge counters are invalid.');
    }

    tx.set(partRef, {
      uid: actorUid,
      status: 'interested',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    tx.update(countsRef, {
      interestedCount: rawCounts['interestedCount'] + 1,
      updatedAt: serverTimestamp(),
    });

    return 'interested';
  });
}

/**
 * Atomically joins or updates the caller's participation status and adjusts
 * aggregate counters in a single Firestore transaction.
 * Same-status updates are explicit no-ops with zero writes.
 */
export async function setChallengeParticipantStatus(
  db: Firestore,
  teamId: string,
  challengeId: string,
  actorUid: string,
  status: ChallengeParticipantStatus,
): Promise<ChallengeParticipantStatus> {
  if (typeof actorUid !== 'string' || actorUid.trim().length === 0) {
    throw new ChallengeError(
      'Authentication required to update participation status.',
    );
  }
  assertValidDocId(teamId, 'teamId');
  assertValidDocId(challengeId, 'challengeId');

  const newField = statusToCountField(status);
  if (!isChallengeParticipantStatus(status) || !newField) {
    throw new ChallengeError('Invalid participant status.');
  }

  const chalRef = challengeDocRef(db, teamId, challengeId);
  const partRef = challengeParticipantDocRef(db, teamId, challengeId, actorUid);
  const countsRef = challengeCountsDocRef(db, teamId, challengeId);

  return runTransaction(db, async (tx) => {
    const chalSnap = await tx.get(chalRef);
    if (!chalSnap.exists()) {
      throw new ChallengeError('Challenge not found.');
    }
    if (chalSnap.data()['status'] !== 'active') {
      throw new ChallengeError(
        'Only active challenges allow participation updates.',
      );
    }

    const [partSnap, countsSnap] = await Promise.all([
      tx.get(partRef),
      tx.get(countsRef),
    ]);

    if (!countsSnap.exists()) {
      throw new ChallengeError('Challenge counters are unavailable.');
    }
    const rawCounts = countsSnap.data() as Record<string, unknown>;
    if (!isValidChallengeCounts(rawCounts)) {
      throw new ChallengeError('Challenge counters are invalid.');
    }

    if (!partSnap.exists()) {
      tx.set(partRef, {
        uid: actorUid,
        status,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(countsRef, {
        [newField]: rawCounts[newField] + 1,
        updatedAt: serverTimestamp(),
      });
      return status;
    }

    const existing = parseChallengeParticipant(
      actorUid,
      partSnap.data() as Record<string, unknown>,
    );
    if (!existing) {
      throw new ChallengeError('Malformed participant record.');
    }

    if (existing.status === status) {
      return existing.status;
    }

    const oldField = statusToCountField(existing.status);
    if (!oldField || rawCounts[oldField] < 1) {
      throw new ChallengeError('Challenge counters are inconsistent.');
    }

    tx.update(partRef, {
      status,
      updatedAt: serverTimestamp(),
    });
    tx.update(countsRef, {
      [oldField]: rawCounts[oldField] - 1,
      [newField]: rawCounts[newField] + 1,
      updatedAt: serverTimestamp(),
    });

    return status;
  });
}

// ---------------------------------------------------------------------------
// M3-C: Lifecycle Transitions & Resumable Admin Deletion
// ---------------------------------------------------------------------------

const DELETE_BATCH_LIMIT = 400; // Safely below Firestore's 500-op batch limit.

async function endChallenge(
  db: Firestore,
  teamId: string,
  challengeId: string,
  actorUid: string,
  targetStatus: 'completed' | 'closed',
  outcome = '',
): Promise<void> {
  if (typeof actorUid !== 'string' || actorUid.trim().length === 0) {
    throw new ChallengeError(
      'Authentication required to update challenge status.',
    );
  }
  assertValidDocId(teamId, 'teamId');
  assertValidDocId(challengeId, 'challengeId');
  if (!isValidChallengeOutcome(outcome)) {
    throw new ChallengeError('Outcome must be 1000 characters or fewer.');
  }

  const chalRef = challengeDocRef(db, teamId, challengeId);
  const chalSnap = await getDoc(chalRef);
  if (!chalSnap.exists()) {
    throw new ChallengeError('Challenge not found.');
  }
  if (chalSnap.data()['status'] !== 'active') {
    throw new ChallengeError(
      'Only active challenges can be completed or closed.',
    );
  }

  await updateDoc(chalRef, {
    status: targetStatus,
    outcome,
    endedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

/**
 * Transitions an active challenge to `completed`, recording `endedAt` and the
 * optional shared `outcome` (0–1000 chars). Firestore Rules enforce
 * creator/Admin authorization and block reopening.
 */
export async function completeChallenge(
  db: Firestore,
  teamId: string,
  challengeId: string,
  actorUid: string,
  outcome = '',
): Promise<void> {
  return endChallenge(db, teamId, challengeId, actorUid, 'completed', outcome);
}

/**
 * Transitions an active challenge to `closed`, recording `endedAt` and the
 * optional shared `outcome` (0–1000 chars). Firestore Rules enforce
 * creator/Admin authorization and block reopening.
 */
export async function closeChallenge(
  db: Firestore,
  teamId: string,
  challengeId: string,
  actorUid: string,
  outcome = '',
): Promise<void> {
  return endChallenge(db, teamId, challengeId, actorUid, 'closed', outcome);
}

/**
 * Admin-only resumable challenge deletion:
 * 1. Pre-flight Admin check (Rules remain authoritative).
 * 2. Read challenge; fail clearly if missing; lock to `deleting` if not yet
 *    locked (preserving `endedAt` and all other fields).
 * 3. Drain `participants/*` in bounded batches of up to 400 deletes.
 * 4. Verify participant collection is empty.
 * 5. Atomically delete `meta/counts` + parent challenge and create the
 *    top-level deterministic `auditLogs/{challengeDeleteAuditId}` record.
 *
 * Note: Firestore Rules cannot query subcollections to prove zero remaining
 * participants; Step 3–4 enforces complete cleanup in the service.
 */
export async function deleteChallengeAsAdmin(
  db: Firestore,
  teamId: string,
  challengeId: string,
  actorUid: string,
): Promise<void> {
  if (typeof actorUid !== 'string' || actorUid.trim().length === 0) {
    throw new ChallengeError('Authentication required to delete a challenge.');
  }
  assertValidDocId(teamId, 'teamId');
  assertValidDocId(challengeId, 'challengeId');

  // Validate deterministic audit ID early before any mutation.
  const auditId = challengeDeleteAuditId(teamId, challengeId);

  // Pre-flight check so a non-Admin never issues partial writes.
  const memberSnap = await getDoc(doc(db, 'teamMembers', actorUid));
  const memberData = memberSnap.exists()
    ? (memberSnap.data() as Record<string, unknown>)
    : null;
  if (
    !memberData ||
    memberData['teamId'] !== teamId ||
    memberData['status'] !== 'active' ||
    memberData['role'] !== 'admin'
  ) {
    throw new ChallengeError(
      'Only an active Team Admin can delete a challenge.',
    );
  }

  const chalRef = challengeDocRef(db, teamId, challengeId);
  const chalSnap = await getDoc(chalRef);
  if (!chalSnap.exists()) {
    throw new ChallengeError('Challenge not found.');
  }

  const currentStatus = chalSnap.data()['status'];
  if (currentStatus !== 'deleting') {
    await updateDoc(chalRef, {
      status: 'deleting',
      updatedAt: serverTimestamp(),
    });
  }

  // Step 2: Drain participants in bounded batches (max 400 per batch).
  const partCol = collection(
    db,
    'teams',
    teamId,
    'challenges',
    challengeId,
    'participants',
  );
  while (true) {
    const snap = await getDocs(query(partCol, limit(DELETE_BATCH_LIMIT)));
    if (snap.empty) {
      break;
    }
    const batch = writeBatch(db);
    for (const partSnap of snap.docs) {
      batch.delete(partSnap.ref);
    }
    await batch.commit();
  }

  // Step 3: Explicitly verify no participant documents remain before finalizing.
  const verifyEmpty = await getDocs(query(partCol, limit(1)));
  if (!verifyEmpty.empty) {
    throw new ChallengeError(
      'Participant cleanup is incomplete; retry deletion to resume.',
    );
  }

  // Step 4: Verify meta/counts exists (Rules require it for atomic finalization).
  const countsRef = challengeCountsDocRef(db, teamId, challengeId);
  const countsSnap = await getDoc(countsRef);
  if (!countsSnap.exists()) {
    throw new ChallengeError(
      'Challenge counters document is missing; operator recovery is required.',
    );
  }

  // Final atomic 3-document batch.
  const finalBatch = writeBatch(db);
  finalBatch.delete(countsRef);
  finalBatch.delete(chalRef);
  finalBatch.set(doc(db, 'auditLogs', auditId), {
    teamId,
    actorUid,
    action: CHALLENGE_AUDIT_ACTION,
    targetType: CHALLENGE_AUDIT_TARGET_TYPE,
    targetId: challengeId,
    createdAt: serverTimestamp(),
    schemaVersion: 1,
  });
  await finalBatch.commit();
}
