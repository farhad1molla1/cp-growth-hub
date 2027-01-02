import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type ActionCodeSettings,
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
  acceptInvitation,
  issueMemberInvitation,
  listTeamInvitations,
  revokeInvitation,
  type IssueInvitationResult,
} from '../invitations/service';
import type { InvitationRecord } from '../invitations/validation';
import {
  fetchTeamMembership,
  resolveAccessState,
  type AccessState,
} from './access';
import {
  PASSWORD_RESET_SUCCESS_MESSAGE,
  buildAppContinueUrl,
  clearPendingInviteCode,
  formatAuthError,
  getAuthErrorCode,
  readPendingInviteCode,
  storePendingInviteCode,
  validatePasswordResetEmail,
} from './authHelpers';
import { isValidEmail, isValidInviteId } from '../invitations/validation';

export type AuthProviderStatus = 'loading' | 'ready' | 'config-error' | 'error';

export interface SignUpInvitationResult {
  verificationEmailSent: boolean;
  verificationError?: string;
}

export interface AuthContextValue {
  status: AuthProviderStatus;
  access: AccessState;
  errorMessage: string | null;
  verificationDeliveryError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUpWithInvitation: (
    inviteCode: string,
    email: string,
    password: string,
  ) => Promise<SignUpInvitationResult>;
  requestPasswordReset: (email: string) => Promise<string>;
  signOut: () => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<void>;
  refreshMembership: () => Promise<void>;
  acceptTeamInvitation: (inviteId: string) => Promise<void>;
  loadTeamInvitations: () => Promise<InvitationRecord[]>;
  createMemberInvitation: (
    email: string,
    expiresInDays: number,
  ) => Promise<IssueInvitationResult>;
  revokeTeamInvitation: (inviteId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function makeActionCodeSettings(inviteCode?: string): ActionCodeSettings | undefined {
  const url = buildAppContinueUrl(inviteCode);
  return url ? { url, handleCodeInApp: false } : undefined;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthProviderStatus>('loading');
  const [access, setAccess] = useState<AccessState>({ state: 'unauthenticated' });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verificationDeliveryError, setVerificationDeliveryError] = useState<string | null>(null);

  const clientRef = useRef<FirebaseClient | null>(null);
  const requestSeqRef = useRef(0);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const lastRefreshAtRef = useRef<number>(0);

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

    setVerificationDeliveryError(null);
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

  const signUpWithInvitation = useCallback(
    async (
      inviteCode: string,
      email: string,
      password: string,
    ): Promise<SignUpInvitationResult> => {
      const client = clientRef.current;
      if (!client) {
        throw new Error('Firebase client is not configured.');
      }

      const trimmedInvite = inviteCode.trim();
      const trimmedEmail = email.trim();

      if (!isValidInviteId(trimmedInvite)) {
        throw new Error('Enter a valid invitation code provided by your Team Admin.');
      }
      if (!isValidEmail(trimmedEmail)) {
        throw new Error('Enter a valid email address.');
      }

      // Preserve only the invitation code before account creation triggers auth state change.
      storePendingInviteCode(trimmedInvite);
      setErrorMessage(null);
      setVerificationDeliveryError(null);

      let user: User;
      try {
        const cred = await createUserWithEmailAndPassword(
          client.auth,
          trimmedEmail,
          password,
        );
        user = cred.user;
      } catch (error) {
        const msg = formatAuthError(error);
        setErrorMessage(msg);
        throw new Error(msg);
      }

      try {
        await sendEmailVerification(user, makeActionCodeSettings(trimmedInvite));
        return { verificationEmailSent: true };
      } catch (error) {
        const msg = formatAuthError(error);
        setVerificationDeliveryError(
          `Your account was created, but we could not send the verification email yet. ${msg}`,
        );
        return { verificationEmailSent: false, verificationError: msg };
      }
    },
    [],
  );

  const requestPasswordReset = useCallback(async (email: string): Promise<string> => {
    const client = clientRef.current;
    if (!client) {
      throw new Error('Firebase client is not configured.');
    }

    const validationError = validatePasswordResetEmail(email);
    if (validationError) {
      throw new Error(validationError);
    }

    try {
      await sendPasswordResetEmail(
        client.auth,
        email.trim(),
        makeActionCodeSettings(),
      );
      return PASSWORD_RESET_SUCCESS_MESSAGE;
    } catch (error) {
      const code = getAuthErrorCode(error);
      // Never reveal whether an email address is registered.
      if (code === 'auth/user-not-found') {
        return PASSWORD_RESET_SUCCESS_MESSAGE;
      }
      throw new Error(formatAuthError(error));
    }
  }, []);

  const signOut = useCallback(async () => {
    const client = clientRef.current;
    // Clear in-memory state immediately before awaiting sign-out.
    requestSeqRef.current += 1;
    setAccess({ state: 'unauthenticated' });
    setErrorMessage(null);
    setVerificationDeliveryError(null);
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
    const pendingInvite = readPendingInviteCode();
    try {
      await sendEmailVerification(
        currentUser,
        makeActionCodeSettings(pendingInvite || undefined),
      );
      setVerificationDeliveryError(null);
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
    try {
      await reload(currentUser);
      // Force-refresh ID token so Firestore Security Rules immediately see updated email_verified claim.
      await currentUser.getIdToken(true);
      await resolveForUser(client.auth.currentUser);
    } catch (error) {
      // Throw so VerificationRequiredView can display a recoverable inline error
      // instead of trapping the user on the global error screen.
      throw new Error(formatAuthError(error));
    }
  }, [resolveForUser]);

  const acceptTeamInvitation = useCallback(
    async (inviteId: string) => {
      const client = clientRef.current;
      const currentUser = client?.auth.currentUser;
      if (!client || !currentUser) {
        throw new Error('Sign in with your verified email before accepting an invitation.');
      }
      // Refresh user and force-refresh ID token so Firestore Security Rules
      // always see the latest email_verified claim even after a page reload.
      await reload(currentUser);
      await currentUser.getIdToken(true);
      const refreshedUser = client.auth.currentUser ?? currentUser;
      if (!refreshedUser.emailVerified) {
        await resolveForUser(refreshedUser);
        throw new Error(
          'Your email address must be verified before accepting an invitation.',
        );
      }
      await acceptInvitation(client.db, {
        inviteId,
        uid: refreshedUser.uid,
        email: refreshedUser.email,
        emailVerified: refreshedUser.emailVerified,
      });
      clearPendingInviteCode();
      await resolveForUser(refreshedUser);
    },
    [resolveForUser],
  );

  const loadTeamInvitations = useCallback(async () => {
    const client = clientRef.current;
    if (!client || access.state !== 'active-member' || access.role !== 'admin') {
      throw new Error('Admin authorization is required to view invitations.');
    }
    return listTeamInvitations(client.db, access.teamId);
  }, [access]);

  const createMemberInvitation = useCallback(
    async (email: string, expiresInDays: number) => {
      const client = clientRef.current;
      if (!client || access.state !== 'active-member' || access.role !== 'admin') {
        throw new Error('Admin authorization is required to issue invitations.');
      }
      return issueMemberInvitation(client.db, {
        teamId: access.teamId,
        adminUid: access.uid,
        email,
        expiresInDays,
      });
    },
    [access],
  );

  const revokeTeamInvitation = useCallback(
    async (inviteId: string) => {
      const client = clientRef.current;
      if (!client || access.state !== 'active-member' || access.role !== 'admin') {
        throw new Error('Admin authorization is required to revoke invitations.');
      }
      await revokeInvitation(client.db, {
        teamId: access.teamId,
        adminUid: access.uid,
        inviteId,
      });
    },
    [access],
  );

  const refreshMembership = useCallback(async () => {
    const client = clientRef.current;
    const currentUser = client?.auth.currentUser ?? null;
    if (!client || !currentUser || !currentUser.emailVerified) {
      return;
    }
    // Prevent duplicate concurrent refreshes and repeated error-triggered loops.
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }
    const now = Date.now();
    if (now - lastRefreshAtRef.current < 5_000) {
      return;
    }
    lastRefreshAtRef.current = now;

    const task = (async () => {
      try {
        const membership = await fetchTeamMembership(client.db, currentUser.uid);
        const resolved = resolveAccessState(
          {
            uid: currentUser.uid,
            email: currentUser.email,
            emailVerified: currentUser.emailVerified,
          },
          membership,
        );
        // Only update access state when membership status actually changed.
        if (resolved.state === 'removed' || resolved.state === 'non-member') {
          setAccess(resolved);
        }
      } catch {
        // Transient refresh errors must not sign the user out or replace active UI.
      } finally {
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = task;
    return task;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      access,
      errorMessage,
      verificationDeliveryError,
      signIn,
      signUpWithInvitation,
      requestPasswordReset,
      signOut,
      resendVerificationEmail,
      refreshVerificationStatus,
      refreshMembership,
      acceptTeamInvitation,
      loadTeamInvitations,
      createMemberInvitation,
      revokeTeamInvitation,
    }),
    [
      status,
      access,
      errorMessage,
      verificationDeliveryError,
      signIn,
      signUpWithInvitation,
      requestPasswordReset,
      signOut,
      resendVerificationEmail,
      refreshVerificationStatus,
      refreshMembership,
      acceptTeamInvitation,
      loadTeamInvitations,
      createMemberInvitation,
      revokeTeamInvitation,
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
