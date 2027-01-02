import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PRODUCTION_PROJECT_ID,
  assertSafeSeedTarget,
  validateSeedPackage,
  type AcademiaSeedPackage,
  type SeedProblemEntry,
  type SeedResourceEntry,
  type SeedTopicEntry,
} from '../../src/features/academia/academiaSeedImporter';

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(resolve(process.cwd(), relPath), 'utf8')) as T;
}

function loadActualSeedPackage(): AcademiaSeedPackage {
  const topics = loadJson<SeedTopicEntry[]>('docs/academia-seed/curriculum-topics.json');
  const m0 = loadJson<SeedProblemEntry[]>('docs/academia-seed/m0-exercises.json');
  const bank = loadJson<SeedProblemEntry[]>('docs/academia-seed/problem-bank.json');
  const resources = loadJson<SeedResourceEntry[]>('docs/academia-seed/learning-resources.json');
  return {
    topics,
    problems: [...m0, ...bank],
    resources,
  };
}

describe('CP Academia seed importer — guards & validation (unit)', () => {
  it('accepts the real docs/academia-seed package cleanly (66 docs)', () => {
    const pkg = loadActualSeedPackage();
    expect(pkg.topics).toHaveLength(16);
    expect(pkg.problems).toHaveLength(39);
    expect(pkg.resources).toHaveLength(11);
    const result = validateSeedPackage(pkg);
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it('refuses production project ID, missing project ID, non-emulator mode, and non-local hosts', () => {
    expect(() =>
      assertSafeSeedTarget({
        projectId: PRODUCTION_PROJECT_ID,
        useEmulators: true,
        emulatorHost: '127.0.0.1',
      }),
    ).toThrow(/production/i);

    expect(() =>
      assertSafeSeedTarget({
        projectId: '',
        useEmulators: true,
        emulatorHost: '127.0.0.1',
      }),
    ).toThrow(/missing/i);

    expect(() =>
      assertSafeSeedTarget({
        projectId: 'demo-cp-growth-hub',
        useEmulators: false,
        emulatorHost: '127.0.0.1',
      }),
    ).toThrow(/emulator/i);

    expect(() =>
      assertSafeSeedTarget({
        projectId: 'demo-cp-growth-hub',
        useEmulators: true,
        emulatorHost: 'firestore.googleapis.com',
      }),
    ).toThrow(/loopback/i);

    expect(() =>
      assertSafeSeedTarget({
        projectId: 'demo-cp-growth-hub',
        useEmulators: true,
        emulatorHost: '127.0.0.1',
      }),
    ).not.toThrow();
  });

  it('detects duplicate IDs, cycles, missing refs, unsupported fields, and bad URLs', () => {
    const invalid: AcademiaSeedPackage = {
      topics: [
        {
          id: 't1',
          milestoneId: 'M0',
          title: 'Topic 1',
          summary: 'Summary 1',
          prerequisiteTopicIds: ['t2'],
          order: 0,
        },
        {
          id: 't2',
          milestoneId: 'M0',
          title: 'Topic 2',
          summary: 'Summary 2',
          prerequisiteTopicIds: ['t1', 'missing-topic'],
          order: 1,
        },
        {
          id: 't1',
          milestoneId: 'M0',
          title: 'Duplicate Topic',
          summary: 'Dup',
          prerequisiteTopicIds: [],
          order: 2,
          // @ts-expect-error testing unsupported field rejection
          ownerUid: 'should-not-exist',
        },
      ],
      problems: [
        {
          id: 'p1',
          milestoneId: 'M0',
          topicIds: ['no-such-topic'],
          prerequisiteTopicIds: [],
          title: 'Bad <script>alert(1)</script>',
          platform: 'cses',
          url: 'javascript:alert(1)',
          difficultyBand: 'foundational',
          learningGoal: 'Test invalid',
          order: 0,
        },
      ],
      resources: [
        {
          id: 'r1',
          topicId: 'missing-topic',
          title: 'Bad resource',
          url: 'ftp://example.com/file',
          kind: 'article',
          order: 0,
        },
      ],
    };

    const result = validateSeedPackage(invalid);
    expect(result.valid).toBe(false);
    const codes = new Set(result.issues.map((i) => i.code));
    expect(codes.has('duplicate_id')).toBe(true);
    expect(codes.has('cycle')).toBe(true);
    expect(codes.has('missing_reference')).toBe(true);
    expect(codes.has('unsupported_field')).toBe(true);
    expect(codes.has('invalid_field')).toBe(true);
  });
});
