import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LESSON_SECTION_TYPES,
  parseSafeLessonBlocks,
  validateLessonInput,
} from '../../src/features/academia/academiaLessonValidation';
import {
  validateSeedPackage,
  type SeedLessonEntry,
  type SeedProblemEntry,
  type SeedResourceEntry,
  type SeedTopicEntry,
} from '../../src/features/academia/academiaSeedImporter';

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(resolve(process.cwd(), relPath), 'utf8')) as T;
}

describe('M0 authored lesson package validation', () => {
  const topics = loadJson<SeedTopicEntry[]>('docs/academia-seed/curriculum-topics.json');
  const m0Exercises = loadJson<SeedProblemEntry[]>('docs/academia-seed/m0-exercises.json');
  const problemBank = loadJson<SeedProblemEntry[]>('docs/academia-seed/problem-bank.json');
  const resources = loadJson<SeedResourceEntry[]>('docs/academia-seed/learning-resources.json');
  const lessons = loadJson<SeedLessonEntry[]>('docs/academia-seed/m0-lessons.json');

  it('maps exactly 10 ordered sections to each existing M0 topic ID', () => {
    expect(lessons).toHaveLength(20);
    const t1 = lessons.filter((l) => l.topicId === 'm0-io-types-flow');
    const t2 = lessons.filter((l) => l.topicId === 'm0-functions-debug-overflow');
    expect(t1).toHaveLength(10);
    expect(t2).toHaveLength(10);

    for (const group of [t1, t2]) {
      expect(group.map((l) => l.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(group.map((l) => l.sectionType)).toEqual([...LESSON_SECTION_TYPES]);
    }
  });

  it('passes strict lesson validation, safe Markdown parsing, and full 86-doc seed package validation', () => {
    const ids = new Set<string>();
    for (const lesson of lessons) {
      expect(ids.has(lesson.id)).toBe(false);
      ids.add(lesson.id);
      expect(validateLessonInput(lesson)).toBeNull();
      expect(lesson.contentVersion).toBe(1);
      expect(lesson.publicationStatus).toBe('published');
      expect(parseSafeLessonBlocks(lesson.body).length).toBeGreaterThan(0);
    }

    const pkgResult = validateSeedPackage({
      topics,
      problems: [...m0Exercises, ...problemBank],
      resources,
      lessons,
    });
    expect(pkgResult.valid).toBe(true);
    expect(pkgResult.issues).toEqual([]);
  });
});
