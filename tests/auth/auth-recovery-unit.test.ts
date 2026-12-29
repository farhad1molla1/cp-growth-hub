import { describe, expect, it } from 'vitest';
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_RESET_SUCCESS_MESSAGE,
  RESEND_COOLDOWN_SECONDS,
  formatAuthError,
  getAuthErrorCode,
  getCooldownRemainingSeconds,
  validatePasswordResetEmail,
  validateSignUpInput,
} from '../../src/features/auth/authHelpers';

describe('Auth recovery & signup validation helpers', () => {
  it('validates valid invite-gated signup input', () => {
    expect(
      validateSignUpInput({
        inviteCode: 'abcDEF123_456-7890123456789012',
        email: 'teammate@example.com',
        password: 'strong-password',
        confirmPassword: 'strong-password',
      }),
    ).toBeNull();
  });

  it('rejects missing or malformed invitation codes', () => {
    expect(
      validateSignUpInput({
        inviteCode: '   ',
        email: 'teammate@example.com',
        password: 'strong-password',
        confirmPassword: 'strong-password',
      }),
    ).toMatch(/invitation code/i);

    expect(
      validateSignUpInput({
        inviteCode: 'bad/invite code',
        email: 'teammate@example.com',
        password: 'strong-password',
        confirmPassword: 'strong-password',
      }),
    ).toMatch(/valid invitation code/i);
  });

  it('rejects invalid email, short password, and mismatched confirmation', () => {
    expect(
      validateSignUpInput({
        inviteCode: 'valid-invite-code-1234567890',
        email: 'not-an-email',
        password: 'strong-password',
        confirmPassword: 'strong-password',
      }),
    ).toMatch(/valid email/i);

    expect(
      validateSignUpInput({
        inviteCode: 'valid-invite-code-1234567890',
        email: 'teammate@example.com',
        password: 'short'.slice(0, PASSWORD_MIN_LENGTH - 1),
        confirmPassword: 'short'.slice(0, PASSWORD_MIN_LENGTH - 1),
      }),
    ).toMatch(/at least 6 characters/i);

    expect(
      validateSignUpInput({
        inviteCode: 'valid-invite-code-1234567890',
        email: 'teammate@example.com',
        password: 'password-one',
        confirmPassword: 'password-two',
      }),
    ).toMatch(/do not match/i);
  });

  it('validates password reset email input and keeps non-enumerating message', () => {
    expect(validatePasswordResetEmail('')).toMatch(/Enter your email/i);
    expect(validatePasswordResetEmail('bad-email')).toMatch(/valid email/i);
    expect(validatePasswordResetEmail('user@example.com')).toBeNull();
    expect(PASSWORD_RESET_SUCCESS_MESSAGE).toContain(
      'If an account exists for that email',
    );
  });

  it('maps authentication error codes safely without leaking raw details', () => {
    expect(getAuthErrorCode({ code: 'auth/user-disabled' })).toBe(
      'auth/user-disabled',
    );
    expect(getAuthErrorCode(new Error('raw'))).toBe('');

    expect(formatAuthError({ code: 'auth/invalid-credential' })).toBe(
      'Invalid email or password.',
    );
    expect(formatAuthError({ code: 'auth/user-not-found' })).toBe(
      'Invalid email or password.',
    );
    expect(formatAuthError({ code: 'auth/wrong-password' })).toBe(
      'Invalid email or password.',
    );
    expect(formatAuthError({ code: 'auth/user-disabled' })).toMatch(
      /disabled.*Team Admin/i,
    );
    expect(formatAuthError({ code: 'auth/operation-not-allowed' })).toMatch(
      /unavailable.*Team Admin/i,
    );
    expect(formatAuthError({ code: 'auth/email-already-in-use' })).toMatch(
      /already exists.*Sign in/i,
    );
    expect(formatAuthError({ code: 'auth/weak-password' })).toMatch(
      /at least 6 characters/i,
    );
    expect(formatAuthError({ code: 'auth/invalid-email' })).toMatch(
      /valid email/i,
    );
    expect(formatAuthError({ code: 'auth/too-many-requests' })).toMatch(
      /Too many attempts/i,
    );
    expect(formatAuthError({ code: 'auth/network-request-failed' })).toMatch(
      /Unable to reach/i,
    );
    expect(formatAuthError({ code: 'auth/unknown-internal' })).toBe(
      'An authentication error occurred. Please try again.',
    );
  });

  it('computes resend cooldown remaining seconds accurately', () => {
    expect(RESEND_COOLDOWN_SECONDS).toBe(60);
    expect(getCooldownRemainingSeconds(null, 1000)).toBe(0);
    expect(getCooldownRemainingSeconds(1000, 1000)).toBe(0);
    expect(getCooldownRemainingSeconds(999, 1000)).toBe(0);
    expect(getCooldownRemainingSeconds(61_000, 1_000)).toBe(60);
    expect(getCooldownRemainingSeconds(2_100, 1_000)).toBe(2);
  });
});
