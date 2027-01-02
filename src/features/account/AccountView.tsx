import { CheckCircle2, KeyRound, LogOut, Palette, Shield, UserCircle2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ThemeSelector } from '../../components/theme/ThemeToggle';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { getFirebaseClient } from '../../lib/firebase/client';
import { useAuth } from '../auth/AuthContext';
import {
  DISPLAY_NAME_MAX,
  getUserProfileState,
  saveUserDisplayNameAndSharing,
  validateDisplayName,
} from './profileService';

export function AccountView() {
  const { access, signOut, requestPasswordReset } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [shareDisplayName, setShareDisplayName] = useState(false);
  const [persistedShareDisplayName, setPersistedShareDisplayName] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  const uid = access.state === 'active-member' ? access.uid : null;
  const email = access.state === 'active-member' ? access.email : null;

  useEffect(() => {
    let active = true;
    setProfileNotice(null);
    setProfileError(null);
    if (!uid) {
      setDisplayName('');
      setShareDisplayName(false);
      setPersistedShareDisplayName(false);
      return;
    }
    setProfileLoading(true);
    void getUserProfileState(getFirebaseClient().db, uid)
      .then((profile) => {
        if (active) {
          setDisplayName(profile.displayName);
          setShareDisplayName(profile.shareDisplayName);
          setPersistedShareDisplayName(profile.shareDisplayName);
        }
      })
      .catch(() => {
        if (active) setProfileError('Unable to load display name settings.');
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [uid]);

  const handleSaveDisplayName = async (event: FormEvent) => {
    event.preventDefault();
    if (!uid || profileSaving) return;
    setProfileNotice(null);
    setProfileError(null);
    const validationError = validateDisplayName(displayName);
    if (validationError !== null) {
      setProfileError(validationError);
      return;
    }
    setProfileSaving(true);
    try {
      const saved = await saveUserDisplayNameAndSharing(getFirebaseClient().db, {
        uid,
        email,
        displayName,
        shareDisplayName,
      });
      setDisplayName(saved.displayName);
      setShareDisplayName(saved.shareDisplayName);
      setPersistedShareDisplayName(saved.shareDisplayName);
      setProfileNotice(
        saved.shareDisplayName
          ? 'Display name saved and shared with active team members.'
          : 'Display name saved privately. It is not shared with your team.',
      );
    } catch (error) {
      setProfileError(
        error instanceof Error
          ? error.message
          : 'Unable to update display name settings.',
      );
    } finally {
      setProfileSaving(false);
    }
  };

  if (access.state !== 'active-member') {
    return (
      <StatePanel
        kind="denied"
        title="No active team session"
        description="Sign in with a verified team member account to view account details."
      />
    );
  }

  const handlePasswordReset = async () => {
    if (!access.email || resetBusy) return;
    setResetBusy(true);
    setResetNotice(null);
    setResetError(null);
    try {
      const msg = await requestPasswordReset(access.email);
      setResetNotice(msg);
    } catch (error) {
      setResetError(
        error instanceof Error
          ? error.message
          : 'Unable to send password reset email.',
      );
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Account identity */}
      <section className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel sm:p-6">
        <div className="flex items-center gap-2">
          <UserCircle2
            className="h-4 w-4 shrink-0 text-content-muted"
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold text-content-primary">
            Account identity
          </h2>
        </div>

        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-xs font-medium text-content-muted">Email</dt>
            <dd className="mt-1 break-all font-medium text-content-primary">
              {access.email ?? 'Not available'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-content-muted">
              Role (read-only)
            </dt>
            <dd className="mt-1 font-medium capitalize text-content-primary">
              {access.role}
            </dd>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <dt className="text-xs font-medium text-content-muted">Team ID</dt>
            <dd className="mt-1 break-all font-mono text-xs text-content-secondary">
              {access.teamId}
            </dd>
          </div>
        </dl>

        <form
          onSubmit={(e) => void handleSaveDisplayName(e)}
          className="mt-5 space-y-3 border-t border-line-subtle pt-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Input
              id="account-display-name"
              label="Display name"
              placeholder={profileLoading ? 'Loading...' : 'Your display name'}
              maxLength={DISPLAY_NAME_MAX}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              disabled={profileLoading || profileSaving}
              className="flex-1"
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={profileLoading || profileSaving}
              className="self-start sm:self-end sm:min-h-[38px]"
            >
              {profileSaving ? 'Saving...' : 'Save profile'}
            </Button>
          </div>

          <div className="rounded-control border border-line-subtle bg-surface-2/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-content-primary">
                <input
                  id="account-share-display-name"
                  type="checkbox"
                  checked={shareDisplayName}
                  onChange={(e) => setShareDisplayName(e.target.checked)}
                  disabled={profileLoading || profileSaving}
                  className="h-4 w-4 rounded border-line-strong text-accent focus:ring-accent"
                />
                Share display name with active team members
              </label>
              <StatusBadge tone={persistedShareDisplayName ? 'accent' : 'neutral'}>
                {persistedShareDisplayName ? 'Shared with team' : 'Private — not shared'}
              </StatusBadge>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-content-muted">
              Optional and off by default. When enabled, only your display name is visible to active members of your team. Your email address and private practice data are never shared. Turning this off removes your shared display name immediately.
            </p>
          </div>

          {profileNotice ? (
            <p role="status" className="text-xs font-medium text-success">
              {profileNotice}
            </p>
          ) : null}
          {profileError ? (
            <p role="alert" className="text-xs font-medium text-danger">
              {profileError}
            </p>
          ) : null}
        </form>
      </section>

      {/* Appearance */}
      <section className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel sm:p-6">
        <div className="flex items-center gap-2">
          <Palette
            className="h-4 w-4 shrink-0 text-content-muted"
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold text-content-primary">
            Appearance
          </h2>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium text-content-muted">Theme</p>
            <p className="mt-1 text-xs text-content-secondary">
              Saved locally in this browser only. Light mode is the default.
            </p>
          </div>
          <ThemeSelector />
        </div>
      </section>

      {/* Security & session */}
      <section className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel sm:p-6">
        <div className="flex items-center gap-2">
          <Shield
            className="h-4 w-4 shrink-0 text-accent"
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold text-content-primary">
            Security and session
          </h2>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium text-content-muted">
              Email verification
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <StatusBadge tone="success" className="gap-1">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Verified
              </StatusBadge>
              <span className="text-xs text-content-secondary">
                Required for team access
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            {access.email ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={resetBusy}
                onClick={() => void handlePasswordReset()}
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                {resetBusy ? 'Sending...' : 'Send password reset email'}
              </Button>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void signOut()}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </Button>
          </div>
        </div>

        {resetNotice ? (
          <p
            role="status"
            className="mt-4 rounded-control border border-success/30 bg-success-subtle px-3 py-2 text-sm text-success"
          >
            {resetNotice}
          </p>
        ) : null}
        {resetError ? (
          <p
            role="alert"
            className="mt-4 rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger"
          >
            {resetError}
          </p>
        ) : null}
      </section>
    </div>
  );
}
