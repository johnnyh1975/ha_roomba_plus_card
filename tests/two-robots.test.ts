// @vitest-environment happy-dom
/**
 * v3.7: in a household with two robots every action goes to the robot that
 * is shown. Each row mounts the card, goes to the second robot, presses the
 * real buttons and checks the action that leaves the card. strict-hass.ts
 * checks beside it that Roomba+ has the action and its fields.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { makeHass, st } from './helpers';
import { mountCard, flush, laterTap, deferred, entryOf, jsonResponse } from './card-harness';
import { _resetIntegrationVersionCache } from '../src/version-check';
import type { HAState, HomeAssistant } from '../src/types';

beforeEach(() => _resetIntegrationVersionCache());
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; localStorage.clear(); _resetIntegrationVersionCache(); });

type States = Record<string, HAState>;
type Calls = [string, Record<string, unknown>][];
const LIMITS = { one_per_day: true, same_day_gap_h: 3, enabled: true, rooms: false, frequency: ['weekly'], name: false, pad_wetness: false };
const plansOf = (n: string) => ({
  format: 'classic_rooms', can_create: true, limits: LIMITS, quiet_hours: [{ start: '22:00', end: '07:00', enabled: null }],
  schedules: [{ id: `mon_${n}`, enabled: true, days: ['mon'], time: n === 'b' ? '09:00' : '15:00', rooms: [] }],
});

/** One robot with everything the card can act on; `more` per row. */
const robotStates = (n: string, more: (n: string) => States = () => ({})): States => ({
  [`vacuum.${n}`]: st('docked', { friendly_name: n.toUpperCase(), favorites: [{ id: `fav_${n}`, name: 'Evening' }] }),
  [`select.${n}_smart_zone_select`]: st(`Kitchen ${n}`, { options: [`Kitchen ${n}`, `Hall ${n}`, `Bath ${n}`] }),
  [`button.${n}_repeat_mission`]: st('unknown'),
  [`sensor.${n}_rooms_overdue`]: st('1', { overdue_rooms: [`Hall ${n}`], rooms: {} }),
  [`sensor.${n}_maintenance_status`]: st('due', { items: [{ id: `filter_${n}`, action: 'replace', part: 'filter', level: 'due', done: 'local' }] }),
  [`sensor.${n}_last_mission_summary`]: st('completed', { result: 'completed', started_at: '2026-12-24T08:00:00+00:00', duration_min: 20, mission_id: `m_${n}`, rooms_to_retry: [`Hall ${n}`] }),
  [`calendar.${n}_schedule`]: st('off'),
  [`switch.${n}_schedule_hold`]: st('off'),
  [`switch.${n}_edge_clean`]: st('on'),
  ...more(n),
});

interface Options { more?: (n: string) => States; rest?: HomeAssistant['fetchWithAuth']; answer?: (data: Record<string, unknown>) => unknown; version?: string; config?: Record<string, unknown>; stay?: boolean }
async function household(o: Options = {}) {
  const calls: Calls = [];
  const hass = makeHass({ ...robotStates('a', o.more), ...robotStates('b', o.more) });
  hass.services = { roomba_plus: { plan_clean: {} } };
  hass.callService = (async (d: string, s: string, data: Record<string, unknown>) => { calls.push([`${d}.${s}`, data]); }) as HomeAssistant['callService'];
  hass.callWS = (async (m: Record<string, unknown>) => {
    if (m.type === 'config/entity_registry/get') return { config_entry_id: `entry_${String(m.entity_id).replace('vacuum.', '')}` };
    if (m.type === 'manifest/get') return { version: o.version ?? '4.9.3' };
    if (m.type !== 'call_service') return {};
    const data = m.service_data as Record<string, unknown>;
    calls.push([`${String(m.domain)}.${String(m.service)}`, data]);
    return { response: o.answer ? await o.answer(data) : { confirmed: true } };
  }) as HomeAssistant['callWS'];
  hass.fetchWithAuth = o.rest ?? (async (url: string) => jsonResponse(url.includes('/schedules') ? plansOf(entryOf(url).replace('entry_', '')) : [])) as HomeAssistant['fetchWithAuth'];
  const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'], ...o.config }, hass);
  await flush(40);
  const q = (s: string) => el.shadowRoot!.querySelector<HTMLElement>(s);
  const press = async (...selectors: string[]) => {
    for (const s of selectors) {
      const b = q(s);
      expect(b, `${s} is there`).not.toBeNull();
      laterTap(el);                 // a second tap, not a double click
      b!.click();
      await flush(40);
    }
  };
  if (!o.stay) await press('[data-robot-pick="vacuum.b"]');
  return { el, hass, calls, q, press };
}

