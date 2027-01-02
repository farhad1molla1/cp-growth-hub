import type { Firestore } from 'firebase/firestore';
import { describe, expect, it, vi } from 'vitest';
import { startCollaborativeWarmupSession } from '../../src/features/practice/collectionService';
import {
  COLLECTION_DESCRIPTION_MAX,
  COLLECTION_ITEMS_MAX,
  COLLECTION_ITEM_NOTE_MAX,
  COLLECTION_TITLE_MAX,
  canAddCollectionItem,
  isValidCollectionDescription,
  isValidCollectionItemNote,
  isValidCollectionStatus,
  isValidCollectionTitle,
  parseProblemCollection,
  parseProblemCollectionItem,
} from '../../src/features/practice/collectionValidation';

describe('v0.3-B Shared Problem Collections validation', () => {
  it('validates collection title, description, note, status, and 50-item cap', () => {
    expect(isValidCollectionTitle('')).toBe(false);
    expect(isValidCollectionTitle('   ')).toBe(false);
    expect(isValidCollectionTitle('Prefix Sums')).toBe(true);
    expect(isValidCollectionTitle('x'.repeat(COLLECTION_TITLE_MAX))).toBe(true);
    expect(isValidCollectionTitle('x'.repeat(COLLECTION_TITLE_MAX + 1))).toBe(false);

    expect(isValidCollectionDescription('')).toBe(true);
    expect(isValidCollectionDescription('x'.repeat(COLLECTION_DESCRIPTION_MAX))).toBe(true);
    expect(isValidCollectionDescription('x'.repeat(COLLECTION_DESCRIPTION_MAX + 1))).toBe(false);

    expect(isValidCollectionItemNote('')).toBe(true);
    expect(isValidCollectionItemNote('x'.repeat(COLLECTION_ITEM_NOTE_MAX))).toBe(true);
    expect(isValidCollectionItemNote('x'.repeat(COLLECTION_ITEM_NOTE_MAX + 1))).toBe(false);

    expect(isValidCollectionStatus('active')).toBe(true);
    expect(isValidCollectionStatus('deleting')).toBe(true);
    expect(isValidCollectionStatus('archived')).toBe(false);

    expect(canAddCollectionItem(0)).toBe(true);
    expect(canAddCollectionItem(COLLECTION_ITEMS_MAX - 1)).toBe(true);
    expect(canAddCollectionItem(COLLECTION_ITEMS_MAX)).toBe(false);
    expect(canAddCollectionItem(COLLECTION_ITEMS_MAX + 5)).toBe(false);
  });

  it('parses valid collections and items while rejecting malformed records', () => {
    expect(
      parseProblemCollection('c1', 'team-a', {
        teamId: 'team-a',
        title: 'Warm-ups',
        description: 'Quick Friday set',
        createdBy: 'u1',
        status: 'active',
        createdAt: { toMillis: () => 1000 },
        updatedAt: { toMillis: () => 2000 },
        schemaVersion: 1,
      }),
    ).toEqual({
      id: 'c1',
      teamId: 'team-a',
      title: 'Warm-ups',
      description: 'Quick Friday set',
      createdBy: 'u1',
      status: 'active',
      createdAtMs: 1000,
      updatedAtMs: 2000,
      schemaVersion: 1,
    });

    // Rejects mismatched teamId / bad status / wrong schemaVersion
    expect(
      parseProblemCollection('c1', 'team-a', {
        teamId: 'team-b',
        title: 'Wrong team',
        description: '',
        createdBy: 'u1',
        status: 'active',
        schemaVersion: 1,
      }),
    ).toBeNull();
    expect(
      parseProblemCollection('c1', 'team-a', {
        teamId: 'team-a',
        title: 'Bad status',
        description: '',
        createdBy: 'u1',
        status: 'deleted',
        schemaVersion: 1,
      }),
    ).toBeNull();

    expect(
      parseProblemCollectionItem('i1', {
        title: 'Subarray Sums I',
        url: 'https://cses.fi/problemset/task/1660',
        order: 0,
        note: 'Positive elements only',
        addedBy: 'u1',
        createdAt: { toMillis: () => 1000 },
        updatedAt: { toMillis: () => 2000 },
        schemaVersion: 1,
      }),
    ).toEqual({
      id: 'i1',
      title: 'Subarray Sums I',
      url: 'https://cses.fi/problemset/task/1660',
      order: 0,
      note: 'Positive elements only',
      addedBy: 'u1',
      createdAtMs: 1000,
      updatedAtMs: 2000,
      schemaVersion: 1,
    });

    // Rejects invalid URL / negative order
    expect(
      parseProblemCollectionItem('i2', {
        title: 'Bad URL',
        url: 'javascript:alert(1)',
        order: 0,
        note: '',
        addedBy: 'u1',
        schemaVersion: 1,
      }),
    ).toBeNull();
    expect(
      parseProblemCollectionItem('i3', {
        title: 'Bad Order',
        url: '',
        order: -1,
        note: '',
        addedBy: 'u1',
        schemaVersion: 1,
      }),
    ).toBeNull();
  });

  it('handles startCollaborativeWarmupSession create failure and partial pre-loop import failure cleanly', async () => {
    const fakeDb = {} as Firestore;

    // 1. Session creation failure prevents import completely
    const importSpy = vi.fn();
    await expect(
      startCollaborativeWarmupSession(
        fakeDb,
        'team-a',
        'u1',
        { title: 'Warm-up', status: 'active', items: [] },
        {
          createSession: vi.fn().mockRejectedValue(new Error('Create denied')),
          importItems: importSpy,
        },
      ),
    ).rejects.toThrow('Create denied');
    expect(importSpy).not.toHaveBeenCalled();

    // 2. Session creation succeeds, import throws before completing -> preserves sessionId
    const partial = await startCollaborativeWarmupSession(
      fakeDb,
      'team-a',
      'u1',
      { title: 'Warm-up', status: 'active', items: [] },
      {
        createSession: vi.fn().mockResolvedValue('sess-created-1'),
        importItems: vi.fn().mockRejectedValue(new Error('Network dropped during listTeamProblems')),
      },
    );
    expect(partial).toEqual({
      sessionId: 'sess-created-1',
      importResult: null,
      importError: 'Network dropped during listTeamProblems',
    });

    // 3. Both succeed -> returns exact import counts without importError
    const ok = await startCollaborativeWarmupSession(
      fakeDb,
      'team-a',
      'u1',
      { title: 'Warm-up', status: 'scheduled', items: [] },
      {
        createSession: vi.fn().mockResolvedValue('sess-created-2'),
        importItems: vi.fn().mockResolvedValue({
          imported: 2,
          skippedDuplicates: 1,
          skippedInvalid: 0,
          failed: 0,
        }),
      },
    );
    expect(ok).toEqual({
      sessionId: 'sess-created-2',
      importResult: {
        imported: 2,
        skippedDuplicates: 1,
        skippedInvalid: 0,
        failed: 0,
      },
    });
  });
});
