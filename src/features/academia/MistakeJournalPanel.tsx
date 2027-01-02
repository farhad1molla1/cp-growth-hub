import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Textarea } from '../../components/ui/Textarea';
import type {
  CurriculumTopicRecord,
  MistakeLogInput,
  MistakeLogRecord,
  ProblemBankItemRecord,
} from './academiaService';
import {
  MISTAKE_CATEGORY_LABELS,
  formatUtcDate,
  getAcademiaErrorMessage,
} from './academiaUiHelpers';
import {
  MISTAKE_CATEGORIES,
  MISTAKE_SECONDARY_MAX,
  type MistakeCategory,
} from './academiaValidation';

export interface MistakeJournalPrefill {
  topicId: string;
  problemId: string;
}

export interface MistakeJournalPanelProps {
  mistakes: readonly MistakeLogRecord[];
  topics: readonly CurriculumTopicRecord[];
  problems: readonly ProblemBankItemRecord[];
  onCreate: (input: MistakeLogInput) => Promise<void>;
  onUpdate: (entryId: string, input: MistakeLogInput) => Promise<void>;
  onDelete: (entryId: string) => Promise<void>;
  onOpenTopic?: (topicId: string) => void;
  onOpenProblem?: (problemId: string) => void;
  prefill?: MistakeJournalPrefill | null;
  onPrefillConsumed?: () => void;
}

