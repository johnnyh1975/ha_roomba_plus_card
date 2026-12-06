// @vitest-environment happy-dom
/**
 * plan-zone.ts — v3.4: the Plan tab, built like a phone's alarm list.
 */
import { describe, it, expect } from 'vitest';
import { makeHass, st, baseConfig, defaultCaps } from '../helpers';
import { toHtml } from '../lit-string';
import { renderPlanZone, orderedWeek, daysText, clock, whenText, whatText, planRows, PlanProps } from '../../src/zones/plan-zone';
import type { Plan, PlanSet } from '../../src/schedules';

const n = 'robo';
const NOW = Date.parse('2026-12-06T12:00:00Z');   // a Sunday
const plan = (over: Partial<Plan> = {}): Plan => ({
  id: 'p1', enabled: true, name: null, days: ['mon', 'fri'], time: '09:00', frequency: null,
  rooms: null, mode: null, padWetness: null, switchId: null, nextRun: null, ...over,
});
const set = (plans: Plan[], over: Partial<PlanSet> = {}): PlanSet =>
  ({ source: 'calendar', format: null, canCreate: false, cannotCreateReason: null, plans, quietHours: [], ...over });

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
    expect(html).toContain('<div class="rpc-plan-time">09:00</div>');
    expect(html.match(/class="rpc-plan-dot[ "]/g)?.length).toBe(7);
    expect(html.match(/rpc-plan-dot--on/g)?.length).toBe(2);
    expect(html).toContain('<span class="rpc-visually-hidden">Mon, Fri</span>');
  });
  it('Classic entries at one time are one row: 08:30 · Mon Wed Fri', () => {
    const rows = planRows([plan({ id: 'mon', days: ['mon'], time: '08:30' }), plan({ id: 'wed', days: ['wed'], time: '08:30' }),
      plan({ id: 'fri', days: ['fri'], time: '08:30' }), plan({ id: 'sat', days: ['sat'], time: '10:00' })]);
    expect(rows.map(r => [r.time, r.days])).toEqual([['08:30', ['mon', 'wed', 'fri']], ['10:00', ['sat']]]);
  });
  it('a plan with its own switch stays its own row', () =>
    expect(planRows([plan({ id: 'a', switchId: 'switch.a' }), plan({ id: 'b', switchId: 'switch.b' })])).toHaveLength(2));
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
  it('the plan switch waits while its command runs, and is not offered when unavailable', () => {
    const sw = 'switch.robo_schedule_01abc';
    expect(button(out(props({ set: set([plan({ switchId: sw })]), pending: k => k === `switch:${sw}` }, { [sw]: st('on') })), 'data-switch-entity')).toContain('disabled');
    expect(button(out(props({ set: set([plan({ switchId: sw })]) }, { [sw]: st('unavailable') })), 'data-switch-entity')).toContain('disabled');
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
