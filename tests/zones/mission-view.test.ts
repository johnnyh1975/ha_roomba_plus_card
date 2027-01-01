// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { lastRun, lastRunSentence, renderLastRun, roomLines, LastRun, MissionViewContext } from '../../src/zones/mission-view';
import { toHtml } from '../lit-string';
import { makeHass, baseConfig, st } from '../helpers';
import type { DaySummary, MissionRecord } from '../../src/types';

const n = 'roomba';
const rec = (over: Partial<MissionRecord> = {}): MissionRecord => ({
  id: 'm1', started_at: '2026-12-24T08:02:00+00:00', ended_at: null, duration_min: 42, run_min: null, area_sqft: 420, result: 'completed',
  initiator: 'manual', zones: ['Kitchen', 'Hallway'], error_code: null, recharges: 1, evacuations: 2, dirt_events: 3,
  wifi_signal: null, source: 'cloud', n_mssn: 7, ...over });
const days = (...missions: MissionRecord[]): DaySummary[] =>
  [{ date: '2026-12-24', total: missions.length, completed: 1, stuck: 0, area_sqft: 1, result: 'completed', missions }];
const summary = (attrs: Record<string, unknown>) => makeHass({ [`sensor.${n}_last_mission_summary`]: st(String(attrs.result), attrs) });
const full = { result: 'completed', started_at: '2026-12-24T08:02:40+00:00', duration_min: 42, area_sqft: 420,
  cleaned_rooms: ['Hallway', 'Kitchen'], cleaned_rooms_source: 'timeline', room_coverage: { Kitchen: 0.91 },
  battery_start_pct: 96, battery_end_pct: 41, recharges: 0, evacuations: 0, initiator: 'schedule' };
const ctx = (over: Partial<MissionViewContext> = {}): MissionViewContext =>
  ({ hass: makeHass(), config: baseConfig, lang: 'en', useMetric: true, icons: {}, panels: {}, ...over });
const text = (r: LastRun, c = ctx(), now = Date.parse('2026-12-25T12:00:00Z')) => {
  const d = document.createElement('div'); d.innerHTML = toHtml(renderLastRun(r, c, now));
  return d.textContent!.replace(/\s+/g, ' ').trim();
};

describe('lastRun() — history and sensor together', () => {
  it('nothing known: nothing', () => {
    expect(lastRun(makeHass(), n, null)).toBeNull();
    expect(lastRun(summary({ result: null, started_at: null }), n, days())).toBeNull();
  });

  it('the same mission, reported a few seconds apart: battery from the sensor, buttons from the record', () => {
    const r = lastRun(summary(full), n, days(rec()))!;
    expect(r.battery).toEqual([96, 41]);
    expect(r.record?.id).toBe('m1');
    expect(r.rooms).toEqual([{ name: 'Hallway', pct: null }, { name: 'Kitchen', pct: 91 }]);
    expect(r.ordered).toBe(true);
  });

  it('a newer mission in the sensor: not mixed with the older record', () => {
    const r = lastRun(summary({ ...full, result: 'stuck', started_at: '2026-12-25T08:00:00+00:00', evacuations: null }), n, days(rec()))!;
    expect(r.result).toBe('stuck');
    expect(r.record).toBeNull();
    expect(r.evacuations).toBeNull();     // the record's 2 belong to yesterday
  });

  it('a newer mission in the history: the sensor\'s battery is not claimed for it', () => {
    const r = lastRun(summary(full), n, days(rec(), rec({ id: 'm2', started_at: '2026-12-24T18:00:00+00:00' })))!;
    expect(r.record?.id).toBe('m2');
    expect(r.battery).toBeNull();
  });

  it('without the sensor the newest record counts, whatever the order', () => {
    expect(lastRun(makeHass(), n, days(rec({ id: 'm2', started_at: '2026-12-24T18:00:00+00:00' }), rec()))?.record?.id).toBe('m2');
  });
});

describe('Wi-Fi of a mission', () => {
  const bars = (wifi_signal: number[]) => {
    const r = lastRun(makeHass(), n, days(rec({ wifi_signal })))!;
    const d = document.createElement('div'); d.innerHTML = toHtml(renderLastRun(r, ctx(), Date.parse('2026-12-25T12:00:00Z')));
    const w = d.querySelector('.rpc-day-wifi')!;
    return { text: w.textContent!.trim(), fill: w.querySelector('rect')!.getAttribute('fill'), heights: [...w.querySelectorAll('rect')].map(b => Number(b.getAttribute('height'))) };
  };
  it('mostly full bars: a high mean in green, the tall bar on the right', () => {
    const b = bars([8, 2, 0, 0, 0]);
    expect(b.text).toContain('95');
    expect(b.fill).toBe('var(--rpc-green)');
    expect(b.heights[4]).toBe(Math.max(...b.heights));
  });
  it('mostly no bars: red', () => {
    expect(bars([0, 0, 0, 2, 8]).fill).toBe('var(--rpc-red)');
  });
});

