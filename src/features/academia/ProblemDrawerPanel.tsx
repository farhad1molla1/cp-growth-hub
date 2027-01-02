import {
  ArrowLeft,
  BookmarkPlus,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  ExternalLink,
  Eye,
  EyeOff,
  Lightbulb,
  Lock,
  NotebookPen,
  Swords,
} from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Textarea } from '../../components/ui/Textarea';
import { CodeEditor } from '../challenges/CodeEditor';
import {
  SOLUTION_LANGUAGES,
  type SolutionLanguage,
} from '../challenges/challengeValidation';
import { extractProblemHostname } from '../practice/practiceHelpers';
import type {
  AcademiaProblemStateRecord,
  CurriculumTopicRecord,
  ProblemBankItemRecord,
  RevisionItemRecord,
} from './academiaService';
import {
  ASSISTANCE_TYPE_LABELS,
  DIFFICULTY_BAND_LABELS,
  MISTAKE_CATEGORY_LABELS,
  PROBLEM_STATUS_LABELS,
  PURPOSE_ROLE_LABELS,
  allowedAssistanceTypesForStatus,
  formatTargetMinutes,
  formatUtcDate,
  getAcademiaErrorMessage,
  parseDateInputToUtcMs,
  type PrerequisiteReadiness,
} from './academiaUiHelpers';
import {
  ACADEMIA_PROBLEM_STATUSES,
  MISTAKE_CATEGORIES,
  PROBLEM_MISTAKE_CATEGORIES_MAX,
  type AcademiaProblemStatus,
  type AssistanceType,
  type MistakeCategory,
} from './academiaValidation';

export interface ProblemDrawerPanelProps {
  problem: ProblemBankItemRecord;
  state: AcademiaProblemStateRecord | undefined;
  relatedTopics?: readonly CurriculumTopicRecord[];
  prerequisiteReadiness?: PrerequisiteReadiness | null;
  activeRevision?: RevisionItemRecord | null;
  mistakeCount?: number;
  backLabel?: string;
  onBack: () => void;
  onSaveState: (input: {
    status: AcademiaProblemStatus;
    assistanceType: AssistanceType;
    needsUpsolve: boolean;
    firstAttemptAtMs: number | null;
    solvingTimeMinutes: number | null;
    wrongSubmissions: number | null;
    mistakeCategories: MistakeCategory[];
    explanation: string;
    upsolveCode: string;
    upsolveLanguage: SolutionLanguage;
  }) => Promise<void>;
  onAddToRevision: (topicId: string, problemId: string) => Promise<void>;
  onOpenReview?: (problemId: string) => void;
  onOpenTopic?: (topicId: string) => void;
  onLogMistake?: (topicId: string, problemId: string) => void;
  onOpenIndividualPractice: () => void;
}

