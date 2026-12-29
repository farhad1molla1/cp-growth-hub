import {
  CheckCircle2,
  ChevronUp,
  Code2,
  ExternalLink,
  Flag,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge, type StatusBadgeTone } from '../../components/ui/StatusBadge';
import { Textarea } from '../../components/ui/Textarea';
import { getFirebaseClient } from '../../lib/firebase/client';
import { useAuth } from '../auth/AuthContext';
import { extractProblemHostname } from '../practice/practiceHelpers';
import { ChallengeWorkspaceView } from './ChallengeWorkspaceView';
import {
  closeChallenge,
  completeChallenge,
  createChallenge,
  deleteChallengeAsAdmin,
  getChallengeCounts,
  getOwnChallengeParticipant,
  joinChallenge,
  listChallenges,
  setChallengeParticipantStatus,
  updateChallenge,
} from './challengeService';
import {
  CHALLENGE_CONSTRAINTS_MAX,
  CHALLENGE_DESCRIPTION_MAX,
  CHALLENGE_DIFFICULTY_MAX,
  CHALLENGE_INPUT_SPEC_MAX,
  CHALLENGE_NOTE_MAX,
  CHALLENGE_OUTCOME_MAX,
  CHALLENGE_OUTPUT_SPEC_MAX,
  CHALLENGE_PARTICIPANT_STATUSES,
  CHALLENGE_PLATFORMS,
  CHALLENGE_SAMPLE_INPUT_MAX,
  CHALLENGE_SAMPLE_OUTPUT_MAX,
  CHALLENGE_TITLE_MAX,
  CHALLENGE_URL_MAX,
  isChallengeParticipantStatus,
  isChallengePlatform,
  isValidChallengeDifficulty,
  isValidChallengeNote,
  isValidChallengeOutcome,
  isValidChallengeTitle,
  isValidChallengeUrl,
  type ChallengeCountsRecord,
  type ChallengeParticipantStatus,
  type ChallengePlatform,
  type ChallengeRecord,
  type ChallengeStatus,
} from './challengeValidation';

const PLATFORM_LABELS: Record<ChallengePlatform, string> = {
  codeforces: 'Codeforces',
  leetcode: 'LeetCode',
  cses: 'CSES',
  atcoder: 'AtCoder',
  codechef: 'CodeChef',
  other: 'Other',
};

const STATUS_LABELS: Record<ChallengeStatus, string> = {
  active: 'Active',
  completed: 'Completed',
  closed: 'Closed',
  deleting: 'Deleting',
};

const STATUS_TONE: Record<ChallengeStatus, StatusBadgeTone> = {
  active: 'accent',
  completed: 'success',
  closed: 'neutral',
  deleting: 'danger',
};

