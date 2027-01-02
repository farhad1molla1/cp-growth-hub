import { Lock, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Textarea } from '../../components/ui/Textarea';
import type {
  AcademiaAssessmentInput,
  AcademiaAssessmentRecord,
  AcademiaProblemStateRecord,
  AcademiaProgressRecord,
  CurriculumTopicRecord,
  ProblemBankItemRecord,
} from './academiaService';
import {
  DIMENSION_LABELS,
  MASTERY_LEVEL_LABELS,
  deriveTopicAssistedOnly,
  formatUtcDate,
  getAcademiaErrorMessage,
  getNextLevelGuidance,
} from './academiaUiHelpers';
import {
  MILESTONE_CATALOG,
  MILESTONE_IDS,
  computeHonestOverallLevel,
  type AssessmentKind,
  type MasteryDimensionScore,
  type MasteryDimensions,
  type TopicProgressStatus,
} from './academiaValidation';

export interface ProgressAssessmentsPanelProps {
  topics: readonly CurriculumTopicRecord[];
  problems: readonly ProblemBankItemRecord[];
  progressByTopicId: ReadonlyMap<string, AcademiaProgressRecord>;
  problemStatesById: ReadonlyMap<string, AcademiaProblemStateRecord>;
  assessments: readonly AcademiaAssessmentRecord[];
  onCreateAssessment: (input: AcademiaAssessmentInput) => Promise<void>;
  onDeleteAssessment: (assessmentId: string) => Promise<void>;
  onApplyAssessmentToTopic: (
    topicId: string,
    dimensions: MasteryDimensions,
    assistedOnly: boolean,
    status: TopicProgressStatus,
  ) => Promise<void>;
}

const SCORES: readonly MasteryDimensionScore[] = [0, 1, 2, 3, 4] as const;

