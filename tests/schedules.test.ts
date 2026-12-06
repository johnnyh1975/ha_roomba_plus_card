/**
 * schedules.ts — v3.4: the robot's plans for the Plan tab.
 */
import { describe, it, expect } from 'vitest';
import { makeHass, st } from './helpers';
import { parseSchedules, plansFromCalendar, planSwitchIds, dayAndTime, plansOn, hasSchedule, comingWeek, schedulePause, slug } from '../src/schedules';

const n = 'robo';

describe('the integration\'s /schedules (I27)', () => {
  const answer = {
    format: 'prime', can_create: true, cannot_create_reason: null,
    quiet_hours: [{ start: '22:00:00', end: '07:00', enabled: true }, { start: 'x', end: '07:00' }],
    schedules: [
      { id: 'B', enabled: false, days: ['sat'], time: '10:30', rooms: [], frequency: 'bi_weekly', switch: 'switch.robo_schedule_b' },
      { id: 'A', enabled: true, name: 'Kitchen mornings', days: ['fri', 'mon', 'xyz'], time: '09:00',
        rooms: [{ id: 'map1/12', name: 'Kitchen' }, { id: 'map1/z3', name: 'Under table', kind: 'zone' }, { name: 'no id' }],
        mode: 'vacuum_and_mop', pad_wetness: 2, next_run: '2026-12-07T09:00:00+01:00' },
      { enabled: true, days: ['mon'] },                 // no id: dropped
      { id: 'C', days: ['tue'], time: '25:00' },        // bad time: kept, no time
    ],
  };

  it('reads each plan as data, days in week order, rooms with ids', () => {
    const set = parseSchedules(answer)!;
    expect(set.source).toBe('integration');
    expect(set.canCreate).toBe(true);
    expect(set.plans.map(p => p.id)).toEqual(['A', 'C', 'B']);   // Mon, Tue, Sat
    const a = set.plans[0];
    expect(a.days).toEqual(['mon', 'fri']);
    expect(a.rooms).toEqual([{ id: 'map1/12', name: 'Kitchen', kind: 'room' }, { id: 'map1/z3', name: 'Under table', kind: 'zone' }]);
    expect(a).toMatchObject({ enabled: true, name: 'Kitchen mornings', time: '09:00', mode: 'vacuum_and_mop', padWetness: 2 });
    expect(set.plans[1].time).toBeNull();
    expect(set.plans[2]).toMatchObject({ enabled: false, rooms: [], frequency: 'bi_weekly', switchId: 'switch.robo_schedule_b' });
  });
  it('quiet hours to HH:MM, broken windows left out', () =>
    expect(parseSchedules(answer)!.quietHours).toEqual([{ start: '22:00', end: '07:00', enabled: true }]));
  it('an answer of another shape is none', () => {
    for (const bad of [null, [], {}, { schedules: {} }, 'x']) expect(parseSchedules(bad)).toBeNull();
  });
});

describe('dayAndTime', () => {
  it('weekday and local time in Home Assistant\'s zone, not the browser\'s', () => {
    // 2026-12-06 is a Sunday; 23:30 UTC is already Monday 00:30 in Berlin.
    expect(dayAndTime('2026-12-06T23:30:00Z', 'Europe/Berlin')).toEqual({ day: 'mon', time: '00:30' });
    expect(dayAndTime('2026-12-06T23:30:00Z', 'UTC')).toEqual({ day: 'sun', time: '23:30' });
  });
  it('no date, no answer', () => expect(dayAndTime('soon', 'UTC')).toBeNull());
});

describe('plans from the schedule calendar (Roomba+ before 4.9)', () => {
  const ev = (uid: string | null, start: string) => ({ uid, start: { dateTime: start } });

  it('Classic: one plan per weekday entry, from start times only', () => {
    const hass = makeHass({ [`vacuum.${n}`]: st('docked'), [`calendar.${n}_schedule`]: st('off') });
    const set = plansFromCalendar([ev('wed', '2026-12-09T08:00:00Z'), ev('mon', '2026-12-07T08:00:00Z')], hass, n, 'UTC');
    expect(set.source).toBe('calendar');
    expect(set.plans.map(p => [p.id, p.days, p.time, p.enabled, p.rooms])).toEqual([
      ['mon', ['mon'], '08:00', null, null],
      ['wed', ['wed'], '08:00', null, null],
    ]);
  });

  it('Prime: events of one plan id are one plan; its switch gives on/off and the name', () => {
    const hass = makeHass({
      [`vacuum.${n}`]: st('docked'),
      [`switch.${n}_schedule_01abc`]: st('on', { friendly_name: 'Robo Schedule Kitchen Mon Fri 09:00' }),
      [`switch.${n}_schedule_02def`]: st('off', { friendly_name: 'Robo Schedule – Hall Sat 10:00' }),
      [`switch.${n}_schedule_hold`]: st('off'),
    });
    const set = plansFromCalendar([
      ev('01ABC', '2026-12-07T09:00:00Z'), ev('01ABC', '2026-12-11T09:00:00Z'),
    ], hass, n, 'UTC');
    expect(set.plans).toHaveLength(2);
    expect(set.plans[0]).toMatchObject({ id: '01ABC', days: ['mon', 'fri'], time: '09:00', enabled: true,
      switchId: `switch.${n}_schedule_01abc`, name: 'Robo Schedule Kitchen Mon Fri 09:00' });
    // Switched off: no events, still listed from its switch.
    // Its time from the end of its label (always HH:MM on 24 hours).
    expect(set.plans[1]).toMatchObject({ enabled: false, days: [], time: '10:00', switchId: `switch.${n}_schedule_02def` });
  });

  it('all-day entries are no runs; a plan at two times is two rows', () => {
    const hass = makeHass({ [`vacuum.${n}`]: st('docked') });
    const set = plansFromCalendar([
      { uid: 'x', start: { date: '2026-12-07' } },
      ev('p', '2026-12-07T09:00:00Z'), ev('p', '2026-12-08T17:00:00Z'),
    ], hass, n, 'UTC');
    expect(set.plans.map(p => [p.id, p.time])).toEqual([['p@09:00', '09:00'], ['p@17:00', '17:00']]);
  });

  it('quiet hours from the Prime quiet-hours sensor', () => {
    const hass = makeHass({
      [`vacuum.${n}`]: st('docked'),
      [`binary_sensor.${n}_prime_quiet_hours`]: st('off', { windows: [{ start: '22:00:00', end: '06:30:00', enabled: true }] }),
    });
    expect(plansFromCalendar([], hass, n, 'UTC').quietHours).toEqual([{ start: '22:00', end: '06:30', enabled: true }]);
  });
});

