import {
  ChevronUp,
  ExternalLink,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge, type StatusBadgeTone } from '../../components/ui/StatusBadge';
import { Textarea } from '../../components/ui/Textarea';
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
import {
  INDIVIDUAL_FILTER_OPTIONS,
  countSolvedProblems,
  extractProblemHostname,
  filterIndividualSessions,
  type IndividualFilterStatus,
} from './practiceHelpers';

const SESSION_TONE: Record<IndividualSessionStatus, StatusBadgeTone> = {
  planned: 'neutral',
  active: 'accent',
  completed: 'success',
  archived: 'warning',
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
  const [hasLoadedList, setHasLoadedList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<IndividualFilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [createExpanded, setCreateExpanded] = useState(false);
  const [userToggledCreate, setUserToggledCreate] = useState(false);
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

  const [editingProblemId, setEditingProblemId] = useState<string | null>(null);
  const [editProblemTitle, setEditProblemTitle] = useState('');
  const [editProblemUrl, setEditProblemUrl] = useState('');
  const [savingProblemEdit, setSavingProblemEdit] = useState(false);
  const [editProblemError, setEditProblemError] = useState<string | null>(null);

  const selectedSession = sessions.find((s) => s.id === selectedId) ?? null;

  const filteredSessions = useMemo(
    () => filterIndividualSessions(sessions, statusFilter, searchQuery),
    [sessions, statusFilter, searchQuery],
  );

  const solvedSummary = useMemo(
    () => countSolvedProblems(problems),
    [problems],
  );

  const hasActiveFilter = statusFilter !== 'all' || searchQuery.trim().length > 0;
  const isCreateOpen = userToggledCreate
    ? createExpanded
    : hasLoadedList && sessions.length === 0;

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
      setHasLoadedList(true);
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
    setHasLoadedList(false);
    setSelectedId(null);
    setProblems([]);
    setDetailMessage(null);
    setDetailError(null);
    setConfirmDeleteSession(false);
    setEditingProblemId(null);
    setEditProblemError(null);
    setUserToggledCreate(false);
    setCreateExpanded(false);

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
      setEditingProblemId(null);
      setEditProblemError(null);
      return;
    }
    setEditTitle(selectedSession.title);
    setEditStatus(selectedSession.status);
    setEditOutcome(selectedSession.outcome);
    setDetailMessage(null);
    setDetailError(null);
    setConfirmDeleteSession(false);
    setEditingProblemId(null);
    setEditProblemError(null);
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

  const toggleCreatePanel = () => {
    setUserToggledCreate(true);
    setCreateExpanded(!isCreateOpen);
  };

  const clearFilters = () => {
    setStatusFilter('all');
    setSearchQuery('');
  };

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
      setUserToggledCreate(true);
      setCreateExpanded(false);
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

  const startEditProblem = (problem: IndividualProblemRecord) => {
    setConfirmDeleteProblemId(null);
    setEditProblemError(null);
    setEditingProblemId(problem.id);
    setEditProblemTitle(problem.title);
    setEditProblemUrl(problem.url);
  };

  const cancelEditProblem = () => {
    setEditingProblemId(null);
    setEditProblemError(null);
  };

  const handleSaveProblemEdit = async (
    event: FormEvent<HTMLFormElement>,
    problem: IndividualProblemRecord,
  ) => {
    event.preventDefault();
    if (!selectedSession) return;
    setEditProblemError(null);

    if (!isValidProblemTitle(editProblemTitle)) {
      setEditProblemError('Problem title must be between 1 and 160 characters.');
      return;
    }
    if (!isValidProblemUrl(editProblemUrl)) {
      setEditProblemError('URL must be empty or start with http:// or https://.');
      return;
    }

    setSavingProblemEdit(true);
    try {
      const db = getFirebaseClient().db;
      await updateIndividualProblem(db, ownerUid, selectedSession.id, problem.id, {
        title: editProblemTitle,
        url: editProblemUrl,
        status: problem.status,
        order: problem.order,
      });
      setEditingProblemId(null);
      await refreshProblems(selectedSession.id);
    } catch (error) {
      setEditProblemError(formatError(error, 'Unable to update problem.'));
    } finally {
      setSavingProblemEdit(false);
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
      <div className="flex items-start gap-2.5 rounded-control border border-line-subtle bg-surface-1 px-3.5 py-2.5 text-xs leading-5 text-content-secondary">
        <Lock
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-content-muted"
          aria-hidden="true"
        />
        <span>
          Private to your account only. Team members and Admins cannot view or modify these records.
        </span>
      </div>

      {/* Collapsible create session */}
      <section className="rounded-panel border border-line-subtle bg-surface-1 shadow-panel">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5">
          <h2 className="min-w-0 text-sm font-semibold text-content-primary">
            New individual session
          </h2>
          <Button
            type="button"
            variant={isCreateOpen ? 'ghost' : 'primary'}
            size="sm"
            className="shrink-0 whitespace-nowrap"
            aria-expanded={isCreateOpen}
            aria-controls="ind-create-session-panel"
            onClick={toggleCreatePanel}
          >
            {isCreateOpen ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hide</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New session</span>
              </>
            )}
          </Button>
        </div>

        {isCreateOpen ? (
          <form
            id="ind-create-session-panel"
            onSubmit={(e) => void handleCreate(e)}
            className="grid gap-3 border-t border-line-subtle px-5 py-4 sm:grid-cols-3"
            noValidate
          >
            <div className="sm:col-span-2">
              <Input
                id="new-ind-title"
                name="new-ind-title"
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
            <Select
              id="new-ind-status"
              name="new-ind-status"
              label="Initial status"
              value={newStatus}
              onChange={(e) =>
                setNewStatus(e.target.value as IndividualSessionStatus)
              }
              disabled={creating}
              className="capitalize"
            >
              <option value="planned">planned</option>
              <option value="active">active</option>
            </Select>
            <div className="flex flex-wrap items-center gap-3 pt-0.5 sm:col-span-3">
              <Button type="submit" variant="primary" size="sm" disabled={creating}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {creating ? 'Creating...' : 'Create session'}
              </Button>
              {createError ? (
                <p
                  role="alert"
                  className="rounded-control border border-danger/30 bg-danger-subtle px-2.5 py-1 text-xs text-danger"
                >
                  {createError}
                </p>
              ) : null}
            </div>
          </form>
        ) : null}
      </section>

      {/* Session list + detail */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section className="min-w-0 space-y-3 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-content-primary">
              Your sessions
            </h2>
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

          {sessions.length > 0 ? (
            <div className="space-y-2.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-content-muted"
                  aria-hidden="true"
                />
                <input
                  id="ind-session-search"
                  name="ind-session-search"
                  type="search"
                  aria-label="Search individual sessions"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search sessions..."
                  className="block h-8 w-full rounded-control border border-line-subtle bg-surface-1 pl-8 pr-3 text-xs text-content-primary placeholder:text-content-muted transition-colors hover:border-line-strong focus:border-accent"
                />
              </div>
              <div
                role="group"
                aria-label="Filter individual sessions by status"
                className="flex flex-wrap gap-1.5"
              >
                {INDIVIDUAL_FILTER_OPTIONS.map((opt) => {
                  const active = statusFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(opt.value)}
                      className={`rounded-control border px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'border-accent/40 bg-accent-subtle text-accent'
                          : 'border-line-subtle bg-surface-1 text-content-secondary hover:bg-surface-2 hover:text-content-primary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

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
          ) : filteredSessions.length === 0 ? (
            <StatePanel
              kind="empty"
              title="No matching sessions"
              description="No loaded sessions match the current search or status filter."
              action={
                hasActiveFilter ? (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : null
              }
            />
          ) : (
            <ul className="space-y-2" aria-label="Individual practice sessions">
              {filteredSessions.map((session) => {
                const isSelected = session.id === selectedId;
                return (
                  <li key={session.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(session.id)}
                      aria-pressed={isSelected}
                      className={`w-full rounded-card border p-3.5 text-left transition-colors ${
                        isSelected
                          ? 'border-accent/40 bg-accent-subtle/50'
                          : 'border-line-subtle bg-surface-1 hover:bg-surface-2'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words text-sm font-medium text-content-primary">
                          {session.title}
                        </span>
                        <StatusBadge
                          tone={SESSION_TONE[session.status]}
                          className="shrink-0 capitalize"
                        >
                          {session.status}
                        </StatusBadge>
                      </div>
                      <p className="mt-1.5 font-mono text-xs tabular-nums text-content-muted">
                        Updated {formatDate(session.updatedAtMs)}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="min-w-0 space-y-5 lg:col-span-3">
          {!selectedSession ? (
            <StatePanel
              kind="empty"
              title="Select a session"
              description="Choose a session from the list to view details, update status or outcome, or manage its problems."
            />
          ) : (
            <>
              <div className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel">
                <h2 className="text-sm font-semibold text-content-primary">
                  Session details
                </h2>
                <form
                  onSubmit={(e) => void handleSaveSession(e)}
                  className="mt-4 space-y-4"
                  noValidate
                >
                  <Input
                    id="edit-ind-title"
                    name="edit-ind-title"
                    label="Title"
                    type="text"
                    required
                    maxLength={120}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    disabled={saving}
                  />

                  <Select
                    id="edit-ind-status"
                    name="edit-ind-status"
                    label="Status"
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as IndividualSessionStatus)
                    }
                    disabled={saving}
                    className="capitalize"
                  >
                    {INDIVIDUAL_SESSION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>

                  <Textarea
                    id="edit-ind-outcome"
                    name="edit-ind-outcome"
                    label={`Outcome (${editOutcome.length}/500)`}
                    rows={3}
                    maxLength={500}
                    value={editOutcome}
                    onChange={(e) => setEditOutcome(e.target.value)}
                    disabled={saving}
                    placeholder="Short private summary of the session outcome"
                  />

                  {detailMessage ? (
                    <p
                      role="status"
                      className="rounded-control border border-success/30 bg-success-subtle px-3 py-2 text-sm text-success"
                    >
                      {detailMessage}
                    </p>
                  ) : null}
                  {detailError ? (
                    <p
                      role="alert"
                      className="rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger"
                    >
                      {detailError}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-4">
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

              <div className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-content-primary">
                    Problems
                  </h2>
                  {problems.length > 0 ? (
                    <StatusBadge tone="neutral" className="font-mono tabular-nums">
                      {solvedSummary.solved} / {solvedSummary.total} solved
                    </StatusBadge>
                  ) : null}
                </div>

                <form
                  onSubmit={(e) => void handleAddProblem(e)}
                  className="mt-3.5 grid gap-3 sm:grid-cols-2"
                  noValidate
                >
                  <Input
                    id="new-ind-problem-title"
                    name="new-ind-problem-title"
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
                    id="new-ind-problem-url"
                    name="new-ind-problem-url"
                    label="URL (optional)"
                    type="url"
                    maxLength={500}
                    value={problemUrl}
                    onChange={(e) => setProblemUrl(e.target.value)}
                    disabled={addingProblem}
                    placeholder="https://..."
                  />
                  <div className="flex flex-wrap items-center gap-3 pt-0.5 sm:col-span-2">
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
                      <p
                        role="alert"
                        className="rounded-control border border-danger/30 bg-danger-subtle px-2.5 py-1 text-xs text-danger"
                      >
                        {problemError}
                      </p>
                    ) : null}
                  </div>
                </form>

                {loadingProblems ? (
                  <p className="mt-4 text-sm text-content-secondary">
                    Loading problems...
                  </p>
                ) : problems.length === 0 ? (
                  <p className="mt-4 border-t border-line-subtle pt-4 text-sm text-content-secondary">
                    No problems added to this session yet.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-line-subtle border-t border-line-subtle">
                    {problems.map((problem) => {
                      const isEditing = editingProblemId === problem.id;
                      const hostname = extractProblemHostname(problem.url);

                      if (isEditing) {
                        return (
                          <li key={problem.id} className="py-3">
                            <form
                              onSubmit={(e) => void handleSaveProblemEdit(e, problem)}
                              className="space-y-3 rounded-control border border-line-subtle bg-surface-2 p-3"
                              noValidate
                            >
                              <div className="grid gap-3 sm:grid-cols-2">
                                <Input
                                  id={`edit-ind-prob-title-${problem.id}`}
                                  name={`edit-ind-prob-title-${problem.id}`}
                                  label="Problem title"
                                  type="text"
                                  required
                                  maxLength={160}
                                  value={editProblemTitle}
                                  onChange={(e) => setEditProblemTitle(e.target.value)}
                                  disabled={savingProblemEdit}
                                />
                                <Input
                                  id={`edit-ind-prob-url-${problem.id}`}
                                  name={`edit-ind-prob-url-${problem.id}`}
                                  label="URL (optional)"
                                  type="url"
                                  maxLength={500}
                                  value={editProblemUrl}
                                  onChange={(e) => setEditProblemUrl(e.target.value)}
                                  disabled={savingProblemEdit}
                                  placeholder="https://..."
                                />
                              </div>
                              {editProblemError ? (
                                <p
                                  role="alert"
                                  className="rounded-control border border-danger/30 bg-danger-subtle px-2.5 py-1 text-xs text-danger"
                                >
                                  {editProblemError}
                                </p>
                              ) : null}
                              <div className="flex flex-wrap items-center gap-2">
                                <Button
                                  type="submit"
                                  variant="primary"
                                  size="sm"
                                  disabled={savingProblemEdit}
                                >
                                  {savingProblemEdit ? 'Saving...' : 'Save'}
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={savingProblemEdit}
                                  onClick={cancelEditProblem}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </form>
                          </li>
                        );
                      }

                      return (
                        <li
                          key={problem.id}
                          className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-3"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <span className="mt-0.5 shrink-0 font-mono text-xs tabular-nums text-content-muted">
                              #{problem.order + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="break-words text-sm font-medium text-content-primary">
                                {problem.title}
                              </p>
                              {hostname ? (
                                <a
                                  href={problem.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-0.5 inline-flex max-w-full items-center gap-1 break-all font-mono text-xs text-accent hover:text-accent-hover hover:underline"
                                >
                                  <span className="truncate">{hostname}</span>
                                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                </a>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-6 sm:pl-0">
                            <select
                              id={`ind-problem-status-${problem.id}`}
                              name={`ind-problem-status-${problem.id}`}
                              aria-label={`Status for ${problem.title}`}
                              value={problem.status}
                              onChange={(e) =>
                                void handleProblemStatusChange(
                                  problem,
                                  e.target.value as IndividualProblemStatus,
                                )
                              }
                              className="h-8 rounded-control border border-line-subtle bg-surface-2 px-2 text-xs capitalize text-content-primary focus:border-accent"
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
                              <>
                                <button
                                  type="button"
                                  aria-label={`Edit ${problem.title}`}
                                  onClick={() => startEditProblem(problem)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-control text-content-muted transition-colors hover:bg-surface-2 hover:text-content-primary"
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Remove ${problem.title}`}
                                  onClick={() => setConfirmDeleteProblemId(problem.id)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-control text-content-muted transition-colors hover:bg-danger-subtle hover:text-danger"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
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
