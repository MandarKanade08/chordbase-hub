'use client';

import { Button } from '@/components/ui/button';

/**
 * Something unexpected failed while showing a page: say so and offer to try again (spec 03,
 * principle 4). `retry` re-fetches the page from the server, which is what a failed load needs.
 */
export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-dashed border-border px-6 py-12 text-center"
    >
      <p className="text-sm font-medium">Something went wrong</p>
      <p className="mt-0.5 text-sm text-muted-foreground">
        Nothing was lost. Try again; if it keeps happening, reload the page.
      </p>
      <Button type="button" size="sm" className="mt-5" onClick={() => retry()}>
        Try again
      </Button>
    </div>
  );
}
