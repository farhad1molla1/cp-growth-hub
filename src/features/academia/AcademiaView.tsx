import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Code2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Textarea } from '../../components/ui/Textarea';
import { getFirebaseClient } from '../../lib/firebase/client';
import type { ArenaTab } from '../arena/ArenaView';
import { useAuth } from '../auth/AuthContext';
import { isPermissionDeniedError } from '../auth/authHelpers';
import {
  CHALLENGE_PLATFORMS,
  type ChallengePlatform,
} from '../challenges/challengeValidation';
import { extractProblemHostname } from '../practice/practiceHelpers';
import {
  deleteTopicLesson,
  listTopicLessons,
  updateTopicLesson,
  type AcademiaLessonRecord,
} from './academiaLessonService';
import {
  createAcademiaAssessment,
  createCurriculumTopic,
  createLearningResource,
  createMistakeLog,
  createProblemBankItem,
  createRevisionItem,
  deleteAcademiaAssessment,
  deleteCurriculumTopic,
  deleteLearningResource,
  deleteMistakeLog,
  deleteProblemBankItem,
  deleteRevisionItem,
  getAcademiaSettings,
  listAcademiaAssessments,
  listAcademiaProblemStates,
  listAcademiaProgress,
  listCurriculumTopics,
  listLearningResources,
  listMistakeLogs,
  listProblemBank,
  listRevisionItems,
  recordRevisionReview,
  reopenRevisionItem,
  snoozeRevisionItem,
  updateCurriculumTopic,
  updateLearningResource,
  updateMistakeLog,
  updateProblemBankItem,
  updateRevisionDueDate,
  upsertAcademiaProblemState,
  upsertAcademiaProgress,
  upsertAcademiaSettings,
  completeRevisionItem,
  type AcademiaAssessmentRecord,
  type AcademiaProblemStateRecord,
  type AcademiaProgressRecord,
  type CurriculumTopicRecord,
  type LearningResourceRecord,
  type MistakeLogRecord,
  type ProblemBankItemRecord,
  type RevisionItemRecord,
} from './academiaService';
import {
  ASSISTANCE_TYPE_LABELS,
  DIFFICULTY_BAND_LABELS,
  MASTERY_LEVEL_LABELS,
  PROBLEM_STATUS_LABELS,
  PURPOSE_ROLE_LABELS,
  computeProblemBankSummary,
  countMistakesForProblem,
  filterProblemBank,
  findActiveRevisionForProblem,
  formatTargetMinutes,
  getAcademiaErrorMessage,
  getPrerequisiteReadiness,
  groupProblemsByMilestone,
  isRevisionItemEffectivelyDue,
} from './academiaUiHelpers';
import {
  ACADEMIA_PROBLEM_STATUSES,
  DEFAULT_REVISION_INTERVALS_DAYS,
  DIFFICULTY_BANDS,
  LEARNING_RESOURCE_KINDS,
  MILESTONE_CATALOG,
  MILESTONE_IDS,
  computeHonestOverallLevel,
  type AcademiaProblemStatus,
  type DifficultyBand,
  type LearningResourceKind,
  type MilestoneId,
} from './academiaValidation';
import {
  MistakeJournalPanel,
  type MistakeJournalPrefill,
} from './MistakeJournalPanel';
import { ProblemDrawerPanel } from './ProblemDrawerPanel';
import { ProgressAssessmentsPanel } from './ProgressAssessmentsPanel';
import { RevisionQueuePanel } from './RevisionQueuePanel';
import { TopicDetailPanel } from './TopicDetailPanel';

export type AcademiaTab = 'curriculum' | 'bank' | 'review' | 'progress';

const TAB_ORDER: readonly AcademiaTab[] = [
  'curriculum',
  'bank',
  'review',
  'progress',
] as const;

const MILESTONE_CARD_ACCENT: Readonly<Record<MilestoneId, string>> = {
  M0: 'border-l-4 border-l-amber-600/70',
  M1: 'border-l-4 border-l-teal-600/70',
  M2: 'border-l-4 border-l-indigo-600/70',
  M3: 'border-l-4 border-l-sky-600/70',
  M4: 'border-l-4 border-l-emerald-600/70',
  M5: 'border-l-4 border-l-violet-600/70',
  M6: 'border-l-4 border-l-rose-600/70',
  M7: 'border-l-4 border-l-orange-600/70',
};

export interface AcademiaViewProps {
  onOpenArena: (tab: ArenaTab) => void;
}

