import {
  AlertCircle,
  Inbox,
  Loader2,
  Lock,
} from 'lucide-react';
import type { ReactNode } from 'react';

export type StatePanelKind = 'loading' | 'empty' | 'error' | 'denied';

export interface StatePanelProps {
  kind: StatePanelKind;
  title: string;
  description: string;
  action?: ReactNode;
}

const STATE_ICON = {
  loading: Loader2,
  empty: Inbox,
  error: AlertCircle,
  denied: Lock,
} as const;

const STATE_ACCENT = {
  loading: 'text-teal-700 animate-spin',
  empty: 'text-slate-500',
  error: 'text-red-700',
  denied: 'text-amber-700',
} as const;

/**
 * Reusable presentation pattern for loading, empty, error, and
 * permission-denied states (H1 NFR-REL-01).
 */
export function StatePanel({ kind, title, description, action }: StatePanelProps) {
  const Icon = STATE_ICON[kind];

  return (
    <section
      role={kind === 'error' ? 'alert' : 'status'}
      aria-live={kind === 'loading' ? 'polite' : undefined}
      className="flex flex-col items-start gap-3 rounded-lg border border-slate-200 bg-white p-6"
    >
      <div className="flex items-center gap-2.5">
        <Icon className={`h-5 w-5 shrink-0 ${STATE_ACCENT[kind]}`} aria-hidden="true" />
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      </div>
      <p className="max-w-2xl text-sm leading-relaxed text-slate-600">{description}</p>
      {action ? <div className="pt-1">{action}</div> : null}
    </section>
  );
}
