import { useId, type InputHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function Input({
  label,
  hint,
  error,
  id,
  name,
  className = '',
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const inputName = name ?? inputId;
  const descriptionId = hint || error ? `${inputId}-desc` : undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={inputId}
        className="block text-xs font-medium text-content-secondary"
      >
        {label}
      </label>
      <input
        id={inputId}
        name={inputName}
        aria-invalid={Boolean(error)}
        aria-describedby={descriptionId}
        className={`block h-9 w-full rounded-control border bg-surface-2 px-3 text-sm text-content-primary placeholder:text-content-muted transition-colors hover:border-line-strong focus:border-accent disabled:cursor-not-allowed disabled:bg-surface-1 disabled:text-content-muted disabled:opacity-70 ${
          error ? 'border-danger/70 focus:border-danger' : 'border-line-subtle'
        } ${className}`}
        {...props}
      />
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
