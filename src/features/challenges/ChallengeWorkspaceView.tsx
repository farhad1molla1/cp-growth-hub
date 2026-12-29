import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  Lock,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Textarea } from '../../components/ui/Textarea';
import { getFirebaseClient } from '../../lib/firebase/client';
import { useAuth } from '../auth/AuthContext';
import { extractProblemHostname } from '../practice/practiceHelpers';
import {
  deleteOwnSolution,
  getOwnSolution,
  getSharedSolution,
  listSharedSolutions,
  saveOwnSolution,
  setOwnSolutionVisibility,
} from './challengeService';
import {
  SOLUTION_CODE_MAX,
  SOLUTION_LANGUAGES,
  SOLUTION_NOTE_MAX,
  isValidSolutionCode,
  isValidSolutionNote,
  type ChallengePlatform,
  type ChallengeRecord,
  type ChallengeSolutionRecord,
  type SolutionLanguage,
} from './challengeValidation';
import { CodeEditor } from './CodeEditor';

type MobilePanel = 'problem' | 'solution' | 'shared';

const PLATFORM_LABELS: Record<ChallengePlatform, string> = {
  codeforces: 'Codeforces',
  leetcode: 'LeetCode',
  cses: 'CSES',
  atcoder: 'AtCoder',
  codechef: 'CodeChef',
  other: 'Other',
};

const LANGUAGE_LABELS: Record<SolutionLanguage, string> = {
  cpp: 'C++',
  python: 'Python',
  java: 'Java',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  c: 'C',
  rust: 'Rust',
  go: 'Go',
  other: 'Other',
};

export interface ChallengeWorkspaceViewProps {
  challenge: ChallengeRecord;
  onBack: () => void;
}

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

function deriveAuthorLabel(email: string | null | undefined): string {
  const raw = email?.split('@')[0]?.trim() ?? '';
  if (raw.length >= 1) return raw.slice(0, 80);
  return 'Team member';
}

