// @vitest-environment happy-dom
/**
 * plan-zone.ts — v3.4: the Plan tab, built like a phone's alarm list.
 */
import { describe, it, expect } from 'vitest';
import { makeHass, st, baseConfig, defaultCaps } from '../helpers';
import { toHtml } from '../lit-string';
import { renderPlanZone, orderedWeek, daysText, clock, whenText, whatText, PlanProps } from '../../src/zones/plan-zone';
import { planRows, rowKey, draftFor } from '../../src/schedules';
import type { PlanDraft, Weekday } from '../../src/schedules';
import { render } from 'lit-html';
import type { Plan, PlanSet } from '../../src/schedules';

const n = 'robo';
const NOW = Date.parse('2026-12-06T12:00:00Z');   // a Sunday
const plan = (over: Partial<Plan> = {}): Plan => ({
  id: 'p1', enabled: true, name: null, days: ['mon', 'fri'], time: '09:00', frequency: null,
  rooms: null, mode: null, padWetness: null, switchId: null, nextRun: null, ...over,
});
const set = (plans: Plan[], over: Partial<PlanSet> = {}): PlanSet =>
  ({ source: 'calendar', format: null, canCreate: false, cannotCreateReason: null, limits: null, plans, quietHours: [], ...over });

function props(over: Partial<PlanProps> = {}, states: Record<string, ReturnType<typeof st>> = {}): PlanProps {
  const hass = makeHass({ [`vacuum.${n}`]: st('docked', { friendly_name: 'Robo' }), ...states });
  hass.language = 'en-GB';
  hass.config = { ...(hass.config ?? {}), time_zone: 'UTC' } as typeof hass.config;
  return { hass, config: baseConfig, caps: defaultCaps, n, lang: 'en', set: set([plan()]), loading: false, error: false,
    firstWeekday: 1, robotLabel: 'Robo', pending: () => false, now: NOW, ...over };
}
const out = (p: PlanProps) => toHtml(renderPlanZone(p) as never);
/** The opening tag of the button carrying `attr` (attribute order is lit's). */
const button = (html: string, attr: string) => html.match(new RegExp(`<button[^>]*${attr}[^>]*>`))?.[0] ?? '';

describe('when next', () => {
  it('today, tomorrow, a weekday this week, in Home Assistant\'s time zone', () => {
    expect(whenText(new Date('2026-12-06T18:00:00Z'), 'en-GB', 'UTC', NOW)).toBe('Today, 18:00');
    expect(whenText(new Date('2026-12-07T08:30:00Z'), 'en-GB', 'UTC', NOW)).toBe('Tomorrow, 08:30');
    expect(whenText(new Date('2026-12-07T08:30:00Z'), 'de', 'UTC', NOW)).toBe('Morgen, 08:30');
    expect(whenText(new Date('2026-12-09T08:30:00Z'), 'en-GB', 'UTC', NOW)).toBe('Wednesday, 08:30');
    // 23:30 UTC on Sunday is already Monday in Tokyo: tomorrow there.
    expect(whenText(new Date('2026-12-06T23:30:00Z'), 'en-GB', 'Asia/Tokyo', NOW)).toBe('Tomorrow, 08:30');
  });
  it('the summary says when next from next_clean', () =>
    expect(out(props({}, { [`sensor.${n}_next_clean`]: st('2026-12-07T08:30:00Z') }))).toContain('Tomorrow, 08:30'));
  it('nothing planned says so', () => expect(out(props())).toContain('None planned'));
});

describe('the schedule switch (Classic: one schedule)', () => {
  const hold = (on: boolean, source?: string) => ({
    [`switch.${n}_schedule_hold`]: st(on ? 'on' : 'off'),
    [`binary_sensor.${n}_schedule_hold_active`]: st(on ? 'on' : 'off', source ? { source } : {}),
    [`sensor.${n}_next_clean`]: st('2026-12-07T08:30:00Z'),
  });
  it('a real switch, on while the schedule runs; it goes through the hold handler', () => {
    const html = out(props({}, hold(false)));
    const b = button(html, 'data-hold-action="toggle"');
    expect(b).toContain('role="switch"');
    expect(b).toContain('aria-checked="true"');
    expect(b).toContain('aria-labelledby="rpc-plan-master"');
    expect(b).not.toContain('disabled');
    expect(html).toContain('>Schedule<');
  });
  it('paused: the switch is off and the next run says the robot does not start by itself', () => {
    const html = out(props({}, hold(true, 'manual')));
    expect(button(html, 'data-hold-action')).toContain('aria-checked="false"');
    expect(html).toContain('Paused — the robot does not start by itself');
    expect(html).not.toContain('Tomorrow, 08:30');
  });
  it('paused by presence: explained, and not switchable here', () => {
    const html = out(props({}, hold(true, 'presence_manager')));
    expect(html).toContain('Paused while someone is home');
    expect(html).toContain('controlled automatically');
    expect(button(html, 'data-hold-action')).toContain('disabled');
  });
  it('the switch waits while its command runs', () =>
    expect(button(out(props({ pending: k => k === 'hold' }, hold(false))), 'data-hold-action')).toContain('disabled'));
  it('a robot without the hold switch (Prime) has none', () =>
    expect(out(props())).not.toContain('data-hold-action'));
});

