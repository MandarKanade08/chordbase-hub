/** Shown inside the app frame while a page loads (spec 03: skeletons, e.g. during a database cold start). */
export default function Loading() {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="skeleton h-8 w-40" />
      <div aria-hidden className="skeleton h-11 w-full" />
      <div aria-hidden className="divide-y divide-border border-y border-border">
        {['w-1/2', 'w-2/5', 'w-3/5', 'w-1/3', 'w-1/2', 'w-2/5'].map((width, index) => (
          <div key={index} className="space-y-2 py-3.5">
            <div className={`skeleton h-4 ${width}`} />
            <div className="skeleton h-3 w-1/4" />
          </div>
        ))}
      </div>
    </div>
  );
}