const cleaning = (n: string): States => ({
  [`vacuum.${n}`]: st('cleaning', { friendly_name: n }),
  [`sensor.${n}_current_room`]: st('x', { room_states: [{ room: `Hall ${n}`, state: 'operating' }, { room: `Bath ${n}`, state: 'pending' }], next_room: `Bath ${n}`, current_room_source: 'position' }),
  [`button.${n}_skip_room`]: st('unknown'),
});
/** `prime_start_blocked` marks a Prime robot. */
const prime = (n: string): States => ({ [`binary_sensor.${n}_prime_start_blocked`]: st('off') });
const ON_B = { entity_id: 'vacuum.b' };

const ROWS: { what: string; press: string[]; sends: [string, Record<string, unknown>]; more?: (n: string) => States }[] = [
  { what: 'start', press: ['[data-action="start"]'], sends: ['vacuum.start', ON_B] },
  { what: 'pause', more: cleaning, press: ['[data-action="pause"]'], sends: ['vacuum.pause', ON_B] },
  { what: 'return to dock', more: cleaning, press: ['[data-action="return_home"]'], sends: ['vacuum.return_to_base', ON_B] },
  { what: 'skip a room', more: cleaning, press: ['[data-skip-room]', '[data-skip-room]'],
    sends: ['vacuum.send_command', { ...ON_B, command: 'skip', params: { room: 'Hall b' } }] },
  { what: 'clean rooms', press: ['[data-action="open-clean"]', '[data-clean-seg="name:Hall b"]', '[data-clean-start]'],
    sends: ['roomba_plus.clean_room', { ...ON_B, room_name: ['Hall b'], ordered: true }] },
  { what: 'a favorite', press: ['[data-action="open-clean"]', '[data-clean-tab="favorites"]', '[data-fav-id]'],
    sends: ['roomba_plus.run_favorite', { ...ON_B, favorite_id: 'fav_b' }] },
  { what: 'repeat the last run', press: ['[data-action="open-clean"]', '[data-clean-tab="favorites"]', '[data-action="repeat-last"]'],
    sends: ['button.press', { entity_id: 'button.b_repeat_mission' }] },
  { what: 'overdue rooms', press: ['[data-action="open-clean"]', '[data-clean-tab="suggestions"]', '[data-reset="overdue-clean"]'],
    sends: ['roomba_plus.clean_overdue_rooms', ON_B] },
  { what: 'rooms left out', press: ['[data-retry-rooms]'],
    sends: ['roomba_plus.retry_missed_rooms', { ...ON_B, mission_id: 'm_b' }] },
  { what: 'maintenance done', press: ['[data-tab="health"]', '[data-maint-done]', '[data-maint-done]'],
    sends: ['roomba_plus.maintenance_done', { ...ON_B, item: 'filter_b', action: 'replace' }] },
  { what: 'maintenance later', press: ['[data-tab="health"]', '[data-maint-later]', '[data-maint-snooze][data-days="7"]'],
    sends: ['roomba_plus.maintenance_snooze', { ...ON_B, item: 'filter_b', days: 7 }] },
  { what: 'hold the schedule', press: ['[data-tab="plan"]', '[data-hold-action]'],
    sends: ['switch.turn_on', { entity_id: 'switch.b_schedule_hold' }] },
  { what: 'go on with the schedule', more: n => ({ [`switch.${n}_schedule_hold`]: st('on') }), press: ['[data-tab="plan"]', '[data-hold-action]'],
    sends: ['switch.turn_off', { entity_id: 'switch.b_schedule_hold' }] },
  { what: 'save a plan', press: ['[data-tab="plan"]', '[data-plan-edit="mon_b"]', '[data-plan-day="sat"]', '[data-plan-save]'],
    sends: ['roomba_plus.update_schedule', { ...ON_B, schedule_id: 'mon_b', days: ['mon', 'sat'] }] },
  { what: 'a new plan', press: ['[data-tab="plan"]', '[data-plan-new]', '[data-plan-day="sat"]', '[data-plan-save]'],
    sends: ['roomba_plus.create_schedule', { ...ON_B, days: ['sat'], time: '09:00:00', replace_day: false }] },
  { what: 'delete a plan', press: ['[data-tab="plan"]', '[data-plan-edit="mon_b"]', '[data-plan-delete]', '[data-plan-delete]'],
    sends: ['roomba_plus.delete_schedule', { ...ON_B, schedule_id: 'mon_b' }] },
  { what: 'quiet hours', more: prime, press: ['[data-tab="plan"]', '[data-quiet-edit]', '[data-quiet-save]'],
    sends: ['roomba_plus.set_quiet_hours', { ...ON_B, start: '22:00:00', end: '07:00:00' }] },
];

