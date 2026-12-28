import { Lock, RefreshCw, ShieldCheck, Swords, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { AppRoute } from '../../app/navigation';
import { Button } from '../../components/ui/Button';
import { StatePanel } from '../../components/ui/StatePanel';
import { getFirebaseClient } from '../../lib/firebase/client';
import { useAuth } from '../auth/AuthContext';
import { loadPulseOverview, type PulseOverview } from './pulseService';

export interface PulseViewProps {
  onNavigate?: (route: AppRoute) => void;
}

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-900">
            {overview?.teamName ?? 'Team overview'}
          </p>
          <p className="text-xs text-slate-500">
            {overview
              ? `${overview.activeMemberCount} active team ${overview.activeMemberCount === 1 ? 'member' : 'members'}`
              : 'Team metadata and your private summary only.'}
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
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Team Practice (shared) */}
          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Team Practice
                </h2>
              </div>
              <span className="text-xs text-slate-500">Shared</span>
            </div>

            <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
              <div className="rounded border border-slate-200 bg-slate-50 py-2.5">
                <dt className="text-xs text-slate-500">Scheduled</dt>
                <dd className="mt-0.5 text-lg font-semibold text-slate-900">
                  {overview.team.scheduled}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 py-2.5">
                <dt className="text-xs text-slate-500">Active</dt>
                <dd className="mt-0.5 text-lg font-semibold text-teal-800">
                  {overview.team.active}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 py-2.5">
                <dt className="text-xs text-slate-500">Completed</dt>
                <dd className="mt-0.5 text-lg font-semibold text-slate-900">
                  {overview.team.completed}
                </dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-slate-200 pt-3">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Recent team sessions
              </h3>
              {overview.team.recent.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">
                  No team sessions yet. Create one in Arena.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {overview.team.recent.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-2 py-2"
                    >
                      <span className="truncate font-medium text-slate-900">
                        {s.title}
                      </span>
                      <span className="shrink-0 text-xs capitalize text-slate-600">
                        {s.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Individual Practice (owner-only private) */}
          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Your Individual Practice
                </h2>
              </div>
              <span className="text-xs text-slate-500">Private to you</span>
            </div>

            <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
              <div className="rounded border border-slate-200 bg-slate-50 py-2.5">
                <dt className="text-xs text-slate-500">Planned</dt>
                <dd className="mt-0.5 text-lg font-semibold text-slate-900">
                  {overview.individual.planned}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 py-2.5">
                <dt className="text-xs text-slate-500">Active</dt>
                <dd className="mt-0.5 text-lg font-semibold text-teal-800">
                  {overview.individual.active}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 py-2.5">
                <dt className="text-xs text-slate-500">Completed</dt>
                <dd className="mt-0.5 text-lg font-semibold text-slate-900">
                  {overview.individual.completed}
                </dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-slate-200 pt-3">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Your recent sessions
              </h3>
              {overview.individual.recent.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">
                  No individual sessions yet. Start one in Arena.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {overview.individual.recent.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-2 py-2"
                    >
                      <span className="truncate font-medium text-slate-900">
                        {s.title}
                      </span>
                      <span className="shrink-0 text-xs capitalize text-slate-600">
                        {s.status}
                      </span>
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