describe('the plans, like alarms', () => {
  it('the week starts on the user\'s first weekday', () => {
    expect(orderedWeek(1)[0]).toBe('mon');
    expect(orderedWeek(0)).toEqual(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
  });
  it('time large, seven day dots with the plan\'s days filled, the days in words for a screen reader', () => {
    const html = out(props());
    expect(html).toContain('<span class="rpc-plan-time">09:00</span>');
    expect(html.match(/class="rpc-plan-dot[ "]/g)?.length).toBe(7);
    expect(html.match(/rpc-plan-dot--on/g)?.length).toBe(2);
    expect(html).toContain('<span class="rpc-visually-hidden">Mon, Fri</span>');
  });
  it('Classic entries at one time are one row: 08:30 · Mon Wed Fri', () => {
    const rows = planRows(set([plan({ id: 'mon', days: ['mon'], time: '08:30' }), plan({ id: 'wed', days: ['wed'], time: '08:30' }),
      plan({ id: 'fri', days: ['fri'], time: '08:30' }), plan({ id: 'sat', days: ['sat'], time: '10:00' })]));
    expect(rows.map(r => [r.time, r.days])).toEqual([['08:30', ['mon', 'wed', 'fri']], ['10:00', ['sat']]]);
  });
  it('a plan with its own switch stays its own row', () =>
    expect(planRows(set([plan({ id: 'a', switchId: 'switch.a' }), plan({ id: 'b', switchId: 'switch.b' })]))).toHaveLength(2));
  it('what it cleans and how often; no rooms is the whole home; a switch name without the robot\'s', () => {
    expect(out(props({ set: set([plan({ rooms: [{ id: '1', name: 'Kitchen', kind: 'room' }, { id: '2', name: 'Hall', kind: 'room' }] })]) }))).toContain('Kitchen, Hall');
    expect(out(props({ set: set([plan({ rooms: [], frequency: 'bi_weekly' })]) }))).toContain('Whole home · every other week');
    expect(out(props({ set: set([plan({ name: 'Robo Schedule – Kitchen, Hall Mon, Fri 09:00' })]) }))).toContain('>Kitchen, Hall Mon, Fri<');
    expect(whatText(plan({ name: 'Robo Zeitplan – Küche Mo 9:00' }), 'de', 'Robo')).toBe('Küche Mo');
    expect(whatText(plan({ name: 'Robo Schedule – 09:00 AM' }), 'en', 'Robo')).toBe('');
  });
  it('every day, Monday to Friday and weekends in words', () => {
    expect(daysText(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], 'en', 'en-GB', 1)).toBe('Every day');
    expect(daysText(['mon', 'tue', 'wed', 'thu', 'fri'], 'en', 'en-GB', 1)).toBe('Mon–Fri');
    expect(daysText(['sat', 'sun'], 'en', 'en-GB', 1)).toBe('Weekends');
    expect(daysText(['sun', 'wed'], 'en', 'en-GB', 0)).toBe('Sun, Wed');
  });
  it('a Prime plan has its own switch through the card\'s switch handler; off is faint', () => {
    const sw = 'switch.robo_schedule_01abc';
    const on = out(props({ set: set([plan({ switchId: sw })]) }, { [sw]: st('on') }));
    expect(on).toContain(`data-switch-entity="${sw}"`);
    expect(button(on, 'data-switch-entity')).toContain('aria-checked="true"');
    expect(button(on, 'data-switch-entity')).toContain('aria-labelledby="rpc-plan-p1"');
    const off = out(props({ set: set([plan({ switchId: sw })]) }, { [sw]: st('off') }));
    expect(off).toContain('rpc-plan-row rpc-plan-off');
  });
  it('the plan switch waits while its command runs, and says so when unavailable', () => {
    const sw = 'switch.robo_schedule_01abc';
    expect(button(out(props({ set: set([plan({ switchId: sw })]), pending: k => k === `switch:${sw}` }, { [sw]: st('on') })), 'data-switch-entity')).toContain('disabled');
    const away = out(props({ set: set([plan({ switchId: sw })]) }, { [sw]: st('unavailable') }));
    expect(away).toContain('Unavailable');
    expect(away).not.toContain('data-switch-entity');
    expect(button(out(props({ set: set([plan({ switchId: sw })]) }, { [sw]: st('on') })), 'data-switch-entity')).not.toContain('disabled');
  });
  it('no plan: where to make one', () =>
    expect(out(props({ set: set([]) }))).toContain('No plan. Create one in the iRobot app'));
  it('quiet hours, a switched-off window struck through', () => {
    const html = out(props({ set: set([], { quietHours: [{ start: '22:00', end: '07:00', enabled: true }, { start: '12:00', end: '13:00', enabled: false }] }) }));
    expect(html).toContain('Quiet hours');
    expect(html).toContain('22:00–07:00');
    expect(html).toContain('rpc-plan-quiet-window rpc-plan-off');
  });
  it('time on the user\'s clock: 08:30 on 24 hours, 8:30 AM on 12', () => {
    expect(clock('08:30', 'en-GB')).toBe('08:30');
    expect(clock('08:30', 'de')).toBe('08:30');
    expect(clock('08:30', 'en-US')).toMatch(/^8:30\s?AM$/);
  });
});

describe('good times to clean (the 3.3 schedule section)', () => {
  it('the likely window with ~, invalid or unknown ones left out', () => {
    expect(out(props({}, { [`sensor.${n}_next_likely_clean_window`]: st('2026-12-09T11:00:00Z') }))).toMatch(/Next likely window[\s\S]*~/);
    expect(out(props({}, { [`sensor.${n}_next_likely_clean_window`]: st('not-a-date') }))).not.toContain('Next likely window');
    expect(out(props({}, { [`sensor.${n}_next_likely_clean_window`]: st('unknown') }))).not.toContain('Good times');
  });
  it('the best window with ★ where the robot has it', () => {
    const s = { [`sensor.${n}_optimal_clean_window`]: st('2026-12-09T10:30:00Z') };
    expect(out(props({ caps: { ...defaultCaps, hasOptimalWindow: true } }, s))).toMatch(/Optimal window[\s\S]*★/);
    expect(out(props({}, s))).not.toContain('Optimal window');
  });
  it('cleans and opportunities this week; nothing for unknown or not a number', () => {
    const a = (o: string, u: string, attrs = {}) => ({ [`sensor.${n}_presence_clean_opportunities_7d`]: st(o), [`sensor.${n}_presence_clean_utilisation_7d`]: st(u, attrs) });
    expect(out(props({}, a('7', '71', { cleans_7d: 5 })))).toContain('5 cleans · 7 opportunities this week');
    expect(out(props({}, a('1', '100')))).toContain('1 opportunity this week');
    expect(out(props({}, a('unknown', '71')))).not.toContain('opportunit');
    expect(out(props({}, a('error', 'error')))).not.toContain('NaN');
  });
  it('the people in presence_entities, home or away', () => {
    const html = out(props({ config: { ...baseConfig, presence_entities: ['person.anna', 'person.ben', 'person.gone'] } },
      { 'person.anna': st('home', { friendly_name: 'Anna Smith' }), 'person.ben': st('not_home', { friendly_name: 'Ben' }) }));
    expect(html).toMatch(/Anna[\s\S]*home/);
    expect(html).toMatch(/Ben[\s\S]*away/);
    expect(html).not.toContain('Smith');
  });
});

describe('loading', () => {
  it('while it loads, and when it failed with a way to try again', () => {
    expect(out(props({ set: null, loading: true }))).toContain('Loading plans');
    const failed = out(props({ set: null, error: true }));
    expect(failed).toContain('The plans could not be loaded.');
    expect(failed).toContain('data-plan-retry');
  });
});

