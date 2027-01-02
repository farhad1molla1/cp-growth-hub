import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';

export const DISPLAY_NAME_MIN = 1;
export const DISPLAY_NAME_MAX = 80;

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
 * Updates `users/{uid}.displayName` strictly within existing Firestore Rules:
 * - If doc exists: updates only `['displayName', 'updatedAt']`.
 * - If doc does not yet exist: creates it with all 6 required fields.
 */
export async function saveUserDisplayName(
  db: Firestore,
  uid: string,
  email: string | null,
  rawDisplayName: string,
): Promise<string> {
  const error = validateDisplayName(rawDisplayName);
  if (error !== null) {
    throw new Error(error);
  }
  const displayName = rawDisplayName.trim();
  const ref = doc(db, 'users', uid);
  const existing = await getDoc(ref);

  if (existing.exists()) {
    await updateDoc(ref, {
      displayName,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(ref, {
      uid,
      displayName,
      emailNormalized: (email ?? '').trim().toLowerCase(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      schemaVersion: 1,
    });
  }

  return displayName;
}
