import { describe, expect, it } from 'vitest';
import {
  LESSON_BODY_MAX,
  LESSON_CODE_MAX,
  LESSON_HEADING_MAX,
  LESSON_REFERENCES_MAX,
  LESSON_SECTION_TYPES,
  isLessonPublicationStatus,
  isLessonSectionType,
  parseSafeInlineSegments,
  parseSafeLessonBlocks,
  validateLessonInput,
} from '../../src/features/academia/academiaLessonValidation';

const validBase = {
  sectionType: 'concept' as const,
  heading: 'Understanding Prefix Sums',
  body: 'A prefix sum array stores cumulative sums so range queries run in O(1).',
  codeSnippet: 'vector<long long> pref(n + 1, 0);',
  codeLanguage: 'cpp' as const,
  referenceUrls: ['https://usaco.guide/silver/prefix-sums'],
  order: 0,
  contentVersion: 1,
  publicationStatus: 'published' as const,
};

describe('CP Academia structured lesson validation (unit)', () => {
  it('supports all 10 approved section types and publication statuses', () => {
    expect(LESSON_SECTION_TYPES).toEqual([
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
    ]);
    for (const st of LESSON_SECTION_TYPES) {
      expect(isLessonSectionType(st)).toBe(true);
    }
    expect(isLessonSectionType('unknown_section')).toBe(false);
    expect(isLessonPublicationStatus('draft')).toBe(true);
    expect(isLessonPublicationStatus('published')).toBe(true);
    expect(isLessonPublicationStatus('archived')).toBe(false);
  });

  it('accepts valid lesson input and enforces bounds, URLs, and raw HTML rejection', () => {
    expect(validateLessonInput(validBase)).toBeNull();

    expect(
      validateLessonInput({ ...validBase, heading: '   ' }),
    ).not.toBeNull();
    expect(
      validateLessonInput({
        ...validBase,
        heading: 'a'.repeat(LESSON_HEADING_MAX + 1),
      }),
    ).not.toBeNull();
    expect(
      validateLessonInput({
        ...validBase,
        body: 'x'.repeat(LESSON_BODY_MAX + 1),
      }),
    ).not.toBeNull();
    expect(
      validateLessonInput({
        ...validBase,
        codeSnippet: 'x'.repeat(LESSON_CODE_MAX + 1),
      }),
    ).not.toBeNull();
    expect(
      validateLessonInput({
        ...validBase,
        body: 'Dangerous <script>alert(1)</script> content',
      }),
    ).not.toBeNull();
    expect(
      validateLessonInput({
        ...validBase,
        referenceUrls: ['javascript:alert(1)'],
      }),
    ).not.toBeNull();
    expect(
      validateLessonInput({
        ...validBase,
        referenceUrls: Array.from(
          { length: LESSON_REFERENCES_MAX + 1 },
          (_, i) => `https://example.com/${i}`,
        ),
      }),
    ).not.toBeNull();
    expect(
      validateLessonInput({ ...validBase, order: -1 }),
    ).not.toBeNull();
    expect(
      validateLessonInput({ ...validBase, contentVersion: 0 }),
    ).not.toBeNull();
  });

  it('parses safe Markdown-like blocks and inline segments without HTML execution', () => {
    const md = [
      '## Key Idea',
      'Use `vector<long long>` for **large sums**.',
      '> Watch out for 32-bit integer overflow when multiplying `n * m`.',
      '- First item',
      '- Second item',
      '1. Step one',
      '2. Step two',
      '```cpp',
      'int x = 1;',
      '```',
    ].join('\n');

    const blocks = parseSafeLessonBlocks(md);
    expect(blocks.map((b) => b.kind)).toEqual([
      'heading',
      'paragraph',
      'callout',
      'unordered_list',
      'ordered_list',
      'code',
    ]);
    expect(blocks[2]).toEqual({
      kind: 'callout',
      text: 'Watch out for 32-bit integer overflow when multiplying `n * m`.',
    });
    expect(blocks[5]).toMatchObject({ kind: 'code', language: 'cpp', code: 'int x = 1;' });

    const inline = parseSafeInlineSegments('Use `vector<int>` for **speed** and *clarity*.');
    expect(inline).toEqual([
      { kind: 'text', value: 'Use ' },
      { kind: 'code', value: 'vector<int>' },
      { kind: 'text', value: ' for ' },
      { kind: 'bold', value: 'speed' },
      { kind: 'text', value: ' and ' },
      { kind: 'italic', value: 'clarity' },
      { kind: 'text', value: '.' },
    ]);
  });
});
