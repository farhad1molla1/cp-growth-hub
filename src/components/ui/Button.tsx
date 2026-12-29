import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-accent-contrast border border-accent hover:bg-accent-hover hover:border-accent-hover active:opacity-90 disabled:opacity-50',
  secondary:
    'bg-surface-2 text-content-primary border border-line-strong hover:bg-surface-3 active:bg-surface-1 disabled:text-content-muted disabled:opacity-60',
  ghost:
    'bg-transparent text-content-secondary border border-transparent hover:bg-surface-2 hover:text-content-primary active:bg-surface-3 disabled:text-content-muted disabled:opacity-50',
  danger:
    'bg-danger-subtle text-danger border border-danger/40 hover:bg-danger/20 hover:border-danger/60 active:opacity-90 disabled:opacity-50',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-9 px-4 text-sm',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-control font-medium transition-colors disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    />
  );
}
