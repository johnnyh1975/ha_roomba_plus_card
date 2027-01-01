/**
 * schedules.ts — v3.4: the robot's plans for the Plan tab.
 */
import { describe, it, expect } from 'vitest';
import { makeHass, st } from './helpers';
import {
  parseSchedules, plansFromCalendar, planSwitchIds, dayAndTime, plansOn, hasSchedule, comingWeek, schedulePause, slug,
  canEditPlans, planRows, rowKey, draftFor, draftReady, dayConflicts, saveCalls, deleteCalls, compareSaved, planRoomOptions, sameRooms, sameDay, PlanDraft } from '../src/schedules';
import type { Plan, PlanLimits, PlanSet, Weekday } from '../src/schedules';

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


// ── b3: changing plans (Z4, Z6) ──────────────────────────────────────────
describe('b3: what the format can store', () => {
  const limits = { one_per_day: true, rooms: false, frequency: ['weekly'], name: false, pad_wetness: false, enabled: false };
  it('/schedules limits are read; none in an answer means none known', () => {
    expect(parseSchedules({ format: 'classic_legacy', limits, schedules: [] })!.limits)
      .toEqual({ onePerDay: true, sameDayGapH: null, enabled: false, rooms: false, roomsOptional: false, frequency: ['weekly'], name: false, padWetness: false });
    expect(parseSchedules({ schedules: [] })!.limits).toBeNull();
  });
  it('only plans the integration sent as data, in a format it writes, can be changed', () => {
    const json = (format: string) => parseSchedules({ format, limits, schedules: [] });
    expect(canEditPlans(json('classic_legacy'))).toBe(true);
    expect(canEditPlans(json('classic_rooms'))).toBe(true);
    expect(canEditPlans(json('prime'))).toBe(true);
    expect(canEditPlans(json('none'))).toBe(false);
    expect(canEditPlans(parseSchedules({ format: 'prime', schedules: [] }))).toBe(false);   // no limits
    expect(canEditPlans(plansFromCalendar([], makeHass({ [`vacuum.${n}`]: st('docked') }), n, 'UTC'))).toBe(false);
    expect(canEditPlans(null)).toBe(false);
  });
});