export function ChallengeWorkspaceView({
  challenge,
  onBack,
}: ChallengeWorkspaceViewProps) {
  const { access } = useAuth();
  const teamId = access.state === 'active-member' ? access.teamId : null;
  const uid = access.state === 'active-member' ? access.uid : null;
  const authorLabel =
    access.state === 'active-member'
      ? deriveAuthorLabel(access.email)
      : 'Team member';

  const [mobilePanel, setMobilePanel] = useState<MobilePanel>('problem');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Own solution state
  const [ownSolution, setOwnSolution] = useState<ChallengeSolutionRecord | null>(null);
  const [language, setLanguage] = useState<SolutionLanguage>('cpp');
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingVisibility, setTogglingVisibility] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  // Shared solutions state
  const [sharedList, setSharedList] = useState<ChallengeSolutionRecord[]>([]);
  const [selectedShared, setSelectedShared] =
    useState<ChallengeSolutionRecord | null>(null);
  const [loadingSharedDoc, setLoadingSharedDoc] = useState(false);

  // Copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const reqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const canWrite = challenge.status !== 'deleting';

  const loadWorkspaceData = useCallback(async () => {
    if (!teamId || !uid) return;
    const reqId = ++reqRef.current;
    setLoading(true);
    setError(null);
    try {
      const db = getFirebaseClient().db;
      const [mine, shared] = await Promise.all([
        getOwnSolution(db, teamId, challenge.id, uid),
        listSharedSolutions(db, teamId, challenge.id),
      ]);
      if (!mountedRef.current || reqId !== reqRef.current) return;
      setOwnSolution(mine);
      setLanguage(mine?.language ?? 'cpp');
      setCode(mine?.code ?? '');
      setNote(mine?.note ?? '');
      setDirty(false);
      setSharedList(shared);
      setSelectedShared((curr) => {
        if (!curr) return null;
        return shared.find((s) => s.uid === curr.uid) ?? null;
      });
    } catch (err) {
      if (!mountedRef.current || reqId !== reqRef.current) return;
      setOwnSolution(null);
      setSharedList([]);
      setSelectedShared(null);
      setError(formatError(err, 'Unable to load workspace solutions.'));
    } finally {
      if (mountedRef.current && reqId === reqRef.current) {
        setLoading(false);
      }
    }
  }, [teamId, uid, challenge.id]);

  // Clear all state on challenge or account switch to prevent stale leaks.
  useEffect(() => {
    setOwnSolution(null);
    setLanguage('cpp');
    setCode('');
    setNote('');
    setDirty(false);
    setSharedList([]);
    setSelectedShared(null);
    setConfirmDelete(false);
    setConfirmLeave(false);
    setMessage(null);
    setError(null);
    if (teamId && uid) {
      void loadWorkspaceData();
    }
  }, [teamId, uid, challenge.id, loadWorkspaceData]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        if (mountedRef.current) {
          setCopiedKey((curr) => (curr === key ? null : curr));
        }
      }, 1500);
    } catch {
      setError('Unable to copy to clipboard in this browser.');
    }
  };

  const handleBack = () => {
    if (dirty && !confirmLeave) {
      setConfirmLeave(true);
      return;
    }
    onBack();
  };

  const handleSave = async () => {
    if (!teamId || !uid || saving || !canWrite) return;
    setError(null);
    setMessage(null);

    if (!isValidSolutionCode(code)) {
      setError(`Code must be 1–${SOLUTION_CODE_MAX} characters and cannot be blank.`);
      return;
    }
    if (!isValidSolutionNote(note)) {
      setError(`Learning note must be ${SOLUTION_NOTE_MAX} characters or fewer.`);
      return;
    }

    setSaving(true);
    try {
      const db = getFirebaseClient().db;
      const saved = await saveOwnSolution(db, teamId, challenge.id, uid, {
        authorDisplayName: authorLabel,
        language,
        code,
        note,
      });
      if (!mountedRef.current) return;
      setOwnSolution(saved);
      setDirty(false);
      setMessage(
        saved.visibility === 'shared'
          ? 'Solution updated.'
          : 'Solution saved privately.',
      );
      if (saved.visibility === 'shared') {
        const refreshed = await listSharedSolutions(db, teamId, challenge.id);
        if (mountedRef.current) setSharedList(refreshed);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(formatError(err, 'Unable to save solution.'));
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const handleToggleVisibility = async (next: 'private' | 'shared') => {
    if (!teamId || !uid || !ownSolution || togglingVisibility || !canWrite) return;
    setError(null);
    setMessage(null);
    setTogglingVisibility(true);
    try {
      const db = getFirebaseClient().db;
      await setOwnSolutionVisibility(db, teamId, challenge.id, uid, next);
      if (!mountedRef.current) return;
      setOwnSolution((curr) => (curr ? { ...curr, visibility: next } : curr));
      const refreshed = await listSharedSolutions(db, teamId, challenge.id);
      if (!mountedRef.current) return;
      setSharedList(refreshed);
      if (next === 'private' && selectedShared?.uid === uid) {
        setSelectedShared(null);
      }
      setMessage(
        next === 'shared'
          ? 'Solution shared with your team.'
          : 'Solution is now private.',
      );
    } catch (err) {
      if (!mountedRef.current) return;
      setError(formatError(err, 'Unable to update solution visibility.'));
    } finally {
      if (mountedRef.current) setTogglingVisibility(false);
    }
  };

  const handleDeleteOwn = async () => {
    if (!teamId || !uid || !ownSolution || deleting || !canWrite) return;
    setError(null);
    setMessage(null);
    setDeleting(true);
    try {
      const db = getFirebaseClient().db;
      await deleteOwnSolution(db, teamId, challenge.id, uid);
      if (!mountedRef.current) return;
      setOwnSolution(null);
      setCode('');
      setNote('');
      setDirty(false);
      setConfirmDelete(false);
      const refreshed = await listSharedSolutions(db, teamId, challenge.id);
      if (mountedRef.current) {
        setSharedList(refreshed);
        if (selectedShared?.uid === uid) setSelectedShared(null);
      }
      setMessage('Solution deleted.');
    } catch (err) {
      if (!mountedRef.current) return;
      setError(formatError(err, 'Unable to delete solution.'));
    } finally {
      if (mountedRef.current) setDeleting(false);
    }
  };

  const handleSelectShared = async (entry: ChallengeSolutionRecord) => {
    if (!teamId) return;
    setMobilePanel('solution');
    setError(null);
    if (entry.uid === uid) {
      setSelectedShared(null);
      return;
    }
    setLoadingSharedDoc(true);
    try {
      const db = getFirebaseClient().db;
      const fresh = await getSharedSolution(db, teamId, challenge.id, entry.uid);
      if (!mountedRef.current) return;
      if (!fresh) {
        setSelectedShared(null);
        setError('This solution is no longer shared.');
        const refreshed = await listSharedSolutions(db, teamId, challenge.id);
        if (mountedRef.current) setSharedList(refreshed);
        return;
      }
      setSelectedShared(fresh);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(formatError(err, 'Unable to load shared solution.'));
    } finally {
      if (mountedRef.current) setLoadingSharedDoc(false);
    }
  };

  if (!teamId || !uid) {
    return (
      <StatePanel
        kind="denied"
        title="Active membership required"
        description="Sign in with a verified, active team member account to open the workspace."
      />
    );
  }

  const hasProblemDetails = Boolean(
    challenge.description ||
      challenge.constraints ||
      challenge.inputSpec ||
      challenge.outputSpec ||
      challenge.sampleInput ||
      challenge.sampleOutput,
  );

  const isViewingTeammate =
    selectedShared !== null && selectedShared.uid !== uid;

  return (
    <div className="space-y-4">
      {/* Top workspace bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleBack}
            className="shrink-0 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Challenges
          </Button>
          <h2 className="w-full min-w-0 truncate text-base font-semibold text-content-primary sm:w-auto">
            {challenge.title}
          </h2>
        </div>

        {/* Mobile panel switcher */}
        <div
          className="flex gap-1 rounded-control border border-line-subtle bg-surface-1 p-1 lg:hidden"
          role="group"
          aria-label="Workspace panels"
        >
          {(
            [
              ['problem', 'Problem'],
              ['solution', 'Solution'],
              ['shared', 'Shared'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMobilePanel(id)}
              aria-pressed={mobilePanel === id}
              className={`min-h-[34px] flex-1 rounded-control px-2.5 text-xs font-medium transition-colors ${
                mobilePanel === id
                  ? 'bg-accent-subtle text-content-primary ring-1 ring-inset ring-accent/30'
                  : 'text-content-secondary hover:bg-surface-2 hover:text-content-primary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {confirmLeave ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-warning/40 bg-warning-subtle px-3.5 py-2.5 text-xs text-content-primary">
          <span>You have unsaved edits to your solution. Leave anyway?</span>
          <div className="flex items-center gap-2">
            <Button variant="danger" size="sm" onClick={onBack}>
              Leave without saving
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmLeave(false)}
            >
              Keep editing
            </Button>
          </div>
        </div>
      ) : null}

      {message ? (
        <div
          role="status"
          className="rounded-control border border-accent/30 bg-accent-subtle px-3.5 py-2 text-xs font-medium text-content-primary"
        >
          {message}
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          className="rounded-control border border-danger/40 bg-danger-subtle px-3.5 py-2 text-xs text-danger"
        >
          {error}
        </div>
      ) : null}

      {/* Three-panel responsive grid: 35% / 42% / 23% on xl, 2+1 on lg, switcher on <lg */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] xl:grid-cols-[minmax(0,35fr)_minmax(0,42fr)_minmax(240px,23fr)]">
        {/* PANEL 1 — PROBLEM */}
        <section
          className={`min-w-0 space-y-4 rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel xl:max-h-[calc(100vh-14.5rem)] xl:overflow-y-auto ${
            mobilePanel === 'problem' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="space-y-2 border-b border-line-subtle pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-control border border-line-subtle bg-surface-2 px-2 py-0.5 text-xs font-medium text-content-secondary">
                {PLATFORM_LABELS[challenge.platform]}
              </span>
              {challenge.difficulty ? (
                <span className="rounded-control border border-line-subtle bg-surface-2 px-2 py-0.5 font-mono text-xs text-content-secondary">
                  {challenge.difficulty}
                </span>
              ) : null}
            </div>
            <h3 className="break-words text-base font-semibold text-content-primary">
              {challenge.title}
            </h3>
            {challenge.url ? (
              <a
                href={challenge.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-accent hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {extractProblemHostname(challenge.url) ?? challenge.url}
                </span>
              </a>
            ) : null}
          </div>

          {!hasProblemDetails ? (
            <div className="rounded-control border border-line-subtle bg-surface-2 p-3 text-xs text-content-secondary">
              <p className="font-medium text-content-primary">
                No structured problem statement added yet.
              </p>
              <p className="mt-1">
                The creator or an Admin can edit this challenge to add a
                description, constraints, I/O specifications, and sample cases.
              </p>
            </div>
          ) : (
            <div className="space-y-4 text-sm">
              {challenge.description ? (
                <div>
                  <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                    Description
                  </h4>
                  <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed text-content-primary">
                    {challenge.description}
                  </p>
                </div>
              ) : null}

              {challenge.constraints ? (
                <div>
                  <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                    Constraints
                  </h4>
                  <p className="mt-1 whitespace-pre-wrap break-words font-mono text-xs text-content-primary">
                    {challenge.constraints}
                  </p>
                </div>
              ) : null}

              {challenge.inputSpec ? (
                <div>
                  <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                    Input
                  </h4>
                  <p className="mt-1 whitespace-pre-wrap break-words text-content-secondary">
                    {challenge.inputSpec}
                  </p>
                </div>
              ) : null}

              {challenge.outputSpec ? (
                <div>
                  <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                    Output
                  </h4>
                  <p className="mt-1 whitespace-pre-wrap break-words text-content-secondary">
                    {challenge.outputSpec}
                  </p>
                </div>
              ) : null}

              {challenge.sampleInput ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                      Sample Input
                    </h4>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void copyText('sampleIn', challenge.sampleInput)}
                    >
                      {copiedKey === 'sampleIn' ? (
                        <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {copiedKey === 'sampleIn' ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                  <pre className="overflow-x-auto rounded-control border border-line-subtle bg-surface-2 p-2.5 font-mono text-xs text-content-primary">
                    {challenge.sampleInput}
                  </pre>
                </div>
              ) : null}

              {challenge.sampleOutput ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                      Sample Output
                    </h4>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void copyText('sampleOut', challenge.sampleOutput)}
                    >
                      {copiedKey === 'sampleOut' ? (
                        <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {copiedKey === 'sampleOut' ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                  <pre className="overflow-x-auto rounded-control border border-line-subtle bg-surface-2 p-2.5 font-mono text-xs text-content-primary">
                    {challenge.sampleOutput}
                  </pre>
                </div>
              ) : null}
            </div>
          )}

          {challenge.note ? (
            <div className="border-t border-line-subtle pt-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                Challenge Note
              </h4>
              <p className="mt-1 whitespace-pre-wrap break-words text-xs text-content-secondary">
                {challenge.note}
              </p>
            </div>
          ) : null}
        </section>

        {/* PANEL 2 — SOLUTION EDITOR */}
        <section
          className={`min-w-0 space-y-4 rounded-panel border border-line-subtle bg-surface-1 p-5 shadow-panel xl:max-h-[calc(100vh-14.5rem)] xl:overflow-y-auto ${
            mobilePanel === 'solution' ? 'block' : 'hidden lg:block'
          }`}
        >
          {loading || loadingSharedDoc ? (
            <StatePanel
              kind="loading"
              title="Loading solution"
              description="Fetching solution data."
            />
          ) : isViewingTeammate ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileCode2 className="h-4 w-4 text-accent" aria-hidden="true" />
                    <h3 className="truncate text-sm font-semibold text-content-primary">
                      {selectedShared.authorDisplayName}
                    </h3>
                    <StatusBadge tone="accent">Shared</StatusBadge>
                    <span className="rounded-control border border-line-subtle bg-surface-2 px-2 py-0.5 font-mono text-xs text-content-secondary">
                      {LANGUAGE_LABELS[selectedShared.language]}
                    </span>
                  </div>
                  <p className="text-xs text-content-muted">
                    Read-only view of a teammate&apos;s shared solution.
                  </p>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSelectedShared(null)}
                >
                  Back to My Solution
                </Button>
              </div>

              <div className="flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void copyText('sharedCode', selectedShared.code)}
                >
                  {copiedKey === 'sharedCode' ? (
                    <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedKey === 'sharedCode' ? 'Copied' : 'Copy code'}
                </Button>
              </div>

              <CodeEditor
                value={selectedShared.code}
                language={selectedShared.language}
                readOnly
                ariaLabel={`${selectedShared.authorDisplayName}'s shared code`}
              />

              {selectedShared.note ? (
                <div className="rounded-control border border-line-subtle bg-surface-2 p-3">
                  <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted">
                    Learning Note
                  </h4>
                  <p className="mt-1 whitespace-pre-wrap break-words text-xs text-content-primary">
                    {selectedShared.note}
                  </p>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <FileCode2 className="h-4 w-4 text-accent" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-content-primary">
                    Your Solution
                  </h3>
                  {ownSolution ? (
                    <StatusBadge
                      tone={ownSolution.visibility === 'shared' ? 'accent' : 'neutral'}
                    >
                      {ownSolution.visibility === 'shared' ? 'Shared' : 'Private'}
                    </StatusBadge>
                  ) : (
                    <StatusBadge tone="neutral">Private draft</StatusBadge>
                  )}
                  {dirty ? (
                    <span className="text-[11px] font-medium text-warning">
                      Unsaved changes
                    </span>
                  ) : null}
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!code}
                  onClick={() => void copyText('ownCode', code)}
                >
                  {copiedKey === 'ownCode' ? (
                    <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedKey === 'ownCode' ? 'Copied' : 'Copy code'}
                </Button>
              </div>

              <div className="max-w-[220px]">
                <Select
                  label="Language"
                  value={language}
                  disabled={!canWrite}
                  onChange={(e) => {
                    setLanguage(e.target.value as SolutionLanguage);
                    setDirty(true);
                  }}
                >
                  {SOLUTION_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {LANGUAGE_LABELS[lang]}
                    </option>
                  ))}
                </Select>
              </div>

              <CodeEditor
                value={code}
                language={language}
                readOnly={!canWrite}
                onChange={(next) => {
                  setCode(next);
                  setDirty(true);
                }}
              />

              <Textarea
                label="Explanation / learning note (optional)"
                rows={3}
                maxLength={SOLUTION_NOTE_MAX}
                disabled={!canWrite}
                placeholder="Notes on your approach, complexity, or edge cases."
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setDirty(true);
                }}
              />

              {canWrite ? (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={saving}
                      onClick={() => void handleSave()}
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      {saving
                        ? 'Saving...'
                        : ownSolution?.visibility === 'shared'
                          ? 'Save Changes'
                          : 'Save Private'}
                    </Button>

                    {ownSolution ? (
                      ownSolution.visibility === 'private' ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={togglingVisibility || dirty}
                          onClick={() => void handleToggleVisibility('shared')}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          {togglingVisibility ? 'Sharing...' : 'Share with Team'}
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={togglingVisibility}
                          onClick={() => void handleToggleVisibility('private')}
                        >
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          {togglingVisibility ? 'Updating...' : 'Make Private'}
                        </Button>
                      )
                    ) : null}

                    {ownSolution && !confirmDelete ? (
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={deleting}
                        onClick={() => setConfirmDelete(true)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete Solution
                      </Button>
                    ) : null}
                  </div>

                  {confirmDelete ? (
                    <div className="space-y-2 rounded-control border border-danger/40 bg-danger-subtle p-3">
                      <p className="text-xs text-danger">
                        Delete your saved solution for this challenge? This
                        cannot be undone.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={deleting}
                          onClick={() => void handleDeleteOwn()}
                        >
                          {deleting ? 'Deleting...' : 'Confirm Delete'}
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
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-content-muted">
                  Solution editing is disabled while this challenge is deleting.
                </p>
              )}
            </div>
          )}
        </section>

        {/* PANEL 3 — SUBMITTED SOLUTIONS */}
        <section
          className={`min-w-0 space-y-3 rounded-panel border border-line-subtle bg-surface-1 p-4 shadow-panel lg:col-span-2 xl:col-span-1 xl:max-h-[calc(100vh-14.5rem)] xl:overflow-y-auto ${
            mobilePanel === 'shared' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-line-subtle pb-3">
            <div className="flex min-w-0 items-center gap-2">
              <Users className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <h3 className="truncate text-sm font-semibold text-content-primary">
                Submitted Solutions
              </h3>
            </div>
            <span className="font-mono text-xs tabular-nums text-content-muted">
              {sharedList.length}
            </span>
          </div>

          {ownSolution?.visibility === 'private' ? (
            <button
              type="button"
              onClick={() => {
                setSelectedShared(null);
                setMobilePanel('solution');
              }}
              className="flex w-full items-center justify-between gap-2 rounded-control border border-line-subtle bg-surface-2 px-3 py-2 text-left text-xs transition-colors hover:bg-surface-3"
            >
              <span className="flex min-w-0 items-center gap-1.5 font-medium text-content-primary">
                <Lock className="h-3.5 w-3.5 shrink-0 text-content-muted" aria-hidden="true" />
                <span className="truncate">You (Private)</span>
              </span>
              <span className="shrink-0 font-mono text-[11px] text-content-muted">
                {LANGUAGE_LABELS[ownSolution.language]}
              </span>
            </button>
          ) : null}

          {sharedList.length === 0 ? (
            <p className="py-4 text-center text-xs text-content-muted">
              No solutions shared with the team yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {sharedList.map((entry) => {
                const active =
                  selectedShared?.uid === entry.uid ||
                  (selectedShared === null && entry.uid === uid);
                return (
                  <li key={entry.uid}>
                    <button
                      type="button"
                      onClick={() => void handleSelectShared(entry)}
                      className={`w-full rounded-control border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-accent/50 bg-accent-subtle'
                          : 'border-line-subtle bg-surface-2 hover:bg-surface-3'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-xs font-semibold text-content-primary">
                          {entry.uid === uid
                            ? `${entry.authorDisplayName} (You)`
                            : entry.authorDisplayName}
                        </span>
                        <StatusBadge tone="accent">Shared</StatusBadge>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-content-muted">
                        {LANGUAGE_LABELS[entry.language]}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
