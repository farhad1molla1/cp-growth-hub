import { ArrowLeft, ExternalLink, Lock, Pencil, Swords, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Textarea } from '../../components/ui/Textarea';
import type { ArenaTab } from '../arena/ArenaView';
import { extractProblemHostname } from '../practice/practiceHelpers';
import type { AcademiaLessonRecord } from './academiaLessonService';
import type {
  AcademiaAssessmentRecord,
  AcademiaProblemStateRecord,
  AcademiaProgressRecord,
  CurriculumTopicRecord,
  LearningResourceRecord,
  ProblemBankItemRecord,
} from './academiaService';
import { LessonRenderer } from './LessonRenderer';
import {
  ASSISTANCE_TYPE_LABELS,
  DIFFICULTY_BAND_LABELS,
  DIMENSION_LABELS,
  MASTERY_LEVEL_LABELS,
  PROBLEM_STATUS_LABELS,
  RESOURCE_KIND_LABELS,
  TOPIC_STATUS_LABELS,
  deriveTopicAssistedOnly,
  getAcademiaErrorMessage,
  getNextLevelGuidance,
} from './academiaUiHelpers';
import {
  LEARNING_RESOURCE_KINDS,
  MILESTONE_CATALOG,
  MILESTONE_IDS,
  TOPIC_PROGRESS_STATUSES,
  computeHonestOverallLevel,
  type LearningResourceKind,
  type MasteryDimensionScore,
  type MasteryDimensions,
  type MilestoneId,
  type TopicProgressStatus,
} from './academiaValidation';

export interface TopicDetailPanelProps {
  topic: CurriculumTopicRecord;
  allTopics: readonly CurriculumTopicRecord[];
  resources: readonly LearningResourceRecord[];
  problems: readonly ProblemBankItemRecord[];
  lessons: readonly AcademiaLessonRecord[];
  lessonsLoading: boolean;
  lessonsError: string | null;
  progress: AcademiaProgressRecord | undefined;
  problemStatesById: ReadonlyMap<string, AcademiaProblemStateRecord>;
  assessments: readonly AcademiaAssessmentRecord[];
  isAdmin: boolean;
  onBack: () => void;
  onSelectProblem: (problemId: string) => void;
  onOpenArena: (tab: ArenaTab) => void;
  onOpenReviewTab: () => void;
  onOpenProgressTab: () => void;
  onRetryLessons: () => void;
  onToggleLessonPublish: (lesson: AcademiaLessonRecord) => Promise<void>;
  onDeleteLesson: (lessonId: string) => Promise<void>;
  onSaveProgress: (input: {
    dimensions: MasteryDimensions;
    overallLevel: ReturnType<typeof computeHonestOverallLevel>;
    status: TopicProgressStatus;
    privateNote: string;
  }) => Promise<void>;
  onUpdateTopic: (
    topicId: string,
    input: {
      milestoneId: MilestoneId;
      title: string;
      summary: string;
      prerequisiteTopicIds: string[];
      order: number;
    },
  ) => Promise<void>;
  onDeleteTopic: (topicId: string) => Promise<void>;
  onUpdateResource: (
    resourceId: string,
    input: {
      topicId: string;
      title: string;
      url: string;
      kind: LearningResourceKind;
      order: number;
    },
  ) => Promise<void>;
  onDeleteResource: (resourceId: string) => Promise<void>;
}

const SCORES: readonly MasteryDimensionScore[] = [0, 1, 2, 3, 4] as const;

