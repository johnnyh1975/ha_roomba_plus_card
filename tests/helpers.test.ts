import { describe, it, expect } from 'vitest';
import { escapeRegExp } from './helpers';

describe('escapeRegExp (test helper, CodeQL alert #1)', () => {
  it('matches the string literally, backslash and every metacharacter included', () => {
    for (const s of ['left:12.50%;top:3.00%', 'a\\b', 'x.*+?^${}()|[]y', '\\.']) {
      expect(new RegExp(`^${escapeRegExp(s)}$`).test(s)).toBe(true);
    }
  });
  it('negative control: escaping only dots (the old helper) fails on a backslash', () => {
    const dotsOnly = (s: string) => s.replace(/[.]/g, '\\.');
    expect(new RegExp(`^${dotsOnly('a\\.b')}$`).test('a\\.b')).toBe(false);
    expect(new RegExp(`^${escapeRegExp('a\\.b')}$`).test('a\\.b')).toBe(true);
  });
});
