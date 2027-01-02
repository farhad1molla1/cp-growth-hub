import {
  ChevronUp,
  ExternalLink,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Users,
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
  TEAM_FILTER_OPTIONS,
  extractProblemHostname,
  filterTeamSessions,
  summarizeParticipantStatuses,
  type TeamFilterStatus,
} from './practiceHelpers';
import { ProblemCollectionsPanel } from './ProblemCollectionsPanel';
import {
  createTeamProblem,
  createTeamSession,
  createTeamSessionMessage,
  deleteTeamProblem,
  deleteTeamSessionAsAdmin,
  deleteTeamSessionMessage,
  joinTeamSession,
  listTeamParticipants,
  listTeamProblems,
  listTeamSessionMessages,
  listTeamSessions,
  updateOwnParticipantStatus,
  updateTeamProblem,
  updateTeamSession,
} from './teamService';
import {
  PARTICIPANT_STATUSES,
  TEAM_MESSAGE_MAX,
  TEAM_SESSION_CREATE_STATUSES,
  TEAM_SESSION_STATUSES,
  filterTeamSessionMessages,
  findDuplicateTeamProblem,
  isValidTeamOutcome,
  isValidTeamProblemTitle,
  isValidTeamProblemUrl,
  isValidTeamSessionMessageBody,
  isValidTeamSessionTitle,
  type ParticipantStatus,
  type TeamParticipantRecord,
  type TeamProblemRecord,
  type TeamSessionMessageRecord,
  type TeamSessionRecord,
  type TeamSessionStatus,
} from './teamValidation';