describe('b3: rows, drafts and the calls that save them', () => {
  const V = `vacuum.${n}`;
  const p = (id: string, days: Weekday[], time: string, over: Partial<Plan> = {}): Plan => ({
    id, enabled: true, name: null, days, time, frequency: 'weekly', rooms: [], mode: null, padWetness: null, switchId: null, nextRun: null, ...over,
  });
  const LIM = (over: Partial<PlanLimits> = {}): PlanLimits =>
    ({ onePerDay: true, enabled: false, rooms: false, frequency: ['weekly'], name: false, padWetness: false, ...over });
  const S = (format: string, plans: Plan[], limits: PlanLimits): PlanSet =>
    ({ source: 'integration', format, canCreate: true, cannotCreateReason: null, limits, plans, quietHours: [] });
  // 900 series: one entry a weekday, the id is the day.
  const legacy = S('classic_legacy', [p('mon', ['mon'], '08:30'), p('wed', ['wed'], '08:30'), p('fri', ['fri'], '08:30'), p('sat', ['sat'], '10:00')], LIM());
  const prime = S('prime', [p('01A', ['mon', 'fri'], '09:00', { switchId: 'switch.robo_schedule_01a' }), p('02B', ['mon'], '09:00', { switchId: 'switch.robo_schedule_02b' })],
    LIM({ onePerDay: false, enabled: true, rooms: true, frequency: ['weekly', 'bi_weekly'], name: true, padWetness: true }));
  const rooms = S('classic_rooms', [p('mon-wed', ['mon', 'wed'], '08:00'), p('fri', ['fri'], '08:00'), p('sat', ['sat'], '10:00', { enabled: false })], LIM({ enabled: true }));
  const row = (set: PlanSet, key: string) => planRows(set).find(r => rowKey(r) === key)!;

  it('classic_legacy: weekdays at one time are one row with their ids; classic_rooms and Prime: a row per plan', () => {
    expect(planRows(legacy).map(r => [r.time, r.days, r.ids])).toEqual([['08:30', ['mon', 'wed', 'fri'], ['mon', 'wed', 'fri']], ['10:00', ['sat'], ['sat']]]);
    expect(planRows(rooms).map(r => r.ids)).toEqual([['mon-wed'], ['fri'], ['sat']]);
    expect(planRows(prime).map(r => r.ids)).toEqual([['01A'], ['02B']]);
  });

  it('a draft is ready with a time, a day and — for a plan that exists — a change', () => {
    const d = draftFor(row(legacy, 'mon,wed,fri'));
    expect(d).toMatchObject({ key: 'mon,wed,fri', ids: ['mon', 'wed', 'fri'], time: '08:30', days: ['mon', 'wed', 'fri'] });
    expect(draftReady(d)).toBe(false);                                  // nothing changed
    expect(draftReady({ ...d, time: '09:00' })).toBe(true);
    expect(draftReady({ ...d, days: [] })).toBe(false);
    expect(draftReady({ ...d, time: '9:00' })).toBe(false);
    const fresh = draftFor(null);
    expect(fresh).toMatchObject({ key: 'new', ids: [], time: '09:00', days: [], was: null });
    expect(draftReady(fresh)).toBe(false);
    expect(draftReady({ ...fresh, days: ['tue'] })).toBe(true);
  });

  it('Classic: a day another plan has is named with its time; the row\'s own days are not; Prime keeps several a day', () => {
    const d = { ...draftFor(row(legacy, 'mon,wed,fri')), days: ['mon', 'wed', 'fri', 'sat'] as Weekday[] };
    expect(dayConflicts(legacy, d)).toEqual([{ day: 'sat', time: '10:00', off: false }]);
    expect(dayConflicts(prime, { ...draftFor(null), days: ['mon'] })).toEqual([]);
  });

  // Review b3 #1: the integration counts a plan that is off as having its
  // days (_entry_days); without replace_day it refuses.
  it('review #1: a day of a plan that is off is taken too, and said so', () => {
    expect(dayConflicts(rooms, { ...draftFor(null), days: ['sat'] })).toEqual([{ day: 'sat', time: '10:00', off: true }]);
    expect(saveCalls(rooms, { ...draftFor(row(rooms, 'fri')), days: ['fri', 'sat'] }, V)[0].data).toMatchObject({ replace_day: true });
  });

  // Review b3 #7: update checks only the days a plan gains; two app entries
  // on one day stay as they are when one of them changes its time.
  it('review #7: a day the plan already has is no conflict (sat and sat~2)', () => {
    const twins = S('classic_rooms', [p('sat', ['sat'], '09:00'), p('sat~2', ['sat'], '15:00')], LIM({ enabled: true }));
    const d = { ...draftFor(row(twins, 'sat')), time: '10:00' };
    expect(dayConflicts(twins, d)).toEqual([]);
    expect(saveCalls(twins, d, V)).toEqual([{ service: 'update_schedule', data: { entity_id: V, schedule_id: 'sat', time: '10:00:00' } }]);
  });

  it('a new plan: create_schedule, replace_day only where it takes a day', () => {
    expect(saveCalls(legacy, { ...draftFor(null), days: ['tue'], time: '07:15' }, V)).toEqual([
      { service: 'create_schedule', data: { entity_id: V, days: ['tue'], time: '07:15:00', replace_day: false } }]);
    expect(saveCalls(legacy, { ...draftFor(null), days: ['sat', 'tue'], time: '07:15' }, V)[0].data)
      .toMatchObject({ days: ['tue', 'sat'], replace_day: true });
  });

  it('a row of one plan: update_schedule by its id with only what changed', () => {
    const d = draftFor(row(prime, '01A'));
    expect(saveCalls(prime, { ...d, time: '10:00' }, V)).toEqual([
      { service: 'update_schedule', data: { entity_id: V, schedule_id: '01A', time: '10:00:00' } }]);
    expect(saveCalls(prime, { ...d, days: ['tue'] }, V)[0].data).toEqual({ entity_id: V, schedule_id: '01A', days: ['tue'] });
    expect(saveCalls(prime, d, V)).toEqual([]);
    // classic_rooms keeps on/off per plan; the editor switches it.
    const r = draftFor(row(rooms, 'sat'));
    expect(saveCalls(rooms, { ...r, enabled: true }, V)[0].data).toEqual({ entity_id: V, schedule_id: 'sat', enabled: true });
    // classic_rooms: a day from another plan only with replace_day.
    expect(saveCalls(rooms, { ...draftFor(row(rooms, 'fri')), days: ['wed', 'fri'] }, V)[0].data)
      .toEqual({ entity_id: V, schedule_id: 'fri', days: ['wed', 'fri'], replace_day: true });
  });

  it('classic_legacy, several weekdays: one create at the new time, a delete for each day taken off', () => {
    const d = draftFor(row(legacy, 'mon,wed,fri'));
    expect(saveCalls(legacy, { ...d, time: '09:00', days: ['mon', 'fri'] }, V)).toEqual([
      { service: 'create_schedule', data: { entity_id: V, days: ['mon', 'fri'], time: '09:00:00', replace_day: true } },
      { service: 'delete_schedule', data: { entity_id: V, schedule_id: 'wed' } },
    ]);
    // Same time, a day more: only that day is written.
    expect(saveCalls(legacy, { ...d, days: ['mon', 'tue', 'wed', 'fri'] }, V)).toEqual([
      { service: 'create_schedule', data: { entity_id: V, days: ['tue'], time: '08:30:00', replace_day: false } }]);
    // Same time, a day less: only the delete.
    expect(saveCalls(legacy, { ...d, days: ['mon', 'wed'] }, V)).toEqual([
      { service: 'delete_schedule', data: { entity_id: V, schedule_id: 'fri' } }]);
    expect(deleteCalls(d, V).map(c => c.data.schedule_id)).toEqual(['mon', 'wed', 'fri']);
  });

  it('Z6: what the robot stored against what was asked', () => {
    const d = { ...draftFor(row(prime, '01A')), time: '10:00' };
    expect(compareSaved(prime, d, { confirmed: false, time: '10:00', days: ['mon', 'fri'] }, null)).toEqual({ kind: 'unconfirmed' });
    expect(compareSaved(prime, d, null, null)).toEqual({ kind: 'unconfirmed' });
    expect(compareSaved(prime, d, { confirmed: true, time: '10:00', days: ['mon', 'fri'] }, null)).toEqual({ kind: 'ok' });
    expect(compareSaved(prime, d, { confirmed: true, time: '10:30', days: ['mon', 'fri'] }, null))
      .toEqual({ kind: 'differs', time: '10:30', days: ['mon', 'fri'] });
    // classic_legacy answers with the first day's plan; its days are the ids the write left.
    const l = { ...draftFor(row(legacy, 'mon,wed,fri')), time: '09:00' };
    expect(compareSaved(legacy, l, { confirmed: true, time: '09:00', days: ['mon'], ids: ['mon', 'wed', 'fri'] }, ['mon', 'wed', 'fri'])).toEqual({ kind: 'ok' });
    expect(compareSaved(legacy, l, { confirmed: true, time: '09:00', days: ['mon'], ids: ['mon', 'wed'] }, ['mon', 'wed', 'fri']))
      .toEqual({ kind: 'differs', time: '09:00', days: ['mon', 'wed'] });
  });
});

