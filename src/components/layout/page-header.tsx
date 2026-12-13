import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

/** Top of every page: optional way back, the title, a line of context, and the page's one main action. */
export function PageHeader({
  title,
  back,
  top,
  badge,
  description,
  action,
}: {
  title: string;
  back?: { href: string; label: string };
  /** Replaces the plain back link, e.g. with a back link plus previous / next (`TrailPager`). */
  top?: ReactNode;
  /** Shown beside the title, e.g. a status. */
  badge?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="space-y-1">
      {top}
      {!top && back && (
        <Link
          href={back.href}
          className="-ml-1 inline-flex min-h-11 items-center gap-0.5 pr-2 text-sm text-muted-foreground transition-colors hover:text-foreground md:min-h-9"
        >
          <ChevronLeft aria-hidden className="size-4" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 space-y-1">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight text-balance">
            {title}
            {badge}
          </h1>
          {description && <div className="text-sm text-muted-foreground">{description}</div>}
        </div>
        {action}
      </div>
    </header>
  );
}

/** A titled group inside a page. The heading is a quiet label, not a second title. */
export function Section({
  title,
  id,
  aside,
  children,
  className,
}: {
  title: string;
  /** Unique on the page; ties the heading to the section for assistive technology. */
  id: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={className}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id={id} className="eyebrow">
          {title}
        </h2>
        {aside && <div className="text-sm text-muted-foreground">{aside}</div>}
      </div>
      {children}
    </section>
  );
}