function renderInlineCode(text: string): ReactNode[] {
  return text.split(/(`[^`\n]+`)/g).map((part, idx) => {
    if (part.length >= 2 && part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.875em] text-content-primary"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export function ProblemDrawerPanel({
  problem,
  state,
  relatedTopics = [],
  prerequisiteReadiness = null,
  activeRevision = null,
  mistakeCount = 0,
  backLabel = 'Back to Problem Bank',
  onBack,
  onSaveState,
  onAddToRevision,
  onOpenReview,
  onOpenTopic,
  onLogMistake,
  onOpenIndividualPractice,
}: ProblemDrawerPanelProps) {
  const [status, setStatus] = useState<AcademiaProblemStatus>(
    state?.status ?? 'not_started',
  );
  const [assistanceType, setAssistanceType] = useState<AssistanceType>(
    state?.assistanceType ?? 'none',
  );
  const [needsUpsolve, setNeedsUpsolve] = useState(state?.needsUpsolve ?? false);
  const [firstAttemptDate, setFirstAttemptDate] = useState(
    state?.firstAttemptAt ? formatUtcDate(state.firstAttemptAt) : '',
  );
  const [solvingTimeMinutes, setSolvingTimeMinutes] = useState(
    state?.solvingTimeMinutes !== null && state?.solvingTimeMinutes !== undefined
      ? String(state.solvingTimeMinutes)
      : '',
  );
  const [wrongSubmissions, setWrongSubmissions] = useState(
    state?.wrongSubmissions !== null && state?.wrongSubmissions !== undefined
      ? String(state.wrongSubmissions)
      : '',
  );
  const [mistakeCategories, setMistakeCategories] = useState<MistakeCategory[]>(
    state?.mistakeCategories ?? [],
  );
  const [explanation, setExplanation] = useState(state?.explanation ?? '');
  const [upsolveCode, setUpsolveCode] = useState(state?.upsolveCode ?? '');
  const [upsolveLanguage, setUpsolveLanguage] = useState<SolutionLanguage>(
    state?.upsolveLanguage ?? 'cpp',
  );
  const [saving, setSaving] = useState(false);
  const [addingRevision, setAddingRevision] = useState(false);
  const [editorExpanded, setEditorExpanded] = useState(Boolean(state?.upsolveCode));
  const [revealedHints, setRevealedHints] = useState<Record<number, boolean>>({});
  const [editorialRevealed, setEditorialRevealed] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  const allowedAssistance = allowedAssistanceTypesForStatus(status);
  const hostname = extractProblemHostname(problem.url);
  const targetTimeLabel = formatTargetMinutes(problem.targetMinutes);
  const hints = problem.hints ?? [];
  const revealedHintCount = hints.filter((_, i) => Boolean(revealedHints[i])).length;
  const hasAnyGuidance =
    Boolean(problem.beforeYouSolve) ||
    hints.length > 0 ||
    Boolean(problem.editorialSummary);

  const toggleHint = (index: number) => {
    setRevealedHints((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const handleStatusChange = (nextStatus: AcademiaProblemStatus) => {
    setStatus(nextStatus);
    const valid = allowedAssistanceTypesForStatus(nextStatus);
    if (!valid.includes(assistanceType)) {
      setAssistanceType(valid[0]!);
    }
  };

  const toggleMistakeCategory = (cat: MistakeCategory) => {
    setMistakeCategories((prev) => {
      if (prev.includes(cat)) {
        return prev.filter((c) => c !== cat);
      }
      if (prev.length >= PROBLEM_MISTAKE_CATEGORIES_MAX) {
        return prev;
      }
      return [...prev, cat];
    });
  };

  const handleSave = async () => {
    setFeedback(null);
    const firstAttemptAtMs = firstAttemptDate.trim()
      ? parseDateInputToUtcMs(firstAttemptDate)
      : null;
    if (firstAttemptDate.trim() && firstAttemptAtMs === null) {
      setFeedback({ kind: 'error', text: 'Enter a valid date (YYYY-MM-DD).' });
      return;
    }

    const parsedTime =
      solvingTimeMinutes.trim() === '' ? null : Number(solvingTimeMinutes);
    if (
      parsedTime !== null &&
      (!Number.isInteger(parsedTime) || parsedTime < 0)
    ) {
      setFeedback({
        kind: 'error',
        text: 'Solving time must be a non-negative whole number of minutes.',
      });
      return;
    }

    const parsedWa =
      wrongSubmissions.trim() === '' ? null : Number(wrongSubmissions);
    if (parsedWa !== null && (!Number.isInteger(parsedWa) || parsedWa < 0)) {
      setFeedback({
        kind: 'error',
        text: 'Wrong submissions must be a non-negative whole number.',
      });
      return;
    }

    setSaving(true);
    try {
      await onSaveState({
        status,
        assistanceType,
        needsUpsolve,
        firstAttemptAtMs,
        solvingTimeMinutes: parsedTime,
        wrongSubmissions: parsedWa,
        mistakeCategories,
        explanation,
        upsolveCode,
        upsolveLanguage,
      });
      setFeedback({ kind: 'success', text: 'Private problem state saved.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: getAcademiaErrorMessage(err, 'Unable to save problem state.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQueueRevision = async () => {
    const primaryTopicId = problem.topicIds[0];
    if (!primaryTopicId) return;
    setFeedback(null);
    setAddingRevision(true);
    try {
      await onAddToRevision(primaryTopicId, problem.id);
      setFeedback({
        kind: 'success',
        text: 'Added to your private revision queue.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: getAcademiaErrorMessage(err, 'Unable to add revision item.'),
      });
    } finally {
      setAddingRevision(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {backLabel}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenIndividualPractice}
          >
            <Swords className="h-3.5 w-3.5" aria-hidden="true" />
            Start Individual Practice
          </Button>
          {activeRevision ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onOpenReview?.(problem.id)}
              disabled={!onOpenReview}
            >
              <BookmarkPlus className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              In Revision · Due {formatUtcDate(activeRevision.dueAt)}
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={addingRevision}
              onClick={() => void handleQueueRevision()}
            >
              <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
              {addingRevision ? 'Adding...' : 'Add to Revision'}
            </Button>
          )}
          {onLogMistake ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onLogMistake(problem.topicIds[0] ?? '', problem.id)}
            >
              <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
              {mistakeCount > 0 ? `Log mistake (${mistakeCount})` : 'Log mistake'}
            </Button>
          ) : null}
        </div>
      </div>

      <section
        aria-label="Problem statement"
        className="space-y-4 rounded-card border border-line-strong/60 bg-transparent p-5 sm:p-6"
      >
        <div className="space-y-2 border-b border-line-subtle pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="accent">{problem.milestoneId}</StatusBadge>
            <StatusBadge tone="neutral">{problem.platform.toUpperCase()}</StatusBadge>
            <StatusBadge tone="info">
              {DIFFICULTY_BAND_LABELS[problem.difficultyBand]}
            </StatusBadge>
            {problem.externalId ? (
              <span className="font-mono text-xs text-content-muted">
                #{problem.externalId}
              </span>
            ) : null}
            {problem.purposeRole ? (
              <StatusBadge tone="accent">
                {PURPOSE_ROLE_LABELS[problem.purposeRole]}
              </StatusBadge>
            ) : null}
            {targetTimeLabel ? (
              <span className="inline-flex items-center gap-1 rounded-control border border-line-subtle bg-surface-2 px-2 py-0.5 text-xs text-content-secondary">
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{targetTimeLabel}</span>
              </span>
            ) : null}
            {prerequisiteReadiness ? (
              <StatusBadge tone={prerequisiteReadiness.tone}>
                {prerequisiteReadiness.label}
              </StatusBadge>
            ) : null}
          </div>
          <h2 className="text-xl font-semibold tracking-tight text-content-primary break-words">
            {problem.title}
          </h2>
          <p className="text-sm leading-relaxed text-content-secondary">
            {problem.learningGoal}
          </p>
          {relatedTopics.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-xs text-content-muted">Topics:</span>
              {relatedTopics.map((t) =>
                onOpenTopic ? (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onOpenTopic(t.id)}
                    className="inline-flex items-center gap-1 rounded-control border border-line-subtle bg-surface-2 px-2 py-0.5 text-xs font-medium text-content-secondary transition-colors hover:border-accent/50 hover:text-accent"
                  >
                    <BookOpen className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{t.title}</span>
                  </button>
                ) : (
                  <span
                    key={t.id}
                    className="inline-flex items-center gap-1 rounded-control border border-line-subtle bg-surface-2 px-2 py-0.5 text-xs text-content-secondary"
                  >
                    {t.title}
                  </span>
                ),
              )}
            </div>
          ) : null}
          {hostname ? (
            <a
              href={problem.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"
            >
              Open original statement on {hostname}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : null}
        </div>

        {problem.statement ? (
          <div className="max-w-[72ch] space-y-5 pt-1">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-accent">
                Statement
              </h3>
              <p className="mt-1.5 whitespace-pre-wrap text-[0.95rem] leading-7 text-content-primary">
                {problem.statement}
              </p>
            </div>
            {problem.inputSpec ? (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-accent">
                  Input
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-[0.95rem] leading-7 text-content-secondary">
                  {problem.inputSpec}
                </p>
              </div>
            ) : null}
            {problem.outputSpec ? (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-accent">
                  Output
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-[0.95rem] leading-7 text-content-secondary">
                  {problem.outputSpec}
                </p>
              </div>
            ) : null}
            {problem.constraints ? (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-accent">
                  Constraints
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap font-mono text-[0.875rem] leading-6 text-content-secondary">
                  {problem.constraints}
                </p>
              </div>
            ) : null}
            {problem.sampleInput || problem.sampleOutput ? (
              <div className="space-y-2 pt-1">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-accent">
                  Examples
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {problem.sampleInput ? (
                    <div className="overflow-hidden rounded-control border border-line-strong/50">
                      <div className="border-b border-line-subtle px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-content-muted">
                        Input
                      </div>
                      <pre className="overflow-x-auto bg-transparent p-3 font-mono text-xs leading-relaxed text-content-primary">
                        {problem.sampleInput}
                      </pre>
                    </div>
                  ) : null}
                  {problem.sampleOutput ? (
                    <div className="overflow-hidden rounded-control border border-line-strong/50">
                      <div className="border-b border-line-subtle px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-content-muted">
                        Output
                      </div>
                      <pre className="overflow-x-auto bg-transparent p-3 font-mono text-xs leading-relaxed text-content-primary">
                        {problem.sampleOutput}
                      </pre>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {hasAnyGuidance ? (
        <section
          aria-label="Problem learning guidance"
          className="space-y-4 rounded-card border border-line-subtle bg-surface-1 p-5 shadow-panel"
        >
          {problem.beforeYouSolve ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-accent" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-content-primary">
                  Before You Solve
                </h3>
              </div>
              <p className="max-w-[72ch] whitespace-pre-wrap text-sm leading-relaxed text-content-secondary">
                {renderInlineCode(problem.beforeYouSolve)}
              </p>
            </div>
          ) : null}

          {hints.length > 0 ? (
            <div
              className={
                problem.beforeYouSolve
                  ? 'space-y-2.5 border-t border-line-subtle pt-4'
                  : 'space-y-2.5'
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lightbulb className="h-4 w-4 text-warning" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-content-primary">
                    Progressive Hints
                  </h3>
                </div>
                <span className="text-xs text-content-muted">
                  {revealedHintCount} of {hints.length} revealed
                </span>
              </div>
              <div className="space-y-2">
                {hints.map((hint, idx) => {
                  const isRevealed = Boolean(revealedHints[idx]);
                  return (
                    <div
                      key={idx}
                      className="rounded-control border border-line-subtle bg-surface-2/60"
                    >
                      <button
                        type="button"
                        aria-expanded={isRevealed}
                        onClick={() => toggleHint(idx)}
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-content-primary transition-colors hover:bg-surface-2"
                      >
                        <span className="inline-flex items-center gap-2">
                          {isRevealed ? (
                            <EyeOff className="h-3.5 w-3.5 text-content-muted" aria-hidden="true" />
                          ) : (
                            <Eye className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                          )}
                          <span>
                            {isRevealed
                              ? `Hide Hint ${idx + 1}`
                              : `Reveal Hint ${idx + 1}`}
                          </span>
                        </span>
                        {isRevealed ? (
                          <ChevronUp className="h-3.5 w-3.5 text-content-muted" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-content-muted" aria-hidden="true" />
                        )}
                      </button>
                      {isRevealed ? (
                        <p className="border-t border-line-subtle px-3.5 py-3 whitespace-pre-wrap text-sm leading-relaxed text-content-secondary">
                          {renderInlineCode(hint)}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {problem.editorialSummary ? (
            <div
              className={
                problem.beforeYouSolve || hints.length > 0
                  ? 'space-y-2 border-t border-line-subtle pt-4'
                  : 'space-y-2'
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-info" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-content-primary">
                    Editorial Summary
                  </h3>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-expanded={editorialRevealed}
                  onClick={() => setEditorialRevealed((v) => !v)}
                >
                  {editorialRevealed ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {editorialRevealed ? 'Hide editorial summary' : 'Show editorial summary'}
                </Button>
              </div>
              {!editorialRevealed ? (
                <p className="text-xs text-content-muted">
                  Try solving independently for a while before opening the summary. If you use it, log your solve honestly in your private notes below.
                </p>
              ) : (
                <div className="rounded-control border border-line-subtle bg-surface-2/60 p-4">
                  <p className="max-w-[72ch] whitespace-pre-wrap text-sm leading-relaxed text-content-primary">
                    {renderInlineCode(problem.editorialSummary)}
                  </p>
                </div>
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="space-y-4 rounded-card border border-line-subtle bg-surface-1 p-5 shadow-panel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-accent" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-content-primary">
              Private Learning Log &amp; Upsolve Notes
            </h3>
          </div>
          <span className="text-xs text-content-muted">
            Owner-only — never shared with team or Admin
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Select
            id="academia-prob-status"
            label="Status"
            value={status}
            onChange={(e) =>
              handleStatusChange(e.target.value as AcademiaProblemStatus)
            }
          >
            {ACADEMIA_PROBLEM_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PROBLEM_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>

          <Select
            id="academia-prob-assistance"
            label="Assistance type"
            value={assistanceType}
            onChange={(e) =>
              setAssistanceType(e.target.value as AssistanceType)
            }
          >
            {allowedAssistance.map((a) => (
              <option key={a} value={a}>
                {ASSISTANCE_TYPE_LABELS[a]}
              </option>
            ))}
          </Select>

          <div className="flex items-end pb-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-content-primary">
              <input
                type="checkbox"
                checked={needsUpsolve}
                onChange={(e) => setNeedsUpsolve(e.target.checked)}
                className="h-4 w-4 rounded border-line-strong text-accent focus:ring-accent"
              />
              Needs upsolve
            </label>
          </div>

          <Input
            id="academia-prob-first-attempt"
            label="First attempt date (UTC, optional)"
            type="date"
            value={firstAttemptDate}
            onChange={(e) => setFirstAttemptDate(e.target.value)}
          />

          <Input
            id="academia-prob-time"
            label="Solving time (minutes, optional)"
            type="number"
            min={0}
            value={solvingTimeMinutes}
            onChange={(e) => setSolvingTimeMinutes(e.target.value)}
            placeholder="e.g. 25"
          />

          <Input
            id="academia-prob-wa"
            label="Wrong submissions (optional)"
            type="number"
            min={0}
            value={wrongSubmissions}
            onChange={(e) => setWrongSubmissions(e.target.value)}
            placeholder="e.g. 1"
          />
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-content-secondary">
            Mistake categories (optional, up to {PROBLEM_MISTAKE_CATEGORIES_MAX})
          </span>
          <div className="flex flex-wrap gap-1.5">
            {MISTAKE_CATEGORIES.map((cat) => {
              const selected = mistakeCategories.includes(cat);
              const disabled =
                !selected &&
                mistakeCategories.length >= PROBLEM_MISTAKE_CATEGORIES_MAX;
              return (
                <button
                  key={cat}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleMistakeCategory(cat)}
                  className={`rounded-control border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-40 ${
                    selected
                      ? 'border-accent/40 bg-accent-subtle text-accent'
                      : 'border-line-subtle bg-surface-2 text-content-secondary hover:text-content-primary'
                  }`}
                >
                  {MISTAKE_CATEGORY_LABELS[cat]}
                </button>
              );
            })}
          </div>
        </div>

        <Textarea
          id="academia-prob-explanation"
          label="Takeaway / explanation (optional, max 2000 chars)"
          rows={3}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder="Summarize the key idea or pitfall in your own words."
        />

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditorExpanded((v) => !v)}
              aria-expanded={editorExpanded}
            >
              {editorExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {editorExpanded ? 'Hide upsolve code editor' : 'Show upsolve code editor'}
            </Button>
            {editorExpanded ? (
              <Select
                label="Language"
                aria-label="Upsolve language"
                value={upsolveLanguage}
                onChange={(e) =>
                  setUpsolveLanguage(e.target.value as SolutionLanguage)
                }
                className="w-auto"
              >
                {SOLUTION_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </Select>
            ) : null}
          </div>
          {editorExpanded ? (
            <div className="overflow-hidden rounded-control border border-line-subtle">
              <CodeEditor
                value={upsolveCode}
                language={upsolveLanguage}
                onChange={setUpsolveCode}
                ariaLabel="Private upsolve code editor"
              />
            </div>
          ) : null}
        </div>

        {feedback ? (
          <p
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            className={`text-xs font-medium ${
              feedback.kind === 'error' ? 'text-danger' : 'text-success'
            }`}
          >
            {feedback.text}
          </p>
        ) : null}

        <div className="flex justify-end">
          <Button
            variant="primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? 'Saving...' : 'Save Private State'}
          </Button>
        </div>
      </section>
    </div>
  );
}
