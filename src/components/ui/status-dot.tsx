import { cn } from '@/lib/utils';

export type Tone = 'neutral' | 'ok' | 'warn' | 'info' | 'danger';

const DOT: Record<Tone, string> = {
  neutral: 'bg-muted-foreground/50',
  ok: 'bg-ok',
  warn: 'bg-warn',
  info: 'bg-info',
  danger: 'bg-danger',
};

/** A status as a coloured dot plus its name: the colour helps, the word carries the meaning. */
export function StatusDot({
  tone,
  children,
  className,
  labelClassName,
}: {
  tone: Tone;
  children: string;
  className?: string;
  /** For example `max-sm:sr-only` to keep only the dot where space is tight. */
  labelClassName?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-normal whitespace-nowrap text-muted-foreground',
        className,
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', DOT[tone])} />
      <span className={labelClassName}>{children}</span>
    </span>
  );
}
