import { Check, ChevronDown, ChevronUp, Copy, History, Link2, MailPlus, RefreshCw, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { StatePanel } from '../../components/ui/StatePanel';
import {
  StatusBadge,
  type StatusBadgeTone,
} from '../../components/ui/StatusBadge';
import { getFirebaseClient } from '../../lib/firebase/client';
import { useAuth } from '../auth/AuthContext';
import { buildAppContinueUrl } from '../auth/authHelpers';
import {
  DEFAULT_EXPIRY_DAYS,
  getDisplayInvitationStatus,
  isValidEmail,
  type DisplayInvitationStatus,
  type InvitationRecord,
} from '../invitations/validation';
import {
  AUDIT_ACTION_LABELS,
  listTeamAuditLogs,
  type AuditLogRecord,
} from './auditLogsService';
import {
  listTeamMembers,
  removeTeamMember,
  resolveMemberDisplayLabel,
  type TeamMemberRecord,
} from './membersService';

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
  const teamId = access.state === 'active-member' ? access.teamId : null;
  const adminUid = access.state === 'active-member' ? access.uid : null;
  const adminEmail = access.state === 'active-member' ? access.email : null;

  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [members, setMembers] = useState<TeamMemberRecord[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [membersMessage, setMembersMessage] = useState<string | null>(null);
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);
  const [removingUid, setRemovingUid] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);

  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const refreshAuditLogs = useCallback(async () => {
    if (!teamId || !isAdmin) return;
    setAuditLoading(true);
    setAuditError(null);
    try {
      const rows = await listTeamAuditLogs(getFirebaseClient().db, teamId, 20);
      setAuditLogs(rows);
    } catch (error) {
      setAuditError(formatError(error, 'Unable to load audit logs.'));
    } finally {
      setAuditLoading(false);
    }
  }, [teamId, isAdmin]);

  const [email, setEmail] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<number>(DEFAULT_EXPIRY_DAYS);
  const [issuing, setIssuing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [issuedEmail, setIssuedEmail] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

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

  const refreshMembers = useCallback(async () => {
    if (!isAdmin || !teamId) return;
    setMembersLoading(true);
    setMembersError(null);
    try {
      const db = getFirebaseClient().db;
      const records = await listTeamMembers(db, teamId);
      setMembers(records);
    } catch (error) {
      setMembersError(formatError(error, 'Unable to load team members.'));
    } finally {
      setMembersLoading(false);
    }
  }, [isAdmin, teamId]);

  useEffect(() => {
    if (isAdmin) {
      void refreshInvitations();
      void refreshMembers();
    } else {
      setInvitations([]);
      setMembers([]);
      setIssuedCode(null);
      setIssuedEmail(null);
    }
  }, [isAdmin, refreshInvitations, refreshMembers]);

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
    setCopiedCode(false);
    setCopiedLink(false);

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

  const issuedLink = issuedCode ? buildAppContinueUrl(issuedCode) : undefined;

  const handleCopyLink = async () => {
    if (!issuedLink) return;
    try {
      await navigator.clipboard.writeText(issuedLink);
      setCopiedLink(true);
      setCopiedCode(false);
    } catch {
      setFormError(
        'Unable to copy the invitation link automatically. Select and copy it manually.',
      );
    }
  };

  const handleCopyCode = async () => {
    if (!issuedCode) return;
    try {
      await navigator.clipboard.writeText(issuedCode);
      setCopiedCode(true);
      setCopiedLink(false);
    } catch {
      setFormError(
        'Unable to copy automatically. Select and copy the code manually.',
      );
    }
  };

  const handleCopyUid = async (uid: string) => {
    try {
      await navigator.clipboard.writeText(uid);
      setCopiedUid(uid);
    } catch {
      setMembersError(
        'Unable to copy user ID automatically. Select and copy it manually.',
      );
    }
  };

  const handleRemoveMember = async (targetUid: string) => {
    if (!teamId || !adminUid || removingUid) return;
    setRemovingUid(targetUid);
    setMembersMessage(null);
    setMembersError(null);
    try {
      const db = getFirebaseClient().db;
      await removeTeamMember(db, {
        teamId,
        adminUid,
        targetUid,
      });
      setConfirmRemoveUid(null);
      setMembersMessage('Member removed from the team.');
      await refreshMembers();
    } catch (error) {
      setMembersError(formatError(error, 'Unable to remove member.'));
    } finally {
      setRemovingUid(null);
    }
  };

  const renderRemoveMemberControl = (member: TeamMemberRecord) => {
    if (member.role !== 'member' || member.status !== 'active') {
      return <span className="text-xs text-content-muted">—</span>;
    }

    const confirming = confirmRemoveUid === member.uid;
    const busy = removingUid === member.uid;

    if (confirming) {
      return (
        <div className="inline-flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="danger"
            disabled={busy}
            onClick={() => void handleRemoveMember(member.uid)}
          >
            {busy ? 'Removing...' : 'Confirm remove'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => setConfirmRemoveUid(null)}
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
        disabled={removingUid !== null}
        onClick={() => setConfirmRemoveUid(member.uid)}
      >
        Remove
      </Button>
    );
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
              Invitation ready for {issuedEmail}
            </p>
            <p className="mt-1 text-xs leading-5 text-content-secondary">
              Share this single-use link through a private channel. The invited person will create an account, verify their email, and then accept the invitation.
            </p>
            {issuedLink ? (
              <div className="mt-3 space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                  Shareable invitation link
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="min-w-0 max-w-full break-all rounded-control border border-line-subtle bg-app px-3 py-1.5 font-mono text-xs text-content-primary">
                    {issuedLink}
                  </code>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => void handleCopyLink()}
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Link copied
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy invite link
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ) : null}
            <div className="mt-3 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                Invitation code
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="break-all rounded-control border border-line-subtle bg-app px-3 py-1.5 font-mono text-xs text-content-primary">
                  {issuedCode}
                </code>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleCopyCode()}
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy code
                    </>
                  )}
                </Button>
              </div>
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

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-content-primary">
              Team Members
            </h2>
            {members.length > 0 ? (
              <span className="rounded-control border border-line-subtle bg-surface-1 px-1.5 py-0.5 font-mono text-[11px] tabular-nums leading-4 text-content-muted">
                {members.length}
              </span>
            ) : null}
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={membersLoading}
            onClick={() => void refreshMembers()}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${membersLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>

        {membersMessage ? (
          <p
            role="status"
            className="rounded-control border border-success/30 bg-success-subtle px-3 py-2 text-sm text-success"
          >
            {membersMessage}
          </p>
        ) : null}

        {membersLoading && members.length === 0 ? (
          <StatePanel
            kind="loading"
            title="Loading team members"
            description="Fetching team membership records."
          />
        ) : membersError ? (
          <StatePanel
            kind="error"
            title="Unable to load team members"
            description={membersError}
          />
        ) : members.length === 0 ? (
          <StatePanel
            kind="empty"
            title="No team members found"
            description="Members will appear here after accepting an Admin-issued invitation."
          />
        ) : (
          <>
            {/* Mobile stacked list */}
            <ul
              className="divide-y divide-line-subtle rounded-panel border border-line-subtle bg-surface-1 md:hidden"
              aria-label="Team members"
            >
              {members.map((member) => {
                const label = resolveMemberDisplayLabel(
                  member,
                  { uid: adminUid ?? '', email: adminEmail },
                  invitations,
                );
                return (
                  <li key={member.uid} className="space-y-2.5 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span
                          className={`min-w-0 break-all text-sm font-medium text-content-primary ${
                            label.isUidFallback ? 'font-mono text-xs' : ''
                          }`}
                        >
                          {label.primary}
                        </span>
                        {label.isCurrentUser ? (
                          <StatusBadge tone="neutral">You</StatusBadge>
                        ) : null}
                        {label.isUidFallback ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Copy user ID for ${label.primary}`}
                            onClick={() => void handleCopyUid(label.fullUid)}
                          >
                            {copiedUid === label.fullUid ? (
                              <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </Button>
                        ) : null}
                      </div>
                      <StatusBadge
                        tone={member.status === 'active' ? 'success' : 'danger'}
                      >
                        {member.status === 'active' ? 'Active' : 'Removed'}
                      </StatusBadge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-content-secondary">
                      <span className="capitalize">Role: {member.role}</span>
                      <span className="font-mono text-xs tabular-nums text-content-muted">
                        Joined {formatDate(member.joinedAtMs)}
                      </span>
                    </div>
                    {member.role === 'member' && member.status === 'active' ? (
                      <div className="pt-1">{renderRemoveMemberControl(member)}</div>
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
                      Member
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Role
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Joined
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {members.map((member) => {
                    const label = resolveMemberDisplayLabel(
                      member,
                      { uid: adminUid ?? '', email: adminEmail },
                      invitations,
                    );
                    return (
                      <tr
                        key={member.uid}
                        className="transition-colors hover:bg-surface-2/50"
                      >
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`break-all font-medium text-content-primary ${
                                label.isUidFallback ? 'font-mono text-xs' : ''
                              }`}
                            >
                              {label.primary}
                            </span>
                            {label.isCurrentUser ? (
                              <StatusBadge tone="neutral">You</StatusBadge>
                            ) : null}
                            {label.isUidFallback ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`Copy user ID for ${label.primary}`}
                                onClick={() => void handleCopyUid(label.fullUid)}
                              >
                                {copiedUid === label.fullUid ? (
                                  <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </Button>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 capitalize text-content-secondary">
                          {member.role}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            tone={member.status === 'active' ? 'success' : 'danger'}
                          >
                            {member.status === 'active' ? 'Active' : 'Removed'}
                          </StatusBadge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-content-muted">
                          {formatDate(member.joinedAtMs)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {renderRemoveMemberControl(member)}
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

      {/* Recent Audit Activity (read-only, Admin only, lazy loaded on expand) */}
      <section className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History
              className="h-4 w-4 shrink-0 text-content-muted"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold text-content-primary">
              Recent audit activity
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {auditOpen ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={auditLoading}
                onClick={() => void refreshAuditLogs()}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${auditLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Refresh
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-expanded={auditOpen}
              onClick={() => {
                const next = !auditOpen;
                setAuditOpen(next);
                if (next && auditLogs.length === 0 && !auditLoading) {
                  void refreshAuditLogs();
                }
              }}
            >
              {auditOpen ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {auditOpen ? 'Hide log' : 'View log'}
            </Button>
          </div>
        </div>
        <p className="mt-1 text-xs text-content-muted">
          Metadata-only administrative history (last 20 events). Private practice and learning data are never logged here.
        </p>

        {auditOpen ? (
          <div className="mt-4">
            {auditLoading && auditLogs.length === 0 ? (
              <StatePanel
                kind="loading"
                title="Loading audit activity"
                description="Fetching recent metadata-only events."
              />
            ) : auditError ? (
              <StatePanel
                kind="error"
                title="Unable to load audit activity"
                description={auditError}
              />
            ) : auditLogs.length === 0 ? (
              <StatePanel
                kind="empty"
                title="No audit events yet"
                description="Administrative actions such as invitations, removals, and challenge deletions will appear here."
              />
            ) : (
              <ul className="divide-y divide-line-subtle rounded-control border border-line-subtle">
                {auditLogs.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone="neutral">
                        {AUDIT_ACTION_LABELS[entry.action]}
                      </StatusBadge>
                      <span className="font-mono text-content-secondary">
                        {entry.targetType}: {entry.targetId}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-content-muted">
                      {formatDate(entry.createdAtMs)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
