/**
 * Pure types, schema constants, validators, and safe Markdown-like block parser
 * for CP Academia structured topic lessons (Option B: Firestore subcollection).
 *
 * Security & dependency boundary:
 * - Zero Firebase, React, or I/O imports.
 * - Never executes HTML or returns raw HTML strings.
 * - Client validation does NOT replace Firestore Security Rules.
 */

import {
  isSolutionLanguage,
  type SolutionLanguage,
} from '../challenges/challengeValidation';
import {
  isValidAcademiaUrl,
  validateAcademiaText,
} from './academiaValidation';

export type LessonSectionType =
  | 'concept'
  | 'intuition'
  | 'worked_examples'
  | 'cpp_implementation'
  | 'complexity_analysis'
  | 'common_mistakes'
  | 'guided_practice'
  | 'independent_practice'
  | 'challenge'
  | 'assessment_guidance';

export const LESSON_SECTION_TYPES: readonly LessonSectionType[] = [
  'concept',
  'intuition',
  'worked_examples',
  'cpp_implementation',
  'complexity_analysis',
  'common_mistakes',
  'guided_practice',
  'independent_practice',
  'challenge',
  'assessment_guidance',
] as const;

export const LESSON_SECTION_LABELS: Readonly<Record<LessonSectionType, string>> = {
  concept: 'Concept',
  intuition: 'Intuition',
  worked_examples: 'Worked Examples',
  cpp_implementation: 'C++ Implementation',
  complexity_analysis: 'Complexity Analysis',
  common_mistakes: 'Common Mistakes & Edge Cases',
  guided_practice: 'Guided Practice',
  independent_practice: 'Independent Practice',
  challenge: 'Challenge',
  assessment_guidance: 'Assessment Guidance',
};

export type LessonPublicationStatus = 'draft' | 'published';

export const LESSON_PUBLICATION_STATUSES: readonly LessonPublicationStatus[] = [
  'draft',
  'published',
] as const;

export const LESSON_HEADING_MAX = 140;
export const LESSON_BODY_MAX = 12000;
export const LESSON_CODE_MAX = 16000;
export const LESSON_REFERENCES_MAX = 10;
export const LESSON_REFERENCE_URL_MAX = 500;

export function isLessonSectionType(value: unknown): value is LessonSectionType {
  return (
    typeof value === 'string' &&
    (LESSON_SECTION_TYPES as readonly string[]).includes(value)
  );
}

export function isLessonPublicationStatus(
  value: unknown,
): value is LessonPublicationStatus {
  return value === 'draft' || value === 'published';
}

export interface LessonInputLike {
  sectionType: LessonSectionType;
  heading: string;
  body: string;
  codeSnippet?: string;
  codeLanguage?: SolutionLanguage;
  referenceUrls?: readonly string[];
  order: number;
  contentVersion: number;
  publicationStatus: LessonPublicationStatus;
}

/**
 * Validates a structured lesson section payload.
 * Returns an error string when invalid, or `null` when valid.
 */
export function validateLessonInput(input: LessonInputLike): string | null {
  if (!isLessonSectionType(input.sectionType)) {
    return 'Invalid lesson section type.';
  }
  const headingErr = validateAcademiaText(input.heading, {
    minLength: 1,
    maxLength: LESSON_HEADING_MAX,
    requireNonBlank: true,
    rejectRawHtml: true,
  });
  if (headingErr) return `Lesson heading: ${headingErr}`;

  const bodyErr = validateAcademiaText(input.body, {
    minLength: 1,
    maxLength: LESSON_BODY_MAX,
    requireNonBlank: true,
    rejectRawHtml: true,
  });
  if (bodyErr) return `Lesson body: ${bodyErr}`;

  const codeSnippet = input.codeSnippet ?? '';
  if (typeof codeSnippet !== 'string' || codeSnippet.length > LESSON_CODE_MAX) {
    return `Code snippet must be a string of at most ${LESSON_CODE_MAX} characters.`;
  }

  const codeLanguage = input.codeLanguage ?? 'cpp';
  if (!isSolutionLanguage(codeLanguage)) {
    return 'Invalid code snippet language.';
  }

  const referenceUrls = input.referenceUrls ?? [];
  if (!Array.isArray(referenceUrls) || referenceUrls.length > LESSON_REFERENCES_MAX) {
    return `A lesson section may include at most ${LESSON_REFERENCES_MAX} reference URLs.`;
  }
  for (const url of referenceUrls) {
    if (!isValidAcademiaUrl(url, true, LESSON_REFERENCE_URL_MAX)) {
      return `Invalid reference URL: ${String(url)}.`;
    }
  }

  if (!Number.isInteger(input.order) || input.order < 0) {
    return 'Lesson order must be a non-negative integer.';
  }
  if (!Number.isInteger(input.contentVersion) || input.contentVersion < 1) {
    return 'Content version must be a positive integer (>= 1).';
  }
  if (!isLessonPublicationStatus(input.publicationStatus)) {
    return 'Publication status must be "draft" or "published".';
  }

  return null;
}

