// @vitest-environment happy-dom
/**
 * v3.0.3: the custom element itself (F1). Regression tests for the field
 * bugs of the 4 December review that lived in the card class — each fails
 * on 3.0.2.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { makeHass, st } from './helpers';
import { mountCard, flush, deferred, jsonResponse, entryWS, entryOf } from './card-harness';
import type { CardEl } from './card-harness';
import type { HomeAssistant, DaySummary } from '../src/types';

const day = (date: string, total: number): DaySummary =>
  ({ date, total, completed: total, stuck: 0, area_sqft: null, result: 'completed' }) as DaySummary;

/** Rooms robot A can be sent to (Classic smart zone select). */
function withRooms(hass: HomeAssistant, rooms: string[] = ['Kitchen', 'Hall', 'Living']): HomeAssistant {
  hass.states['select.a_smart_zone_select'] = { ...st(rooms[0], { options: rooms }), entity_id: 'select.a_smart_zone_select' };
  return hass;
}

/** Tap a room on the map (data-room-label), as the user would. */
function tapRoom(el: Awaited<ReturnType<typeof mountCard>>, name: string): void {
  const b = document.createElement('button');
  b.setAttribute('data-room-label', name);
  el.dispatchClick('room', b);
}

function twoRobots(over: Partial<HomeAssistant> = {}): HomeAssistant {
  const hass = makeHass({
    'vacuum.a': st('docked', { friendly_name: 'A' }),
    'vacuum.b': st('docked', { friendly_name: 'B' }),
  });
  hass.callWS = entryWS() as HomeAssistant['callWS'];
  return Object.assign(hass, over);
}

afterEach(() => {
  document.body.innerHTML = '';     // first: a card that goes keeps its zoom
  localStorage.clear();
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
    const hass = withRooms(twoRobots({ callService: (() => answer.promise) as HomeAssistant['callService'] }));
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    tapRoom(el, 'Kitchen');
    const run = el.clean.start();
    await vi.advanceTimersByTimeAsync(8100);
    expect(el.ops.error()).toBeNull();
    expect(el.shadowRoot!.innerHTML).toContain('Still waiting for the robot');
    answer.resolve();
    await run;
    expect(el.ops.error()).toBeNull();
    expect(el.clean.draft.picked).toEqual([]);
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
    const hass = refusing();
    hass.states['switch.a_edge_clean'] = st('on');
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    const btn = document.createElement('button');
    btn.setAttribute('data-switch-entity', 'switch.a_edge_clean');
    el.dispatchClick('switch-entity', btn);
    await flush();
    expect(el.ops.error()?.message).toBe('Robot is offline');
  });

  it('a refused clean run keeps the dialog open with the reason and the selection', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, withRooms(refusing()));
    tapRoom(el, 'Hall');
    el.clean.open('rooms', null);
    await el.clean.start();
    expect(el.ops.error()?.message).toBe('Robot is offline');
    expect(el.clean.isOpen).toBe(true);
    expect(el.clean.draft.picked.length).toBe(1);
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
    el.dispatchClick('reset', btn);             // a double click is one tap
    await flush();
    expect(calls).toEqual([]);
    el.armedAt -= 600;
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
    // Five robots: the menu, and "Back"; with up to four the bar stands there.
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b', 'vacuum.c', 'vacuum.d', 'vacuum.e'] }, hass);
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

describe('a late report from iRobot reloads the history (3.4.1)', () => {
  const setup = async (first?: Record<string, unknown>) => {
    const count = { summaries: 0 };
    const hass = twoRobots({
      fetchWithAuth: (async (url: string) => {
        if (url.includes('format=summary')) count.summaries++;
        return jsonResponse([]);
      }) as HomeAssistant['fetchWithAuth'],
    });
    const at = (attributes: Record<string, unknown>) => ({
      ...hass, states: { ...hass.states, 'vacuum.a': { ...hass.states['vacuum.a'], attributes: { ...hass.states['vacuum.a'].attributes, ...attributes } } },
    }) as HomeAssistant;
    const kitchen = { last_cleaned_rooms: ['Kitchen'], room_coverage: { Kitchen: 0.91 } };
    const el = await mountCard({ entity: 'vacuum.a' }, at(first ?? kitchen));
    await flush(30);
    expect(count.summaries).toBe(1);
    const send = async (attributes: Record<string, unknown>) => { el.hass = at(attributes); await flush(30); return count.summaries; };
    return { send, kitchen };
  };

  it('other rooms, or another coverage of the same ones, load it once more', async () => {
    const { send, kitchen } = await setup();
    expect(await send({ ...kitchen, battery_level: 80 })).toBe(1);
    expect(await send({ last_cleaned_rooms: ['Bath'], room_coverage: null })).toBe(2);
    expect(await send({ last_cleaned_rooms: ['Bath'], room_coverage: { Bath: 0.88 } })).toBe(3);
  });

  it('missing attributes (a mission runs, Home Assistant starts) say nothing', async () => {
    const { send, kitchen } = await setup();
    expect(await send({})).toBe(1);
    expect(await send(kitchen)).toBe(1);
  });

  it('the first value the card sees is not a change', async () => {
    const { send, kitchen } = await setup({});
    expect(await send(kitchen)).toBe(1);
    expect(await send({ last_cleaned_rooms: ['Bath'], room_coverage: null })).toBe(2);
  });

  it('a mission without rooms yet loads nothing; the same rooms again after it do', async () => {
    const { send, kitchen } = await setup();
    expect(await send({ last_cleaned_rooms: null, room_coverage: null })).toBe(1);
    expect(await send(kitchen)).toBe(2);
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
    const el = await mountCard({ entity: 'vacuum.a' }, withRooms(hass, ['Attic']));
    tapRoom(el, 'Attic');
    await el.clean.start();
    expect(el.ops.error()?.message).toBe('Unbekannter Raum: Attic');
    expect(calls[0][4]).toBe(false);          // notifyOnError
  });
});

// Review b3 #11: smart scrub picked while it was offered is not sent once
// Roomba+ says the robot cannot do it (I23).
describe('smart scrub (I23)', () => {
  it('not sent where smart_scrub_supported is false, even if picked before', async () => {
    const calls: unknown[][] = [];
    const hass = twoRobots({ callService: (async (...a: unknown[]) => { calls.push(a); }) as HomeAssistant['callService'] });
    const h = withRooms(hass, ['Kitchen']);
    const el = await mountCard({ entity: 'vacuum.a' }, h);
    tapRoom(el, 'Kitchen');
    el.clean.draft = { ...el.clean.draft, options: { ...el.clean.draft.options, smartScrub: true } };
    el.hass = { ...h, states: { ...h.states, 'vacuum.a': st('docked', { friendly_name: 'A', smart_scrub_supported: false }) } } as HomeAssistant;
    await el.clean.start();
    expect(calls[0][1]).toBe('clean_room');
    expect(calls[0][2]).not.toHaveProperty('smart_scrub');
  });
});

