import {
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getFirebaseClient, type FirebaseClient } from '../../lib/firebase/client';
import {
  fetchTeamMembership,
  resolveAccessState,
  type AccessState,
} from './access';

export type AuthProviderStatus = 'loading' | 'ready' | 'config-error' | 'error';

export interface AuthContextValue {
  status: AuthProviderStatus;
  access: AccessState;
  errorMessage: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatAuthError(error: unknown): string {
  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Invalid email or password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Unable to reach the authentication service. Verify your connection or local emulator.';
    case 'permission-denied':
      return 'Access was denied by security rules.';
    default:
      return 'An authentication error occurred. Please try again.';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthProviderStatus>('loading');
  const [access, setAccess] = useState<AccessState>({ state: 'unauthenticated' });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clientRef = useRef<FirebaseClient | null>(null);
  const requestSeqRef = useRef(0);

  const resolveForUser = useCallback(async (user: User | null) => {
    const seq = ++requestSeqRef.current;

    // Immediately clear prior account state on sign-out or account switch (H4 §5).
    setAccess({ state: 'unauthenticated' });
    setErrorMessage(null);

    if (!user) {
      setStatus('ready');
      return;
    }

    if (!user.emailVerified) {
      setAccess({
        state: 'unverified',
        uid: user.uid,
        email: user.email,
      });
      setStatus('ready');
      return;
    }

    const client = clientRef.current;
    if (!client) {
      setStatus('config-error');
      return;
    }

    setStatus('loading');
    try {
      const membership = await fetchTeamMembership(client.db, user.uid);
      if (seq !== requestSeqRef.current) return;

      const resolved = resolveAccessState(
        {
          uid: user.uid,
          email: user.email,
          emailVerified: user.emailVerified,
        },
        membership,
      );
      setAccess(resolved);
      setStatus('ready');
    } catch (error) {
      if (seq !== requestSeqRef.current) return;
      setAccess({ state: 'unauthenticated' });
      setErrorMessage(formatAuthError(error));
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    try {
      const client = getFirebaseClient();
      clientRef.current = client;

      unsubscribe = onAuthStateChanged(
        client.auth,
        (user) => {
          void resolveForUser(user);
        },
        (error) => {
          setAccess({ state: 'unauthenticated' });
          setErrorMessage(formatAuthError(error));
          setStatus('error');
        },
      );
    } catch (error) {
      setAccess({ state: 'unauthenticated' });
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Firebase client configuration is invalid or missing.',
      );
      setStatus('config-error');
    }

    return () => {
      unsubscribe?.();
      requestSeqRef.current += 1;
    };
  }, [resolveForUser]);

  const signIn = useCallback(async (email: string, password: string) => {
    const client = clientRef.current;
    if (!client) {
      throw new Error('Firebase client is not configured.');
    }
    setErrorMessage(null);
    try {
      await signInWithEmailAndPassword(client.auth, email.trim(), password);
    } catch (error) {
      const msg = formatAuthError(error);
      setErrorMessage(msg);
      throw new Error(msg);
    }
  }, []);

  const signOut = useCallback(async () => {
    const client = clientRef.current;
    // Clear in-memory state immediately before awaiting sign-out.
    requestSeqRef.current += 1;
    setAccess({ state: 'unauthenticated' });
    setErrorMessage(null);
    if (!client) {
      setStatus('config-error');
      return;
    }
    await firebaseSignOut(client.auth);
    setStatus('ready');
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    const client = clientRef.current;
    const currentUser = client?.auth.currentUser;
    if (!currentUser) {
      throw new Error('No authenticated account found.');
    }
    try {
      await sendEmailVerification(currentUser);
    } catch (error) {
      throw new Error(formatAuthError(error));
    }
  }, []);

  const refreshVerificationStatus = useCallback(async () => {
    const client = clientRef.current;
    const currentUser = client?.auth.currentUser;
    if (!currentUser) {
      setAccess({ state: 'unauthenticated' });
      setStatus('ready');
      return;
    }
    setStatus('loading');
    try {
      await reload(currentUser);
      await resolveForUser(client.auth.currentUser);
    } catch (error) {
      setErrorMessage(formatAuthError(error));
      setStatus('error');
    }
  }, [resolveForUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      access,
      errorMessage,
      signIn,
      signOut,
      resendVerificationEmail,
      refreshVerificationStatus,
    }),
    [
      status,
      access,
      errorMessage,
      signIn,
      signOut,
      resendVerificationEmail,
      refreshVerificationStatus,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
