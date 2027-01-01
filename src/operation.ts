/**
 * operation.ts — v3.1 (B2): one model for every service call the card makes.
 *
 * Up to 3.0.3 each call had its own flags and timers: `loadingAction` with a
 * 5-s safety reset, `isSendingClean` with an 8-s timeout that claimed "may not
 * have arrived" while a slow Prime robot was still answering, `resetting` with
 * an 800-ms pause, `holdToggling`, and errors in `sendError` with a 10-s timer.
 * Each was cleared somewhere else, and a forgotten one left a button dead (C3).
 *
 * An operation goes through:
 *
 *   running ─(300 ms)─▶ busy ─(8 s)─▶ slow ──▶ done | failed
 *
 * - `running`: started; its control is disabled at once (no double tap) but
 *   shows no spinner yet — most calls answer within 300 ms, and a spinner
 *   that flashes for a frame is noise.
 * - `busy`: the spinner shows.
 * - `slow`: still no answer after 8 s. The card says it is still waiting; it
 *   no longer says the command failed — Prime over the cloud can take that
 *   long, and the robot then sets off (C5).
 * - `done`: the call returned. Kept for `holdMs` where a control wants to
 *   stay in its state a moment (the "Locate" pulse), then forgotten.
 * - `failed`: the call was refused; `error` holds the reason, shown for
 *   `errorMs` unless a newer operation replaces it.
 *
 * `clear()` (robot switch, card removed) forgets everything; an answer that
 * arrives afterwards changes nothing. Only a refusal is still said, with the
 * name of the robot it is for: otherwise a start that did not happen looks
 * like one that did. Pattern after the fork "Better Xiaomi
 * Vacuum Map Card" (`control-activity.ts`, `control-feedback.ts`); written
 * here, not copied — theirs is tied to its card class and Lit.
 */

export type OperationStatus = 'running' | 'busy' | 'slow' | 'done' | 'failed';

export interface Operation {
  key: string;
  status: OperationStatus;
  /** The reason a failed operation gives (already translated). */
  error: string | null;
}

export interface OperationTimings {
  busyAfterMs: number;
  slowAfterMs: number;
  errorMs: number;
}

export const DEFAULT_TIMINGS: OperationTimings = { busyAfterMs: 300, slowAfterMs: 8000, errorMs: 10000 };

export interface RunOptions {
  /** Keep the operation pending at least this long (the Locate pulse). */
  holdMs?: number;
  /** Turns a rejection into the text to show. Default: its `message`. */
  describeError?: (e: unknown) => string | Promise<string>;
}

/** What sends the robot off, from the header, the clean dialog and History:
 *  one start at a time. */
export const START_OPS = ['start', 'resume', 'retry', 'clean-run', 'retry-rooms',
  'favorite', 'press:*', 'repeat-last', 'reset:overdue-clean', 'reset:auto-clean-dirty'];

/** The error of a call the card had moved on from. */
export const LATE_OP = 'late';

interface Entry extends Operation {
  timers: ReturnType<typeof setTimeout>[];
}

