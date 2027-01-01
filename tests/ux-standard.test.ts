// @vitest-environment happy-dom
/**
 * v3.7: points of the UX standard (CONTRIBUTING.md) the whole card has to
 * keep: nothing only in a tooltip, the focus is never lost, one main button.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { makeHass, st, defaultCaps } from './helpers';
import { toHtml } from './lit-string';
import { mountCard, flush, entryWS, jsonResponse, CardEl } from './card-harness';
import { _resetIntegrationVersionCache } from '../src/version-check';
import { renderCoverageView } from '../src/zones/coverage-view';
import { switchFace } from '../src/switch';
import { ITEMS } from './fixtures/maintenance';
import type { CardConfig, HAState, HazardRecord, HomeAssistant } from '../src/types';

beforeEach(() => _resetIntegrationVersionCache());
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; localStorage.clear(); });

const calls: unknown[][] = [];
const home = (states: Record<string, HAState> = {}) => {
  calls.length = 0;
  const hass = makeHass({
    'vacuum.a': st('docked', { friendly_name: 'Downstairs' }),
    'select.a_smart_zone_select': st('Kitchen', { options: ['Kitchen', 'Hall'], region_areas_m2: { Kitchen: 12 } }), ...states });
  hass.callWS = entryWS() as HomeAssistant['callWS'];
  hass.callService = (async (...a: unknown[]) => { calls.push(a); }) as unknown as HomeAssistant['callService'];
  return hass;
};
const mount = (states: Record<string, HAState> = {}, config: Partial<CardConfig> = {}) => mountCard({ entity: 'vacuum.a', ...config }, home(states));
const q = <T extends HTMLElement = HTMLElement>(el: CardEl, s: string) => el.shadowRoot!.querySelector<T>(s);
const tap = async (el: CardEl, s: string) => { const b = q(el, s)!; b.focus(); b.click(); await flush(20); };
const focused = (el: CardEl) => el.shadowRoot!.activeElement as HTMLElement | null;

describe('the clean dialog', () => {
  const open = async () => {
    const el = await mount();
    await tap(el, '[data-action="open-clean"]');
    await tap(el, '[data-clean-seg]:not([aria-pressed="true"])');
    await tap(el, '[data-clean-seg]:not([aria-pressed="true"])');
    return el;
  };
  it('a row says its size to a screen reader', async () => {
    const el = await mount();
    await tap(el, '[data-action="open-clean"]');
    expect(q(el, '[data-clean-seg]')!.getAttribute('aria-label')).toContain('Kitchen, 129 ft²');
  });
  it('the arrows keep the focus where the order ends', async () => {
    const el = await open();
    await tap(el, '[data-clean-move="-1"]');
    const up = q<HTMLButtonElement>(el, '[data-clean-move="-1"]')!;
    expect([up.getAttribute('aria-disabled'), up.disabled]).toEqual(['true', false]);
    expect(focused(el)).toBe(up);
  });
  it('clearing the selection moves the focus to the first room that was picked', async () => {
    const el = await open();
    const first = q(el, '[data-clean-focus]')!.dataset.cleanFocus;
    await tap(el, 'dialog [data-clean-clear]');
    expect(focused(el)?.dataset.cleanSeg).toBe(first);
  });
});

describe('Care', () => {
  it('after "Later" the focus stays with the entry, also where it is listed now', async () => {
    const el = await mount({ 'sensor.a_maintenance_status': st('overdue', { items: ITEMS }) }, { default_tab: 'health' });
    const id = q(el, '[data-maint-later]')!.dataset.maintLater!;
    await tap(el, '[data-maint-later]');
    await tap(el, '[data-maint-snooze]');
    expect(calls.at(-1)?.[1]).toBe('maintenance_snooze');
    expect(focused(el)?.dataset.maintItem).toBe(id);
    el.hass = home({ 'sensor.a_maintenance_status': st('ok', { items: ITEMS.map(i => i.id === id ? { ...i, snoozed_until: '2999-01-01T00:00:00+00:00' } : i) }) });
    await flush(20);
    expect(q(el, '.rpc-care-todo')?.querySelector(`[data-maint-item="${id}"]`) ?? null).toBeNull();
    expect(focused(el)?.dataset.maintItem).toBe(id);
  });
});

describe('an opened day', () => {
  const day = async () => {
    const hass = home({ 'sensor.a_mission_analytics': st('1') });
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    hass.fetchWithAuth = (async (url: string) => jsonResponse(url.includes('format=summary') ? [{ date: today, result: 'completed', total: 1, area_sqft: 100 }] : [])) as HomeAssistant['fetchWithAuth'];
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'history' }, hass);
    await flush(20);
    const cell = q(el, `[data-date="${today}"]`)!;
    cell.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await flush(20);
    expect(q(el, '.rpc-day-popover')).not.toBeNull();
    return { el, date: cell.getAttribute('data-date') };
  };
  it('× closes it and the focus goes back to the day', async () => {
    const { el, date } = await day();
    await tap(el, '[data-close-day]');
    expect(q(el, '.rpc-day-popover')).toBeNull();
    expect(focused(el)?.getAttribute('data-date')).toBe(date);
  });
  it('so does Escape, and a pop-up around the card does not hear it', async () => {
    const { el, date } = await day();
    const outside = vi.fn();
    window.addEventListener('keydown', outside);
    q(el, '[data-close-day]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    window.removeEventListener('keydown', outside);
    await flush(20);
    expect(q(el, '.rpc-day-popover')).toBeNull();
    expect(focused(el)?.getAttribute('data-date')).toBe(date);
    expect(outside).not.toHaveBeenCalled();
  });
});

describe('a mark on the map', () => {
  const pin = { source: 'stuck_events', space: 'pose', x_mm: 0, y_mm: 0, stuck_count: 9 } as unknown as HazardRecord;
  const view = (mapTip: string | null) => toHtml(renderCoverageView({
    hass: makeHass({ 'image.a_coverage_map': st('x', { entity_picture: '/c.png', x_min_mm: -1000, x_max_mm: 1000, y_min_mm: -800, y_max_mm: 800 }) }),
    config: { entity: 'vacuum.a' } as CardConfig, caps: { ...defaultCaps, hasCoverageImage: true }, n: 'a', lang: 'en', isMetric: true, hazards: [pin], mapTip }) as never);
  it('is a button, and its text stands under the map once it is tapped', () => {
    const closed = view(null);
    const id = closed.match(/<button[^>]*rpc-hazard-pin[^>]*data-map-tip="([^"]+)"/)![1];
    const text = closed.match(/data-map-tip="[^"]+"\s+aria-label="([^"]+)"/)![1];
    const line = (h: string) => h.match(/<div class="rpc-map-tip"[^>]*>([\s\S]*?)<div class="rpc-coverage-legend/)![1];
    expect(line(closed)).not.toContain(text);
    expect(line(view(id))).toContain(text);
  });
  it('the card keeps which one is open; a second tap closes it', async () => {
    const el = await mount();
    const mark = document.createElement('button');
    mark.dataset.mapTip = 'rooms:pin0';
    q(el, '.rpc-mount')!.appendChild(mark);
    const tip = () => (el as unknown as { mapTip: string | null }).mapTip;
    mark.click();
    expect(tip()).toBe('rooms:pin0');
    await new Promise(r => setTimeout(r, 5));
    mark.click();
    expect(tip()).toBeNull();
  });
});

describe('a switch', () => {
  it('draws and says the same thing', () => {
    expect(toHtml(switchFace(true, 'en') as never)).toMatch(/rpc-switch--on[\s\S]*On$/);
    const off = toHtml(switchFace(false, 'en') as never);
    expect(off).not.toContain('rpc-switch--on');
    expect(off).toMatch(/Off$/);
  });
});

describe('what nobody can say is not claimed', () => {
  const text = (el: CardEl, s: string) => q(el, s)?.textContent?.replace(/\s+/g, ' ') ?? '';
  it('settings: an unavailable switch is neither on nor off', async () => {
    const el = await mount({ 'switch.a_edge_clean': st('unavailable') });
    await tap(el, '[data-tab="settings"]');
    if (!q(el, '.rpc-settings-panel')) await tap(el, '[data-settings-toggle]');
    expect(text(el, '.rpc-settings-panel')).toContain('Unavailable');
    expect(q(el, '[data-switch-entity]')).toBeNull();
  });
  it('plan: no "None planned" and no "On" while the schedule is unavailable', async () => {
    const el = await mount({ 'calendar.a_schedule': st('unavailable'), 'switch.a_schedule_hold': st('unavailable') }, { default_tab: 'plan' });
    expect(text(el, '.rpc-plan-summary')).not.toMatch(/None planned|On/);
    expect(text(el, '.rpc-plan-summary')).toContain('Unavailable');
  });
  it('plan: a paused schedule that is unavailable cannot be tapped, which would pause it again', async () => {
    const el = await mount({ 'switch.a_schedule_hold': st('unavailable'), 'binary_sensor.a_schedule_hold_active': st('on') }, { default_tab: 'plan' });
    expect(text(el, '.rpc-plan-master').trim()).toBe('Schedule Unavailable');
    expect(q(el, '[data-hold-action]')).toBeNull();
  });
  it('care: a status that is away is not an old Roomba+ or a disabled sensor', async () => {
    const at = async (states: Record<string, HAState>) => text(await mount(states, { default_tab: 'health' }), '.rpc-care-missing');
    expect(await at({ 'sensor.a_maintenance_status': st('unavailable') })).toBe('Roomba+ gives no maintenance status right now.');
    expect(await at({})).toContain('enable the sensor');
  });
});
