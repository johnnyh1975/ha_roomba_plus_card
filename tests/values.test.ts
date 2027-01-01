// @vitest-environment happy-dom
/**
 * v3.7: the same value reads the same everywhere on the card, and a refused
 * action is never shown as done.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { makeHass, st } from './helpers';
import { mountCard, flush, deferred, jsonResponse, entryWS, CardEl } from './card-harness';
import { _resetIntegrationVersionCache } from '../src/version-check';
import { nextRun } from '../src/header';
import { batteryRole } from '../src/robot-model';
import { areaText, areaTextM2, metricArea } from '../src/values';
import { roomLabelText } from '../src/utils';
import type { CardConfig, HAState, HomeAssistant } from '../src/types';

beforeEach(() => _resetIntegrationVersionCache());
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; localStorage.clear(); });

const ROOMS = (area?: object) => st('Kitchen', { options: ['Kitchen', 'Hall'], ...(area ? { region_areas_m2: area } : {}) });
const home = (states: Record<string, HAState> = {}, over: object = {}) => {
  const hass = makeHass({
    'vacuum.a': st('docked', { friendly_name: 'Downstairs', favorites: [{ id: 'f1', name: 'Evening' }] }), 'select.a_smart_zone_select': ROOMS(),
    'vacuum.b': st('docked', { friendly_name: 'Upstairs' }), 'select.b_smart_zone_select': ROOMS(), ...states });
  hass.callWS = entryWS() as HomeAssistant['callWS'];
  return Object.assign(hass, over) as HomeAssistant;
};
const mount = (hass: HomeAssistant, config: Partial<CardConfig> = {}) => mountCard({ entities: ['vacuum.a', 'vacuum.b'], ...config }, hass);
const q = <T extends HTMLElement = HTMLElement>(el: CardEl, s: string) => el.shadowRoot!.querySelector<T>(s);
const tap = async (el: CardEl, s: string) => { q(el, s)!.click(); await flush(20); };
const show = async (el: CardEl, robot: string) => { el.chooseView(robot); await flush(20); };

describe('areas', () => {
  it('grouping, unit and rounding are the same wherever an area is shown', () => {
    expect(areaText(1234, false, 'en')).toBe('1,234 ft²');
    expect(areaText(12340, true, 'de')).toBe('1.146 m²');
    expect(areaTextM2(12, false, 'en')).toBe('129 ft²');
    expect(metricArea({ area_unit: 'sqft' }, true)).toBe(false);
    expect(metricArea({}, true)).toBe(true);
  });
  it('a room on the map in the language of Home Assistant', () =>
    expect(roomLabelText('Küche', 18.24, {}, true, 'de')).toBe('Küche / 18,2 m²'));
  it('the clean dialog follows `area_unit`', async () => {
    const el = await mount(home({ 'select.a_smart_zone_select': ROOMS({ Kitchen: 12 }) }), { area_unit: 'sqft' });
    await tap(el, '[data-clean-open], [data-action="open-clean"]');
    expect(q(el, '.rpc-clean-area')?.textContent).toBe('129 ft²');
  });
});

it('the header and the Plan tab name the same next run, or none', async () => {
  const calendar = st('off', { start_time: '2099-01-02 08:30:00' });
  const plan = async (next: HAState) => {
    const states = { 'sensor.a_next_clean': next, 'calendar.a_schedule': calendar };
    const hass = home(states);
    hass.fetchWithAuth = (async () => jsonResponse({}, 404)) as HomeAssistant['fetchWithAuth'];
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'plan' }, hass);
    // v3.7: one of the two says it, never both.
    const shown = /8:30/.test(q(el, '.rpc-header')!.textContent!);
    expect(/8:30/.test(q(el, '.rpc-plan-next-when')?.textContent ?? '')).toBe(false);
    expect(shown).toBe(nextRun(hass, 'a', 'en') !== null);
    el.remove();
    return shown;
  };
  expect(await plan(st('unknown', { held: true }))).toBe(false);
  expect(await plan(st('2020-01-01T08:00:00+00:00'))).toBe(true);
});

it('a battery level of null is no level, not 0 %', () =>
  expect(batteryRole(makeHass({ 'vacuum.a': st('docked', { battery_level: null }), 'sensor.a_battery': st('unavailable') }), 'a')).toBeNull());

describe('a refusal that comes after the card moved on', () => {
  it('a start refused after switching the robot is said with its name', async () => {
    const answer = deferred<unknown>();
    const el = await mount(home({}, { callService: () => answer.promise }));
    await tap(el, '[data-action="start"]');
    await show(el, 'vacuum.b');
    answer.reject(new Error('Robot is busy'));
    await flush(20);
    expect(q(el, '.rpc-send-error')?.textContent).toBe('Downstairs: Robot is busy');
  });

  it('refused quiet hours are not shown as sent', async () => {
    const answer = deferred<unknown>();
    const hass = home({ 'binary_sensor.a_prime_start_blocked': st('off'), 'calendar.a_schedule': st('off') }, { callService: () => answer.promise });
    hass.fetchWithAuth = (async (url: string) => jsonResponse(url.includes('/schedules')
      ? { format: 'prime', can_create: false, limits: { one_per_day: false, frequency: ['weekly'] }, schedules: [],
          quiet_hours: [{ start: '22:00', end: '07:00', enabled: true }] } : [])) as HomeAssistant['fetchWithAuth'];
    const el = await mount(hass, { default_tab: 'plan' });
    await flush(40);
    await tap(el, '[data-quiet-edit]');
    el.plans.quietDraft = { start: '23:30', end: '06:00' };
    el.requestUpdate();
    await flush();
    await tap(el, '[data-quiet-save]');
    await show(el, 'vacuum.b');
    await show(el, 'vacuum.a');
    answer.reject(new Error('refused'));
    await flush(60);
    expect(el.plans.note).toBeNull();
    expect(el.plans.quietSent ?? null).toBeNull();
  });
});

it('while a favorite waits for its answer, Start full clean waits too', async () => {
  const el = await mount(home({}, { callService: () => new Promise(() => {}) }));
  const start = () => q<HTMLButtonElement>(el, '[data-action="start"]')!.disabled;
  await tap(el, '[data-clean-open], [data-action="open-clean"]');
  await tap(el, '[data-clean-tab="favorites"]');
  expect(start()).toBe(false);
  await tap(el, '[data-fav-id]');
  expect(start()).toBe(true);
});

it('a card put back on the page has no dialog left open without its modal state', async () => {
  const el = await mount(home());
  await tap(el, '[data-clean-open], [data-action="open-clean"]');
  expect(el.clean.isOpen).toBe(true);
  const parent = el.parentElement!;
  el.remove();
  parent.appendChild(el);
  await flush(20);
  expect(el.clean.isOpen).toBe(false);
});

it('the finish time of one robot\'s rooms does not replace the other\'s, where the rooms share their names', async () => {
  vi.useFakeTimers();
  const late = deferred<unknown>();
  const hass = home({}, { services: { roomba_plus: { plan_clean: {} } } });
  hass.callWS = (async (m: { type: string; service_data?: { entity_id: string } }) => m.type !== 'call_service' ? entryWS()(m)
    : m.service_data!.entity_id === 'vacuum.a' ? late.promise : { response: { total_sec: 600, end: null, rooms_without_estimate: [] } }) as HomeAssistant['callWS'];
  const el = await mount(hass);
  const pick = async () => { el.clean.open('rooms', null); el.clean.toggleNamed('Kitchen'); await vi.advanceTimersByTimeAsync(500); };
  await pick();
  await show(el, 'vacuum.b');
  await pick();
  late.resolve({ response: { total_sec: 3000, end: null, rooms_without_estimate: [] } });
  await vi.advanceTimersByTimeAsync(10);
  expect(el.clean.plan.totalSec).toBe(600);
});
