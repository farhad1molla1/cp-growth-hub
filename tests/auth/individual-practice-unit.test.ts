import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import {
  isValidOutcome,
  isValidProblemOrder,
  isValidProblemStatus,
  isValidProblemTitle,
  isValidProblemUrl,
  isValidSessionStatus,
  isValidSessionTitle,
  parseIndividualProblem,
  parseIndividualSession,
} from '../../src/features/practice/individualValidation';

describe('Individual Practice validation', () => {
  it('validates session title, status, and outcome bounds', () => {
    expect(isValidSessionTitle('DP Drill')).toBe(true);
    expect(isValidSessionTitle('   ')).toBe(false);
    expect(isValidSessionTitle('a'.repeat(121))).toBe(false);

    expect(isValidSessionStatus('planned')).toBe(true);
    expect(isValidSessionStatus('active')).toBe(true);
    expect(isValidSessionStatus('completed')).toBe(true);
    expect(isValidSessionStatus('archived')).toBe(true);
    expect(isValidSessionStatus('public')).toBe(false);

    expect(isValidOutcome('')).toBe(true);
    expect(isValidOutcome('x'.repeat(500))).toBe(true);
    expect(isValidOutcome('x'.repeat(501))).toBe(false);
  });

  it('validates problem fields and URL scheme safety', () => {
    expect(isValidProblemTitle('Two Sum')).toBe(true);
    expect(isValidProblemTitle('')).toBe(false);
    expect(isValidProblemTitle('p'.repeat(161))).toBe(false);

    expect(isValidProblemUrl('')).toBe(true);
    expect(isValidProblemUrl('https://codeforces.com/problemset/problem/1/A')).toBe(true);
    expect(isValidProblemUrl('http://example.test/prob')).toBe(true);
    expect(isValidProblemUrl('javascript:alert(1)')).toBe(false);
    expect(isValidProblemUrl('data:text/html,hi')).toBe(false);
    expect(isValidProblemUrl('https://' + 'a'.repeat(500))).toBe(false);

    expect(isValidProblemStatus('todo')).toBe(true);
    expect(isValidProblemStatus('attempting')).toBe(true);
    expect(isValidProblemStatus('solved')).toBe(true);
    expect(isValidProblemStatus('skipped')).toBe(true);
    expect(isValidProblemStatus('accepted')).toBe(false);

    expect(isValidProblemOrder(0)).toBe(true);
    expect(isValidProblemOrder(5)).toBe(true);
    expect(isValidProblemOrder(-1)).toBe(false);
    expect(isValidProblemOrder(1.5)).toBe(false);
  });

  it('rejects mismatched ownerUid and malformed records', () => {
    const validSession = {
      ownerUid: 'u1',
      title: 'Greedy Set',
      status: 'active',
      outcome: '2 solved',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      completedAt: null,
      schemaVersion: 1,
    };

    expect(parseIndividualSession('s1', 'u1', validSession)?.title).toBe('Greedy Set');
    expect(parseIndividualSession('s1', 'u2', validSession)).toBeNull();
    expect(parseIndividualSession('s1', 'u1', { ...validSession, schemaVersion: 2 })).toBeNull();
    expect(parseIndividualSession('s1', 'u1', undefined)).toBeNull();

    const validProblem = {
      title: 'Problem A',
      url: 'https://example.test/a',
      status: 'solved',
      order: 0,
      updatedAt: Timestamp.now(),
    };
    expect(parseIndividualProblem('p1', validProblem)?.status).toBe('solved');
    expect(parseIndividualProblem('p1', { ...validProblem, url: 'javascript:x' })).toBeNull();
    expect(parseIndividualProblem('p1', { ...validProblem, order: -2 })).toBeNull();
  });
});
