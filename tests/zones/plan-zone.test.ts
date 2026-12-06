// @vitest-environment happy-dom
/**
 * plan-zone.ts — v3.4: the Plan tab.
 */
import { describe, it, expect } from 'vitest';
import { makeHass, st } from '../helpers';
import { toHtml } from '../lit-string';
import { renderPlanZone, orderedWeek, daysText, clock, today, PlanProps } from '../../src/zones/plan-zone';
import type { Plan, PlanSet } from '../../src/schedules';

const plan = (over: Partial<Plan> = {}): Plan => ({
  id: 'p1', enabled: true, name: null, days: ['mon', 'fri'], time: '09:00', frequency: null,
  rooms: null, mode: null, padWetness: null, switchId: null, nextRun: null, ...over,
});
const set = (plans: Plan[], over: Partial<PlanSet> = {}): PlanSet =>
  ({ source: 'calendar', format: null, canCreate: false, cannotCreateReason: null, plans, quietHours: [], ...over });

function props(over: Partial<PlanProps> = {}, states: Record<string, ReturnType<typeof st>> = {}): PlanProps {
  const hass = makeHass({ 'vacuum.robo': st('docked', { friendly_name: 'Robo' }), ...states });
  hass.language = 'en-GB';
  hass.config = { ...(hass.config ?? {}), time_zone: 'UTC' } as typeof hass.config;
  return { hass, lang: 'en', set: set([plan()]), loading: false, error: false, firstWeekday: 1, robotLabel: 'Robo', pending: () => false, ...over };
}
const out = (p: PlanProps) => toHtml(renderPlanZone(p) as never);

describe('the week', () => {
  it('starts on the user\'s first weekday', () => {
    expect(orderedWeek(1)[0]).toBe('mon');
    expect(orderedWeek(0)).toEqual(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
  });
  it('each day lists its start times; a day without one says so to a screen reader', () => {
    const html = out(props());
    expect(html.match(/rpc-plan-chip/g)?.length).toBe(2);   // Mon and Fri
    expect(html).toMatch(/aria-label="Monday[^"]*: 09:00"/);
    expect(html).toMatch(/aria-label="Tuesday[^"]*: no run"/);
  });
  it('today is marked', () => {
    const d = today('UTC');
    const html = out(props());
    expect(html).toContain('rpc-plan-today');
    expect(html).toMatch(new RegExp(`rpc-plan-today[^>]*aria-label="[^"]*, today`));
    expect(d).toMatch(/^(mon|tue|wed|thu|fri|sat|sun)$/);
  });
  it('a switched-off plan is faint in the week and in the list', () => {
    const html = out(props({ set: set([plan({ enabled: false })]) }));
    expect(html).toContain('rpc-plan-chip rpc-plan-off');
    expect(html).toContain('rpc-plan-row rpc-plan-off');
  });
});

describe('the plans', () => {
  it('days and time, and what the plan cleans', () => {
    const html = out(props({ set: set([plan({ rooms: [{ id: '1', name: 'Kitchen', kind: 'room' }, { id: '2', name: 'Hall', kind: 'room' }] })]) }));
    expect(html).toContain('Mon, Fri · 09:00');
    expect(html).toContain('Kitchen, Hall');
  });
  it('no rooms is the whole home; a calendar plan shows its switch name without the robot\'s', () => {
    expect(out(props({ set: set([plan({ rooms: [] })]) }))).toContain('Whole home');
    expect(out(props({ set: set([plan({ name: 'Robo Schedule Kitchen' })]) }))).toContain('>Schedule Kitchen<');
  });
  it('every day, Monday to Friday, weekends and other frequencies in words', () => {
    expect(daysText(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], 'en', 'en-GB', 1)).toBe('Every day');
    expect(daysText(['mon', 'tue', 'wed', 'thu', 'fri'], 'en', 'en-GB', 1)).toBe('Mon–Fri');
    expect(daysText(['sat', 'sun'], 'en', 'en-GB', 1)).toBe('Weekends');
    expect(daysText(['sun', 'wed'], 'en', 'en-GB', 0)).toBe('Sun, Wed');
    expect(out(props({ set: set([plan({ rooms: [], frequency: 'bi_weekly' })]) }))).toContain('Whole home · every other week');
  });
  it('a plan with a switch can be turned off here; the switch goes through the card\'s switch handler', () => {
    const sw = 'switch.robo_schedule_01abc';
    const html = out(props({ set: set([plan({ switchId: sw })]) }, { [sw]: st('on') }));
    expect(html).toContain(`data-switch-entity="${sw}"`);
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toMatch(/aria-labelledby="rpc-plan-p1"/);
  });
  it('the switch waits while its command runs, and is not offered when unavailable', () => {
    const sw = 'switch.robo_schedule_01abc';
    const pending = (k: string) => k === `switch:${sw}`;
    expect(out(props({ set: set([plan({ switchId: sw })]), pending }, { [sw]: st('on') }))).toMatch(/<button[^>]*disabled/);
    expect(out(props({ set: set([plan({ switchId: sw })]) }, { [sw]: st('unavailable') }))).toMatch(/<button[^>]*disabled/);
  });
  it('a Classic plan has no switch of its own', () =>
    expect(out(props())).not.toContain('data-switch-entity'));
  it('no plan: where to make one', () =>
    expect(out(props({ set: set([]) }))).toContain('No plan. Create one in the iRobot app'));
  it('quiet hours shown, a switched-off window struck through', () => {
    const html = out(props({ set: set([], { quietHours: [{ start: '22:00', end: '07:00', enabled: true }, { start: '12:00', end: '13:00', enabled: false }] }) }));
    expect(html).toContain('Quiet hours');
    expect(html).toContain('22:00–07:00');
    expect(html).toContain('rpc-plan-quiet-window rpc-plan-off');
  });
});

describe('loading', () => {
  it('while it loads, and when it failed with a way to try again', () => {
    expect(out(props({ set: null, loading: true }))).toContain('Loading plans');
    const failed = out(props({ set: null, error: true }));
    expect(failed).toContain('The plans could not be loaded.');
    expect(failed).toContain('data-plan-retry');
  });
  it('time in the user\'s clock', () => {
    expect(clock('17:05', 'en-GB')).toBe('17:05');
    expect(clock('17:05', 'en-US')).toMatch(/0?5:05\s?PM/);
    expect(clock('09:00', 'de')).toBe('09:00');
  });
});
