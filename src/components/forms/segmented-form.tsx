'use client';

import { useActionState } from 'react';
import { INITIAL_FORM_STATE, type FormState } from '@/lib/form-state';
import { cn } from '@/lib/utils';

export const segmentGroupClass = 'inline-flex rounded-lg bg-muted p-0.5';

export function segmentClass(selected: boolean): string {
  return cn(
    'min-h-11 cursor-pointer rounded-md px-3 text-sm whitespace-nowrap transition-colors disabled:cursor-default md:min-h-8',
    selected
      ? 'bg-background font-medium text-foreground shadow-sm shadow-black/10'
      : 'text-muted-foreground hover:text-foreground',
  );
}

/**
 * One value out of a few, saved the moment it is chosen (spec 03, interaction principle 2):
 * a segmented control whose segments are submit buttons of one small form.
 */
export function SegmentedForm({
  action,
  hidden = {},
  name,
  options,
  current,
  label,
  className,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  /** Extra values posted with the form (never trusted for authorisation). */
  hidden?: Record<string, string>;
  /** Form field the chosen option is posted as. */
  name: string;
  options: readonly { value: string; label: string }[];
  current: string;
  /** Accessible name of the group, e.g. "Status". */
  label: string;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL_FORM_STATE);
  return (
    <form action={formAction} className={className}>
      {Object.entries(hidden).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <div
        role="group"
        aria-label={label}
        className={cn(segmentGroupClass, 'max-w-full flex-wrap', pending && 'opacity-60')}
      >
        {options.map((option) => {
          const selected = option.value === current;
          return (
            <button
              key={option.value}
              // The chosen segment does not submit again.
              type={selected ? 'button' : 'submit'}
              name={name}
              value={option.value}
              disabled={pending}
              aria-pressed={selected}
              className={segmentClass(selected)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <div aria-live="polite" className="*:mt-2">
        {state.error && (
          <p role="alert" className="text-sm text-danger">
            {state.error}
          </p>
        )}
        {state.notice && <p className="text-sm text-muted-foreground">{state.notice}</p>}
      </div>
    </form>
  );
}
