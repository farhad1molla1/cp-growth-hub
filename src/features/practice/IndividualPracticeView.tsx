import { ExternalLink, Lock, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { StatePanel } from '../../components/ui/StatePanel';
import { getFirebaseClient } from '../../lib/firebase/client';
import { useAuth } from '../auth/AuthContext';
import {
  createIndividualProblem,
  createIndividualSession,
  deleteIndividualProblem,
  deleteIndividualSession,
  listIndividualProblems,
  listIndividualSessions,
  updateIndividualProblem,
  updateIndividualSession,
} from './individualService';
import {
  INDIVIDUAL_PROBLEM_STATUSES,
  INDIVIDUAL_SESSION_STATUSES,
  isValidOutcome,
  isValidProblemTitle,
  isValidProblemUrl,
  isValidSessionTitle,
  type IndividualProblemRecord,
  type IndividualProblemStatus,
  type IndividualSessionRecord,
  type IndividualSessionStatus,
} from './individualValidation';

const SESSION_BADGE: Record<IndividualSessionStatus, string> = {
  planned: 'bg-slate-100 text-slate-700 border-slate-200',
  active: 'bg-teal-50 text-teal-800 border-teal-200',
  completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  archived: 'bg-amber-50 text-amber-800 border-amber-200',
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
    return 'Access denied by Firestore Security Rules.';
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

export function IndividualPracticeView() {
  const { access } = useAuth();
  const ownerUid = access.state === 'active-member' ? access.uid : null;

  const [sessions, setSessions] = useState<IndividualSessionRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newStatus, setNewStatus] = useState<IndividualSessionStatus>('planned');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStatus, setEditStatus] = useState<IndividualSessionStatus>('planned');
  const [editOutcome, setEditOutcome] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteSession, setConfirmDeleteSession] = useState(false);
  const [detailMessage, setDetailMessage] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [problems, setProblems] = useState<IndividualProblemRecord[]>([]);
  const [loadingProblems, setLoadingProblems] = useState(false);
  const [problemTitle, setProblemTitle] = useState('');
  const [problemUrl, setProblemUrl] = useState('');
  const [addingProblem, setAddingProblem] = useState(false);
  const [problemError, setProblemError] = useState<string | null>(null);
  const [confirmDeleteProblemId, setConfirmDeleteProblemId] = useState<string | null>(null);

  const selectedSession = sessions.find((s) => s.id === selectedId) ?? null;

  const refreshSessions = useCallback(async () => {
    if (!ownerUid) return;
    setLoadingList(true);
    setListError(null);
    try {
      const db = getFirebaseClient().db;
      const items = await listIndividualSessions(db, ownerUid);
      setSessions(items);
    } catch (error) {
      setListError(formatError(error, 'Unable to load individual practice sessions.'));
    } finally {
      setLoadingList(false);
    }
  }, [ownerUid]);

  const refreshProblems = useCallback(
    async (sessionId: string) => {
      if (!ownerUid) return;
      setLoadingProblems(true);
      setProblemError(null);
      try {
        const db = getFirebaseClient().db;
        const items = await listIndividualProblems(db, ownerUid, sessionId);
        setProblems(items);
      } catch (error) {
        setProblemError(formatError(error, 'Unable to load problems.'));
      } finally {
        setLoadingProblems(false);
      }
    },
    [ownerUid],
  );

  // Clear all in-memory private state when user changes or unmounts.
  useEffect(() => {
    setSessions([]);
    setSelectedId(null);
    setProblems([]);
    setDetailMessage(null);
    setDetailError(null);
    setConfirmDeleteSession(false);

    if (ownerUid) {
      void refreshSessions();
    }
    return () => {
      setSessions([]);
      setProblems([]);
    };
  }, [ownerUid, refreshSessions]);

  useEffect(() => {
    if (!selectedSession) {
      setProblems([]);
      setConfirmDeleteSession(false);
      return;
    }
    setEditTitle(selectedSession.title);
    setEditStatus(selectedSession.status);
    setEditOutcome(selectedSession.outcome);
    setDetailMessage(null);
    setDetailError(null);
    setConfirmDeleteSession(false);
    void refreshProblems(selectedSession.id);
  }, [selectedSession?.id, refreshProblems]);

  if (!ownerUid) {
    return (
      <StatePanel
        kind="denied"
        title="Active membership required"
        description="Sign in with a verified, active team member account to manage your private Individual Practice sessions."
      />
    );
  }

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError(null);
    if (!isValidSessionTitle(newTitle)) {
      setCreateError('Session title must be between 1 and 120 characters.');
      return;
    }
    setCreating(true);
    try {
      const db = getFirebaseClient().db;
      const createdId = await createIndividualSession(db, ownerUid, {
        title: newTitle,
        status: newStatus,
      });
      setNewTitle('');
      setNewStatus('planned');
      await refreshSessions();
      setSelectedId(createdId);
    } catch (error) {
      setCreateError(formatError(error, 'Unable to create session.'));
    } finally {
      setCreating(false);
    }
  };

  const handleSaveSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedSession) return;
    setDetailMessage(null);
    setDetailError(null);

    if (!isValidSessionTitle(editTitle)) {
      setDetailError('Session title must be between 1 and 120 characters.');
      return;
    }
    if (!isValidOutcome(editOutcome)) {
      setDetailError('Outcome must be 500 characters or fewer.');
      return;
    }

    setSaving(true);
    try {
      const db = getFirebaseClient().db;
      await updateIndividualSession(db, ownerUid, selectedSession.id, {
        title: editTitle,
        status: editStatus,
        outcome: editOutcome,
      });
      setDetailMessage('Session saved.');
      await refreshSessions();
    } catch (error) {
      setDetailError(formatError(error, 'Unable to save session.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSession = async () => {
    if (!selectedSession) return;
    setSaving(true);
    setDetailError(null);
    try {
      const db = getFirebaseClient().db;
      await deleteIndividualSession(db, ownerUid, selectedSession.id);
      setSelectedId(null);
      setProblems([]);
      setConfirmDeleteSession(false);
      await refreshSessions();
    } catch (error) {
      setDetailError(formatError(error, 'Unable to delete session.'));
    } finally {
      setSaving(false);
    }
  };

  const handleAddProblem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedSession) return;
    setProblemError(null);

    if (!isValidProblemTitle(problemTitle)) {
      setProblemError('Problem title must be between 1 and 160 characters.');
      return;
    }
    if (!isValidProblemUrl(problemUrl)) {
      setProblemError('URL must be empty or start with http:// or https://.');
      return;
    }

    const nextOrder =
      problems.length > 0
        ? Math.max(...problems.map((p) => p.order)) + 1
        : 0;

    setAddingProblem(true);
    try {
      const db = getFirebaseClient().db;
      await createIndividualProblem(db, ownerUid, selectedSession.id, {
        title: problemTitle,
        url: problemUrl,
        order: nextOrder,
      });
      setProblemTitle('');
      setProblemUrl('');
      await refreshProblems(selectedSession.id);
    } catch (error) {
      setProblemError(formatError(error, 'Unable to add problem.'));
    } finally {
      setAddingProblem(false);
    }
  };

  const handleProblemStatusChange = async (
    problem: IndividualProblemRecord,
    nextStatus: IndividualProblemStatus,
  ) => {
    if (!selectedSession) return;
    setProblemError(null);
    try {
      const db = getFirebaseClient().db;
      await updateIndividualProblem(db, ownerUid, selectedSession.id, problem.id, {
        title: problem.title,
        url: problem.url,
        status: nextStatus,
        order: problem.order,
      });
      await refreshProblems(selectedSession.id);
    } catch (error) {
      setProblemError(formatError(error, 'Unable to update problem status.'));
    }
  };

  const handleDeleteProblem = async (problemId: string) => {
    if (!selectedSession) return;
    setProblemError(null);
    try {
      const db = getFirebaseClient().db;
      await deleteIndividualProblem(db, ownerUid, selectedSession.id, problemId);
      setConfirmDeleteProblemId(null);
      await refreshProblems(selectedSession.id);
    } catch (error) {
      setProblemError(formatError(error, 'Unable to remove problem.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-xs text-slate-600">
        <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
        <span>
          Private to your account only. Team members and Admins cannot view or modify these records.
        </span>
      </div>

      {/* Create session */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">
          New individual session
        </h2>
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="mt-3 grid gap-3 sm:grid-cols-3"
          noValidate
        >
          <div className="sm:col-span-2">
            <Input
              label="Session title"
              type="text"
              required
              maxLength={120}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              disabled={creating}
              placeholder="e.g. Graphs BFS/DFS drill"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="new-ind-status"
              className="block text-sm font-medium text-slate-800"
            >
              Initial status
            </label>
            <select
              id="new-ind-status"
              value={newStatus}
              onChange={(e) =>
                setNewStatus(e.target.value as IndividualSessionStatus)
              }
              disabled={creating}
              className="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 capitalize"
            >
              <option value="planned">planned</option>
              <option value="active">active</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
            <Button type="submit" variant="primary" size="sm" disabled={creating}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {creating ? 'Creating...' : 'Create session'}
            </Button>
            {createError ? (
              <p role="alert" className="text-sm text-red-700">
                {createError}
              </p>
            ) : null}
          </div>
        </form>
      </section>

      {/* Session list + detail */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section className="space-y-3 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Your sessions</h2>
            <Button
              variant="secondary"
              size="sm"
              disabled={loadingList}
              onClick={() => void refreshSessions()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </Button>
          </div>

          {loadingList && sessions.length === 0 ? (
            <StatePanel
              kind="loading"
              title="Loading sessions"
              description="Fetching your private practice sessions."
            />
          ) : listError ? (
            <StatePanel
              kind="error"
              title="Unable to load sessions"
              description={listError}
            />
          ) : sessions.length === 0 ? (
            <StatePanel
              kind="empty"
              title="No individual sessions yet"
              description="Create a private session above to track your practice and problems."
            />
          ) : (
            <ul className="space-y-2" aria-label="Individual practice sessions">
              {sessions.map((session) => {
                const isSelected = session.id === selectedId;
                return (
                  <li key={session.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(session.id)}
                      aria-pressed={isSelected}
                      className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
                        isSelected
                          ? 'border-teal-600 bg-teal-50'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900">
                          {session.title}
                        </span>
                        <span
                          className={`shrink-0 rounded border px-2 py-0.5 text-xs font-medium capitalize ${SESSION_BADGE[session.status]}`}
                        >
                          {session.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Updated {formatDate(session.updatedAtMs)}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="space-y-5 lg:col-span-3">
          {!selectedSession ? (
            <StatePanel
              kind="empty"
              title="Select a session"
              description="Choose a session from the list to view details, update status or outcome, or manage its problems."
            />
          ) : (
            <>
              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Session details
                </h2>
                <form
                  onSubmit={(e) => void handleSaveSession(e)}
                  className="mt-4 space-y-4"
                  noValidate
                >
                  <Input
                    label="Title"
                    type="text"
                    required
                    maxLength={120}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    disabled={saving}
                  />

                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-ind-status"
                      className="block text-sm font-medium text-slate-800"
                    >
                      Status
                    </label>
                    <select
                      id="edit-ind-status"
                      value={editStatus}
                      onChange={(e) =>
                        setEditStatus(e.target.value as IndividualSessionStatus)
                      }
                      disabled={saving}
                      className="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 capitalize"
                    >
                      {INDIVIDUAL_SESSION_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-ind-outcome"
                      className="block text-sm font-medium text-slate-800"
                    >
                      Outcome ({editOutcome.length}/500)
                    </label>
                    <textarea
                      id="edit-ind-outcome"
                      rows={3}
                      maxLength={500}
                      value={editOutcome}
                      onChange={(e) => setEditOutcome(e.target.value)}
                      disabled={saving}
                      placeholder="Short private summary of the session outcome"
                      className="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
                    />
                  </div>

                  {detailMessage ? (
                    <p role="status" className="text-sm text-teal-800">
                      {detailMessage}
                    </p>
                  ) : null}
                  {detailError ? (
                    <p role="alert" className="text-sm text-red-700">
                      {detailError}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                    <Button type="submit" variant="primary" size="sm" disabled={saving}>
                      {saving ? 'Saving...' : 'Save changes'}
                    </Button>

                    {confirmDeleteSession ? (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={saving}
                          onClick={() => void handleDeleteSession()}
                        >
                          Confirm delete
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={saving}
                          onClick={() => setConfirmDeleteSession(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={saving}
                        onClick={() => setConfirmDeleteSession(true)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete session
                      </Button>
                    )}
                  </div>
                </form>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Problems
                </h2>

                <form
                  onSubmit={(e) => void handleAddProblem(e)}
                  className="mt-3 grid gap-3 sm:grid-cols-2"
                  noValidate
                >
                  <Input
                    label="Problem title"
                    type="text"
                    required
                    maxLength={160}
                    value={problemTitle}
                    onChange={(e) => setProblemTitle(e.target.value)}
                    disabled={addingProblem}
                    placeholder="e.g. Binary Search on Answer"
                  />
                  <Input
                    label="URL (optional)"
                    type="url"
                    maxLength={500}
                    value={problemUrl}
                    onChange={(e) => setProblemUrl(e.target.value)}
                    disabled={addingProblem}
                    placeholder="https://..."
                  />
                  <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                    <Button
                      type="submit"
                      variant="secondary"
                      size="sm"
                      disabled={addingProblem}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      {addingProblem ? 'Adding...' : 'Add problem'}
                    </Button>
                    {problemError ? (
                      <p role="alert" className="text-sm text-red-700">
                        {problemError}
                      </p>
                    ) : null}
                  </div>
                </form>

                {loadingProblems ? (
                  <p className="mt-4 text-sm text-slate-500">Loading problems...</p>
                ) : problems.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">
                    No problems added to this session yet.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-200 border-t border-slate-200">
                    {problems.map((problem) => (
                      <li
                        key={problem.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900">
                            {problem.title}
                          </p>
                          {problem.url ? (
                            <a
                              href={problem.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-0.5 inline-flex items-center gap-1 text-xs text-teal-800 hover:underline"
                            >
                              <span>Open problem link</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Status for ${problem.title}`}
                            value={problem.status}
                            onChange={(e) =>
                              void handleProblemStatusChange(
                                problem,
                                e.target.value as IndividualProblemStatus,
                              )
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs capitalize text-slate-900"
                          >
                            {INDIVIDUAL_PROBLEM_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>

                          {confirmDeleteProblemId === problem.id ? (
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => void handleDeleteProblem(problem.id)}
                              >
                                Delete
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setConfirmDeleteProblemId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Remove ${problem.title}`}
                              onClick={() => setConfirmDeleteProblemId(problem.id)}
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
