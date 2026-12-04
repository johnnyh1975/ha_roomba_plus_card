// @vitest-environment happy-dom
/**
 * v3.0.3: the custom element itself (F1). Regression tests for the field
 * bugs of the 4 December review that lived in the card class — each fails
 * on 3.0.2.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { makeHass, st } from './helpers';
import { mountCard, flush, deferred, jsonResponse, entryWS, entryOf } from './card-harness';
import type { HomeAssistant, DaySummary } from '../src/types';

const day = (date: string, total: number): DaySummary =>
  ({ date, total, completed: total, stuck: 0, area_sqft: null, result: 'completed' }) as DaySummary;

function twoRobots(over: Partial<HomeAssistant> = {}): HomeAssistant {
  const hass = makeHass({
    'vacuum.a': st('docked', { friendly_name: 'A' }),
    'vacuum.b': st('docked', { friendly_name: 'B' }),
  });
  hass.callWS = entryWS() as HomeAssistant['callWS'];
  return Object.assign(hass, over);
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('history loads (C1, C6, C7, C10)', () => {
  it('C1: a slow answer for robot A never lands on robot B', async () => {
    const aSummary = deferred<Response>();
    const hass = twoRobots({
      fetchWithAuth: (async (url: string) => {
        const entry = entryOf(url);
        if (url.includes('format=summary')) {
          return entry === 'entry_a' ? aSummary.promise : jsonResponse([day('2026-12-04', 1)]);
        }
        if (url.includes('household')) return jsonResponse({ period_days: 28, robots: [], total: {} });
        return jsonResponse([]);
      }) as HomeAssistant['fetchWithAuth'],
    });
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'] }, hass);
    await el.switchRobot('vacuum.b');
    await flush(30);
    expect(el.history.state.missionData?.[0]?.total).toBe(1);          // B's
    aSummary.resolve(jsonResponse([day('2026-12-04', 7)]));  // A answers late
    await flush(30);
    expect(el.activeRobot).toBe('vacuum.b');
    expect(el.history.state.missionData?.[0]?.total).toBe(1);
    expect(el.history.state.loading).toBe(false);
  });

  it('C6: a failing optional request keeps the day summary', async () => {
    const hass = twoRobots({
      fetchWithAuth: (async (url: string) => {
        if (url.includes('format=summary')) return jsonResponse([day('2026-12-04', 2)]);
        if (url.includes('format=hazards')) throw new Error('connection reset');
        return jsonResponse([]);
      }) as HomeAssistant['fetchWithAuth'],
    });
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    await flush(30);
    expect(el.history.state.error).toBeNull();
    expect(el.history.state.missionData?.[0]?.total).toBe(2);
  });

  it('C7: a household answer of another shape does not blank the card', async () => {
    const errors: unknown[] = [];
    const onErr = (e: unknown) => errors.push(e);
    process.on('unhandledRejection', onErr);
    const hass = twoRobots({
      fetchWithAuth: (async (url: string) => {
        if (url.includes('household')) return jsonResponse([]);   // not { robots: [...] }
        if (url.includes('format=summary')) return jsonResponse([day('2026-12-04', 1)]);
        return jsonResponse([]);
      }) as HomeAssistant['fetchWithAuth'],
    });
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'] }, hass);
    await flush(30);
    process.off('unhandledRejection', onErr);
    expect(errors).toEqual([]);
    expect(el.history.state.household).toBeNull();
    expect(el.shadowRoot!.innerHTML).toContain('rpc-card');
  });

  it('C10: a reload asked for during a load runs after it', async () => {
    let summaryCalls = 0;
    const first = deferred<Response>();
    const hass = twoRobots({
      fetchWithAuth: (async (url: string) => {
        if (url.includes('format=summary')) {
          summaryCalls++;
          return summaryCalls === 1 ? first.promise : jsonResponse([day('2026-12-04', 3)]);
        }
        return jsonResponse([]);
      }) as HomeAssistant['fetchWithAuth'],
    });
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    void el.loadHistory();                      // mission ended while loading
    first.resolve(jsonResponse([day('2026-12-04', 2)]));
    await flush(40);
    expect(summaryCalls).toBe(2);
    expect(el.history.state.missionData?.[0]?.total).toBe(3);
  });
});

describe('day of a mission (C2)', () => {
  it('an evening mission in New York belongs to that evening, not to the next UTC day', async () => {
    const hass = twoRobots({
      fetchWithAuth: (async (url: string) => {
        if (url.includes('format=summary')) return jsonResponse([day('2026-12-03', 1), day('2026-12-04', 0)]);
        if (url.includes('format=records')) {
          // 20:00 in New York on 3 December = 01:00 UTC on 4 December.
          return jsonResponse([{ id: 'm1', started_at: '2026-12-04T01:00:00+00:00', result: 'completed', duration_min: 40 }]);
        }
        return jsonResponse([]);
      }) as HomeAssistant['fetchWithAuth'],
    });
    hass.config = { ...hass.config, time_zone: 'America/New_York' };
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    await flush(30);
    const d3 = el.history.state.missionData.find((d: DaySummary) => d.date === '2026-12-03');
    const d4 = el.history.state.missionData.find((d: DaySummary) => d.date === '2026-12-04');
    expect(d3.missions?.map((m: { id: string }) => m.id)).toEqual(['m1']);
    expect(d4.missions).toBeUndefined();
  });
});

describe('robot switch resets what belonged to the old robot (C3, C5)', () => {
  it('C3: "Locate" then a switch within 2 s leaves the buttons usable', async () => {
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'] }, twoRobots());
    void el.runVacuumAction('vacuum', 'locate', 'locate', true);
    expect(el.ops.pending('locate')).toBe(true);
    await el.switchRobot('vacuum.b');
    await flush();
    expect(el.ops.pending('locate')).toBe(false);
    expect(el.shadowRoot!.querySelector('[data-action="start"]')?.hasAttribute('disabled')).toBe(false);
  });

  it('C3: leaving the view (disconnect) also ends the pulse', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, twoRobots());
    void el.runVacuumAction('vacuum', 'locate', 'locate', true);
    el.remove();
    expect(el.ops.pending('locate')).toBe(false);
  });

  it('C5: an error of robot A is not shown for robot B', async () => {
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'] }, twoRobots());
    el.ops.fail('favorite', 'Favourite not found');
    await el.switchRobot('vacuum.b');
    expect(el.ops.error()).toBeNull();
  });

  it('C5: a start slower than 8 s says "still waiting", never "failed", and then succeeds', async () => {
    vi.useFakeTimers();
    const answer = deferred<void>();
    const hass = twoRobots({ callService: (() => answer.promise) as HomeAssistant['callService'] });
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.selectedRooms = new Set(['Kitchen']);
    const run = el.runCleanSelected();
    await vi.advanceTimersByTimeAsync(8100);
    expect(el.ops.error()).toBeNull();
    expect(el.shadowRoot!.innerHTML).toContain('Still waiting for the robot');
    answer.resolve();
    await run;
    expect(el.ops.error()).toBeNull();
    expect(el.selectedRooms.size).toBe(0);
  });
});

describe('refused commands say why (C4, C16)', () => {
  const refusing = () => twoRobots({
    callService: (async () => { throw new Error('Robot is offline'); }) as HomeAssistant['callService'],
  });

  it('C4: a refused start shows the reason and leaves no unhandled rejection', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, refusing());
    await el.runVacuumAction('vacuum', 'start', 'start', false);
    expect(el.ops.error()?.message).toBe('Robot is offline');
    expect(el.ops.pending('start')).toBe(false);
  });

  it('C16: a refused switch shows the reason', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, refusing());
    const btn = document.createElement('button');
    btn.setAttribute('data-switch-entity', 'switch.a_edge_clean');
    el.dispatchClick('switch-entity', btn);
    await flush();
    expect(el.ops.error()?.message).toBe('Robot is offline');
  });

  it('C16: a refused passes chip goes back to the robot\'s value', async () => {
    const hass = refusing();
    hass.states['select.a_cleaning_passes'] = { ...st('auto'), entity_id: 'select.a_cleaning_passes' };
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    const chip = document.createElement('button');
    chip.setAttribute('data-pass', '×2');
    chip.setAttribute('data-pass-option', 'two');
    el.dispatchClick('pass', chip);
    expect(el.passes).toBe('×2');
    await flush();
    expect(el.passes).toBe('Auto');
    expect(el.ops.error()?.message).toBe('Robot is offline');
  });
});

describe('"Auto-clean dirty rooms" takes two taps (C18)', () => {
  it('the first tap only asks, the second starts', async () => {
    const calls: string[] = [];
    const hass = twoRobots({
      callService: (async (_d: string, s: string) => { calls.push(s); }) as HomeAssistant['callService'],
    });
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    const btn = document.createElement('button');
    btn.setAttribute('data-reset', 'auto-clean-dirty');
    btn.setAttribute('data-service', 'auto_clean_dirty_rooms');
    el.dispatchClick('reset', btn);
    await flush();
    expect(calls).toEqual([]);
    expect(el.confirmPending).toBe('auto-clean-dirty');
    el.dispatchClick('reset', btn);
    await flush();
    expect(calls).toEqual(['auto_clean_dirty_rooms']);
    expect(el.confirmPending).toBeNull();
  });

  it('other resets still run on one tap', async () => {
    const calls: string[] = [];
    const hass = twoRobots({
      callService: (async (_d: string, s: string) => { calls.push(s); }) as HomeAssistant['callService'],
    });
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    const btn = document.createElement('button');
    btn.setAttribute('data-reset', 'overdue-clean');
    btn.setAttribute('data-service', 'clean_overdue_rooms');
    el.dispatchClick('reset', btn);
    await flush();
    expect(calls).toEqual(['clean_overdue_rooms']);
  });
});

describe('render guard watches the presence entities (C12)', () => {
  it('a person coming home re-renders the card', async () => {
    const hass = twoRobots();
    hass.states['person.alex'] = { ...st('not_home'), entity_id: 'person.alex' };
    const el = await mountCard({ entity: 'vacuum.a', presence_entities: ['person.alex'] }, hass);
    const spy = vi.spyOn(el, 'render');
    const next = { ...hass, states: { ...hass.states, 'person.alex': { ...st('home'), entity_id: 'person.alex', last_changed: '2026-12-04T12:00:00Z' } } };
    el.hass = next as HomeAssistant;
    await flush();
    expect(spy).toHaveBeenCalled();
  });
});

describe('texts (C19 part)', () => {
  it('"Back" in the household view follows the language', async () => {
    const hass = twoRobots({ language: 'de' });
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'] }, hass);
    el.viewMode = 'household';
    el.render();
    const back = el.shadowRoot!.querySelector('[data-household-back]');
    expect(back?.textContent).toContain('Zurück');
    expect(back?.textContent).not.toContain('Back');
  });
});

// ── v3.1 shell (B1–B4, B7) ───────────────────────────────────────────────
describe('lit-html shell (B1)', () => {
  it('U30: focus stays on a tab across a re-render caused by a state change', async () => {
    const hass = twoRobots();
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    await flush();
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[data-tab="health"]')!;
    tab.focus();
    expect(el.shadowRoot!.activeElement).toBe(tab);
    el.hass = { ...hass, states: { ...hass.states, 'vacuum.a': { ...st('cleaning', { friendly_name: 'A' }), entity_id: 'vacuum.a' } } } as HomeAssistant;
    await flush();
    expect(el.shadowRoot!.innerHTML).toContain('Cleaning');
    expect(el.shadowRoot!.activeElement).toBe(tab);      // same element, not a copy
  });

  it('U31: arrow keys move between tabs and select them', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, twoRobots());
    await flush();
    const first = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"]')!;
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
    const second = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"]')[1];
    expect(el.shadowRoot!.activeElement).toBe(second);
    expect(second.getAttribute('aria-selected')).toBe('true');
    expect(el.shadowRoot!.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe(second.id);
  });

  it('many changes in one turn render once', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, twoRobots());
    await flush();
    const spy = vi.spyOn(el, 'render');
    el.requestUpdate(); el.requestUpdate(); el.requestUpdate();
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('the card sits in an ha-card, styles adopted once (no <style> in the markup)', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, twoRobots());
    await flush();
    expect(el.shadowRoot!.querySelector('ha-card.rpc-card')).not.toBeNull();
    expect(el.shadowRoot!.querySelector('.rpc-mount')?.innerHTML).not.toContain('<style>');
  });
});

describe('robustness (B7)', () => {
  it('a config without a robot says so in the card instead of throwing', async () => {
    const el = await mountCard({}, twoRobots());
    await flush();
    expect(el.shadowRoot!.innerHTML).toContain('Choose a robot in the card settings.');
  });

  it('a language switch re-renders', async () => {
    const hass = twoRobots();
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    await flush();
    el.hass = { ...hass, language: 'de' } as HomeAssistant;
    await flush();
    expect(el.shadowRoot!.innerHTML).toContain('Verlauf');
  });

  it('the element is defined once, however often the module is loaded', async () => {
    await import('../src/roomba-plus-card');
    const cards = (window as unknown as { customCards: { type: string }[] }).customCards;
    expect(cards.filter(c => c.type === 'roomba-plus-card')).toHaveLength(1);
  });
});

describe('mission end reloads the history for every user (B3)', () => {
  const withEvent = (state: string) => ({ ...st(state), entity_id: 'event.a_mission_completed' });

  it('a change of event.*_mission_completed reloads; no bus subscription is made', async () => {
    let summaries = 0;
    const subscribe = vi.fn(async () => () => {});
    const hass = twoRobots({
      fetchWithAuth: (async (url: string) => {
        if (url.includes('format=summary')) summaries++;
        return jsonResponse([]);
      }) as HomeAssistant['fetchWithAuth'],
      connection: { subscribeMessage: subscribe } as unknown as HomeAssistant['connection'],
    });
    hass.states['event.a_mission_completed'] = withEvent('2026-12-04T08:00:00+00:00');
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    await flush(30);
    expect(summaries).toBe(1);
    el.hass = { ...hass, states: { ...hass.states, 'event.a_mission_completed': withEvent('2026-12-04T09:30:00+00:00') } } as HomeAssistant;
    await flush(30);
    expect(summaries).toBe(2);
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('without the event entity (integration < 4.2.19) the bus event is used, and ended on removal', async () => {
    const unsub = vi.fn(async () => {});
    const subscribe = vi.fn(async () => unsub);
    const hass = twoRobots({ connection: { subscribeMessage: subscribe } as unknown as HomeAssistant['connection'] });
    hass.fetchWithAuth = (async () => jsonResponse([])) as HomeAssistant['fetchWithAuth'];
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    await flush(30);
    expect(subscribe).toHaveBeenCalledTimes(1);
    el.remove();
    expect(unsub).toHaveBeenCalledTimes(1);
  });
});

describe('refusals in the user\'s language, once (B4)', () => {
  it('the integration\'s translated reason; HA\'s own toast is turned off', async () => {
    const calls: unknown[][] = [];
    const hass = twoRobots({
      language: 'de',
      callService: (async (...args: unknown[]) => {
        calls.push(args);
        throw { message: 'Unknown room(s): Attic', translation_domain: 'roomba_plus', translation_key: 'rooms_not_found', translation_placeholders: { rooms: 'Attic' } };
      }) as HomeAssistant['callService'],
    });
    hass.loadBackendTranslation = async () => (key: string, v?: Record<string, unknown>) =>
      key === 'component.roomba_plus.exceptions.rooms_not_found.message' ? `Unbekannter Raum: ${v?.rooms}` : key;
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.selectedRooms = new Set(['Attic']);
    await el.runCleanSelected();
    expect(el.ops.error()?.message).toBe('Unbekannter Raum: Attic');
    expect(calls[0][4]).toBe(false);          // notifyOnError
  });
});

describe('attention chip (U1, U21)', () => {
  it('opens the Care tab', async () => {
    const hass = twoRobots();
    hass.states['binary_sensor.a_bin_full'] = { ...st('on'), entity_id: 'binary_sensor.a_bin_full' };
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'history' }, hass);
    await flush();
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[data-attention]');
    expect(chip).not.toBeNull();
    chip!.click();
    await flush();
    expect(el.shadowRoot!.querySelector('[data-tab="health"]')?.getAttribute('aria-selected')).toBe('true');
  });
});

describe('calendar by keyboard (U31, U30)', () => {
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  it('arrows move between days; Enter opens the day and focus stays on it', async () => {
    const t0 = new Date();
    const y = new Date(t0); y.setDate(t0.getDate() - 1);
    const hass = twoRobots({
      fetchWithAuth: (async (url: string) => url.includes('format=summary')
        ? jsonResponse([day(iso(y), 1), day(iso(t0), 1)]) : jsonResponse([])) as HomeAssistant['fetchWithAuth'],
    });
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'history' }, hass);
    await flush(30);
    const todayCell = el.shadowRoot!.querySelector<HTMLElement>(`[data-date="${iso(t0)}"]`)!;
    expect(todayCell.getAttribute('tabindex')).toBe('0');
    todayCell.focus();
    todayCell.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true }));
    const yCell = el.shadowRoot!.activeElement as HTMLElement;
    expect(yCell.getAttribute('data-date')).toBe(iso(y));
    yCell.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    await flush();
    expect(el.openDay).toBe(iso(y));
    // the tab panel was rebuilt; focus is back on the same day
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('data-date')).toBe(iso(y));
  });
});
