import { describe, expect, it, vi } from 'vitest';
import { DomainError, fail, ok, toResult } from './result';

describe('ActionResult helpers', () => {
  it('ok wraps data', () => {
    expect(ok({ id: 1 })).toEqual({ ok: true, data: { id: 1 } });
  });

  it('fail builds a typed error with optional field errors and details', () => {
    expect(fail('VALIDATION', 'Bad input', { fieldErrors: { title: ['Required'] } })).toEqual({
      ok: false,
      error: { code: 'VALIDATION', message: 'Bad input', fieldErrors: { title: ['Required'] } },
    });
    expect(fail('CONFLICT', 'Duplicate', { details: { matches: [1] } })).toEqual({
      ok: false,
      error: { code: 'CONFLICT', message: 'Duplicate', details: { matches: [1] } },
    });
  });
});

describe('toResult', () => {
  it('returns ok for a successful call', async () => {
    await expect(toResult(async () => 42)).resolves.toEqual({ ok: true, data: 42 });
  });

  it('converts DomainError into a typed failure, keeping details', async () => {
    const result = await toResult(async () => {
      throw new DomainError('CONFLICT', 'Suggestion closed', {
        fieldErrors: { value: ['closed'] },
        details: { id: 'x' },
      });
    });
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'CONFLICT',
        message: 'Suggestion closed',
        fieldErrors: { value: ['closed'] },
        details: { id: 'x' },
      },
    });
  });

  it('hides unexpected errors behind INTERNAL and reports them once', async () => {
    const onUnexpected = vi.fn();
    const boom = new Error('db password is hunter2');
    const result = await toResult(async () => {
      throw boom;
    }, onUnexpected);
    expect(onUnexpected).toHaveBeenCalledExactlyOnceWith(boom);
    expect(result).toEqual({
      ok: false,
      error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' },
    });
    expect(JSON.stringify(result)).not.toContain('hunter2');
  });

  it('tolerates a missing unexpected-error handler', async () => {
    const result = await toResult(async () => {
      throw new Error('x');
    });
    expect(result.ok).toBe(false);
  });
});
