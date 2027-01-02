import { Check, Copy, ExternalLink, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { CodeEditor } from '../challenges/CodeEditor';
import {
  isSolutionLanguage,
  type SolutionLanguage,
} from '../challenges/challengeValidation';
import { extractProblemHostname } from '../practice/practiceHelpers';
import type { AcademiaLessonRecord } from './academiaLessonService';
import {
  LESSON_SECTION_LABELS,
  parseSafeInlineSegments,
  parseSafeLessonBlocks,
} from './academiaLessonValidation';

export interface LessonRendererProps {
  lessons: readonly AcademiaLessonRecord[];
  loading: boolean;
  error: string | null;
  isAdmin: boolean;
  onRetry?: () => void;
  onTogglePublish?: (lesson: AcademiaLessonRecord) => Promise<void>;
  onDeleteLesson?: (lessonId: string) => Promise<void>;
}

function SafeInline({ text }: { text: string }) {
  const segments = parseSafeInlineSegments(text);
  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.kind === 'code') {
          return (
            <code
              key={idx}
              className="academia-book-inline-code rounded border px-1.5 py-0.5 text-[0.84em]"
            >
              {seg.value}
            </code>
          );
        }
        if (seg.kind === 'bold') {
          return (
            <strong
              key={idx}
              className="font-semibold text-[rgb(var(--book-ink))]"
            >
              {seg.value}
            </strong>
          );
        }
        if (seg.kind === 'italic') {
          return (
            <em key={idx} className="italic text-[rgb(var(--book-accent))]">
              {seg.value}
            </em>
          );
        }
        return <span key={idx}>{seg.value}</span>;
      })}
    </>
  );
}

function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => void handleCopy()}
      aria-label="Copy code snippet"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
          Copied
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          Copy
        </>
      )}
    </Button>
  );
}

function SafeLessonBody({ body }: { body: string }) {
  const blocks = parseSafeLessonBlocks(body);
  return (
    <div className="academia-book-prose space-y-4">
      {blocks.map((block, idx) => {
        switch (block.kind) {
          case 'heading':
            return block.level === 2 ? (
              <h4
                key={idx}
                className="academia-book-heading border-b border-[rgb(var(--book-border))] pb-1.5 pt-3 text-lg font-semibold"
              >
                <SafeInline text={block.text} />
              </h4>
            ) : (
              <h5
                key={idx}
                className="academia-book-heading pt-2 text-[1.02rem] font-semibold"
              >
                <SafeInline text={block.text} />
              </h5>
            );
          case 'paragraph':
            return (
              <p key={idx} className="break-words">
                <SafeInline text={block.text} />
              </p>
            );
          case 'callout':
            return (
              <aside
                key={idx}
                className="academia-book-callout rounded-r-control border px-4 py-3 text-[0.95rem] leading-relaxed"
              >
                <SafeInline text={block.text} />
              </aside>
            );
          case 'unordered_list':
            return (
              <ul key={idx} className="list-disc space-y-1.5 pl-6">
                {block.items.map((item, j) => (
                  <li key={j} className="break-words">
                    <SafeInline text={item} />
                  </li>
                ))}
              </ul>
            );
          case 'ordered_list':
            return (
              <ol key={idx} className="list-decimal space-y-1.5 pl-6">
                {block.items.map((item, j) => (
                  <li key={j} className="break-words">
                    <SafeInline text={item} />
                  </li>
                ))}
              </ol>
            );
          case 'code': {
            const lang: SolutionLanguage = isSolutionLanguage(block.language)
              ? block.language
              : 'cpp';
            return (
              <div
                key={idx}
                className="not-prose overflow-hidden rounded-control border border-[rgb(var(--book-border))] bg-[rgb(var(--book-code-bg))] font-sans text-sm"
              >
                <div className="flex items-center justify-between border-b border-[rgb(var(--book-border))] bg-surface-1 px-3 py-1">
                  <span className="font-mono text-xs text-content-muted">
                    {lang}
                  </span>
                  <CopyCodeButton code={block.code} />
                </div>
                <CodeEditor
                  value={block.code}
                  language={lang}
                  readOnly
                  ariaLabel="Lesson code block"
                />
              </div>
            );
          }
        }
      })}
    </div>
  );
}