// ── b3: changing plans (Z4, Z6) ───────────────────────────────────────────
describe('b3: the editor', () => {
  const LIM = { onePerDay: true, enabled: false, rooms: false, frequency: ['weekly'], name: false, padWetness: false };
  const legacy = set([plan({ id: 'mon', days: ['mon'], time: '08:30' }), plan({ id: 'wed', days: ['wed'], time: '08:30' }),
    plan({ id: 'sat', days: ['sat'], time: '10:00' })], { source: 'integration', format: 'classic_legacy', canCreate: true, limits: LIM });
  const draft = (over: Partial<PlanDraft> = {}): PlanDraft =>
    ({ ...draftFor(planRows(legacy).find(r => rowKey(r) === 'mon,wed')!), ...over });
  const dom = (p: PlanProps) => { const d = document.createElement('div'); render(renderPlanZone(p), d); return d; };

  it('with Roomba+ 4.9 a row opens its editor; over the calendar it does not', () => {
    const html = out(props({ set: legacy }));
    expect(button(html, 'data-plan-edit="mon,wed"')).toContain('aria-expanded="false"');
    expect(html).toContain('data-plan-new');
    expect(out(props())).not.toContain('data-plan-edit');
    expect(out(props())).not.toContain('data-plan-new');
  });

  it('the editor: time, the days as toggles in week order, the Classic rule, Save only after a change', () => {
    const d = dom(props({ set: legacy, draft: draft() }));
    expect(d.querySelector('[data-plan-edit="mon,wed"]')!.getAttribute('aria-expanded')).toBe('true');
    expect((d.querySelector('[data-plan-time]') as HTMLInputElement).value).toBe('08:30');
    const days = [...d.querySelectorAll('[data-plan-day]')];
    expect(days.map(b => b.getAttribute('data-plan-day'))).toEqual(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
    expect(days.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.getAttribute('aria-label'))).toEqual(['Monday', 'Wednesday']);
    expect(d.textContent).toContain('One run a day');
    expect((d.querySelector('[data-plan-save]') as HTMLButtonElement).disabled).toBe(true);
    expect((dom(props({ set: legacy, draft: draft({ time: '09:00' }) })).querySelector('[data-plan-save]') as HTMLButtonElement).disabled).toBe(false);
    // On a Sunday-first week the days start on Sunday.
    expect([...dom(props({ set: legacy, draft: draft(), firstWeekday: 0 })).querySelectorAll('[data-plan-day]')][0].getAttribute('data-plan-day')).toBe('sun');
  });

  it('a day another plan has is named before saving, and Save says it replaces', () => {
    const d = dom(props({ set: legacy, draft: draft({ days: ['mon', 'wed', 'sat'] }) }));
    expect(d.querySelector('.rpc-plan-warn')!.textContent).toBe('Taken from other plans: Sat 10:00');
    expect(d.querySelector('[data-plan-save]')!.textContent).toBe('Replace and save');
  });

  it('delete asks on the first tap; a refusal shows in the editor; a new plan has no delete', () => {
    expect(dom(props({ set: legacy, draft: draft() })).querySelector('[data-plan-delete]')!.textContent).toBe('Delete');
    expect(dom(props({ set: legacy, draft: draft(), deleteArmed: true })).querySelector('[data-plan-delete]')!.textContent).toBe('Really delete?');
    expect(dom(props({ set: legacy, draft: draft({ time: '09:00' }), writeError: 'Monday belongs to another schedule' }))
      .querySelector('.rpc-plan-editor [role="alert"]')!.textContent).toBe('Monday belongs to another schedule');
    const fresh = dom(props({ set: legacy, draft: draftFor(null) }));
    expect(fresh.querySelector('[data-plan-delete]')).toBeNull();
    expect(fresh.querySelector('[data-plan-new]')).toBeNull();     // the editor is open in its place
    expect(fresh.querySelector('.rpc-plan-editor')!.getAttribute('aria-label')).toBe('New plan');
  });

  it('on/off in the editor only where the format keeps it per plan without its own switch (classic_rooms)', () => {
    const rooms = set([plan({ id: 'fri', days: ['fri'], enabled: false })], { source: 'integration', format: 'classic_rooms', canCreate: true, limits: { ...LIM, enabled: true } });
    const r = draftFor(planRows(rooms)[0]);
    expect(dom(props({ set: rooms, draft: r })).querySelector('[data-plan-enabled]')!.getAttribute('aria-checked')).toBe('false');
    expect(dom(props({ set: legacy, draft: draft() })).querySelector('[data-plan-enabled]')).toBeNull();
  });

  it('Prime without a plan to start from: no New plan, the app makes the first', () => {
    const prime = set([], { source: 'integration', format: 'prime', canCreate: false, cannotCreateReason: 'no_template', limits: { ...LIM, onePerDay: false } });
    const html = out(props({ set: prime }));
    expect(html).not.toContain('data-plan-new');
    expect(html).toContain('Create one in the iRobot app');
  });

  it('review #10: a row\'s button holds only phrasing content (spans)', () => {
    const b = dom(props({ set: legacy })).querySelector('[data-plan-edit="mon,wed"]')!;
    expect(b.querySelectorAll('div')).toHaveLength(0);
  });

  it('review #1: a day taken from a plan that is off says so', () => {
    const rooms = set([plan({ id: 'fri', days: ['fri'], time: '08:00' }), plan({ id: 'sat', days: ['sat'], time: '10:00', enabled: false })],
      { source: 'integration', format: 'classic_rooms', canCreate: true, limits: { ...LIM, enabled: true } });
    const d = { ...draftFor(planRows(rooms)[0]), days: ['fri', 'sat'] as Weekday[] };
    expect(dom(props({ set: rooms, draft: d })).querySelector('.rpc-plan-warn')!.textContent).toBe('Taken from other plans: Sat 10:00 (Off)');
  });

  it('review #2 and #6: a new Prime plan says it cleans what a plan of yours cleans, and that a presence pause does not hold it', () => {
    const prime = set([plan({ id: 'A', switchId: 'switch.robo_schedule_a' })], { source: 'integration', format: 'prime', canCreate: true,
      limits: { ...LIM, onePerDay: false, rooms: true, enabled: true }, hold: { on: true, byPresence: true } });
    const text = dom(props({ set: prime, draft: draftFor(null) })).querySelector('.rpc-plan-editor')!.textContent!;
    expect(text).toContain('cleans what one of your plans cleans');
    expect(text).toContain('A new plan is not part of that pause');
    const calm = dom(props({ set: { ...prime, hold: { on: false, byPresence: false } }, draft: draftFor(null) })).querySelector('.rpc-plan-editor')!.textContent!;
    expect(calm).not.toContain('pause');
  });

  it('review #3: several Prime robots — the plans are shown, not changed, and the card says why', () => {
    const prime = set([plan({ id: 'A', switchId: 'switch.robo_schedule_a' })], { source: 'integration', format: 'prime', canCreate: true,
      limits: { ...LIM, onePerDay: false, rooms: true, enabled: true } });
    const html = out(props({ set: prime, severalPrime: true }));
    expect(html).not.toContain('data-plan-edit');
    expect(html).not.toContain('data-plan-new');
    expect(html).toContain('With several Prime robots, change plans in the iRobot app');
    expect(out(props({ set: prime }))).toContain('data-plan-edit');
    // Classic robots are their own: several Prime robots change nothing there.
    expect(out(props({ set: legacy, severalPrime: true }))).toContain('data-plan-edit');
  });

  it('I30: another robot\'s plan says whose it is, does not open and its switch is off-limits; this robot\'s opens', () => {
    const L = { ...LIM, onePerDay: false, rooms: true, enabled: true };
    const prime = set([
      plan({ id: 'A', switchId: 'switch.robo_schedule_a', robot: 'own' }),
      plan({ id: 'B', time: '11:00', switchId: 'switch.robo_schedule_b', robot: 'other', robotEntity: 'vacuum.upstairs' }),
      plan({ id: 'C', time: '12:00', switchId: 'switch.robo_schedule_c', robot: 'other', robotEntity: null }),
      plan({ id: 'H', time: '13:00', switchId: 'switch.robo_schedule_h', robot: 'household' }),
    ], { source: 'integration', format: 'prime', canCreate: true, limits: L });
    const sw = { 'switch.robo_schedule_a': st('on'), 'switch.robo_schedule_b': st('on'), 'switch.robo_schedule_c': st('on'), 'switch.robo_schedule_h': st('on') };
    const d = dom(props({ set: prime, severalPrime: true }, { 'vacuum.upstairs': st('docked', { friendly_name: 'Upstairs' }), ...sw }));
    expect([...d.querySelectorAll('[data-plan-edit]')].map(b => b.getAttribute('data-plan-edit'))).toEqual(['A', 'H']);
    expect(d.textContent).toContain('Belongs to Upstairs');
    expect(d.textContent).toContain('Belongs to another robot');
    expect((d.querySelector('[data-switch-entity="switch.robo_schedule_b"]') as HTMLButtonElement).disabled).toBe(true);
    expect((d.querySelector('[data-switch-entity="switch.robo_schedule_a"]') as HTMLButtonElement).disabled).toBe(false);
    expect(d.textContent).not.toContain('With several Prime robots');
    expect(d.querySelector('[data-plan-new]')).not.toBeNull();
  });

  // Decision 9.12.: follow Roomba+ 4.9.0b2 — `null` is "not provably
  // another robot's", and the integration allows changing it.
  it('several Prime robots: null (not provably another robot\'s) opens like the integration allows; no field (4.9.0b1) is only shown', () => {
    const L = { ...LIM, onePerDay: false, rooms: true, enabled: true };
    const unknown = set([plan({ id: 'N', robot: null }), plan({ id: 'H', time: '13:00', robot: 'household' })],
      { source: 'integration', format: 'prime', canCreate: true, limits: L });
    const d = dom(props({ set: unknown, severalPrime: true }));
    expect([...d.querySelectorAll('[data-plan-edit]')].map(b => b.getAttribute('data-plan-edit'))).toEqual(['N', 'H']);
    expect(d.textContent).not.toContain('With several Prime robots');
    // Review b4 #3: a new plan starts from one of this robot's plans —
    // without one that is surely its own, none here.
    expect(d.querySelector('[data-plan-new]')).toBeNull();
    const withOwn = set([...unknown.plans, plan({ id: 'O', time: '14:00', robot: 'own' })], { source: 'integration', format: 'prime', canCreate: true, limits: L });
    expect(dom(props({ set: withOwn, severalPrime: true })).querySelector('[data-plan-new]')).not.toBeNull();
    // A `null` plan keeps its rooms: it may be on another robot's map.
    const roomy = set([plan({ id: 'N', robot: null, rooms: [{ id: 'm1/1', name: 'Kitchen', kind: 'room' }] })],
      { source: 'integration', format: 'prime', canCreate: true, limits: L });
    const opts = [{ name: 'Kitchen', kind: 'room' as const, map: 'Ground' }, { name: 'Hall', kind: 'room' as const, map: 'Ground' }];
    const open = (several: boolean) => dom(props({ set: roomy, severalPrime: several, draft: draftFor(planRows(roomy)[0]), planRooms: opts, mapCount: 1 }));
    expect([...open(true).querySelectorAll('[data-plan-room]')].map(b => b.getAttribute('data-plan-room'))).toEqual(['Kitchen']);
    expect([...open(false).querySelectorAll('[data-plan-room]')].map(b => b.getAttribute('data-plan-room'))).toEqual(['Kitchen', 'Hall']);
    // Roomba+ 4.9.0b1: no field at all — shown, not changed, and said why.
    const old = set([plan({ id: 'A' })], { source: 'integration', format: 'prime', canCreate: true, limits: L });
    const o = dom(props({ set: old, severalPrime: true }));
    expect(o.querySelector('[data-plan-edit]')).toBeNull();
    expect(o.querySelector('[data-plan-new]')).toBeNull();
    expect(o.textContent).toContain('With several Prime robots');
    // One Prime robot: no lock either way.
    expect(dom(props({ set: old })).querySelectorAll('[data-plan-edit]')).toHaveLength(1);
    // Review 2 #9: no plans, nothing to explain.
    expect(dom(props({ set: { ...old, plans: [] }, severalPrime: true })).textContent).not.toContain('With several Prime robots');
  });

  it('review #5: a refusal whose editor closed shows above the plans', () => {
    const d = dom(props({ set: legacy, note: { kind: 'error', message: 'This schedule no longer exists' } }));
    expect(d.querySelector('.rpc-plan-result[role="alert"]')!.textContent).toBe('This schedule no longer exists');
    expect(out(props({ set: legacy, note: { kind: 'saved', what: 'Kitchen, Hall' } }))).toContain('Saved — cleans Kitchen, Hall.');
  });

  it('Z6: what the robot stored, above the plans, when it is not what was asked', () => {
    expect(out(props({ set: legacy, note: { kind: 'differs', time: '09:30', days: ['mon'] } }))).toContain('The robot saved: 09:30 · Mon');
    expect(out(props({ set: legacy, note: { kind: 'unconfirmed' } }))).toContain('The robot has not confirmed it yet');
    expect(out(props({ set: legacy, note: { kind: 'saved' } }))).toContain('>Saved.<');
  });
});

