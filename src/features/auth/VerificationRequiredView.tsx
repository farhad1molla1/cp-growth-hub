import { useState } from 'react';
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
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-lg space-y-4">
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
          <p role="status" className="text-sm text-teal-800">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