describe('every action goes to the robot that is shown', () => {
  it.each(ROWS)('$what', async ({ press: buttons, sends, more }) => {
    const { calls, press } = await household({ more });
    calls.length = 0;
    await press(...buttons);
    expect(calls.filter(([name]) => name !== 'roomba_plus.plan_clean')).toEqual([sends]);
  });

  it('the estimate in the clean dialog', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { calls, press } = await household();
    await press('[data-action="open-clean"]', '[data-clean-seg="name:Hall b"]');
    vi.advanceTimersByTime(500);
    expect(calls).toEqual([['roomba_plus.plan_clean', { entity_id: 'vacuum.b', room_name: ['Hall b'] }]]);
  });
});

describe('what belongs to one robot does not reach the other', () => {
  it.each(['[data-plan-edit="mon_a"]', '[data-plan-new]'])('a plan being edited goes when the robot changes: %s', async editor => {
    const { press, q } = await household({ stay: true });
    await press('[data-tab="plan"]', editor);
    expect(q('[data-plan-time]')).not.toBeNull();
    await press('[data-robot-pick="vacuum.b"]', '[data-tab="plan"]');
    expect(q('[data-plan-edit="mon_b"]')).not.toBeNull();
    expect(q('[data-plan-time]')).toBeNull();
  });

  it('the plans of the robot left behind, answered late, are dropped', async () => {
    const late = deferred<Response>();
    const rest = (async (url: string) => !url.includes('/schedules') ? jsonResponse([])
      : entryOf(url) === 'entry_a' ? late.promise : jsonResponse(plansOf('b'))) as HomeAssistant['fetchWithAuth'];
    const { press, q } = await household({ stay: true, rest, config: { default_tab: 'plan' } });
    await press('[data-robot-pick="vacuum.b"]');
    late.resolve(jsonResponse(plansOf('a')));
    await flush(40);
    expect(q('[data-plan-edit="mon_b"]')).not.toBeNull();
    expect(q('[data-plan-edit="mon_a"]')).toBeNull();
  });

  it('a plan saved on the robot left behind says nothing on the other', async () => {
    const late = deferred<unknown>();
    const { press, q } = await household({ stay: true, answer: () => late.promise });
    await press('[data-tab="plan"]', '[data-plan-edit="mon_a"]', '[data-plan-day="sat"]', '[data-plan-save]', '[data-robot-pick="vacuum.b"]', '[data-tab="plan"]', '[data-plan-new]');
    late.resolve({ confirmed: true });
    await flush(40);
    expect(q('[data-plan-time]'), 'the editor of the other robot stays open').not.toBeNull();
    expect(q('.rpc-plan-result')).toBeNull();
  });

  it('a robot chosen by the helper that this card does not have is not shown', async () => {
    const helper = { ...st('vacuum.cellar'), entity_id: 'input_text.robot' };
    const { press, calls, el } = await household({ stay: true, more: () => ({ 'input_text.robot': helper }), config: { robot_selector_helper: 'input_text.robot' } });
    expect(el.activeRobot).toBe('vacuum.a');
    await press('[data-action="start"]');
    expect(calls).toEqual([['vacuum.start', { entity_id: 'vacuum.a' }]]);
  });
});

