import { Lock, RefreshCw, ShieldCheck, Swords, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { AppRoute } from '../../app/navigation';
import { Button } from '../../components/ui/Button';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge, type StatusBadgeTone } from '../../components/ui/StatusBadge';
import { getFirebaseClient } from '../../lib/firebase/client';
import { useAuth } from '../auth/AuthContext';
import { loadPulseOverview, type PulseOverview } from './pulseService';

export interface PulseViewProps {
  onNavigate?: (route: AppRoute) => void;
}

const TEAM_STATUS_TONE: Record<string, StatusBadgeTone> = {
  scheduled: 'neutral',
  active: 'accent',
  completed: 'success',
  cancelled: 'danger',
};

const INDIVIDUAL_STATUS_TONE: Record<string, StatusBadgeTone> = {
  planned: 'neutral',
  active: 'accent',
  completed: 'success',
  archived: 'warning',
};

function formatError(error: unknown): string {
  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  if (code === 'permission-denied') {
    return 'Access denied by Firestore Security Rules.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Unable to load Pulse overview.';
}

export function PulseView({ onNavigate }: PulseViewProps) {
  const { access } = useAuth();
  const uid = access.state === 'active-member' ? access.uid : null;
  const teamId = access.state === 'active-member' ? access.teamId : null;
  const isAdmin = access.state === 'active-member' && access.role === 'admin';

  const [overview, setOverview] = useState<PulseOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!uid || !teamId) return;
    setLoading(true);
    setError(null);
    try {
      const db = getFirebaseClient().db;
      const data = await loadPulseOverview(db, { uid, teamId });
      setOverview(data);
    } catch (err) {
      setOverview(null);
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }, [uid, teamId]);

  // Clear in-memory state immediately on account/team switch or unmount.
  useEffect(() => {
    setOverview(null);
    setError(null);
    if (uid && teamId) {
      void refresh();
    }
    return () => {
      setOverview(null);
    };
  }, [uid, teamId, refresh]);

  if (!uid || !teamId) {
    return (
      <StatePanel
        kind="denied"
        title="Active membership required"
        description="Sign in with a verified, active team member account to view Pulse."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold tracking-tight text-content-primary">
            {overview?.teamName ?? 'Team overview'}
          </h2>
          <p className="mt-0.5 text-xs text-content-secondary">
            {overview ? (
              <>
                <span className="font-mono tabular-nums text-content-primary">
                  {overview.activeMemberCount}
                </span>{' '}
                active team{' '}
                {overview.activeMemberCount === 1 ? 'member' : 'members'}
              </>
            ) : (
              'Team metadata and your private summary only.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => void refresh()}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
          {onNavigate ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => onNavigate('arena')}
            >
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              Open Arena
            </Button>
          ) : null}
          {onNavigate && isAdmin ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onNavigate('admin')}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Team Admin
            </Button>
          ) : null}
        </div>
      </div>

      {loading && !overview ? (
        <StatePanel
          kind="loading"
          title="Loading Pulse"
          description="Fetching team practice status and your own private practice summary."
        />
      ) : error ? (
        <StatePanel
          kind="error"
          title="Unable to load Pulse"
          description={error}
        />
      ) : overview ? (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Team Practice (shared) */}
          <section className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Users className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <h3 className="truncate text-sm font-semibold text-content-primary">
                  Team Practice
                </h3>
              </div>
              <StatusBadge tone="accent">Shared</StatusBadge>
            </div>

            <dl className="mt-4 grid grid-cols-3 divide-x divide-line-subtle overflow-hidden rounded-control border border-line-subtle/70 bg-surface-2 text-center">
              <div className="px-2 py-3">
                <dt className="text-xs font-medium text-content-muted">
                  Scheduled
                </dt>
                <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-content-primary">
                  {overview.team.scheduled}
                </dd>
              </div>
              <div className="px-2 py-3">
                <dt className="text-xs font-medium text-content-muted">
                  Active
                </dt>
                <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-accent">
                  {overview.team.active}
                </dd>
              </div>
              <div className="px-2 py-3">
                <dt className="text-xs font-medium text-content-muted">
                  Completed
                </dt>
                <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-content-primary">
                  {overview.team.completed}
                </dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-line-subtle pt-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                Recent team sessions
              </h4>
              {overview.team.recent.length === 0 ? (
                <p className="mt-2.5 text-sm text-content-secondary">
                  No team sessions yet. Create one in Arena.
                </p>
              ) : (
                <ul className="mt-1.5 divide-y divide-line-subtle text-sm">
                  {overview.team.recent.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <span className="truncate font-medium text-content-primary">
                        {s.title}
                      </span>
                      <StatusBadge
                        tone={TEAM_STATUS_TONE[s.status] ?? 'neutral'}
                        className="shrink-0 capitalize"
                      >
                        {s.status}
                      </StatusBadge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Individual Practice (owner-only private) */}
          <section className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Lock
                  className="h-4 w-4 shrink-0 text-content-muted"
                  aria-hidden="true"
                />
                <h3 className="truncate text-sm font-semibold text-content-primary">
                  Your Individual Practice
                </h3>
              </div>
              <StatusBadge tone="neutral">Private to you</StatusBadge>
            </div>

            <dl className="mt-4 grid grid-cols-3 divide-x divide-line-subtle overflow-hidden rounded-control border border-line-subtle/70 bg-surface-2 text-center">
              <div className="px-2 py-3">
                <dt className="text-xs font-medium text-content-muted">
                  Planned
                </dt>
                <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-content-primary">
                  {overview.individual.planned}
                </dd>
              </div>
              <div className="px-2 py-3">
                <dt className="text-xs font-medium text-content-muted">
                  Active
                </dt>
                <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-accent">
                  {overview.individual.active}
                </dd>
              </div>
              <div className="px-2 py-3">
                <dt className="text-xs font-medium text-content-muted">
                  Completed
                </dt>
                <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-content-primary">
                  {overview.individual.completed}
                </dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-line-subtle pt-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                Your recent sessions
              </h4>
              {overview.individual.recent.length === 0 ? (
                <p className="mt-2.5 text-sm text-content-secondary">
                  No individual sessions yet. Start one in Arena.
                </p>
              ) : (
                <ul className="mt-1.5 divide-y divide-line-subtle text-sm">
                  {overview.individual.recent.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <span className="truncate font-medium text-content-primary">
                        {s.title}
                      </span>
                      <StatusBadge
                        tone={INDIVIDUAL_STATUS_TONE[s.status] ?? 'neutral'}
                        className="shrink-0 capitalize"
                      >
                        {s.status}
                      </StatusBadge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
