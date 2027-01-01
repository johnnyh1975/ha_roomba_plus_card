import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TwoTap } from '../src/two-tap';
import { atLeast } from '../src/version-check';

describe('two taps for what cannot be undone', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('the first tap asks, the second within five seconds goes', () => {
    const changed = vi.fn();
    const tap = new TwoTap(changed);
    expect(tap.tap('a')).toBe(false);
    expect(tap.armed).toBe('a');
    expect(changed).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(600);
    expect(tap.tap('a')).toBe(true);
    expect(tap.armed).toBeNull();
  });

  it('a double click is one tap, and another thing is asked anew', () => {
    const tap = new TwoTap(() => {});
    tap.tap('a');
    vi.advanceTimersByTime(200);
    expect(tap.tap('a')).toBe(false);
    vi.advanceTimersByTime(600);
    expect(tap.tap('b')).toBe(false);
    expect(tap.armed).toBe('b');
  });

  it('the question goes after five seconds, and the card hears of it', () => {
    const changed = vi.fn();
    const tap = new TwoTap(changed);
    tap.tap('a');
    vi.advanceTimersByTime(3000);
    tap.tap('b');
    vi.advanceTimersByTime(4900);
    expect(tap.armed).toBe('b');            // its own five seconds, not a's
    vi.advanceTimersByTime(200);
    expect(tap.armed).toBeNull();
    expect(changed).toHaveBeenCalledTimes(3);
  });
});

describe('atLeast()', () => {
  it('a version that is not known is not enough', () => {
    expect(atLeast('4.9.3', '4.9.3')).toBe(true);
    expect(atLeast('4.9.3b4', '4.9.3')).toBe(false);
    expect(atLeast(null, '4.9.3')).toBe(false);
  });
});