const PARTICIPANT_LABELS: Record<ChallengeParticipantStatus, string> = {
  interested: 'Interested',
  trying: 'Trying',
  solved: 'Solved',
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

export interface TeamChallengesViewProps {
  initialSelectedId?: string | null;
  onInitialSelectedConsumed?: () => void;
  onWorkspaceOpenChange?: (open: boolean) => void;
}

export function TeamChallengesView({
  initialSelectedId,
  onInitialSelectedConsumed,
  onWorkspaceOpenChange,
}: TeamChallengesViewProps = {}) {
  const { access } = useAuth();
  const teamId = access.state === 'active-member' ? access.teamId : null;
  const uid = access.state === 'active-member' ? access.uid : null;
  const isAdmin = access.state === 'active-member' && access.role === 'admin';

  const [statusFilter, setStatusFilter] = useState<ChallengeStatus>('active');
  const [challenges, setChallenges] = useState<ChallengeRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [hasLoadedList, setHasLoadedList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [counts, setCounts] = useState<ChallengeCountsRecord | null>(null);
  const [ownStatus, setOwnStatus] = useState<ChallengeParticipantStatus | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailMessage, setDetailMessage] = useState<string | null>(null);

  // Create form state
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPlatform, setNewPlatform] = useState<ChallengePlatform>('codeforces');
  const [newNote, setNewNote] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newDifficulty, setNewDifficulty] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newInputSpec, setNewInputSpec] = useState('');
  const [newOutputSpec, setNewOutputSpec] = useState('');
  const [newConstraints, setNewConstraints] = useState('');
  const [newSampleInput, setNewSampleInput] = useState('');
  const [newSampleOutput, setNewSampleOutput] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createMessage, setCreateMessage] = useState<string | null>(null);

  // Edit form state
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editPlatform, setEditPlatform] = useState<ChallengePlatform>('codeforces');
  const [editNote, setEditNote] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editDifficulty, setEditDifficulty] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editInputSpec, setEditInputSpec] = useState('');
  const [editOutputSpec, setEditOutputSpec] = useState('');
  const [editConstraints, setEditConstraints] = useState('');
  const [editSampleInput, setEditSampleInput] = useState('');
  const [editSampleOutput, setEditSampleOutput] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  // Lifecycle & participation busy states
  const [participating, setParticipating] = useState(false);
  const [outcomeInput, setOutcomeInput] = useState('');
  const [endingStatus, setEndingStatus] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const listReqRef = useRef(0);
  const detailReqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const selectedChallenge =
    challenges.find((c) => c.id === selectedId) ?? null;

  const refreshList = useCallback(
    async (preferredSelectedId?: string | null) => {
      if (!teamId) return;
      const reqId = ++listReqRef.current;
      setLoadingList(true);
      setListError(null);
      try {
        const db = getFirebaseClient().db;
        const rows = await listChallenges(db, teamId, { status: statusFilter });
        if (!mountedRef.current || reqId !== listReqRef.current) return;
        setChallenges(rows);
        setHasLoadedList(true);
        setSelectedId((current) => {
          if (preferredSelectedId !== undefined) {
            return preferredSelectedId;
          }
          if (current && rows.some((r) => r.id === current)) {
            return current;
          }
          return rows[0]?.id ?? null;
        });
      } catch (err) {
        if (!mountedRef.current || reqId !== listReqRef.current) return;
        setChallenges([]);
        setListError(formatError(err, 'Unable to load challenges.'));
      } finally {
        if (mountedRef.current && reqId === listReqRef.current) {
          setLoadingList(false);
        }
      }
    },
    [teamId, statusFilter],
  );

  const refreshDetail = useCallback(
    async (challengeId: string) => {
      if (!teamId || !uid) return;
      const reqId = ++detailReqRef.current;
      setLoadingDetail(true);
      setDetailError(null);
      try {
        const db = getFirebaseClient().db;
        const [countsData, participantData] = await Promise.all([
          getChallengeCounts(db, teamId, challengeId),
          getOwnChallengeParticipant(db, teamId, challengeId, uid),
        ]);
        if (!mountedRef.current || reqId !== detailReqRef.current) return;
        setCounts(countsData);
        setOwnStatus(participantData?.status ?? null);
      } catch (err) {
        if (!mountedRef.current || reqId !== detailReqRef.current) return;
        setCounts(null);
        setOwnStatus(null);
        setDetailError(formatError(err, 'Unable to load challenge details.'));
      } finally {
        if (mountedRef.current && reqId === detailReqRef.current) {
          setLoadingDetail(false);
        }
      }
    },
    [teamId, uid],
  );

  // Clear state when team/user or filter changes.
  useEffect(() => {
    setChallenges([]);
    setSelectedId(null);
    setCounts(null);
    setOwnStatus(null);
    setEditing(false);
    setConfirmDelete(false);
    setDetailError(null);
    setDetailMessage(null);
    if (teamId) {
      void refreshList(initialSelectedId ?? undefined);
    }
  }, [teamId, statusFilter, refreshList]); // eslint-disable-line react-hooks/exhaustive-deps

  // Consume deep-link target challenge ID once it has been applied.
  useEffect(() => {
    if (!initialSelectedId || !hasLoadedList) return;
    if (statusFilter !== 'active') {
      setStatusFilter('active');
      return;
    }
    if (challenges.some((c) => c.id === initialSelectedId)) {
      setSelectedId(initialSelectedId);
    }
    onInitialSelectedConsumed?.();
  }, [initialSelectedId, hasLoadedList, statusFilter, challenges, onInitialSelectedConsumed]);

  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    setDetailError(null);
    setDetailMessage(null);
    setOutcomeInput('');
    setCounts(null);
    setOwnStatus(null);
    if (selectedChallenge) {
      setEditTitle(selectedChallenge.title);
      setEditPlatform(selectedChallenge.platform);
      setEditNote(selectedChallenge.note);
      setEditUrl(selectedChallenge.url);
      setEditDifficulty(selectedChallenge.difficulty);
      setEditDescription(selectedChallenge.description);
      setEditInputSpec(selectedChallenge.inputSpec);
      setEditOutputSpec(selectedChallenge.outputSpec);
      setEditConstraints(selectedChallenge.constraints);
      setEditSampleInput(selectedChallenge.sampleInput);
      setEditSampleOutput(selectedChallenge.sampleOutput);
      setOutcomeInput(selectedChallenge.outcome);
      void refreshDetail(selectedChallenge.id);
    } else {
      setWorkspaceOpen(false);
    }
  }, [selectedChallenge?.id, refreshDetail]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!teamId || !uid) {
    return (
      <StatePanel
        kind="denied"
        title="Active membership required"
        description="Sign in with a verified, active team member account to view Team Challenges."
      />
    );
  }

  const filterOptions: readonly ChallengeStatus[] = isAdmin
    ? ['active', 'completed', 'closed', 'deleting']
    : ['active', 'completed', 'closed'];

  const canManageSelected =
    selectedChallenge !== null &&
    selectedChallenge.status === 'active' &&
    (isAdmin || selectedChallenge.createdBy === uid);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creating) return;
    setCreateError(null);
    setCreateMessage(null);

    if (!isValidChallengeTitle(newTitle)) {
      setCreateError('Title must be 1–160 characters and cannot be blank.');
      return;
    }
    if (!isChallengePlatform(newPlatform)) {
      setCreateError('Select a valid platform.');
      return;
    }
    if (!isValidChallengeNote(newNote)) {
      setCreateError('Note must be 1–500 characters and cannot be blank.');
      return;
    }
    if (!isValidChallengeUrl(newUrl)) {
      setCreateError('URL must be empty or a valid http:// / https:// URL (max 500 chars).');
      return;
    }
    if (!isValidChallengeDifficulty(newDifficulty)) {
      setCreateError('Difficulty must be 40 characters or fewer.');
      return;
    }

    setCreating(true);
    try {
      const db = getFirebaseClient().db;
      const result = await createChallenge(db, {
        teamId,
        actorUid: uid,
        title: newTitle,
        platform: newPlatform,
        note: newNote,
        url: newUrl,
        difficulty: newDifficulty,
        description: newDescription,
        inputSpec: newInputSpec,
        outputSpec: newOutputSpec,
        constraints: newConstraints,
        sampleInput: newSampleInput,
        sampleOutput: newSampleOutput,
      });
      if (!mountedRef.current) return;
      setNewTitle('');
      setNewNote('');
      setNewUrl('');
      setNewDifficulty('');
      setNewDescription('');
      setNewInputSpec('');
      setNewOutputSpec('');
      setNewConstraints('');
      setNewSampleInput('');
      setNewSampleOutput('');
      setNewPlatform('codeforces');
      setCreateOpen(false);
      setCreateMessage('Challenge created.');
      if (statusFilter !== 'active') {
        setStatusFilter('active');
      } else {
        await refreshList(result.id);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setCreateError(formatError(err, 'Unable to create challenge.'));
    } finally {
      if (mountedRef.current) setCreating(false);
    }
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedChallenge || savingEdit) return;
    setDetailError(null);
    setDetailMessage(null);

    if (!isValidChallengeTitle(editTitle)) {
      setDetailError('Title must be 1–160 characters and cannot be blank.');
      return;
    }
    if (!isChallengePlatform(editPlatform)) {
      setDetailError('Select a valid platform.');
      return;
    }
    if (!isValidChallengeNote(editNote)) {
      setDetailError('Note must be 1–500 characters and cannot be blank.');
      return;
    }
    if (!isValidChallengeUrl(editUrl)) {
      setDetailError('URL must be empty or a valid http:// / https:// URL (max 500 chars).');
      return;
    }
    if (!isValidChallengeDifficulty(editDifficulty)) {
      setDetailError('Difficulty must be 40 characters or fewer.');
      return;
    }

    setSavingEdit(true);
    try {
      const db = getFirebaseClient().db;
      await updateChallenge(db, teamId, selectedChallenge.id, {
        title: editTitle,
        platform: editPlatform,
        note: editNote,
        url: editUrl,
        difficulty: editDifficulty,
        description: editDescription,
        inputSpec: editInputSpec,
        outputSpec: editOutputSpec,
        constraints: editConstraints,
        sampleInput: editSampleInput,
        sampleOutput: editSampleOutput,
      });
      if (!mountedRef.current) return;
      setEditing(false);
      setDetailMessage('Challenge updated.');
      await refreshList(selectedChallenge.id);
    } catch (err) {
      if (!mountedRef.current) return;
      setDetailError(formatError(err, 'Unable to update challenge.'));
    } finally {
      if (mountedRef.current) setSavingEdit(false);
    }
  };

  const handleJoin = async () => {
    if (!selectedChallenge || participating) return;
    setParticipating(true);
    setDetailError(null);
    setDetailMessage(null);
    try {
      const db = getFirebaseClient().db;
      const result = await joinChallenge(db, teamId, selectedChallenge.id, uid);
      if (!mountedRef.current) return;
      setOwnStatus(result);
      setDetailMessage(`Joined as ${PARTICIPANT_LABELS[result]}.`);
      await refreshDetail(selectedChallenge.id);
    } catch (err) {
      if (!mountedRef.current) return;
      setDetailError(formatError(err, 'Unable to join challenge.'));
    } finally {
      if (mountedRef.current) setParticipating(false);
    }
  };

  const handleStatusChange = async (next: ChallengeParticipantStatus) => {
    if (!selectedChallenge || participating || !isChallengeParticipantStatus(next)) return;
    if (ownStatus === next) return;
    setParticipating(true);
    setDetailError(null);
    setDetailMessage(null);
    try {
      const db = getFirebaseClient().db;
      const result = await setChallengeParticipantStatus(
        db,
        teamId,
        selectedChallenge.id,
        uid,
        next,
      );
      if (!mountedRef.current) return;
      setOwnStatus(result);
      setDetailMessage(`Status updated to ${PARTICIPANT_LABELS[result]}.`);
      await refreshDetail(selectedChallenge.id);
    } catch (err) {
      if (!mountedRef.current) return;
      setDetailError(formatError(err, 'Unable to update participation status.'));
    } finally {
      if (mountedRef.current) setParticipating(false);
    }
  };

  const handleEndChallenge = async (target: 'completed' | 'closed') => {
    if (!selectedChallenge || endingStatus) return;
    setDetailError(null);
    setDetailMessage(null);
    if (!isValidChallengeOutcome(outcomeInput)) {
      setDetailError(`Outcome must be ${CHALLENGE_OUTCOME_MAX} characters or fewer.`);
      return;
    }

    setEndingStatus(true);
    try {
      const db = getFirebaseClient().db;
      if (target === 'completed') {
        await completeChallenge(db, teamId, selectedChallenge.id, uid, outcomeInput);
      } else {
        await closeChallenge(db, teamId, selectedChallenge.id, uid, outcomeInput);
      }
      if (!mountedRef.current) return;
      setDetailMessage(
        target === 'completed' ? 'Challenge marked completed.' : 'Challenge closed.',
      );
      await refreshList(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setDetailError(formatError(err, 'Unable to update challenge lifecycle.'));
    } finally {
      if (mountedRef.current) setEndingStatus(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedChallenge || !isAdmin || deleting) return;
    setDeleting(true);
    setDetailError(null);
    setDetailMessage(null);
    try {
      const db = getFirebaseClient().db;
      await deleteChallengeAsAdmin(db, teamId, selectedChallenge.id, uid);
      if (!mountedRef.current) return;
      setConfirmDelete(false);
      setSelectedId(null);
      setCounts(null);
      setOwnStatus(null);
      setDetailMessage('Challenge permanently deleted.');
      await refreshList(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setDetailError(
        formatError(
          err,
          'Deletion did not finish. Retry deletion to resume cleanup.',
        ),
      );
    } finally {
      if (mountedRef.current) setDeleting(false);
    }
  };

  useEffect(() => {
    onWorkspaceOpenChange?.(workspaceOpen && selectedChallenge !== null);
    return () => {
      onWorkspaceOpenChange?.(false);
    };
  }, [workspaceOpen, selectedChallenge, onWorkspaceOpenChange]);

  if (workspaceOpen && selectedChallenge) {
    return (
      <ChallengeWorkspaceView
        challenge={selectedChallenge}
        onBack={() => setWorkspaceOpen(false)}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter challenges by status">
          {filterOptions.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              aria-pressed={statusFilter === status}
              className={`inline-flex h-8 items-center rounded-control border px-3 text-xs font-medium transition-colors ${
                statusFilter === status
                  ? 'border-accent/40 bg-accent-subtle text-content-primary'
                  : 'border-line-subtle bg-surface-1 text-content-secondary hover:bg-surface-2 hover:text-content-primary'
              }`}
            >
              {STATUS_LABELS[status]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={loadingList}
            onClick={() => void refreshList()}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setCreateOpen((open) => !open);
              setCreateError(null);
              setCreateMessage(null);
            }}
          >
            {createOpen ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {createOpen ? 'Hide form' : 'New challenge'}
          </Button>
        </div>
      </div>

      {createMessage ? (
        <div
          role="status"
          className="rounded-control border border-accent/30 bg-accent-subtle px-3.5 py-2 text-xs font-medium text-content-primary"
        >
          {createMessage}
        </div>
      ) : null}

      {/* Inline Create Panel */}
      {createOpen ? (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="space-y-4 rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel"
        >
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-content-primary">
              Create team challenge
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Title"
              required
              maxLength={CHALLENGE_TITLE_MAX}
              placeholder="e.g. DP on Trees — Rerooting"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <Select
              label="Platform"
              required
              value={newPlatform}
              onChange={(e) => setNewPlatform(e.target.value as ChallengePlatform)}
            >
              {CHALLENGE_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {PLATFORM_LABELS[p]}
                </option>
              ))}
            </Select>
          </div>

          <Textarea
            label="Why try this problem?"
            required
            rows={3}
            maxLength={CHALLENGE_NOTE_MAX}
            placeholder="Share a short note on the key idea or why it helps the team."
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Problem URL (optional)"
              type="url"
              maxLength={CHALLENGE_URL_MAX}
              placeholder="https://codeforces.com/..."
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
            />
            <Input
              label="Difficulty (optional)"
              maxLength={CHALLENGE_DIFFICULTY_MAX}
              placeholder="e.g. 1600, Div. 2 C, Hard"
              value={newDifficulty}
              onChange={(e) => setNewDifficulty(e.target.value)}
            />
          </div>

          <details className="rounded-control border border-line-subtle bg-surface-2/60 p-3">
            <summary className="cursor-pointer text-xs font-medium text-content-secondary hover:text-content-primary">
              Optional problem statement &amp; samples (for Workspace)
            </summary>
            <div className="mt-3 space-y-3">
              <Textarea
                label="Problem description (optional)"
                rows={4}
                maxLength={CHALLENGE_DESCRIPTION_MAX}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
              />
              <Textarea
                label="Constraints (optional)"
                rows={2}
                maxLength={CHALLENGE_CONSTRAINTS_MAX}
                value={newConstraints}
                onChange={(e) => setNewConstraints(e.target.value)}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Textarea
                  label="Input specification (optional)"
                  rows={2}
                  maxLength={CHALLENGE_INPUT_SPEC_MAX}
                  value={newInputSpec}
                  onChange={(e) => setNewInputSpec(e.target.value)}
                />
                <Textarea
                  label="Output specification (optional)"
                  rows={2}
                  maxLength={CHALLENGE_OUTPUT_SPEC_MAX}
                  value={newOutputSpec}
                  onChange={(e) => setNewOutputSpec(e.target.value)}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Textarea
                  label="Sample input (optional)"
                  rows={3}
                  maxLength={CHALLENGE_SAMPLE_INPUT_MAX}
                  className="font-mono text-xs"
                  value={newSampleInput}
                  onChange={(e) => setNewSampleInput(e.target.value)}
                />
                <Textarea
                  label="Sample output (optional)"
                  rows={3}
                  maxLength={CHALLENGE_SAMPLE_OUTPUT_MAX}
                  className="font-mono text-xs"
                  value={newSampleOutput}
                  onChange={(e) => setNewSampleOutput(e.target.value)}
                />
              </div>
            </div>
          </details>

          {createError ? (
            <p role="alert" className="text-xs text-danger">
              {createError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Create challenge'}
            </Button>
          </div>
        </form>
      ) : null}

      {/* Main master-detail layout */}
      {loadingList && !hasLoadedList ? (
        <StatePanel
          kind="loading"
          title="Loading challenges"
          description="Fetching shared team challenges."
        />
      ) : listError ? (
        <StatePanel
          kind="error"
          title="Unable to load challenges"
          description={listError}
        />
      ) : challenges.length === 0 ? (
        <StatePanel
          kind="empty"
          title={
            statusFilter === 'active'
              ? 'No active challenges yet'
              : `No ${STATUS_LABELS[statusFilter].toLowerCase()} challenges`
          }
          description={
            statusFilter === 'active'
              ? 'Create a challenge to share a problem for teammates to try together.'
              : 'Challenges with this status will appear here.'
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* List column */}
          <div className="space-y-2 lg:col-span-5">
            {challenges.map((challenge) => {
              const selected = challenge.id === selectedId;
              return (
                <button
                  key={challenge.id}
                  type="button"
                  onClick={() => setSelectedId(challenge.id)}
                  className={`w-full rounded-panel border p-4 text-left transition-colors ${
                    selected
                      ? 'border-accent/50 bg-accent-subtle/60 shadow-panel'
                      : 'border-line-subtle bg-surface-1 hover:bg-surface-2'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 flex-1 break-words text-sm font-semibold text-content-primary">
                      {challenge.title}
                    </h3>
                    <StatusBadge
                      tone={STATUS_TONE[challenge.status]}
                      className="shrink-0"
                    >
                      {STATUS_LABELS[challenge.status]}
                    </StatusBadge>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-content-secondary">
                    <span className="rounded-control border border-line-subtle bg-surface-2 px-2 py-0.5 font-medium">
                      {PLATFORM_LABELS[challenge.platform]}
                    </span>
                    {challenge.difficulty ? (
                      <span className="rounded-control border border-line-subtle bg-surface-2 px-2 py-0.5 font-mono">
                        {challenge.difficulty}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detail column */}
          <div className="lg:col-span-7">
            {selectedChallenge ? (
              <section className="space-y-5 rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel">
                {detailMessage ? (
                  <div
                    role="status"
                    className="rounded-control border border-accent/30 bg-accent-subtle px-3 py-2 text-xs font-medium text-content-primary"
                  >
                    {detailMessage}
                  </div>
                ) : null}
                {detailError ? (
                  <div
                    role="alert"
                    className="rounded-control border border-danger/40 bg-danger-subtle px-3 py-2 text-xs text-danger"
                  >
                    {detailError}
                  </div>
                ) : null}

                {/* Header / Edit toggle */}
                {!editing ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge tone={STATUS_TONE[selectedChallenge.status]}>
                            {STATUS_LABELS[selectedChallenge.status]}
                          </StatusBadge>
                          <span className="rounded-control border border-line-subtle bg-surface-2 px-2 py-0.5 text-xs font-medium text-content-secondary">
                            {PLATFORM_LABELS[selectedChallenge.platform]}
                          </span>
                          {selectedChallenge.difficulty ? (
                            <span className="rounded-control border border-line-subtle bg-surface-2 px-2 py-0.5 font-mono text-xs text-content-secondary">
                              {selectedChallenge.difficulty}
                            </span>
                          ) : null}
                        </div>
                        <h2 className="break-words text-base font-semibold text-content-primary">
                          {selectedChallenge.title}
                        </h2>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {selectedChallenge.status !== 'deleting' ? (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => setWorkspaceOpen(true)}
                          >
                            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Open Workspace
                          </Button>
                        ) : null}
                        {canManageSelected ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setEditTitle(selectedChallenge.title);
                              setEditPlatform(selectedChallenge.platform);
                              setEditNote(selectedChallenge.note);
                              setEditUrl(selectedChallenge.url);
                              setEditDifficulty(selectedChallenge.difficulty);
                              setEditDescription(selectedChallenge.description);
                              setEditInputSpec(selectedChallenge.inputSpec);
                              setEditOutputSpec(selectedChallenge.outputSpec);
                              setEditConstraints(selectedChallenge.constraints);
                              setEditSampleInput(selectedChallenge.sampleInput);
                              setEditSampleOutput(selectedChallenge.sampleOutput);
                              setEditing(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-content-secondary">
                      {selectedChallenge.note}
                    </p>

                    {selectedChallenge.url ? (
                      <a
                        href={selectedChallenge.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full items-center gap-1.5 break-all text-xs font-medium text-accent hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          {extractProblemHostname(selectedChallenge.url) ??
                            selectedChallenge.url}
                        </span>
                      </a>
                    ) : null}

                    {selectedChallenge.outcome ? (
                      <div className="rounded-control border border-line-subtle bg-surface-2 p-3">
                        <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                          Outcome
                        </h3>
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-content-primary">
                          {selectedChallenge.outcome}
                        </p>
                      </div>
                    ) : null}

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-content-muted">
                      <span>Created: {formatDate(selectedChallenge.createdAtMs)}</span>
                      {selectedChallenge.endedAtMs ? (
                        <span>Ended: {formatDate(selectedChallenge.endedAtMs)}</span>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input
                        label="Title"
                        required
                        maxLength={CHALLENGE_TITLE_MAX}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                      />
                      <Select
                        label="Platform"
                        required
                        value={editPlatform}
                        onChange={(e) =>
                          setEditPlatform(e.target.value as ChallengePlatform)
                        }
                      >
                        {CHALLENGE_PLATFORMS.map((p) => (
                          <option key={p} value={p}>
                            {PLATFORM_LABELS[p]}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <Textarea
                      label="Note"
                      required
                      rows={3}
                      maxLength={CHALLENGE_NOTE_MAX}
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                    />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input
                        label="Problem URL (optional)"
                        type="url"
                        maxLength={CHALLENGE_URL_MAX}
                        value={editUrl}
                        onChange={(e) => setEditUrl(e.target.value)}
                      />
                      <Input
                        label="Difficulty (optional)"
                        maxLength={CHALLENGE_DIFFICULTY_MAX}
                        value={editDifficulty}
                        onChange={(e) => setEditDifficulty(e.target.value)}
                      />
                    </div>
                    <details className="rounded-control border border-line-subtle bg-surface-2/60 p-3">
                      <summary className="cursor-pointer text-xs font-medium text-content-secondary hover:text-content-primary">
                        Optional problem statement &amp; samples (for Workspace)
                      </summary>
                      <div className="mt-3 space-y-3">
                        <Textarea
                          label="Problem description (optional)"
                          rows={4}
                          maxLength={CHALLENGE_DESCRIPTION_MAX}
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                        />
                        <Textarea
                          label="Constraints (optional)"
                          rows={2}
                          maxLength={CHALLENGE_CONSTRAINTS_MAX}
                          value={editConstraints}
                          onChange={(e) => setEditConstraints(e.target.value)}
                        />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Textarea
                            label="Input specification (optional)"
                            rows={2}
                            maxLength={CHALLENGE_INPUT_SPEC_MAX}
                            value={editInputSpec}
                            onChange={(e) => setEditInputSpec(e.target.value)}
                          />
                          <Textarea
                            label="Output specification (optional)"
                            rows={2}
                            maxLength={CHALLENGE_OUTPUT_SPEC_MAX}
                            value={editOutputSpec}
                            onChange={(e) => setEditOutputSpec(e.target.value)}
                          />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Textarea
                            label="Sample input (optional)"
                            rows={3}
                            maxLength={CHALLENGE_SAMPLE_INPUT_MAX}
                            className="font-mono text-xs"
                            value={editSampleInput}
                            onChange={(e) => setEditSampleInput(e.target.value)}
                          />
                          <Textarea
                            label="Sample output (optional)"
                            rows={3}
                            maxLength={CHALLENGE_SAMPLE_OUTPUT_MAX}
                            className="font-mono text-xs"
                            value={editSampleOutput}
                            onChange={(e) => setEditSampleOutput(e.target.value)}
                          />
                        </div>
                      </div>
                    </details>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={savingEdit}
                        onClick={() => setEditing(false)}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        type="submit"
                        disabled={savingEdit}
                      >
                        {savingEdit ? 'Saving...' : 'Save changes'}
                      </Button>
                    </div>
                  </form>
                )}

                {/* Aggregate Counts & Your Participation (Option B privacy) */}
                <div className="space-y-3 border-t border-line-subtle pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                      Team participation (counts only)
                    </h3>
                    {ownStatus ? (
                      <span className="text-xs text-content-secondary">
                        You:{' '}
                        <span className="font-medium text-content-primary">
                          {PARTICIPANT_LABELS[ownStatus]}
                        </span>
                      </span>
                    ) : null}
                  </div>

                  <dl className="grid grid-cols-3 divide-x divide-line-subtle overflow-hidden rounded-control border border-line-subtle/70 bg-surface-2 text-center">
                    <div className="px-2 py-2.5">
                      <dt className="text-xs text-content-muted">Interested</dt>
                      <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-content-primary">
                        {loadingDetail ? '…' : (counts?.interestedCount ?? 0)}
                      </dd>
                    </div>
                    <div className="px-2 py-2.5">
                      <dt className="text-xs text-content-muted">Trying</dt>
                      <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-content-primary">
                        {loadingDetail ? '…' : (counts?.tryingCount ?? 0)}
                      </dd>
                    </div>
                    <div className="px-2 py-2.5">
                      <dt className="text-xs text-content-muted">Solved</dt>
                      <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-accent">
                        {loadingDetail ? '…' : (counts?.solvedCount ?? 0)}
                      </dd>
                    </div>
                  </dl>

                  {selectedChallenge.status === 'active' ? (
                    ownStatus === null ? (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={participating || loadingDetail}
                        onClick={() => void handleJoin()}
                      >
                        {participating ? 'Joining...' : 'Join Challenge'}
                      </Button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Update your participation status">
                        {CHALLENGE_PARTICIPANT_STATUSES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={participating || ownStatus === st}
                            onClick={() => void handleStatusChange(st)}
                            className={`inline-flex h-8 items-center rounded-control border px-3 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                              ownStatus === st
                                ? 'border-accent/50 bg-accent-subtle text-content-primary'
                                : 'border-line-subtle bg-surface-2 text-content-secondary hover:bg-surface-3 hover:text-content-primary disabled:opacity-60'
                            }`}
                          >
                            {PARTICIPANT_LABELS[st]}
                          </button>
                        ))}
                      </div>
                    )
                  ) : (
                    <p className="text-xs text-content-muted">
                      Participation is frozen because this challenge is{' '}
                      {STATUS_LABELS[selectedChallenge.status].toLowerCase()}.
                    </p>
                  )}
                </div>

                {/* Lifecycle controls (creator/Admin while active) */}
                {canManageSelected && !editing ? (
                  <div className="space-y-3 border-t border-line-subtle pt-4">
                    <Textarea
                      label="Outcome / takeaway (optional)"
                      rows={2}
                      maxLength={CHALLENGE_OUTCOME_MAX}
                      placeholder="Summarize the key idea when completing or closing."
                      value={outcomeInput}
                      onChange={(e) => setOutcomeInput(e.target.value)}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={endingStatus}
                        onClick={() => void handleEndChallenge('completed')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {endingStatus ? 'Updating...' : 'Complete'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={endingStatus}
                        onClick={() => void handleEndChallenge('closed')}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Close
                      </Button>
                    </div>
                  </div>
                ) : null}

                {/* Admin deletion (inline two-step confirmation) */}
                {isAdmin ? (
                  <div className="space-y-2.5 border-t border-line-subtle pt-4">
                    {!confirmDelete ? (
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={deleting}
                        onClick={() => setConfirmDelete(true)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {selectedChallenge.status === 'deleting'
                          ? 'Resume Deletion'
                          : 'Delete Challenge'}
                      </Button>
                    ) : (
                      <div className="space-y-2.5 rounded-control border border-danger/40 bg-danger-subtle p-3">
                        <p className="text-xs text-danger">
                          This permanently deletes this team challenge and all
                          associated participation records. This cannot be undone.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={deleting}
                            onClick={() => void handleDelete()}
                          >
                            {deleting
                              ? 'Deleting...'
                              : selectedChallenge.status === 'deleting'
                                ? 'Confirm Resume Deletion'
                                : 'Confirm Permanent Delete'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={deleting}
                            onClick={() => setConfirmDelete(false)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </section>
            ) : (
              <StatePanel
                kind="empty"
                title="Select a challenge"
                description="Choose a challenge from the list to view details and update your status."
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