export function ProgressAssessmentsPanel({
  topics,
  problems,
  progressByTopicId,
  problemStatesById,
  assessments,
  onCreateAssessment,
  onDeleteAssessment,
  onApplyAssessmentToTopic,
}: ProgressAssessmentsPanelProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [kind, setKind] = useState<AssessmentKind>('topic');
  const [targetId, setTargetId] = useState<string>(topics[0]?.id ?? 'M0');
  const [dimensions, setDimensions] = useState<MasteryDimensions>({
    conceptual: 0,
    implementation: 0,
    independent: 0,
    transfer: 0,
  });
  const [assisted, setAssisted] = useState(false);
  const [reflection, setReflection] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const topicTitles = new Map(topics.map((t) => [t.id, t.title]));

  const handleKindChange = (next: AssessmentKind) => {
    setKind(next);
    setTargetId(next === 'milestone' ? 'M0' : topics[0]?.id ?? '');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    if (!targetId) {
      setFeedback({
        kind: 'error',
        text: 'Select a topic or milestone before recording an assessment.',
      });
      return;
    }
    setBusy(true);
    try {
      await onCreateAssessment({
        kind,
        targetId,
        dimensions,
        assisted,
        reflection,
      });
      setReflection('');
      setFormOpen(false);
      setFeedback({
        kind: 'success',
        text: 'Assessment evidence recorded privately. Assessment records are immutable once saved.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: getAcademiaErrorMessage(err, 'Unable to record assessment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async (assessment: AcademiaAssessmentRecord) => {
    setFeedback(null);
    setBusy(true);
    try {
      const assistedOnly = deriveTopicAssistedOnly(
        assessment.targetId,
        problems,
        problemStatesById,
        assessments,
      );
      const level = computeHonestOverallLevel(assessment.dimensions, assistedOnly);
      const nextStatus: TopicProgressStatus =
        level === 0
          ? 'not_started'
          : level === 1
            ? 'assisted'
            : level === 2
              ? 'practicing'
              : level === 3
                ? 'independent'
                : 'transfer_ready';
      await onApplyAssessmentToTopic(
        assessment.targetId,
        assessment.dimensions,
        assistedOnly,
        nextStatus,
      );
      setFeedback({
        kind: 'success',
        text: `Applied assessment snapshot to ${topicTitles.get(assessment.targetId) ?? assessment.targetId}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: getAcademiaErrorMessage(
          err,
          'Unable to apply assessment to topic mastery.',
        ),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (assessmentId: string) => {
    setFeedback(null);
    setBusy(true);
    try {
      await onDeleteAssessment(assessmentId);
      setConfirmDeleteId(null);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: getAcademiaErrorMessage(err, 'Unable to delete assessment.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const independentCount = assessments.filter((a) => !a.assisted).length;
  const assistedCount = assessments.filter((a) => a.assisted).length;

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-content-primary">
              Milestone Progress Overview (Private)
            </h2>
            <p className="text-xs text-content-muted">
              Evidence-based 4-dimension mastery (Levels 0–4). Zero peer rankings or team comparisons.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-content-secondary">
            <Lock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>
              {independentCount} independent · {assistedCount} assisted
            </span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {MILESTONE_IDS.map((mId) => {
            const mTopics = topics.filter((t) => t.milestoneId === mId);
            const independentTopics = mTopics.filter((t) => {
              const p = progressByTopicId.get(t.id);
              return p !== undefined && p.overallLevel >= 3;
            }).length;
            const assistedTopics = mTopics.filter((t) => {
              const p = progressByTopicId.get(t.id);
              return p !== undefined && p.overallLevel === 1;
            }).length;
            return (
              <div
                key={mId}
                className="space-y-1.5 rounded-card border border-line-subtle bg-surface-1 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge tone="accent">{mId}</StatusBadge>
                  <span className="text-xs text-content-muted">
                    {independentTopics}/{mTopics.length} indep.
                  </span>
                </div>
                <p className="text-sm font-medium text-content-primary">
                  {MILESTONE_CATALOG[mId].title}
                </p>
                <p className="text-xs text-content-secondary">
                  {mTopics.length === 0
                    ? 'No topics seeded yet'
                    : `${assistedTopics} assisted-only`}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="academia-section-title text-base font-semibold">
              Self-Recorded Assessments
            </h3>
            <p className="text-xs text-content-muted">
              Track honest evidence of your understanding. Assessment records cannot be edited once saved.
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setFeedback(null);
              setFormOpen((v) => !v);
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Record assessment
          </Button>
        </div>

        {formOpen ? (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="space-y-3 rounded-card border border-line-subtle bg-surface-1 p-4 shadow-panel"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                id="assess-kind"
                label="Assessment kind"
                value={kind}
                onChange={(e) =>
                  handleKindChange(e.target.value as AssessmentKind)
                }
              >
                <option value="topic">Topic</option>
                <option value="milestone">Milestone (M0–M7)</option>
              </Select>
              <Select
                id="assess-target"
                label="Target"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
              >
                {kind === 'milestone' ? (
                  MILESTONE_IDS.map((mId) => (
                    <option key={mId} value={mId}>
                      {mId} — {MILESTONE_CATALOG[mId].title}
                    </option>
                  ))
                ) : topics.length === 0 ? (
                  <option value="">No topics available</option>
                ) : (
                  topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.milestoneId} — {t.title}
                    </option>
                  ))
                )}
              </Select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(Object.keys(DIMENSION_LABELS) as (keyof MasteryDimensions)[]).map(
                (dim) => (
                  <Select
                    key={dim}
                    id={`assess-dim-${dim}`}
                    label={DIMENSION_LABELS[dim]}
                    value={dimensions[dim]}
                    onChange={(e) =>
                      setDimensions((prev) => ({
                        ...prev,
                        [dim]: Number(e.target.value) as MasteryDimensionScore,
                      }))
                    }
                  >
                    {SCORES.map((score) => (
                      <option key={score} value={score}>
                        {score} / 4
                      </option>
                    ))}
                  </Select>
                ),
              )}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-content-primary">
              <input
                type="checkbox"
                checked={assisted}
                onChange={(e) => setAssisted(e.target.checked)}
                className="h-4 w-4 rounded border-line-strong text-accent focus:ring-accent"
              />
              Assisted evidence (used hint, editorial, or walkthrough)
            </label>

            <Textarea
              id="assess-reflection"
              label="Reflection / transfer-task context (optional, max 1000 chars)"
              rows={3}
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              placeholder="Describe what you solved, any unfamiliar twist, and key takeaways."
            />

            <p className="text-xs text-content-secondary">
              Preview: <strong>{MASTERY_LEVEL_LABELS[computeHonestOverallLevel(dimensions, assisted)]}</strong>{' '}
              — {getNextLevelGuidance(dimensions, assisted)}
            </p>

            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setFormOpen(false)}
              >
                Cancel
              </Button>
              <Button variant="primary" size="sm" type="submit" disabled={busy}>
                {busy ? 'Recording...' : 'Save Assessment'}
              </Button>
            </div>
          </form>
        ) : null}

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

        {assessments.length === 0 ? (
          <StatePanel
            kind="empty"
            title="No assessments recorded yet"
            description="Record topic or milestone assessments to track honest 4-dimension mastery evidence over time."
          />
        ) : (
          <ul className="space-y-3">
            {assessments.map((a) => {
              const previewLevel = computeHonestOverallLevel(
                a.dimensions,
                a.assisted,
              );
              return (
                <li
                  key={a.id}
                  className="space-y-2 rounded-card border border-line-subtle bg-surface-1 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge tone="accent">
                        {a.kind === 'milestone' ? a.targetId : 'Topic'}
                      </StatusBadge>
                      <StatusBadge tone={a.assisted ? 'warning' : 'success'}>
                        {a.assisted ? 'Assisted' : 'Unassisted'}
                      </StatusBadge>
                      <StatusBadge tone="neutral">
                        Level {previewLevel}
                      </StatusBadge>
                      <span className="text-xs text-content-muted">
                        {formatUtcDate(a.recordedAt)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {a.kind === 'topic' ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleApply(a)}
                        >
                          Apply to topic mastery
                        </Button>
                      ) : null}
                      {confirmDeleteId === a.id ? (
                        <>
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handleDelete(a.id)}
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
                          aria-label="Delete assessment record"
                          onClick={() => setConfirmDeleteId(a.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <p className="text-sm font-medium text-content-primary">
                    {a.kind === 'milestone'
                      ? `${a.targetId} — ${MILESTONE_CATALOG[a.targetId as keyof typeof MILESTONE_CATALOG]?.title ?? a.targetId}`
                      : topicTitles.get(a.targetId) ?? a.targetId}
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-xs text-content-secondary sm:grid-cols-4">
                    <span>Conceptual: {a.dimensions.conceptual}/4</span>
                    <span>Implementation: {a.dimensions.implementation}/4</span>
                    <span>Independent: {a.dimensions.independent}/4</span>
                    <span>Transfer: {a.dimensions.transfer}/4</span>
                  </div>
                  {a.reflection ? (
                    <p className="whitespace-pre-wrap text-sm text-content-secondary break-words">
                      {a.reflection}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