describe('plan switches and the Plan tab', () => {
  it('the plan switches, never the hold switch', () => {
    const hass = makeHass({
      [`vacuum.${n}`]: st('docked'),
      [`switch.${n}_schedule_hold`]: st('off'),
      [`switch.${n}_schedule_01abc`]: st('on'),
    });
    expect(planSwitchIds(hass, n)).toEqual([`switch.${n}_schedule_01abc`]);
  });
  it('a robot with a schedule calendar or hold has a Plan tab; one with neither has not', () => {
    expect(hasSchedule(makeHass({ [`vacuum.${n}`]: st('docked'), [`calendar.${n}_schedule`]: st('off') }), n)).toBe(true);
    expect(hasSchedule(makeHass({ [`vacuum.${n}`]: st('docked'), [`switch.${n}_schedule_hold`]: st('off') }), n)).toBe(true);
    expect(hasSchedule(makeHass({ [`vacuum.${n}`]: st('docked') }), n)).toBe(false);
  });
  it('plans of one day by time', () => {
    const p = (id: string, time: string) => ({ id, enabled: true, name: null, days: ['mon' as const], time, frequency: null, rooms: null, mode: null, padWetness: null, switchId: null, nextRun: null });
    expect(plansOn([p('b', '17:00'), p('a', '08:00')], 'mon').map(x => x.id)).toEqual(['a', 'b']);
    expect(plansOn([p('a', '08:00')], 'tue')).toEqual([]);
  });
});

describe('review of 3.4.0-b1', () => {
  const ev = (uid: string, start: string) => ({ uid, start: { dateTime: start } });
  it('P3: a plan deleted in the app (switch unavailable) is no plan that is off', () => {
    const hass = makeHass({ [`vacuum.${n}`]: st('docked'), [`switch.${n}_schedule_gone`]: st('unavailable', { friendly_name: 'Robo Schedule – Kitchen Mon 09:00' }) });
    expect(plansFromCalendar([], hass, n, 'UTC').plans).toEqual([]);
  });
  it('P9: a plan id is matched to its switch as Home Assistant spells it (S-1 → schedule_s_1)', () => {
    expect(slug('S-1')).toBe('s_1');
    const hass = makeHass({ [`vacuum.${n}`]: st('docked'), [`switch.${n}_schedule_s_1`]: st('on') });
    const set = plansFromCalendar([ev('S-1', '2026-12-07T09:00:00Z')], hass, n, 'UTC');
    expect(set.plans).toHaveLength(1);
    expect(set.plans[0]).toMatchObject({ id: 'S-1', switchId: `switch.${n}_schedule_s_1`, days: ['mon'] });
  });
  it('P7: the coming week ends at midnight seven days on, also the week the clocks go back', () => {
    const tz = process.env.TZ;
    process.env.TZ = 'Europe/Berlin';
    try {
      const { start, end } = comingWeek(new Date('2026-10-19T10:00:00+02:00'));
      expect(start.toISOString()).toBe('2026-10-18T22:00:00.000Z');   // Mon 00:00 CEST
      expect(end.toISOString()).toBe('2026-10-25T23:00:00.000Z');     // next Mon 00:00 CET
    } finally {
      if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
    }
  });
  it('P2: one answer to "paused?" — by the switch, or by presence (someone is home)', () => {
    expect(schedulePause(makeHass({ [`switch.${n}_schedule_hold`]: st('on') }), n)).toEqual({ held: true, byPresence: false });
    expect(schedulePause(makeHass({ [`binary_sensor.${n}_schedule_hold_active`]: st('on', { source: 'presence_manager' }) }), n)).toEqual({ held: true, byPresence: true });
    expect(schedulePause(makeHass({ [`switch.${n}_schedule_hold`]: st('off') }), n)).toEqual({ held: false, byPresence: false });
  });
});

