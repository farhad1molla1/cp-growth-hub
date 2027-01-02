import { useState, type FormEvent } from 'react';
import { BrandMark } from '../../components/layout/BrandMark';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { StatePanel } from '../../components/ui/StatePanel';
import { useAuth } from './AuthContext';
import {
  clearPendingInviteCode,
  readPendingInviteCode,
} from './authHelpers';

export interface AccessRestrictedViewProps {
  reason: 'non-member' | 'removed';
  email: string | null;
}

export function AccessRestrictedView({
  reason,
  email,
}: AccessRestrictedViewProps) {
  const { signOut, acceptTeamInvitation } = useAuth();
  const [inviteCode, setInviteCode] = useState(readPendingInviteCode);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRemoved = reason === 'removed';

  const handleAccept = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!inviteCode.trim()) {
      setError('Enter the invitation code provided by your Team Admin.');
      return;
    }

    setSubmitting(true);
    try {
      await acceptTeamInvitation(inviteCode);
    } catch (err) {
      const code =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        typeof (err as { code: unknown }).code === 'string'
          ? (err as { code: string }).code
          : '';
      if (code === 'permission-denied') {
        setError(
          'This invitation could not be accepted. Verify the code matches your verified email and is still active. If you recently verified your email, sign out and sign in again, then retry—or ask your Team Admin for a new invitation.',
        );
      } else {
        const message =
          err instanceof Error ? err.message : 'Unable to accept invitation.';
        if (
          message.includes('revoked') ||
          message.includes('expired') ||
          message.includes('already been used')
        ) {
          clearPendingInviteCode();
        }
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent px-4 py-12 text-content-primary">
      <div className="w-full max-w-lg space-y-5">
        <BrandMark subtitle="Private team workspace" />

        <StatePanel
          kind="denied"
          title={isRemoved ? 'Team membership revoked' : 'Team invitation required'}
          description={
            isRemoved
              ? `Access for${email ? ` ${email}` : ' this account'} has been removed from the team. Team resources are unavailable. Personal data remains owned by your account and is never transferred to the team.`
              : `Your account${email ? ` (${email})` : ''} is verified, but does not have an active team membership. Creating an authentication account does not grant access. Enter an Admin-issued invitation code below to join as a member.`
          }
          action={
            <Button variant="secondary" size="sm" onClick={() => void signOut()}>
              Sign out
            </Button>
          }
        />

        {!isRemoved ? (
          <section className="rounded-panel border border-line-subtle bg-surface-1 p-6">
            <h2 className="text-sm font-semibold text-content-primary">
              Accept team invitation
            </h2>
            <p className="mt-1 text-xs leading-5 text-content-secondary">
              Invitations are single-use, expire automatically, and bind strictly to your verified email address.
            </p>

            <form
              onSubmit={(e) => void handleAccept(e)}
              className="mt-4 space-y-4"
              noValidate
            >
              <Input
                label="Invitation code"
                type="text"
                required
                autoComplete="off"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                disabled={submitting}
                placeholder="Paste the code shared by your Admin"
              />

              {error ? (
                <p
                  role="alert"
                  className="rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger"
                >
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                variant="primary"
                disabled={submitting}
              >
                {submitting ? 'Accepting invitation...' : 'Accept invitation'}
              </Button>
            </form>
          </section>
        ) : null}
      </div>
    </div>
  );
}
