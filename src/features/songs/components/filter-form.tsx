'use client';

import { useRouter } from 'next/navigation';
import { useRef, type ReactNode } from 'react';

/**
 * A GET form of filters that applies as soon as one of them changes, without a page reload.
 * Without JavaScript it still works as a normal form: include a submit button among `children`.
 */
export function FilterForm({
  action,
  children,
  className,
}: {
  /** The page the filters belong to, e.g. `/songs`. */
  action: string;
  children: ReactNode;
  className?: string;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);

  function apply() {
    if (!form.current) return;
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(form.current).entries()) {
      if (typeof value === 'string' && value !== '') query.set(key, value);
    }
    const text = query.toString();
    router.replace(text ? `${action}?${text}` : action, { scroll: false });
  }

  return (
    <form
      ref={form}
      method="get"
      action={action}
      onChange={apply}
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
      className={className}
    >
      {children}
    </form>
  );
}
