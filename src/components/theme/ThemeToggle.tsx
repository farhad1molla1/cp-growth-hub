import { Moon, Sun } from 'lucide-react';
import { useTheme } from './ThemeContext';

/**
 * Compact footer icon-button toggle for sidebar and mobile drawer.
 */
export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-control border border-line-subtle bg-surface-1 text-content-secondary transition-colors hover:bg-surface-2 hover:text-content-primary"
    >
      {isDark ? (
        <Sun className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Moon className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </button>
  );
}

/**
 * Explicit labeled segmented Light / Dark selector for the Account page.
 */
export function ThemeSelector() {
  const { theme, setTheme } = useTheme();

  return (
    <div
      role="group"
      aria-label="Theme preference"
      className="inline-flex rounded-control border border-line-subtle bg-surface-2 p-0.5"
    >
      <button
        type="button"
        onClick={() => setTheme('light')}
        aria-pressed={theme === 'light'}
        className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-control px-3 text-xs font-medium transition-colors ${
          theme === 'light'
            ? 'bg-accent-subtle text-content-primary ring-1 ring-inset ring-accent/30'
            : 'text-content-secondary hover:text-content-primary'
        }`}
      >
        <Sun
          className={`h-3.5 w-3.5 ${
            theme === 'light' ? 'text-accent' : 'text-content-muted'
          }`}
          aria-hidden="true"
        />
        <span>Light</span>
      </button>
      <button
        type="button"
        onClick={() => setTheme('dark')}
        aria-pressed={theme === 'dark'}
        className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-control px-3 text-xs font-medium transition-colors ${
          theme === 'dark'
            ? 'bg-accent-subtle text-content-primary ring-1 ring-inset ring-accent/30'
            : 'text-content-secondary hover:text-content-primary'
        }`}
      >
        <Moon
          className={`h-3.5 w-3.5 ${
            theme === 'dark' ? 'text-accent' : 'text-content-muted'
          }`}
          aria-hidden="true"
        />
        <span>Dark</span>
      </button>
    </div>
  );
}
