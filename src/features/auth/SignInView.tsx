import { useState, type FormEvent } from 'react';
import { BrandMark } from '../../components/layout/BrandMark';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useAuth } from './AuthContext';
import {
  PASSWORD_MIN_LENGTH,
  readPendingInviteCode,
  storePendingInviteCode,
  validatePasswordResetEmail,
  validateSignUpInput,
} from './authHelpers';

type AuthMode = 'signin' | 'signup' | 'reset';

export function SignInView() {
  const { signIn, signUpWithInvitation, requestPasswordReset, errorMessage } =
    useAuth();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [inviteCode, setInviteCode] = useState(readPendingInviteCode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLocalError(null);
    setResetNotice(null);
    setPassword('');
    setConfirmPassword('');
    if (nextMode === 'signup' && !inviteCode) {
      setInviteCode(readPendingInviteCode());
    }
  };

  const handleSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError(null);
    setResetNotice(null);

    if (!email.trim() || !password) {
      setLocalError('Enter both email and password.');
      return;
    }

    if (inviteCode.trim()) {
      storePendingInviteCode(inviteCode);
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
      setPassword('');
    } catch (error) {
      setLocalError(
        error instanceof Error ? error.message : 'Unable to sign in.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError(null);
    setResetNotice(null);

    const validationError = validateSignUpInput({
      inviteCode,
      email,
      password,
      confirmPassword,
    });
    if (validationError) {
      setLocalError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      await signUpWithInvitation(inviteCode, email, password);
      setPassword('');
      setConfirmPassword('');
    } catch (error) {
      setLocalError(
        error instanceof Error ? error.message : 'Unable to create account.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError(null);
    setResetNotice(null);

    const validationError = validatePasswordResetEmail(email);
    if (validationError) {
      setLocalError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const message = await requestPasswordReset(email);
      setResetNotice(message);
    } catch (error) {
      setLocalError(
        error instanceof Error
          ? error.message
          : 'Unable to send password reset email.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const displayedError =
    localError ?? (mode === 'signin' ? errorMessage : null);

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent px-4 py-12 text-content-primary">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-2">
          <BrandMark subtitle="Private team workspace" />
        </div>

        <div className="rounded-panel border border-line-subtle bg-surface-1 p-6">
          {mode === 'signin' ? (
            <>
              <div className="mb-5">
                <h1 className="text-base font-semibold tracking-tight text-content-primary">
                  Sign in
                </h1>
                <p className="mt-1 text-sm text-content-secondary">
                  Continue with your individual team account.
                </p>
              </div>

              {inviteCode ? (
                <p
                  role="status"
                  className="mb-4 rounded-control border border-accent/30 bg-accent-subtle/50 px-3 py-2 text-xs leading-5 text-content-secondary"
                >
                  Invitation code detected. Sign in if you already have an account, or create one below.
                </p>
              ) : null}

              <form
                onSubmit={(e) => void handleSignIn(e)}
                className="space-y-4"
                noValidate
              >
                <Input
                  label="Email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  placeholder="name@example.com"
                />

                <div className="space-y-1.5">
                  <Input
                    label="Password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      disabled={submitting}
                      className="text-xs font-medium text-accent transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-1"
                    >
                      Forgot password?
                    </button>
                  </div>
                </div>

                {displayedError ? (
                  <p
                    role="alert"
                    className="rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger"
                  >
                    {displayedError}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={submitting}
                >
                  {submitting ? 'Signing in...' : 'Sign in'}
                </Button>
              </form>

              <div className="mt-5 space-y-3 border-t border-line-subtle pt-4">
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  disabled={submitting}
                  className="w-full rounded-control border border-line-subtle bg-surface-2/60 px-3 py-2 text-center text-xs font-medium text-content-primary transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Have an invitation? Create account
                </button>
                <p className="text-xs leading-5 text-content-muted">
                  Access is by Admin-issued invitation only. Public registration is not enabled.
                </p>
              </div>
            </>
          ) : null}

          {mode === 'signup' ? (
            <>
              <div className="mb-5">
                <h1 className="text-base font-semibold tracking-tight text-content-primary">
                  Create invited account
                </h1>
                <p className="mt-1 text-sm text-content-secondary">
                  Use the email address your Team Admin invited. Your invitation is verified and activated after you confirm your email.
                </p>
              </div>

              <form
                onSubmit={(e) => void handleSignUp(e)}
                className="space-y-4"
                noValidate
              >
                <Input
                  label="Invitation code"
                  type="text"
                  autoComplete="off"
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  disabled={submitting}
                  placeholder="Paste code from your Admin"
                />

                <Input
                  label="Invited email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  placeholder="name@example.com"
                />

                <Input
                  label="Password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
                />

                <Input
                  label="Confirm password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={submitting}
                />

                {displayedError ? (
                  <p
                    role="alert"
                    className="rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger"
                  >
                    {displayedError}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={submitting}
                >
                  {submitting ? 'Creating account...' : 'Create account'}
                </Button>
              </form>

              <div className="mt-5 space-y-2 border-t border-line-subtle pt-4">
                <p className="text-xs leading-5 text-content-muted">
                  Creating an account does not grant team access until your email is verified and the invitation is accepted.
                </p>
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  disabled={submitting}
                  className="text-xs font-medium text-accent transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-1"
                >
                  Back to sign in
                </button>
              </div>
            </>
          ) : null}

          {mode === 'reset' ? (
            <>
              <div className="mb-5">
                <h1 className="text-base font-semibold tracking-tight text-content-primary">
                  Reset password
                </h1>
                <p className="mt-1 text-sm text-content-secondary">
                  Enter your account email and we will send a password reset link if the account exists.
                </p>
              </div>

              <form
                onSubmit={(e) => void handlePasswordReset(e)}
                className="space-y-4"
                noValidate
              >
                <Input
                  label="Email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  placeholder="name@example.com"
                />

                {displayedError ? (
                  <p
                    role="alert"
                    className="rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger"
                  >
                    {displayedError}
                  </p>
                ) : null}

                {resetNotice ? (
                  <p
                    role="status"
                    className="rounded-control border border-success/30 bg-success-subtle px-3 py-2 text-sm text-success"
                  >
                    {resetNotice}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={submitting}
                >
                  {submitting ? 'Sending link...' : 'Send reset link'}
                </Button>
              </form>

              <div className="mt-5 border-t border-line-subtle pt-4">
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  disabled={submitting}
                  className="text-xs font-medium text-accent transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-1"
                >
                  Back to sign in
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