// The answer as integration 4.9.0b1 builds it (schedules.schedules_payload):
// every key it sends, including those the card does not use yet.
describe('/schedules of Roomba+ 4.9.0b1', () => {
  const prime = {
    format: 'prime', can_create: true, cannot_create_reason: null,
    limits: { one_per_day: false, rooms: true, frequency: ['weekly', 'bi_weekly', 'monthly', 'once'], name: true, pad_wetness: true, enabled: true },
    hold: { on: false, source: null, entity_id: null },
    quiet_hours: [{ start: '22:00', end: '07:00', enabled: true, frequency: 'daily', schedule_id: null }],
    schedules: [{
      id: '01KRQ4S1RP493P1WKCG71C90D9', enabled: true, name: null, days: ['mon', 'fri'], time: '09:00', frequency: 'weekly',
      rooms: [{ id: 'map1/12', name: 'Kitchen', kind: 'room' }, { id: 'map1/zid_3', name: 'Under the table', kind: 'zone' }],
      mode: 'vacuum', pad_wetness: null, switch: 'switch.robo_schedule_01krq4s1rp493p1wkcg71c90d9', next_run: '2026-12-11T09:00:00+01:00',
    }],
  };
  it('Prime: plans, rooms and zones, limits, quiet hours — and it can be changed', () => {
    const set = parseSchedules(prime)!;
    expect(set.plans[0]).toMatchObject({ days: ['mon', 'fri'], time: '09:00', frequency: 'weekly', switchId: 'switch.robo_schedule_01krq4s1rp493p1wkcg71c90d9',
      rooms: [{ id: 'map1/12', name: 'Kitchen', kind: 'room' }, { id: 'map1/zid_3', name: 'Under the table', kind: 'zone' }] });
    expect(set.quietHours).toEqual([{ start: '22:00', end: '07:00', enabled: true }]);
    expect(set.limits).toMatchObject({ onePerDay: false, enabled: true });
    expect(canEditPlans(set)).toBe(true);
  });
  it('Classic without a schedule: format none, nothing to change', () => {
    const set = parseSchedules({ format: 'none', can_create: false, cannot_create_reason: 'no_robot_schedule',
      limits: { one_per_day: true, rooms: false, frequency: [], name: false, pad_wetness: false, enabled: false },
      hold: { on: false, source: null, entity_id: 'switch.robo_schedule_hold' }, quiet_hours: [], schedules: [] })!;
    expect(set.cannotCreateReason).toBe('no_robot_schedule');
    expect(canEditPlans(set)).toBe(false);
  });
});