describe('a start does what the dialog says', () => {
  it('an estimate that comes late is not shown for the rooms picked since', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const first = deferred<unknown>();
    const answer = (data: Record<string, unknown>) => (data.room_name as string[]).length === 1 ? first.promise : { total_sec: 3600 };
    const { el, press } = await household({ answer });
    await press('[data-action="open-clean"]', '[data-clean-seg="name:Hall b"]');
    vi.advanceTimersByTime(500);
    await press('[data-clean-seg="name:Kitchen b"]');
    vi.advanceTimersByTime(500);
    await flush(40);
    expect(el.clean.plan?.totalSec).toBe(3600);
    first.resolve({ total_sec: 60 });
    await flush(40);
    expect(el.clean.plan?.totalSec).toBe(3600);
  });

  it('a room and a zone of a Prime robot are cleaned as rooms, not as zones', async () => {
    const more = (n: string): States => ({ ...prime(n), [`select.${n}_smart_zone_select`]: { ...st('unavailable') },
      [`select.${n}_prime_zone_select`]: st('Hall', { options: ['Hall', 'Carpet'], segment_type: { Hall: 'room', Carpet: 'zone' } }) });
    const { calls, press } = await household({ more });
    await press('[data-action="open-clean"]', '[data-clean-seg="name:Hall"]', '[data-clean-seg="name:Carpet"]', '[data-clean-start]');
    expect(calls.filter(([name]) => name !== 'roomba_plus.plan_clean'))
      .toEqual([['roomba_plus.clean_room', { entity_id: 'vacuum.b', room_name: ['Hall', 'Carpet'], ordered: true }]]);
  });

  it('with several maps and none marked as the one the robot is on, no rooms are offered', async () => {
    const more = (n: string): States => ({ [`select.${n}_smart_zone_select`]: st('unavailable'),
      [`select.${n}_cloud_zone_up`]: st('Bed', { options: ['Bed'], is_active_map: false }),
      [`select.${n}_cloud_zone_down`]: st('Hall', { options: ['Hall'] }) });
    const { press, q } = await household({ more });
    await press('[data-action="open-clean"]');
    expect(q('[data-clean-seg]')).toBeNull();
  });
});

describe('a plan too close to another on its day', () => {
  const two = (async (url: string) => jsonResponse(url.includes('/schedules') ? { ...plansOf('b'), schedules: [
    { id: 'm1', enabled: true, days: ['mon'], time: '09:00', rooms: [] }, { id: 'm2', enabled: true, days: ['mon'], time: '15:00', rooms: [] }] } : [])) as HomeAssistant['fetchWithAuth'];
  const edit = async (time: string) => {
    const h = await household({ rest: two });
    await h.press('[data-tab="plan"]', '[data-plan-edit="m1"]');
    const input = h.q('[data-plan-time]') as HTMLInputElement;
    input.value = time;
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await flush(40);
    return h;
  };

  it('is not saved, also when Save is reached another way', async () => {
    const { el, q, calls } = await edit('14:00');
    expect((q('[data-plan-save]') as HTMLButtonElement).disabled).toBe(true);
    await el.plans.save();
    expect(calls).toEqual([]);
  });

  it('a plan is no neighbour of itself: moved by an hour it is saved', async () => {
    const { calls, press } = await edit('10:00');
    await press('[data-plan-save]');
    expect(calls[0]).toEqual(['roomba_plus.update_schedule', { entity_id: 'vacuum.b', schedule_id: 'm1', time: '10:00:00', allow_same_day: true }]);
  });
});