export class Operations {
  private entries = new Map<string, Entry>();
  private generation = 0;
  /** The last failure, for the one error line under the header. */
  private lastError: { key: string; message: string } | null = null;
  private errorTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly onChange: () => void,
    private readonly timings: OperationTimings = DEFAULT_TIMINGS,
    /** The name of the robot shown now. */
    private readonly robotName: () => string = () => '',
  ) {}

  /**
   * Run `fn` as operation `key`. Resolves with its value, or `undefined` when
   * it failed or the card moved on (`clear()`); never rejects — a refused
   * command is shown, not thrown into "Uncaught (in promise)".
   */
  async run<T>(key: string, fn: () => Promise<T>, opts: RunOptions = {}): Promise<T | undefined> {
    const gen = this.generation;
    const sentTo = this.robotName();
    this.drop(key);
    if (this.lastError?.key === key) this.setError(null);
    const entry: Entry = { key, status: 'running', error: null, timers: [] };
    this.entries.set(key, entry);
    const alive = () => gen === this.generation && this.entries.get(key) === entry;
    entry.timers.push(setTimeout(() => { if (alive() && entry.status === 'running') { entry.status = 'busy'; this.onChange(); } }, this.timings.busyAfterMs));
    entry.timers.push(setTimeout(() => { if (alive() && (entry.status === 'running' || entry.status === 'busy')) { entry.status = 'slow'; this.onChange(); } }, this.timings.slowAfterMs));
    const started = Date.now();
    this.onChange();
    try {
      const value = await fn();
      if (!alive()) return undefined;
      const rest = (opts.holdMs ?? 0) - (Date.now() - started);
      if (rest > 0) await new Promise(r => setTimeout(r, rest));
      if (!alive()) return undefined;
      this.drop(key);
      this.onChange();
      return value;
    } catch (e: unknown) {
      const message = await (opts.describeError ?? defaultDescribe)(e);
      if (gen !== this.generation && message) {
        this.setError({ key: LATE_OP, message: sentTo && sentTo !== this.robotName() ? `${sentTo}: ${message}` : message });
        this.onChange();
      }
      if (!alive()) return undefined;
      this.drop(key);
      this.setError({ key, message });
      this.onChange();
      return undefined;
    }
  }

  /** The operation under `key`, while it runs. */
  get(key: string): Operation | undefined {
    const e = this.entries.get(key);
    return e ? { key: e.key, status: e.status, error: e.error } : undefined;
  }

  /** Started and not answered — its control is disabled. */
  pending(key: string): boolean { return this.entries.has(key); }

  /** Any of these keys pending (`prefix*` matches a prefix). */
  anyPending(keys?: string[]): boolean {
    if (!keys) return this.entries.size > 0;
    for (const k of this.entries.keys()) {
      if (matches(keys, k)) return true;
    }
    return false;
  }

  /** Spinner wanted (pending past the first 300 ms). */
  busy(key: string): boolean {
    const s = this.entries.get(key)?.status;
    return s === 'busy' || s === 'slow';
  }

  /** Waiting longer than usual. */
  slow(key: string): boolean { return this.entries.get(key)?.status === 'slow'; }

  /** Any of these keys waiting longer than usual (`prefix*` as above). */
  anySlow(keys: string[]): boolean {
    for (const e of this.entries.values()) if (e.status === 'slow' && matches(keys, e.key)) return true;
    return false;
  }

  /** The reason of the last refused command, while it is shown. */
  error(): { key: string; message: string } | null { return this.lastError; }

  /** Show `message` as if operation `key` had failed (a check before sending). */
  fail(key: string, message: string): void {
    this.setError({ key, message });
    this.onChange();
  }

  dismissError(): void {
    if (!this.lastError) return;
    this.setError(null);
    this.onChange();
  }

  /** Forget everything; answers still on their way change nothing. */
  clear(): void {
    this.generation++;
    for (const k of [...this.entries.keys()]) this.drop(k);
    this.setError(null);
  }

  private drop(key: string): void {
    const e = this.entries.get(key);
    if (!e) return;
    e.timers.forEach(clearTimeout);
    this.entries.delete(key);
  }

  private setError(err: { key: string; message: string } | null): void {
    if (this.errorTimer !== null) { clearTimeout(this.errorTimer); this.errorTimer = null; }
    this.lastError = err;
    if (err) {
      this.errorTimer = setTimeout(() => {
        this.errorTimer = null;
        if (this.lastError === err) { this.lastError = null; this.onChange(); }
      }, this.timings.errorMs);
    }
  }
}

const matches = (keys: string[], k: string): boolean =>
  keys.some(p => p.endsWith('*') ? k.startsWith(p.slice(0, -1)) : k === p);

function defaultDescribe(e: unknown): string {
  const msg = (e as { message?: unknown } | null)?.message;
  return typeof msg === 'string' ? msg : '';
}