describe('I30: whose a plan is (Roomba+ 4.9.0b2)', () => {
  it('robot and robot_entity are read; a value it does not know is null; an answer without them says nothing', () => {
    const set = parseSchedules({ format: 'prime', schedules: [
      { id: 'a', days: ['mon'], time: '09:00', robot: 'own' },
      { id: 'b', days: ['tue'], time: '09:00', robot: 'other', robot_entity: 'vacuum.upstairs' },
      { id: 'c', days: ['wed'], time: '09:00', robot: 'someone' },
      { id: 'd', days: ['thu'], time: '09:00', robot: null },
    ] })!;
    expect(set.plans.map(p => [p.id, p.robot, p.robotEntity])).toEqual([
      ['a', 'own', null], ['b', 'other', 'vacuum.upstairs'], ['c', null, null], ['d', null, null]]);
    const old = parseSchedules({ format: 'prime', schedules: [{ id: 'a', days: ['mon'], time: '09:00' }] })!;
    expect(old.plans[0].robot).toBeUndefined();
  });
});

// ── b4 (Z5): a Prime plan's rooms, how often, wetness, name ────────────────
describe('b4: Prime plans — rooms, frequency, wetness, name', () => {
  const V = `vacuum.${n}`;
  const LIM: PlanLimits = { onePerDay: false, enabled: true, rooms: true, frequency: ['weekly', 'bi_weekly', 'monthly', 'once'], name: true, padWetness: true };
  const p = (over: Partial<Plan>): Plan => ({ id: 'A', enabled: true, name: 'Kitchen mornings', days: ['mon'], time: '09:00', frequency: 'weekly',
    rooms: [{ id: 'm1/1', name: 'Kitchen', kind: 'room' }, { id: 'm1/2', name: 'Hall', kind: 'room' }], mode: 'vacuum_and_mop', padWetness: 2,
    switchId: 'switch.robo_schedule_a', nextRun: null, ...over });
  const S = (plans: Plan[]): PlanSet => ({ source: 'integration', format: 'prime', canCreate: true, cannotCreateReason: null, limits: LIM, plans, quietHours: [] });
  const set = S([p({})]);
  const d0 = () => draftFor(planRows(set)[0]);

  it('only what changed is sent: rooms by id where the plan has them, by name where added, in tap order', () => {
    const d = d0();
    const more = { ...d.more, rooms: [d.more.rooms[1], { name: 'Bath', id: null }] };
    // The plan's wetness goes along with changed rooms, so the added room
    // has it too (review b4 #6).
    expect(saveCalls(set, { ...d, more }, V)).toEqual([{ service: 'update_schedule', data: { entity_id: V, schedule_id: 'A', rooms: ['m1/2', 'Bath'], pad_wetness: 2 } }]);
    // By id (Roomba+ 4.9.0b5) the added room takes the settings of the
    // plan's first room of its kind; the wetness would make them one again.
    const byId = { ...d.more, rooms: [d.more.rooms[1], { name: 'Bath', id: 'm1/3' }] };
    expect(saveCalls(set, { ...d, more: byId }, V)).toEqual([{ service: 'update_schedule', data: { entity_id: V, schedule_id: 'A', rooms: ['m1/2', 'm1/3'] } }]);
    expect(saveCalls(set, { ...d, more: { ...byId, padWetness: 3 } }, V)[0].data).toMatchObject({ rooms: ['m1/2', 'm1/3'], pad_wetness: 3 });
    const dry = S([p({ padWetness: null, mode: 'vacuum' })]);
    const dd = draftFor(planRows(dry)[0]);
    expect(saveCalls(dry, { ...dd, more: { ...dd.more, rooms: [dd.more.rooms[0]] } }, V)[0].data).toEqual({ entity_id: V, schedule_id: 'A', rooms: ['m1/1'] });
    expect(saveCalls(set, { ...d, more: { ...d.more, frequency: 'bi_weekly', padWetness: 3, name: '  Late kitchen ' } }, V)[0].data)
      .toEqual({ entity_id: V, schedule_id: 'A', frequency: 'bi_weekly', pad_wetness: 3, name: 'Late kitchen' });
    expect(saveCalls(set, d, V)).toEqual([]);
  });
  it('rooms are the same by id where they have one: two of one name swapped are a change', () => {
    expect(sameRooms([{ name: 'Bath', id: 'm1/3' }, { name: 'Bath', id: 'm1/4' }], [{ name: 'Bath', id: 'm1/4' }, { name: 'Bath', id: 'm1/3' }])).toBe(false);
    expect(sameRooms([{ name: 'Bath', id: 'm1/3' }], [{ name: 'Bath', id: 'm1/3' }])).toBe(true);
  });
  it('a room plan keeps a room; a cleared name is no change (Roomba+ keeps it)', () => {
    const d = d0();
    expect(draftReady({ ...d, more: { ...d.more, rooms: [] } })).toBe(false);
    // Review b4 #7: nothing to save, and Save does not light up for it.
    expect(draftReady({ ...d, more: { ...d.more, name: '  ' } })).toBe(false);
    expect(saveCalls(set, { ...d, more: { ...d.more, name: '' } }, V)).toEqual([]);
  });
  it('a new plan with rooms, a name and how often; without rooms it cleans what its template does', () => {
    const fresh = { ...draftFor(null), days: ['tue'] as Weekday[] };
    expect(saveCalls(set, { ...fresh, more: { ...fresh.more, rooms: [{ name: 'Bath', id: null }], name: 'Bath', frequency: 'monthly' } }, V)[0].data)
      .toEqual({ entity_id: V, days: ['tue'], time: '09:00:00', replace_day: false, rooms: ['Bath'], name: 'Bath', frequency: 'monthly' });
    expect(saveCalls(set, fresh, V)[0].data).toEqual({ entity_id: V, days: ['tue'], time: '09:00:00', replace_day: false });
  });
  it('a format without these fields sends none of them (Classic)', () => {
    const classic: PlanSet = { ...set, format: 'classic_rooms', limits: { ...LIM, rooms: false, name: false, padWetness: false, frequency: ['weekly'], onePerDay: true } };
    const d = d0();
    expect(saveCalls(classic, { ...d, more: { ...d.more, rooms: [d.more.rooms[0]], name: 'x', frequency: 'monthly', padWetness: 1 } }, V)).toEqual([]);
  });
  it('the robot\'s room list with each entry\'s map, and how many maps it has', () => {
    const zones = st('Kitchen', {
      options: ['Kitchen', 'Rug', 'Attic'], segment_type: { Kitchen: 'room', Rug: 'zone', Attic: 'room' },
      segment_map: { Kitchen: 'Ground', Rug: 'Ground', Attic: 'Upstairs' }, robot_on_map: 'Ground' });
    const hass = makeHass({ [`vacuum.${n}`]: st('docked'), [`select.${n}_prime_zone_select`]: zones,
      [`select.${n}_prime_map`]: st('follow_robot', { options: ['follow_robot', 'Ground', 'Upstairs'] }) });
    expect(planRoomOptions(hass, n)).toEqual({ mapCount: 2, options: [
      { name: 'Kitchen', kind: 'room', map: 'Ground', id: null }, { name: 'Rug', kind: 'zone', map: 'Ground', id: null },
      { name: 'Attic', kind: 'room', map: 'Upstairs', id: null }] });
    // The map select has not read the maps, or is missing: not known.
    const unread = makeHass({ [`vacuum.${n}`]: st('docked'), [`select.${n}_prime_zone_select`]: zones,
      [`select.${n}_prime_map`]: st('follow_robot', { options: ['follow_robot'] }) });
    expect(planRoomOptions(unread, n).mapCount).toBeNull();
    expect(planRoomOptions(makeHass({ [`vacuum.${n}`]: st('docked') }), n)).toEqual({ options: [], mapCount: null });
  });
  it('each room\'s id where Roomba+ names it (I33, 4.9.0b5)', () => {
    const zones = st('Kitchen', {
      options: ['Hall (Ground)', 'Hall (Upstairs)', 'Rug'], segment_type: { 'Hall (Ground)': 'room', 'Hall (Upstairs)': 'room', Rug: 'zone' },
      segment_id: { 'Hall (Ground)': 'g1/4', 'Hall (Upstairs)': 'u2/4', Rug: 'g1/zid_7' } });
    const hass = makeHass({ [`vacuum.${n}`]: st('docked'), [`select.${n}_prime_zone_select`]: zones });
    expect(planRoomOptions(hass, n).options.map(o => o.id)).toEqual(['g1/4', 'u2/4', 'g1/zid_7']);
  });
});

