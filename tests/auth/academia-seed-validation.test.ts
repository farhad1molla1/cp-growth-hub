import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PROBLEM_EXTERNAL_ID_MAX,
  PROBLEM_LEARNING_GOAL_MAX,
  PROBLEM_SAMPLE_MAX,
  PROBLEM_SPEC_MAX,
  PROBLEM_STATEMENT_MAX,
  PROBLEM_TITLE_MAX,
  PROBLEM_TOPIC_IDS_MAX,
  PROBLEM_TOPIC_IDS_MIN,
  PROBLEM_URL_MAX,
  RESOURCE_TITLE_MAX,
  RESOURCE_URL_MAX,
  TOPIC_SUMMARY_MAX,
  TOPIC_TITLE_MAX,
  hasPrerequisiteCycle,
  isDifficultyBand,
  isLearningResourceKind,
  isMilestoneId,
  isValidAcademiaUrl,
  validateAcademiaText,
} from '../../src/features/academia/academiaValidation';
import { isChallengePlatform } from '../../src/features/challenges/challengeValidation';

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(resolve(process.cwd(), relPath), 'utf8')) as T;
}

interface SeedTopic {
  id: string;
  milestoneId: string;
  title: string;
  summary: string;
  prerequisiteTopicIds: string[];
  order: number;
}

interface SeedProblem {
  id: string;
  milestoneId: string;
  topicIds: string[];
  prerequisiteTopicIds: string[];
  title: string;
  platform: string;
  externalId: string;
  url: string;
  difficultyBand: string;
  learningGoal: string;
  statement: string;
  inputSpec: string;
  outputSpec: string;
  constraints: string;
  sampleInput: string;
  sampleOutput: string;
  order: number;
}

interface SeedResource {
  id: string;
  topicId: string;
  title: string;
  url: string;
  kind: string;
  order: number;
}