describe('plans: what Roomba+ leaves open is not guessed', () => {
  it('of two answers for one robot the newer question counts, also when it is answered first', async () => {
    const first = deferred<Response>();
    let asked = 0;
    const rest = (async (url: string) => !url.includes('/schedules') ? jsonResponse([])
      : ++asked === 1 ? first.promise : jsonResponse(plansOf('b'))) as HomeAssistant['fetchWithAuth'];
    const { el, q } = await household({ stay: true, rest, config: { default_tab: 'plan' } });
    await el.plans.reload();
    first.resolve(jsonResponse(plansOf('a')));
    await flush(40);
    expect(asked).toBe(2);
    expect(q('[data-plan-edit="mon_b"]')).not.toBeNull();
    expect(q('[data-plan-edit="mon_a"]')).toBeNull();
  });

  it('a plan without "enabled" is not shown as switched off', async () => {
    const row = async (enabled?: boolean) => {
      const rest = (async (url: string) => jsonResponse(url.includes('/schedules') ? { ...plansOf('b'),
        schedules: [{ id: 'm1', days: ['mon'], time: '09:00', rooms: [], ...(enabled === undefined ? {} : { enabled }) }] } : [])) as HomeAssistant['fetchWithAuth'];
      const { press, q } = await household({ rest });
      await press('[data-tab="plan"]');
      return q('.rpc-plan-row')!.className;
    };
    expect(await row()).toBe(await row(true));
    expect(await row()).not.toBe(await row(false));
  });

  it('an answer without "confirmed" is not called saved', async () => {
    const { press, q } = await household({ answer: () => ({}) });
    await press('[data-tab="plan"]', '[data-plan-edit="mon_b"]', '[data-plan-day="sat"]', '[data-plan-save]');
    expect(q('.rpc-plan-result')!.textContent).not.toContain('Saved');
  });
});

describe('an armed question ends with the robot it was asked for', () => {
  // Both robots have the same entry ids, as real ones do.
  const same = (n: string): States => ({ [`sensor.${n}_maintenance_status`]: st('due', { items: [{ id: 'replace.filter', action: 'replace', part: 'filter', level: 'due', done: 'local' }] }) });
  it.each([
    ['maintenance', ['[data-tab="health"]'], '[data-maint-done]', same],
    ['cleaning dirty rooms', ['[data-action="open-clean"]', '[data-clean-tab="suggestions"]'], '[data-reset="auto-clean-dirty"]', same],
    ['skipping a room', [], '[data-skip-room]', (n: string): States => ({ ...cleaning(n), [`sensor.${n}_current_room`]: st('x', { room_states: [{ room: 'Hall', state: 'operating' }, { room: 'Bath', state: 'pending' }], next_room: 'Bath', current_room_source: 'position' }) })],
  ] as [string, string[], string, (n: string) => States][])('%s: one tap on the other robot only asks', async (_what, way, button, more) => {
    const { press, calls, el } = await household({ stay: true, more });
    await press(...way, button);
    el.clean.close();
    await press('[data-robot-pick="vacuum.b"]', ...way, button);
    expect(calls.filter(([name]) => name !== 'roomba_plus.plan_clean')).toEqual([]);
  });
});

