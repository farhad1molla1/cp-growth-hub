import { useId, type SelectHTMLAttributes } from 'react';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function Select({
  label,
  hint,
  error,
  id,
  name,
  className = '',
  children,
  ...props
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const selectName = name ?? selectId;
  const descriptionId = hint || error ? `${selectId}-desc` : undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={selectId}
        className="block text-xs font-medium text-content-secondary"
      >
        {label}
      </label>
      <select
        id={selectId}
        name={selectName}
        aria-invalid={Boolean(error)}
        aria-describedby={descriptionId}
        className={`block h-9 w-full rounded-control border bg-surface-2 px-3 text-sm text-content-primary transition-colors hover:border-line-strong focus:border-accent disabled:cursor-not-allowed disabled:bg-surface-1 disabled:text-content-muted disabled:opacity-70 ${
          error ? 'border-danger/70 focus:border-danger' : 'border-line-subtle'
        } ${className}`}
        {...props}
      >
        {children}
      </select>
      {error ? (
        <p id={descriptionId} role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={descriptionId} className="text-xs text-content-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