export function AcademiaView({ onOpenArena }: AcademiaViewProps) {
  const { access, refreshMembership } = useAuth();
  const [activeTab, setActiveTab] = useState<AcademiaTab>('curriculum');
  const [selectedMilestone, setSelectedMilestone] = useState<'all' | MilestoneId>('all');
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [selectedProblemId, setSelectedProblemId] = useState<string | null>(null);
  const [returnTopicId, setReturnTopicId] = useState<string | null>(null);
  const [topicLessons, setTopicLessons] = useState<AcademiaLessonRecord[]>([]);
  const [lessonsLoading, setLessonsLoading] = useState(false);
  const [lessonsError, setLessonsError] = useState<string | null>(null);

  // Problem bank filters
  const [bankMilestone, setBankMilestone] = useState<'all' | MilestoneId>('all');
  const [bankTopicId, setBankTopicId] = useState<'all' | string>('all');
  const [bankDifficulty, setBankDifficulty] = useState<'all' | DifficultyBand>('all');
  const [bankStatus, setBankStatus] = useState<'all' | AcademiaProblemStatus>('all');
  const [bankSearch, setBankSearch] = useState('');
  const [bankNeedsUpsolveOnly, setBankNeedsUpsolveOnly] = useState(false);
  const [pendingMistakePrefill, setPendingMistakePrefill] =
    useState<MistakeJournalPrefill | null>(null);
  const [returnProblemId, setReturnProblemId] = useState<string | null>(null);

  // Data state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [topics, setTopics] = useState<CurriculumTopicRecord[]>([]);
  const [problems, setProblems] = useState<ProblemBankItemRecord[]>([]);
  const [resources, setResources] = useState<LearningResourceRecord[]>([]);
  const [progress, setProgress] = useState<AcademiaProgressRecord[]>([]);
  const [problemStates, setProblemStates] = useState<AcademiaProblemStateRecord[]>([]);
  const [mistakes, setMistakes] = useState<MistakeLogRecord[]>([]);
  const [revisions, setRevisions] = useState<RevisionItemRecord[]>([]);
  const [assessments, setAssessments] = useState<AcademiaAssessmentRecord[]>([]);
  const [intervals, setIntervals] = useState<number[]>([
    ...DEFAULT_REVISION_INTERVALS_DAYS,
  ]);

  // Admin quick-add toggles
  const [adminForm, setAdminForm] = useState<'topic' | 'problem' | 'resource' | null>(null);
  const [editingProblemId, setEditingProblemId] = useState<string | null>(null);
  const [confirmDeleteProblemId, setConfirmDeleteProblemId] = useState<string | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);
  const [newTopicId, setNewTopicId] = useState('');
  const [newTopicMilestone, setNewTopicMilestone] = useState<MilestoneId>('M0');
  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [newTopicSummary, setNewTopicSummary] = useState('');
  const [newProbId, setNewProbId] = useState('');
  const [newProbMilestone, setNewProbMilestone] = useState<MilestoneId>('M0');
  const [newProbTopicId, setNewProbTopicId] = useState('');
  const [newProbTitle, setNewProbTitle] = useState('');
  const [newProbPlatform, setNewProbPlatform] = useState<ChallengePlatform>('cses');
  const [newProbUrl, setNewProbUrl] = useState('');
  const [newProbDifficulty, setNewProbDifficulty] = useState<DifficultyBand>('foundational');
  const [newProbGoal, setNewProbGoal] = useState('');
  const [newResId, setNewResId] = useState('');
  const [newResTopicId, setNewResTopicId] = useState('');
  const [newResTitle, setNewResTitle] = useState('');
  const [newResUrl, setNewResUrl] = useState('');
  const [newResKind, setNewResKind] = useState<LearningResourceKind>('article');

  const tabRefs = useRef<Partial<Record<AcademiaTab, HTMLButtonElement | null>>>({});

  const isActive = access.state === 'active-member';
  const uid = isActive ? access.uid : '';
  const teamId = isActive ? access.teamId : '';
  const isAdmin = isActive && access.role === 'admin';

  const loadAll = useCallback(async (silent = false) => {
    if (!uid || !teamId) return;
    if (!silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const { db } = getFirebaseClient();
      const [
        loadedTopics,
        loadedProblems,
        loadedResources,
        loadedProgress,
        loadedStates,
        loadedMistakes,
        loadedRevisions,
        loadedAssessments,
        loadedSettings,
      ] = await Promise.all([
        listCurriculumTopics(db, teamId),
        listProblemBank(db, teamId),
        listLearningResources(db, teamId),
        listAcademiaProgress(db, uid),
        listAcademiaProblemStates(db, uid),
        listMistakeLogs(db, uid),
        listRevisionItems(db, uid),
        listAcademiaAssessments(db, uid),
        getAcademiaSettings(db, uid),
      ]);
      setTopics(loadedTopics);
      setProblems(loadedProblems);
      setResources(loadedResources);
      setProgress(loadedProgress);
      setProblemStates(loadedStates);
      setMistakes(loadedMistakes);
      setRevisions(loadedRevisions);
      setAssessments(loadedAssessments);
      setIntervals(
        loadedSettings?.revisionIntervalsDays ?? [
          ...DEFAULT_REVISION_INTERVALS_DAYS,
        ],
      );
    } catch (err) {
      setError(
        getAcademiaErrorMessage(err, 'Unable to load CP Academia data.'),
      );
      if (isPermissionDeniedError(err)) {
        void refreshMembership();
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [uid, teamId, refreshMembership]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const loadTopicLessons = useCallback(
    async (topicId: string) => {
      if (!teamId || !topicId) return;
      setLessonsLoading(true);
      setLessonsError(null);
      try {
        const { db } = getFirebaseClient();
        const rows = await listTopicLessons(db, teamId, topicId, {
          includeDrafts: isAdmin,
        });
        setTopicLessons(rows);
      } catch (err) {
        setLessonsError(
          getAcademiaErrorMessage(err, 'Unable to load lesson sections.'),
        );
      } finally {
        setLessonsLoading(false);
      }
    },
    [teamId, isAdmin],
  );

  useEffect(() => {
    if (selectedTopicId) {
      void loadTopicLessons(selectedTopicId);
    } else {
      setTopicLessons([]);
      setLessonsError(null);
    }
  }, [selectedTopicId, loadTopicLessons]);

  const progressByTopicId = useMemo(
    () => new Map(progress.map((p) => [p.topicId, p])),
    [progress],
  );
  const problemStatesById = useMemo(
    () => new Map(problemStates.map((s) => [s.problemId, s])),
    [problemStates],
  );

  const dueCount = useMemo(() => {
    const now = Date.now();
    return revisions.filter((r) => isRevisionItemEffectivelyDue(r, now)).length;
  }, [revisions]);

  const filteredTopics = useMemo(
    () =>
      selectedMilestone === 'all'
        ? topics
        : topics.filter((t) => t.milestoneId === selectedMilestone),
    [topics, selectedMilestone],
  );

  const filteredProblems = useMemo(
    () =>
      filterProblemBank(problems, problemStatesById, {
        milestoneId: bankMilestone,
        topicId: bankTopicId,
        difficultyBand: bankDifficulty,
        status: bankStatus,
        search: bankSearch,
        needsUpsolveOnly: bankNeedsUpsolveOnly,
      }),
    [
      problems,
      problemStatesById,
      bankMilestone,
      bankTopicId,
      bankDifficulty,
      bankStatus,
      bankSearch,
      bankNeedsUpsolveOnly,
    ],
  );

  const groupedProblems = useMemo(
    () => groupProblemsByMilestone(filteredProblems, topics),
    [filteredProblems, topics],
  );

  const bankSummary = useMemo(
    () => computeProblemBankSummary(problems, problemStatesById),
    [problems, problemStatesById],
  );

  const selectedTopic = useMemo(
    () => topics.find((t) => t.id === selectedTopicId) ?? null,
    [topics, selectedTopicId],
  );
  const selectedProblem = useMemo(
    () => problems.find((p) => p.id === selectedProblemId) ?? null,
    [problems, selectedProblemId],
  );

  const selectAndFocusTab = (tab: AcademiaTab) => {
    setActiveTab(tab);
    setSelectedTopicId(null);
    setSelectedProblemId(null);
    tabRefs.current[tab]?.focus();
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const idx = TAB_ORDER.indexOf(activeTab);
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      selectAndFocusTab(TAB_ORDER[(idx + 1) % TAB_ORDER.length]!);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      selectAndFocusTab(
        TAB_ORDER[(idx - 1 + TAB_ORDER.length) % TAB_ORDER.length]!,
      );
    } else if (event.key === 'Home') {
      event.preventDefault();
      selectAndFocusTab(TAB_ORDER[0]!);
    } else if (event.key === 'End') {
      event.preventDefault();
      selectAndFocusTab(TAB_ORDER[TAB_ORDER.length - 1]!);
    }
  };

  const handleCreateTopic = async (event: React.FormEvent) => {
    event.preventDefault();
    setAdminFeedback(null);
    setAdminBusy(true);
    try {
      const { db } = getFirebaseClient();
      await createCurriculumTopic(
        db,
        teamId,
        uid,
        newTopicId.trim(),
        {
          milestoneId: newTopicMilestone,
          title: newTopicTitle,
          summary: newTopicSummary,
          order: topics.length,
        },
        topics.map((t) => ({ id: t.id, prerequisiteTopicIds: t.prerequisiteTopicIds })),
      );
      setNewTopicId('');
      setNewTopicTitle('');
      setNewTopicSummary('');
      setAdminForm(null);
      await loadAll(true);
    } catch (err) {
      setAdminFeedback(
        getAcademiaErrorMessage(err, 'Unable to create curriculum topic.'),
      );
    } finally {
      setAdminBusy(false);
    }
  };

  const handleCreateProblem = async (event: React.FormEvent) => {
    event.preventDefault();
    setAdminFeedback(null);
    const chosenTopic = newProbTopicId || topics[0]?.id || '';
    if (!chosenTopic) {
      setAdminFeedback('Create a curriculum topic first.');
      return;
    }
    setAdminBusy(true);
    try {
      const { db } = getFirebaseClient();
      if (editingProblemId) {
        const existing = problems.find((p) => p.id === editingProblemId);
        await updateProblemBankItem(db, teamId, editingProblemId, {
          milestoneId: newProbMilestone,
          topicIds: existing?.topicIds?.length
            ? existing.topicIds
            : [chosenTopic],
          prerequisiteTopicIds: existing?.prerequisiteTopicIds ?? [],
          title: newProbTitle,
          platform: newProbPlatform,
          externalId: existing?.externalId ?? '',
          url: newProbUrl,
          difficultyBand: newProbDifficulty,
          learningGoal: newProbGoal,
          statement: existing?.statement ?? '',
          inputSpec: existing?.inputSpec ?? '',
          outputSpec: existing?.outputSpec ?? '',
          constraints: existing?.constraints ?? '',
          sampleInput: existing?.sampleInput ?? '',
          sampleOutput: existing?.sampleOutput ?? '',
          order: existing?.order ?? problems.length,
        });
      } else {
        await createProblemBankItem(db, teamId, uid, newProbId.trim(), {
          milestoneId: newProbMilestone,
          topicIds: [chosenTopic],
          title: newProbTitle,
          platform: newProbPlatform,
          url: newProbUrl,
          difficultyBand: newProbDifficulty,
          learningGoal: newProbGoal,
          order: problems.length,
        });
      }
      setEditingProblemId(null);
      setNewProbId('');
      setNewProbTitle('');
      setNewProbUrl('');
      setNewProbGoal('');
      setAdminForm(null);
      await loadAll(true);
    } catch (err) {
      setAdminFeedback(
        getAcademiaErrorMessage(
          err,
          editingProblemId
            ? 'Unable to update problem bank item.'
            : 'Unable to create problem bank item.',
        ),
      );
    } finally {
      setAdminBusy(false);
    }
  };

  const handleCreateResource = async (event: React.FormEvent) => {
    event.preventDefault();
    setAdminFeedback(null);
    const chosenTopic = newResTopicId || topics[0]?.id || '';
    if (!chosenTopic) {
      setAdminFeedback('Create a curriculum topic first.');
      return;
    }
    setAdminBusy(true);
    try {
      const { db } = getFirebaseClient();
      await createLearningResource(db, teamId, uid, newResId.trim(), {
        topicId: chosenTopic,
        title: newResTitle,
        url: newResUrl,
        kind: newResKind,
        order: resources.length,
      });
      setNewResId('');
      setNewResTitle('');
      setNewResUrl('');
      setAdminForm(null);
      await loadAll(true);
    } catch (err) {
      setAdminFeedback(
        getAcademiaErrorMessage(err, 'Unable to create learning resource.'),
      );
    } finally {
      setAdminBusy(false);
    }
  };

  if (loading) {
    return (
      <StatePanel
        kind="loading"
        title="Loading CP Academia"
        description="Fetching shared curriculum and your private learning records."
      />
    );
  }

  if (error) {
    return (
      <StatePanel
        kind="error"
        title="Unable to load CP Academia"
        description={error}
        action={
          <Button variant="secondary" size="sm" onClick={() => void loadAll()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        }
      />
    );
  }

  if (selectedProblem) {
    const returnTopic = returnTopicId
      ? topics.find((t) => t.id === returnTopicId) ?? null
      : null;
    const relatedTopics = selectedProblem.topicIds
      .map((tid) => topics.find((t) => t.id === tid))
      .filter((t): t is CurriculumTopicRecord => t !== undefined);
    const prerequisiteReadiness = getPrerequisiteReadiness(
      selectedProblem.prerequisiteTopicIds,
      progressByTopicId,
    );
    const activeRevision = findActiveRevisionForProblem(
      revisions,
      selectedProblem.id,
    );
    const mistakeCount = countMistakesForProblem(mistakes, selectedProblem.id);
    return (
      <ProblemDrawerPanel
        problem={selectedProblem}
        state={problemStatesById.get(selectedProblem.id)}
        relatedTopics={relatedTopics}
        prerequisiteReadiness={prerequisiteReadiness}
        activeRevision={activeRevision}
        mistakeCount={mistakeCount}
        backLabel={
          returnTopic ? `Back to ${returnTopic.title}` : 'Back to Problem Bank'
        }
        onBack={() => {
          setSelectedProblemId(null);
          if (returnTopicId) {
            setSelectedTopicId(returnTopicId);
            setActiveTab('curriculum');
            setReturnTopicId(null);
          }
        }}
        onOpenTopic={(topicId) => {
          setReturnTopicId(null);
          setSelectedProblemId(null);
          setSelectedTopicId(topicId);
          setActiveTab('curriculum');
        }}
        onOpenReview={(problemId) => {
          setReturnProblemId(problemId);
          setSelectedProblemId(null);
          setActiveTab('review');
        }}
        onLogMistake={(topicId, problemId) => {
          setReturnProblemId(problemId);
          setPendingMistakePrefill({ topicId, problemId });
          setSelectedProblemId(null);
          setActiveTab('review');
        }}
        onSaveState={async (input) => {
          const { db } = getFirebaseClient();
          await upsertAcademiaProblemState(db, uid, selectedProblem.id, input);
          await loadAll(true);
        }}
        onAddToRevision={async (topicId, problemId) => {
          const { db } = getFirebaseClient();
          await createRevisionItem(db, uid, { topicId, problemId }, intervals);
          await loadAll(true);
        }}
        onOpenIndividualPractice={() => onOpenArena('individual')}
      />
    );
  }

  if (selectedTopic) {
    return (
      <TopicDetailPanel
        topic={selectedTopic}
        allTopics={topics}
        resources={resources}
        problems={problems}
        lessons={topicLessons}
        lessonsLoading={lessonsLoading}
        lessonsError={lessonsError}
        progress={progressByTopicId.get(selectedTopic.id)}
        problemStatesById={problemStatesById}
        assessments={assessments}
        isAdmin={isAdmin}
        onBack={() => setSelectedTopicId(null)}
        onSelectProblem={(problemId) => {
          setReturnTopicId(selectedTopic.id);
          setSelectedTopicId(null);
          setSelectedProblemId(problemId);
          setActiveTab('bank');
        }}
        onOpenArena={onOpenArena}
        onOpenReviewTab={() => {
          setSelectedTopicId(null);
          setActiveTab('review');
        }}
        onOpenProgressTab={() => {
          setSelectedTopicId(null);
          setActiveTab('progress');
        }}
        onRetryLessons={() => void loadTopicLessons(selectedTopic.id)}
        onToggleLessonPublish={async (lesson) => {
          const { db } = getFirebaseClient();
          await updateTopicLesson(db, teamId, selectedTopic.id, lesson.id, {
            sectionType: lesson.sectionType,
            heading: lesson.heading,
            body: lesson.body,
            codeSnippet: lesson.codeSnippet,
            codeLanguage: lesson.codeLanguage,
            referenceUrls: lesson.referenceUrls,
            order: lesson.order,
            contentVersion: lesson.contentVersion,
            publicationStatus:
              lesson.publicationStatus === 'published' ? 'draft' : 'published',
          });
          await loadTopicLessons(selectedTopic.id);
        }}
        onDeleteLesson={async (lessonId) => {
          const { db } = getFirebaseClient();
          await deleteTopicLesson(db, teamId, selectedTopic.id, lessonId);
          await loadTopicLessons(selectedTopic.id);
        }}
        onSaveProgress={async (input) => {
          const { db } = getFirebaseClient();
          await upsertAcademiaProgress(db, uid, selectedTopic.id, input);
          await loadAll(true);
        }}
        onUpdateTopic={async (topicId, input) => {
          const { db } = getFirebaseClient();
          await updateCurriculumTopic(
            db,
            teamId,
            topicId,
            input,
            topics.map((t) => ({ id: t.id, prerequisiteTopicIds: t.prerequisiteTopicIds })),
          );
          await loadAll(true);
        }}
        onDeleteTopic={async (topicId) => {
          const { db } = getFirebaseClient();
          await deleteCurriculumTopic(db, teamId, topicId);
          setSelectedTopicId(null);
          await loadAll(true);
        }}
        onUpdateResource={async (resourceId, input) => {
          const { db } = getFirebaseClient();
          await updateLearningResource(db, teamId, resourceId, input);
          await loadAll(true);
        }}
        onDeleteResource={async (resourceId) => {
          const { db } = getFirebaseClient();
          await deleteLearningResource(db, teamId, resourceId);
          await loadAll(true);
        }}
      />
    );
  }

  const nextTopic =
    topics.find((t) => {
      const p = progressByTopicId.get(t.id);
      return !p || p.overallLevel < 3;
    }) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-subtle pb-4">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
            Structured Learning Path
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-content-primary">
            CP Academia
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-content-secondary">
            Curated M0–M7 curriculum with guided reading, private mastery tracking, mistake journal, and spaced revision.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-content-secondary">
          <StatusBadge tone={dueCount > 0 ? 'warning' : 'neutral'}>
            {dueCount} due for review
          </StatusBadge>
          {nextTopic ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setActiveTab('curriculum');
                setSelectedTopicId(nextTopic.id);
              }}
            >
              Continue: {nextTopic.milestoneId}
            </Button>
          ) : null}
        </div>
      </div>

      <div
        role="tablist"
        aria-label="CP Academia sections"
        onKeyDown={handleTabKeyDown}
        className="flex w-full flex-wrap gap-1 rounded-control border border-line-subtle bg-surface-1 p-1 sm:inline-flex sm:w-auto"
      >
        {(
          [
            { id: 'curriculum', label: 'Curriculum', icon: BookOpen },
            { id: 'bank', label: 'Problem Bank', icon: Code2 },
            { id: 'review', label: 'Review & Mistakes', icon: ClipboardCheck },
            { id: 'progress', label: 'My Progress', icon: BarChart3 },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[id] = el;
              }}
              type="button"
              role="tab"
              id={`academia-tab-${id}`}
              tabIndex={active ? 0 : -1}
              aria-selected={active}
              aria-controls="academia-panel"
              onClick={() => {
                setActiveTab(id);
                setSelectedTopicId(null);
                setSelectedProblemId(null);
              }}
              className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-medium transition-colors sm:flex-none sm:text-sm ${
                active
                  ? 'bg-accent-subtle text-content-primary ring-1 ring-inset ring-accent/30'
                  : 'text-content-secondary hover:bg-surface-2 hover:text-content-primary'
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 shrink-0 ${
                  active ? 'text-accent' : 'text-content-muted'
                }`}
                aria-hidden="true"
              />
              <span className="whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </div>

      <div
        id="academia-panel"
        role="tabpanel"
        aria-labelledby={`academia-tab-${activeTab}`}
        className="space-y-5"
      >
        {activeTab === 'curriculum' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                <Button
                  variant={selectedMilestone === 'all' ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => setSelectedMilestone('all')}
                >
                  All (M0–M7)
                </Button>
                {MILESTONE_IDS.map((mId) => (
                  <Button
                    key={mId}
                    variant={selectedMilestone === mId ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => setSelectedMilestone(mId)}
                  >
                    {mId}
                  </Button>
                ))}
              </div>
              {isAdmin ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setAdminFeedback(null);
                      setAdminForm(adminForm === 'topic' ? null : 'topic');
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add topic
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setAdminFeedback(null);
                      setAdminForm(adminForm === 'resource' ? null : 'resource');
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add resource
                  </Button>
                </div>
              ) : null}
            </div>

            {isAdmin && adminForm === 'topic' ? (
              <form
                onSubmit={(e) => void handleCreateTopic(e)}
                className="space-y-3 rounded-card border border-line-subtle bg-surface-1 p-4"
              >
                <h2 className="text-sm font-semibold text-content-primary">
                  Add Curriculum Topic (Admin)
                </h2>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="Topic ID"
                    placeholder="e.g. m0-basics"
                    value={newTopicId}
                    onChange={(e) => setNewTopicId(e.target.value)}
                    required
                  />
                  <Select
                    label="Milestone"
                    value={newTopicMilestone}
                    onChange={(e) =>
                      setNewTopicMilestone(e.target.value as MilestoneId)
                    }
                  >
                    {MILESTONE_IDS.map((mId) => (
                      <option key={mId} value={mId}>
                        {mId} — {MILESTONE_CATALOG[mId].title}
                      </option>
                    ))}
                  </Select>
                  <Input
                    label="Title"
                    placeholder="Topic title"
                    value={newTopicTitle}
                    onChange={(e) => setNewTopicTitle(e.target.value)}
                    required
                  />
                </div>
                <Textarea
                  label="Summary"
                  rows={2}
                  placeholder="Summary and learning goals"
                  value={newTopicSummary}
                  onChange={(e) => setNewTopicSummary(e.target.value)}
                  required
                />
                {adminFeedback ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {adminFeedback}
                  </p>
                ) : null}
                <div className="flex justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setAdminForm(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    type="submit"
                    disabled={adminBusy}
                  >
                    {adminBusy ? 'Saving...' : 'Create topic'}
                  </Button>
                </div>
              </form>
            ) : null}

            {isAdmin && adminForm === 'resource' ? (
              <form
                onSubmit={(e) => void handleCreateResource(e)}
                className="space-y-3 rounded-card border border-line-subtle bg-surface-1 p-4"
              >
                <h2 className="text-sm font-semibold text-content-primary">
                  Add Learning Resource (Admin)
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <Input
                    label="Resource ID"
                    placeholder="Resource ID"
                    value={newResId}
                    onChange={(e) => setNewResId(e.target.value)}
                    required
                  />
                  <Select
                    label="Topic"
                    value={newResTopicId || topics[0]?.id || ''}
                    onChange={(e) => setNewResTopicId(e.target.value)}
                  >
                    {topics.length === 0 ? (
                      <option value="">No topics yet</option>
                    ) : (
                      topics.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.milestoneId} — {t.title}
                        </option>
                      ))
                    )}
                  </Select>
                  <Select
                    label="Kind"
                    value={newResKind}
                    onChange={(e) =>
                      setNewResKind(e.target.value as LearningResourceKind)
                    }
                  >
                    {LEARNING_RESOURCE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </Select>
                  <Input
                    label="Title"
                    placeholder="Title"
                    value={newResTitle}
                    onChange={(e) => setNewResTitle(e.target.value)}
                    required
                  />
                  <Input
                    label="URL"
                    placeholder="https://..."
                    value={newResUrl}
                    onChange={(e) => setNewResUrl(e.target.value)}
                    required
                    className="sm:col-span-2"
                  />
                </div>
                {adminFeedback ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {adminFeedback}
                  </p>
                ) : null}
                <div className="flex justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setAdminForm(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    type="submit"
                    disabled={adminBusy}
                  >
                    {adminBusy ? 'Saving...' : 'Create resource'}
                  </Button>
                </div>
              </form>
            ) : null}

            {filteredTopics.length === 0 ? (
              <StatePanel
                kind="empty"
                title="No curriculum topics available yet"
                description="Shared M0–M7 curriculum topics have not been added for this team yet. You can still use Review & Mistakes, My Progress, and Arena while curriculum topics are prepared."
              />
            ) : (
              <div className="grid gap-3.5 md:grid-cols-2">
                {filteredTopics.map((topic) => {
                  const prog = progressByTopicId.get(topic.id);
                  const level = prog?.overallLevel ?? 0;
                  const prereqTitles = topic.prerequisiteTopicIds.map(
                    (id) => topics.find((t) => t.id === id)?.title ?? id,
                  );
                  return (
                    <article
                      key={topic.id}
                      className={`flex flex-col justify-between gap-3 rounded-card border border-line-subtle bg-surface-1 p-4 shadow-panel transition-colors hover:border-line-strong ${MILESTONE_CARD_ACCENT[topic.milestoneId]}`}
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusBadge tone="accent">
                            {topic.milestoneId}
                          </StatusBadge>
                          <StatusBadge
                            tone={
                              level >= 3
                                ? 'success'
                                : level === 1
                                  ? 'warning'
                                  : 'neutral'
                            }
                          >
                            {MASTERY_LEVEL_LABELS[level]}
                          </StatusBadge>
                        </div>
                        <h3 className="text-base font-semibold text-content-primary break-words">
                          {topic.title}
                        </h3>
                        <p className="text-sm leading-relaxed text-content-secondary">
                          {topic.summary}
                        </p>
                        {prereqTitles.length > 0 ? (
                          <p className="text-xs text-content-muted">
                            Prerequisites: {prereqTitles.join(' · ')}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex justify-end">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setSelectedTopicId(topic.id)}
                        >
                          Open topic
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <section className="rounded-card border border-line-subtle bg-surface-1 p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-content-muted">
                Curriculum Learning Path
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-content-secondary">
                Core sequence: <strong>M0 → M1 → M2 → M3 → M4</strong>.{' '}
                <strong>M5</strong> builds on M1–M3,{' '}
                <strong>M6</strong> (Graphs &amp; Trees) follows M5, and{' '}
                <strong>M7</strong> (Dynamic Programming) follows M4. M6 and M7 can be studied in parallel once their prerequisites are met.
              </p>
            </section>
          </>
        ) : null}

        {activeTab === 'bank' ? (
          <>
            {problems.length > 0 ? (
              <div
                aria-label="Personal problem progress summary"
                className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-control border border-line-subtle bg-surface-1 px-3.5 py-2 text-xs text-content-secondary"
              >
                <span>
                  Solved independently:{' '}
                  <strong className="font-semibold text-success">
                    {bankSummary.solvedIndependently}
                  </strong>
                </span>
                <span>
                  Solved with assistance:{' '}
                  <strong className="font-semibold text-warning">
                    {bankSummary.solvedAssisted}
                  </strong>
                </span>
                <span>
                  Needs upsolve:{' '}
                  <strong className="font-semibold text-danger">
                    {bankSummary.needsUpsolve}
                  </strong>
                </span>
              </div>
            ) : null}

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-end justify-between gap-2.5">
                <div className="flex flex-1 flex-wrap items-end gap-2">
                  <Input
                    label="Search"
                    aria-label="Search problems"
                    placeholder="Title, ID, CSES #, or goal..."
                    value={bankSearch}
                    onChange={(e) => setBankSearch(e.target.value)}
                    className="w-full min-w-[200px] sm:max-w-xs"
                  />
                  <Button
                    variant={bankNeedsUpsolveOnly ? 'primary' : 'secondary'}
                    size="sm"
                    aria-pressed={bankNeedsUpsolveOnly}
                    onClick={() => setBankNeedsUpsolveOnly((v) => !v)}
                    className="min-h-[38px]"
                  >
                    Needs upsolve
                  </Button>
                </div>
                {isAdmin ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="min-h-[38px]"
                    onClick={() => {
                      setAdminFeedback(null);
                      setEditingProblemId(null);
                      setNewProbId('');
                      setNewProbTitle('');
                      setNewProbUrl('');
                      setNewProbGoal('');
                      setAdminForm(adminForm === 'problem' ? null : 'problem');
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add problem
                  </Button>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <Select
                  label="Milestone"
                  value={bankMilestone}
                  onChange={(e) =>
                    setBankMilestone(e.target.value as 'all' | MilestoneId)
                  }
                >
                  <option value="all">All milestones</option>
                  {MILESTONE_IDS.map((mId) => (
                    <option key={mId} value={mId}>
                      {mId}
                    </option>
                  ))}
                </Select>
                <Select
                  label="Topic"
                  value={bankTopicId}
                  onChange={(e) => setBankTopicId(e.target.value)}
                >
                  <option value="all">All topics</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.milestoneId} — {t.title}
                    </option>
                  ))}
                </Select>
                <Select
                  label="Difficulty"
                  value={bankDifficulty}
                  onChange={(e) =>
                    setBankDifficulty(e.target.value as 'all' | DifficultyBand)
                  }
                >
                  <option value="all">All difficulties</option>
                  {DIFFICULTY_BANDS.map((d) => (
                    <option key={d} value={d}>
                      {DIFFICULTY_BAND_LABELS[d]}
                    </option>
                  ))}
                </Select>
                <Select
                  label="My status"
                  value={bankStatus}
                  onChange={(e) =>
                    setBankStatus(
                      e.target.value as 'all' | AcademiaProblemStatus,
                    )
                  }
                >
                  <option value="all">All statuses</option>
                  {ACADEMIA_PROBLEM_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {PROBLEM_STATUS_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {isAdmin && adminForm === 'problem' ? (
              <form
                onSubmit={(e) => void handleCreateProblem(e)}
                className="space-y-3 rounded-card border border-line-subtle bg-surface-1 p-4"
              >
                <h2 className="text-sm font-semibold text-content-primary">
                  {editingProblemId ? 'Edit Curated Problem (Admin)' : 'Add Curated Problem (Admin)'}
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <Input
                    label="Problem ID"
                    placeholder="Problem ID"
                    value={newProbId}
                    onChange={(e) => setNewProbId(e.target.value)}
                    disabled={Boolean(editingProblemId)}
                    required
                  />
                  <Select
                    label="Milestone"
                    value={newProbMilestone}
                    onChange={(e) =>
                      setNewProbMilestone(e.target.value as MilestoneId)
                    }
                  >
                    {MILESTONE_IDS.map((mId) => (
                      <option key={mId} value={mId}>
                        {mId}
                      </option>
                    ))}
                  </Select>
                  <Select
                    label="Topic"
                    value={newProbTopicId || topics[0]?.id || ''}
                    onChange={(e) => setNewProbTopicId(e.target.value)}
                  >
                    {topics.length === 0 ? (
                      <option value="">No topics yet</option>
                    ) : (
                      topics.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.milestoneId} — {t.title}
                        </option>
                      ))
                    )}
                  </Select>
                  <Input
                    label="Title"
                    placeholder="Problem title"
                    value={newProbTitle}
                    onChange={(e) => setNewProbTitle(e.target.value)}
                    required
                  />
                  <Select
                    label="Platform"
                    value={newProbPlatform}
                    onChange={(e) =>
                      setNewProbPlatform(e.target.value as ChallengePlatform)
                    }
                  >
                    {CHALLENGE_PLATFORMS.map((pl) => (
                      <option key={pl} value={pl}>
                        {pl}
                      </option>
                    ))}
                  </Select>
                  <Select
                    label="Difficulty"
                    value={newProbDifficulty}
                    onChange={(e) =>
                      setNewProbDifficulty(e.target.value as DifficultyBand)
                    }
                  >
                    {DIFFICULTY_BANDS.map((d) => (
                      <option key={d} value={d}>
                        {DIFFICULTY_BAND_LABELS[d]}
                      </option>
                    ))}
                  </Select>
                  <Input
                    label="Problem URL (optional)"
                    placeholder="https://... (optional)"
                    value={newProbUrl}
                    onChange={(e) => setNewProbUrl(e.target.value)}
                    className="sm:col-span-2 lg:col-span-3"
                  />
                </div>
                <Input
                  label="Learning goal"
                  placeholder="Concise learning goal (1–300 chars)"
                  value={newProbGoal}
                  onChange={(e) => setNewProbGoal(e.target.value)}
                  required
                />
                {adminFeedback ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {adminFeedback}
                  </p>
                ) : null}
                <div className="flex justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditingProblemId(null);
                      setAdminForm(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    type="submit"
                    disabled={adminBusy}
                  >
                    {adminBusy
                      ? 'Saving...'
                      : editingProblemId
                        ? 'Save problem'
                        : 'Create problem'}
                  </Button>
                </div>
              </form>
            ) : null}

            {groupedProblems.length === 0 ? (
              <StatePanel
                kind="empty"
                title={
                  problems.length === 0
                    ? 'No problem bank items populated yet'
                    : 'No matching problems'
                }
                description={
                  problems.length === 0
                    ? 'The curated problem bank has not been added yet. Once available, problems will appear here with private status and upsolve tracking.'
                    : 'Try clearing your search or filters to view other problems.'
                }
              />
            ) : (
              <div className="space-y-5">
                {groupedProblems.map((group) => (
                  <section
                    key={group.milestoneId}
                    aria-label={`${group.milestoneId} problems`}
                    className="space-y-2.5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line-subtle pb-1.5">
                      <h2 className="text-sm font-semibold text-content-primary">
                        {group.milestoneId} — {MILESTONE_CATALOG[group.milestoneId].title}
                      </h2>
                      <span className="text-xs text-content-muted">
                        {group.problems.length}{' '}
                        {group.problems.length === 1 ? 'problem' : 'problems'}
                      </span>
                    </div>
                    <ul className="space-y-2.5">
                      {group.problems.map((problem) => {
                        const state = problemStatesById.get(problem.id);
                        const host = extractProblemHostname(problem.url);
                        return (
                          <li
                            key={problem.id}
                            className={`flex flex-wrap items-center justify-between gap-3 rounded-card border border-line-subtle bg-surface-1 p-4 transition-colors hover:border-line-strong ${MILESTONE_CARD_ACCENT[problem.milestoneId]}`}
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <StatusBadge tone="accent">
                                  {problem.milestoneId}
                                </StatusBadge>
                                <StatusBadge tone="neutral">
                                  {problem.platform.toUpperCase()}
                                </StatusBadge>
                                <StatusBadge tone="info">
                                  {DIFFICULTY_BAND_LABELS[problem.difficultyBand]}
                                </StatusBadge>
                                <StatusBadge
                                  tone={
                                    state?.status === 'solved_independently'
                                      ? 'success'
                                      : state?.status === 'solved_with_hint' ||
                                          state?.status === 'solved_after_editorial'
                                        ? 'warning'
                                        : 'neutral'
                                  }
                                >
                                  {PROBLEM_STATUS_LABELS[state?.status ?? 'not_started']}
                                </StatusBadge>
                                {state && state.assistanceType !== 'none' ? (
                                  <StatusBadge tone="warning">
                                    {ASSISTANCE_TYPE_LABELS[state.assistanceType]}
                                  </StatusBadge>
                                ) : null}
                                {state?.needsUpsolve ? (
                                  <StatusBadge tone="danger">Needs upsolve</StatusBadge>
                                ) : null}
                              </div>
                              <p className="text-sm font-semibold text-content-primary break-words">
                                {problem.title}
                              </p>
                              <p className="text-xs text-content-secondary">
                                {problem.learningGoal}
                                {problem.purposeRole
                                  ? ` · ${PURPOSE_ROLE_LABELS[problem.purposeRole]}`
                                  : ''}
                                {formatTargetMinutes(problem.targetMinutes)
                                  ? ` · ${formatTargetMinutes(problem.targetMinutes)}`
                                  : ''}
                                {host ? ` · ${host}` : ''}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isAdmin ? (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`Edit problem ${problem.title}`}
                                    onClick={() => {
                                      setAdminFeedback(null);
                                      setEditingProblemId(problem.id);
                                      setNewProbId(problem.id);
                                      setNewProbMilestone(problem.milestoneId);
                                      setNewProbTopicId(problem.topicIds[0] ?? '');
                                      setNewProbTitle(problem.title);
                                      setNewProbPlatform(problem.platform);
                                      setNewProbUrl(problem.url);
                                      setNewProbDifficulty(problem.difficultyBand);
                                      setNewProbGoal(problem.learningGoal);
                                      setAdminForm('problem');
                                    }}
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </Button>
                                  {confirmDeleteProblemId === problem.id ? (
                                    <>
                                      <Button
                                        variant="danger"
                                        size="sm"
                                        disabled={adminBusy}
                                        onClick={async () => {
                                          setAdminBusy(true);
                                          try {
                                            const { db } = getFirebaseClient();
                                            await deleteProblemBankItem(db, teamId, problem.id);
                                            setConfirmDeleteProblemId(null);
                                            await loadAll(true);
                                          } finally {
                                            setAdminBusy(false);
                                          }
                                        }}
                                      >
                                        Confirm
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => setConfirmDeleteProblemId(null)}
                                      >
                                        Cancel
                                      </Button>
                                    </>
                                  ) : (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      aria-label={`Delete problem ${problem.title}`}
                                      onClick={() => setConfirmDeleteProblemId(problem.id)}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Button>
                                  )}
                                </>
                              ) : null}
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setSelectedProblemId(problem.id)}
                              >
                                Open
                              </Button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </>
        ) : null}

        {activeTab === 'review' ? (
          <div className="space-y-8">
            {returnProblemId ? (
              <div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedProblemId(returnProblemId);
                    setReturnProblemId(null);
                    setActiveTab('bank');
                  }}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Return to{' '}
                  {problems.find((p) => p.id === returnProblemId)?.title ?? 'problem'}
                </Button>
              </div>
            ) : null}
            <RevisionQueuePanel
              items={revisions}
              topics={topics}
              problems={problems}
              configuredIntervals={intervals}
              onRecordReview={async (itemId, outcome) => {
                const { db } = getFirebaseClient();
                await recordRevisionReview(db, uid, itemId, outcome, intervals);
                await loadAll(true);
              }}
              onSnooze={async (itemId, snoozeDays) => {
                const { db } = getFirebaseClient();
                await snoozeRevisionItem(db, uid, itemId, snoozeDays);
                await loadAll(true);
              }}
              onUpdateDueDate={async (itemId, dueAtMs) => {
                const { db } = getFirebaseClient();
                await updateRevisionDueDate(db, uid, itemId, dueAtMs);
                await loadAll(true);
              }}
              onComplete={async (itemId) => {
                const { db } = getFirebaseClient();
                await completeRevisionItem(db, uid, itemId);
                await loadAll(true);
              }}
              onReopen={async (itemId) => {
                const { db } = getFirebaseClient();
                await reopenRevisionItem(db, uid, itemId);
                await loadAll(true);
              }}
              onDelete={async (itemId) => {
                const { db } = getFirebaseClient();
                await deleteRevisionItem(db, uid, itemId);
                await loadAll(true);
              }}
              onSaveIntervals={async (nextIntervals) => {
                const { db } = getFirebaseClient();
                await upsertAcademiaSettings(db, uid, {
                  revisionIntervalsDays: nextIntervals,
                });
                setIntervals(nextIntervals);
              }}
              onOpenTopic={(topicId) => {
                setActiveTab('curriculum');
                setSelectedTopicId(topicId);
              }}
              onOpenProblem={(problemId) => {
                setReturnTopicId(null);
                setActiveTab('bank');
                setSelectedProblemId(problemId);
              }}
            />

            <MistakeJournalPanel
              mistakes={mistakes}
              topics={topics}
              problems={problems}
              prefill={pendingMistakePrefill}
              onPrefillConsumed={() => setPendingMistakePrefill(null)}
              onCreate={async (input) => {
                const { db } = getFirebaseClient();
                await createMistakeLog(db, uid, input);
                await loadAll(true);
              }}
              onUpdate={async (entryId, input) => {
                const { db } = getFirebaseClient();
                await updateMistakeLog(db, uid, entryId, input);
                await loadAll(true);
              }}
              onDelete={async (entryId) => {
                const { db } = getFirebaseClient();
                await deleteMistakeLog(db, uid, entryId);
                await loadAll(true);
              }}
              onOpenTopic={(topicId) => {
                setActiveTab('curriculum');
                setSelectedTopicId(topicId);
              }}
              onOpenProblem={(problemId) => {
                setReturnTopicId(null);
                setActiveTab('bank');
                setSelectedProblemId(problemId);
              }}
            />
          </div>
        ) : null}

        {activeTab === 'progress' ? (
          <ProgressAssessmentsPanel
            topics={topics}
            problems={problems}
            progressByTopicId={progressByTopicId}
            problemStatesById={problemStatesById}
            assessments={assessments}
            onCreateAssessment={async (input) => {
              const { db } = getFirebaseClient();
              await createAcademiaAssessment(db, uid, input);
              await loadAll(true);
            }}
            onDeleteAssessment={async (assessmentId) => {
              const { db } = getFirebaseClient();
              await deleteAcademiaAssessment(db, uid, assessmentId);
              await loadAll(true);
            }}
            onApplyAssessmentToTopic={async (
              topicId,
              dimensions,
              assistedOnly,
              status,
            ) => {
              const { db } = getFirebaseClient();
              const overallLevel = computeHonestOverallLevel(
                dimensions,
                assistedOnly,
              );
              await upsertAcademiaProgress(db, uid, topicId, {
                dimensions,
                overallLevel,
                status,
                privateNote: progressByTopicId.get(topicId)?.privateNote ?? '',
              });
              await loadAll(true);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

export default AcademiaView;
