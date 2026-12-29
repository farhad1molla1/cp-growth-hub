import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  getInitialTheme,
  isValidTheme,
  persistTheme,
  type StorageLike,
} from '../../src/lib/theme';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('theme preference helpers', () => {
  it('defaults to light when storage is empty or unavailable', () => {
    expect(DEFAULT_THEME).toBe('light');
    expect(getInitialTheme(createMemoryStorage())).toBe('light');
    expect(getInitialTheme(null)).toBe('light');
  });

  it('restores explicit saved light and dark preferences', () => {
    expect(getInitialTheme(createMemoryStorage({ [THEME_STORAGE_KEY]: 'dark' }))).toBe('dark');
    expect(getInitialTheme(createMemoryStorage({ [THEME_STORAGE_KEY]: 'light' }))).toBe('light');
  });

  it('falls back to light on invalid stored values or storage errors', () => {
    expect(getInitialTheme(createMemoryStorage({ [THEME_STORAGE_KEY]: 'system' }))).toBe('light');
    expect(getInitialTheme(createMemoryStorage({ [THEME_STORAGE_KEY]: '' }))).toBe('light');

    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(getInitialTheme(throwingStorage)).toBe('light');
    expect(() => persistTheme('dark', throwingStorage)).not.toThrow();
  });

  it('persists explicit selection under the approved storage key', () => {
    const storage = createMemoryStorage();
    persistTheme('dark', storage);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    persistTheme('light', storage);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(isValidTheme('light')).toBe(true);
    expect(isValidTheme('dark')).toBe(true);
    expect(isValidTheme('auto')).toBe(false);
  });
});
