import { Code2 } from 'lucide-react';

export interface BrandMarkProps {
  subtitle?: string;
}

export function BrandMark({ subtitle }: BrandMarkProps) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-control border border-accent/30 bg-accent-subtle text-accent"
        aria-hidden="true"
      >
        <Code2 className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold tracking-tight text-content-primary">
          CP Growth Hub
        </div>
        {subtitle ? (
          <div className="truncate text-[11px] font-medium text-content-muted">
            {subtitle}
          </div>
        ) : null}
      </div>
    </div>
  );
}
