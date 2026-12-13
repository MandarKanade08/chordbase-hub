'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useRef, useState, type ReactNode } from 'react';
import { Button, type ButtonSize, type ButtonVariant } from '@/components/ui/button';
import { INITIAL_FORM_STATE, type FormState } from '@/lib/form-state';
import { cn } from '@/lib/utils';
import { CopyField } from './copy-field';

export interface FieldSpec {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'password' | 'url' | 'textarea' | 'select' | 'datetime-local';
  /** For `select`: the choices. An empty `value` means "not set". */
  options?: { value: string; label: string }[];
  autoComplete?: string;
  /** Example of what to type, shown in the empty field. Never a substitute for the label. */
  placeholder?: string;
  hint?: string;
  defaultValue?: string;
  required?: boolean;
}

interface ActionFormProps {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  fields?: FieldSpec[];
  /** Extra values posted with the form (never trusted for authorisation). */
  hidden?: Record<string, string>;
  submitLabel: string;
  pendingLabel?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** A button on its own (used inside lists and rows): no vertical rhythm, compact feedback. */
  inline?: boolean;
  /** Fields and button side by side on one line (for a single short field). */
  row?: boolean;
  /**
   * Ask before submitting (spec 03, interaction principle 3): the first press only reveals the
   * question; `label` is the button that then really submits.
   */
  confirm?: { message: string; label: string };
  className?: string;
  /** Label of the second submit button shown when likely duplicates were found. */
  duplicateConfirmLabel?: string;
  /** Show only the first N fields; the rest sit behind a "More details" disclosure. */
  moreAfter?: number;
  /** Extra inputs that are not plain fields (for example a picture chooser), shown above the fields. */
  children?: ReactNode;
}

/**
 * Generic form for Server Actions: labelled fields, inline field errors, a polite live region for
 * the result, a copy box for one-time links, and the "use existing / add anyway" duplicate prompt.
 * Works without extra client code per form.
 */
