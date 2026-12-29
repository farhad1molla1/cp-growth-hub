import { Check, Copy, MailPlus, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { StatePanel } from '../../components/ui/StatePanel';
import {
  StatusBadge,
  type StatusBadgeTone,
} from '../../components/ui/StatusBadge';
import { useAuth } from '../auth/AuthContext';
import {
  DEFAULT_EXPIRY_DAYS,
  getDisplayInvitationStatus,
  isValidEmail,
  type DisplayInvitationStatus,
  type InvitationRecord,
} from '../invitations/validation';

const STATUS_TONES: Record<DisplayInvitationStatus, StatusBadgeTone> = {
  pending: 'accent',
  expired: 'warning',
  used: 'neutral',
  revoked: 'danger',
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
      setActionMessage(
        'Member invitation created. Share the invitation code securely out-of-band.',
      );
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
      setFormError(
        'Unable to copy automatically. Select and copy the code manually.',
      );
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

  const renderRevokeControl = (inv: InvitationRecord) => {
    const displayStatus = getDisplayInvitationStatus(inv);
    if (displayStatus !== 'pending') {
      return <span className="text-xs text-content-muted">—</span>;
    }

    const confirming = confirmRevokeId === inv.id;
    const busy = revokingId === inv.id;

    if (confirming) {
      return (
        <div className="inline-flex flex-wrap items-center gap-2">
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
      );
    }

    return (
      <Button
        size="sm"
        variant="secondary"
        aria-label={`Revoke invitation for ${inv.emailNormalized}`}
        onClick={() => setConfirmRevokeId(inv.id)}
      >
        Revoke
      </Button>
    );
  };

  return (
    <div className="space-y-6">
      <section className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel sm:p-6">
        <div className="flex items-start gap-2.5">
          <MailPlus
            className="mt-0.5 h-4 w-4 shrink-0 text-accent"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-content-primary">
              Issue member invitation
            </h2>
            <p className="mt-1 text-sm leading-5 text-content-secondary">
              Invitations in v0.1 grant the{' '}
              <span className="font-medium text-content-primary">member</span>{' '}
              role only. The invited person must verify their email before accepting.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => void handleIssue(e)}
          className="mt-4 grid gap-4 sm:grid-cols-3"
          noValidate
        >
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

          <Select
            id="invite-expiry-days"
            label="Expires in (days)"
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(Number(e.target.value))}
            disabled={issuing}
          >
            <option value={1}>1 day</option>
            <option value={3}>3 days</option>
            <option value={7}>7 days (recommended)</option>
            <option value={14}>14 days</option>
            <option value={30}>30 days</option>
          </Select>

          <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
            <Button type="submit" variant="primary" disabled={issuing}>
              {issuing ? 'Creating invitation...' : 'Create member invitation'}
            </Button>
            {formError ? (
              <p
                role="alert"
                className="rounded-control border border-danger/30 bg-danger-subtle px-2.5 py-1 text-xs text-danger"
              >
                {formError}
              </p>
            ) : null}
          </div>
        </form>

        {issuedCode ? (
          <div
            role="status"
            className="mt-5 rounded-control border border-accent/30 bg-accent-subtle/50 p-4"
          >
            <p className="break-all text-sm font-medium text-content-primary">
              Invitation code for {issuedEmail}
            </p>
            <p className="mt-1 text-xs leading-5 text-content-secondary">
              Share this single-use code with the invited person through a private channel. It is not logged or stored in browser storage.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code className="break-all rounded-control border border-line-subtle bg-app px-3 py-1.5 font-mono text-xs text-content-primary">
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
                    <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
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
          <p
            role="status"
            className="mt-4 rounded-control border border-success/30 bg-success-subtle px-3 py-2 text-sm text-success"
          >
            {actionMessage}
          </p>
        ) : null}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-content-primary">
              Invitations
            </h2>
            {invitations.length > 0 ? (
              <span className="rounded-control border border-line-subtle bg-surface-1 px-1.5 py-0.5 font-mono text-[11px] tabular-nums leading-4 text-content-muted">
                {invitations.length}
              </span>
            ) : null}
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => void refreshInvitations()}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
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
          <>
            {/* Mobile stacked list */}
            <ul
              className="divide-y divide-line-subtle rounded-panel border border-line-subtle bg-surface-1 md:hidden"
              aria-label="Team invitations"
            >
              {invitations.map((inv) => {
                const displayStatus = getDisplayInvitationStatus(inv);
                return (
                  <li key={inv.id} className="space-y-2.5 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="min-w-0 break-all text-sm font-medium text-content-primary">
                        {inv.emailNormalized}
                      </span>
                      <StatusBadge tone={STATUS_TONES[displayStatus]}>
                        {STATUS_LABELS[displayStatus]}
                      </StatusBadge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-content-secondary">
                      <span className="capitalize">Role: {inv.role}</span>
                      <span className="font-mono text-xs tabular-nums text-content-muted">
                        Expires {formatDate(inv.expiresAtMs)}
                      </span>
                    </div>
                    {displayStatus === 'pending' ? (
                      <div className="pt-1">{renderRevokeControl(inv)}</div>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto rounded-panel border border-line-subtle bg-surface-1 shadow-panel md:block">
              <table className="min-w-full divide-y divide-line-subtle text-left text-sm">
                <thead className="bg-surface-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Intended email
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Role
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Expires
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {invitations.map((inv) => {
                    const displayStatus = getDisplayInvitationStatus(inv);

                    return (
                      <tr
                        key={inv.id}
                        className="transition-colors hover:bg-surface-2/50"
                      >
                        <td className="break-all px-4 py-3 font-medium text-content-primary">
                          {inv.emailNormalized}
                        </td>
                        <td className="px-4 py-3 capitalize text-content-secondary">
                          {inv.role}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={STATUS_TONES[displayStatus]}>
                            {STATUS_LABELS[displayStatus]}
                          </StatusBadge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-content-muted">
                          {formatDate(inv.expiresAtMs)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {renderRevokeControl(inv)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