describe('a start that is not answered yet', () => {
  it('does not keep Pause and Return to dock from working, but another start', async () => {
    const never = deferred<void>();
    const { press, q, hass, el } = await household({ stay: true });
    hass.callService = (() => never.promise) as unknown as HomeAssistant['callService'];
    const callWS = hass.callWS;
    hass.callWS = (async (m: { type: string }) => m.type === 'call_service' ? never.promise : callWS(m as never)) as HomeAssistant['callWS'];
    el.hass = { ...hass };
    await press('[data-action="open-clean"]', '[data-clean-tab="favorites"]', '[data-fav-id]');
    await press('[data-clean-tab="rooms"]', '[data-clean-seg]');
    expect((q('[data-clean-start]') as HTMLButtonElement).disabled).toBe(true);
    await press('[data-clean-tab="suggestions"]');
    expect((q('[data-reset="overdue-clean"]') as HTMLButtonElement).disabled).toBe(true);
    expect((q('[data-action="start"]') as HTMLButtonElement).disabled).toBe(true);
    el.hass = { ...hass, states: { ...hass.states, 'vacuum.a': st('cleaning', { friendly_name: 'A' }) } };
    await flush(40);
    for (const a of ['pause', 'return_home']) expect((q(`[data-action="${a}"]`) as HTMLButtonElement).disabled, a).toBe(false);
    // And each of them only for itself.
    await press('[data-action="pause"]');
    expect((q('[data-action="pause"]') as HTMLButtonElement).disabled).toBe(true);
    expect((q('[data-action="return_home"]') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('a plan the app changed while the card shows the old one', () => {
  const sat = (time: string, rooms: unknown[] = [{ id: 'm1/1', name: 'Kitchen', kind: 'room' }]) => ({ id: 'sat', enabled: true, days: ['sat'], time, rooms });
  const open = async () => {
    let now = [sat('08:00')] as unknown[];
    const rest = (async (url: string) => jsonResponse(url.includes('/schedules') ? { ...plansOf('b'), schedules: now } : [])) as HomeAssistant['fetchWithAuth'];
    const h = await household({ rest });
    await h.press('[data-tab="plan"]');
    return { ...h, change: (p: unknown[]) => { now = p; } };
  };

  it('is not deleted in place of the one that was shown', async () => {
    const { press, q, calls, change } = await open();
    await press('[data-plan-edit="sat"]');
    change([sat('15:00')]);
    await press('[data-plan-delete]', '[data-plan-delete]');
    expect(calls).toEqual([]);
    expect(q('[data-plan-time]')).toBeNull();
    expect(q('.rpc-plan-result')!.textContent).toContain('changed in the meantime');
    expect(q('[data-plan-edit="sat"]')!.textContent).toContain('3:00');
  });

  it('is not saved over, also when only its rooms changed', async () => {
    const { press, calls, change } = await open();
    await press('[data-plan-edit="sat"]', '[data-plan-day="sun"]');
    change([sat('08:00', [{ id: 'm1/2', name: 'Hall', kind: 'room' }])]);
    await press('[data-plan-save]');
    expect(calls).toEqual([]);
  });

  it('nor is a day taken from another plan that has another time now', async () => {
    const { press, calls, change, q } = await open();
    const mon = (time: string) => ({ id: 'mon', enabled: true, days: ['mon'], time, rooms: [] });
    change([sat('08:00'), mon('15:00')]);
    await press('[data-tab="history"]', '[data-tab="plan"]', '[data-plan-edit="sat"]', '[data-plan-day="mon"]');
    const replace = q('[data-plan-same-day="replace"]'); if (replace) await press('[data-plan-same-day="replace"]');
    change([sat('08:00'), mon('19:00')]);
    await press('[data-plan-save]');
    expect(calls).toEqual([]);
    await press('[data-plan-save]');
    expect(calls).toHaveLength(1);
  });

  it('a read without an answer does not keep the change from being sent', async () => {
    let hang = false;
    const rest = (async (url: string) => url.includes('/schedules') && hang ? new Promise(() => {})
      : jsonResponse(url.includes('/schedules') ? { ...plansOf('b'), schedules: [sat('08:00')] } : [])) as HomeAssistant['fetchWithAuth'];
    const { press, calls } = await household({ rest });
    await press('[data-tab="plan"]', '[data-plan-edit="sat"]', '[data-plan-day="sun"]');
    hang = true;
    vi.useFakeTimers();
    const pressed = press('[data-plan-save]');
    await vi.advanceTimersByTimeAsync(6000); await pressed;
    expect(calls).toHaveLength(1);
  });

  it('is read again when the Plan tab comes into view', async () => {
    const { press, q, change } = await open();
    change([sat('15:00')]);
    await press('[data-tab="history"]', '[data-tab="plan"]');
    expect(q('[data-plan-edit="sat"]')!.textContent).toContain('3:00');
  });
});
