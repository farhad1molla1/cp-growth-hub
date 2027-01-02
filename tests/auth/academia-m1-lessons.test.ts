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

const EXPECTED_T1_IDS = [
  'm1-t1-01-concept',
  'm1-t1-02-intuition',
  'm1-t1-03-worked-examples',
  'm1-t1-04-cpp-implementation',
  'm1-t1-05-complexity-analysis',
  'm1-t1-06-common-mistakes',
  'm1-t1-07-guided-practice',
  'm1-t1-08-independent-practice',
  'm1-t1-09-challenge',
  'm1-t1-10-assessment-guidance',
];

const EXPECTED_T2_IDS = [
  'm1-t2-01-concept',
  'm1-t2-02-intuition',
  'm1-t2-03-worked-examples',
  'm1-t2-04-cpp-implementation',
  'm1-t2-05-complexity-analysis',
  'm1-t2-06-common-mistakes',
  'm1-t2-07-guided-practice',
  'm1-t2-08-independent-practice',
  'm1-t2-09-challenge',
  'm1-t2-10-assessment-guidance',
];

const SERVER_MANAGED_KEYS = [
  'teamId',
  'createdBy',
  'createdAt',
  'updatedAt',
  'schemaVersion',
] as const;

describe('M1 authored lesson package validation', () => {
  const topics = loadJson<SeedTopicEntry[]>('docs/academia-seed/curriculum-topics.json');
  const m0Exercises = loadJson<SeedProblemEntry[]>('docs/academia-seed/m0-exercises.json');
  const problemBank = loadJson<SeedProblemEntry[]>('docs/academia-seed/problem-bank.json');
  const resources = loadJson<SeedResourceEntry[]>('docs/academia-seed/learning-resources.json');
  const lessons = loadJson<SeedLessonEntry[]>('docs/academia-seed/m1-lessons.json');

  it('maps exactly 10 ordered sections with deterministic IDs to each existing M1 topic ID', () => {
    expect(lessons).toHaveLength(20);
    const t1 = lessons.filter((l) => l.topicId === 'm1-simulation-implementation');
    const t2 = lessons.filter((l) => l.topicId === 'm1-arrays-strings-scans');
    expect(t1).toHaveLength(10);
    expect(t2).toHaveLength(10);

    expect(t1.map((l) => l.id)).toEqual(EXPECTED_T1_IDS);
    expect(t2.map((l) => l.id)).toEqual(EXPECTED_T2_IDS);

    for (const group of [t1, t2]) {
      expect(group.map((l) => l.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(group.map((l) => l.sectionType)).toEqual([...LESSON_SECTION_TYPES]);
    }
  });

  it('passes strict lesson validation, excludes server-managed keys, parses safely, and passes 86-doc seed validation', () => {
    const ids = new Set<string>();
    for (const lesson of lessons) {
      expect(ids.has(lesson.id)).toBe(false);
      ids.add(lesson.id);

      const keys = Object.keys(lesson);
      for (const forbidden of SERVER_MANAGED_KEYS) {
        expect(keys).not.toContain(forbidden);
      }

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

  it('rejects invalid lesson payloads through existing validation', () => {
    const sample = lessons[0]!;
    expect(validateLessonInput({ ...sample, heading: '   ' })).not.toBeNull();
    expect(validateLessonInput({ ...sample, heading: 'Bad <script>x</script>' })).not.toBeNull();
    expect(validateLessonInput({ ...sample, body: '' })).not.toBeNull();
    expect(validateLessonInput({ ...sample, order: -1 })).not.toBeNull();
    expect(validateLessonInput({ ...sample, contentVersion: 0 })).not.toBeNull();
    expect(validateLessonInput({ ...sample, referenceUrls: ['javascript:alert(1)'] })).not.toBeNull();

    const badRef = validateSeedPackage({
      topics,
      problems: [...m0Exercises, ...problemBank],
      resources,
      lessons: [{ ...sample, topicId: 'nonexistent-topic' }],
    });
    expect(badRef.valid).toBe(false);
    expect(badRef.issues.some((i) => i.code === 'missing_reference')).toBe(true);
  });
});