describe('lastRunSentence()', () => {
  const s = (over: Partial<LastRun>) => lastRunSentence({ ...lastRun(summary(full), n, days(rec()))!, ...over }, 'en');
  it.each([
    [{}, 'Cleaned 2 rooms in 42 min'],
    [{ rooms: [] }, 'Cleaned in 42 min'],
    [{ requested: true }, 'Cleaned in 42 min'],           // sent there, not seen there
    [{ result: 'stuck_and_abandoned' }, 'Got stuck after 42 min'],
    [{ result: 'cancelled_by_user' }, 'Cancelled after 42 min'],
    [{ result: 'cancelled', endedBy: 'low_battery' }, 'Battery ran low after 42 min'],
    [{ result: 'error_17' }, 'Stopped by a problem after 42 min'],
    [{ result: 'something_new' }, 'Something new · 42 min'],
    [{ minutes: null }, 'Completed'],
  ] as [Partial<LastRun>, string][])('%o → %s', (over, want) => expect(s(over)).toBe(want));

  it('Polish counts rooms in its own forms', () => {
    const r = lastRun(summary(full), n, null)!;
    const rooms = (k: number) => roomLines(Array.from({ length: k }, (_, i) => `R${i}`), null);
    expect(lastRunSentence({ ...r, rooms: rooms(3) }, 'pl')).toContain('3 pomieszczenia');
    expect(lastRunSentence({ ...r, rooms: rooms(5) }, 'pl')).toContain('5 pomieszczeń');
  });
});

describe('renderLastRun()', () => {
  it('when, what, area, battery; recharges and evacuations only where there were any', () => {
    const out = text(lastRun(summary(full), n, days(rec()))!, ctx({ hass: { ...makeHass(), config: { unit_system: { length: 'km' }, time_zone: 'Europe/Berlin' } } as never }));
    expect(out).toContain('Last run · Yesterday, 9:02 AM');
    expect(out).toContain('39 m² · battery 96 → 41 % · by schedule');
    expect(out).not.toContain('recharge');
    expect(text(lastRun(makeHass(), n, days(rec()))!)).toContain('1 recharge · bin emptied 2×');
  });

  it('a problem says its code; a clean run does not', () => {
    const r = lastRun(summary({ ...full, result: 'error_17', error_code: 17 }), n, null)!;
    expect(text(r)).toContain('error 17');
    expect(text({ ...r, result: 'completed' })).not.toContain('error');
  });

  it('rooms nobody observed are the ones it was sent to', () => {
    const r = lastRun(summary({ ...full, cleaned_rooms_source: 'requested', room_coverage: null }), n, null)!;
    expect(text(r)).toContain('Sent to: Hallway, Kitchen');
    expect(text(r)).not.toContain('Cleaned 2 rooms');
  });

  it('without the record there is nothing to ask for: no buttons', () => {
    expect(toHtml(renderLastRun(lastRun(summary(full), n, null)!, ctx()))).not.toContain('<button');
    expect(toHtml(renderLastRun(lastRun(summary(full), n, days(rec()))!, ctx()))).toContain('data-place="last"');
  });
});

describe('rooms left out (3.5, V2 / I35)', () => {
  const left = (rooms: unknown, id: unknown = 'c_9') => lastRun(summary({ ...full, mission_id: id, rooms_to_retry: rooms }), n, null)!;
  const show = (r: LastRun, retry: MissionViewContext['retry']) => {
    const d = document.createElement('div'); d.innerHTML = toHtml(renderLastRun(r, ctx({ retry }))); return d;
  };
  const now = { block: null, warn: [], pending: false, busy: false };

  it('says which, and offers them by name', () => {
    const d = show(left(['Bedroom']), now);
    expect(d.textContent).toContain('Left out: Bedroom');
    expect(d.querySelector('[data-retry-rooms="c_9"]')!.textContent).toBe('Clean Bedroom now');
    expect(show(left(['Bedroom', 'Bath']), now).querySelector('[data-retry-rooms]')!.textContent).toBe('Clean these 2 rooms now');
  });

  it('nothing left out, or Roomba+ does not say: not a word', () => {
    for (const r of [left([]), left(null), left(undefined)]) expect(show(r, now).querySelector('.rpc-left-out')).toBeNull();
  });

  it('not at rest: which rooms, but no button; without an id neither', () => {
    expect(show(left(['Bedroom']), null).querySelector('button')).toBeNull();
    expect(show(left(['Bedroom']), null).textContent).toContain('Left out: Bedroom');
    expect(show(left(['Bedroom'], null), now).querySelector('[data-retry-rooms]')).toBeNull();
  });

  it('what stops a start turns it off and says why; what warns only says so', () => {
    let d = show(left(['Bedroom']), { ...now, block: 'No contact with robot' });
    expect(d.querySelector<HTMLButtonElement>('[data-retry-rooms]')!.disabled).toBe(true);
    expect(d.textContent).toContain('No contact with robot');
    d = show(left(['Bedroom']), { ...now, warn: ['Bin full'] });
    expect(d.querySelector<HTMLButtonElement>('[data-retry-rooms]')!.disabled).toBe(false);
    expect(d.textContent).toContain('Bin full');
  });

  it('a newer run in the history: the rooms of the older one are not offered', () => {
    const r = lastRun(summary({ ...full, mission_id: 'c_9', rooms_to_retry: ['Bedroom'] }), n, days(rec({ id: 'm2', started_at: '2026-12-24T18:00:00+00:00' })))!;
    expect(r.leftOut).toBeNull();
  });
});
