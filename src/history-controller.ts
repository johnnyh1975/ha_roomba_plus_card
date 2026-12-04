/**
 * history-controller.ts — v3.1 (B3): loading a robot's history, outside the
 * card class.
 *
 * Up to 3.0.3 the card class held the history state, its load token and
 * reload flag between forty other fields (A9). The rules it learnt in 3.0.3
 * live here now, with two more:
 *
 * - **One load at a time, the next one follows** (C10): a reload asked for
 *   while one runs is done right after it.
 * - **A load belongs to its robot** (C1): `reset()` (robot switch, card
 *   removed) cancels the running load — its requests are aborted, its answer
 *   writes nothing.
 * - **The summary is required, the rest is optional** (C6): records,
 *   hazard pins and the household summary may fail without hiding the
 *   calendar.
 * - **Time-out** (new): a load that has not answered in 30 s is aborted and
 *   reported as unavailable, instead of showing the skeleton for ever.
 * - **Days in Home Assistant's time zone** (C2).
 */
import type { DaySummary, MissionRecord, HazardRecord, HouseholdSummary } from './types.js';
import type { MissionApiClient } from './mission-api.js';
import { localDateKey } from './utils.js';

export type HistoryError = 'not_available' | 'unavailable';

export interface HistoryState {
  missionData: DaySummary[] | null;
  /** Most recent record / summary day — capability detection (Tier 2). */
  firstRecord: MissionRecord | null;
  firstSummary: DaySummary | null;
  hazards: HazardRecord[];
  household: HouseholdSummary | null;
  loading: boolean;
  error: HistoryError | null;
}

export interface LoadOptions {
  days: number;
  /** Load the household summary too (2+ robots). */
  household: boolean;
  timeZone?: string;
}

export const HISTORY_TIMEOUT_MS = 30000;

const empty = (): HistoryState => ({
  missionData: null, firstRecord: null, firstSummary: null, hazards: [], household: null,
  loading: false, error: null,
});

type HistoryClient = Pick<MissionApiClient, 'fetchSummary' | 'fetchRecords' | 'fetchHazards' | 'fetchHousehold'>;

export class HistoryController {
  state: HistoryState = empty();
  private seq = 0;
  private pending: { client: HistoryClient; opts: LoadOptions } | null = null;
  private abort: AbortController | null = null;

  constructor(
    private readonly onChange: () => void,
    private readonly timeoutMs = HISTORY_TIMEOUT_MS,
  ) {}

  /** Forget the robot's history; a running load writes nothing. */
  reset(): void {
    this.seq++;
    this.pending = null;
    this.abort?.abort();
    this.abort = null;
    this.state = empty();
  }

  async load(client: HistoryClient, opts: LoadOptions): Promise<void> {
    if (this.state.loading) {
      this.pending = { client, opts };
      return;
    }
    const seq = ++this.seq;
    const stale = () => seq !== this.seq;
    const abort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    this.abort = abort;
    const signal = abort?.signal;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; abort?.abort(); }, this.timeoutMs);
    this.state = { ...this.state, loading: true, error: null };
    this.onChange();
    try {
      const summary = await withTimeout(client.fetchSummary(opts.days, signal), () => timedOut, signal);
      const [recordsR, hazardsR, householdR] = await Promise.allSettled([
        client.fetchRecords(opts.days, signal),
        client.fetchHazards(signal),
        opts.household ? client.fetchHousehold(opts.days, signal) : Promise.resolve(null),
      ]);
      if (stale()) return;
      const records = recordsR.status === 'fulfilled' && Array.isArray(recordsR.value) ? recordsR.value : [];
      const hazards = hazardsR.status === 'fulfilled' && Array.isArray(hazardsR.value) ? hazardsR.value : [];
      const household = householdR.status === 'fulfilled' ? householdR.value : null;
      const days = Array.isArray(summary) ? attachMissions(summary, records, opts.timeZone) : summary;
      this.state = {
        missionData: days,
        // The MOST RECENT record/summary — older ones may be local-only
        // (no wifi_signal, no room_coverage) where recent ones are cloud.
        firstRecord: records.length > 0 ? records[records.length - 1] : null,
        firstSummary: Array.isArray(days) && days.length > 0 ? days[days.length - 1] : null,
        hazards,
        household,
        loading: true,
        error: null,
      };
    } catch (e: unknown) {
      if (stale()) return;
      // A 404 means the routes are not registered for this robot
      // (integration ≤ 4.2.18 registers them only for Classic).
      const status = (e as Error | null)?.message;
      this.state = { ...this.state, error: !timedOut && status === '404' ? 'not_available' : 'unavailable' };
    } finally {
      clearTimeout(timer);
      if (!stale()) {
        this.abort = null;
        this.state = { ...this.state, loading: false };
        this.onChange();
        const next = this.pending;
        this.pending = null;
        if (next) void this.load(next.client, next.opts);
      }
    }
  }
}

/** Reject when the load is aborted, even if the request ignores its signal. */
function withTimeout<T>(p: Promise<T>, timedOut: () => boolean, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error(timedOut() ? 'timeout' : 'aborted'));
    if (signal.aborted) { onAbort(); return; }
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(v => { signal.removeEventListener('abort', onAbort); resolve(v); },
           e => { signal.removeEventListener('abort', onAbort); reject(e); });
  });
}

/**
 * Put each mission into its day. The day of a mission is its date in Home
 * Assistant's time zone, as the integration counts the summary days — not
 * the UTC date of the timestamp (C2).
 */
export function attachMissions(summary: DaySummary[], records: MissionRecord[], timeZone?: string): DaySummary[] {
  if (records.length === 0) return summary;
  const byDate = new Map<string, MissionRecord[]>();
  for (const r of records) {
    if (typeof r?.started_at !== 'string') continue;
    const date = localDateKey(r.started_at, timeZone);
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date)!.push(r);
  }
  return summary.map(day => {
    const dayRecords = byDate.get(day.date);
    return dayRecords
      ? { ...day, missions: [...dayRecords].sort((a, b) => a.started_at.localeCompare(b.started_at)) }
      : day;
  });
}
