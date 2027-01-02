import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PROBLEM_BEFORE_YOU_SOLVE_MAX,
  PROBLEM_EDITORIAL_SUMMARY_MAX,
  PROBLEM_HINT_MAX,
  PROBLEM_HINTS_MAX,
  PROBLEM_TARGET_MINUTES_MAX,
  PROBLEM_TARGET_MINUTES_MIN,
  isProblemPurposeRole,
  validateAcademiaText,
  validateProblemHints,
} from '../../src/features/academia/academiaValidation';
import {
  PURPOSE_ROLE_LABELS,
  formatTargetMinutes,
} from '../../src/features/academia/academiaUiHelpers';

function loadSeedJson(relPath: string): Array<Record<string, unknown>> {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), relPath), 'utf8'),
  ) as Array<Record<string, unknown>>;
}

describe('PB-2 Problem Learning Guidance validation', () => {
  it('accepts valid purposeRole values and rejects invalid values', () => {
    expect(isProblemPurposeRole('guided')).toBe(true);
    expect(isProblemPurposeRole('independent')).toBe(true);
    expect(isProblemPurposeRole('challenge')).toBe(true);
    expect(isProblemPurposeRole('')).toBe(false);
    expect(isProblemPurposeRole('warmup')).toBe(false);
    expect(isProblemPurposeRole(null)).toBe(false);
    expect(Object.keys(PURPOSE_ROLE_LABELS)).toEqual([
      'guided',
      'independent',
      'challenge',
    ]);
  });

  it('formats optional targetMinutes cleanly for backward compatibility', () => {
    expect(formatTargetMinutes(undefined)).toBeNull();
    expect(formatTargetMinutes(null)).toBeNull();
    expect(formatTargetMinutes(0)).toBeNull();
    expect(formatTargetMinutes(-5)).toBeNull();
    expect(formatTargetMinutes(15.5)).toBeNull();
    expect(formatTargetMinutes(25)).toBe('~25 min');
  });

  it('validates progressive hints bounds, blankness, and raw HTML rejection', () => {
    expect(validateProblemHints([])).toBeNull();
    expect(validateProblemHints(['Think about overflow.', 'Use `long long`.'])).toBeNull();

    // Non-array rejected
    expect(validateProblemHints('single string')).not.toBeNull();

    // Too many hints rejected
    const tooMany = Array.from({ length: PROBLEM_HINTS_MAX + 1 }, (_, i) => `Hint ${i + 1}`);
    expect(validateProblemHints(tooMany)).not.toBeNull();

    // Blank / empty hint rejected
    expect(validateProblemHints(['   '])).not.toBeNull();
    expect(validateProblemHints([''])).not.toBeNull();

    // Hint exceeding max length rejected
    expect(validateProblemHints(['a'.repeat(PROBLEM_HINT_MAX + 1)])).not.toBeNull();

    // Raw HTML outside backticks rejected, while inline code templates allowed
    expect(validateProblemHints(['Try <script>alert(1)</script>'])).not.toBeNull();
    expect(validateProblemHints(['Use `vector<int>` for storage.'])).toBeNull();
  });

  it('validates all 39 curated seed problems carry complete, valid PB-2 guidance', () => {
    const m0 = loadSeedJson('docs/academia-seed/m0-exercises.json');
    const pb = loadSeedJson('docs/academia-seed/problem-bank.json');
    expect(m0).toHaveLength(9);
    expect(pb).toHaveLength(30);
    const all = [...m0, ...pb];
    expect(all).toHaveLength(39);

    for (const item of all) {
      const id = String(item['id']);
      expect(isProblemPurposeRole(item['purposeRole']), `${id}: purposeRole`).toBe(true);

      const targetMinutes = item['targetMinutes'];
      expect(typeof targetMinutes, `${id}: targetMinutes type`).toBe('number');
      expect(Number.isInteger(targetMinutes), `${id}: targetMinutes int`).toBe(true);
      expect(targetMinutes as number, `${id}: targetMinutes min`).toBeGreaterThanOrEqual(
        PROBLEM_TARGET_MINUTES_MIN,
      );
      expect(targetMinutes as number, `${id}: targetMinutes max`).toBeLessThanOrEqual(
        PROBLEM_TARGET_MINUTES_MAX,
      );

      expect(
        validateAcademiaText(item['beforeYouSolve'], {
          minLength: 10,
          maxLength: PROBLEM_BEFORE_YOU_SOLVE_MAX,
          requireNonBlank: true,
          rejectRawHtml: true,
        }),
        `${id}: beforeYouSolve`,
      ).toBeNull();

      const hints = item['hints'];
      expect(validateProblemHints(hints), `${id}: hints`).toBeNull();
      expect((hints as unknown[]).length, `${id}: hints count`).toBeGreaterThanOrEqual(2);
      expect((hints as unknown[]).length, `${id}: hints count`).toBeLessThanOrEqual(3);

      expect(
        validateAcademiaText(item['editorialSummary'], {
          minLength: 20,
          maxLength: PROBLEM_EDITORIAL_SUMMARY_MAX,
          requireNonBlank: true,
          rejectRawHtml: true,
        }),
        `${id}: editorialSummary`,
      ).toBeNull();
    }
  });
});