// ── v3.5 (P2, I36): two cleanings on one day ──────────────────────────────
describe('two cleanings on a day (3.5)', () => {
  const V = `vacuum.${n}`;
  const p = (id: string, days: Weekday[], time: string, over: Partial<Plan> = {}): Plan => ({
    id, enabled: true, name: null, days, time, frequency: 'weekly', rooms: [], mode: null, padWetness: null, switchId: null, nextRun: null, ...over });
  const S = (plans: Plan[], sameDayGapH: number | null = 3): PlanSet => ({ source: 'integration', format: 'classic_rooms', canCreate: true, cannotCreateReason: null,
    limits: { onePerDay: true, sameDayGapH, enabled: true, rooms: false, frequency: ['weekly'], name: false, padWetness: false }, plans, quietHours: [] });
  const fresh = (time: string, days: Weekday[], over: Partial<PlanDraft> = {}): PlanDraft => ({ ...draftFor(null), time, days, ...over });
  const edit = (s: PlanSet, id: string, over: Partial<PlanDraft>): PlanDraft => ({ ...draftFor(planRows(s).find(r => rowKey(r) === id)!), ...over });
  const mon = S([p('mon', ['mon'], '08:00'), p('sat', ['sat'], '10:00')]);

  it('/schedules says how far apart; without it, one a day as before', () => {
    const parse = (limits: object) => parseSchedules({ format: 'classic_rooms', schedules: [], limits })!.limits!.sameDayGapH;
    expect(parse({ one_per_day: true, same_day_gap_h: 3 })).toBe(3);
    expect(parse({ one_per_day: true, same_day_gap_h: null })).toBeNull();
    expect(parse({ one_per_day: true })).toBeNull();
    const old = S(mon.plans, null);
    expect(sameDay(old, fresh('14:00', ['mon']))).toMatchObject({ choice: false, keep: false });
    expect(saveCalls(old, fresh('14:00', ['mon']), V)[0].data).toEqual({ entity_id: V, days: ['mon'], time: '14:00:00', replace_day: true });
  });

  it('far enough: both stay unless replaced; three hours exactly are enough', () => {
    expect(sameDay(mon, fresh('11:00', ['mon']))).toMatchObject({ choice: true, keep: true, close: [], blocked: false });
    expect(saveCalls(mon, fresh('11:00', ['mon']), V)[0].data).toEqual({ entity_id: V, days: ['mon'], time: '11:00:00', replace_day: false, allow_same_day: true });
    expect(saveCalls(mon, fresh('11:00', ['mon'], { sameDay: 'replace' }), V)[0].data).toEqual({ entity_id: V, days: ['mon'], time: '11:00:00', replace_day: true });
  });

  it('too close: only replacing, whatever was picked before the time changed', () => {
    const d = fresh('10:59', ['mon'], { sameDay: 'keep' });
    expect(sameDay(mon, d)).toMatchObject({ choice: false, keep: false, blocked: false, close: [{ day: 'mon', time: '08:00', off: false }] });
    expect(saveCalls(mon, d, V)[0].data).toMatchObject({ replace_day: true });
    expect(saveCalls(mon, d, V)[0].data).not.toHaveProperty('allow_same_day');
  });

  it('a free day needs neither', () => {
    expect(saveCalls(mon, fresh('11:00', ['tue']), V)[0].data).toEqual({ entity_id: V, days: ['tue'], time: '11:00:00', replace_day: false });
  });

  it('all other cleanings of the day count, also one that is off', () => {
    const s = S([p('mon', ['mon'], '08:00'), p('mon~2', ['mon'], '14:00', { enabled: false })]);
    expect(dayConflicts(s, fresh('19:00', ['mon'])).map(c => c.time)).toEqual(['08:00', '14:00']);
    expect(sameDay(s, fresh('16:00', ['mon'])).close.map(c => c.time)).toEqual(['14:00']);
  });

  it('moving one of two on the same day: allowed far apart, blocked too close — replacing would not help', () => {
    const s = S([p('mon', ['mon'], '08:00'), p('mon~2', ['mon'], '14:00')]);
    expect(saveCalls(s, edit(s, 'mon~2', { time: '15:00' }), V)[0].data).toEqual({ entity_id: V, schedule_id: 'mon~2', time: '15:00:00', allow_same_day: true });
    expect(sameDay(s, edit(s, 'mon~2', { time: '09:00' }))).toMatchObject({ blocked: true, taken: [] });
  });

  it('two the app put closer together: another, free day can join; a day that collides cannot', () => {
    const s = S([p('mon', ['mon'], '08:00'), p('mon~2', ['mon'], '09:00'), p('fri', ['fri'], '10:00')]);
    expect(sameDay(s, edit(s, 'mon~2', { days: ['mon', 'wed'] }))).toMatchObject({ blocked: false, close: [] });
    expect(sameDay(s, edit(s, 'mon~2', { days: ['mon', 'fri'] })).close.map(c => c.day)).toEqual(['fri']);
  });

  it('two the app put closer together: switching one off is no business of the gap', () => {
    const s = S([p('mon', ['mon'], '08:00'), p('mon~2', ['mon'], '09:00')]);
    const d = edit(s, 'mon~2', { enabled: false });
    expect(sameDay(s, d).blocked).toBe(false);
    expect(saveCalls(s, d, V)[0].data).toEqual({ entity_id: V, schedule_id: 'mon~2', enabled: false });
  });
});
