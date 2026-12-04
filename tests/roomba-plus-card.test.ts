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
    expect(el.missionData?.[0]?.total).toBe(1);          // B's
    aSummary.resolve(jsonResponse([day('2026-12-04', 7)]));  // A answers late
    await flush(30);
    expect(el.activeRobot).toBe('vacuum.b');
    expect(el.missionData?.[0]?.total).toBe(1);
    expect(el.historyLoading).toBe(false);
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
    expect(el.historyError).toBeNull();
    expect(el.missionData?.[0]?.total).toBe(2);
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
    expect(el.householdData).toBeNull();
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
    expect(el.missionData?.[0]?.total).toBe(3);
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
    const d3 = el.missionData.find((d: DaySummary) => d.date === '2026-12-03');
    const d4 = el.missionData.find((d: DaySummary) => d.date === '2026-12-04');
    expect(d3.missions?.map((m: { id: string }) => m.id)).toEqual(['m1']);
    expect(d4.missions).toBeUndefined();
  });
});

describe('robot switch resets what belonged to the old robot (C3, C5)', () => {
  it('C3: "Locate" then a switch within 2 s leaves the buttons usable', async () => {
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'] }, twoRobots());
    void el.runVacuumAction('vacuum', 'locate', 'locate', true);
    expect(el.loadingAction).toBe('locate');
    await el.switchRobot('vacuum.b');
    expect(el.loadingAction).toBeNull();
    expect(el.shadowRoot!.innerHTML).not.toMatch(/data-action="start"[^>]*disabled/);
  });

  it('C3: leaving the view (disconnect) also ends the pulse', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, twoRobots());
    void el.runVacuumAction('vacuum', 'locate', 'locate', true);
    el.remove();
    expect(el.loadingAction).toBeNull();
  });

  it('C5: an error of robot A is not shown for robot B', async () => {
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'] }, twoRobots());
    el.sendError = 'Favourite not found';
    await el.switchRobot('vacuum.b');
    expect(el.sendError).toBeNull();
  });

  it('C5: a start answered after the 8-s safety timeout clears its warning', async () => {
    vi.useFakeTimers();
    const answer = deferred<void>();
    const hass = twoRobots({ callService: (() => answer.promise) as HomeAssistant['callService'] });
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.selectedRooms = new Set(['Kitchen']);
    const run = el.runCleanSelected();
    await vi.advanceTimersByTimeAsync(8100);
    expect(el.sendError).not.toBeNull();       // "may not have arrived"
    answer.resolve();
    await run;
    expect(el.sendError).toBeNull();
  });
});

describe('refused commands say why (C4, C16)', () => {
  const refusing = () => twoRobots({
    callService: (async () => { throw new Error('Robot is offline'); }) as HomeAssistant['callService'],
  });

  it('C4: a refused start shows the reason and leaves no unhandled rejection', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, refusing());
    await el.runVacuumAction('vacuum', 'start', 'start', false);
    expect(el.sendError).toBe('Robot is offline');
    expect(el.loadingAction).toBeNull();
  });

  it('C16: a refused switch shows the reason', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, refusing());
    const btn = document.createElement('button');
    btn.setAttribute('data-switch-entity', 'switch.a_edge_clean');
    el.dispatchClick('switch-entity', btn);
    await flush();
    expect(el.sendError).toBe('Robot is offline');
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
    expect(el.sendError).toBe('Robot is offline');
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
