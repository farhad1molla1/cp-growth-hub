import { useId, type TextareaHTMLAttributes } from 'react';

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function Textarea({
  label,
  hint,
  error,
  id,
  name,
  className = '',
  ...props
}: TextareaProps) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;
  const textareaName = name ?? textareaId;
  const descriptionId = hint || error ? `${textareaId}-desc` : undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={textareaId}
        className="block text-xs font-medium text-content-secondary"
      >
        {label}
      </label>
      <textarea
        id={textareaId}
        name={textareaName}
        aria-invalid={Boolean(error)}
        aria-describedby={descriptionId}
        className={`block w-full rounded-control border bg-surface-2 px-3 py-2 text-sm text-content-primary placeholder:text-content-muted transition-colors hover:border-line-strong focus:border-accent disabled:cursor-not-allowed disabled:bg-surface-1 disabled:text-content-muted disabled:opacity-70 ${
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
