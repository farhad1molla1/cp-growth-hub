export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'cp-growth-hub:theme';
export const DEFAULT_THEME: ThemeMode = 'light';

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export function isValidTheme(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

function getSafeStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Reads the persisted explicit theme selection.
 * Never falls back to prefers-color-scheme; always defaults to 'light'.
 */
export function getInitialTheme(storage: StorageLike | null = getSafeStorage()): ThemeMode {
  if (!storage) return DEFAULT_THEME;
  try {
    const raw = storage.getItem(THEME_STORAGE_KEY);
    return isValidTheme(raw) ? raw : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function persistTheme(
  theme: ThemeMode,
  storage: StorageLike | null = getSafeStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota or restricted-mode errors.
  }
}

export function applyTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
}
