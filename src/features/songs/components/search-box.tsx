'use client';

import { Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/** Search field synced to `?q=` with a 250 ms debounce (spec 03). Other filters are kept. */
export function SearchBox({ initial }: { initial: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(initial);
  const first = useRef(true);
  const input = useRef<HTMLInputElement>(null);

  // "/" jumps to the search field from anywhere on the page, as on most list screens.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (value.trim()) next.set('q', value);
      else next.delete('q');
      next.delete('page');
      const query = next.toString();
      // Stay where the member is: on a playlist the box sits below the songs, and a jump to the
      // top after every keystroke would take it off the screen.
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }, 250);
    return () => clearTimeout(timer);
    // `params` is read when the timer fires; re-running on every URL change would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="relative">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <input
        ref={input}
        type="search"
        name="q"
        aria-keyshortcuts="/"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Search title or artist ( / )"
        aria-label="Search songs"
        autoComplete="off"
        className="field pl-9"
      />
    </div>
  );
}