const SESSION_TONE: Record<TeamSessionStatus, StatusBadgeTone> = {
  scheduled: 'neutral',
  active: 'accent',
  completed: 'success',
  cancelled: 'danger',
  deleting: 'warning',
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

function shortUid(value: string): string {
  if (value.length <= 14) return value;
  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

export function TeamPracticeView() {
  const { access } = useAuth();
  const teamId = access.state === 'active-member' ? access.teamId : null;
  const uid = access.state === 'active-member' ? access.uid : null;
  const isAdmin = access.state === 'active-member' && access.role === 'admin';

  const [sessions, setSessions] = useState<TeamSessionRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [hasLoadedList, setHasLoadedList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<TeamFilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [createExpanded, setCreateExpanded] = useState(false);
  const [userToggledCreate, setUserToggledCreate] = useState(false);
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

  const [editingProblemId, setEditingProblemId] = useState<string | null>(null);
  const [editProblemTitle, setEditProblemTitle] = useState('');
  const [editProblemUrl, setEditProblemUrl] = useState('');
  const [savingProblemEdit, setSavingProblemEdit] = useState(false);
  const [editProblemError, setEditProblemError] = useState<string | null>(null);

  const [participantBusy, setParticipantBusy] = useState(false);
  const [participantError, setParticipantError] = useState<string | null>(null);

  const [messages, setMessages] = useState<TeamSessionMessageRecord[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [messageFilter, setMessageFilter] = useState<string>('all');
  const [messageProblemId, setMessageProblemId] = useState<string>('');
  const [messageDraft, setMessageDraft] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [messageFormError, setMessageFormError] = useState<string | null>(null);
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null);

  const problemTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of problems) {
      map.set(p.id, p.title);
    }
    return map;
  }, [problems]);

  const effectiveMessageProblemId =
    messageProblemId && problemTitleById.has(messageProblemId)
      ? messageProblemId
      : '';

  const visibleMessages = useMemo(
    () => filterTeamSessionMessages(messages, messageFilter),
    [messages, messageFilter],
  );

  const duplicateProblemWarning = useMemo(
    () => findDuplicateTeamProblem(problems, problemUrl),
    [problems, problemUrl],
  );

  const selectedSession = sessions.find((s) => s.id === selectedId) ?? null;
  const canManageSelected =
    selectedSession !== null &&
    uid !== null &&
    (isAdmin || selectedSession.createdBy === uid);
  const myParticipation =
    uid !== null ? participants.find((p) => p.uid === uid) ?? null : null;

  const filteredSessions = useMemo(
    () => filterTeamSessions(sessions, statusFilter, searchQuery),
    [sessions, statusFilter, searchQuery],
  );

  const participantBreakdown = useMemo(
    () => summarizeParticipantStatuses(participants),
    [participants],
  );

  const hasActiveFilter = statusFilter !== 'all' || searchQuery.trim().length > 0;
  const isCreateOpen = userToggledCreate
    ? createExpanded
    : hasLoadedList && sessions.length === 0;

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
      setHasLoadedList(true);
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
        const [probs, parts, msgs] = await Promise.all([
          listTeamProblems(db, teamId, sessionId),
          listTeamParticipants(db, teamId, sessionId),
          listTeamSessionMessages(db, teamId, sessionId),
        ]);
        setProblems(probs);
        setParticipants(parts);
        setMessages(msgs);
      } catch (error) {
        setDetailError(formatError(error, 'Unable to load session details.'));
      } finally {
        setLoadingDetails(false);
      }
    },
    [teamId],
  );

  const refreshMessages = useCallback(
    async (sessionId: string) => {
      if (!teamId) return;
      setMessagesLoading(true);
      setMessagesError(null);
      try {
        const rows = await listTeamSessionMessages(
          getFirebaseClient().db,
          teamId,
          sessionId,
        );
        setMessages(rows);
      } catch (error) {
        setMessagesError(formatError(error, 'Unable to load discussion.'));
      } finally {
        setMessagesLoading(false);
      }
    },
    [teamId],
  );

  // Clear in-memory state on account/team switch or unmount.
  useEffect(() => {
    setSessions([]);
    setHasLoadedList(false);
    setSelectedId(null);
    setProblems([]);
    setParticipants([]);
    setMessages([]);
    setMessageFilter('all');
    setMessageProblemId('');
    setMessageDraft('');
    setMessagesError(null);
    setMessageFormError(null);
    setDetailMessage(null);
    setDetailError(null);
    setConfirmDeleteSession(false);
    setEditingProblemId(null);
    setEditProblemError(null);
    setUserToggledCreate(false);
    setCreateExpanded(false);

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
    setConfirmDeleteProblemId(null);
    setEditingProblemId(null);
    setEditProblemError(null);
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
      setUserToggledCreate(true);
      setCreateExpanded(false);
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
    if (!selectedSession || !uid) return;
    setProblemError(null);

    if (!isValidTeamProblemTitle(problemTitle)) {
      setProblemError('Problem title must be between 1 and 160 characters.');
      return;
    }
    if (!isValidTeamProblemUrl(problemUrl)) {
      setProblemError('URL must be empty or start with http:// or https://.');
      return;
    }
    const dup = findDuplicateTeamProblem(problems, problemUrl);
    if (dup) {
      setProblemError(
        `This URL is already listed as "${dup.title}" in this session.`,
      );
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

  const startEditProblem = (problem: TeamProblemRecord) => {
    if (!canManageSelected && problem.addedBy !== uid) return;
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
    problem: TeamProblemRecord,
  ) => {
    event.preventDefault();
    if (!selectedSession || (!canManageSelected && problem.addedBy !== uid)) return;
    setEditProblemError(null);

    if (!isValidTeamProblemTitle(editProblemTitle)) {
      setEditProblemError('Problem title must be between 1 and 160 characters.');
      return;
    }
    if (!isValidTeamProblemUrl(editProblemUrl)) {
      setEditProblemError('URL must be empty or start with http:// or https://.');
      return;
    }
    const dup = findDuplicateTeamProblem(problems, editProblemUrl, problem.id);
    if (dup) {
      setEditProblemError(
        `This URL is already listed as "${dup.title}" in this session.`,
      );
      return;
    }

    setSavingProblemEdit(true);
    try {
      const db = getFirebaseClient().db;
      await updateTeamProblem(db, teamId, selectedSession.id, problem.id, {
        title: editProblemTitle,
        url: editProblemUrl,
        order: problem.order,
      });
      setEditingProblemId(null);
      await refreshSessionDetails(selectedSession.id);
    } catch (error) {
      setEditProblemError(formatError(error, 'Unable to update problem.'));
    } finally {
      setSavingProblemEdit(false);
    }
  };

  const handleDeleteProblem = async (problemId: string) => {
    if (!selectedSession) return;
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

  const handleSendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedSession || !uid || sendingMessage) return;
    setMessageFormError(null);
    if (!isValidTeamSessionMessageBody(messageDraft)) {
      setMessageFormError(
        `Message cannot be empty and must be ${TEAM_MESSAGE_MAX} characters or fewer.`,
      );
      return;
    }
    setSendingMessage(true);
    try {
      const db = getFirebaseClient().db;
      await createTeamSessionMessage(
        db,
        teamId,
        selectedSession.id,
        uid,
        messageDraft,
        effectiveMessageProblemId || undefined,
      );
      setMessageDraft('');
      await refreshMessages(selectedSession.id);
    } catch (error) {
      setMessageFormError(formatError(error, 'Unable to post message.'));
    } finally {
      setSendingMessage(false);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!selectedSession || deletingMessageId) return;
    setMessagesError(null);
    setDeletingMessageId(messageId);
    try {
      const db = getFirebaseClient().db;
      await deleteTeamSessionMessage(db, teamId, selectedSession.id, messageId);
      await refreshMessages(selectedSession.id);
    } catch (error) {
      setMessagesError(formatError(error, 'Unable to delete message.'));
    } finally {
      setDeletingMessageId(null);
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
      <div className="flex items-start gap-2.5 rounded-control border border-line-subtle bg-surface-1 px-3.5 py-2.5 text-xs leading-5 text-content-secondary">
        <Users
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent"
          aria-hidden="true"
        />
        <span>
          Shared with active team members only. Creators and Admins manage the problem list; each participant updates only their own status. No private notes are stored here.
        </span>
      </div>

      {/* Collapsible create session */}
      <section className="rounded-panel border border-line-subtle bg-surface-1 shadow-panel">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5">
          <h2 className="min-w-0 text-sm font-semibold text-content-primary">
            New team session
          </h2>
          <Button
            type="button"
            variant={isCreateOpen ? 'ghost' : 'primary'}
            size="sm"
            className="shrink-0 whitespace-nowrap"
            aria-expanded={isCreateOpen}
            aria-controls="team-create-session-panel"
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
            id="team-create-session-panel"
            onSubmit={(e) => void handleCreate(e)}
            className="grid gap-3 border-t border-line-subtle px-5 py-4 sm:grid-cols-3"
            noValidate
          >
            <div className="sm:col-span-2">
              <Input
                id="new-team-title"
                name="new-team-title"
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
            <Select
              id="new-team-status"
              name="new-team-status"
              label="Initial status"
              value={newStatus}
              onChange={(e) =>
                setNewStatus(e.target.value as 'scheduled' | 'active')
              }
              disabled={creating}
              className="capitalize"
            >
              {TEAM_SESSION_CREATE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
            <div className="flex flex-wrap items-center gap-3 pt-0.5 sm:col-span-3">
              <Button type="submit" variant="primary" size="sm" disabled={creating}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {creating ? 'Creating...' : 'Create team session'}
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

          {sessions.length > 0 ? (
            <div className="space-y-2.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-content-muted"
                  aria-hidden="true"
                />
                <input
                  id="team-session-search"
                  name="team-session-search"
                  type="search"
                  aria-label="Search team sessions"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search sessions..."
                  className="block h-8 w-full rounded-control border border-line-subtle bg-surface-1 pl-8 pr-3 text-xs text-content-primary placeholder:text-content-muted transition-colors hover:border-line-strong focus:border-accent"
                />
              </div>
              <div
                role="group"
                aria-label="Filter team sessions by status"
                className="flex flex-wrap gap-1.5"
              >
                {TEAM_FILTER_OPTIONS.map((opt) => {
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
          ) : filteredSessions.length === 0 ? (
            <StatePanel
              kind="empty"
              title="No matching sessions"
              description="No loaded team sessions match the current search or status filter."
              action={
                hasActiveFilter ? (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : null
              }
            />
          ) : (
            <ul className="space-y-2" aria-label="Team practice sessions">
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

        <section className="min-w-0 space-y-5 lg:col-span-3">
          {!selectedSession ? (
            <StatePanel
              kind="empty"
              title="Select a team session"
              description="Choose a session to view shared problems, join, or update your participation status."
            />
          ) : (
            <>
              {/* Metadata card */}
              <div className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-content-primary">
                    Session details
                  </h2>
                  <StatusBadge
                    tone={SESSION_TONE[selectedSession.status]}
                    className="capitalize"
                  >
                    {selectedSession.status}
                  </StatusBadge>
                </div>

                {canManageSelected ? (
                  <form
                    onSubmit={(e) => void handleSaveSession(e)}
                    className="mt-4 space-y-4"
                    noValidate
                  >
                    <Input
                      id="edit-team-title"
                      name="edit-team-title"
                      label="Title"
                      type="text"
                      required
                      maxLength={120}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      disabled={saving}
                    />
                    <Select
                      id="edit-team-status"
                      name="edit-team-status"
                      label="Status"
                      value={editStatus}
                      onChange={(e) =>
                        setEditStatus(e.target.value as TeamSessionStatus)
                      }
                      disabled={saving}
                      className="capitalize"
                    >
                      {TEAM_SESSION_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                    <Textarea
                      id="edit-team-outcome"
                      name="edit-team-outcome"
                      label={`Team outcome (${editOutcome.length}/500)`}
                      rows={3}
                      maxLength={500}
                      value={editOutcome}
                      onChange={(e) => setEditOutcome(e.target.value)}
                      disabled={saving}
                      placeholder="Short shared summary of the team session"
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
                  <div className="mt-3 space-y-2 text-sm text-content-secondary">
                    <p className="font-medium text-content-primary">
                      {selectedSession.title}
                    </p>
                    <p className="text-content-secondary">
                      {selectedSession.outcome || 'No team outcome recorded yet.'}
                    </p>
                    {detailError ? (
                      <p
                        role="alert"
                        className="rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger"
                      >
                        {detailError}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Shared problems */}
              <div className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel">
                <h2 className="text-sm font-semibold text-content-primary">
                  Shared problem list
                </h2>
                <p className="mt-1 text-xs text-content-muted">
                  Active team members can add problems to this session. Attribution is recorded automatically.
                </p>

                <form
                  onSubmit={(e) => void handleAddProblem(e)}
                  className="mt-3.5 grid gap-3 sm:grid-cols-2"
                  noValidate
                >
                  <Input
                    id="new-team-problem-title"
                    name="new-team-problem-title"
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
                    id="new-team-problem-url"
                    name="new-team-problem-url"
                    label="URL (optional)"
                    type="url"
                    maxLength={500}
                    value={problemUrl}
                    onChange={(e) => setProblemUrl(e.target.value)}
                    disabled={addingProblem}
                    placeholder="https://..."
                  />
                  {duplicateProblemWarning ? (
                    <p
                      role="status"
                      className="rounded-control border border-warning/40 bg-warning-subtle px-2.5 py-1.5 text-xs text-warning sm:col-span-2"
                    >
                      Duplicate link detected: &ldquo;{duplicateProblemWarning.title}&rdquo; is already in this session.
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-3 pt-0.5 sm:col-span-2">
                    <Button
                      type="submit"
                      variant="secondary"
                      size="sm"
                      disabled={addingProblem || Boolean(duplicateProblemWarning)}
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

                {loadingDetails ? (
                  <p className="mt-4 text-sm text-content-secondary">
                    Loading problems...
                  </p>
                ) : problems.length === 0 ? (
                  <p className="mt-4 border-t border-line-subtle pt-4 text-sm text-content-secondary">
                    No problems added to this shared list yet.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-line-subtle border-t border-line-subtle">
                    {problems.map((problem) => {
                      const canEditProblem =
                        canManageSelected || problem.addedBy === uid;
                      const isEditing =
                        canEditProblem && editingProblemId === problem.id;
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
                                  id={`edit-team-prob-title-${problem.id}`}
                                  name={`edit-team-prob-title-${problem.id}`}
                                  label="Problem title"
                                  type="text"
                                  required
                                  maxLength={160}
                                  value={editProblemTitle}
                                  onChange={(e) => setEditProblemTitle(e.target.value)}
                                  disabled={savingProblemEdit}
                                />
                                <Input
                                  id={`edit-team-prob-url-${problem.id}`}
                                  name={`edit-team-prob-url-${problem.id}`}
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
                              <p className="mt-0.5 text-[11px] text-content-muted">
                                Added by{' '}
                                <span className="font-mono">
                                  {problem.addedBy === uid
                                    ? 'you'
                                    : shortUid(problem.addedBy)}
                                </span>
                              </p>
                            </div>
                          </div>

                          {canEditProblem ? (
                            confirmDeleteProblemId === problem.id ? (
                              <div className="inline-flex items-center gap-1 pl-6 sm:pl-0">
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
                              <div className="flex items-center gap-1 pl-6 sm:pl-0">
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
                              </div>
                            )
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Participation */}
              <div className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-content-primary">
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
                        className="text-xs font-medium text-content-secondary"
                      >
                        My status
                      </label>
                      <select
                        id="my-participation-status"
                        name="my-participation-status"
                        value={myParticipation.status}
                        disabled={participantBusy}
                        onChange={(e) =>
                          void handleMyStatusChange(
                            e.target.value as ParticipantStatus,
                          )
                        }
                        className="h-8 rounded-control border border-line-subtle bg-surface-2 px-2.5 text-xs capitalize text-content-primary focus:border-accent"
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

                {participantBreakdown.length > 0 ? (
                  <p
                    className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs tabular-nums text-content-secondary"
                    aria-label="Participant status breakdown"
                  >
                    {participantBreakdown.map((item, idx) => (
                      <span key={item.status} className="inline-flex items-center gap-2">
                        {idx > 0 ? (
                          <span aria-hidden="true" className="text-content-muted">
                            ·
                          </span>
                        ) : null}
                        <span>
                          {item.count} {item.status}
                        </span>
                      </span>
                    ))}
                  </p>
                ) : null}

                {participantError ? (
                  <p
                    role="alert"
                    className="mt-3 rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger"
                  >
                    {participantError}
                  </p>
                ) : null}

                {loadingDetails ? (
                  <p className="mt-4 text-sm text-content-secondary">
                    Loading participants...
                  </p>
                ) : participants.length === 0 ? (
                  <p className="mt-4 border-t border-line-subtle pt-4 text-sm text-content-secondary">
                    No participants have joined yet.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-line-subtle border-t border-line-subtle text-sm">
                    {participants.map((p) => (
                      <li
                        key={p.uid}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <span className="truncate font-mono text-xs text-content-secondary">
                          {p.uid === uid ? `${p.uid} (you)` : p.uid}
                        </span>
                        <StatusBadge tone="neutral" className="shrink-0 capitalize">
                          {p.status}
                        </StatusBadge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Contextual text-only session discussion */}
              <div className="rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare
                      className="h-4 w-4 shrink-0 text-accent"
                      aria-hidden="true"
                    />
                    <h2 className="text-sm font-semibold text-content-primary">
                      Session discussion
                    </h2>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={messagesLoading}
                    onClick={() => void refreshMessages(selectedSession.id)}
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${messagesLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Refresh
                  </Button>
                </div>
                <p className="mt-1 text-xs text-content-muted">
                  Short text-only notes for this shared session or a specific problem (visible to active team members only).
                </p>

                <div
                  role="group"
                  aria-label="Filter discussion messages"
                  className="mt-3 flex flex-wrap gap-1.5"
                >
                  <button
                    type="button"
                    aria-pressed={messageFilter === 'all'}
                    onClick={() => setMessageFilter('all')}
                    className={`rounded-control border px-2.5 py-1 text-xs font-medium transition-colors ${
                      messageFilter === 'all'
                        ? 'border-accent/40 bg-accent-subtle text-accent'
                        : 'border-line-subtle bg-surface-1 text-content-secondary hover:bg-surface-2 hover:text-content-primary'
                    }`}
                  >
                    All session messages
                  </button>
                  <button
                    type="button"
                    aria-pressed={messageFilter === 'session'}
                    onClick={() => setMessageFilter('session')}
                    className={`rounded-control border px-2.5 py-1 text-xs font-medium transition-colors ${
                      messageFilter === 'session'
                        ? 'border-accent/40 bg-accent-subtle text-accent'
                        : 'border-line-subtle bg-surface-1 text-content-secondary hover:bg-surface-2 hover:text-content-primary'
                    }`}
                  >
                    Session-wide
                  </button>
                  {problems.map((p) => {
                    const active = messageFilter === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setMessageFilter(p.id)}
                        className={`max-w-full truncate rounded-control border px-2.5 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'border-accent/40 bg-accent-subtle text-accent'
                            : 'border-line-subtle bg-surface-1 text-content-secondary hover:bg-surface-2 hover:text-content-primary'
                        }`}
                      >
                        {p.title}
                      </button>
                    );
                  })}
                </div>

                {messagesError ? (
                  <p
                    role="alert"
                    className="mt-3 rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-xs text-danger"
                  >
                    {messagesError}
                  </p>
                ) : null}

                {loadingDetails || (messagesLoading && messages.length === 0) ? (
                  <p className="mt-4 text-sm text-content-secondary">
                    Loading discussion...
                  </p>
                ) : visibleMessages.length === 0 ? (
                  <p className="mt-4 border-t border-line-subtle pt-4 text-sm text-content-secondary">
                    {messages.length === 0
                      ? 'No discussion notes yet. Share an observation or hint with your team.'
                      : 'No messages match the selected filter.'}
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2.5 border-t border-line-subtle pt-4">
                    {visibleMessages.map((msg) => {
                      const canDeleteMsg = isAdmin || msg.authorUid === uid;
                      const problemTitle = msg.problemId
                        ? problemTitleById.get(msg.problemId)
                        : undefined;
                      return (
                        <li
                          key={msg.id}
                          className="rounded-control border border-line-subtle bg-surface-2/60 p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-content-muted">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <span className="font-mono">
                                {msg.authorUid === uid
                                  ? 'You'
                                  : shortUid(msg.authorUid)}
                              </span>
                              {msg.problemId ? (
                                <StatusBadge
                                  tone={problemTitle ? 'accent' : 'warning'}
                                  className="max-w-full truncate"
                                >
                                  {problemTitle ?? 'Removed problem'}
                                </StatusBadge>
                              ) : (
                                <StatusBadge tone="neutral">
                                  Session-wide
                                </StatusBadge>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono tabular-nums">
                                {formatDate(msg.createdAtMs)}
                              </span>
                              {canDeleteMsg ? (
                                <button
                                  type="button"
                                  disabled={deletingMessageId === msg.id}
                                  aria-label="Delete message"
                                  onClick={() => void handleDeleteMessage(msg.id)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded text-content-muted transition-colors hover:bg-danger-subtle hover:text-danger disabled:opacity-40"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                </button>
                              ) : null}
                            </div>
                          </div>
                          <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-content-primary">
                            {msg.body}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <form
                  onSubmit={(e) => void handleSendMessage(e)}
                  className="mt-4 space-y-2.5 border-t border-line-subtle pt-4"
                  noValidate
                >
                  <Select
                    id="team-session-message-problem"
                    name="team-session-message-problem"
                    label="Message scope"
                    value={effectiveMessageProblemId}
                    onChange={(e) => setMessageProblemId(e.target.value)}
                    disabled={sendingMessage}
                  >
                    <option value="">Session-wide</option>
                    {problems.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </Select>
                  <Textarea
                    id="team-session-message-draft"
                    name="team-session-message-draft"
                    label={`New message (${messageDraft.length}/${TEAM_MESSAGE_MAX})`}
                    rows={2}
                    maxLength={TEAM_MESSAGE_MAX}
                    value={messageDraft}
                    onChange={(e) => setMessageDraft(e.target.value)}
                    disabled={sendingMessage}
                    placeholder="Write a short note for the team..."
                  />
                  {messageFormError ? (
                    <p role="alert" className="text-xs font-medium text-danger">
                      {messageFormError}
                    </p>
                  ) : null}
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={sendingMessage}
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      {sendingMessage ? 'Posting...' : 'Post message'}
                    </Button>
                  </div>
                </form>
              </div>
            </>
          )}
        </section>
      </div>

      <ProblemCollectionsPanel
        teamId={teamId}
        uid={uid}
        isAdmin={isAdmin}
        sessions={sessions}
        onImported={(importedSessionId) => {
          if (selectedSession?.id === importedSessionId) {
            void refreshSessionDetails(importedSessionId);
          } else {
            setSelectedId(importedSessionId);
          }
        }}
        onWarmupStarted={async (warmupSessionId) => {
          await refreshSessions();
          setSelectedId(warmupSessionId);
          await refreshSessionDetails(warmupSessionId);
        }}
      />
    </div>
  );
}
