import { ExternalLink, Plus, RefreshCw, Trash2, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { StatePanel } from '../../components/ui/StatePanel';
import { getFirebaseClient } from '../../lib/firebase/client';
import { useAuth } from '../auth/AuthContext';
import {
  createTeamProblem,
  createTeamSession,
  deleteTeamProblem,
  deleteTeamSessionAsAdmin,
  joinTeamSession,
  listTeamParticipants,
  listTeamProblems,
  listTeamSessions,
  updateOwnParticipantStatus,
  updateTeamSession,
} from './teamService';
import {
  PARTICIPANT_STATUSES,
  TEAM_SESSION_CREATE_STATUSES,
  TEAM_SESSION_STATUSES,
  isValidTeamOutcome,
  isValidTeamProblemTitle,
  isValidTeamProblemUrl,
  isValidTeamSessionTitle,
  type ParticipantStatus,
  type TeamParticipantRecord,
  type TeamProblemRecord,
  type TeamSessionRecord,
  type TeamSessionStatus,
} from './teamValidation';

const SESSION_BADGE: Record<TeamSessionStatus, string> = {
  scheduled: 'bg-slate-100 text-slate-700 border-slate-200',
  active: 'bg-teal-50 text-teal-800 border-teal-200',
  completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  cancelled: 'bg-red-50 text-red-800 border-red-200',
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

export function TeamPracticeView() {
  const { access } = useAuth();
  const teamId = access.state === 'active-member' ? access.teamId : null;
  const uid = access.state === 'active-member' ? access.uid : null;
  const isAdmin = access.state === 'active-member' && access.role === 'admin';

  const [sessions, setSessions] = useState<TeamSessionRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newStatus, setNewStatus] = useState<'scheduled' | 'active'>('scheduled');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStatus, setEditStatus] = useState<TeamSessionStatus>('scheduled');
  const [editOutcome, setEditOutcome] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteSession, setConfirmDeleteSession] = useState(false);
  const [detailMessage, setDetailMessage] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [problems, setProblems] = useState<TeamProblemRecord[]>([]);
  const [participants, setParticipants] = useState<TeamParticipantRecord[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [problemTitle, setProblemTitle] = useState('');
  const [problemUrl, setProblemUrl] = useState('');
  const [addingProblem, setAddingProblem] = useState(false);
  const [problemError, setProblemError] = useState<string | null>(null);
  const [confirmDeleteProblemId, setConfirmDeleteProblemId] = useState<string | null>(null);

  const [participantBusy, setParticipantBusy] = useState(false);
  const [participantError, setParticipantError] = useState<string | null>(null);

  const selectedSession = sessions.find((s) => s.id === selectedId) ?? null;
  const canManageSelected =
    selectedSession !== null &&
    uid !== null &&
    (isAdmin || selectedSession.createdBy === uid);
  const myParticipation =
    uid !== null ? participants.find((p) => p.uid === uid) ?? null : null;

  const refreshSessions = useCallback(async () => {
    if (!teamId) return;
    setLoadingList(true);
    setListError(null);
    try {
      const db = getFirebaseClient().db;
      const items = await listTeamSessions(db, teamId);
      setSessions(items);
    } catch (error) {
      setListError(formatError(error, 'Unable to load team sessions.'));
    } finally {
      setLoadingList(false);
    }
  }, [teamId]);

  const refreshSessionDetails = useCallback(
    async (sessionId: string) => {
      if (!teamId) return;
      setLoadingDetails(true);
      setProblemError(null);
      setParticipantError(null);
      try {
        const db = getFirebaseClient().db;
        const [probs, parts] = await Promise.all([
          listTeamProblems(db, teamId, sessionId),
          listTeamParticipants(db, teamId, sessionId),
        ]);
        setProblems(probs);
        setParticipants(parts);
      } catch (error) {
        setDetailError(formatError(error, 'Unable to load session details.'));
      } finally {
        setLoadingDetails(false);
      }
    },
    [teamId],
  );

  // Clear in-memory state on account/team switch or unmount.
  useEffect(() => {
    setSessions([]);
    setSelectedId(null);
    setProblems([]);
    setParticipants([]);
    setDetailMessage(null);
    setDetailError(null);
    setConfirmDeleteSession(false);

    if (teamId) {
      void refreshSessions();
    }
    return () => {
      setSessions([]);
      setProblems([]);
      setParticipants([]);
    };
  }, [teamId, uid, refreshSessions]);

  useEffect(() => {
    if (!selectedSession) {
      setProblems([]);
      setParticipants([]);
      setConfirmDeleteSession(false);
      return;
    }
    setEditTitle(selectedSession.title);
    setEditStatus(selectedSession.status);
    setEditOutcome(selectedSession.outcome);
    setDetailMessage(null);
    setDetailError(null);
    setConfirmDeleteSession(false);
    setConfirmDeleteProblemId(null);
    void refreshSessionDetails(selectedSession.id);
  }, [selectedSession?.id, refreshSessionDetails]);

  if (!teamId || !uid) {
    return (
      <StatePanel
        kind="denied"
        title="Active membership required"
        description="Sign in with a verified, active team member account to access Team Practice."
      />
    );
  }

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError(null);
    if (!isValidTeamSessionTitle(newTitle)) {
      setCreateError('Session title must be between 1 and 120 characters.');
      return;
    }
    setCreating(true);
    try {
      const db = getFirebaseClient().db;
      const createdId = await createTeamSession(db, teamId, uid, {
        title: newTitle,
        status: newStatus,
      });
      setNewTitle('');
      setNewStatus('scheduled');
      await refreshSessions();
      setSelectedId(createdId);
    } catch (error) {
      setCreateError(formatError(error, 'Unable to create team session.'));
    } finally {
      setCreating(false);
    }
  };

  const handleSaveSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedSession || !canManageSelected) return;
    setDetailMessage(null);
    setDetailError(null);

    if (!isValidTeamSessionTitle(editTitle)) {
      setDetailError('Session title must be between 1 and 120 characters.');
      return;
    }
    if (!isValidTeamOutcome(editOutcome)) {
      setDetailError('Outcome must be 500 characters or fewer.');
      return;
    }

    setSaving(true);
    try {
      const db = getFirebaseClient().db;
      await updateTeamSession(db, teamId, selectedSession.id, {
        title: editTitle,
        status: editStatus,
        outcome: editOutcome,
      });
      setDetailMessage('Team session saved.');
      await refreshSessions();
    } catch (error) {
      setDetailError(formatError(error, 'Unable to save team session.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSession = async () => {
    if (!selectedSession || !isAdmin) return;
    setSaving(true);
    setDetailError(null);
    try {
      const db = getFirebaseClient().db;
      await deleteTeamSessionAsAdmin(db, teamId, uid, selectedSession.id);
      setSelectedId(null);
      setProblems([]);
      setParticipants([]);
      setConfirmDeleteSession(false);
      await refreshSessions();
    } catch (error) {
      setDetailError(formatError(error, 'Unable to delete team session.'));
    } finally {
      setSaving(false);
    }
  };

  const handleAddProblem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedSession || !canManageSelected) return;
    setProblemError(null);

    if (!isValidTeamProblemTitle(problemTitle)) {
      setProblemError('Problem title must be between 1 and 160 characters.');
      return;
    }
    if (!isValidTeamProblemUrl(problemUrl)) {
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
      await createTeamProblem(db, teamId, selectedSession.id, uid, {
        title: problemTitle,
        url: problemUrl,
        order: nextOrder,
      });
      setProblemTitle('');
      setProblemUrl('');
      await refreshSessionDetails(selectedSession.id);
    } catch (error) {
      setProblemError(formatError(error, 'Unable to add problem.'));
    } finally {
      setAddingProblem(false);
    }
  };

  const handleDeleteProblem = async (problemId: string) => {
    if (!selectedSession || !canManageSelected) return;
    setProblemError(null);
    try {
      const db = getFirebaseClient().db;
      await deleteTeamProblem(db, teamId, selectedSession.id, problemId);
      setConfirmDeleteProblemId(null);
      await refreshSessionDetails(selectedSession.id);
    } catch (error) {
      setProblemError(formatError(error, 'Unable to remove problem.'));
    }
  };

  const handleJoin = async () => {
    if (!selectedSession) return;
    setParticipantBusy(true);
    setParticipantError(null);
    try {
      const db = getFirebaseClient().db;
      await joinTeamSession(db, teamId, selectedSession.id, uid);
      await refreshSessionDetails(selectedSession.id);
    } catch (error) {
      setParticipantError(formatError(error, 'Unable to join session.'));
    } finally {
      setParticipantBusy(false);
    }
  };

  const handleMyStatusChange = async (nextStatus: ParticipantStatus) => {
    if (!selectedSession) return;
    setParticipantBusy(true);
    setParticipantError(null);
    try {
      const db = getFirebaseClient().db;
      await updateOwnParticipantStatus(
        db,
        teamId,
        selectedSession.id,
        uid,
        nextStatus,
      );
      await refreshSessionDetails(selectedSession.id);
    } catch (error) {
      setParticipantError(formatError(error, 'Unable to update status.'));
    } finally {
      setParticipantBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-xs text-slate-600">
        <Users className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
        <span>
          Shared with active team members only. Creators and Admins manage the problem list; each participant updates only their own status. No private notes are stored here.
        </span>
      </div>

      {/* Create session */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">
          New team session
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
              placeholder="e.g. Weekly Team Practice — Trees"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="new-team-status"
              className="block text-sm font-medium text-slate-800"
            >
              Initial status
            </label>
            <select
              id="new-team-status"
              value={newStatus}
              onChange={(e) =>
                setNewStatus(e.target.value as 'scheduled' | 'active')
              }
              disabled={creating}
              className="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm capitalize text-slate-900"
            >
              {TEAM_SESSION_CREATE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
            <Button type="submit" variant="primary" size="sm" disabled={creating}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {creating ? 'Creating...' : 'Create team session'}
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
            <h2 className="text-sm font-semibold text-slate-900">
              Team sessions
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

          {loadingList && sessions.length === 0 ? (
            <StatePanel
              kind="loading"
              title="Loading team sessions"
              description="Fetching shared team practice sessions."
            />
          ) : listError ? (
            <StatePanel
              kind="error"
              title="Unable to load team sessions"
              description={listError}
            />
          ) : sessions.length === 0 ? (
            <StatePanel
              kind="empty"
              title="No team sessions yet"
              description="Create a shared team practice session above for active members to join."
            />
          ) : (
            <ul className="space-y-2" aria-label="Team practice sessions">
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
                        {session.createdBy === uid ? 'Created by you · ' : ''}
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
              title="Select a team session"
              description="Choose a session to view shared problems, join, or update your participation status."
            />
          ) : (
            <>
              {/* Metadata card */}
              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Session details
                  </h2>
                  <span
                    className={`rounded border px-2 py-0.5 text-xs font-medium capitalize ${SESSION_BADGE[selectedSession.status]}`}
                  >
                    {selectedSession.status}
                  </span>
                </div>

                {canManageSelected ? (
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
                        htmlFor="edit-team-status"
                        className="block text-sm font-medium text-slate-800"
                      >
                        Status
                      </label>
                      <select
                        id="edit-team-status"
                        value={editStatus}
                        onChange={(e) =>
                          setEditStatus(e.target.value as TeamSessionStatus)
                        }
                        disabled={saving}
                        className="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm capitalize text-slate-900"
                      >
                        {TEAM_SESSION_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-team-outcome"
                        className="block text-sm font-medium text-slate-800"
                      >
                        Team outcome ({editOutcome.length}/500)
                      </label>
                      <textarea
                        id="edit-team-outcome"
                        rows={3}
                        maxLength={500}
                        value={editOutcome}
                        onChange={(e) => setEditOutcome(e.target.value)}
                        disabled={saving}
                        placeholder="Short shared summary of the team session"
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

                      {isAdmin ? (
                        confirmDeleteSession ? (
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
                        )
                      ) : null}
                    </div>
                  </form>
                ) : (
                  <div className="mt-3 space-y-2 text-sm text-slate-700">
                    <p className="font-medium text-slate-900">
                      {selectedSession.title}
                    </p>
                    <p className="text-slate-600">
                      {selectedSession.outcome || 'No team outcome recorded yet.'}
                    </p>
                    {detailError ? (
                      <p role="alert" className="text-sm text-red-700">
                        {detailError}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Shared problems */}
              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Shared problem list
                </h2>

                {canManageSelected ? (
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
                      placeholder="e.g. Tree Diameter"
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
                ) : (
                  <p className="mt-1 text-xs text-slate-500">
                    Read-only. Only the session creator or Team Admin can edit the shared problem list.
                  </p>
                )}

                {loadingDetails ? (
                  <p className="mt-4 text-sm text-slate-500">Loading problems...</p>
                ) : problems.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">
                    No problems added to this shared list yet.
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

                        {canManageSelected ? (
                          confirmDeleteProblemId === problem.id ? (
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
                          )
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Participation */}
              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Participation
                  </h2>

                  {!myParticipation ? (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={participantBusy}
                      onClick={() => void handleJoin()}
                    >
                      {participantBusy ? 'Joining...' : 'Join session'}
                    </Button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="my-participation-status"
                        className="text-xs font-medium text-slate-600"
                      >
                        My status
                      </label>
                      <select
                        id="my-participation-status"
                        value={myParticipation.status}
                        disabled={participantBusy}
                        onChange={(e) =>
                          void handleMyStatusChange(
                            e.target.value as ParticipantStatus,
                          )
                        }
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs capitalize text-slate-900"
                      >
                        {PARTICIPANT_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {participantError ? (
                  <p role="alert" className="mt-2 text-sm text-red-700">
                    {participantError}
                  </p>
                ) : null}

                {loadingDetails ? (
                  <p className="mt-4 text-sm text-slate-500">
                    Loading participants...
                  </p>
                ) : participants.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">
                    No participants have joined yet.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-200 border-t border-slate-200 text-sm">
                    {participants.map((p) => (
                      <li
                        key={p.uid}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <span className="truncate font-mono text-xs text-slate-700">
                          {p.uid === uid ? `${p.uid} (you)` : p.uid}
                        </span>
                        <span className="shrink-0 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium capitalize text-slate-700">
                          {p.status}
                        </span>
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
