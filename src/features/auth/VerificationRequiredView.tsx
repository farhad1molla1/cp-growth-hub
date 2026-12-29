import { useState } from 'react';
import { BrandMark } from '../../components/layout/BrandMark';
import { Button } from '../../components/ui/Button';
import { StatePanel } from '../../components/ui/StatePanel';
import { useAuth } from './AuthContext';

export function VerificationRequiredView({ email }: { email: string | null }) {
  const { resendVerificationEmail, refreshVerificationStatus, signOut } =
    useAuth();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleResend = async () => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await resendVerificationEmail();
      setNotice('Verification email sent. Check your inbox and then refresh status.');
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
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await refreshVerificationStatus();
    } finally {
      setBusy(false);
    }
  };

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
                Refresh status
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => void handleResend()}
              >
                Resend verification email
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

        {notice ? (
          <p
            role="status"
            className="rounded-control border border-success/30 bg-success-subtle px-3 py-2 text-sm text-success"
          >
            {notice}
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger"
          >
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
