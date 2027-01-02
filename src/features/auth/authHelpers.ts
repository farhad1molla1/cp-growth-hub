import { isValidEmail, isValidInviteId } from '../invitations/validation';

export const RESEND_COOLDOWN_SECONDS = 60;
export const PASSWORD_MIN_LENGTH = 6;
export const PENDING_INVITE_STORAGE_KEY = 'cp-growth-hub:pending-invite';
export const PASSWORD_RESET_SUCCESS_MESSAGE =
  'If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.';

export interface SignUpValidationInput {
  inviteCode: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export function getAuthErrorCode(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }
  return '';
}

export function isPermissionDeniedError(error: unknown): boolean {
  return getAuthErrorCode(error) === 'permission-denied';
}

export function formatAuthError(error: unknown): string {
  const code = getAuthErrorCode(error);

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact your Team Admin for help.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is currently unavailable. Contact your Team Admin.';
    case 'auth/email-already-in-use':
      return 'An account already exists for this email. Sign in with your existing password to continue with your invitation.';
    case 'auth/weak-password':
      return `Choose a stronger password (at least ${PASSWORD_MIN_LENGTH} characters).`;
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Unable to reach the authentication service. Check your connection and try again.';
    case 'permission-denied':
      return 'Access was denied by security rules.';
    default:
      return 'An authentication error occurred. Please try again.';
  }
}

export function validateSignUpInput(input: SignUpValidationInput): string | null {
  const inviteCode = input.inviteCode.trim();
  const email = input.email.trim();

  if (!inviteCode) {
    return 'Enter the invitation code provided by your Team Admin.';
  }
  if (!isValidInviteId(inviteCode)) {
    return 'Enter a valid invitation code without spaces or slashes.';
  }
  if (!email) {
    return 'Enter your invited email address.';
  }
  if (!isValidEmail(email)) {
    return 'Enter a valid email address.';
  }
  if (input.password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (input.password !== input.confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

export function validatePasswordResetEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return 'Enter your email address.';
  }
  if (!isValidEmail(trimmed)) {
    return 'Enter a valid email address.';
  }
  return null;
}

export function getCooldownRemainingSeconds(
  cooldownUntilMs: number | null,
  nowMs: number = Date.now(),
): number {
  if (cooldownUntilMs === null || cooldownUntilMs <= nowMs) {
    return 0;
  }
  return Math.ceil((cooldownUntilMs - nowMs) / 1000);
}

/**
 * Persists only the invitation code for the current browser tab so it survives
 * reloads and email verification redirects. Never stores passwords or user data.
 */
export function storePendingInviteCode(code: string): void {
  const trimmed = code.trim();
  if (!isValidInviteId(trimmed)) return;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, trimmed);
    }
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function readPendingInviteCode(): string {
  if (typeof window === 'undefined') return '';

  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('invite')?.trim() ?? '';
    if (fromUrl && isValidInviteId(fromUrl)) {
      storePendingInviteCode(fromUrl);
      return fromUrl;
    }
  } catch {
    // Ignore malformed query string.
  }

  try {
    if (window.sessionStorage) {
      const fromStorage =
        window.sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY)?.trim() ?? '';
      if (fromStorage && isValidInviteId(fromStorage)) {
        return fromStorage;
      }
    }
  } catch {
    // Ignore storage access errors.
  }

  return '';
}

export function clearPendingInviteCode(): void {
  if (typeof window === 'undefined') return;

  try {
    if (window.sessionStorage) {
      window.sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors.
  }

  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('invite')) {
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  } catch {
    // Ignore history API errors.
  }
}

export function buildAppContinueUrl(inviteCode?: string): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const url = new URL(window.location.origin);
    const trimmed = inviteCode?.trim() ?? '';
    if (trimmed && isValidInviteId(trimmed)) {
      url.searchParams.set('invite', trimmed);
    }
    return url.toString();
  } catch {
    return undefined;
  }
}
