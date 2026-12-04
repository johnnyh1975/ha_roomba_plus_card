import { describe, it, expect, vi, afterEach } from 'vitest';
import { HistoryController, attachMissions } from '../src/history-controller';
import type { DaySummary, MissionRecord } from '../src/types';

afterEach(() => { vi.useRealTimers(); });

const day = (date: string, total: number): DaySummary =>
  ({ date, total, completed: total, stuck: 0, area_sqft: null, result: 'completed' }) as DaySummary;
const rec = (id: string, started_at: string): MissionRecord =>
  ({ id, started_at, result: 'completed', duration_min: 30 }) as MissionRecord;

function client(over: Partial<Record<string, unknown>> = {}) {
  return {
    fetchSummary: vi.fn(async () => [day('2026-12-04', 1)]),
    fetchRecords: vi.fn(async () => []),
    fetchHazards: vi.fn(async () => []),
    fetchHousehold: vi.fn(async () => null),
    ...over,
  } as never;
}

const opts = { days: 28, household: false };

describe('HistoryController', () => {
  it('loads the summary and ends loading', async () => {
    const onChange = vi.fn();
    const h = new HistoryController(onChange);
    await h.load(client(), opts);
    expect(h.state.missionData?.[0].total).toBe(1);
    expect(h.state.loading).toBe(false);
    expect(onChange).toHaveBeenCalled();
  });

  it('a failing optional request keeps the summary (C6)', async () => {
    const h = new HistoryController(() => {});
    await h.load(client({ fetchHazards: async () => { throw new Error('reset'); } }), opts);
    expect(h.state.error).toBeNull();
    expect(h.state.missionData).toHaveLength(1);
  });

  it('a 404 says not available, other failures unavailable', async () => {
    const h = new HistoryController(() => {});
    await h.load(client({ fetchSummary: async () => { throw new Error('404'); } }), opts);
    expect(h.state.error).toBe('not_available');
    await h.load(client({ fetchSummary: async () => { throw new Error('500'); } }), opts);
    expect(h.state.error).toBe('unavailable');
  });

  it('reset() during a load: the old answer writes nothing and its requests are aborted', async () => {
    const h = new HistoryController(() => {});
    let signal: AbortSignal | undefined;
    let resolve!: (v: DaySummary[]) => void;
    const c = client({ fetchSummary: (_d: number, s?: AbortSignal) => { signal = s; return new Promise(r => { resolve = r; }); } });
    const p = h.load(c, opts);
    h.reset();
    expect(signal?.aborted).toBe(true);
    resolve([day('2026-12-04', 9)]);
    await p;
    expect(h.state.missionData).toBeNull();
    expect(h.state.loading).toBe(false);
  });

  it('a reload asked for during a load follows it (C10)', async () => {
    const h = new HistoryController(() => {});
    let n = 0;
    let first!: (v: DaySummary[]) => void;
    const c = client({ fetchSummary: () => (++n === 1 ? new Promise(r => { first = r; }) : Promise.resolve([day('2026-12-04', 3)])) });
    const p = h.load(c, opts);
    void h.load(c, opts);
    first([day('2026-12-04', 2)]);
    await p;
    await new Promise(r => setTimeout(r, 0));
    expect(n).toBe(2);
    expect(h.state.missionData?.[0].total).toBe(3);
  });

  it('a load that never answers ends after the time-out as unavailable', async () => {
    vi.useFakeTimers();
    const h = new HistoryController(() => {}, 1000);
    const p = h.load(client({ fetchSummary: () => new Promise(() => {}) }), opts);
    await vi.advanceTimersByTimeAsync(1001);
    await p;
    expect(h.state.loading).toBe(false);
    expect(h.state.error).toBe('unavailable');
  });

  it('asks for the household only with 2+ robots', async () => {
    const h = new HistoryController(() => {});
    const c = client({ fetchHousehold: vi.fn(async () => ({ robots: [] })) });
    await h.load(c, opts);
    expect((c as { fetchHousehold: ReturnType<typeof vi.fn> }).fetchHousehold).not.toHaveBeenCalled();
    await h.load(c, { ...opts, household: true });
    expect(h.state.household).toEqual({ robots: [] });
  });
});

describe('attachMissions (C2)', () => {
  it('an evening mission in New York belongs to that evening', () => {
    const out = attachMissions([day('2026-12-03', 1), day('2026-12-04', 0)],
      [rec('m1', '2026-12-04T01:00:00+00:00')], 'America/New_York');
    expect(out[0].missions?.map(m => m.id)).toEqual(['m1']);
    expect(out[1].missions).toBeUndefined();
  });

  it('sorts a day\'s missions by start and skips records without a start', () => {
    const out = attachMissions([day('2026-12-04', 2)],
      [rec('b', '2026-12-04T12:00:00Z'), rec('a', '2026-12-04T08:00:00Z'), { id: 'x' } as unknown as MissionRecord], 'UTC');
    expect(out[0].missions?.map(m => m.id)).toEqual(['a', 'b']);
  });
});
