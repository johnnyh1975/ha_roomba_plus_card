import { describe, it, expect, vi, afterEach } from 'vitest';
import { Operations } from '../src/operation';

afterEach(() => { vi.useRealTimers(); });

function deferred<T>() {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('Operations', () => {
  it('pending at once, spinner only after 300 ms', async () => {
    vi.useFakeTimers();
    const ops = new Operations(() => {});
    const d = deferred<void>();
    void ops.run('start', () => d.promise);
    expect(ops.pending('start')).toBe(true);
    expect(ops.busy('start')).toBe(false);
    await vi.advanceTimersByTimeAsync(301);
    expect(ops.busy('start')).toBe(true);
    d.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(ops.pending('start')).toBe(false);
    expect(ops.error()).toBeNull();
  });

  it('a slow answer is "still waiting", not an error, and then succeeds', async () => {
    vi.useFakeTimers();
    const ops = new Operations(() => {});
    const d = deferred<string>();
    const run = ops.run('clean', () => d.promise);
    await vi.advanceTimersByTimeAsync(8100);
    expect(ops.slow('clean')).toBe(true);
    expect(ops.error()).toBeNull();
    d.resolve('ok');
    expect(await run).toBe('ok');
    expect(ops.pending('clean')).toBe(false);
    expect(ops.error()).toBeNull();
  });

  it('a refusal shows its reason, never rejects, and goes after 10 s', async () => {
    vi.useFakeTimers();
    const ops = new Operations(() => {});
    const r = await ops.run('pause', async () => { throw new Error('Robot is offline'); });
    expect(r).toBeUndefined();
    expect(ops.error()).toEqual({ key: 'pause', message: 'Robot is offline' });
    await vi.advanceTimersByTimeAsync(10001);
    expect(ops.error()).toBeNull();
  });

  it('describeError translates the reason', async () => {
    const ops = new Operations(() => {});
    await ops.run('x', async () => { throw { translation_key: 'k' }; }, { describeError: async () => 'übersetzt' });
    expect(ops.error()?.message).toBe('übersetzt');
  });

  it('holdMs keeps the Locate pulse for its length even when the call is quick', async () => {
    vi.useFakeTimers();
    const ops = new Operations(() => {});
    void ops.run('locate', async () => {}, { holdMs: 2000 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(ops.pending('locate')).toBe(true);
    await vi.advanceTimersByTimeAsync(1100);
    expect(ops.pending('locate')).toBe(false);
  });

  it('clear(): an answer after a robot switch changes nothing; a refusal is said, with the robot it is for', async () => {
    let shown = 'Downstairs';
    const ops = new Operations(() => {}, undefined, () => shown);
    const late = async (back: boolean, settle: (d: ReturnType<typeof deferred<void>>) => void) => {
      const d = deferred<void>();
      const run = ops.run('start', () => d.promise);
      shown = 'Upstairs';
      ops.clear();
      expect(ops.pending('start')).toBe(false);
      if (back) { shown = 'Downstairs'; ops.clear(); }
      settle(d);
      await run;
      shown = 'Downstairs';
      return ops.error()?.message;
    };
    expect(await late(false, d => d.resolve())).toBeUndefined();
    expect(await late(false, d => d.reject(new Error('Robot is busy')))).toBe('Downstairs: Robot is busy');
    expect(await late(true, d => d.reject(new Error('Robot is busy')))).toBe('Robot is busy');
  });

  it('a new run of the same key replaces its old error', async () => {
    const ops = new Operations(() => {});
    await ops.run('start', async () => { throw new Error('no'); });
    const d = deferred<void>();
    void ops.run('start', () => d.promise);
    expect(ops.error()).toBeNull();
  });

  it('anyPending matches exact keys and prefixes', () => {
    const ops = new Operations(() => {});
    void ops.run('reset:filter', () => new Promise(() => {}));
    expect(ops.anyPending(['reset:*'])).toBe(true);
    expect(ops.anyPending(['start'])).toBe(false);
    expect(ops.anyPending()).toBe(true);
  });

  it('calls onChange on each step', async () => {
    const onChange = vi.fn();
    const ops = new Operations(onChange);
    await ops.run('a', async () => 1);
    expect(onChange).toHaveBeenCalledTimes(2);   // started, done
  });

  it('fail() and dismissError()', () => {
    const ops = new Operations(() => {});
    ops.fail('clean', 'Select a room');
    expect(ops.error()?.message).toBe('Select a room');
    ops.dismissError();
    expect(ops.error()).toBeNull();
  });
});
