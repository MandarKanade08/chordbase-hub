import { describe, expect, it } from 'vitest';
import {
  isPlaceholderEmail,
  isValidLoginId,
  loginIdBase,
  normalizeLoginId,
  placeholderEmail,
  uniqueLoginId,
  visibleEmail,
} from './login-id';

describe('login ID rules', () => {
  it.each(['john.doe', 'abc', 'a1b', 'maya_rao-2', 'x'.repeat(30)])('accepts %s', (value) => {
    expect(isValidLoginId(value)).toBe(true);
  });

  it.each([
    'ab', // too short
    'x'.repeat(31), // too long
    'John.Doe', // capitals must be folded first
    'john doe',
    'john@doe',
    '.john',
    'john.',
    'jöhn',
    '',
  ])('refuses %j', (value) => {
    expect(isValidLoginId(value)).toBe(false);
  });

  it('normalises what was typed', () => {
    expect(normalizeLoginId('  John.Doe ')).toBe('john.doe');
    expect(isValidLoginId(normalizeLoginId('  John.Doe '))).toBe(true);
  });
});

describe('the "no email" placeholder', () => {
  it('is recognised and never shown', () => {
    const address = placeholderEmail('ABC-123');
    expect(address).toBe('abc-123@no-email.invalid');
    expect(isPlaceholderEmail(address)).toBe(true);
    expect(isPlaceholderEmail('ABC@NO-EMAIL.INVALID')).toBe(true);
    expect(visibleEmail(address)).toBeNull();
  });

  it('leaves real addresses alone', () => {
    expect(isPlaceholderEmail('ada@example.com')).toBe(false);
    expect(visibleEmail('ada@example.com')).toBe('ada@example.com');
  });
});

describe('login IDs for people who had none', () => {
  it.each([
    ['John.Doe@example.com', 'john.doe'],
    ['maya_rao-2@x.org', 'maya_rao-2'],
    ['first+tag@x.org', 'firsttag'],
    ['.dotted.@x.org', 'dotted'],
    ['a@x.org', 'member'], // too short to be an ID
    ['???@x.org', 'member'],
    ['Zoë@x.org', 'member'], // "zo" is left: too short
    ['x'.repeat(40) + '@x.org', 'x'.repeat(24)],
    ['abcdefghijklmnopqrstuvw.zzz@x.org', 'abcdefghijklmnopqrstuvw'], // no trailing dot after the cut
    ['Maya Rao', 'mayarao'],
  ])('%s -> %s', (source, expected) => {
    expect(loginIdBase(source)).toBe(expected);
    expect(isValidLoginId(loginIdBase(source))).toBe(true);
  });

  it('numbers the second and third person who would get the same ID', () => {
    const taken = new Set<string>(['bo2']);
    expect(uniqueLoginId('bo', taken)).toBe('bo');
    expect(uniqueLoginId('bo', taken)).toBe('bo3'); // "bo2" already belongs to someone
    expect(uniqueLoginId('bo', taken)).toBe('bo4');
    expect([...taken].sort()).toEqual(['bo', 'bo2', 'bo3', 'bo4']);
  });
});