describe('b4: the Prime fields in the editor', () => {
  const L = { onePerDay: false, enabled: true, rooms: true, frequency: ['weekly', 'bi_weekly', 'monthly', 'once'], name: true, padWetness: true };
  const prime = set([plan({ id: 'A', name: 'Morning', rooms: [{ id: 'm1/1', name: 'Kitchen', kind: 'room' }], padWetness: 2, frequency: 'weekly', switchId: 'switch.robo_schedule_a' }),
    plan({ id: 'W', time: '12:00', rooms: [], switchId: 'switch.robo_schedule_w' })], { source: 'integration', format: 'prime', canCreate: true, limits: L });
  const rooms = [{ name: 'Kitchen', kind: 'room' as const, map: 'Ground' }, { name: 'Hall', kind: 'room' as const, map: 'Ground' },
    { name: 'Attic', kind: 'room' as const, map: 'Upstairs' }];
  const dom = (p: PlanProps) => { const d = document.createElement('div'); render(renderPlanZone(p), d); return d; };
  const draftA = () => draftFor(planRows(prime).find(r => rowKey(r) === 'A')!);

  const ground = rooms.slice(0, 2);
  it('one map: its rooms, picked ones numbered in order; how often; wetness; name', () => {
    const d = dom(props({ set: prime, draft: draftA(), planRooms: ground, mapCount: 1, wetnessLevels: 3 }));
    const picks = [...d.querySelectorAll('[data-plan-room]')];
    expect(picks.map(b => b.getAttribute('data-plan-room'))).toEqual(['Kitchen', 'Hall']);
    expect(picks[0].getAttribute('aria-pressed')).toBe('true');
    // The number is seen; a screen reader hears the name, then the place.
    expect(picks[0].querySelector('[aria-hidden="true"]')!.textContent).toBe('1');
    expect(picks[0].textContent).toBe('1Kitchen, 1');
    expect([...d.querySelectorAll('[data-plan-freq]')].map(b => b.textContent)).toEqual(['Weekly', 'Every other week', 'Monthly', 'Once']);
    expect(d.querySelector('[data-plan-freq="weekly"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(d.querySelector('[data-plan-wet="2"]')!.getAttribute('aria-pressed')).toBe('true');
    expect((d.querySelector('[data-plan-name]') as HTMLInputElement).value).toBe('Morning');
  });
  // Review b4 #1, b4-2 B1: Roomba+ places a room sent by name on the
  // plan's map by its number, and its names are one table for all maps —
  // with several maps a room of another floor, or one of two rooms of the
  // same name, would become another room. So none are added there.
  it('several maps: no rooms added, the plan keeps its own', () => {
    const names = (p: PlanProps) => [...dom(p).querySelectorAll('[data-plan-room]')].map(b => b.getAttribute('data-plan-room'));
    // The robot downstairs, the plan upstairs, both floors with a Bathroom.
    const up = set([plan({ id: 'U', rooms: [{ id: 'up/4', name: 'Bathroom', kind: 'room' }], switchId: 'switch.robo_schedule_u' })],
      { source: 'integration', format: 'prime', canCreate: true, limits: L });
    const downstairs = [{ name: 'Bathroom', kind: 'room' as const, map: 'Ground' }, { name: 'Kitchen', kind: 'room' as const, map: 'Ground' }];
    const p = props({ set: up, draft: draftFor(planRows(up)[0]), planRooms: downstairs, mapCount: 2 });
    expect(names(p)).toEqual(['Bathroom']);
    expect(dom(p).textContent).toContain('Rooms can’t be added to this plan here');
    // Map count not known (the map select is unavailable or has not read the maps).
    expect(names(props({ set: prime, draft: draftA(), planRooms: ground, mapCount: null }))).toEqual(['Kitchen']);
  });
  // Review b4-2 S1: the map select reads the maps once — a later map shows
  // first in the plans' room ids or in the room list.
  it('one map listed, but a second in the plans or the room list: none added', () => {
    const names = (p: PlanProps) => [...dom(p).querySelectorAll('[data-plan-room]')].map(b => b.getAttribute('data-plan-room'));
    const two = set([...prime.plans, plan({ id: 'B', time: '15:00', rooms: [{ id: 'm2/1', name: 'Attic', kind: 'room' }], switchId: 'switch.robo_schedule_b' })],
      { source: 'integration', format: 'prime', canCreate: true, limits: L });
    expect(names(props({ set: two, draft: draftFor(planRows(two).find(r => rowKey(r) === 'A')!), planRooms: ground, mapCount: 1 }))).toEqual(['Kitchen']);
    expect(names(props({ set: prime, draft: draftA(), planRooms: rooms, mapCount: 1 }))).toEqual(['Kitchen']);
    // Map names not known: one map in the plans and one listed is enough.
    expect(names(props({ set: prime, draft: draftA(), planRooms: ground.map(r => ({ ...r, map: null })), mapCount: 1 }))).toEqual(['Kitchen', 'Hall']);
  });
  // Review b4-2 N3: the home's plan may be on another robot's map, where
  // this robot's room numbers are other rooms.
  it('several Prime robots: rooms added only to this robot\'s own plans', () => {
    const owned = (robot: Plan['robot']) => {
      const s2 = set([plan({ id: 'A', robot, rooms: [{ id: 'm1/1', name: 'Kitchen', kind: 'room' }], switchId: 'switch.robo_schedule_a' })],
        { source: 'integration', format: 'prime', canCreate: true, limits: L });
      return [...dom(props({ set: s2, severalPrime: true, draft: draftFor(planRows(s2)[0]), planRooms: ground, mapCount: 1 }))
        .querySelectorAll('[data-plan-room]')].map(b => b.getAttribute('data-plan-room'));
    };
    expect(owned('own')).toEqual(['Kitchen', 'Hall']);
    expect(owned('household')).toEqual(['Kitchen']);
    expect(owned(null)).toEqual(['Kitchen']);
  });
  // Review b4-2 N5, N6: a room keeps its place when taken out, and two
  // rooms of one name are two buttons, each by its id.
  it('the plan\'s rooms keep their place; two of one name are told apart by id', () => {
    const two = set([plan({ id: 'T', rooms: [{ id: 'm1/3', name: 'Bath', kind: 'room' }, { id: 'm1/1', name: 'Kitchen', kind: 'room' }, { id: 'm1/4', name: 'Bath', kind: 'room' }],
      switchId: 'switch.robo_schedule_t' })], { source: 'integration', format: 'prime', canCreate: true, limits: L });
    const d0 = draftFor(planRows(two)[0]);
    const without = { ...d0, more: { ...d0.more, rooms: d0.more.rooms.filter(r => r.id !== 'm1/3') } };
    const b = [...dom(props({ set: two, draft: without, planRooms: ground, mapCount: 1 })).querySelectorAll('[data-plan-room]')] as HTMLElement[];
    expect(b.map(x => [x.dataset.planRoom, x.dataset.planRoomId ?? null, x.getAttribute('aria-pressed')])).toEqual([
      ['Bath', 'm1/3', 'false'], ['Kitchen', 'm1/1', 'true'], ['Bath', 'm1/4', 'true'], ['Hall', null, 'false']]);
  });
  it('a room taken out can be put back, where no others can be added', () => {
    const upstairsOnly = [{ name: 'Attic', kind: 'room' as const, map: 'Upstairs' }];
    const a = draftA();
    const d = dom(props({ set: prime, draft: { ...a, more: { ...a.more, rooms: [] } }, planRooms: upstairsOnly, mapCount: 2 }));
    const kitchen = d.querySelector('[data-plan-room="Kitchen"]') as HTMLButtonElement;
    expect(kitchen.getAttribute('aria-pressed')).toBe('false');
    expect(kitchen.disabled).toBe(false);
  });
  // Review b4 #2: a zone by name is found only among the last command's.
  it('zones: only those the plan has', () => {
    const withZone = [...rooms.slice(0, 2), { name: 'Rug', kind: 'zone' as const, map: 'Ground' }, { name: 'Sofa', kind: 'zone' as const, map: 'Ground' }];
    const zp = set([plan({ id: 'Z', rooms: [{ id: 'm1/1', name: 'Kitchen', kind: 'room' }, { id: 'm1/zid_3', name: 'Rug', kind: 'zone' }], switchId: 'switch.robo_schedule_z' })],
      { source: 'integration', format: 'prime', canCreate: true, limits: L });
    const d = dom(props({ set: zp, draft: draftFor(planRows(zp)[0]), planRooms: withZone, mapCount: 1 }));
    // The plan's own first, in its order; then the rooms offered.
    expect([...d.querySelectorAll('[data-plan-room]')].map(b => b.getAttribute('data-plan-room'))).toEqual(['Kitchen', 'Rug', 'Hall']);
  });
  it('a room without a name shows as its number, not its id', () => {
    const np = set([plan({ id: 'U', rooms: [{ id: 'm1/12', name: 'm1/12', kind: 'room' }], switchId: 'switch.robo_schedule_u' })],
      { source: 'integration', format: 'prime', canCreate: true, limits: L });
    const b = dom(props({ set: np, draft: draftFor(planRows(np)[0]), planRooms: [], mapCount: 1 })).querySelector('[data-plan-room]')!;
    expect(b.textContent).toContain('#12');
    expect(b.textContent).not.toContain('m1/');
  });
  // Review b4-2 N1: a real name with a slash stays a name.
  it('a room named with a slash keeps its name; an unnamed zone shows its number', () => {
    const np = set([plan({ id: 'U', rooms: [{ id: 'm1/7', name: 'Kids/Guest', kind: 'room' }, { id: 'm1/zid_3', name: 'm1/zid_3', kind: 'zone' }], switchId: 'switch.robo_schedule_u' })],
      { source: 'integration', format: 'prime', canCreate: true, limits: L });
    const t = [...dom(props({ set: np, draft: draftFor(planRows(np)[0]), planRooms: [], mapCount: 1 })).querySelectorAll('[data-plan-room]')]
      .map(b => b.textContent!.replace(/^\d/, '').replace(/, \d$/, ''));
    expect(t).toEqual(['Kids/Guest', '#3']);
  });
  // Review b4-2 N4: Save goes off with the last room — the editor says why.
  it('the last room taken out: Save is off and the editor says a plan keeps one', () => {
    const a = draftA();
    const d = dom(props({ set: prime, draft: { ...a, more: { ...a.more, rooms: [] } }, planRooms: ground, mapCount: 1 }));
    expect(d.textContent).toContain('A plan with rooms keeps at least one.');
    expect((d.querySelector('[data-plan-save]') as HTMLButtonElement).disabled).toBe(true);
    expect(dom(props({ set: prime, draft: a, planRooms: ground, mapCount: 1 })).textContent).not.toContain('keeps at least one');
  });
  it('a whole-home plan stays one: no room picks', () => {
    const w = draftFor(planRows(prime).find(r => rowKey(r) === 'W')!);
    const d = dom(props({ set: prime, draft: w, planRooms: rooms, mapCount: 1 }));
    expect(d.querySelector('[data-plan-room]')).toBeNull();
    expect(d.textContent).toContain('rooms can’t be added to it here');
  });
  it('a new plan: rooms only with one map and a plan with rooms; the template hint only until a room is picked', () => {
    const fresh = draftFor(null);
    const one = rooms.map(r => ({ ...r, map: null }));
    const d = dom(props({ set: prime, draft: fresh, planRooms: one, mapCount: 1 }));
    expect([...d.querySelectorAll('[data-plan-room]')].map(b => b.getAttribute('data-plan-room'))).toEqual(['Kitchen', 'Hall', 'Attic']);
    expect(d.textContent).toContain('cleans what one of your plans cleans');
    const picked = dom(props({ set: prime, draft: { ...fresh, more: { ...fresh.more, rooms: [{ name: 'Attic', id: null }] } }, planRooms: one, mapCount: 1 }));
    expect(picked.textContent).not.toContain('cleans what one of your plans cleans');
    // Several maps: which floor the new plan is on is not known.
    expect(dom(props({ set: prime, draft: fresh, planRooms: rooms, mapCount: 2 })).querySelector('[data-plan-room]')).toBeNull();
    // Review b4 #4: only whole-home plans — Roomba+ refuses rooms on a copy of one.
    const whole = set([plan({ id: 'W', rooms: [], switchId: 'switch.robo_schedule_w' })], { source: 'integration', format: 'prime', canCreate: true, limits: L });
    expect(dom(props({ set: whole, draft: fresh, planRooms: one, mapCount: 1 })).querySelector('[data-plan-room]')).toBeNull();
  });
  // Review b4 #6: wetness only where the plan mops, up to the robot's levels.
  it('wetness: where the plan mops, up to the robot\'s levels', () => {
    const wet = (over: Partial<Plan>, levels: number) => {
      const s2 = set([plan({ id: 'A', rooms: [{ id: 'm1/1', name: 'Kitchen', kind: 'room' }], padWetness: 2, switchId: 'switch.robo_schedule_a', ...over })],
        { source: 'integration', format: 'prime', canCreate: true, limits: L });
      return [...dom(props({ set: s2, draft: draftFor(planRows(s2)[0]), planRooms: rooms, mapCount: 1, wetnessLevels: levels }))
        .querySelectorAll('[data-plan-wet]')].map(b => b.getAttribute('data-plan-wet'));
    };
    expect(wet({ mode: 'vacuum_and_mop' }, 3)).toEqual(['1', '2', '3']);
    expect(wet({ mode: 'mop' }, 2)).toEqual(['1', '2']);
    expect(wet({ mode: 'vacuum' }, 3)).toEqual([]);
    expect(wet({ mode: 'mop' }, 0)).toEqual([]);   // the robot has not said
  });
  it('Classic: none of these fields', () => {
    const LC = { ...L, rooms: false, name: false, padWetness: false, frequency: ['weekly'], onePerDay: true };
    const c = set([plan({ id: 'mon', days: ['mon'] })], { source: 'integration', format: 'classic_rooms', canCreate: true, limits: LC });
    const d = dom(props({ set: c, draft: draftFor(planRows(c)[0]), planRooms: rooms }));
    expect(d.querySelector('[data-plan-room], [data-plan-freq], [data-plan-wet], [data-plan-name]')).toBeNull();
  });
});

describe('I33: rooms by id (Roomba+ 4.9.0b5)', () => {
  const L = { onePerDay: false, enabled: true, rooms: true, frequency: ['weekly'], name: true, padWetness: false };
  const dom = (p: PlanProps) => { const d = document.createElement('div'); render(renderPlanZone(p), d); return d; };
  const room = (name: string, id: string, kind: 'room' | 'zone' = 'room') => ({ name, kind, map: null, id });
  // Two floors, a name both have, a zone, a room without a name in a plan.
  const list = [room('Kitchen', 'g1/1'), room('Hall (Ground)', 'g1/4'), room('Rug', 'g1/zid_7', 'zone'), room('Pantry', 'g1/9'),
    room('Hall (Upstairs)', 'u2/4'), room('Attic', 'u2/2'), room('Desk', 'u2/zid_3', 'zone')];
  const ground = plan({ id: 'G', rooms: [{ id: 'g1/1', name: 'Kitchen', kind: 'room' }, { id: 'g1/9', name: 'g1/9', kind: 'room' }], switchId: 'switch.robo_schedule_g' });
  const prime = (plans: Plan[]) => set(plans, { source: 'integration', format: 'prime', canCreate: true, limits: L });
  const picks = (d: HTMLElement) => [...d.querySelectorAll('[data-plan-room]')].map(b => `${b.textContent!.replace(/\s+/g, ' ').trim()}=${b.getAttribute('data-plan-room-id')}`);

  it('a plan takes the rooms and zones of its own map, by id, with several maps', () => {
    const s = prime([ground]);
    const d = dom(props({ set: s, draft: draftFor(planRows(s)[0]), planRooms: list, mapCount: 2 }));
    // The plan's own first (the unnamed one by the list's name), then the
    // rest of its floor — the other floor and its "Hall" never.
    expect(picks(d)).toEqual(['1Kitchen, 1=g1/1', '2Pantry, 2=g1/9', 'Hall (Ground)=g1/4', 'Rug=g1/zid_7']);
    expect(d.querySelector('[data-plan-room-id="g1/4"]')!.hasAttribute('disabled')).toBe(false);
    expect(d.textContent).not.toContain('can’t be added');
  });

  it('a new plan: the floors a plan has rooms on, then the floor of the first pick', () => {
    const up = plan({ id: 'U', time: '15:00', rooms: [{ id: 'u2/2', name: 'Attic', kind: 'room' }], switchId: 'switch.robo_schedule_u' });
    const one = prime([ground]);
    const ids = (s: PlanSet, rooms: { name: string; id: string }[] = []) => {
      const d0 = draftFor(null);
      return [...dom(props({ set: s, draft: { ...d0, more: { ...d0.more, rooms } }, planRooms: list }))
        .querySelectorAll('[data-plan-room]')].map(b => b.getAttribute('data-plan-room-id'));
    };
    expect(ids(one)).toEqual(['g1/1', 'g1/4', 'g1/zid_7', 'g1/9']);
    expect(ids(prime([ground, up]))).toEqual(list.map(o => o.id));
    expect(ids(prime([ground, up]), [{ name: 'Attic', id: 'u2/2' }])).toEqual(['u2/2', 'u2/4', 'u2/zid_3']);
    // Another robot's plan is never the template: its floor is not offered.
    expect(ids(prime([ground, { ...up, robot: 'other' }]))).toEqual(['g1/1', 'g1/4', 'g1/zid_7', 'g1/9']);
  });

  it('several Prime robots: a plan of the home on this robot\'s map takes rooms; on another\'s, none', () => {
    const home = (id: string) => prime([plan({ id: 'H', robot: 'household', rooms: [{ id, name: 'Kitchen', kind: 'room' }], switchId: 'switch.robo_schedule_h' })]);
    const open = (s: PlanSet) => dom(props({ set: s, severalPrime: true, draft: draftFor(planRows(s)[0]), planRooms: list }));
    expect(open(home('g1/1')).querySelector('[data-plan-room-id="g1/4"]')).not.toBeNull();
    const elsewhere = open(home('x9/1'));
    expect(elsewhere.querySelectorAll('[data-plan-room]').length).toBe(1);
    expect(elsewhere.textContent).toContain('can’t be added');
  });

  it('a plan on two maps, or with a zone that has no map: nothing to add — Roomba+ would refuse a room of the other', () => {
    const open = (rooms: { id: string; name: string; kind: 'room' | 'zone' }[]) => {
      const s = prime([plan({ id: 'X', rooms, switchId: 'switch.robo_schedule_x' })]);
      const d = dom(props({ set: s, draft: draftFor(planRows(s)[0]), planRooms: list }));
      return [...d.querySelectorAll('[data-plan-room]')].map(b => b.getAttribute('data-plan-room-id'));
    };
    expect(open([{ id: 'g1/1', name: 'Kitchen', kind: 'room' }, { id: 'u2/2', name: 'Attic', kind: 'room' }])).toEqual(['g1/1', 'u2/2']);
    expect(open([{ id: 'g1/1', name: 'Kitchen', kind: 'room' }, { id: 'zid_5', name: 'zid_5', kind: 'zone' }])).toEqual(['g1/1', 'zid_5']);
  });

  it('an unnamed zone without a map shows by the list\'s name; an entry without an id is not offered', () => {
    const s = prime([plan({ id: 'Z', rooms: [{ id: 'g1/1', name: 'Kitchen', kind: 'room' }, { id: 'zid_5', name: 'zid_5', kind: 'zone' }], switchId: 'switch.robo_schedule_z' })]);
    const d = dom(props({ set: s, draft: draftFor(planRows(s)[0]), planRooms: [...list, room('Porch', 'zid_5', 'zone')] }));
    expect(d.querySelector('[data-plan-room-id="zid_5"]')!.textContent).toContain('Porch');
    const one = prime([ground]);
    const partial = [{ ...list[1], id: null }, ...list.slice(2)];
    const ids = [...dom(props({ set: one, draft: draftFor(planRows(one)[0]), planRooms: partial })).querySelectorAll('[data-plan-room]')]
      .map(b => b.getAttribute('data-plan-room') + '=' + (b.getAttribute('data-plan-room-id') ?? ''));
    expect(ids).toEqual(['Kitchen=g1/1', 'g1/9=g1/9', 'Rug=g1/zid_7']);
  });

  it('an unnamed room the list names only by its id shows as its number', () => {
    const s = prime([ground]);
    const d = dom(props({ set: s, draft: draftFor(planRows(s)[0]), planRooms: [...list.filter(o => o.id !== 'g1/9'), room('g1/9', 'g1/9')] }));
    expect(d.querySelector('[data-plan-room-id="g1/9"]')!.textContent).toContain('#9');
  });

  it('a new plan\'s picks stay in view where a reload took the offer away; several robots by id', () => {
    const d0 = draftFor(null);
    const picked = { ...d0, more: { ...d0.more, rooms: [{ name: 'Attic', id: 'u2/2' }] } };
    const d = dom(props({ set: prime([ground]), draft: picked, planRooms: list }));
    expect(d.querySelector('[data-plan-room-id="u2/2"]')!.getAttribute('aria-pressed')).toBe('true');
    // Several Prime robots: a new plan takes the floors of the plans here,
    // by id — the robot's own map ids, never another robot's plan.
    const own = prime([{ ...ground, robot: 'own' }, plan({ id: 'O', time: '15:00', robot: 'other', rooms: [{ id: 'u2/2', name: 'Attic', kind: 'room' }] })]);
    const several = dom(props({ set: own, severalPrime: true, draft: d0, planRooms: list }));
    expect([...several.querySelectorAll('[data-plan-room]')].map(b => b.getAttribute('data-plan-room-id'))).toEqual(['g1/1', 'g1/4', 'g1/zid_7', 'g1/9']);
  });

  it('without ids (an older Roomba+), rooms go as in b4: none with several maps', () => {
    const s = prime([ground]);
    const old = list.map(o => ({ ...o, id: null }));
    const d = dom(props({ set: s, draft: draftFor(planRows(s)[0]), planRooms: old, mapCount: 2 }));
    expect([...d.querySelectorAll('[data-plan-room]')].map(b => b.getAttribute('data-plan-room'))).toEqual(['Kitchen', 'g1/9']);
  });
});

// ── v3.5: a second clean on a day, and quiet hours ───────────────────────
describe('Keep both / Replace (3.5, P2)', () => {
  const s = (gap: number | null) => set([plan({ id: 'mon', days: ['mon'], time: '08:00' })], { source: 'integration', format: 'classic_rooms', canCreate: true,
    limits: { onePerDay: true, sameDayGapH: gap, enabled: true, rooms: false, frequency: ['weekly'], name: false, padWetness: false } });
  const editor = (gap: number | null, time: string, over = {}) => {
    const d = document.createElement('div');
    d.innerHTML = out(props({ set: s(gap), draft: { ...draftFor(null), time, days: ['mon'], ...over } }));
    return d.querySelector('#rpc-plan-editor')!;
  };
  const pressed = (e: Element) => e.querySelector('[data-plan-same-day][aria-pressed="true"]')?.getAttribute('data-plan-same-day');

  it('offers the choice, keeping both first; the button says what it does', () => {
    let e = editor(3, '14:00');
    expect(e.textContent).toContain('Already has a cleaning: Mon 08:00');
    expect(pressed(e)).toBe('keep');
    expect(e.querySelector('[data-plan-save]')!.textContent).toBe('Save');
    e = editor(3, '14:00', { sameDay: 'replace' });
    expect(pressed(e)).toBe('replace');
    expect(e.textContent).toContain('Taken from other plans: Mon 08:00');
    expect(e.querySelector('[data-plan-save]')!.textContent).toBe('Replace and save');
  });

  it('too close: the reason, and only replacing', () => {
    const e = editor(3, '09:00');
    expect(e.textContent).toContain('Less than 3 h apart from: Mon 08:00');
    expect(e.querySelector('[data-plan-same-day]')).toBeNull();
    expect(e.querySelector('[data-plan-save]')!.textContent).toBe('Replace and save');
  });

  it('a robot that keeps one a day: as before', () => {
    const e = editor(null, '14:00');
    expect(e.querySelector('[data-plan-same-day]')).toBeNull();
    expect(e.textContent).toContain('One run a day');
    expect(e.querySelector('[data-plan-save]')!.textContent).toBe('Replace and save');
  });

  it('moved too close to another of its own day: Save is off', () => {
    const two = set([plan({ id: 'mon', days: ['mon'], time: '08:00' }), plan({ id: 'mon~2', days: ['mon'], time: '14:00' })], { ...s(3), plans: undefined as never });
    const full = { ...two, plans: [plan({ id: 'mon', days: ['mon'], time: '08:00' }), plan({ id: 'mon~2', days: ['mon'], time: '14:00' })] };
    const row = { ...full.plans[1], ids: ['mon~2'] };
    const html = out(props({ set: full, draft: { ...draftFor(row), time: '09:00' } }));
    expect(button(html, 'data-plan-save')).toContain('disabled');
    expect(html).toContain('Less than 3 h apart');
  });
});

describe('quiet hours (3.5, P1)', () => {
  const PRIME = { [`binary_sensor.${n}_prime_start_blocked`]: st('off') };
  const quiet = [{ start: '22:00', end: '07:00', enabled: null }];
  const P = (over: Partial<PlanProps> = {}, states = {}) => props({ set: set([], { quietHours: quiet }), ...over }, { ...PRIME, ...states });

  it('a Prime robot: the window, a way to change it, and always what is not known about it', () => {
    const html = out(P());
    expect(html).toContain('22:00–07:00');
    expect(button(html, 'data-quiet-edit')).not.toBe('');
    expect(html).toContain('For all robots of your iRobot account');
    expect(html).toContain('not confirmed');
    expect(out(P({ set: set([]) }))).toContain('data-quiet-edit');      // none set yet: can be set
  });

  it('a Classic robot has none', () => {
    expect(out(props({ set: set([plan()]) }))).not.toContain('rpc-plan-quiet');
  });

  it('the editor: both ends; Save only for a real window; a refusal stays with it', () => {
    const html = out(P({ quietDraft: { start: '23:00', end: '06:00' } }));
    expect(html).toContain('data-quiet-time="start"');
    expect(html).toContain('data-quiet-time="end"');
    expect(button(html, 'data-quiet-save')).not.toContain('disabled');
    expect(button(out(P({ quietDraft: { start: '23:00', end: '23:00' } })), 'data-quiet-save')).toContain('disabled');
    expect(button(out(P({ quietDraft: { start: '', end: '06:00' } })), 'data-quiet-save')).toContain('disabled');
    expect(out(P({ quietDraft: { start: '23:00', end: '06:00' }, writeError: 'No.' }))).toContain('No.');
  });

  it('do not disturb now: a switch once it was set, a plain button while nobody knows', () => {
    const id = `switch.${n}_prime_quiet_hours_active`;
    expect(button(out(P({}, { [id]: st('on') })), `data-switch-entity="${id}"`)).toContain('aria-checked="true"');
    const unknown = out(P({}, { [id]: st('unknown') }));
    expect(button(unknown, `data-switch-entity="${id}"`)).not.toContain('role="switch"');
    expect(unknown).toContain('Turn on');
    expect(out(P({}, { [id]: st('unavailable') }))).not.toContain('data-switch-entity');
  });
});
