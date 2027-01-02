import { CalendarClock, CheckCircle2, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import type {
  CurriculumTopicRecord,
  ProblemBankItemRecord,
  RevisionItemRecord,
} from './academiaService';
import {
  REVISION_OUTCOME_LABELS,
  formatRevisionIntervals,
  formatUtcDate,
  getAcademiaErrorMessage,
  parseDateInputToUtcMs,
  parseRevisionIntervalsInput,
  partitionRevisionItems,
} from './academiaUiHelpers';
import { type RevisionOutcome } from './academiaValidation';

export interface RevisionQueuePanelProps {
  items: readonly RevisionItemRecord[];
  topics: readonly CurriculumTopicRecord[];
  problems: readonly ProblemBankItemRecord[];
  configuredIntervals: readonly number[];
  onRecordReview: (itemId: string, outcome: RevisionOutcome) => Promise<void>;
  onSnooze: (itemId: string, snoozeDays?: number) => Promise<void>;
  onUpdateDueDate: (itemId: string, dueAtMs: number) => Promise<void>;
  onComplete: (itemId: string) => Promise<void>;
  onReopen: (itemId: string) => Promise<void>;
  onDelete: (itemId: string) => Promise<void>;
  onSaveIntervals: (intervals: number[]) => Promise<void>;
  onOpenTopic?: (topicId: string) => void;
  onOpenProblem?: (problemId: string) => void;
}

type RevisionBucket = 'due' | 'upcoming' | 'completed';

export function RevisionQueuePanel({
  items,
  topics,
  problems,
  configuredIntervals,
  onRecordReview,
  onSnooze,
  onUpdateDueDate,
  onComplete,
  onReopen,
  onDelete,
  onSaveIntervals,
  onOpenTopic,
  onOpenProblem,
}: RevisionQueuePanelProps) {
  const [bucket, setBucket] = useState<RevisionBucket>('due');
  const [editingDueId, setEditingDueId] = useState<string | null>(null);
  const [dueDateInput, setDueDateInput] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [intervalsDraft, setIntervalsDraft] = useState(
    formatRevisionIntervals(configuredIntervals),
  );
  const [intervalsFeedback, setIntervalsFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingIntervals, setSavingIntervals] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const partitioned = partitionRevisionItems(items);
  const activeList = partitioned[bucket];
  const topicTitles = new Map(topics.map((t) => [t.id, t.title]));
  const problemTitles = new Map(problems.map((p) => [p.id, p.title]));

  const runAction = async (itemId: string, fn: () => Promise<void>) => {
    setError(null);
    setBusyId(itemId);
    try {
      await fn();
    } catch (err) {
      setError(getAcademiaErrorMessage(err, 'Unable to update revision item.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveDueDate = async (itemId: string) => {
    const ms = parseDateInputToUtcMs(dueDateInput);
    if (ms === null) {
      setError('Enter a valid due date (YYYY-MM-DD).');
      return;
    }
    await runAction(itemId, async () => {
      await onUpdateDueDate(itemId, ms);
      setEditingDueId(null);
      setDueDateInput('');
    });
  };

  const handleSaveIntervals = async (event: React.FormEvent) => {
    event.preventDefault();
    setIntervalsFeedback(null);
    const parsed = parseRevisionIntervalsInput(intervalsDraft);
    if (parsed.error !== null) {
      setIntervalsFeedback({ kind: 'error', text: parsed.error });
      return;
    }
    setSavingIntervals(true);
    try {
      await onSaveIntervals(parsed.intervals);
      setIntervalsFeedback({
        kind: 'success',
        text: 'Revision intervals saved. Applies to future scheduling; existing items are preserved.',
      });
    } catch (err) {
      setIntervalsFeedback({
        kind: 'error',
        text: getAcademiaErrorMessage(err, 'Unable to save revision preferences.'),
      });
    } finally {
      setSavingIntervals(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="academia-section-title text-base font-semibold">
            Revision Queue
          </h3>
          <p className="text-xs text-content-muted">
            Client-scheduled review queue. Snoozed items reappear automatically once due.
          </p>
        </div>
        <Select
          label="Queue"
          aria-label="Filter revision queue"
          value={bucket}
          onChange={(e) => setBucket(e.target.value as RevisionBucket)}
          className="w-auto"
        >
          <option value="due">Due ({partitioned.due.length})</option>
          <option value="upcoming">Upcoming ({partitioned.upcoming.length})</option>
          <option value="completed">Completed ({partitioned.completed.length})</option>
        </Select>
      </div>

      {error ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}

      {activeList.length === 0 ? (
        <StatePanel
          kind="empty"
          title={
            bucket === 'due'
              ? 'Nothing due for review'
              : bucket === 'upcoming'
                ? 'No upcoming revision items'
                : 'No completed revision items'
          }
          description={
            bucket === 'due'
              ? 'Queue a problem from the Problem Bank or wait until an upcoming item becomes due.'
              : 'Items move between Due, Upcoming, and Completed as you review or snooze them.'
          }
        />
      ) : (
        <ul className="space-y-3">
          {activeList.map((item) => {
            const isBusy = busyId === item.id;
            return (
              <li
                key={item.id}
                className="space-y-3 rounded-card border border-line-subtle bg-surface-1 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge
                        tone={
                          item.status === 'completed'
                            ? 'success'
                            : item.status === 'snoozed'
                              ? 'warning'
                              : 'accent'
                        }
                      >
                        {item.status === 'due'
                          ? 'Due'
                          : item.status === 'snoozed'
                            ? 'Snoozed'
                            : 'Completed'}
                      </StatusBadge>
                      <span className="text-xs text-content-muted">
                        Interval: {item.intervalDays}d
                      </span>
                      <span className="text-xs text-content-muted">
                        Due: {formatUtcDate(item.dueAt)}
                      </span>
                      <span className="text-xs text-content-muted">
                        Reviews: {item.reviewCount}
                      </span>
                      {item.lastOutcome ? (
                        <StatusBadge tone="neutral">
                          Last: {REVISION_OUTCOME_LABELS[item.lastOutcome]}
                        </StatusBadge>
                      ) : null}
                    </div>
                    {item.problemId && onOpenProblem && problemTitles.has(item.problemId) ? (
                      <button
                        type="button"
                        onClick={() => onOpenProblem(item.problemId)}
                        className="text-left text-sm font-medium text-accent hover:underline break-words"
                      >
                        {problemTitles.get(item.problemId)}
                      </button>
                    ) : !item.problemId && onOpenTopic && topicTitles.has(item.topicId) ? (
                      <button
                        type="button"
                        onClick={() => onOpenTopic(item.topicId)}
                        className="text-left text-sm font-medium text-accent hover:underline break-words"
                      >
                        {topicTitles.get(item.topicId)}
                      </button>
                    ) : (
                      <p className="text-sm font-medium text-content-primary break-words">
                        {item.problemId
                          ? problemTitles.get(item.problemId) ?? item.problemId
                          : topicTitles.get(item.topicId) ?? item.topicId}
                      </p>
                    )}
                    {item.problemId ? (
                      onOpenTopic && topicTitles.has(item.topicId) ? (
                        <button
                          type="button"
                          onClick={() => onOpenTopic(item.topicId)}
                          className="block text-xs font-medium text-accent hover:underline"
                        >
                          Topic: {topicTitles.get(item.topicId)}
                        </button>
                      ) : (
                        <p className="text-xs text-content-muted">
                          Topic: {topicTitles.get(item.topicId) ?? item.topicId}
                        </p>
                      )
                    ) : null}
                  </div>
                </div>

                {editingDueId === item.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      type="date"
                      label="New due date (UTC)"
                      value={dueDateInput}
                      onChange={(e) => setDueDateInput(e.target.value)}
                      className="w-auto"
                    />
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleSaveDueDate(item.id)}
                    >
                      Save date
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingDueId(null);
                        setDueDateInput('');
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  {item.status !== 'completed' ? (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          void runAction(item.id, () =>
                            onRecordReview(item.id, 'confident'),
                          )
                        }
                      >
                        Confident
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          void runAction(item.id, () =>
                            onRecordReview(item.id, 'partial'),
                          )
                        }
                      >
                        Partial
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          void runAction(item.id, () =>
                            onRecordReview(item.id, 'still_shaky'),
                          )
                        }
                      >
                        Still shaky
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          void runAction(item.id, () => onSnooze(item.id, 2))
                        }
                      >
                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                        Snooze +2d
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => {
                          setEditingDueId(item.id);
                          setDueDateInput(formatUtcDate(item.dueAt));
                        }}
                      >
                        Set due date
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          void runAction(item.id, () => onComplete(item.id))
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Complete
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isBusy}
                      onClick={() =>
                        void runAction(item.id, () => onReopen(item.id))
                      }
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Reopen
                    </Button>
                  )}

                  {confirmDeleteId === item.id ? (
                    <>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          void runAction(item.id, async () => {
                            await onDelete(item.id);
                            setConfirmDeleteId(null);
                          })
                        }
                      >
                        Confirm delete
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
                      aria-label="Delete revision item"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(item.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <form
        onSubmit={(e) => void handleSaveIntervals(e)}
        className="space-y-2.5 rounded-card border border-line-subtle bg-surface-1 p-4"
      >
        <h4 className="text-xs font-semibold uppercase tracking-wide text-content-muted">
          Private Revision Interval Preferences
        </h4>
        <p className="text-xs text-content-secondary">
          1–8 strictly ascending day counts (1–90). Changing intervals applies only to future scheduling and preserves existing items.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            label="Intervals (days)"
            value={intervalsDraft}
            onChange={(e) => setIntervalsDraft(e.target.value)}
            placeholder="1, 3, 7, 14, 30, 60"
            className="max-w-xs"
          />
          <Button
            variant="secondary"
            size="sm"
            type="submit"
            disabled={savingIntervals}
          >
            {savingIntervals ? 'Saving...' : 'Save intervals'}
          </Button>
        </div>
        {intervalsFeedback ? (
          <p
            role={intervalsFeedback.kind === 'error' ? 'alert' : 'status'}
            className={`text-xs font-medium ${
              intervalsFeedback.kind === 'error' ? 'text-danger' : 'text-success'
            }`}
          >
            {intervalsFeedback.text}
          </p>
        ) : null}
      </form>
    </section>
  );
}