export function MistakeJournalPanel({
  mistakes,
  topics,
  problems,
  onCreate,
  onUpdate,
  onDelete,
  onOpenTopic,
  onOpenProblem,
  prefill,
  onPrefillConsumed,
}: MistakeJournalPanelProps) {
  const [filterCategory, setFilterCategory] = useState<'all' | MistakeCategory>(
    'all',
  );
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [topicId, setTopicId] = useState('');
  const [problemId, setProblemId] = useState('');
  const [primaryCategory, setPrimaryCategory] =
    useState<MistakeCategory>('edge_case');
  const [secondaryCategories, setSecondaryCategories] = useState<
    MistakeCategory[]
  >([]);
  const [summary, setSummary] = useState('');
  const [lesson, setLesson] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const topicTitles = new Map(topics.map((t) => [t.id, t.title]));
  const problemTitles = new Map(problems.map((p) => [p.id, p.title]));
  const formRef = useRef<HTMLFormElement | null>(null);
  const shouldScrollRef = useRef(false);

  useEffect(() => {
    if (!prefill) return;
    setEditingId(null);
    setTopicId(prefill.topicId);
    setProblemId(prefill.problemId);
    setPrimaryCategory('edge_case');
    setSecondaryCategories([]);
    setSummary('');
    setLesson('');
    setError(null);
    setFormOpen(true);
    shouldScrollRef.current = true;
    onPrefillConsumed?.();
  }, [prefill, onPrefillConsumed]);

  useEffect(() => {
    if (formOpen && shouldScrollRef.current) {
      shouldScrollRef.current = false;
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [formOpen]);

  const filtered =
    filterCategory === 'all'
      ? mistakes
      : mistakes.filter((m) => m.primaryCategory === filterCategory);

  const resetForm = () => {
    setEditingId(null);
    setTopicId('');
    setProblemId('');
    setPrimaryCategory('edge_case');
    setSecondaryCategories([]);
    setSummary('');
    setLesson('');
    setError(null);
    setFormOpen(false);
  };

  const openEdit = (entry: MistakeLogRecord) => {
    setEditingId(entry.id);
    setTopicId(entry.topicId);
    setProblemId(entry.problemId);
    setPrimaryCategory(entry.primaryCategory);
    setSecondaryCategories(entry.secondaryCategories);
    setSummary(entry.summary);
    setLesson(entry.lesson);
    setError(null);
    setFormOpen(true);
  };

  const toggleSecondary = (cat: MistakeCategory) => {
    if (cat === primaryCategory) return;
    setSecondaryCategories((prev) => {
      if (prev.includes(cat)) return prev.filter((c) => c !== cat);
      if (prev.length >= MISTAKE_SECONDARY_MAX) return prev;
      return [...prev, cat];
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const input: MistakeLogInput = {
        topicId,
        problemId,
        primaryCategory,
        secondaryCategories: secondaryCategories.filter(
          (c) => c !== primaryCategory,
        ),
        summary,
        lesson,
      };
      if (editingId) {
        await onUpdate(editingId, input);
      } else {
        await onCreate(input);
      }
      resetForm();
    } catch (err) {
      setError(
        getAcademiaErrorMessage(err, 'Unable to save mistake journal entry.'),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (entryId: string) => {
    setError(null);
    setBusy(true);
    try {
      await onDelete(entryId);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(getAcademiaErrorMessage(err, 'Unable to delete mistake entry.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="academia-section-title text-base font-semibold">
            Mistake Journal
          </h3>
          <p className="text-xs text-content-muted">
            Private, owner-only log of mistakes and concrete lessons learned.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            label="Category"
            aria-label="Filter mistakes by category"
            value={filterCategory}
            onChange={(e) =>
              setFilterCategory(e.target.value as 'all' | MistakeCategory)
            }
            className="w-auto"
          >
            <option value="all">All categories</option>
            {MISTAKE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {MISTAKE_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </Select>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              resetForm();
              setFormOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Log mistake
          </Button>
        </div>
      </div>

      {formOpen ? (
        <form
          ref={formRef}
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-3 rounded-card border border-line-subtle bg-surface-1 p-4 shadow-panel"
        >
          <h4 className="text-sm font-semibold text-content-primary">
            {editingId ? 'Edit mistake entry' : 'New mistake entry'}
          </h4>
          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              id="mistake-primary"
              label="Primary category"
              value={primaryCategory}
              onChange={(e) => {
                const next = e.target.value as MistakeCategory;
                setPrimaryCategory(next);
                setSecondaryCategories((prev) =>
                  prev.filter((c) => c !== next),
                );
              }}
            >
              {MISTAKE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {MISTAKE_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </Select>
            <Select
              id="mistake-topic"
              label="Topic (optional)"
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
            >
              <option value="">None</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.milestoneId} — {t.title}
                </option>
              ))}
            </Select>
            <Select
              id="mistake-problem"
              label="Problem (optional)"
              value={problemId}
              onChange={(e) => setProblemId(e.target.value)}
            >
              <option value="">None</option>
              {problems.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <span className="text-xs font-medium text-content-secondary">
              Secondary categories (optional, up to {MISTAKE_SECONDARY_MAX})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {MISTAKE_CATEGORIES.filter((c) => c !== primaryCategory).map(
                (cat) => {
                  const selected = secondaryCategories.includes(cat);
                  const disabled =
                    !selected &&
                    secondaryCategories.length >= MISTAKE_SECONDARY_MAX;
                  return (
                    <button
                      key={cat}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleSecondary(cat)}
                      className={`rounded-control border px-2 py-0.5 text-xs transition-colors disabled:opacity-40 ${
                        selected
                          ? 'border-accent/40 bg-accent-subtle text-accent'
                          : 'border-line-subtle bg-surface-2 text-content-secondary hover:text-content-primary'
                      }`}
                    >
                      {MISTAKE_CATEGORY_LABELS[cat]}
                    </button>
                  );
                },
              )}
            </div>
          </div>

          <Input
            id="mistake-summary"
            label="What happened (1–200 chars)"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="e.g. Used 32-bit int for intermediate multiplication"
            required
          />

          <Textarea
            id="mistake-lesson"
            label="Lesson learned (1–1000 chars)"
            rows={3}
            value={lesson}
            onChange={(e) => setLesson(e.target.value)}
            placeholder="What habit or check prevents this next time?"
            required
          />

          {error ? (
            <p role="alert" className="text-xs font-medium text-danger">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={resetForm}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={busy}>
              {busy ? 'Saving...' : editingId ? 'Update entry' : 'Save entry'}
            </Button>
          </div>
        </form>
      ) : null}

      {error && !formOpen ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}

      {filtered.length === 0 ? (
        <StatePanel
          kind="empty"
          title="No mistake entries yet"
          description="Record bugs, missed observations, and edge cases here to turn mistakes into reusable habits."
        />
      ) : (
        <ul className="space-y-3">
          {filtered.map((entry) => (
            <li
              key={entry.id}
              className="space-y-2 rounded-card border border-line-subtle bg-surface-1 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge tone="warning">
                    {MISTAKE_CATEGORY_LABELS[entry.primaryCategory]}
                  </StatusBadge>
                  {entry.secondaryCategories.map((c) => (
                    <StatusBadge key={c} tone="neutral">
                      {MISTAKE_CATEGORY_LABELS[c]}
                    </StatusBadge>
                  ))}
                  {entry.topicId ? (
                    onOpenTopic && topicTitles.has(entry.topicId) ? (
                      <button
                        type="button"
                        onClick={() => onOpenTopic(entry.topicId)}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        Topic: {topicTitles.get(entry.topicId)}
                      </button>
                    ) : (
                      <span className="text-xs text-content-muted">
                        Topic: {topicTitles.get(entry.topicId) ?? entry.topicId}
                      </span>
                    )
                  ) : null}
                  {entry.problemId ? (
                    onOpenProblem && problemTitles.has(entry.problemId) ? (
                      <button
                        type="button"
                        onClick={() => onOpenProblem(entry.problemId)}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        Problem: {problemTitles.get(entry.problemId)}
                      </button>
                    ) : (
                      <span className="text-xs text-content-muted">
                        Problem:{' '}
                        {problemTitles.get(entry.problemId) ?? entry.problemId}
                      </span>
                    )
                  ) : null}
                </div>
                <div className="flex items-center gap-1">
                  <span className="mr-1 text-xs text-content-muted">
                    {formatUtcDate(entry.createdAt)}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Edit mistake ${entry.summary}`}
                    onClick={() => openEdit(entry)}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  {confirmDeleteId === entry.id ? (
                    <>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleDelete(entry.id)}
                      >
                        Confirm
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete mistake ${entry.summary}`}
                      onClick={() => setConfirmDeleteId(entry.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-sm font-medium text-content-primary break-words">
                {entry.summary}
              </p>
              <p className="whitespace-pre-wrap text-sm text-content-secondary break-words">
                {entry.lesson}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