// ---------------------------------------------------------------------------
// Safe Markdown-like Block Parser (No HTML / Zero dangerouslySetInnerHTML)
// ---------------------------------------------------------------------------

export type LessonContentBlock =
  | { kind: 'heading'; level: 2 | 3; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'callout'; text: string }
  | { kind: 'unordered_list'; items: string[] }
  | { kind: 'ordered_list'; items: string[] }
  | { kind: 'code'; language: string; code: string };

/**
 * Parses safe authored Markdown-like lesson text into structured React-renderable
 * blocks. Does not interpret or emit HTML.
 */
export function parseSafeLessonBlocks(body: string): LessonContentBlock[] {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const blocks: LessonContentBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();

    if (trimmed.length === 0) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim() || 'cpp';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) {
        codeLines.push(lines[i]!);
        i++;
      }
      if (i < lines.length) i++; // skip closing fence
      blocks.push({ kind: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Subheadings (## or ###)
    if (trimmed.startsWith('### ')) {
      blocks.push({ kind: 'heading', level: 3, text: trimmed.slice(4).trim() });
      i++;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push({ kind: 'heading', level: 2, text: trimmed.slice(3).trim() });
      i++;
      continue;
    }

    // Callout / blockquote (> ...)
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i]!.trim())) {
        quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ''));
        i++;
      }
      const text = quoteLines.join(' ').trim();
      if (text.length > 0) {
        blocks.push({ kind: 'callout', text });
      }
      continue;
    }

    // Unordered list (- or *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push({ kind: 'unordered_list', items });
      continue;
    }

    // Ordered list (1. 2. ...)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ kind: 'ordered_list', items });
      continue;
    }

    // Paragraph (join consecutive plain lines)
    const paraLines: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const next = lines[i]!.trim();
      if (
        next.length === 0 ||
        next.startsWith('```') ||
        next.startsWith('## ') ||
        next.startsWith('### ') ||
        /^>\s?/.test(next) ||
        /^[-*]\s+/.test(next) ||
        /^\d+\.\s+/.test(next)
      ) {
        break;
      }
      paraLines.push(next);
      i++;
    }
    blocks.push({ kind: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

export type InlineSegment =
  | { kind: 'text'; value: string }
  | { kind: 'code'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'italic'; value: string };

/**
 * Splits a single line into safe plain text, inline code (`...`),
 * bold (**...**), and italic (*...*). Never produces HTML.
 */
export function parseSafeInlineSegments(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*(?!\s)[^*\n]+?(?<!\s)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: text.slice(lastIndex, match.index) });
    }
    const token = match[0]!;
    if (token.startsWith('`')) {
      segments.push({ kind: 'code', value: token.slice(1, -1) });
    } else if (token.startsWith('**')) {
      segments.push({ kind: 'bold', value: token.slice(2, -2) });
    } else if (token.startsWith('*')) {
      segments.push({ kind: 'italic', value: token.slice(1, -1) });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    segments.push({ kind: 'text', value: text.slice(lastIndex) });
  }

  return segments;
}
