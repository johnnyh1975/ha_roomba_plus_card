import { describe, it, expect, vi } from 'vitest';
import { Subscriptions } from '../src/subscriptions';

const tick = () => new Promise(r => setTimeout(r, 0));

describe('Subscriptions', () => {
  it('subscribes once per key', async () => {
    const subs = new Subscriptions();
    const sub = vi.fn(async () => () => {});
    subs.add('a', sub);
    subs.add('a', sub);
    await tick();
    subs.add('a', sub);
    expect(sub).toHaveBeenCalledTimes(1);
  });

  it('clear() ends open subscriptions', async () => {
    const subs = new Subscriptions();
    const unsub = vi.fn();
    subs.add('a', async () => unsub);
    await tick();
    subs.clear();
    expect(unsub).toHaveBeenCalledTimes(1);
    expect(subs.has('a')).toBe(false);
  });

  it('a subscription that arrives after clear() is ended at once', async () => {
    const subs = new Subscriptions();
    const unsub = vi.fn();
    let resolve!: (u: () => void) => void;
    subs.add('a', () => new Promise(r => { resolve = r; }));
    subs.clear();                // card left the page while subscribing
    resolve(unsub);
    await tick();
    expect(unsub).toHaveBeenCalledTimes(1);
    expect(subs.has('a')).toBe(false);
  });

  it('a failed subscription can be tried again; a throwing unsub is harmless', async () => {
    const subs = new Subscriptions();
    subs.add('a', async () => { throw new Error('not allowed'); });
    await tick();
    expect(subs.has('a')).toBe(false);
    subs.add('a', async () => () => { throw new Error('gone'); });
    await tick();
    expect(() => subs.clear()).not.toThrow();
  });
});