describe('CP Academia M0–M7 seed package validation', () => {
  const topics = loadJson<SeedTopic[]>('docs/academia-seed/curriculum-topics.json');
  const m0Exercises = loadJson<SeedProblem[]>('docs/academia-seed/m0-exercises.json');
  const problemBank = loadJson<SeedProblem[]>('docs/academia-seed/problem-bank.json');
  const resources = loadJson<SeedResource[]>('docs/academia-seed/learning-resources.json');

  it('validates curriculum topics, unique IDs, and acyclic prerequisite DAG', () => {
    expect(topics).toHaveLength(16);
    const ids = new Set<string>();
    for (const t of topics) {
      expect(ids.has(t.id)).toBe(false);
      ids.add(t.id);
      expect(isMilestoneId(t.milestoneId)).toBe(true);
      expect(
        validateAcademiaText(t.title, {
          minLength: 1,
          maxLength: TOPIC_TITLE_MAX,
          requireNonBlank: true,
          rejectRawHtml: true,
        }),
      ).toBeNull();
      expect(
        validateAcademiaText(t.summary, {
          minLength: 1,
          maxLength: TOPIC_SUMMARY_MAX,
          requireNonBlank: true,
          rejectRawHtml: true,
        }),
      ).toBeNull();
      expect(Number.isInteger(t.order) && t.order >= 0).toBe(true);
    }

    for (const t of topics) {
      for (const prereq of t.prerequisiteTopicIds) {
        expect(ids.has(prereq)).toBe(true);
      }
    }
    expect(hasPrerequisiteCycle(topics)).toBe(false);
  });

  it('validates M0 custom exercises (8–10 items, no CSES/GCD/primes)', () => {
    expect(m0Exercises.length).toBeGreaterThanOrEqual(8);
    expect(m0Exercises.length).toBeLessThanOrEqual(10);
    const topicIds = new Set(topics.map((t) => t.id));
    for (const ex of m0Exercises) {
      expect(ex.milestoneId).toBe('M0');
      expect(ex.platform).not.toBe('cses');
      expect(ex.statement.length).toBeGreaterThan(0);
      expect(ex.topicIds.every((tid) => topicIds.has(tid))).toBe(true);
      expect(ex.title.toLowerCase()).not.toContain('gcd');
      expect(ex.title.toLowerCase()).not.toContain('prime');
    }
  });

  it('validates all problem bank and M0 items against Academia schema constraints', () => {
    const topicIds = new Set(topics.map((t) => t.id));
    const allProblems = [...m0Exercises, ...problemBank];
    const seenIds = new Set<string>();

    for (const p of allProblems) {
      expect(seenIds.has(p.id)).toBe(false);
      seenIds.add(p.id);
      expect(isMilestoneId(p.milestoneId)).toBe(true);
      expect(p.topicIds.length).toBeGreaterThanOrEqual(PROBLEM_TOPIC_IDS_MIN);
      expect(p.topicIds.length).toBeLessThanOrEqual(PROBLEM_TOPIC_IDS_MAX);
      for (const tid of p.topicIds) expect(topicIds.has(tid)).toBe(true);
      for (const pid of p.prerequisiteTopicIds) expect(topicIds.has(pid)).toBe(true);
      expect(isChallengePlatform(p.platform)).toBe(true);
      expect(isDifficultyBand(p.difficultyBand)).toBe(true);
      expect(p.externalId.length).toBeLessThanOrEqual(PROBLEM_EXTERNAL_ID_MAX);
      expect(isValidAcademiaUrl(p.url, false, PROBLEM_URL_MAX)).toBe(true);
      expect(
        validateAcademiaText(p.title, {
          minLength: 1,
          maxLength: PROBLEM_TITLE_MAX,
          requireNonBlank: true,
          rejectRawHtml: true,
        }),
      ).toBeNull();
      expect(
        validateAcademiaText(p.learningGoal, {
          minLength: 1,
          maxLength: PROBLEM_LEARNING_GOAL_MAX,
          requireNonBlank: true,
          rejectRawHtml: true,
        }),
      ).toBeNull();
      expect(
        validateAcademiaText(p.statement, {
          maxLength: PROBLEM_STATEMENT_MAX,
          rejectRawHtml: true,
        }),
      ).toBeNull();
      expect(validateAcademiaText(p.inputSpec, { maxLength: PROBLEM_SPEC_MAX, rejectRawHtml: true })).toBeNull();
      expect(validateAcademiaText(p.outputSpec, { maxLength: PROBLEM_SPEC_MAX, rejectRawHtml: true })).toBeNull();
      expect(validateAcademiaText(p.constraints, { maxLength: PROBLEM_SPEC_MAX, rejectRawHtml: true })).toBeNull();
      expect(validateAcademiaText(p.sampleInput, { maxLength: PROBLEM_SAMPLE_MAX })).toBeNull();
      expect(validateAcademiaText(p.sampleOutput, { maxLength: PROBLEM_SAMPLE_MAX })).toBeNull();
    }

    // Verify exact critical CSES IDs
    const byId = new Map(problemBank.map((p) => [p.id, p]));
    expect(byId.get('cses-1091')?.title).toBe('Concert Tickets');
    expect(byId.get('cses-1163')).toBeUndefined();
    expect(byId.get('cses-1643')?.title).toBe('Maximum Subarray Sum');
    expect(byId.get('cses-1660')?.title).toBe('Subarray Sums I');
    expect(byId.get('cses-1090')?.title).toBe('Ferris Wheel');
    expect(byId.get('cses-1622')?.title).toBe('Creating Strings');
    expect(byId.get('cses-1620')?.title).toBe('Factory Machines');
    expect(byId.get('cses-1645')?.title).toBe('Nearest Smaller Values');
    expect(byId.get('cses-2162')?.title).toBe('Josephus Problem I');
    expect(byId.get('cses-1674')?.title).toBe('Subordinates');

    // Exact verified counts so documentation and package stay consistent
    const csesItems = problemBank.filter((p) => p.platform === 'cses');
    const guidedM2Items = problemBank.filter((p) => p.platform !== 'cses');
    expect(problemBank).toHaveLength(30);
    expect(csesItems).toHaveLength(27);
    expect(guidedM2Items).toHaveLength(3);
    expect(allProblems).toHaveLength(39);
  });

  it('validates learning resources and URLs', () => {
    const topicIds = new Set(topics.map((t) => t.id));
    const seen = new Set<string>();
    for (const r of resources) {
      expect(seen.has(r.id)).toBe(false);
      seen.add(r.id);
      expect(topicIds.has(r.topicId)).toBe(true);
      expect(isLearningResourceKind(r.kind)).toBe(true);
      expect(isValidAcademiaUrl(r.url, true, RESOURCE_URL_MAX)).toBe(true);
      expect(
        validateAcademiaText(r.title, {
          minLength: 1,
          maxLength: RESOURCE_TITLE_MAX,
          requireNonBlank: true,
          rejectRawHtml: true,
        }),
      ).toBeNull();
    }
  });
});
