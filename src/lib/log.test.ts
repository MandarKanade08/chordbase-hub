import { afterEach, describe, expect, it, vi } from 'vitest';
import { logUnexpected } from './log';

afterEach(() => vi.restoreAllMocks());

describe('logUnexpected', () => {
  it('logs the scope and error name only, never the message', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logUnexpected('songs action')(new TypeError('secret detail with ada@example.com'));
    expect(spy).toHaveBeenCalledWith('songs action failed:', 'TypeError');
    expect(JSON.stringify(spy.mock.calls)).not.toContain('ada@example.com');
  });

  it('handles non-error throws', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logUnexpected('x')('boom');
    expect(spy).toHaveBeenCalledWith('x failed:', 'unknown error');
  });
});
