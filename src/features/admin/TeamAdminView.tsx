import { Check, Copy, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { StatePanel } from '../../components/ui/StatePanel';
import { useAuth } from '../auth/AuthContext';
import {
  DEFAULT_EXPIRY_DAYS,
  getDisplayInvitationStatus,
  isValidEmail,
  type DisplayInvitationStatus,
  type InvitationRecord,
} from '../invitations/validation';

const STATUS_STYLES: Record<DisplayInvitationStatus, string> = {
  pending: 'bg-teal-50 text-teal-800 border-teal-200',
  expired: 'bg-amber-50 text-amber-800 border-amber-200',
  used: 'bg-slate-100 text-slate-700 border-slate-200',
  revoked: 'bg-red-50 text-red-800 border-red-200',
};

const STATUS_LABELS: Record<DisplayInvitationStatus, string> = {
  pending: 'Pending',
  expired: 'Expired',
  used: 'Used',
  revoked: 'Revoked',
};

function formatError(error: unknown, fallback: string): string {
  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  if (code === 'permission-denied') {
    return 'Permission denied by Firestore Security Rules.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

function formatDate(ms: number | null): string {
  if (ms === null) return '—';
  return new Date(ms).toLocaleString();
}

export function TeamAdminView() {
  const {
    access,
    loadTeamInvitations,
    createMemberInvitation,
    revokeTeamInvitation,
  } = useAuth();

  const isAdmin = access.state === 'active-member' && access.role === 'admin';

  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<number>(DEFAULT_EXPIRY_DAYS);
  const [issuing, setIssuing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [issuedEmail, setIssuedEmail] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const refreshInvitations = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setLoadError(null);
    try {
      const records = await loadTeamInvitations();
      setInvitations(records);
    } catch (error) {
      setLoadError(formatError(error, 'Unable to load invitations.'));
    } finally {
      setLoading(false);
    }
  }, [isAdmin, loadTeamInvitations]);

  useEffect(() => {
    if (isAdmin) {
      void refreshInvitations();
    } else {
      setInvitations([]);
      setIssuedCode(null);
      setIssuedEmail(null);
    }
  }, [isAdmin, refreshInvitations]);

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <StatePanel
          kind="denied"
          title="Admin authorization required"
          description="Team settings, membership management, and member-only invitations are restricted to authorized Team Admins and enforced by Firestore Security Rules."
        />
      </div>
    );
  }

  const handleIssue = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setActionMessage(null);
    setIssuedCode(null);
    setIssuedEmail(null);
    setCopied(false);

    if (!isValidEmail(email)) {
      setFormError('Enter a valid email address.');
      return;
    }

    setIssuing(true);
    try {
      const result = await createMemberInvitation(email, expiresInDays);
      setIssuedCode(result.inviteId);
      setIssuedEmail(result.emailNormalized);
      setEmail('');
      setActionMessage('Member invitation created. Share the invitation code securely out-of-band.');
      await refreshInvitations();
    } catch (error) {
      setFormError(formatError(error, 'Unable to create invitation.'));
    } finally {
      setIssuing(false);
    }
  };

  const handleCopyCode = async () => {
    if (!issuedCode) return;
    try {
      await navigator.clipboard.writeText(issuedCode);
      setCopied(true);
    } catch {
      setFormError('Unable to copy automatically. Select and copy the code manually.');
    }
  };

  const handleRevoke = async (inviteId: string) => {
    setRevokingId(inviteId);
    setActionMessage(null);
    setLoadError(null);
    try {
      await revokeTeamInvitation(inviteId);
      setConfirmRevokeId(null);
      setActionMessage('Invitation revoked.');
      await refreshInvitations();
    } catch (error) {
      setLoadError(formatError(error, 'Unable to revoke invitation.'));
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">
          Issue member invitation
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Invitations in v0.1 grant the <span className="font-medium">member</span> role only. The invited person must verify their email before accepting.
        </p>

        <form onSubmit={(e) => void handleIssue(e)} className="mt-4 grid gap-4 sm:grid-cols-3" noValidate>
          <div className="sm:col-span-2">
            <Input
              label="Invitee email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={issuing}
              placeholder="teammate@example.com"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="invite-expiry-days"
              className="block text-sm font-medium text-slate-800"
            >
              Expires in (days)
            </label>
            <select
              id="invite-expiry-days"
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(Number(e.target.value))}
              disabled={issuing}
              className="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value={1}>1 day</option>
              <option value={3}>3 days</option>
              <option value={7}>7 days (recommended)</option>
              <option value={14}>14 days</option>
              <option value={30}>30 days</option>
            </select>
          </div>

          <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={issuing}>
              {issuing ? 'Creating invitation...' : 'Create member invitation'}
            </Button>
            {formError ? (
              <p role="alert" className="text-sm text-red-700">
                {formError}
              </p>
            ) : null}
          </div>
        </form>

        {issuedCode ? (
          <div
            role="status"
            className="mt-5 rounded-md border border-teal-200 bg-teal-50 p-4"
          >
            <p className="text-sm font-medium text-teal-900">
              Invitation code for {issuedEmail}
            </p>
            <p className="mt-1 text-xs text-teal-800">
              Share this single-use code with the invited person through a private channel. It is not logged or stored in browser storage.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code className="break-all rounded border border-teal-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900">
                {issuedCode}
              </code>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyCode()}
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : null}

        {actionMessage ? (
          <p role="status" className="mt-3 text-sm text-teal-800">
            {actionMessage}
          </p>
        ) : null}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Invitations</h2>
          <Button
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => void refreshInvitations()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </Button>
        </div>

        {loading && invitations.length === 0 ? (
          <StatePanel
            kind="loading"
            title="Loading invitations"
            description="Fetching team invitation records."
          />
        ) : loadError ? (
          <StatePanel
            kind="error"
            title="Unable to load invitations"
            description={loadError}
          />
        ) : invitations.length === 0 ? (
          <StatePanel
            kind="empty"
            title="No invitations issued yet"
            description="Issue a single-use member invitation above to onboard a teammate."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Intended email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Expires</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {invitations.map((inv) => {
                  const displayStatus = getDisplayInvitationStatus(inv);
                  const canRevoke = displayStatus === 'pending';
                  const confirming = confirmRevokeId === inv.id;
                  const busy = revokingId === inv.id;

                  return (
                    <tr key={inv.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {inv.emailNormalized}
                      </td>
                      <td className="px-4 py-3 capitalize text-slate-700">
                        {inv.role}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded border px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[displayStatus]}`}
                        >
                          {STATUS_LABELS[displayStatus]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDate(inv.expiresAtMs)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canRevoke ? (
                          confirming ? (
                            <div className="inline-flex items-center gap-2">
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={busy}
                                onClick={() => void handleRevoke(inv.id)}
                              >
                                {busy ? 'Revoking...' : 'Confirm revoke'}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => setConfirmRevokeId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setConfirmRevokeId(inv.id)}
                            >
                              Revoke
                            </Button>
                          )
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