// v3.4 b4 (#67): the suction for this run is picked on the select just
// before the start, which carries it (Roomba+ 4.8+); wetness goes with it.
describe('suction and wetness for this run (Prime)', () => {
  // The suction select is a pick for the next start from Roomba+ 4.8 on.
  const version = async (h: HomeAssistant, v: string) => {
    const { _resetIntegrationVersionCache } = await import('../src/version-check');
    _resetIntegrationVersionCache();
    h.callWS = entryWS({ 'manifest/get': { version: v } }) as HomeAssistant['callWS'];
  };
  it('the suction pick goes first, then the start with the wetness; nothing picked, nothing extra', async () => {
    const calls: unknown[][] = [];
    const hass = twoRobots({ callService: (async (...a: unknown[]) => { calls.push(a); }) as HomeAssistant['callService'] });
    const h = hass;
    h.states['vacuum.a'] = st('docked', { friendly_name: 'A', pad_wetness_levels: 3 });
    h.states['sensor.a_prime_mission_status'] = st('idle');
    h.states['select.a_prime_zone_select'] = st('Kitchen', { options: ['Kitchen'], segment_type: { Kitchen: 'room' } });
    h.states['select.a_prime_suction_level'] = st('normal', { options: ['light', 'normal', 'deep'] });
    await version(h, '4.9.0b4');
    const el = await mountCard({ entity: 'vacuum.a' }, h);
    await flush(10);
    tapRoom(el, 'Kitchen');
    el.clean.draft = { ...el.clean.draft, options: { ...el.clean.draft.options, suction: 'deep', wetness: '2' } };
    await el.clean.start();
    expect(calls.map(c => [c[0], c[1]])).toEqual([['select', 'select_option'], ['roomba_plus', expect.stringMatching(/^clean_(room|zone)$/)]]);
    expect(calls[0][2]).toEqual({ entity_id: 'select.a_prime_suction_level', option: 'deep' });
    expect(calls[1][2]).toMatchObject({ pad_wetness: '2' });
    calls.length = 0;
    tapRoom(el, 'Kitchen');
    el.clean.draft = { ...el.clean.draft, options: { ...el.clean.draft.options, suction: null, wetness: null } };
    await el.clean.start();
    expect(calls.map(c => c[1])).toEqual([expect.stringMatching(/^clean_(room|zone)$/)]);
    expect(calls[0][2]).not.toHaveProperty('pad_wetness');
  });
  // Review b4 #5: the pick is a setting of the select, made before the
  // start; a refused start leaves it — the guide says so.
  it('a refused start: the suction pick was made, the refusal is shown', async () => {
    const calls: unknown[][] = [];
    const hass = twoRobots({ callService: (async (...a: unknown[]) => {
      calls.push(a);
      if (a[0] === 'roomba_plus') throw new Error('The robot is busy');
    }) as HomeAssistant['callService'] });
    hass.states['vacuum.a'] = st('docked', { friendly_name: 'A' });
    hass.states['sensor.a_prime_mission_status'] = st('idle');
    hass.states['select.a_prime_zone_select'] = st('Kitchen', { options: ['Kitchen'], segment_type: { Kitchen: 'room' } });
    hass.states['select.a_prime_suction_level'] = st('normal', { options: ['light', 'normal', 'deep'] });
    await version(hass, '4.8.7');
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    await flush(10);
    tapRoom(el, 'Kitchen');
    el.clean.draft = { ...el.clean.draft, options: { ...el.clean.draft.options, suction: 'deep' } };
    await el.clean.start().catch(() => undefined);
    await flush();
    expect(calls.map(c => c[0])).toEqual(['select', 'roomba_plus']);
    expect(el.shadowRoot!.textContent).toContain('The robot is busy');
  });
  // I33: from Roomba+ 4.9.0b5 the suction goes with the start, the select
  // untouched — a refused start leaves nothing for the next one. Roomba+
  // gives none to a room that only mops, so also with the mode as set.
  const combo = (h: HomeAssistant, mode: string) => {
    h.states['vacuum.a'] = st('docked', { friendly_name: 'A' });
    h.states['sensor.a_prime_mission_status'] = st('idle');
    h.states['select.a_prime_zone_select'] = st('Kitchen', { options: ['Kitchen'], segment_type: { Kitchen: 'room' } });
    h.states['select.a_prime_suction_level'] = st('normal', { options: ['light', 'normal', 'deep'] });
    h.states['select.a_prime_cleaning_mode'] = st(mode, { options: ['vacuum', 'mop', 'vacuum_and_mop'] });
  };
  it('Roomba+ 4.9.0b5: the suction with the start, never on the select — the mode picked or as set', async () => {
    const calls: unknown[][] = [];
    const hass = twoRobots({ callService: (async (...a: unknown[]) => { calls.push(a); }) as HomeAssistant['callService'] });
    combo(hass, 'unknown');
    await version(hass, '4.9.0b5');
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    await flush(10);
    for (const mode of ['vacuum', null]) {
      calls.length = 0;
      tapRoom(el, 'Kitchen');
      el.clean.draft = { ...el.clean.draft, options: { ...el.clean.draft.options, mode, suction: 'deep' } };
      await el.clean.start();
      expect(calls.map(c => c[0])).toEqual(['roomba_plus']);
      expect(calls[0][2]).toMatchObject({ suction_level: 'deep' });
    }
  });
  it('Roomba+ 4.9.0b4: the field is unknown there — the select, never suction_level', async () => {
    const calls: unknown[][] = [];
    const hass = twoRobots({ callService: (async (...a: unknown[]) => { calls.push(a); }) as HomeAssistant['callService'] });
    combo(hass, 'vacuum');
    await version(hass, '4.9.0b4');
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    await flush(10);
    tapRoom(el, 'Kitchen');
    el.clean.draft = { ...el.clean.draft, options: { ...el.clean.draft.options, mode: 'vacuum', suction: 'deep' } };
    await el.clean.start();
    expect(calls.map(c => c[0])).toEqual(['select', 'roomba_plus']);
    expect(calls[1][2]).not.toHaveProperty('suction_level');
  });
  // Review b4-2 S2: before 4.8 the select is the robot's stored suction —
  // a run would change it for good.
  it('before Roomba+ 4.8: no suction for a run, none sent', async () => {
    const calls: unknown[][] = [];
    const hass = twoRobots({ callService: (async (...a: unknown[]) => { calls.push(a); }) as HomeAssistant['callService'] });
    hass.states['vacuum.a'] = st('docked', { friendly_name: 'A' });
    hass.states['sensor.a_prime_mission_status'] = st('idle');
    hass.states['select.a_prime_zone_select'] = st('Kitchen', { options: ['Kitchen'], segment_type: { Kitchen: 'room' } });
    hass.states['select.a_prime_suction_level'] = st('normal', { options: ['light', 'normal', 'deep'] });
    await version(hass, '4.7.1');
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    await flush(10);
    tapRoom(el, 'Kitchen');
    el.clean.draft = { ...el.clean.draft, options: { ...el.clean.draft.options, suction: 'deep' } };
    await el.clean.start();
    expect(calls.map(c => c[0])).toEqual(['roomba_plus']);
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

// ── v3.2 clean dialog (R1–R3, X2, E1–E5) ────────────────────────────────────
describe('clean dialog in the card (v3.2)', () => {
  const recording = () => {
    const calls: [string, string, Record<string, unknown>][] = [];
    const hass = withRooms(twoRobots({
      callService: (async (d: string, s: string, data: Record<string, unknown>) => { calls.push([d, s, data]); }) as HomeAssistant['callService'],
    }));
    return { hass, calls };
  };
  const q = (el: Awaited<ReturnType<typeof mountCard>>, sel: string) => el.shadowRoot!.querySelector<HTMLElement>(sel);

  it('"Choose …" opens it modally; closing gives focus back to the button', async () => {
    const { hass } = recording();
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    q(el, '[data-action="open-clean"]')!.click();
    await flush();
    const dlg = q(el, 'dialog.rpc-clean-dialog') as HTMLDialogElement;
    expect(dlg).not.toBeNull();
    expect(dlg.open).toBe(true);
    expect(dlg.getAttribute('aria-labelledby')).toBe('rpc-clean-title');
    dlg.close();                                  // Esc does this
    dlg.dispatchEvent(new Event('close'));
    await flush();
    expect(q(el, 'dialog.rpc-clean-dialog')).toBeNull();
    expect(el.shadowRoot!.activeElement?.getAttribute('data-action')).toBe('open-clean');
  });

  it('map taps → bar with numbers → dialog prefilled → clean_room in tap order (E2, X2)', async () => {
    const { hass, calls } = recording();
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    tapRoom(el, 'Living');
    tapRoom(el, 'Kitchen');
    await flush();
    expect(el.clean.draft.picked).toEqual(['name:Living', 'name:Kitchen']);
    el.clean.open('rooms', null);
    await flush();
    const start = q(el, '[data-clean-start]')!;
    expect(start.textContent).toContain('Clean Living, Kitchen');
    start.click();
    await flush(20);
    expect(calls.find(c => c[1] === 'clean_room')?.[2]).toEqual(
      { entity_id: 'vacuum.a', room_name: ['Living', 'Kitchen'], ordered: true });
    expect(el.clean.isOpen).toBe(false);
    expect(el.clean.draft.picked).toEqual([]);
  });

  it('a second tap on a room takes it out; the rest move up', async () => {
    const { hass } = recording();
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    tapRoom(el, 'Hall'); tapRoom(el, 'Kitchen'); tapRoom(el, 'Hall');
    expect(el.clean.draft.picked).toEqual(['name:Kitchen']);
  });

  it('arrow keys on the order list move the focused room', async () => {
    const { hass } = recording();
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    tapRoom(el, 'Kitchen'); tapRoom(el, 'Hall');
    el.clean.open('rooms', null);
    await flush();
    const chip = q(el, '[data-clean-focus="name:Hall"]')!;
    chip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true }));
    expect(el.clean.draft.picked).toEqual(['name:Hall', 'name:Kitchen']);
    // negative control: other keys leave the order alone
    q(el, '[data-clean-focus="name:Hall"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, composed: true }));
    expect(el.clean.draft.picked).toEqual(['name:Hall', 'name:Kitchen']);
  });

  it('asks plan_clean for the selection (once, after a pause) and shows the answer', async () => {
    vi.useFakeTimers();
    const { hass } = recording();
    hass.services = { roomba_plus: { plan_clean: {} } };
    const ws = vi.fn(async (msg: Record<string, unknown>) => msg.type === 'call_service'
      ? { context: {}, response: { total_sec: 1500, end: null, rooms_without_estimate: [] } }
      : (entryWS() as (m: Record<string, unknown>) => Promise<unknown>)(msg));
    hass.callWS = ws as HomeAssistant['callWS'];
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.clean.open('rooms', null);
    tapRoom(el, 'Kitchen');
    await vi.advanceTimersByTimeAsync(200);          // still choosing
    tapRoom(el, 'Hall');
    await vi.advanceTimersByTimeAsync(500);
    const planCalls = ws.mock.calls.filter(c => c[0].type === 'call_service');
    expect(planCalls.length).toBe(1);
    expect(planCalls[0][0]).toMatchObject({ service: 'plan_clean', service_data: { entity_id: 'vacuum.a', room_name: ['Kitchen', 'Hall'] }, return_response: true });
    expect(q(el, '.rpc-clean-plan')?.textContent).toContain('25 min');
  });

  it('opened again later, the dialog asks for the finish time anew', async () => {
    vi.useFakeTimers();
    const { hass } = recording();
    hass.services = { roomba_plus: { plan_clean: {} } };
    let asked = 0;
    hass.callWS = (async (msg: Record<string, unknown>) => msg.type === 'call_service'
      ? { context: {}, response: { total_sec: 60 * ++asked * 10, end: null, rooms_without_estimate: [] } }
      : (entryWS() as (m: Record<string, unknown>) => Promise<unknown>)(msg)) as HomeAssistant['callWS'];
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.clean.open('rooms', null);
    tapRoom(el, 'Kitchen');
    await vi.advanceTimersByTimeAsync(500);
    expect(q(el, '.rpc-clean-plan')?.textContent).toContain('10 min');
    el.clean.close(false);
    await vi.advanceTimersByTimeAsync(5 * 3600e3);
    el.clean.open('rooms', null);
    await vi.advanceTimersByTimeAsync(10);
    expect(q(el, '.rpc-clean-plan')?.textContent ?? '').not.toContain('10 min');
    await vi.advanceTimersByTimeAsync(500);
    expect(asked).toBe(2);
    expect(q(el, '.rpc-clean-plan')?.textContent).toContain('20 min');
  });

  it('I34: "when the battery covers it" sends min_battery auto and starts no run in the header', async () => {
    vi.useFakeTimers();
    const { hass, calls } = recording();
    hass.services = { roomba_plus: { plan_clean: {} } };
    hass.states['vacuum.a'] = { ...hass.states['vacuum.a'], attributes: { ...hass.states['vacuum.a'].attributes, battery_level: 41, waiting_start: null } };
    const ws = vi.fn(async (msg: Record<string, unknown>) => msg.type === 'call_service'
      ? { context: {}, response: { total_sec: 1500, end: null, rooms_without_estimate: [], battery_needed: 62 } }
      : (entryWS() as (m: Record<string, unknown>) => Promise<unknown>)(msg));
    hass.callWS = ws as HomeAssistant['callWS'];
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.clean.open('rooms', null);
    tapRoom(el, 'Kitchen');
    await vi.advanceTimersByTimeAsync(500);
    expect(q(el, '.rpc-clean-foot')?.textContent).toContain('Needs about 62 % battery, now 41 %');
    q(el, '[data-clean-opt="waitBattery"][data-clean-val="true"]')!.click();
    expect(el.clean.draft.options.waitBattery).toBe(true);
    q(el, '[data-clean-start]')!.click();
    await vi.advanceTimersByTimeAsync(50);
    expect(calls.find(c => c[1] === 'clean_room')?.[2]).toEqual(
      { entity_id: 'vacuum.a', room_name: ['Kitchen'], ordered: true, min_battery: 'auto' });
    expect(el.clean.runs.has('vacuum.a')).toBe(false);
  });

  it('I34: one more room and Start before the new estimate: still waits for the battery', async () => {
    vi.useFakeTimers();
    const { hass, calls } = recording();
    hass.services = { roomba_plus: { plan_clean: {} } };
    hass.states['vacuum.a'] = { ...hass.states['vacuum.a'], attributes: { ...hass.states['vacuum.a'].attributes, battery_level: 41, waiting_start: null } };
    hass.callWS = (async (msg: Record<string, unknown>) => msg.type === 'call_service'
      ? { context: {}, response: { total_sec: 1500, end: null, rooms_without_estimate: [], battery_needed: 62 } }
      : (entryWS() as (m: Record<string, unknown>) => Promise<unknown>)(msg)) as HomeAssistant['callWS'];
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.clean.open('rooms', null);
    tapRoom(el, 'Kitchen');
    await vi.advanceTimersByTimeAsync(500);
    q(el, '[data-clean-opt="waitBattery"][data-clean-val="true"]')!.click();
    tapRoom(el, 'Hall');
    await vi.advanceTimersByTimeAsync(1);
    q(el, '[data-clean-start]')!.click();
    await vi.advanceTimersByTimeAsync(50);
    expect(calls.find(c => c[1] === 'clean_room')?.[2]).toMatchObject({ room_name: ['Kitchen', 'Hall'], min_battery: 'auto' });
  });

  it('a room tapped while the start is under way stays picked, and the dialog open', async () => {
    const { hass } = recording();
    const answer = deferred<unknown>();
    hass.callService = (() => answer.promise) as unknown as HomeAssistant['callService'];
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.clean.open('rooms', null);
    tapRoom(el, 'Kitchen');
    await flush();
    q(el, '[data-clean-start]')!.click();
    tapRoom(el, 'Hall');
    answer.resolve(undefined);
    await flush(30);
    expect(el.clean.draft.picked).toEqual(['name:Hall']);
    expect(el.clean.isOpen).toBe(true);
  });

  it('a slow answer to a favorite does not close a dialog opened since', async () => {
    const { hass } = recording();
    const answer = deferred<unknown>();
    hass.callService = (() => answer.promise) as unknown as HomeAssistant['callService'];
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.clean.open('favorites', null);
    const b = document.createElement('button');
    b.setAttribute('data-fav-id', '42');
    el.dispatchClick('fav-id', b);
    el.clean.close(false);
    el.clean.open('rooms', null);
    answer.resolve(undefined);
    await flush(30);
    expect(el.clean.isOpen).toBe(true);
  });

  it('without rooms to choose from, Choose … opens on the favorites', async () => {
    const { hass } = recording();
    hass.states['vacuum.a'].attributes.favorites = [{ id: 'f1', name: 'Downstairs' }];
    const el = await mountCard({ entity: 'vacuum.a', show_rooms: false, mode: 'companion' }, hass);
    q(el, '[data-action="open-clean"]')!.click();
    await flush();
    expect(el.clean.draft.tab).toBe('favorites');
    expect(q(el, 'dialog')!.textContent).toContain('Downstairs');
  });

  it('I34: Cancel start in the header goes out as roomba_plus.cancel_waiting_start', async () => {
    const { hass, calls } = recording();
    hass.states['vacuum.a'] = { ...hass.states['vacuum.a'], attributes: { ...hass.states['vacuum.a'].attributes,
      battery_level: 41, waiting_start: { waiting_for: 'battery', needed_battery: 62, rooms: ['Kitchen'], until: null } } };
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    q(el, '[data-action="cancel-waiting"]')!.click();
    await flush(20);
    expect(calls).toContainEqual(['roomba_plus', 'cancel_waiting_start', { entity_id: 'vacuum.a' }]);
    expect(calls.some(c => c[0] === 'vacuum')).toBe(false);
  });

  it('I34: an older Roomba+ (no waiting_start) neither offers nor sends it', async () => {
    vi.useFakeTimers();
    const { hass, calls } = recording();
    hass.services = { roomba_plus: { plan_clean: {} } };
    hass.states['vacuum.a'] = { ...hass.states['vacuum.a'], attributes: { ...hass.states['vacuum.a'].attributes, battery_level: 41 } };
    const ws = vi.fn(async (msg: Record<string, unknown>) => msg.type === 'call_service'
      ? { context: {}, response: { total_sec: 1500, end: null, rooms_without_estimate: [], battery_needed: 62 } }
      : (entryWS() as (m: Record<string, unknown>) => Promise<unknown>)(msg));
    hass.callWS = ws as HomeAssistant['callWS'];
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.clean.open('rooms', null);
    tapRoom(el, 'Kitchen');
    await vi.advanceTimersByTimeAsync(500);
    expect(q(el, '[data-clean-opt="waitBattery"]')).toBeNull();
    el.clean.draft = { ...el.clean.draft, options: { ...el.clean.draft.options, waitBattery: true } };
    q(el, '[data-clean-start]')!.click();
    await vi.advanceTimersByTimeAsync(50);
    expect(calls.find(c => c[1] === 'clean_room')?.[2]).not.toHaveProperty('min_battery');
    expect(el.clean.runs.has('vacuum.a')).toBe(true);
  });

  it('without plan_clean (integration < 4.6) nothing is asked and the start still works', async () => {
    const { hass } = recording();
    const ws = vi.fn(entryWS() as (m: Record<string, unknown>) => Promise<unknown>);
    hass.callWS = ws as HomeAssistant['callWS'];
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.clean.open('rooms', null);
    tapRoom(el, 'Kitchen');
    await new Promise(r => setTimeout(r, 450));
    expect(ws.mock.calls.some(c => c[0].type === 'call_service')).toBe(false);
    expect(q(el, '.rpc-clean-plan')).toBeNull();
  });

  it('a favourite starts at once and closes the dialog (E4)', async () => {
    const { hass, calls } = recording();
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.clean.open('favorites', null);
    const b = document.createElement('button');
    b.setAttribute('data-fav-id', '42');
    el.dispatchClick('fav-id', b);
    await flush(20);
    expect(calls.find(c => c[1] === 'run_favorite')).toBeDefined();
    expect(el.clean.isOpen).toBe(false);
  });

  it('taking over the overdue rooms fills the selection in their order (E3)', async () => {
    const { hass } = recording();
    hass.states['sensor.a_rooms_overdue'] = { ...st('2', { overdue_rooms: ['Living', 'Kitchen'], rooms: {} }), entity_id: 'sensor.a_rooms_overdue' };
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.clean.open('suggestions', null);
    const b = document.createElement('button');
    b.setAttribute('data-clean-take', 'overdue');
    el.dispatchClick('clean-take', b);
    expect(el.clean.draft.picked).toEqual(['name:Living', 'name:Kitchen']);
    expect(el.clean.draft.tab).toBe('rooms');
  });

  it('switching robots closes the dialog and empties the selection', async () => {
    const { hass } = recording();
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'] }, hass);
    tapRoom(el, 'Kitchen');
    el.clean.open('rooms', null);
    await el.switchRobot('vacuum.b');
    await flush();
    expect(el.clean.isOpen).toBe(false);
    expect(el.clean.draft.picked).toEqual([]);
  });
});

// ── v3.2 (R4): the started run stays visible until the robot is done ───────
describe('active run in the header (R4)', () => {
  const runLine = (el: Awaited<ReturnType<typeof mountCard>>) => el.shadowRoot!.querySelector('.rpc-run-line')?.textContent ?? '';
  const withState = (hass: HomeAssistant, state: string, changed: string): HomeAssistant => ({
    ...hass, states: { ...hass.states, 'vacuum.a': { ...hass.states['vacuum.a'], state, last_changed: changed } },
  });

  async function started() {
    const hass = withRooms(twoRobots({ callService: (async () => undefined) as HomeAssistant['callService'] }));
    hass.states['vacuum.a'] = { ...hass.states['vacuum.a'], last_changed: 't0' };
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    tapRoom(el, 'Hall'); tapRoom(el, 'Kitchen');
    await el.clean.start();
    await flush();
    return { el, hass };
  }

  it('shows the sent order at once, through cleaning, and ends when the robot is docked again', async () => {
    const { el, hass } = await started();
    expect(runLine(el)).toMatch(/Sent:\s*1\s*Hall\s*2\s*Kitchen/);
    el.hass = withState(hass, 'cleaning', 't1');
    await flush();
    expect(runLine(el)).toContain('Hall');
    el.hass = withState(hass, 'docked', 't2');
    await flush();
    expect(runLine(el)).toBe('');
  });

  it('a run the robot never started goes after the start grace', async () => {
    vi.useFakeTimers();
    const { el } = await started();
    expect(runLine(el)).toContain('Hall');
    await vi.advanceTimersByTimeAsync(3 * 60 * 1000 + 10);
    expect(runLine(el)).toBe('');
  });

  it('a refused start leaves no run behind', async () => {
    const hass = withRooms(twoRobots({ callService: (async () => { throw new Error('Robot is offline'); }) as HomeAssistant['callService'] }));
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    tapRoom(el, 'Hall');
    await el.clean.start();
    await flush();
    expect(runLine(el)).toBe('');
  });
});

describe('select menus (v3.2, U16)', () => {
  const withSelect = (callService: HomeAssistant['callService']) => {
    const hass = twoRobots({ callService });
    hass.states['select.a_carpet_boost_select'] = { ...st('Auto', { options: ['Auto', 'Eco', 'Performance'] }), entity_id: 'select.a_carpet_boost_select' };
    return hass;
  };
  const menu = () => {
    const sel = document.createElement('select');
    sel.setAttribute('data-select-entity', 'select.a_carpet_boost_select');
    sel.setAttribute('data-current', 'Auto');
    for (const o of ['Auto', 'Eco', 'Performance']) { const op = document.createElement('option'); op.value = o; op.textContent = o; sel.appendChild(op); }
    return sel;
  };

  it('choosing an option sends select_option with it', async () => {
    const calls: unknown[][] = [];
    const el = await mountCard({ entity: 'vacuum.a' }, withSelect((async (...a: unknown[]) => { calls.push(a); }) as HomeAssistant['callService']));
    const sel = menu();
    el.shadowRoot!.appendChild(sel);
    sel.value = 'Performance';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect(calls[0].slice(0, 3)).toEqual(['select', 'select_option', { entity_id: 'select.a_carpet_boost_select', option: 'Performance' }]);
  });

  it('a refusal puts the menu back on the robot\'s value', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, withSelect((async () => { throw new Error('Robot is offline'); }) as HomeAssistant['callService']));
    const sel = menu();
    el.shadowRoot!.appendChild(sel);
    sel.value = 'Eco';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await flush(20);
    expect(el.ops.error()?.message).toBe('Robot is offline');
    expect(sel.value).toBe('Auto');
  });
});