export function ActionForm({
  action,
  fields = [],
  hidden = {},
  submitLabel,
  pendingLabel = 'Working…',
  variant = 'primary',
  size,
  inline = false,
  row = false,
  confirm,
  className,
  duplicateConfirmLabel = 'Add anyway (different version)',
  moreAfter,
  children,
}: ActionFormProps) {
  // React clears uncontrolled fields after every submission. Remember what was typed (never
  // passwords) so a validation error does not make people retype everything.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const confirmDuplicate = useRef<HTMLInputElement>(null);
  const [state, formAction, pending] = useActionState(
    async (prev: FormState, formData: FormData) => {
      const values: Record<string, string> = {};
      for (const field of fields) {
        const value = formData.get(field.name);
        if (field.type !== 'password' && typeof value === 'string') values[field.name] = value;
      }
      setTyped(values);
      setConfirming(false);
      const result = await action(prev, formData);
      // What was typed is kept only while it still has to be corrected. After a save the fields
      // show what the server now holds; otherwise a later save of this form would post stale
      // values and, for example, wipe a link that was saved elsewhere on the page in between.
      if (!result.error && !result.fieldErrors && !result.duplicates) setTyped({});
      return result;
    },
    INITIAL_FORM_STATE,
  );

  const errorShownInline = fields.some((f) => state.fieldErrors?.[f.name]);
  const buttonSize = size ?? (inline ? 'sm' : 'default');
  const moreHasError =
    moreAfter !== undefined && fields.slice(moreAfter).some((f) => state.fieldErrors?.[f.name]);

  const renderedFields = fields.map((field) => {
    const errors = state.fieldErrors?.[field.name];
    const id = `f-${field.name}`;
    const optional = field.required === false;
    const common = {
      id,
      name: field.name,
      defaultValue: typed[field.name] ?? field.defaultValue,
      required: !optional,
      'aria-invalid': errors ? true : undefined,
      'aria-describedby': errors ? `${id}-error` : field.hint ? `${id}-hint` : undefined,
    } as const;
    return (
      <div key={field.name} className={cn('space-y-1.5', row && 'min-w-0 flex-1')}>
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={id} className="block text-sm font-medium">
            {field.label}
          </label>
          {optional && <span className="text-xs text-muted-foreground">Optional</span>}
        </div>
        {field.type === 'textarea' ? (
          <textarea {...common} rows={3} className="field py-2.5" />
        ) : field.type === 'select' ? (
          <select {...common} className="field">
            {field.options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...common}
            type={field.type ?? 'text'}
            autoComplete={field.autoComplete}
            placeholder={field.placeholder}
            className="field"
          />
        )}
        {field.hint && !errors && (
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {field.hint}
          </p>
        )}
        {errors && (
          <p id={`${id}-error`} className="text-sm text-danger">
            {errors[0]}
          </p>
        )}
      </div>
    );
  });

  const submit =
    confirm && !confirming ? (
      <Button
        type="button"
        variant={variant}
        size={buttonSize}
        disabled={pending}
        onClick={() => setConfirming(true)}
      >
        {pending ? pendingLabel : submitLabel}
      </Button>
    ) : confirm ? (
      <div
        role="group"
        aria-label={confirm.message}
        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-muted px-3 py-2"
      >
        <p className="text-sm">{confirm.message}</p>
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={pending} autoFocus>
            {pending ? pendingLabel : confirm.label}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => setConfirming(false)}
          >
            Cancel
          </Button>
        </div>
      </div>
    ) : (
      <Button type="submit" variant={variant} size={buttonSize} disabled={pending}>
        {pending ? pendingLabel : submitLabel}
      </Button>
    );

  const spaced = !inline && !row;

  return (
    <form action={formAction} className={cn(spaced && 'space-y-4', className)}>
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}

      {children}

      {row ? (
        <div className="flex items-end gap-2">
          {renderedFields}
          {submit}
        </div>
      ) : moreAfter === undefined ? (
        renderedFields
      ) : (
        <>
          {renderedFields.slice(0, moreAfter)}
          {/* Opened for the member when a field inside needs attention. */}
          <details open={moreHasError || undefined} className="group">
            <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
              <ChevronRight
                aria-hidden
                className="size-4 transition-transform group-open:rotate-90"
              />
              More details
            </summary>
            <div className="space-y-4 pt-2">{renderedFields.slice(moreAfter)}</div>
          </details>
        </>
      )}

      {state.duplicates && state.duplicates.length > 0 && (
        <div role="alert" className="space-y-3 rounded-lg bg-muted p-4">
          <p className="text-sm font-medium">{state.error}</p>
          <ul className="space-y-1 text-sm">
            {state.duplicates.map((match) => (
              <li key={match.id} className="flex flex-wrap items-center gap-x-3">
                <span>
                  {match.title}
                  {match.artist ? ` — ${match.artist}` : ''}
                  {match.archived ? ' (archived)' : ''}
                </span>
                <Link href={`/songs/${match.id}`} className="font-medium underline">
                  Use existing
                </Link>
              </li>
            ))}
          </ul>
          {/*
            Not a submit button: it sits above the form's own button, and the first submit button
            of a form is the one the Enter key presses. "Add anyway" must be a deliberate choice
            (AC-03.1), so it sets the flag and submits itself.
          */}
          <input ref={confirmDuplicate} type="hidden" name="confirmNotDuplicate" defaultValue="" />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={(event) => {
              if (confirmDuplicate.current) confirmDuplicate.current.value = 'true';
              event.currentTarget.form?.requestSubmit();
            }}
          >
            {duplicateConfirmLabel}
          </Button>
        </div>
      )}

      {!row && submit}

      <div aria-live="polite" className={cn(spaced ? 'space-y-2' : '*:mt-2')}>
        {state.error && !errorShownInline && !state.duplicates && (
          <p role="alert" className="text-sm text-danger">
            {state.error}
          </p>
        )}
        {state.notice && <p className="text-sm text-muted-foreground">{state.notice}</p>}
        {state.link && <CopyField value={state.link} />}
      </div>
    </form>
  );
}