export function TopicDetailPanel({
  topic,
  allTopics,
  resources,
  problems,
  lessons,
  lessonsLoading,
  lessonsError,
  progress,
  problemStatesById,
  assessments,
  isAdmin,
  onBack,
  onSelectProblem,
  onOpenArena,
  onOpenReviewTab,
  onOpenProgressTab,
  onRetryLessons,
  onToggleLessonPublish,
  onDeleteLesson,
  onSaveProgress,
  onUpdateTopic,
  onDeleteTopic,
  onUpdateResource,
  onDeleteResource,
}: TopicDetailPanelProps) {
  const [dimensions, setDimensions] = useState<MasteryDimensions>(
    progress?.dimensions ?? {
      conceptual: 0,
      implementation: 0,
      independent: 0,
      transfer: 0,
    },
  );
  const [status, setStatus] = useState<TopicProgressStatus>(
    progress?.status ?? 'not_started',
  );
  const [privateNote, setPrivateNote] = useState(progress?.privateNote ?? '');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteTopic, setConfirmDeleteTopic] = useState(false);
  const [editingTopic, setEditingTopic] = useState(false);
  const [editTopicMilestone, setEditTopicMilestone] = useState<MilestoneId>(topic.milestoneId);
  const [editTopicTitle, setEditTopicTitle] = useState(topic.title);
  const [editTopicSummary, setEditTopicSummary] = useState(topic.summary);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [editingResourceId, setEditingResourceId] = useState<string | null>(null);
  const [editResTitle, setEditResTitle] = useState('');
  const [editResUrl, setEditResUrl] = useState('');
  const [editResKind, setEditResKind] = useState<LearningResourceKind>('article');
  const [confirmDeleteResourceId, setConfirmDeleteResourceId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const assistedOnly = deriveTopicAssistedOnly(
    topic.id,
    problems,
    problemStatesById,
    assessments,
  );
  const computedLevel = computeHonestOverallLevel(dimensions, assistedOnly);
  const topicById = new Map(allTopics.map((t) => [t.id, t]));
  const dependents = allTopics.filter((t) =>
    t.prerequisiteTopicIds.includes(topic.id),
  );
  const topicResources = resources.filter((r) => r.topicId === topic.id);
  const topicProblems = problems.filter((p) => p.topicIds.includes(topic.id));

  const lessonAnchor = (sectionType: AcademiaLessonRecord['sectionType'], fallback: string) => {
    const match = lessons.find((l) => l.sectionType === sectionType);
    return match ? `#lesson-section-${match.id}` : fallback;
  };

  const handleSaveTopicEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    setAdminError(null);
    setAdminBusy(true);
    try {
      await onUpdateTopic(topic.id, {
        milestoneId: editTopicMilestone,
        title: editTopicTitle,
        summary: editTopicSummary,
        prerequisiteTopicIds: topic.prerequisiteTopicIds,
        order: topic.order,
      });
      setEditingTopic(false);
    } catch (err) {
      setAdminError(getAcademiaErrorMessage(err, 'Unable to update topic.'));
    } finally {
      setAdminBusy(false);
    }
  };

  const handleSaveResourceEdit = async (resource: LearningResourceRecord) => {
    setAdminError(null);
    setAdminBusy(true);
    try {
      await onUpdateResource(resource.id, {
        topicId: resource.topicId,
        title: editResTitle,
        url: editResUrl,
        kind: editResKind,
        order: resource.order,
      });
      setEditingResourceId(null);
    } catch (err) {
      setAdminError(getAcademiaErrorMessage(err, 'Unable to update resource.'));
    } finally {
      setAdminBusy(false);
    }
  };

  const handleSave = async () => {
    setFeedback(null);
    setSaving(true);
    try {
      await onSaveProgress({
        dimensions,
        overallLevel: computedLevel,
        status,
        privateNote,
      });
      setFeedback({
        kind: 'success',
        text: 'Private topic mastery saved.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: getAcademiaErrorMessage(err, 'Unable to save topic mastery.'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Curriculum
        </Button>
        {isAdmin ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setAdminError(null);
                setEditTopicMilestone(topic.milestoneId);
                setEditTopicTitle(topic.title);
                setEditTopicSummary(topic.summary);
                setEditingTopic((v) => !v);
              }}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Edit topic
            </Button>
            {confirmDeleteTopic ? (
              <>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => void onDeleteTopic(topic.id)}
                >
                  Confirm delete topic
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDeleteTopic(false)}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmDeleteTopic(true)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete topic
              </Button>
            )}
          </div>
        ) : null}
      </div>

      <section id="topic-stage-overview" className="space-y-3 rounded-card border border-line-subtle bg-surface-1 p-5 shadow-panel">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="accent">{topic.milestoneId}</StatusBadge>
          <StatusBadge tone={computedLevel >= 3 ? 'success' : computedLevel === 1 ? 'warning' : 'neutral'}>
            {MASTERY_LEVEL_LABELS[computedLevel]}
          </StatusBadge>
        </div>
        <h2 className="text-xl font-semibold tracking-tight text-content-primary break-words">
          {topic.title}
        </h2>
        <p className="text-sm leading-relaxed text-content-secondary">
          {topic.summary}
        </p>

        <div className="flex flex-wrap gap-4 pt-1 text-xs text-content-secondary">
          <div>
            <span className="font-medium text-content-primary">Prerequisites: </span>
            {topic.prerequisiteTopicIds.length === 0
              ? 'None'
              : topic.prerequisiteTopicIds
                  .map((id) => topicById.get(id)?.title ?? id)
                  .join(', ')}
          </div>
          <div>
            <span className="font-medium text-content-primary">Unlocks: </span>
            {dependents.length === 0
              ? 'None'
              : dependents.map((t) => t.title).join(', ')}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-line-subtle pt-4">
          <Button
            variant="primary"
            size="sm"
            onClick={() => onOpenArena('individual')}
          >
            <Swords className="h-3.5 w-3.5" aria-hidden="true" />
            Start Individual Practice
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpenArena('team')}
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            Team Practice
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpenArena('challenges')}
          >
            Team Challenges
          </Button>
        </div>
      </section>

      {isAdmin && editingTopic ? (
        <form
          onSubmit={(e) => void handleSaveTopicEdit(e)}
          className="space-y-3 rounded-card border border-line-subtle bg-surface-1 p-4"
        >
          <h3 className="text-sm font-semibold text-content-primary">
            Edit Curriculum Topic (Admin)
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Milestone"
              value={editTopicMilestone}
              onChange={(e) => setEditTopicMilestone(e.target.value as MilestoneId)}
            >
              {MILESTONE_IDS.map((mId) => (
                <option key={mId} value={mId}>
                  {mId} — {MILESTONE_CATALOG[mId].title}
                </option>
              ))}
            </Select>
            <Input
              label="Title"
              value={editTopicTitle}
              onChange={(e) => setEditTopicTitle(e.target.value)}
              required
            />
          </div>
          <Textarea
            label="Summary"
            rows={2}
            value={editTopicSummary}
            onChange={(e) => setEditTopicSummary(e.target.value)}
            required
          />
          {adminError ? (
            <p role="alert" className="text-xs font-medium text-danger">
              {adminError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditingTopic(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              disabled={adminBusy}
            >
              {adminBusy ? 'Saving...' : 'Save topic'}
            </Button>
          </div>
        </form>
      ) : null}

      <nav
        aria-label="Seven-stage learning journey"
        className="space-y-2 rounded-card border border-line-subtle bg-surface-1 p-3"
      >
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: '1. Learn', href: lessonAnchor('concept', '#topic-stage-learn') },
            { label: '2. Worked Examples', href: lessonAnchor('worked_examples', '#topic-stage-learn') },
            { label: '3. Implementation', href: lessonAnchor('cpp_implementation', '#topic-stage-learn') },
            { label: '4. Guided Practice', href: lessonAnchor('guided_practice', '#topic-stage-problems') },
            { label: '5. Independent Practice', onClick: () => onOpenArena('individual') },
            { label: '6. Challenge', onClick: () => onOpenArena('challenges') },
            { label: '7. Assessment & Readiness', href: lessonAnchor('assessment_guidance', '#topic-stage-mastery') },
          ].map((stage) =>
            'href' in stage && stage.href ? (
              <a
                key={stage.label}
                href={stage.href}
                className="rounded-control border border-line-subtle bg-surface-2 px-2.5 py-1 text-xs font-medium text-content-secondary transition-colors hover:border-accent/40 hover:text-content-primary"
              >
                {stage.label}
              </a>
            ) : (
              <button
                key={stage.label}
                type="button"
                onClick={stage.onClick}
                className="rounded-control border border-line-subtle bg-surface-2 px-2.5 py-1 text-xs font-medium text-content-secondary transition-colors hover:border-accent/40 hover:text-content-primary"
              >
                {stage.label}
              </button>
            ),
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-content-muted">
          <span>Navigate stages in any order — this sequence is a guide, not a lock.</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenProgressTab}
              className="font-medium text-accent hover:underline"
            >
              My Progress
            </button>
            <button
              type="button"
              onClick={onOpenReviewTab}
              className="font-medium text-accent hover:underline"
            >
              Review &amp; Mistakes
            </button>
          </div>
        </div>
      </nav>

      <section id="topic-stage-learn" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="academia-section-title text-base font-semibold">
            Lesson Reading
          </h3>
          <span className="text-xs text-content-muted">
            {isAdmin ? 'Includes published sections and drafts' : `${lessons.length} published sections`}
          </span>
        </div>
        <LessonRenderer
          lessons={lessons}
          loading={lessonsLoading}
          error={lessonsError}
          isAdmin={isAdmin}
          onRetry={onRetryLessons}
          onTogglePublish={onToggleLessonPublish}
          onDeleteLesson={onDeleteLesson}
        />
      </section>

      <section id="topic-stage-mastery" className="space-y-3 rounded-card border border-line-subtle bg-surface-1 p-5 shadow-panel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-accent" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-content-primary">
              Private Mastery Snapshot
            </h3>
          </div>
          <span className="text-xs text-content-muted">
            {assistedOnly ? 'Evidence is currently assisted-only' : 'Honest level derived from your 4 dimensions'}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(DIMENSION_LABELS) as (keyof MasteryDimensions)[]).map(
            (dim) => (
              <Select
                key={dim}
                id={`topic-dim-${dim}`}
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

        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            id="topic-status"
            label="Learning status"
            value={status}
            onChange={(e) => setStatus(e.target.value as TopicProgressStatus)}
          >
            {TOPIC_PROGRESS_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TOPIC_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <div className="flex items-end pb-1 text-xs text-content-secondary">
            {getNextLevelGuidance(dimensions, assistedOnly)}
          </div>
        </div>

        <Textarea
          id="topic-private-note"
          label="Private note (owner-only, max 1000 chars)"
          rows={2}
          value={privateNote}
          onChange={(e) => setPrivateNote(e.target.value)}
          placeholder="Personal notes on what still feels shaky."
        />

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
            size="sm"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? 'Saving...' : 'Save Mastery'}
          </Button>
        </div>
      </section>

      <section id="topic-stage-resources" className="space-y-3 rounded-card border border-line-subtle bg-surface-1 p-5 shadow-panel">
        <h3 className="text-sm font-semibold text-content-primary">
          Curated Learning Resources ({topicResources.length})
        </h3>
        {adminError && !editingTopic ? (
          <p role="alert" className="text-xs font-medium text-danger">
            {adminError}
          </p>
        ) : null}
        {topicResources.length === 0 ? (
          <p className="text-sm text-content-muted">
            No learning resources have been added to this topic yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {topicResources.map((r) => {
              const host = extractProblemHostname(r.url);
              const isEditingThis = editingResourceId === r.id;
              return (
                <li
                  key={r.id}
                  className="space-y-2 rounded-control border border-line-subtle bg-surface-2 px-3 py-2"
                >
                  {isEditingThis ? (
                    <div className="space-y-2">
                      <div className="grid gap-2 sm:grid-cols-3">
                        <Input
                          label="Title"
                          value={editResTitle}
                          onChange={(e) => setEditResTitle(e.target.value)}
                          required
                        />
                        <Select
                          label="Kind"
                          value={editResKind}
                          onChange={(e) =>
                            setEditResKind(e.target.value as LearningResourceKind)
                          }
                        >
                          {LEARNING_RESOURCE_KINDS.map((k) => (
                            <option key={k} value={k}>
                              {RESOURCE_KIND_LABELS[k]}
                            </option>
                          ))}
                        </Select>
                        <Input
                          label="URL"
                          value={editResUrl}
                          onChange={(e) => setEditResUrl(e.target.value)}
                          required
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingResourceId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={adminBusy}
                          onClick={() => void handleSaveResourceEdit(r)}
                        >
                          {adminBusy ? 'Saving...' : 'Save resource'}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge tone="neutral">
                            {RESOURCE_KIND_LABELS[r.kind]}
                          </StatusBadge>
                          <a
                            href={r.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline break-words"
                          >
                            {r.title}
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          </a>
                        </div>
                        {host ? (
                          <p className="text-xs text-content-muted">{host}</p>
                        ) : null}
                      </div>
                      {isAdmin ? (
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Edit resource ${r.title}`}
                            onClick={() => {
                              setAdminError(null);
                              setEditingResourceId(r.id);
                              setEditResTitle(r.title);
                              setEditResUrl(r.url);
                              setEditResKind(r.kind);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          {confirmDeleteResourceId === r.id ? (
                            <>
                              <Button
                                variant="danger"
                                size="sm"
                                onClick={async () => {
                                  await onDeleteResource(r.id);
                                  setConfirmDeleteResourceId(null);
                                }}
                              >
                                Confirm
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setConfirmDeleteResourceId(null)}
                              >
                                Cancel
                              </Button>
                            </>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete resource ${r.title}`}
                              onClick={() => setConfirmDeleteResourceId(r.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section id="topic-stage-problems" className="space-y-3 rounded-card border border-line-subtle bg-surface-1 p-5 shadow-panel">
        <h3 className="text-sm font-semibold text-content-primary">
          Related Problems ({topicProblems.length})
        </h3>
        {topicProblems.length === 0 ? (
          <p className="text-sm text-content-muted">
            No curated problems are linked to this topic yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {topicProblems.map((p) => {
              const pState = problemStatesById.get(p.id);
              return (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line-subtle bg-surface-2 px-3 py-2.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge tone="neutral">
                        {p.platform.toUpperCase()}
                      </StatusBadge>
                      <StatusBadge tone="info">
                        {DIFFICULTY_BAND_LABELS[p.difficultyBand]}
                      </StatusBadge>
                      <StatusBadge
                        tone={
                          pState?.status === 'solved_independently'
                            ? 'success'
                            : pState?.status === 'solved_with_hint' ||
                                pState?.status === 'solved_after_editorial'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {PROBLEM_STATUS_LABELS[pState?.status ?? 'not_started']}
                      </StatusBadge>
                      {pState && pState.assistanceType !== 'none' ? (
                        <StatusBadge tone="warning">
                          {ASSISTANCE_TYPE_LABELS[pState.assistanceType]}
                        </StatusBadge>
                      ) : null}
                      {pState?.needsUpsolve ? (
                        <StatusBadge tone="danger">Needs upsolve</StatusBadge>
                      ) : null}
                    </div>
                    <p className="text-sm font-medium text-content-primary break-words">
                      {p.title}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onSelectProblem(p.id)}
                  >
                    Open
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
