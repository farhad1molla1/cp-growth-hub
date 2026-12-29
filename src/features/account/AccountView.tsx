import { CheckCircle2, LogOut, Palette, Shield, UserCircle2 } from 'lucide-react';
import { ThemeSelector } from '../../components/theme/ThemeToggle';
import { Button } from '../../components/ui/Button';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../auth/AuthContext';

export function AccountView() {
  const { access, signOut } = useAuth();

  if (access.state !== 'active-member') {
    return (
      <StatePanel
        kind="denied"
        title="No active team session"
        description="Sign in with a verified team member account to view account details."
      />
    );
  }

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

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void signOut()}
            className="self-start sm:self-center"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </section>
    </div>
  );
}
