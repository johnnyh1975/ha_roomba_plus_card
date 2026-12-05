/**
 * v3.3: maintenance entries shaped as the integration's
 * `sensor.*_maintenance_status` carries them (maintenance_model.py
 * MaintenanceItem.as_dict, integration 4.7.1), for a Classic i7+ — and a
 * Prime part. Dates are relative to NOW so the levels read as named.
 */
export const NOW = Date.parse('2026-12-05T09:00:00Z');
const day = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

export function entry(over: Record<string, unknown>): Record<string, unknown> {
  return {
    id: 'replace.filter', action: 'replace', part: 'filter', level: 'ok', used: 0.3, remaining: 36, unit: 'hours',
    due: null, interval: 52, interval_unit: 'hours', interval_source: 'profile', last_done: iso(NOW - 20 * day),
    wear_rate: 1.1, part_id: null, guide_url: null, buy_url: null, hint: 'replace.filter', done: 'local',
    snoozed_until: null, error: null, reason: null, guide_id: null, help_url: null, ...over,
  };
}

export const ITEMS = [
  entry({ id: 'replace.filter', part: 'filter', level: 'overdue', used: 1.2, remaining: 0, due: iso(NOW - 9 * day), guide_url: '/api/roomba_plus/guide/abc?sig=x' }),
  entry({ id: 'replace.main_brush', part: 'main_brush', level: 'soon', used: 0.86, remaining: 30, interval: 220, due: iso(NOW + 12 * day) }),
  entry({ id: 'replace.side_brush', part: 'side_brush', level: 'ok', used: 0.48, remaining: 104, interval: 200 }),
  entry({ id: 'replace.battery', part: 'battery', level: 'ok', used: null, remaining: null, unit: null, interval: null, interval_unit: null }),
  entry({ id: 'clean.wheel', action: 'clean', part: 'wheel', level: 'due', used: 1, remaining: 0, unit: 'days', interval: 14, interval_unit: 'days', due: iso(NOW - 2 * day) }),
  entry({ id: 'clean.contact', action: 'clean', part: 'contact', level: 'ok', used: 0.2, remaining: 24, unit: 'days', interval: 30, interval_unit: 'days', due: iso(NOW + 24 * day) }),
  entry({ id: 'clean.filter', action: 'clean', part: 'filter', level: 'due', used: 1, remaining: 0, unit: 'days', interval: 7, interval_unit: 'days', due: iso(NOW - 1 * day), snoozed_until: iso(NOW + 1 * day) }),
  entry({ id: 'check.brushes', action: 'check', part: 'brushes', level: 'due', used: null, remaining: null, unit: null, due: null, error: 2, done: 'local' }),
];