export function LessonRenderer({
  lessons,
  loading,
  error,
  isAdmin,
  onRetry,
  onTogglePublish,
  onDeleteLesson,
}: LessonRendererProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);

  if (loading) {
    return (
      <StatePanel
        kind="loading"
        title="Loading lesson sections"
        description="Fetching structured lesson material for this topic."
      />
    );
  }

  if (error) {
    return (
      <StatePanel
        kind="error"
        title="Unable to load lesson content"
        description={error}
        action={
          onRetry ? (
            <Button variant="secondary" size="sm" onClick={onRetry}>
              Retry
            </Button>
          ) : undefined
        }
      />
    );
  }

  if (lessons.length === 0) {
    return (
      <StatePanel
        kind="empty"
        title="No published lesson sections yet"
        description="Structured lesson content for this topic has not been authored and published yet. You can still review curated resources, related problems, and Arena practice below."
      />
    );
  }

  return (
    <div className="space-y-5">
      <nav
        aria-label="Lesson section navigation"
        className="flex flex-wrap gap-1.5 rounded-card border border-[rgb(var(--book-border))] bg-[rgb(var(--book-bg))] p-2.5"
      >
        {lessons.map((lesson, idx) => {
          const isSelected = activeSectionId === lesson.id;
          return (
            <a
              key={lesson.id}
              href={`#lesson-section-${lesson.id}`}
              onClick={() => setActiveSectionId(lesson.id)}
              className={`inline-flex items-center gap-1.5 rounded-control border px-2.5 py-1 text-xs font-medium transition-colors ${
                isSelected
                  ? 'border-[rgb(var(--book-accent))] bg-[rgb(var(--book-accent-subtle))] text-[rgb(var(--book-ink))]'
                  : 'border-[rgb(var(--book-border))] bg-surface-1/80 text-[rgb(var(--book-ink-secondary))] hover:border-[rgb(var(--book-accent))]/60 hover:text-[rgb(var(--book-ink))]'
              }`}
            >
              <span className="font-mono text-[10px] text-[rgb(var(--book-accent))]">
                {String(idx + 1).padStart(2, '0')}
              </span>
              {LESSON_SECTION_LABELS[lesson.sectionType]}
            </a>
          );
        })}
      </nav>

      {lessons.map((lesson, idx) => {
        const isBusy = busyId === lesson.id;
        return (
          <article
            key={lesson.id}
            id={`lesson-section-${lesson.id}`}
            className="academia-book-page space-y-5 rounded-card border px-5 py-6 sm:px-8 sm:py-7"
          >
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[rgb(var(--book-border))] pb-4">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-control bg-[rgb(var(--book-accent-subtle))] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-[rgb(var(--book-accent))]">
                    {String(idx + 1).padStart(2, '0')} · {LESSON_SECTION_LABELS[lesson.sectionType]}
                  </span>
                  {lesson.publicationStatus === 'draft' ? (
                    <StatusBadge tone="warning">Draft</StatusBadge>
                  ) : null}
                  {isAdmin ? (
                    <span className="text-[11px] text-[rgb(var(--book-ink-muted))]">
                      v{lesson.contentVersion}
                    </span>
                  ) : null}
                </div>
                <h3 className="academia-book-heading text-xl font-semibold leading-snug break-words sm:text-[1.35rem]">
                  {lesson.heading}
                </h3>
              </div>

              {isAdmin ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {onTogglePublish ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyId(lesson.id);
                        try {
                          await onTogglePublish(lesson);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                    >
                      {lesson.publicationStatus === 'published'
                        ? 'Unpublish'
                        : 'Publish'}
                    </Button>
                  ) : null}
                  {onDeleteLesson ? (
                    confirmDeleteId === lesson.id ? (
                      <>
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyId(lesson.id);
                            try {
                              await onDeleteLesson(lesson.id);
                              setConfirmDeleteId(null);
                            } finally {
                              setBusyId(null);
                            }
                          }}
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
                        aria-label={`Delete lesson ${lesson.heading}`}
                        onClick={() => setConfirmDeleteId(lesson.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    )
                  ) : null}
                </div>
              ) : null}
            </header>

            <SafeLessonBody body={lesson.body} />

            {lesson.codeSnippet ? (
              <div className="overflow-hidden rounded-control border border-[rgb(var(--book-border))] bg-[rgb(var(--book-code-bg))] font-sans">
                <div className="flex items-center justify-between border-b border-[rgb(var(--book-border))] bg-surface-1 px-3 py-1.5">
                  <span className="font-mono text-xs font-medium uppercase tracking-wide text-content-muted">
                    {lesson.codeLanguage}
                  </span>
                  <CopyCodeButton code={lesson.codeSnippet} />
                </div>
                <CodeEditor
                  value={lesson.codeSnippet}
                  language={lesson.codeLanguage}
                  readOnly
                  ariaLabel={`Code example for ${lesson.heading}`}
                />
              </div>
            ) : null}

            {lesson.referenceUrls.length > 0 ? (
              <footer className="border-t border-[rgb(var(--book-border))] pt-3.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[rgb(var(--book-ink-muted))]">
                  Further Reading
                </h4>
                <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                  {lesson.referenceUrls.map((url) => {
                    const host = extractProblemHostname(url);
                    return (
                      <li key={url}>
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[rgb(var(--book-accent))] hover:underline break-all"
                        >
                          {host ?? url}
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </footer>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
