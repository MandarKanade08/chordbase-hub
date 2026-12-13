import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { fail, ok } from './result';
import { errorState, formDataToObject, toFormState, validationState } from './form-state';

describe('form state helpers', () => {
  it('maps errors, keeping field errors', () => {
    expect(errorState({ code: 'VALIDATION', message: 'Bad', fieldErrors: { a: ['x'] } })).toEqual({
      error: 'Bad',
      fieldErrors: { a: ['x'] },
    });
    expect(toFormState(fail('FORBIDDEN', 'No'))).toEqual({ error: 'No', fieldErrors: undefined });
  });

  it('maps successes, optionally with a notice or link', () => {
    expect(toFormState(ok(1))).toEqual({});
    expect(toFormState(ok('tok'), (t) => ({ link: `/join/${t}` }))).toEqual({ link: '/join/tok' });
  });

  it('turns zod errors into field errors and a first message', () => {
    const parsed = z
      .object({ email: z.email('Enter a valid email address.') })
      .safeParse({ email: 'x' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(validationState(parsed.error)).toEqual({
        error: 'Enter a valid email address.',
        fieldErrors: { email: ['Enter a valid email address.'] },
      });
    }
    const form = z.object({}).strict().safeParse({ extra: 1 });
    if (!form.success) expect(validationState(form.error).error).toBeTruthy();
  });

  it('falls back to a generic message when there is no detail', () => {
    const error = new z.ZodError([]);
    expect(validationState(error).error).toBe('Please check the form.');
  });

  it('reads string fields from FormData and ignores files', () => {
    const fd = new FormData();
    fd.set('a', '1');
    fd.set('file', new Blob(['x']), 'x.txt');
    expect(formDataToObject(fd)).toEqual({ a: '1' });
  });
});

describe('parseForm', () => {
  const schema = z.object({ name: z.string().min(2, 'Too short.') });

  it('returns the parsed data for a valid form', async () => {
    const { parseForm } = await import('./form-state');
    const fd = new FormData();
    fd.set('name', 'Ada');
    expect(parseForm(schema, fd)).toEqual({ data: { name: 'Ada' } });
  });

  it('returns a form state with field errors for an invalid form', async () => {
    const { parseForm } = await import('./form-state');
    const fd = new FormData();
    fd.set('name', 'A');
    expect(parseForm(schema, fd)).toEqual({
      state: { error: 'Too short.', fieldErrors: { name: ['Too short.'] } },
    });
  });
});

describe('formDataToObject and characters the database cannot store', () => {
  it('drops NUL characters instead of letting a query fail on them', () => {
    const fd = new FormData();
    fd.set('title', 'A\u0000B');
    fd.set('body', '\u0000\u0000');
    expect(formDataToObject(fd)).toEqual({ title: 'AB', body: '' });
  });
});
