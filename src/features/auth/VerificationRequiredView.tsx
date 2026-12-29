import { useEffect, useState } from 'react';
import { BrandMark } from '../../components/layout/BrandMark';
import { Button } from '../../components/ui/Button';
import { StatePanel } from '../../components/ui/StatePanel';
import { useAuth } from './AuthContext';
import {
  RESEND_COOLDOWN_SECONDS,
  getCooldownRemainingSeconds,
} from './authHelpers';

export function VerificationRequiredView({ email }: { email: string | null }) {
  const {
    resendVerificationEmail,
    refreshVerificationStatus,
    signOut,
    verificationDeliveryError,
  } = useAuth();
  const [busy, setBusy] = useState(false);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number | null>(null);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldownUntilMs === null) {
      setCooldownRemaining(0);
      return;
    }

    const update = () => {
      const remaining = getCooldownRemainingSeconds(cooldownUntilMs);
      setCooldownRemaining(remaining);
      if (remaining === 0) {
        setCooldownUntilMs(null);
      }
    };

    update();
    const timer = window.setInterval(update, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [cooldownUntilMs]);

  const handleResend = async () => {
    if (busy || cooldownRemaining > 0) return;

    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await resendVerificationEmail();
      setCooldownUntilMs(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
      setNotice(
        'Verification email sent. Check your inbox and Spam/Junk folder, allow 1–2 minutes for delivery, then refresh status.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to send verification email.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    if (busy) return;

    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await refreshVerificationStatus();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to refresh verification status. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const displayedError = error ?? verificationDeliveryError;
  const resendDisabled = busy || cooldownRemaining > 0;

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent px-4 py-12 text-content-primary">
      <div className="w-full max-w-lg space-y-5">
        <BrandMark subtitle="Private team workspace" />

        <StatePanel
          kind="denied"
          title="Email verification required"
          description={`Your account${email ? ` (${email})` : ''} must verify its email address before team access can be evaluated. Unverified accounts cannot access team data or accept invitations.`}
          action={
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                disabled={busy}
                onClick={() => void handleRefresh()}
              >
                {busy ? 'Checking...' : 'Refresh status'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={resendDisabled}
                onClick={() => void handleResend()}
              >
                {cooldownRemaining > 0
                  ? `Resend in ${cooldownRemaining}s`
                  : 'Resend verification email'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => void signOut()}
              >
                Sign out
              </Button>
            </div>
          }
        />

        <p className="rounded-control border border-line-subtle bg-surface-1 px-3 py-2 text-xs leading-5 text-content-secondary">
          Did not receive the email? Check your Spam or Junk folder and wait 1–2 minutes before resending.
        </p>

        {notice ? (
          <p
            role="status"
            className="rounded-control border border-success/30 bg-success-subtle px-3 py-2 text-sm text-success"
          >
            {notice}
          </p>
        ) : null}
        {displayedError ? (
          <p
            role="alert"
            className="rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger"
          >
            {displayedError}
          </p>
        ) : null}
      </div>
    </div>
  );
}