describe('map layers are kept per robot (v3.2, X9)', () => {
  it('a layer switched off stays off for that robot after a reload, not for the other', async () => {
    window.localStorage.clear();
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'] }, twoRobots());
    const b = document.createElement('button');
    b.setAttribute('data-map-layer', 'coverage');
    el.dispatchClick('map-layer', b);
    expect(el.hiddenMapLayers.has('coverage')).toBe(true);
    const again = await mountCard({ entities: ['vacuum.a', 'vacuum.b'] }, twoRobots());
    expect(again.hiddenMapLayers.has('coverage')).toBe(true);
    await again.switchRobot('vacuum.b');
    expect(again.hiddenMapLayers.has('coverage')).toBe(false);
  });
});

describe('map zoom (v3.6, L12)', () => {
  const SQUARE = [[0, 0], [4000, 0], [4000, 3000], [0, 3000]];
  function withMaps(): HomeAssistant {
    const hass = twoRobots();
    for (const r of ['a', 'b']) {
      const id = `image.${r}_rooms_map`;
      hass.states[id] = { ...st('idle', { entity_picture: `/${r}`, alignment_pending: false,
        calibration_points: [[0, 0], [600, 0], [600, 600]].map(([x, y]) => ({ vacuum: { x: x * 10, y: y * 10 }, map: { x, y: 600 - y } })),
        rooms: { Kitchen: { outline: SQUARE, name: 'Kitchen', x: 2000, y: 1500 } } }), entity_id: id };
    }
    return hass;
  }
  const btn = (el: CardEl, what: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-map-zoom="${what}"]`);
  const ctrlWheel = (el: CardEl) => el.shadowRoot!.querySelector('[data-map-frame]')!
    // happy-dom's WheelEvent has no ctrlKey and no place
    .dispatchEvent(Object.assign(new Event('wheel', { bubbles: true, cancelable: true }), { deltaMode: 0, deltaY: -40, ctrlKey: true, clientX: 0, clientY: 0 }));
  const content = (el: CardEl) => el.shadowRoot!.querySelector('.rpc-map-content')!.getAttribute('style')!;

  it('the buttons zoom, the excerpt is kept for that robot, "whole map" hands the focus to "+"', async () => {
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'], default_tab: 'map' }, withMaps());
    btn(el, 'in')!.click(); await flush();
    btn(el, 'in')!.click(); await flush();
    expect(content(el)).toContain('width:225.000%');
    const again = await mountCard({ entities: ['vacuum.a', 'vacuum.b'], default_tab: 'map' }, withMaps());
    expect(content(again)).toContain('width:225.000%');
    await again.switchRobot('vacuum.b'); await flush();
    expect(content(again)).toContain('width:100.000%');
    await again.switchRobot('vacuum.a'); await flush();
    btn(again, 'reset')!.click(); await flush();
    expect(content(again)).toContain('width:100.000%');
    expect(btn(again, 'reset')).toBeNull();
    expect(again.shadowRoot!.activeElement).toBe(btn(again, 'in'));
  });

  it('the arrow keys move a zoomed map and leave a whole one to the page', async () => {
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'map' }, withMaps());
    const press = (mod: KeyboardEventInit = {}) => {
      const e = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true, ...mod });
      btn(el, 'in')!.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(press()).toBe(false);
    btn(el, 'in')!.click(); await flush();
    const before = content(el);
    // Alt + → is the browser's.
    for (const mod of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) expect(press(mod)).toBe(false);
    expect(press()).toBe(true);
    await flush();
    expect(content(el)).not.toBe(before);
  });

  it('a render still due when the card is removed leaves no listeners behind', async () => {
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'map' }, withMaps());
    expect(el.zoomFrames.size).toBe(1);
    el.requestUpdate();
    el.remove();
    await flush();
    expect(el.zoomFrames.size).toBe(0);
  });

  it('a card taken off the page and put back still zooms', async () => {
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'map' }, withMaps());
    expect(el.zoomFrames.size).toBe(1);
    el.remove();
    expect(el.zoomFrames.size).toBe(0);
    document.body.appendChild(el); await flush();
    expect(el.zoomFrames.size).toBe(1);
    ctrlWheel(el);
    expect(content(el)).not.toContain('width:100.000%');
  });

  it('a gesture cut short is kept: the card removed, or another robot shown, before it ended', async () => {
    const config = { entities: ['vacuum.a', 'vacuum.b'], default_tab: 'map' as const };
    const el = await mountCard(config, withMaps());
    ctrlWheel(el);
    const width = (c: CardEl) => parseFloat(/width:([\d.]+)/.exec(content(c))![1]);
    const a = width(el);
    await el.switchRobot('vacuum.b'); await flush();
    ctrlWheel(el); ctrlWheel(el);
    const b = width(el);
    expect(b).toBeGreaterThan(a + 10);
    el.remove();
    const again = await mountCard(config, withMaps());
    expect(width(again)).toBeCloseTo(a, 1);
    await again.switchRobot('vacuum.b'); await flush();
    expect(width(again)).toBeCloseTo(b, 1);
  });
});

describe('secondary text that reads (3.2.1)', () => {
  it('a theme with too light secondary text gets a readable one inside the card, the host keeps the theme', async () => {
    const hass = twoRobots();
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    // The theme, as Home Assistant hands it down to the card.
    el.style.setProperty('--card-background-color', '#ffffff');
    el.style.setProperty('--primary-text-color', '#565a5f');
    el.style.setProperty('--secondary-text-color', '#bdbfc3');
    el.hass = { ...hass, states: { ...hass.states } };
    await flush(20);
    const mount = el.shadowRoot!.querySelector('.rpc-mount') as HTMLElement;
    expect(mount.style.getPropertyValue('--secondary-text-color')).not.toBe('');
    expect(el.style.getPropertyValue('--secondary-text-color')).toBe('#bdbfc3');
  });
});

describe('Care counts in the header (3.3, M1)', () => {
  it('the ⚠ chip shows how many maintenance entries are to do', async () => {
    const { ITEMS } = await import('./fixtures/maintenance');
    // The card reads "put off" against the real clock: keep it put off.
    const items = ITEMS.map(i => i.id === 'clean.filter' ? { ...i, snoozed_until: '2100-01-01T00:00:00Z' } : i);
    const hass = makeHass({
      'vacuum.a': st('docked', { friendly_name: 'A' }),
      'sensor.a_maintenance_status': st('overdue', { items }),
    });
    hass.callWS = entryWS() as HomeAssistant['callWS'];
    const el = await mountCard({ entity: 'vacuum.a', show_history: false }, hass);
    await flush(10);
    const chip = el.shadowRoot!.querySelector('[data-attention]');
    // filter overdue, wheels due, brushes check — the put-off filter clean is not counted.
    expect(chip?.textContent).toMatch(/\b3\b/);
  });

  // Review of b1.
  const binCheck = { id: 'check.bin', action: 'check', part: 'bin', level: 'overdue', used: null, remaining: null, unit: null,
    due: null, interval: null, interval_unit: null, last_done: null, wear_rate: null, part_id: null, guide_url: null,
    help_url: null, done: 'local', snoozed_until: null, error: null, reason: 'bin_full' };
  it('F3: a full bin is counted once — the note and the integration\'s "Check bin" are the same thing', async () => {
    const hass = makeHass({
      'vacuum.a': st('docked', { friendly_name: 'A' }),
      'binary_sensor.a_bin_full': st('on'),
      'sensor.a_maintenance_status': st('overdue', { items: [binCheck] }),
    });
    hass.callWS = entryWS() as HomeAssistant['callWS'];
    const el = await mountCard({ entity: 'vacuum.a', show_history: false }, hass);
    await flush(10);
    expect(el.shadowRoot!.querySelector('[data-attention]')?.textContent).toMatch(/\b1\b/);
  });
  it('F7: with show_alerts: false the obstacle note is neither shown nor counted', async () => {
    const hass = makeHass({
      'vacuum.a': st('docked', { friendly_name: 'A' }),
      'sensor.a_obstacle_review': st('ready_for_review'),
      'sensor.a_maintenance_status': st('ok', { items: [] }),
    });
    hass.callWS = entryWS() as HomeAssistant['callWS'];
    const el = await mountCard({ entity: 'vacuum.a', show_history: false, show_alerts: false, default_tab: 'health' }, hass);
    await flush(10);
    expect(el.shadowRoot!.querySelector('[data-attention]')).toBeNull();
    expect(el.shadowRoot!.innerHTML).not.toContain('rpc-care-note');
  });
  const three = { 'binary_sensor.a_bin_full': st('on'), 'sensor.a_nav_quality': st('40'), 'sensor.a_consecutive_clean_skips': st('3') };
  const care = async (states: Parameters<typeof makeHass>[0], config = {}) => {
    const hass = makeHass({ 'vacuum.a': st('docked', { friendly_name: 'A' }), ...states });
    hass.callWS = entryWS() as HomeAssistant['callWS'];
    const el = await mountCard({ entity: 'vacuum.a', show_history: false, default_tab: 'health', ...config }, hass);
    await flush(10);
    const all = (s: string) => [...el.shadowRoot!.querySelectorAll(s)];
    return {
      chip: Number(/\d+/.exec(all('[data-attention]')[0]?.textContent ?? '0')![0]),
      notes: all('.rpc-alert-text').map(e => e.textContent!.trim()),
      dots: ['health', 'history'].filter(id => /notes/i.test(all(`[data-tab="${id}"]`)[0]?.getAttribute('aria-label') ?? '')),
      panel: all('#rpc-tab-panel')[0]?.textContent?.trim() ?? '',
    };
  };
  it('the ⚠ counts the notes Care shows, all of them, also beside an error', async () => {
    const calm = await care(three);
    expect([calm.chip, calm.notes.length]).toEqual([3, 3]);
    const err = await care({ ...three, 'vacuum.a': st('error', { friendly_name: 'A', error_code: 2 }), 'binary_sensor.a_error': st('on') });
    expect([err.chip, err.notes.length]).toEqual([4, 4]);
    expect(err.notes[0]).toMatch(/error/i);
    expect((await care({ 'sensor.a_wifi_health': st('80', { weakest_bucket_observed: 1 }) }))).toMatchObject({ chip: 1, notes: [expect.stringMatching(/Wi-Fi/)] });
  });
  it('an error To do lists as a check too counts once', async () => {
    const r = await care({ 'vacuum.a': st('error', { friendly_name: 'A', error_code: 2 }), 'binary_sensor.a_error': st('on'),
      'sensor.a_maintenance_status': st('overdue', { items: [{ ...binCheck, id: 'check.main_brush', part: 'main_brush', error: 2, reason: null }] }) });
    expect([r.chip, r.notes.length]).toEqual([1, 1]);
  });
  it('what the options hide is not counted and has no dot', async () => {
    const wifi = { 'sensor.a_wifi_health': st('80', { weakest_bucket_observed: 1 }) };
    expect(await care({ ...three, ...wifi }, { show_alerts: false })).toMatchObject({ chip: 0, notes: [], dots: [] });
    const { ITEMS } = await import('./fixtures/maintenance');
    expect(await care({ 'sensor.a_maintenance_status': st('overdue', { items: ITEMS }), 'sensor.a_robot_health_score': st('30') },
      { show_health: false })).toMatchObject({ chip: 0, dots: [], panel: '' });
    expect(await care({ ...three, 'sensor.a_maintenance_status': st('overdue', { items: ITEMS }) }, { show_health: false }))
      .toMatchObject({ chip: 3, notes: [expect.anything(), expect.anything(), expect.anything()] });
  });
  it('F10: "Later" opens its two choices, a choice sends and closes them', async () => {
    const { ITEMS } = await import('./fixtures/maintenance');
    const hass = makeHass({
      'vacuum.a': st('docked', { friendly_name: 'A' }),
      'sensor.a_maintenance_status': st('overdue', { items: ITEMS }),
    });
    hass.callWS = entryWS() as HomeAssistant['callWS'];
    const sent = vi.fn().mockResolvedValue(undefined);
    hass.callService = sent as unknown as HomeAssistant['callService'];
    const el = await mountCard({ entity: 'vacuum.a', show_history: false, default_tab: 'health' }, hass);
    const later = el.shadowRoot!.querySelector<HTMLElement>('[data-maint-later="replace.filter"]')!;
    el.dispatchClick('maint-later', later);
    await flush();
    const pick = el.shadowRoot!.querySelector<HTMLElement>('[data-maint-snooze="replace.filter"][data-days="7"]')!;
    expect(pick).not.toBeNull();
    el.dispatchClick('maint-snooze', pick);
    await flush();
    expect(sent).toHaveBeenCalledWith('roomba_plus', 'maintenance_snooze', { entity_id: 'vacuum.a', item: 'replace.filter', days: 7 }, undefined, false);
    expect(el.shadowRoot!.querySelector('[data-maint-snooze]')).toBeNull();
  });
});

// ── v3.3 (M7): diagnostics ask for the REST API version ──────────────────
describe('diagnostics — REST API version (M7)', () => {
  it('opening them asks for one day of summary when no answer came yet, and shows the version', async () => {
    const { _resetApiVersionSeen, API_VERSION_HEADER } = await import('../src/mission-api');
    const hass = twoRobots();
    hass.callWS = entryWS() as HomeAssistant['callWS'];
    hass.fetchWithAuth = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers({ [API_VERSION_HEADER]: '2' }), json: async () => [] }) as unknown as HomeAssistant['fetchWithAuth'];
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'settings' }, hass);
    await flush();
    (hass.fetchWithAuth as ReturnType<typeof vi.fn>).mockClear();
    _resetApiVersionSeen();          // as on a page where nothing was loaded yet
    el.dispatchClick('diag-toggle', document.createElement('button'));
    await flush();
    expect(hass.fetchWithAuth).toHaveBeenCalledWith(expect.stringContaining('format=summary&days=1'));
    expect(el.shadowRoot!.innerHTML).toContain('REST API 2');
  });
});

// ── v3.3: the card takes Bubble Card's or Mushroom's look ───────────────
describe('look', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  it('the option sets data-look on the card', async () => {
    const el = await mountCard({ entity: 'vacuum.a', look: 'mushroom' }, twoRobots());
    expect(el.getAttribute('data-look')).toBe('mushroom');
  });
  it('auto goes by the theme: Bubble Card variables give the Bubble look', async () => {
    // happy-dom does not inherit custom properties into getComputedStyle; the
    // real browser case is in tests/e2e (look per theme).
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((elt: Element) => {
      const cs = real(elt);
      if (elt.localName !== 'roomba-plus-card') return cs;
      return new Proxy(cs, { get: (o, k) => k === 'getPropertyValue'
        ? (n: string) => (n === '--bubble-icon-background-color' ? 'rgba(0, 0, 0, 0.08)' : o.getPropertyValue(n))
        : Reflect.get(o, k) }) as CSSStyleDeclaration;
    });
    const el = await mountCard({ entity: 'vacuum.a' }, twoRobots());
    expect(el.getAttribute('data-look')).toBe('bubble');
  });
  /** getComputedStyle that reports Bubble Card variables once `on()` is true. */
  function bubbleThemeWhen(on: () => boolean): void {
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((elt: Element) => {
      const cs = real(elt);
      if (elt.localName !== 'roomba-plus-card' || !on()) return cs;
      return new Proxy(cs, { get: (o, k) => k === 'getPropertyValue'
        ? (n: string) => (n === '--bubble-icon-background-color' ? 'rgba(0, 0, 0, 0.08)' : o.getPropertyValue(n))
        : Reflect.get(o, k) }) as CSSStyleDeclaration;
    });
  }
  it('a theme switch in Home Assistant (new hass.themes) re-renders and the look follows', async () => {
    let bubble = false;
    bubbleThemeWhen(() => bubble);
    const hass = twoRobots();
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    expect(el.getAttribute('data-look')).toBe('ha');
    bubble = true;
    el.hass = { ...hass, themes: { theme: 'Casa5HeyneV2' } } as HomeAssistant;
    await flush();
    expect(el.getAttribute('data-look')).toBe('bubble');
  });
  it('a theme applied to the page later (variables on <html>) is picked up too', async () => {
    let bubble = false;
    bubbleThemeWhen(() => bubble);
    const el = await mountCard({ entity: 'vacuum.a' }, twoRobots());
    bubble = true;
    document.documentElement.style.setProperty('--bubble-icon-background-color', 'rgba(0, 0, 0, 0.08)');
    await new Promise(r => setTimeout(r, 0));
    await flush();
    document.documentElement.style.removeProperty('--bubble-icon-background-color');
    expect(el.getAttribute('data-look')).toBe('bubble');
  });
  it('without such a theme the card keeps Home Assistant\'s look', async () => {
    const el = await mountCard({ entity: 'vacuum.a' }, twoRobots());
    expect(el.getAttribute('data-look')).toBe('ha');
  });
});

describe('diagnostics — REST API version without a history client (M7)', () => {
  it('asks for it with show_history: false too', async () => {
    const { _resetApiVersionSeen } = await import('../src/mission-api');
    const hass = twoRobots();
    hass.callWS = entryWS() as HomeAssistant['callWS'];
    hass.fetchWithAuth = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers({ 'X-Roomba-Plus-Api-Version': '2' }), json: async () => [] }) as unknown as HomeAssistant['fetchWithAuth'];
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'settings', show_history: false }, hass);
    _resetApiVersionSeen();
    el.dispatchClick('diag-toggle', document.createElement('button'));
    await flush();
    expect(hass.fetchWithAuth).toHaveBeenCalledWith(expect.stringContaining('format=summary&days=1'));
    expect(el.shadowRoot!.innerHTML).toContain('REST API 2');
  });
});

// ── Integration 4.8.0b2: a check can be put off ──────────────────────────
describe('Later for a check, by integration version', () => {
  const check = { id: 'check.brushes', action: 'check', part: 'brushes', level: 'due', used: null, remaining: null, unit: null,
    due: null, interval: null, interval_unit: null, last_done: null, wear_rate: null, part_id: null, guide_url: null,
    help_url: null, done: 'local', snoozed_until: null, error: 2, reason: null };
  const mount = async (version: string) => {
    const { _resetIntegrationVersionCache } = await import('../src/version-check');
    _resetIntegrationVersionCache();
    const hass = makeHass({
      'vacuum.a': st('docked', { friendly_name: 'A' }),
      'sensor.a_maintenance_status': st('due', { items: [check] }),
    });
    hass.callWS = entryWS({ 'manifest/get': { version } }) as HomeAssistant['callWS'];
    const el = await mountCard({ entity: 'vacuum.a', show_history: false, default_tab: 'health' }, hass);
    await flush(10);
    return el;
  };
  it('4.8.0b1: no Later (the integration could not put a check off)', async () => {
    expect((await mount('4.8.0b1')).shadowRoot!.querySelector('[data-maint-later="check.brushes"]')).toBeNull();
  });
  it('4.8.0b2: Later', async () => {
    expect((await mount('4.8.0b2')).shadowRoot!.querySelector('[data-maint-later="check.brushes"]')).not.toBeNull();
  });
});

// v3.4: the Plan tab loads the plans while it shows and again after a change.
describe('Plan tab (v3.4)', () => {
  function primeRobot(fetches: string[], schedules: (url: string) => Response) {
    const hass = makeHass({
      'vacuum.a': st('docked', { friendly_name: 'A' }),
      'calendar.a_schedule': st('off'),
      'switch.a_schedule_01abc': st('on', { friendly_name: 'A Schedule – Kitchen Mon 09:00' }),
    });
    hass.callWS = entryWS() as HomeAssistant['callWS'];
    hass.callService = vi.fn().mockResolvedValue(undefined) as HomeAssistant['callService'];
    hass.fetchWithAuth = (async (url: string) => {
      fetches.push(url);
      if (url.includes('/schedules')) return schedules(url);
      if (url.startsWith('/api/calendars/')) return jsonResponse([
        { uid: '01ABC', start: { dateTime: '2026-12-07T09:00:00Z' } },
      ]);
      return jsonResponse([]);
    }) as HomeAssistant['fetchWithAuth'];
    return hass;
  }

  it('before Roomba+ 4.9 (no /schedules) the plans come from the calendar, the switch turns one off', async () => {
    const fetches: string[] = [];
    const hass = primeRobot(fetches, () => jsonResponse(null, 404));
    const sent = hass.callService;
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'plan' }, hass);
    await flush(40);
    expect(fetches.some(u => u.startsWith('/api/calendars/calendar.a_schedule?'))).toBe(true);
    expect(el.plans.set?.source).toBe('calendar');
    expect(el.plans.set?.plans[0]).toMatchObject({ id: '01ABC', switchId: 'switch.a_schedule_01abc', enabled: true });
    const html = el.shadowRoot!.innerHTML;
    expect(html).toContain('data-switch-entity="switch.a_schedule_01abc"');
    expect(html).toContain('>Kitchen Mon<');
    const b = document.createElement('button');
    b.setAttribute('data-switch-entity', 'switch.a_schedule_01abc');
    el.dispatchClick('switch-entity', b);
    await flush();
    expect(sent).toHaveBeenCalledWith('switch', 'turn_off', { entity_id: 'switch.a_schedule_01abc' }, undefined, false);
  });

  it('with Roomba+ 4.9 the plans come from /schedules; a switched plan loads them again', async () => {
    const fetches: string[] = [];
    const hass = primeRobot(fetches, () => jsonResponse({ format: 'prime', schedules: [
      { id: '01ABC', enabled: true, days: ['mon'], time: '09:00', rooms: [{ id: '1', name: 'Kitchen' }], switch: 'switch.a_schedule_01abc' },
    ] }));
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'plan' }, hass);
    await flush(40);
    expect(el.plans.set?.source).toBe('integration');
    expect(fetches.filter(u => u.includes('/schedules'))).toHaveLength(1);
    expect(fetches.some(u => u.startsWith('/api/calendars/'))).toBe(false);
    el.hass = { ...hass, states: { ...hass.states, 'switch.a_schedule_01abc': { ...st('off'), last_updated: 'later' } } } as HomeAssistant;
    await flush(40);
    expect(fetches.filter(u => u.includes('/schedules'))).toHaveLength(2);
  });

  it('a failed load offers to try again, and trying again loads', async () => {
    const fetches: string[] = [];
    let fail = true;
    const hass = primeRobot(fetches, () => fail ? jsonResponse(null, 500) : jsonResponse({ schedules: [] }));
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'plan' }, hass);
    await flush(40);
    expect(el.plans.error).toBe(true);
    expect(el.shadowRoot!.innerHTML).toContain('data-plan-retry');
    fail = false;
    const b = document.createElement('button');
    b.setAttribute('data-plan-retry', '1');
    el.dispatchClick('plan-retry', b);
    await flush(40);
    expect(el.plans.error).toBe(false);
    expect(el.plans.set?.source).toBe('integration');
  });

  // b3 (Z4, Z6): change a plan in the card.
  describe('b3: changing plans', () => {
    const LIM = { one_per_day: true, enabled: false, rooms: false, frequency: ['weekly'], name: false, pad_wetness: false };
    const legacyAnswer = () => ({ format: 'classic_legacy', can_create: true, limits: LIM, schedules: [
      { id: 'mon', enabled: true, days: ['mon'], time: '08:30', rooms: [] },
      { id: 'wed', enabled: true, days: ['wed'], time: '08:30', rooms: [] },
      { id: 'sat', enabled: true, days: ['sat'], time: '10:00', rooms: [] },
    ] });
    function classic(calls: Record<string, unknown>[], answer: (msg: Record<string, unknown>) => unknown) {
      const fetches: string[] = [];
      const hass = makeHass({ 'vacuum.c': st('docked', { friendly_name: 'C' }), 'calendar.c_schedule': st('off'), 'switch.c_schedule_hold': st('off') });
      const ws = entryWS();
      hass.callWS = (async (msg: Record<string, unknown>) => {
        if (msg.type === 'call_service') { calls.push(msg); return answer(msg); }
        return ws(msg as { type: string });
      }) as HomeAssistant['callWS'];
      hass.callService = vi.fn().mockResolvedValue(undefined) as HomeAssistant['callService'];
      hass.fetchWithAuth = (async (url: string) => {
        fetches.push(url);
        return url.includes('/schedules') ? jsonResponse(legacyAnswer()) : jsonResponse([]);
      }) as HomeAssistant['fetchWithAuth'];
      return { hass, fetches };
    }
    const click = (el: CardEl, key: string, attr: string, value = '') => {
      const b = document.createElement('button');
      b.setAttribute(attr, value);
      el.dispatchClick(key as never, b);
    };

    it('a row opens its editor; a day taken from another plan is sent with replace_day and read back', async () => {
      const calls: Record<string, unknown>[] = [];
      const { hass, fetches } = classic(calls, () => ({ response: { id: 'mon', confirmed: true, time: '08:30', days: ['mon'], ids: ['sat'] } }));
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      await flush();
      expect(el.shadowRoot!.querySelector('[data-plan-time]')).not.toBeNull();
      click(el, 'plan-day', 'data-plan-day', 'sat');
      await flush();
      expect(el.shadowRoot!.querySelector('.rpc-plan-warn')?.textContent).toContain('Sat 10:00');
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(calls).toEqual([{ type: 'call_service', domain: 'roomba_plus', service: 'create_schedule', return_response: true,
        service_data: { entity_id: 'vacuum.c', days: ['sat'], time: '08:30:00', replace_day: true } }]);
      expect(fetches.filter(u => u.includes('/schedules'))).toHaveLength(2);     // read again
      expect(el.plans.draft).toBeNull();
      expect(el.shadowRoot!.querySelector('.rpc-plan-result')?.textContent).toBe('Saved.');
    });

    it('the time from the editor\'s field; what the robot stored instead is said', async () => {
      const calls: Record<string, unknown>[] = [];
      const { hass } = classic(calls, () => ({ response: { id: 'mon', confirmed: true, time: '09:30', days: ['mon'], ids: ['mon', 'wed'] } }));
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      await flush();
      const input = el.shadowRoot!.querySelector('[data-plan-time]') as HTMLInputElement;
      input.value = '09:00';
      input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect((calls[0].service_data as Record<string, unknown>)).toEqual({ entity_id: 'vacuum.c', days: ['mon', 'wed'], time: '09:00:00', replace_day: true });
      expect(el.shadowRoot!.querySelector('.rpc-plan-result')?.textContent).toBe('The robot saved: 9:30 AM · Mon, Wed');
    });

    it('a refusal stays in the editor, in the integration\'s words, not under the header', async () => {
      const calls: Record<string, unknown>[] = [];
      const { hass } = classic(calls, () => { throw { message: 'Day taken', translation_domain: 'roomba_plus', translation_key: 'schedule_day_taken' }; });
      hass.loadBackendTranslation = (async () => (id: string) => id.endsWith('schedule_day_taken.message') ? 'Der Tag gehört einem anderen Plan.' : id) as never;
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      click(el, 'plan-day', 'data-plan-day', 'tue');
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(el.plans.draft).not.toBeNull();
      expect(el.shadowRoot!.querySelector('.rpc-plan-editor [role="alert"]')?.textContent).toBe('Der Tag gehört einem anderen Plan.');
      expect(el.shadowRoot!.querySelector('.rpc-header .rpc-send-error')).toBeNull();
    });

    it('an open plan that is gone when the plans are read again (changed in the app) closes', async () => {
      const calls: Record<string, unknown>[] = [];
      const { hass } = classic(calls, () => ({ response: {} }));
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      await flush();
      expect(el.plans.draft?.key).toBe('mon,wed');
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules')
        ? jsonResponse({ ...legacyAnswer(), schedules: legacyAnswer().schedules.filter(p => p.id !== 'wed') })
        : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      el.hass = { ...hass, states: { ...hass.states, 'calendar.c_schedule': { ...st('off'), last_updated: 'later' } } } as HomeAssistant;
      await flush(40);
      expect(el.plans.draft).toBeNull();
      expect(el.shadowRoot!.querySelector('.rpc-plan-editor')).toBeNull();
    });

    it('review #4: opening a plan puts focus in its time field; Esc closes it and focus returns to the row', async () => {
      const calls: Record<string, unknown>[] = [];
      const { hass } = classic(calls, () => ({ response: {} }));
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      await flush();
      const time = el.shadowRoot!.querySelector('[data-plan-time]') as HTMLElement;
      expect(el.shadowRoot!.activeElement).toBe(time);
      time.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
      await flush();
      expect(el.plans.draft).toBeNull();
      expect(el.shadowRoot!.activeElement?.getAttribute('data-plan-edit')).toBe('mon,wed');
    });

    it('review #5: a create that went through and a delete that did not — the refusal stays visible above the plans', async () => {
      const calls: Record<string, unknown>[] = [];
      const { hass } = classic(calls, msg => {
        if (msg.service === 'delete_schedule') throw { message: 'This schedule no longer exists' };
        return { response: { confirmed: true, time: '09:00', ids: ['mon'] } };
      });
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      // 09:00 on Monday only: a create for Monday, a delete for Wednesday.
      el.plans.draft = { ...el.plans.draft, time: '09:00', days: ['mon'] };
      // After the create the robot reports Monday at 09:00: the row "mon,wed" is gone.
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules')
        ? jsonResponse({ ...legacyAnswer(), schedules: [{ id: 'mon', enabled: true, days: ['mon'], time: '09:00', rooms: [] },
            { id: 'wed', enabled: true, days: ['wed'], time: '08:30', rooms: [] }, legacyAnswer().schedules[2]] })
        : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(calls.map(c => c.service)).toEqual(['create_schedule', 'delete_schedule']);
      expect(el.plans.draft).toBeNull();
      expect(el.shadowRoot!.querySelector('.rpc-plan-result[role="alert"]')?.textContent).toBe('This schedule no longer exists');
    });

    it('Prime: a new plan says what it cleans; not confirmed yet is said', async () => {
      const calls: Record<string, unknown>[] = [];
      let answer: unknown = { id: '01NEW', confirmed: true, time: '07:00', days: ['tue'], rooms: [{ id: 'map1/12', name: 'Kitchen', kind: 'room' }], ids: ['01NEW'] };
      const hass = makeHass({ 'vacuum.p': st('docked', { friendly_name: 'P' }), 'switch.p_schedule_01a': st('on') });
      const ws = entryWS();
      hass.callWS = (async (msg: Record<string, unknown>) => msg.type === 'call_service' ? (calls.push(msg), { response: answer }) : ws(msg as { type: string })) as HomeAssistant['callWS'];
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules') ? jsonResponse({ format: 'prime', can_create: true,
        limits: { one_per_day: false, rooms: true, frequency: ['weekly'], name: true, pad_wetness: true, enabled: true },
        schedules: [{ id: '01A', enabled: true, days: ['mon'], time: '09:00', rooms: [{ id: 'map1/12', name: 'Kitchen' }], switch: 'switch.p_schedule_01a' }] })
        : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      const el = await mountCard({ entity: 'vacuum.p', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-new', 'data-plan-new');
      await flush();
      expect(el.shadowRoot!.querySelector('.rpc-plan-editor')?.textContent).toContain('cleans what one of your plans cleans');
      click(el, 'plan-day', 'data-plan-day', 'tue');
      el.plans.draft = { ...el.plans.draft, time: '07:00' };
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(calls[0]).toMatchObject({ service: 'create_schedule', service_data: { entity_id: 'vacuum.p', days: ['tue'], time: '07:00:00', replace_day: false } });
      expect(el.shadowRoot!.querySelector('.rpc-plan-result')?.textContent).toBe('Saved — cleans Kitchen.');
      // The cloud did not answer the read-back.
      answer = { id: null, confirmed: false, ids: [], household_schedule_id: 'h1' };
      click(el, 'plan-new', 'data-plan-new');
      click(el, 'plan-day', 'data-plan-day', 'wed');
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(el.shadowRoot!.querySelector('.rpc-plan-result')?.textContent).toContain('The robot has not confirmed it yet');
    });

    it('review 2 #7: a new plan with rooms the integration has no names for says how many, never their ids', async () => {
      const calls: Record<string, unknown>[] = [];
      const hass = makeHass({ 'vacuum.p': st('docked', { friendly_name: 'P' }), 'calendar.p_schedule': st('off') });
      const ws = entryWS();
      hass.callWS = (async (msg: Record<string, unknown>) => msg.type === 'call_service'
        ? (calls.push(msg), { response: { id: '01NEW', confirmed: true, time: '09:00', days: ['tue'], ids: ['01NEW'],
            rooms: [{ id: 'map1/12', name: null, kind: 'room' }, { id: 'map1/zid_3', name: 'Rug', kind: 'zone' }] } })
        : ws(msg as { type: string })) as HomeAssistant['callWS'];
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules') ? jsonResponse({ format: 'prime', can_create: true,
        limits: { one_per_day: false, rooms: true, frequency: ['weekly'], name: true, pad_wetness: true, enabled: true },
        schedules: [{ id: '01A', enabled: true, days: ['mon'], time: '09:00', rooms: [], robot: 'own' }] }) : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      const el = await mountCard({ entity: 'vacuum.p', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-new', 'data-plan-new');
      click(el, 'plan-day', 'data-plan-day', 'tue');
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(el.shadowRoot!.querySelector('.rpc-plan-result')?.textContent).toBe('Saved — cleans 2 rooms.');
    });

    it('b4 (Z5): a Prime plan — a room added by name, how often, a new name — in one update', async () => {
      const calls: Record<string, unknown>[] = [];
      const hass = makeHass({ 'vacuum.p': st('docked', { friendly_name: 'P' }), 'calendar.p_schedule': st('off'),
        'select.p_prime_zone_select': st('Kitchen', { options: ['Kitchen', 'Hall'], segment_type: { Kitchen: 'room', Hall: 'room' } }),
        'select.p_prime_map': st('follow_robot', { options: ['follow_robot', 'Home'] }) });
      const ws = entryWS();
      hass.callWS = (async (msg: Record<string, unknown>) => msg.type === 'call_service'
        ? (calls.push(msg), { response: { id: '01A', confirmed: true, time: '09:00', days: ['mon'], ids: ['01A'],
          rooms: [{ id: 'map1/2', name: 'Hall', kind: 'room' }, { id: 'map1/1', name: 'Kitchen', kind: 'room' }] } }) : ws(msg as { type: string })) as HomeAssistant['callWS'];
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules') ? jsonResponse({ format: 'prime', can_create: true,
        limits: { one_per_day: false, rooms: true, frequency: ['weekly', 'bi_weekly', 'monthly', 'once'], name: true, pad_wetness: true, enabled: true },
        schedules: [{ id: '01A', enabled: true, name: 'Morning', days: ['mon'], time: '09:00', frequency: 'weekly',
          rooms: [{ id: 'map1/1', name: 'Kitchen', kind: 'room' }], robot: 'own', robot_entity: null }] }) : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      const el = await mountCard({ entity: 'vacuum.p', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', '01A');
      await flush();
      // One map: the robot's rooms are the plan's floor.
      expect(el.shadowRoot!.querySelector('[data-plan-room="Hall"]')).not.toBeNull();
      click(el, 'plan-room', 'data-plan-room', 'Hall');
      click(el, 'plan-freq', 'data-plan-freq', 'bi_weekly');
      // Kitchen out and back in, by its own button: it is sent by its id
      // again, not its name.
      await flush();
      const kitchen = () => el.shadowRoot!.querySelector('[data-plan-room="Kitchen"]') as HTMLButtonElement;
      expect(kitchen().dataset.planRoomId).toBe('map1/1');
      el.dispatchClick('plan-room' as never, kitchen());
      await flush();
      expect(kitchen().getAttribute('aria-pressed')).toBe('false');
      el.dispatchClick('plan-room' as never, kitchen());
      await flush();
      // Review b4 #8: typed and saved at once, without leaving the field.
      const name = el.shadowRoot!.querySelector('[data-plan-name]') as HTMLInputElement;
      name.value = 'Kitchen and hall';
      name.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ service: 'update_schedule', service_data: {
        entity_id: 'vacuum.p', schedule_id: '01A', rooms: ['Hall', 'map1/1'], frequency: 'bi_weekly', name: 'Kitchen and hall' } });
      // Review b4-2 S5: what Roomba+ made of the rooms is said.
      expect(el.shadowRoot!.textContent).toContain('Saved — cleans Hall, Kitchen.');
    });

    it('I33: with ids, a room of the plan\'s floor is added with two maps — by its id, never its name', async () => {
      const calls: Record<string, unknown>[] = [];
      const names = ['Hall (Ground)', 'Hall (Upstairs)', 'Kitchen'];
      const hass = makeHass({ 'vacuum.p': st('docked', { friendly_name: 'P' }), 'calendar.p_schedule': st('off'),
        'select.p_prime_zone_select': st('Kitchen', { options: names, segment_type: Object.fromEntries(names.map(x => [x, 'room'])),
          segment_id: { 'Hall (Ground)': 'g1/4', 'Hall (Upstairs)': 'u2/4', Kitchen: 'g1/1' } }),
        'select.p_prime_map': st('follow_robot', { options: ['follow_robot', 'Ground', 'Upstairs'] }) });
      const ws = entryWS();
      hass.callWS = (async (msg: Record<string, unknown>) => msg.type === 'call_service'
        ? (calls.push(msg), { response: { id: '01A', confirmed: true, time: '09:00', days: ['mon'], ids: ['01A'] } }) : ws(msg as { type: string })) as HomeAssistant['callWS'];
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules') ? jsonResponse({ format: 'prime', can_create: true,
        limits: { one_per_day: false, rooms: true, frequency: ['weekly'], name: true, pad_wetness: false, enabled: true },
        schedules: [{ id: '01A', enabled: true, days: ['mon'], time: '09:00', robot: 'own',
          rooms: [{ id: 'g1/1', name: 'Kitchen', kind: 'room' }] }] }) : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      const el = await mountCard({ entity: 'vacuum.p', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', '01A');
      await flush();
      expect(el.shadowRoot!.querySelector('[data-plan-room-id="u2/4"]')).toBeNull();
      el.dispatchClick('plan-room' as never, el.shadowRoot!.querySelector('[data-plan-room-id="g1/4"]') as HTMLElement);
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(calls[0]).toMatchObject({ service: 'update_schedule', service_data: { schedule_id: '01A', rooms: ['g1/1', 'g1/4'] } });
    });

    // Review b4-2 N6: of two rooms with one name, only the one tapped goes.
    it('b4: two rooms of one name — the one tapped is taken out, by its id', async () => {
      const calls: Record<string, unknown>[] = [];
      const hass = makeHass({ 'vacuum.p': st('docked', { friendly_name: 'P' }), 'calendar.p_schedule': st('off'),
        'select.p_prime_zone_select': st('Bath', { options: ['Bath'], segment_type: { Bath: 'room' } }) });
      const ws = entryWS();
      hass.callWS = (async (msg: Record<string, unknown>) => msg.type === 'call_service'
        ? (calls.push(msg), { response: { id: '01A', confirmed: true, time: '09:00', days: ['mon'], ids: ['01A'] } }) : ws(msg as { type: string })) as HomeAssistant['callWS'];
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules') ? jsonResponse({ format: 'prime', can_create: true,
        limits: { one_per_day: false, rooms: true, frequency: ['weekly'], name: true, pad_wetness: false, enabled: true },
        schedules: [{ id: '01A', enabled: true, days: ['mon'], time: '09:00', robot: 'own',
          rooms: [{ id: 'map1/3', name: 'Bath', kind: 'room' }, { id: 'map1/4', name: 'Bath', kind: 'room' }] }] }) : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      const el = await mountCard({ entity: 'vacuum.p', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', '01A');
      await flush();
      el.dispatchClick('plan-room' as never, el.shadowRoot!.querySelector('[data-plan-room-id="map1/4"]') as HTMLElement);
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(calls[0]).toMatchObject({ service: 'update_schedule', service_data: { schedule_id: '01A', rooms: ['map1/3'] } });
    });

    it('b4: the wetness of a mopping plan, up to the robot\'s levels', async () => {
      const calls: Record<string, unknown>[] = [];
      const hass = makeHass({ 'vacuum.p': st('docked', { friendly_name: 'P', pad_wetness_levels: 2 }), 'calendar.p_schedule': st('off'),
        'sensor.p_prime_mission_status': st('idle') });
      const ws = entryWS();
      hass.callWS = (async (msg: Record<string, unknown>) => msg.type === 'call_service'
        ? (calls.push(msg), { response: { id: '01A', confirmed: true, time: '09:00', days: ['mon'], ids: ['01A'] } }) : ws(msg as { type: string })) as HomeAssistant['callWS'];
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules') ? jsonResponse({ format: 'prime', can_create: true,
        limits: { one_per_day: false, rooms: true, frequency: ['weekly'], name: true, pad_wetness: true, enabled: true },
        schedules: [{ id: '01A', enabled: true, days: ['mon'], time: '09:00', mode: 'mop', pad_wetness: 2,
          rooms: [{ id: 'map1/1', name: 'Kitchen', kind: 'room' }], robot: 'own' }] }) : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      const el = await mountCard({ entity: 'vacuum.p', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', '01A');
      await flush();
      expect([...el.shadowRoot!.querySelectorAll('[data-plan-wet]')].map(b => b.getAttribute('data-plan-wet'))).toEqual(['1', '2']);
      click(el, 'plan-wet', 'data-plan-wet', '1');
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(calls[0]).toMatchObject({ service: 'update_schedule', service_data: { entity_id: 'vacuum.p', schedule_id: '01A', pad_wetness: 1 } });
    });

    it('classic_rooms: Active in the editor switches a plan that is off back on', async () => {
      const calls: Record<string, unknown>[] = [];
      const hass = makeHass({ 'vacuum.r': st('docked', { friendly_name: 'R' }), 'calendar.r_schedule': st('off') });
      const ws = entryWS();
      hass.callWS = (async (msg: Record<string, unknown>) => msg.type === 'call_service'
        ? (calls.push(msg), { response: { confirmed: true, time: '10:00', days: ['sat'], ids: ['sat'] } }) : ws(msg as { type: string })) as HomeAssistant['callWS'];
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules') ? jsonResponse({ format: 'classic_rooms', can_create: true,
        limits: { one_per_day: true, rooms: false, frequency: ['weekly'], name: false, pad_wetness: false, enabled: true },
        schedules: [{ id: 'sat', enabled: false, days: ['sat'], time: '10:00', rooms: [] }] }) : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      const el = await mountCard({ entity: 'vacuum.r', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'sat');
      await flush();
      expect(el.shadowRoot!.querySelector('[data-plan-enabled]')?.getAttribute('aria-checked')).toBe('false');
      click(el, 'plan-enabled', 'data-plan-enabled');
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(calls[0]).toMatchObject({ service: 'update_schedule', service_data: { entity_id: 'vacuum.r', schedule_id: 'sat', enabled: true } });
    });

    describe('classic_rooms from Roomba+ 4.9.3 (`limits.rooms`): rooms can be changed', () => {
      const LR = { one_per_day: true, same_day_gap_h: 3, rooms: true, frequency: ['weekly'], name: false, pad_wetness: false, enabled: true };
      const KITCHEN = { id: 'm1/1', name: 'Kitchen', kind: 'room', two_pass: true, gentle: null };
      const open = async (rooms: object[], select: Record<string, unknown> | null = {}) => {
        const calls: Record<string, unknown>[] = [];
        const hass = makeHass({ 'vacuum.r': st('docked', { friendly_name: 'R' }), 'calendar.r_schedule': st('off'),
          ...(select ? { 'select.r_cloud_smart_zone_select': st('Kitchen', { source: 'cloud', is_active_map: true, pmap_id: 'm1',
            options: ['Kitchen', 'Hall', 'Rug'], segment_type: { Kitchen: 'room', Hall: 'room', Rug: 'zone' }, ...select }) } : {}) });
        const ws = entryWS();
        hass.callWS = (async (msg: Record<string, unknown>) => msg.type === 'call_service'
          ? (calls.push(msg.service_data as Record<string, unknown>), { response: { confirmed: true, time: '10:00', days: ['sat'], ids: ['sat'] } }) : ws(msg as { type: string })) as HomeAssistant['callWS'];
        hass.fetchWithAuth = (async (url: string) => url.includes('/schedules') ? jsonResponse({ format: 'classic_rooms', can_create: true, limits: LR,
          schedules: [{ id: 'sat', enabled: true, days: ['sat'], time: '10:00', rooms }] }) : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
        const el = await mountCard({ entity: 'vacuum.r', default_tab: 'plan' }, hass);
        await flush(40);
        const $ = (s: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(s);
        return { calls, el, $, tap: async (s: string) => { $(s)!.click(); await flush(40); },
          picks: () => [...el.shadowRoot!.querySelectorAll('[data-plan-room]')].map(b => b.textContent!.trim()),
          text: () => $('.rpc-plan-editor')!.textContent! };
      };

      it('a room taken out can be put back, and another added, in tap order', async () => {
        const c = await open([KITCHEN]);
        await c.tap('[data-plan-edit="sat"]');
        expect(c.picks()).toEqual(['1Kitchen, 1', 'Hall', 'Rug']);
        await c.tap('[data-plan-room="Kitchen"]');
        await c.tap('[data-plan-room="Hall"]');
        await c.tap('[data-plan-room="Kitchen"]');
        await c.tap('[data-plan-save]');
        expect(c.calls).toEqual([{ entity_id: 'vacuum.r', schedule_id: 'sat', rooms: ['Hall', 'm1/1'] }]);
      });

      it('without rooms it becomes a whole-home plan, and the editor says so before', async () => {
        const c = await open([KITCHEN]);
        await c.tap('[data-plan-edit="sat"]');
        expect(c.text()).not.toContain('cleans the whole home');
        await c.tap('[data-plan-room="Kitchen"]');
        expect(c.text()).toContain('Without rooms, the plan cleans the whole home.');
        await c.tap('[data-plan-save]');
        expect(c.calls).toEqual([{ entity_id: 'vacuum.r', schedule_id: 'sat', rooms: [] }]);
      });

      it('a whole-home plan takes rooms', async () => {
        const c = await open([]);
        await c.tap('[data-plan-edit="sat"]');
        await c.tap('[data-plan-room="Hall"]');
        await c.tap('[data-plan-save]');
        expect(c.calls).toEqual([{ entity_id: 'vacuum.r', schedule_id: 'sat', rooms: ['Hall'] }]);
      });

      it('a new time alone leaves the rooms out of the call', async () => {
        const d = await open([KITCHEN]);
        await d.tap('[data-plan-edit="sat"]');
        const time = d.el.shadowRoot!.querySelector<HTMLInputElement>('[data-plan-time]')!;
        time.value = '09:00';
        time.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        await flush();
        await d.tap('[data-plan-save]');
        expect(d.calls).toEqual([{ entity_id: 'vacuum.r', schedule_id: 'sat', time: '09:00:00' }]);
      });

      it('a new plan: rooms to pick, and not "what one of your plans cleans"', async () => {
        const c = await open([KITCHEN]);
        await c.tap('[data-plan-new]');
        expect(c.text()).toContain('Without rooms, the plan cleans the whole home.');
        expect(c.text()).not.toContain('cleans what one of your plans cleans');
        await c.tap('[data-plan-day="mon"]');
        await c.tap('[data-plan-room="Rug"]');
        await c.tap('[data-plan-save]');
        expect(c.calls).toEqual([{ entity_id: 'vacuum.r', days: ['mon'], time: '09:00:00', replace_day: false, rooms: ['Rug'] }]);
      });

      it('a plan on another map keeps its own rooms: the list is the active map\'s', async () => {
        const c = await open([{ id: 'm2/1', name: 'Attic', kind: 'room' }]);
        await c.tap('[data-plan-edit="sat"]');
        expect(c.picks()).toEqual(['1Attic, 1']);
        expect(c.text()).toContain('can’t be added to this plan here');
      });

      it('no room list: a whole-home plan stays one', async () => {
        const c = await open([], null);
        await c.tap('[data-plan-edit="sat"]');
        expect(c.picks()).toEqual([]);
        expect(c.text()).toContain('rooms can’t be added to it here');
      });
    });

    it('review #3: with a second Prime robot in Home Assistant a Prime robot\'s plans are only shown', async () => {
      const hass = makeHass({ 'vacuum.p': st('docked'), 'vacuum.q': st('docked'), 'switch.p_schedule_01a': st('on'),
        'sensor.p_prime_mission_status': st('idle'), 'sensor.q_prime_mission_status': st('idle') });
      hass.entities = {
        'vacuum.p': { entity_id: 'vacuum.p', device_id: 'dp', platform: 'roomba_plus' },
        'vacuum.q': { entity_id: 'vacuum.q', device_id: 'dq', platform: 'roomba_plus' },
        'switch.p_schedule_01a': { entity_id: 'switch.p_schedule_01a', device_id: 'dp', platform: 'roomba_plus', translation_key: 'prime_schedule' },
        'sensor.p_prime_mission_status': { entity_id: 'sensor.p_prime_mission_status', device_id: 'dp', platform: 'roomba_plus', translation_key: 'prime_mission_status' },
        'sensor.q_prime_mission_status': { entity_id: 'sensor.q_prime_mission_status', device_id: 'dq', platform: 'roomba_plus', translation_key: 'prime_mission_status' },
      } as never;
      hass.callWS = entryWS() as HomeAssistant['callWS'];
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules') ? jsonResponse({ format: 'prime', can_create: true,
        limits: { one_per_day: false, rooms: true, frequency: ['weekly'], name: true, pad_wetness: true, enabled: true },
        schedules: [{ id: '01A', enabled: true, days: ['mon'], time: '09:00', rooms: [], switch: 'switch.p_schedule_01a' }] }) : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      const el = await mountCard({ entity: 'vacuum.p', default_tab: 'plan' }, hass);
      await flush(40);
      expect(el.shadowRoot!.querySelector('[data-plan-edit]')).toBeNull();
      expect(el.shadowRoot!.innerHTML).toContain('With several Prime robots');
    });

    it('delete: the first tap asks, the second deletes each weekday of the row', async () => {
      const calls: Record<string, unknown>[] = [];
      const deleted = new Set<string>();
      const { hass } = classic(calls, msg => {
        const id = (msg.service_data as Record<string, unknown>).schedule_id as string;
        deleted.add(id);
        return { response: { deleted: id } };
      });
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules')
        ? jsonResponse({ ...legacyAnswer(), schedules: legacyAnswer().schedules.filter(p => !deleted.has(p.id)) })
        : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      click(el, 'plan-delete', 'data-plan-delete');
      await flush();
      expect(calls).toEqual([]);
      expect(el.shadowRoot!.querySelector('[data-plan-delete]')?.textContent).toBe('Really delete?');
      click(el, 'plan-delete', 'data-plan-delete');
      await flush();
      expect(calls).toEqual([]);                 // a double click is one tap
      el.armedAt -= 600;
      click(el, 'plan-delete', 'data-plan-delete');
      await flush(40);
      expect(calls.map(c => [c.service, (c.service_data as Record<string, unknown>).schedule_id])).toEqual([['delete_schedule', 'mon'], ['delete_schedule', 'wed']]);
      expect(el.shadowRoot!.querySelector('.rpc-plan-result')?.textContent).toBe('Deleted.');
    });

    it('delete is checked by reading the plans again: still listed is said', async () => {
      const calls: Record<string, unknown>[] = [];
      const { hass } = classic(calls, msg => ({ response: { deleted: (msg.service_data as Record<string, unknown>).schedule_id } }));
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'sat');
      click(el, 'plan-delete', 'data-plan-delete');
      el.armedAt -= 600;
      click(el, 'plan-delete', 'data-plan-delete');
      await flush(40);
      expect(calls).toHaveLength(1);
      expect(el.shadowRoot!.querySelector('.rpc-plan-result')?.textContent).toBe('Sent, but the robot still lists the plan.');
    });

    it('review 2 #2: a delete is not called unconfirmed after a failed re-read, nor when a twin takes over the id', async () => {
      const calls: Record<string, unknown>[] = [];
      const { hass } = classic(calls, msg => ({ response: { deleted: (msg.service_data as Record<string, unknown>).schedule_id } }));
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      // The re-read fails: the old list still has the plan.
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules') ? jsonResponse(null, 500) : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      click(el, 'plan-edit', 'data-plan-edit', 'sat');
      click(el, 'plan-delete', 'data-plan-delete');
      el.armedAt -= 600;
      click(el, 'plan-delete', 'data-plan-delete');
      await flush(40);
      expect(el.shadowRoot!.querySelector('.rpc-plan-result')?.textContent).toBe('Deleted.');
    });

    it('review 2 #2: classic_rooms — deleting one of two entries on the same days; the twin keeps the id', async () => {
      const calls: Record<string, unknown>[] = [];
      let deleted = false;
      const hass = makeHass({ 'vacuum.r': st('docked', { friendly_name: 'R' }), 'calendar.r_schedule': st('off') });
      const ws = entryWS();
      hass.callWS = (async (msg: Record<string, unknown>) => msg.type === 'call_service'
        ? (calls.push(msg), deleted = true, { response: { deleted: 'sat' } }) : ws(msg as { type: string })) as HomeAssistant['callWS'];
      const LIMR = { one_per_day: true, rooms: false, frequency: ['weekly'], name: false, pad_wetness: false, enabled: true };
      hass.fetchWithAuth = (async (url: string) => url.includes('/schedules') ? jsonResponse({ format: 'classic_rooms', can_create: true, limits: LIMR,
        schedules: deleted ? [{ id: 'sat', enabled: true, days: ['sat'], time: '15:00', rooms: [] }]
          : [{ id: 'sat', enabled: true, days: ['sat'], time: '09:00', rooms: [] }, { id: 'sat~2', enabled: true, days: ['sat'], time: '15:00', rooms: [] }] })
        : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
      const el = await mountCard({ entity: 'vacuum.r', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'sat');
      click(el, 'plan-delete', 'data-plan-delete');
      el.armedAt -= 600;
      click(el, 'plan-delete', 'data-plan-delete');
      await flush(40);
      expect(calls).toHaveLength(1);
      expect(el.shadowRoot!.querySelector('.rpc-plan-result')?.textContent).toBe('Deleted.');
    });

    it('review 2 #3: the plans read again while a save runs do not lose a refusal', async () => {
      const calls: Record<string, unknown>[] = [];
      let el: CardEl;
      const { hass } = classic(calls, msg => {
        if (msg.service === 'create_schedule') {
          // The robot reports between the calls: the plans are read again
          // and the row "mon,wed" is gone.
          hass.fetchWithAuth = (async (url: string) => url.includes('/schedules')
            ? jsonResponse({ ...legacyAnswer(), schedules: [{ id: 'mon', enabled: true, days: ['mon'], time: '09:00', rooms: [] },
                { id: 'wed', enabled: true, days: ['wed'], time: '08:30', rooms: [] }] })
            : jsonResponse([])) as HomeAssistant['fetchWithAuth'];
          el.hass = { ...hass, states: { ...hass.states, 'calendar.c_schedule': { ...st('off'), last_updated: 'report' } } } as HomeAssistant;
          return new Promise(r => setTimeout(() => r({ response: { confirmed: true, time: '09:00', ids: ['mon'] } }), 20));
        }
        openAtDelete = el.plans.draft !== null;
        throw { message: 'This schedule no longer exists' };
      });
      let openAtDelete = false;
      el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      el.plans.draft = { ...el.plans.draft, time: '09:00', days: ['mon'] };
      click(el, 'plan-save', 'data-plan-save');
      await new Promise(r => setTimeout(r, 60));
      await flush(40);
      expect(calls.map(c => c.service)).toEqual(['create_schedule', 'delete_schedule']);
      // The editor stayed open through the reload while the save ran …
      expect(openAtDelete).toBe(true);
      // … and the refusal is shown: above the plans, as the row is gone.
      expect(el.shadowRoot!.querySelector('.rpc-plan-result[role="alert"]')?.textContent).toBe('This schedule no longer exists');
    });

    it('review 2 #3: a refusal for an editor that is gone meanwhile goes above the plans', async () => {
      const calls: Record<string, unknown>[] = [];
      let el: CardEl;
      const { hass } = classic(calls, () => { el.plans.draft = null; throw { message: 'This schedule no longer exists' }; });
      el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      click(el, 'plan-day', 'data-plan-day', 'tue');
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(el.shadowRoot!.querySelector('.rpc-plan-result[role="alert"]')?.textContent).toBe('This schedule no longer exists');
    });

    it('review 2 #6: Esc while a save runs leaves the editor open', async () => {
      const calls: Record<string, unknown>[] = [];
      const pending = deferred<unknown>();
      const { hass } = classic(calls, () => pending.promise);
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      click(el, 'plan-day', 'data-plan-day', 'tue');
      click(el, 'plan-save', 'data-plan-save');
      await flush();
      el.shadowRoot!.querySelector('[data-plan-time]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
      await flush();
      expect(el.plans.draft).not.toBeNull();
      pending.resolve({ response: { confirmed: true, time: '08:30', ids: ['tue'] } });
      await flush(40);
    });

    it('review 2 #4: when "Saved." goes, focus moves on to the plans, not to the page', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const calls: Record<string, unknown>[] = [];
      const { hass } = classic(calls, () => ({ response: { confirmed: true, time: '08:30', days: ['tue'], ids: ['tue'] } }));
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      click(el, 'plan-day', 'data-plan-day', 'tue');
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(el.shadowRoot!.activeElement?.classList.contains('rpc-plan-result')).toBe(true);
      vi.advanceTimersByTime(10_001);
      await flush();
      expect(el.shadowRoot!.activeElement?.matches('[data-plan-new], [data-plan-edit]')).toBe(true);
    });

    it('"Saved." goes after 10 s; what needs reading stays', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const calls: Record<string, unknown>[] = [];
      let answer: unknown = { confirmed: true, time: '08:30', days: ['mon'], ids: ['tue'] };
      const { hass } = classic(calls, () => ({ response: answer }));
      const el = await mountCard({ entity: 'vacuum.c', default_tab: 'plan' }, hass);
      await flush(40);
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      click(el, 'plan-day', 'data-plan-day', 'tue');
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      expect(el.plans.note).toEqual({ kind: 'saved', what: undefined });
      vi.advanceTimersByTime(10_001);
      expect(el.plans.note).toBeNull();
      answer = { confirmed: false };
      click(el, 'plan-edit', 'data-plan-edit', 'mon,wed');
      click(el, 'plan-day', 'data-plan-day', 'thu');
      click(el, 'plan-save', 'data-plan-save');
      await flush(40);
      vi.advanceTimersByTime(30_000);
      expect(el.plans.note).toEqual({ kind: 'unconfirmed' });
    });
  });

  // Review P4: `default_tab: plan` where the tab is hidden opens the usual
  // tab and loads no plans.
  it('default_tab: plan with show_schedule: false opens the usual tab and loads nothing', async () => {
    const fetches: string[] = [];
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'plan', show_schedule: false }, primeRobot(fetches, () => jsonResponse(null, 404)));
    await flush(40);
    expect(el.activeTab).not.toBe('plan');
    expect(fetches.some(u => u.includes('/schedules') || u.startsWith('/api/calendars/'))).toBe(false);
  });

  // Review P5: a 503 (4.9 not ready yet) falls back to the calendar.
  it('a 503 from /schedules falls back to the calendar, no error', async () => {
    const fetches: string[] = [];
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'plan' }, primeRobot(fetches, () => jsonResponse(null, 503)));
    await flush(40);
    expect(el.plans.error).toBe(false);
    expect(el.plans.set?.source).toBe('calendar');
  });

  // Review P8: changed quiet hours load the plans again.
  it('a change of the quiet hours loads the plans again', async () => {
    const fetches: string[] = [];
    const hass = primeRobot(fetches, () => jsonResponse(null, 404));
    hass.states['binary_sensor.a_prime_quiet_hours'] = { ...st('off', { windows: [] }), entity_id: 'binary_sensor.a_prime_quiet_hours' };
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'plan' }, hass);
    await flush(40);
    const before = fetches.filter(u => u.startsWith('/api/calendars/')).length;
    el.hass = { ...hass, states: { ...hass.states, 'binary_sensor.a_prime_quiet_hours': { ...st('off', { windows: [{ start: '22:00:00', end: '07:00:00' }] }), last_updated: 'later' } } } as HomeAssistant;
    await flush(40);
    expect(fetches.filter(u => u.startsWith('/api/calendars/')).length).toBe(before + 1);
    expect(el.plans.set?.quietHours).toEqual([{ start: '22:00', end: '07:00', enabled: null }]);
  });

  // Review P12: an answer for robot A that comes after the switch to B is
  // dropped; B keeps its plans and its load state.
  it('a late plans answer for the robot left behind is dropped', async () => {
    const late = deferred<Response>();
    const fetches: string[] = [];
    const hass = twoRobots();
    hass.states['calendar.a_schedule'] = { ...st('off'), entity_id: 'calendar.a_schedule' };
    hass.states['calendar.b_schedule'] = { ...st('off'), entity_id: 'calendar.b_schedule' };
    hass.fetchWithAuth = (async (url: string) => {
      fetches.push(url);
      if (url.includes('/entry_a/schedules')) return late.promise;
      if (url.includes('/schedules')) return jsonResponse({ schedules: [{ id: 'b1', enabled: true, days: ['tue'], time: '10:00', rooms: [] }] });
      return jsonResponse([]);
    }) as HomeAssistant['fetchWithAuth'];
    const el = await mountCard({ entities: ['vacuum.a', 'vacuum.b'], default_tab: 'plan' }, hass);
    await flush(20);
    await el.switchRobot('vacuum.b');
    await flush(40);
    expect(el.plans.set?.plans.map((p: { id: string }) => p.id)).toEqual(['b1']);
    late.resolve(jsonResponse({ schedules: [{ id: 'a1', enabled: true, days: ['mon'], time: '09:00', rooms: [] }] }));
    await flush(40);
    expect(el.activeRobot).toBe('vacuum.b');
    expect(el.plans.set?.plans.map((p: { id: string }) => p.id)).toEqual(['b1']);
    expect(el.plans.loading).toBe(false);
  });

  it('other tabs load no plans', async () => {
    const fetches: string[] = [];
    await mountCard({ entity: 'vacuum.a', default_tab: 'history' }, primeRobot(fetches, () => jsonResponse(null, 404)));
    await flush(40);
    expect(fetches.some(u => u.includes('/schedules') || u.startsWith('/api/calendars/'))).toBe(false);
  });
});


// ── v3.5: robots at a glance, the view remembered, skip a room ────────────
describe('several robots (3.5)', () => {
  const two = { entities: ['vacuum.a', 'vacuum.b'] };
  const click = async (el: Awaited<ReturnType<typeof mountCard>>, sel: string) => {
    el.shadowRoot!.querySelector<HTMLElement>(sel)!.click();
    await flush(20);
  };
  const shown = (el: Awaited<ReturnType<typeof mountCard>>) =>
    el.shadowRoot!.querySelector('.rpc-robot-pick[aria-pressed="true"]')?.textContent;

  it('V6: up to four robots stand side by side, more get the menu', async () => {
    let el = await mountCard(two, twoRobots());
    expect([...el.shadowRoot!.querySelectorAll('.rpc-robot-pick')].map(b => b.textContent)).toEqual(['A', 'B', 'All robots']);
    expect(el.shadowRoot!.querySelector('[data-robot-select]')).toBeNull();
    el = await mountCard({ entities: ['vacuum.a', 'vacuum.b', 'vacuum.c', 'vacuum.d', 'vacuum.e'] }, twoRobots());
    expect(el.shadowRoot!.querySelector('.rpc-robot-pick')).toBeNull();
    expect(el.shadowRoot!.querySelector('[data-robot-select]')).not.toBeNull();
    el = await mountCard({ entity: 'vacuum.a' }, twoRobots());
    expect(el.shadowRoot!.querySelector('.rpc-robot-pick')).toBeNull();
  });

  it('G1: the card opens with the robot chosen last, and loads that robot\'s history', async () => {
    let el = await mountCard(two, twoRobots());
    expect(shown(el)).toBe('A');
    await click(el, '[data-robot-pick="vacuum.b"]');
    expect(shown(el)).toBe('B');
    el.remove();
    const urls: string[] = [];
    el = await mountCard(two, twoRobots({ fetchWithAuth: (async (url: string) => { urls.push(url); return jsonResponse([]); }) as HomeAssistant['fetchWithAuth'] }));
    await flush(30);
    expect(shown(el)).toBe('B');
    expect(urls.some(u => u.includes('entry_b'))).toBe(true);
    expect(urls.some(u => u.includes('entry_a'))).toBe(false);
  });

  it('G1: the household view is remembered too, and Back forgets it', async () => {
    let el = await mountCard(two, twoRobots());
    await click(el, '[data-robot-pick="__household__"]');
    el.remove();
    el = await mountCard(two, twoRobots());
    expect(el.viewMode).toBe('household');
    el.dispatchClick('household-back', document.createElement('button'));
    el.remove();
    el = await mountCard(two, twoRobots());
    expect(el.viewMode).toBe('robot');
  });

  it('G1: a robot no longer in the card: the first one', async () => {
    localStorage.setItem('roomba-plus-card.robot-view', JSON.stringify({ 'vacuum.a,vacuum.b': { v: 'vacuum.gone', ts: 1 } }));
    expect(shown(await mountCard(two, twoRobots()))).toBe('A');
  });

  it('G1: with a helper the helper says which robot, so cards that follow it agree', async () => {
    const el0 = await mountCard(two, twoRobots());
    await click(el0, '[data-robot-pick="vacuum.b"]');
    el0.remove();
    const hass = twoRobots();
    hass.states['input_text.active_robot'] = { ...st('vacuum.a'), entity_id: 'input_text.active_robot' };
    const el = await mountCard({ ...two, robot_selector_helper: 'input_text.active_robot' }, hass);
    expect(shown(el)).toBe('A');
    // Also over a remembered "All robots" (review 9).
    await click(el, '[data-robot-pick="__household__"]');
    el.remove();
    expect((await mountCard({ ...two, robot_selector_helper: 'input_text.active_robot' }, hass)).viewMode).toBe('robot');
  });

  it('G1: the view is taken up once, not again on every state', async () => {
    const hass = twoRobots();
    const el = await mountCard(two, hass);
    localStorage.setItem('roomba-plus-card.robot-view', JSON.stringify({ 'vacuum.a,vacuum.b': { v: 'vacuum.b', ts: 1 } }));
    el.hass = { ...hass, states: { ...hass.states, 'vacuum.a': { ...hass.states['vacuum.a'], state: 'cleaning', last_updated: 'x' } } };
    await flush();
    expect(shown(el)).toBe('A');
  });

  it('V6: a robot\'s row opens it', async () => {
    const el = await mountCard(two, twoRobots());
    await click(el, '[data-robot-pick="__household__"]');
    await click(el, '[data-household-robot="vacuum.b"]');
    expect(el.viewMode).toBe('robot');
    expect(shown(el)).toBe('B');
    expect(el.shadowRoot!.activeElement?.textContent).toBe('B');      // the row is gone: focus goes on (review 10)
  });

  it('V6: a failed entry lookup hides no robot and is tried again (review 8)', async () => {
    const robots = ['a', 'b', 'c'].map(x => ({ entry_id: `entry_${x}`, name: `Entry ${x}`, floor: null, missions: 5, completed: 4, completion_pct: 80, area_sqft: 10 }));
    const hass = twoRobots({ fetchWithAuth: (async (url: string) => jsonResponse(url.includes('household') ? { period_days: 28, robots, total: { missions: 15, completed: 12, completion_pct: 80, area_sqft: 30 } } : [])) as HomeAssistant['fetchWithAuth'] });
    const el = await mountCard(two, hass);
    await flush(30);
    const ok = hass.callWS;
    const asked = vi.fn();
    hass.callWS = (async (m: { type: string; entity_id?: string }) => { asked(m.entity_id); if (m.entity_id === 'vacuum.b') throw new Error('gone'); return ok(m); }) as HomeAssistant['callWS'];
    const timer = vi.spyOn(globalThis, 'setTimeout');
    const retry = async () => { const f = timer.mock.calls.filter(c => c[1] === 30000).pop()![0] as () => void; timer.mockClear(); asked.mockClear(); f(); await flush(20); };
    await click(el, '[data-robot-pick="__household__"]');
    const zone = () => el.shadowRoot!.querySelector('.rpc-zone7')!.textContent!;
    expect(zone()).toContain('Entry b');
    expect(zone()).toContain('Entry c');
    await retry();
    expect(asked.mock.calls).toEqual([['vacuum.b']]);      // only what is missing
    hass.callWS = ok;
    await retry();
    expect(timer.mock.calls.some(c => c[1] === 30000)).toBe(false);
    timer.mockRestore();
    expect(el.shadowRoot!.querySelector('[data-household-robot="vacuum.b"]')!.textContent).toContain('80%');
    expect(zone()).not.toContain('Entry b');
  });

  it('V6: the lookup gives up after three tries and ends with the card (review 2 C)', async () => {
    const hass = twoRobots();
    const el = await mountCard(two, hass);
    await flush(30);
    hass.callWS = (async () => { throw new Error('gone'); }) as HomeAssistant['callWS'];
    const timer = vi.spyOn(globalThis, 'setTimeout');
    const waiting = () => timer.mock.calls.filter(c => c[1] === 30000);
    await click(el, '[data-robot-pick="__household__"]');
    for (let i = 0; i < 2; i++) { (waiting()[i][0] as () => void)(); await flush(20); }
    expect(waiting()).toHaveLength(2);
    timer.mockRestore();
    el.householdEntriesFor = ''; el.requestUpdate(); await flush(20);
    expect(el.entriesTimer).not.toBeNull();
    el.remove();
    expect(el.entriesTimer).toBeNull();
  });

  it('V6: the household view follows every robot, not only the one shown before', async () => {
    const hass = twoRobots();
    const el = await mountCard(two, hass);
    await click(el, '[data-robot-pick="__household__"]');
    el.hass = { ...hass, states: { ...hass.states, 'vacuum.b': { ...hass.states['vacuum.b'], state: 'cleaning', last_updated: 'later' } } };
    await flush();
    expect(el.shadowRoot!.querySelector('[data-household-robot="vacuum.b"]')!.textContent).toContain('Cleaning');
  });

  it('V6: the summary finds its robot through the config entry', async () => {
    const robots = [{ entry_id: 'entry_b', name: 'x', floor: null, missions: 5, completed: 4, completion_pct: 80, area_sqft: 10 }];
    const el = await mountCard(two, twoRobots({ fetchWithAuth: (async (url: string) =>
      jsonResponse(url.includes('household') ? { period_days: 28, robots, total: { missions: 5, completed: 4, completion_pct: 80, area_sqft: 10 } } : [])) as HomeAssistant['fetchWithAuth'] }));
    await flush(30);
    await click(el, '[data-robot-pick="__household__"]');
    expect(el.shadowRoot!.querySelector('[data-household-robot="vacuum.b"]')!.textContent).toContain('80%');
    expect(el.shadowRoot!.querySelector('[data-household-robot="vacuum.a"]')!.textContent).not.toContain('80%');
  });
});

describe('history: retry and panels (3.5)', () => {
  it('V7: Retry loads again', async () => {
    let fail = true;
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'history' }, twoRobots({ fetchWithAuth: (async (url: string) => {
      if (fail) throw new Error('offline');
      return jsonResponse(url.includes('format=summary') ? [day('2026-12-04', 2)] : []);
    }) as HomeAssistant['fetchWithAuth'] }));
    await flush(30);
    const retry = el.shadowRoot!.querySelector<HTMLElement>('[data-history-retry]');
    expect(retry).not.toBeNull();
    fail = false;
    retry!.click();
    await flush(30);
    expect(el.shadowRoot!.querySelector('[data-history-retry]')).toBeNull();
    expect(el.history.state.missionData?.[0]?.total).toBe(2);
  });

  it('a panel moves to the place it is tapped at; the same place closes it; a late answer is dropped', async () => {
    const answer = deferred<Response>();
    const el = await mountCard({ entity: 'vacuum.a' }, twoRobots({ fetchWithAuth: (async (url: string) =>
      url.includes('/path') ? answer.promise : jsonResponse([])) as HomeAssistant['fetchWithAuth'] }));
    await flush(30);
    const btn = (place: string) => { const b = document.createElement('button'); b.dataset.replay = '7'; b.dataset.place = place; return b; };
    el.dispatchClick('replay', btn('last'));
    expect(el.openReplay).toMatchObject({ nMssn: 7, at: 'last', data: null });
    el.dispatchClick('replay', btn('day'));
    expect(el.openReplay).toMatchObject({ nMssn: 7, at: 'day' });
    el.dispatchClick('replay', btn('day'));
    expect(el.openReplay).toBeNull();
    answer.resolve(jsonResponse({ path: [] }));
    await flush(30);
    expect(el.openReplay).toBeNull();
  });
});

describe('skip a room (3.5, S1)', () => {
  const hassAt = (rooms: [string, string][], button = 'unknown', source = 'estimate') => makeHass({
    'vacuum.a': st('cleaning', { friendly_name: 'A' }),
    'sensor.a_current_room': st('x', { room_states: rooms.map(([room, state]) => ({ room, state })), next_room: rooms.find(r => r[1] === 'pending')?.[0] ?? null, current_room_source: source }),
    'select.a_smart_zone_select': st('Hall', { options: rooms.map(r => r[0]) }),
    'button.a_skip_room': st(button),
  });
  const mount = async (hass: HomeAssistant, version = '4.9.1b7') => {
    const calls: unknown[][] = [];
    (await import('../src/version-check'))._resetIntegrationVersionCache();
    hass.callWS = entryWS({ 'manifest/get': { version } }) as HomeAssistant['callWS'];
    hass.callService = (async (...a: unknown[]) => { calls.push(a.slice(0, 3)); }) as HomeAssistant['callService'];
    const el = await mountCard({ entity: 'vacuum.a' }, hass);
    el.integrationVersion = version; el.requestUpdate(); await flush();
    return { el, calls, btn: () => el.shadowRoot!.querySelector<HTMLElement>('[data-skip-room]') };
  };

  /** The second tap, past the time a double click takes. */
  const later = (el: Awaited<ReturnType<typeof mountCard>>) => { el.armedAt -= 600; };

  it('the first tap asks, the second sends the room that was confirmed, by name (review 1)', async () => {
    const { el, btn, calls } = await mount(hassAt([['Hall', 'operating'], ['Bath', 'pending']]));
    expect(btn()!.textContent).toContain('Skip Hall');
    btn()!.click(); await flush();
    expect(calls).toEqual([]);
    expect(btn()!.textContent).toContain('Tap again to skip Hall');
    later(el);
    btn()!.click(); await flush();
    expect(calls).toEqual([['vacuum', 'send_command', { entity_id: 'vacuum.a', command: 'skip', params: { room: 'Hall' } }]]);
  });

  it('a room the robot was seen in goes by name too: the button takes the room of the press (review 3, 1)', async () => {
    const { el, btn, calls } = await mount(hassAt([['Hall', 'operating'], ['Bath', 'pending']], 'unknown', 'position'));
    btn()!.click(); await flush(); later(el); btn()!.click(); await flush();
    expect(calls).toEqual([['vacuum', 'send_command', { entity_id: 'vacuum.a', command: 'skip', params: { room: 'Hall' } }]]);
  });

  it('Classic: no Skip before Roomba+ 4.9.1b7, nor while its version is unknown (I38)', async () => {
    const { el, btn } = await mount(hassAt([['Hall', 'operating'], ['Bath', 'pending']], 'unknown', 'position'));
    for (const [version, offered] of [[null, false], ['4.9.0', false], ['4.9.1b6', false], ['4.9.1b7', true], ['4.9.1', true]] as const) {
      el.integrationVersion = version; el.requestUpdate(); await flush();
      expect(!!btn(), String(version)).toBe(offered);
    }
  });

  it('a double click asks and sends nothing', async () => {
    const { btn, calls } = await mount(hassAt([['Hall', 'operating'], ['Bath', 'pending']]));
    btn()!.click(); btn()!.click(); await flush();
    expect(calls).toEqual([]);
    expect(btn()!.textContent).toContain('Tap again');
  });

  it('Enter held down is one press: its repeats neither answer the question nor click', async () => {
    const { el, btn, calls } = await mount(hassAt([['Hall', 'operating'], ['Bath', 'pending']]));
    btn()!.click(); await flush(); later(el);
    const key = (repeat: boolean) => {
      const e = new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, composed: true, cancelable: true });
      btn()!.dispatchEvent(e);
      return e.defaultPrevented;                 // the browser clicks unless prevented
    };
    expect(key(true)).toBe(true);
    expect(key(false)).toBe(false);
    expect(calls).toEqual([]);
  });

  it('just sent: not again for 20 s, while Pause stays free; refused: at once (review 6)', async () => {
    const { el, btn, calls } = await mount(hassAt([['Hall', 'operating'], ['Bath', 'pending']]));
    const skip = async () => { btn()!.click(); await flush(); later(el); btn()?.click(); await flush(); };
    await skip(); await skip();
    expect(calls).toHaveLength(1);
    expect((btn() as HTMLButtonElement).disabled).toBe(true);
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="pause"]')!.disabled).toBe(false);
    el.sentUntil.set('skip:vacuum.a', Date.now() - 1);
    el._hass.callService = (async () => { throw new Error('not one of this mission\'s rooms'); }) as HomeAssistant['callService'];
    el.requestUpdate(); await flush();
    await skip();
    expect((btn() as HTMLButtonElement).disabled).toBe(false);
  });

  it('the robot moved on between the taps: the new room is asked about, nothing is sent', async () => {
    const { el, btn, calls } = await mount(hassAt([['Hall', 'operating'], ['Bath', 'pending'], ['Den', 'pending']]));
    btn()!.click(); await flush();
    const next = hassAt([['Hall', 'completed'], ['Bath', 'operating'], ['Den', 'pending']]);
    next.callService = el._hass.callService;
    next.states['sensor.a_current_room'].last_updated = 'later';
    el.hass = next; await flush();
    expect(btn()!.textContent).toContain('Skip Bath');
    btn()!.click(); await flush();
    expect(calls).toEqual([]);
  });

  it('the question goes away by itself after 5 s', async () => {
    vi.useFakeTimers();
    const { el } = await mount(hassAt([['Hall', 'operating'], ['Bath', 'pending']]));
    const b = document.createElement('button'); b.dataset.skipRoom = 'Hall';
    el.dispatchClick('skip-room', b);
    expect(el.skipArmed).toBe('Hall');
    vi.advanceTimersByTime(5001);
    expect(el.skipArmed).toBeNull();
  });
});

describe('3.5 — rooms left out, skip on Prime, quiet hours, two cleans a day', () => {
  const recording = async (hass: HomeAssistant, config: Record<string, unknown> = {}) => {
    const calls: unknown[][] = [];
    let refuse = false;
    hass.callService = (async (...a: unknown[]) => { calls.push(a.slice(0, 3)); if (refuse) throw new Error('No household'); }) as HomeAssistant['callService'];
    const el = await mountCard({ entity: 'vacuum.a', ...config }, hass);
    await flush(30);
    return { el, calls, refuse: () => { refuse = true; }, q: (s: string) => el.shadowRoot!.querySelector<HTMLElement>(s) };
  };
  const left = (state: string, more: Record<string, ReturnType<typeof st>> = {}) => makeHass({
    'vacuum.a': st(state, { friendly_name: 'A' }),
    'sensor.a_last_mission_summary': st('completed', { result: 'completed', started_at: '2026-12-24T08:00:00+00:00', duration_min: 20,
      mission_id: 'c_7', rooms_to_retry: ['Bedroom'] }), ...more });

  it('V2: the button names the mission; held, so a second tap does not send them again', async () => {
    const { el, calls, q } = await recording(left('docked'), { default_tab: 'history' });
    q('[data-retry-rooms]')!.click(); await flush();
    expect(calls).toEqual([['roomba_plus', 'retry_missed_rooms', { entity_id: 'vacuum.a', mission_id: 'c_7' }]]);
    expect((q('[data-retry-rooms]') as HTMLButtonElement).disabled).toBe(true);
    // Only that button (review 2): the robot can be stopped at once, and
    // nothing says that it has not answered.
    el.dispatchClick('retry-rooms', q('[data-retry-rooms]')!); await flush();
    expect(calls).toHaveLength(1);
    expect(el.ops.anyPending()).toBe(false);
    el.hass = { ...el._hass, states: { ...el._hass.states, 'vacuum.a': { ...el._hass.states['vacuum.a'], state: 'cleaning', last_updated: 'x' } } }; await flush();
    expect((q('[data-action="pause"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('V2: not while the robot cleans; a full bin is said beside the button', async () => {
    expect((await recording(left('cleaning'), { default_tab: 'history' })).q('[data-retry-rooms]')).toBeNull();
    const { q } = await recording(left('docked', { 'binary_sensor.a_bin_full': st('on') }), { default_tab: 'history' });
    expect(q('.rpc-left-out')!.textContent).toContain('Bin full');
  });

  const primeCleaning = async (version: string) => {
    const { _resetIntegrationVersionCache } = await import('../src/version-check');
    _resetIntegrationVersionCache();
    const hass = makeHass({ 'vacuum.a': st('cleaning'), 'binary_sensor.a_prime_start_blocked': st('off'),
      'sensor.a_current_room': st('Hall', { room_states: [{ room: 'Hall', state: 'operating' }, { room: 'Bath', state: 'pending' }] }) });
    hass.callWS = entryWS({ 'manifest/get': { version } }) as HomeAssistant['callWS'];
    const r = await recording(hass);
    _resetIntegrationVersionCache();
    return r;
  };

  it('S1: a Prime robot gets the command itself, after the second tap, from a Roomba+ without the button for it', async () => {
    const { el, calls, q } = await primeCleaning('4.9.0');
    q('[data-skip-room]')!.click(); await flush();
    expect(calls).toEqual([]);
    el.armedAt -= 600;
    q('[data-skip-room]')!.click(); await flush();
    expect(calls).toEqual([['vacuum', 'send_command', { entity_id: 'vacuum.a', command: 'skip' }]]);
  });

  it('S1: from 4.9.1b6 a missing button means the robot cannot skip (I37)', async () => {
    expect((await primeCleaning('4.9.1b6')).q('[data-skip-room]')).toBeNull();
    expect((await primeCleaning('4.9.1b5')).q('[data-skip-room]')).not.toBeNull();
  });

  const primePlan = () => {
    const hass = makeHass({ 'vacuum.a': st('docked'), 'binary_sensor.a_prime_start_blocked': st('off'), 'calendar.a_schedule': st('off') });
    hass.callWS = (async () => ({ config_entry_id: 'entry_a' })) as HomeAssistant['callWS'];
    hass.fetchWithAuth = (async (url: string) => jsonResponse(url.includes('/schedules')
      ? { format: 'prime', can_create: false, limits: { one_per_day: false, frequency: ['weekly'] }, schedules: [], quiet_hours: [{ start: '22:00', end: '07:00', enabled: null }] } : [])) as HomeAssistant['fetchWithAuth'];
    return hass;
  };
  const setTime = async (input: HTMLInputElement, v: string) => { input.value = v; input.dispatchEvent(new Event('change', { bubbles: true, composed: true })); await flush(); };

  it('P1: quiet hours start from what is set, go out as one window, and the line says what was sent', async () => {
    const { calls, q } = await recording(primePlan(), { default_tab: 'plan' });
    q('[data-quiet-edit]')!.click(); await flush();
    expect((q('[data-quiet-time="start"]') as HTMLInputElement).value).toBe('22:00');
    await setTime(q('[data-quiet-time="start"]') as HTMLInputElement, '23:30');
    await setTime(q('[data-quiet-time="end"]') as HTMLInputElement, '06:15');
    q('[data-quiet-save]')!.click(); await flush(40);
    expect(calls).toEqual([['roomba_plus', 'set_quiet_hours', { entity_id: 'vacuum.a', start: '23:30:00', end: '06:15:00' }]]);
    expect(q('[data-quiet-time]')).toBeNull();
    expect(q('.rpc-plan-result')!.textContent).toContain('Quiet hours sent: 11:30 PM–6:15 AM');
  });

  it('P1: opened again before Roomba+ has read them: what was saved, not the old window (review 7)', async () => {
    const { el, q } = await recording(primePlan(), { default_tab: 'plan' });
    q('[data-quiet-edit]')!.click(); await flush();
    await setTime(q('[data-quiet-time="start"]') as HTMLInputElement, '23:00');
    q('[data-quiet-save]')!.click(); await flush(40);
    expect(q('.rpc-plan-quiet-window')!.textContent).toContain('11:00 PM');
    q('[data-quiet-edit]')!.click(); await flush();
    expect((q('[data-quiet-time="start"]') as HTMLInputElement).value).toBe('23:00');
    // Roomba+ reports something else (changed in the app): that counts.
    expect(el.plans.withQuietSent({ ...el.plans.set, quietHours: [{ start: '21:00', end: '05:00', enabled: null }] }).quietHours[0].start).toBe('21:00');
  });

  it('P1: refused: the editor stays, with the reason and what was typed', async () => {
    const { q, refuse } = await recording(primePlan(), { default_tab: 'plan' });
    refuse();
    q('[data-quiet-edit]')!.click(); await flush();
    await setTime(q('[data-quiet-time="end"]') as HTMLInputElement, '05:00');
    q('[data-quiet-save]')!.click(); await flush(40);
    expect((q('[data-quiet-time="end"]') as HTMLInputElement).value).toBe('05:00');
    expect(q('.rpc-send-error')!.textContent).toContain('No household');
    expect(q('.rpc-plan-result')).toBeNull();
  });

  it('P1: Esc closes it without reaching the page', async () => {
    const { el, q } = await recording(primePlan(), { default_tab: 'plan' });
    q('[data-quiet-edit]')!.click(); await flush();
    const seen = vi.fn(); window.addEventListener('keydown', seen);
    q('[data-quiet-time="start"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true })); await flush();
    window.removeEventListener('keydown', seen);
    expect(el.plans.quietDraft).toBeNull();
    expect(seen).not.toHaveBeenCalled();
  });

  it('P2: Replace instead of Keep both is what goes out', async () => {
    const calls: Record<string, unknown>[] = [];
    const hass = makeHass({ 'vacuum.a': st('docked'), 'calendar.a_schedule': st('off') });
    hass.callWS = (async (m: Record<string, unknown>) => { if (m.type === 'call_service') { calls.push(m.service_data as Record<string, unknown>); return { response: { confirmed: true } }; } return { config_entry_id: 'entry_a' }; }) as HomeAssistant['callWS'];
    hass.fetchWithAuth = (async (url: string) => jsonResponse(url.includes('/schedules')
      ? { format: 'classic_rooms', can_create: true, limits: { one_per_day: true, same_day_gap_h: 3, enabled: true, frequency: ['weekly'] },
          schedules: [{ id: 'mon', enabled: true, days: ['mon'], time: '18:00', rooms: [] }], quiet_hours: [] } : [])) as HomeAssistant['fetchWithAuth'];
    const el = await mountCard({ entity: 'vacuum.a', default_tab: 'plan' }, hass);
    await flush(40);
    const q = (s: string) => el.shadowRoot!.querySelector<HTMLElement>(s)!;
    q('[data-plan-new]').click(); await flush();
    q('[data-plan-day="mon"]').click(); await flush();          // 09:00, nine hours before
    expect(q('[data-plan-same-day="keep"]').getAttribute('aria-pressed')).toBe('true');
    q('[data-plan-same-day="replace"]').click(); await flush();
    q('[data-plan-save]').click(); await flush(40);
    expect(calls).toEqual([{ entity_id: 'vacuum.a', days: ['mon'], time: '09:00:00', replace_day: true }]);
  });
});
