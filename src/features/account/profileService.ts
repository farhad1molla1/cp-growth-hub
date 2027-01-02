import {
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

export const DISPLAY_NAME_MIN = 1;
export const DISPLAY_NAME_MAX = 80;

export interface UserProfileState {
  displayName: string;
  shareDisplayName: boolean;
  sharedDisplayName: string | null;
}

export function validateDisplayName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < DISPLAY_NAME_MIN) {
    return 'Display name cannot be empty.';
  }
  if (trimmed.length > DISPLAY_NAME_MAX) {
    return `Display name must be at most ${DISPLAY_NAME_MAX} characters.`;
  }
  return null;
}

export async function getUserDisplayName(
  db: Firestore,
  uid: string,
): Promise<string> {
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return '';
  const raw = snap.data()['displayName'];
  return typeof raw === 'string' ? raw : '';
}

/**
 * Loads the authenticated owner's private display name together with their
 * opt-in team-scoped sharing state (defaults strictly to OFF when absent).
 */
export async function getUserProfileState(
  db: Firestore,
  uid: string,
): Promise<UserProfileState> {
  const [userSnap, memberSnap] = await Promise.all([
    getDoc(doc(db, 'users', uid)),
    getDoc(doc(db, 'teamMembers', uid)),
  ]);

  const rawName = userSnap.exists() ? userSnap.data()['displayName'] : '';
  const displayName = typeof rawName === 'string' ? rawName : '';

  const memberData = memberSnap.exists()
    ? (memberSnap.data() as Record<string, unknown>)
    : null;
  const shareDisplayName = memberData?.['shareDisplayName'] === true;
  const rawShared = memberData?.['sharedDisplayName'];
  const sharedDisplayName =
    shareDisplayName && typeof rawShared === 'string' && rawShared.trim().length > 0
      ? rawShared
      : null;

  return {
    displayName,
    shareDisplayName,
    sharedDisplayName,
  };
}

/**
 * Atomically saves the owner's private `users/{uid}.displayName` and keeps the
 * opt-in team projection on `teamMembers/{uid}` in sync inside one writeBatch:
 * - When `shareDisplayName === true`: writes `shareDisplayName: true` and `sharedDisplayName`.
 * - When `shareDisplayName === false`: writes `shareDisplayName: false` and removes `sharedDisplayName`.
 */
export async function saveUserDisplayNameAndSharing(
  db: Firestore,
  input: {
    uid: string;
    email: string | null;
    displayName: string;
    shareDisplayName: boolean;
  },
): Promise<UserProfileState> {
  const error = validateDisplayName(input.displayName);
  if (error !== null) {
    throw new Error(error);
  }
  const displayName = input.displayName.trim();
  const userRef = doc(db, 'users', input.uid);
  const memberRef = doc(db, 'teamMembers', input.uid);

  const [existingUser, existingMember] = await Promise.all([
    getDoc(userRef),
    getDoc(memberRef),
  ]);

  if (!existingMember.exists() || existingMember.data()['status'] !== 'active') {
    throw new Error('Active team membership is required to update sharing settings.');
  }

  const batch = writeBatch(db);

  if (existingUser.exists()) {
    batch.update(userRef, {
      displayName,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(userRef, {
      uid: input.uid,
      displayName,
      emailNormalized: (input.email ?? '').trim().toLowerCase(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      schemaVersion: 1,
    });
  }

  if (input.shareDisplayName) {
    batch.update(memberRef, {
      shareDisplayName: true,
      sharedDisplayName: displayName,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(memberRef, {
      shareDisplayName: false,
      sharedDisplayName: deleteField(),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();

  return {
    displayName,
    shareDisplayName: input.shareDisplayName,
    sharedDisplayName: input.shareDisplayName ? displayName : null,
  };
}

/**
 * Legacy helper preserving existing callers; updates private display name only.
 */
export async function saveUserDisplayName(
  db: Firestore,
  uid: string,
  email: string | null,
  rawDisplayName: string,
): Promise<string> {
  const current = await getUserProfileState(db, uid);
  const result = await saveUserDisplayNameAndSharing(db, {
    uid,
    email,
    displayName: rawDisplayName,
    shareDisplayName: current.shareDisplayName,
  });
  return result.displayName;
}
