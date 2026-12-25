// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { rememberedView, rememberView, HOUSEHOLD_VIEW, VIEW_MEMORY_KEY, VIEW_MEMORY_LIMIT } from '../src/view-memory';

const list = ['vacuum.a', 'vacuum.b'];

describe('view memory (3.5, G1)', () => {
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it('keeps the robot or the household view, per list of robots', () => {
    expect(rememberedView(list)).toBeNull();
    rememberView(list, 'vacuum.b');
    expect(rememberedView(list)).toBe('vacuum.b');
    expect(rememberedView(['vacuum.b', 'vacuum.a'])).toBe('vacuum.b');   // order does not matter
    expect(rememberedView(['vacuum.a', 'vacuum.c'])).toBeNull();
    rememberView(list, HOUSEHOLD_VIEW);
    expect(rememberedView(list)).toBe(HOUSEHOLD_VIEW);
  });

  it('a stored view that is no robot of the card is ignored', () => {
    rememberView(list, 'vacuum.gone');
    expect(rememberedView(list)).toBeNull();
  });

  it('broken or missing storage only forgets', () => {
    localStorage.setItem(VIEW_MEMORY_KEY, '{not json');
    expect(rememberedView(list)).toBeNull();
    localStorage.setItem(VIEW_MEMORY_KEY, '[1]');
    expect(rememberedView(list)).toBeNull();
    vi.stubGlobal('localStorage', { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } });
    expect(() => rememberView(list, 'vacuum.a')).not.toThrow();
    expect(rememberedView(list)).toBeNull();
    vi.unstubAllGlobals();
  });

  it('is bounded: the oldest goes', () => {
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now++);
    for (let i = 0; i <= VIEW_MEMORY_LIMIT; i++) rememberView([`vacuum.a${i}`, 'vacuum.b'], 'vacuum.b');
    expect(Object.keys(JSON.parse(localStorage.getItem(VIEW_MEMORY_KEY)!))).toHaveLength(VIEW_MEMORY_LIMIT);
    expect(rememberedView(['vacuum.a0', 'vacuum.b'])).toBeNull();
    expect(rememberedView([`vacuum.a${VIEW_MEMORY_LIMIT}`, 'vacuum.b'])).toBe('vacuum.b');
  });
});
