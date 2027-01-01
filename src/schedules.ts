/**
 * schedules.ts — v3.4: the robot's cleaning plans, for the Plan tab.
 *
 * Two sources:
 *
 * - **The integration's `/schedules`** (Roomba+ 4.9, card request I27): each
 *   plan as data — days, time, rooms, mode, on or off — and what this robot
 *   can store (Classic keeps one run a weekday, whole home only).
 * - **The schedule calendar** for an older Roomba+: its events over the
 *   coming week, grouped by `uid` (Prime: the plan's id; Classic: the
 *   weekday). Only start times and ids are read — the event titles are
 *   English text ("Cleaning (Mop): Kitchen") and are never taken apart.
 *   A Prime plan's on/off and its name come from its switch
 *   (`switch.*_schedule_<id>`, translated by the integration).
 *
 * Nothing here talks to Home Assistant; the card fetches and passes the
 * answers in.
 */
import { HomeAssistant } from './types.js';
import { robot } from './registry.js';
import { zoneSelectId } from './entity-ids.js';
import { live } from './values.js';

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = typeof WEEKDAYS[number];

export interface PlanRoom { id: string; name: string; kind: 'room' | 'zone' }

export interface Plan {
  id: string;
  /** null: the source does not say (Classic over the calendar). */
  enabled: boolean | null;
  name: string | null;
  days: Weekday[];
  /** Local time `HH:MM`. */
  time: string | null;
  frequency: string | null;
  /** [] = whole home; null = not known (calendar). */
  rooms: PlanRoom[] | null;
  mode: string | null;
  padWetness: number | null;
  switchId: string | null;
  nextRun: string | null;
  /** Whose plan it is (Roomba+ 4.9.0b2, I30): this robot's, the home's,
   *  another robot's — null where the integration cannot tell, undefined
   *  where it does not say (older Roomba+). */
  robot?: 'own' | 'household' | 'other' | null;
  /** Another robot's plan: that robot's vacuum entity, where it is in Roomba+. */
  robotEntity?: string | null;
}

export interface QuietWindow { start: string; end: string; enabled: boolean | null }

/** What the robot's schedule format can store (I27 `limits`). */
export interface PlanLimits {
  /** Classic: one run a weekday; a day that has one is replaced. */
  onePerDay: boolean;
  /** v3.5 (I36): hours two cleanings on one day must be apart, where the
   *  robot takes two (`allow_same_day`); null where it does not, or the
   *  integration does not say. */
  sameDayGapH?: number | null;
  /** A plan can be off and on (`classic_legacy`: no — a day is there or not). */
  enabled: boolean;
  /** The card can change a plan's rooms: Prime, and the i, s and j series
   *  from Roomba+ 4.9.3. */
  rooms: boolean;
  /** A plan can go from rooms to the whole home and back (`classic_rooms`);
   *  a Prime plan with rooms keeps one, and a whole-home one takes none. */
  roomsOptional?: boolean;
  frequency: string[];
  name: boolean;
  padWetness: boolean;
}

export interface PlanSet {
  source: 'integration' | 'calendar';
  format: string | null;
  canCreate: boolean;
  cannotCreateReason: string | null;
  /** null: not known (calendar) — the card then only shows. */
  limits: PlanLimits | null;
  /** The pause (I27 `hold`): on, and whether presence set it. */
  hold?: { on: boolean; byPresence: boolean } | null;
  plans: Plan[];
  quietHours: QuietWindow[];
}

/** An id as Home Assistant puts it into an entity id (slugify): lower
 *  case, every run of other characters one `_` (review P9: `S-1` →
 *  `switch.robo_schedule_s_1`). */
export const slug = (v: string): string => v.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

const str = (v: unknown): string | null => typeof v === 'string' && v.trim() ? v : null;
const isDay = (v: unknown): v is Weekday => typeof v === 'string' && (WEEKDAYS as readonly string[]).includes(v);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The integration's `/schedules` answer (I27), or null when it is not one. */
export function parseSchedules(json: unknown): PlanSet | null {
  if (!json || typeof json !== 'object' || !Array.isArray((json as { schedules?: unknown }).schedules)) return null;
  const j = json as Record<string, unknown>;
  const plans: Plan[] = [];
  for (const raw of j.schedules as unknown[]) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const id = str(r.id);
    if (!id) continue;
    const time = str(r.time);
    plans.push({
      id,
      enabled: typeof r.enabled === 'boolean' ? r.enabled : null,
      name: str(r.name),
      days: Array.isArray(r.days) ? WEEKDAYS.filter(d => (r.days as unknown[]).includes(d)) : [],
      time: time && HHMM.test(time) ? time : null,
      frequency: str(r.frequency),
      rooms: Array.isArray(r.rooms)
        ? (r.rooms as unknown[]).flatMap(x => {
            if (!x || typeof x !== 'object') return [];
            const o = x as Record<string, unknown>;
            const rid = str(o.id);
            return rid ? [{ id: rid, name: str(o.name) ?? rid, kind: o.kind === 'zone' ? 'zone' as const : 'room' as const }] : [];
          })
        : null,
      mode: str(r.mode),
      padWetness: typeof r.pad_wetness === 'number' ? r.pad_wetness : null,
      switchId: str(r.switch),
      nextRun: str(r.next_run),
      ...('robot' in r ? {
        robot: r.robot === 'own' || r.robot === 'household' || r.robot === 'other' ? r.robot : null,
        robotEntity: str(r.robot_entity),
      } : {}),
    });
  }
  const quiet = Array.isArray(j.quiet_hours) ? (j.quiet_hours as unknown[]) : [];
  return {
    source: 'integration',
    format: str(j.format),
    canCreate: j.can_create === true,
    cannotCreateReason: str(j.cannot_create_reason),
    limits: parseLimits(j.limits, str(j.format)),
    hold: j.hold && typeof j.hold === 'object'
      ? { on: (j.hold as Record<string, unknown>).on === true, byPresence: (j.hold as Record<string, unknown>).source === 'presence_manager' }
      : null,
    plans: sortPlans(plans),
    quietHours: quiet.flatMap(q => quietWindow(q)),
  };
}

function parseLimits(v: unknown, format: string | null): PlanLimits | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  return {
    onePerDay: o.one_per_day === true,
    sameDayGapH: typeof o.same_day_gap_h === 'number' && o.same_day_gap_h > 0 ? o.same_day_gap_h : null,
    enabled: o.enabled === true,
    rooms: o.rooms === true,
    roomsOptional: o.rooms === true && format === 'classic_rooms',
    frequency: Array.isArray(o.frequency) ? o.frequency.filter((f): f is string => typeof f === 'string') : [],
    name: o.name === true,
    padWetness: o.pad_wetness === true,
  };
}

function quietWindow(q: unknown): QuietWindow[] {
  if (!q || typeof q !== 'object') return [];
  const o = q as Record<string, unknown>;
  const start = str(o.start)?.slice(0, 5) ?? null;
  const end = str(o.end)?.slice(0, 5) ?? null;
  return start && end && HHMM.test(start) && HHMM.test(end)
    ? [{ start, end, enabled: typeof o.enabled === 'boolean' ? o.enabled : null }] : [];
}

/** A calendar event as Home Assistant's `/api/calendars/<id>` returns it. */
export interface CalendarEventLite {
  uid?: string | null;
  start: { dateTime?: string; date?: string } | string;
}

/** The weekday and local `HH:MM` of an event start, in the given zone. */
export function dayAndTime(start: string, timeZone?: string): { day: Weekday; time: string } | null {
  const d = new Date(start);
  if (isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).formatToParts(d);
    const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
    const day = get('weekday').slice(0, 3).toLowerCase();
    const time = `${get('hour')}:${get('minute')}`;
    return isDay(day) && HHMM.test(time) ? { day, time } : null;
  } catch {
    return null;
  }
}

/** The Prime plan switches of this robot: `switch.*_schedule_<id>`
 *  (translation key `prime_schedule`), never the hold switch. */
export function planSwitchIds(hass: HomeAssistant, n: string): string[] {
  const r = robot(hass, n);
  const ids = new Set([...r.ids('switch', 'prime_schedule'), ...r.idsWithSuffixPrefix('switch', 'schedule_')]);
  ids.delete(r.id('switch', 'schedule_hold') ?? '');
  return [...ids].filter(id => !/_schedule_hold$/.test(id)).sort();
}

/**
 * Plans from the schedule calendar's events over a week (older Roomba+).
 * Events with the same `uid` are one plan; its days and times are the
 * weekdays and starts of its events. A Prime plan's switch is the one whose
 * entity id ends in its id; it gives on/off and the plan's name.
 */
export function plansFromCalendar(events: CalendarEventLite[], hass: HomeAssistant, n: string, timeZone?: string): PlanSet {
  const switches = planSwitchIds(hass, n);
  const byUid = new Map<string, { days: Set<Weekday>; times: Set<string>; first: string }>();
  for (const e of events) {
    const start = typeof e.start === 'string' ? e.start : (e.start?.dateTime ?? null);
    if (!start) continue;   // all-day entries are not runs
    const dt = dayAndTime(start, timeZone);
    if (!dt) continue;
    const uid = str(e.uid) ?? `${dt.day}-${dt.time}`;
    const g = byUid.get(uid) ?? { days: new Set<Weekday>(), times: new Set<string>(), first: start };
    g.days.add(dt.day);
    g.times.add(dt.time);
    if (start < g.first) g.first = start;
    byUid.set(uid, g);
  }
  const plans: Plan[] = [];
  const used = new Set<string>();
  for (const [uid, g] of byUid) {
    // One plan has one time; should the week hold two (a plan moved), each
    // time is its own row so nothing is hidden.
    for (const time of [...g.times].sort()) {
      const sw = switches.find(id => id.endsWith(`_schedule_${slug(uid)}`)) ?? null;
      if (sw) used.add(sw);
      const s = sw ? hass.states[sw] : undefined;
      plans.push({
        id: g.times.size > 1 ? `${uid}@${time}` : uid,
        enabled: s ? s.state === 'on' : null,
        name: s ? str(s.attributes?.friendly_name) : null,
        days: WEEKDAYS.filter(d => g.days.has(d)),
        time, frequency: null, rooms: null, mode: null, padWetness: null,
        switchId: sw, nextRun: g.first,
      });
    }
  }
  // A switched-off Prime plan has no events: list it from its switch. Its
  // label ends in the start time, always `HH:MM` on 24 hours
  // (prime_schedule_switch._schedule_label).
  for (const sw of switches) {
    if (used.has(sw)) continue;
    const s = hass.states[sw];
    // Review P3: a plan deleted in the iRobot app leaves its switch
    // unavailable — it is no plan that is off.
    if (!live(s)) continue;
    const name = str(s.attributes?.friendly_name);
    const stamp = name?.match(/(?:^|\s)(\d{2}:\d{2})$/)?.[1] ?? null;
    plans.push({
      id: sw, enabled: s.state === 'on', name, days: [], time: stamp && HHMM.test(stamp) ? stamp : null,
      frequency: null, rooms: null, mode: null, padWetness: null, switchId: sw, nextRun: null,
    });
  }
  const quiet = robot(hass, n).st('binary_sensor', 'prime_quiet_hours')?.attributes?.windows;
  return {
    source: 'calendar', format: null, canCreate: false, cannotCreateReason: null, limits: null,
    plans: sortPlans(plans),
    quietHours: Array.isArray(quiet) ? quiet.flatMap(q => quietWindow(q)) : [],
  };
}

/** By first weekday, then time; plans without a day last. */
function sortPlans(plans: Plan[]): Plan[] {
  const firstDay = (p: Plan) => p.days.length ? WEEKDAYS.indexOf(p.days[0]) : 99;
  return [...plans].sort((a, b) => firstDay(a) - firstDay(b) || (a.time ?? '99').localeCompare(b.time ?? '99') || a.id.localeCompare(b.id));
}

/** The plans on one weekday, by time. */
export function plansOn(plans: Plan[], day: Weekday): Plan[] {
  return plans.filter(p => p.days.includes(day)).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
}

/** Whether the robot has, or can have, a schedule the card can show. */
export function hasSchedule(hass: HomeAssistant, n: string): boolean {
  const r = robot(hass, n);
  return !!(r.id('calendar', 'schedule') || r.id('switch', 'schedule_hold') || r.id('binary_sensor', 'schedule_hold_active')
    || r.id('sensor', 'next_clean') || r.id('sensor', 'next_likely_clean_window') || r.id('sensor', 'optimal_clean_window')
    || planSwitchIds(hass, n).length);
}

/** Whether the robot's schedule is paused (Classic `schedHold`), and
 *  whether the integration's presence automation paused it — which it
 *  does while someone is home. One answer for the header and the Plan tab
 *  (review P2: the header named a next run while the tab said paused;
 *  `next_clean` does not know the pause). */
export function schedulePause(hass: HomeAssistant, n: string): { held: boolean; byPresence: boolean } {
  const R = robot(hass, n);
  const sensor = R.st('binary_sensor', 'schedule_hold_active');
  const sw = R.id('switch', 'schedule_hold');
  const held = sensor?.state === 'on' || (!!sw && hass.states[sw]?.state === 'on');
  return { held, byPresence: held && sensor?.attributes?.source === 'presence_manager' };
}

/** Today's midnight to the same time seven days on — a calendar week, not
 *  7 × 24 h (review P7: the week the clocks go back has 169 hours, and a
 *  late run on its last day fell outside). Local time, as the calendar API
 *  is asked. */
export function comingWeek(now = new Date()): { start: Date; end: Date } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(start.getDate() + 7);
  return { start, end };
}


// ── v3.4 b3: changing plans (Z4, Z6) ──────────────────────────────────────

/** The formats whose plans the card changes (Roomba+ 4.9, I28). */
const EDITABLE_FORMATS = ['classic_legacy', 'classic_rooms', 'prime'];

/** Whether the card may change this robot's plans: the integration sent
 *  them as data, with what the format can store. */
export function canEditPlans(set: PlanSet | null): set is PlanSet & { limits: PlanLimits } {
  return !!set && set.source === 'integration' && !!set.limits && EDITABLE_FORMATS.includes(set.format ?? '');
}

/** A plan as one row of the Plan tab: Classic `classic_legacy` keeps one
 *  entry per weekday, and entries at the same time are one row. `ids` are
 *  the plans behind it. */
export interface PlanRow extends Plan { ids: string[] }

/**
 * One row per time. Merged: plans without a switch of their own that start
 * at the same time and clean the same — Classic over the calendar, and
 * `classic_legacy` (one entry a weekday). `classic_rooms` and Prime plans
 * are their own rows, so a row is one plan to change.
 */
export function planRows(set: PlanSet): PlanRow[] {
  const merge = set.source === 'calendar' || set.format === 'classic_legacy';
  const rows: PlanRow[] = [];
  for (const p of set.plans) {
    const same = merge && !p.switchId && p.time
      ? rows.find(r => !r.switchId && r.time === p.time && r.enabled === p.enabled && r.frequency === p.frequency
          && JSON.stringify(r.rooms) === JSON.stringify(p.rooms) && r.name === p.name)
      : undefined;
    if (same) {
      same.days = WEEKDAYS.filter(d => same.days.includes(d) || p.days.includes(d));
      same.ids.push(p.id);
    } else rows.push({ ...p, days: [...p.days], ids: [p.id] });
  }
  return rows.sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
}

/** The key of a row in the card's state: its plans' ids. */
export const rowKey = (r: { ids: string[] }): string => r.ids.join(',');

/** A plan being changed or made, as the card holds it. */
/** A room of a plan in the editor: its name, and its id where the plan
 *  has it (`map1/12`) — a room added in the editor goes by name, which
 *  the integration finds on the plan's map (I28). */
export interface DraftRoom { name: string; id: string | null }

/** b4 (Z5), Prime: what a plan cleans and how it runs. */
export interface PlanMore {
  /** In clean order; [] = whole home (or, for a new plan, the rooms of
   *  the plan Roomba+ starts it from). */
  rooms: DraftRoom[];
  name: string;
  frequency: string | null;
  padWetness: number | null;
}

export interface PlanDraft {
  /** `new`, or the row's key. */
  key: string;
  ids: string[];
  time: string;
  days: Weekday[];
  enabled: boolean | null;
  more: PlanMore;
  /** v3.5 (P2): on a day that has a cleaning — keep both (the default
   *  where the robot can) or replace it. */
  sameDay?: 'keep' | 'replace';
  was: { time: string; days: Weekday[]; enabled: boolean | null; more: PlanMore } | null;
}

const moreOf = (row: PlanRow | null): PlanMore => row
  ? { rooms: (row.rooms ?? []).map(r => ({ name: r.name, id: r.id })), name: row.name ?? '', frequency: row.frequency, padWetness: row.padWetness }
  : { rooms: [], name: '', frequency: 'weekly', padWetness: null };

export function draftFor(row: PlanRow | null): PlanDraft {
  if (!row) return { key: 'new', ids: [], time: '09:00', days: [], enabled: null, more: moreOf(null), was: null };
  const days = [...row.days];
  const time = row.time ?? '';
  const more = moreOf(row);
  return { key: rowKey(row), ids: [...row.ids], time, days, enabled: row.enabled, more,
    was: { time, days: [...days], enabled: row.enabled, more: { ...more, rooms: [...more.rooms] } } };
}

export const sameRooms = (a: DraftRoom[], b: DraftRoom[]) => a.length === b.length && a.every((r, i) => (r.id ?? r.name) === (b[i].id ?? b[i].name));
// An empty name is no change: Roomba+ keeps the name (review b4 #7).
const sameMore = (a: PlanMore, b: PlanMore) => sameRooms(a.rooms, b.rooms) && (!b.name.trim() || a.name.trim() === b.name.trim())
  && a.frequency === b.frequency && a.padWetness === b.padWetness;

/** Whether the plan behind an editor still is what was opened: the app may
 *  have changed it, or a twin may have taken over its id. */
export function draftCurrent(set: PlanSet, draft: PlanDraft): boolean {
  if (!draft.was) return true;
  const row = planRows(set).find(r => rowKey(r) === draft.key);
  if (!row) return false;
  const now = draftFor(row).was!;
  return now.time === draft.was.time && now.days.join() === draft.was.days.join() && sameMore(now.more, draft.was.more)
    && now.more.name === draft.was.more.name;
}

const HHMM_ONLY = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * A day this plan would take from another (Classic: one run a day), with
 * the time it has there. As the integration counts (`_entry_days`): every
 * plan the robot keeps, also one that is off; for a plan that exists, only
 * the days it gains — a day it has already stays its own (two app entries
 * on one day, review b3 #7). Prime keeps several a day: none.
 */
export function dayConflicts(set: PlanSet, draft: PlanDraft): { day: Weekday; time: string | null; off: boolean }[] {
  if (!set.limits?.onePerDay) return [];
  const own = new Set(draft.ids);
  const had = draft.was?.days ?? [];
  const out: { day: Weekday; time: string | null; off: boolean }[] = [];
  for (const day of WEEKDAYS) {
    if (!draft.days.includes(day) || had.includes(day)) continue;
    // Every other plan of that day: since 3.5 a day can have two.
    for (const other of plansOn(set.plans, day)) {
      if (!own.has(other.id)) out.push({ day, time: other.time, off: other.enabled === false });
    }
  }
  return out;
}

const minutesOf = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** What a day that already has a cleaning means for the draft (v3.5, P2). */
export interface SameDay {
  /** Hours the robot wants between two cleanings of a day; null: one a day. */
  gapH: number | null;
  /** The other cleanings on the days the draft gains. */
  taken: { day: Weekday; time: string | null; off: boolean }[];
  /** Cleanings of the draft's days it would come too close to. */
  close: { day: Weekday; time: string | null; off: boolean }[];
  /** Both can stay: offer the choice. */
  choice: boolean;
  /** Both stay. */
  keep: boolean;
  /** Too close to a cleaning on a day the plan already has — neither
   *  keeping nor replacing helps, only another time. */
  blocked: boolean;
}

/**
 * As the integration counts (`allow_same_day`): the start times, every plan
 * the robot keeps also one that is off, no wrap over midnight. A plan whose
 * time and days did not change is left alone — the app may have put two
 * cleanings closer together, and switching one off must still work.
 */
export function sameDay(set: PlanSet, draft: PlanDraft): SameDay {
  const taken = dayConflicts(set, draft);
  const gapH = set.limits?.onePerDay ? set.limits.sameDayGapH ?? null : null;
  if (gapH === null) return { gapH, taken, close: [], choice: false, keep: false, blocked: false };
  const had = draft.was?.days ?? [];
  const own = new Set(draft.ids);
  // With the time as it was, only the days that come in can collide anew:
  // the app may have put two closer on a day the plan already has.
  const looked = !draft.was || draft.was.time !== draft.time ? draft.days : draft.days.filter(d => !had.includes(d));
  const close = !HHMM_ONLY.test(draft.time) ? [] : WEEKDAYS.filter(d => looked.includes(d)).flatMap(day =>
    plansOn(set.plans, day)
      .filter(p => !own.has(p.id) && p.time !== null && Math.abs(minutesOf(p.time) - minutesOf(draft.time)) < gapH * 60)
      .map(p => ({ day, time: p.time, off: p.enabled === false })));
  const blocked = close.some(c => had.includes(c.day));
  const choice = taken.length > 0 && close.length === 0;
  return { gapH, taken, close, choice, keep: choice && draft.sameDay !== 'replace', blocked };
}

const sameDays = (a: Weekday[], b: Weekday[]) => a.length === b.length && a.every(d => b.includes(d));

/** Whether the draft can be saved: a valid time, at least one day, and —
 *  for a plan that exists — a change. */
export function draftReady(draft: PlanDraft, limits: PlanLimits | null = null): boolean {
  if (!HHMM_ONLY.test(draft.time) || !draft.days.length) return false;
  const w = draft.was;
  // A Prime plan with rooms keeps at least one: Roomba+ does not turn it
  // into a whole-home one (schedule_whole_home_unsupported).
  if (!limits?.roomsOptional && w && w.more.rooms.length > 0 && draft.more.rooms.length === 0) return false;
  return !w || w.time !== draft.time || !sameDays(w.days, draft.days) || w.enabled !== draft.enabled || !sameMore(w.more, draft.more);
}

/** A room as the integration takes it: its id where known, else its name. */
const roomRef = (r: DraftRoom) => r.id ?? r.name;

export type ScheduleService = 'create_schedule' | 'update_schedule' | 'delete_schedule';
export interface ScheduleCall { service: ScheduleService; data: Record<string, unknown> }

/** One call; the literal service and field names are what
 *  scripts/contract_check.py checks against the integration. */
const scheduleCall = (service: ScheduleService, data: Record<string, unknown>): ScheduleCall => ({ service, data });

/**
 * The calls that make the robot's schedule what the draft says, in order
 * (I28). Every call names the robot and, to change or delete, the plan's
 * id — on both generations.
 *
 * - A new plan: `create_schedule`.
 * - A row of one plan: `update_schedule` with what changed.
 * - A `classic_legacy` row of several weekdays: one `create_schedule` for
 *   the days at the new time (it replaces those days), and
 *   `delete_schedule` for the days taken off.
 *
 * `replace_day` only where the draft takes a day another plan has; the
 * card says so before saving (`dayConflicts`).
 */
export function saveCalls(set: PlanSet, draft: PlanDraft, vacuumId: string): ScheduleCall[] {
  const both = sameDay(set, draft);
  const replace = both.taken.length > 0 && !both.keep;
  // Also where the plan only moves on a day it shares already.
  const shares = both.gapH !== null && !replace
    && WEEKDAYS.some(d => draft.days.includes(d) && set.plans.some(p => !draft.ids.includes(p.id) && p.days.includes(d)));
  const allowSameDay = shares || undefined;
  const time = `${draft.time}:00`;
  const days = WEEKDAYS.filter(d => draft.days.includes(d));
  const w = draft.was;
  const L = set.limits;
  const m = draft.more;
  if (!w) {
    // b4 (Z5): rooms, name, how often and wetness where the format has
    // them. Without rooms a Prime plan cleans what its template does, a
    // Classic one the whole home.
    const newRooms = L?.rooms && m.rooms.length ? m.rooms.map(roomRef) : undefined;
    const newName = L?.name && m.name.trim() ? m.name.trim() : undefined;
    const newFrequency = m.frequency && m.frequency !== 'weekly' && L?.frequency.includes(m.frequency) ? m.frequency : undefined;
    const newWetness = L?.padWetness && m.padWetness !== null ? m.padWetness : undefined;
    const call = scheduleCall('create_schedule', {
      entity_id: vacuumId, days: days, time: time, replace_day: replace, allow_same_day: allowSameDay,
      rooms: newRooms, name: newName, frequency: newFrequency, pad_wetness: newWetness,
    });
    for (const k of Object.keys(call.data)) if (call.data[k] === undefined) delete call.data[k];
    return [call];
  }
  if (draft.ids.length === 1) {
    // What changed, else undefined (dropped below). Plain names in the call
    // so scripts/contract_check.py reads its fields.
    const newEnabled = set.limits?.enabled && draft.enabled !== null && w.enabled !== draft.enabled ? draft.enabled : undefined;
    const newDays = sameDays(w.days, days) ? undefined : days;
    const newTime = w.time !== draft.time ? time : undefined;
    const replaceDay = replace || undefined;
    const newSameDay = newDays || newTime ? allowSameDay : undefined;
    // `rooms: []` is the whole home, where a plan can become one.
    const newRooms = L?.rooms && (m.rooms.length || L.roomsOptional) && !sameRooms(w.more.rooms, m.rooms) ? m.rooms.map(roomRef) : undefined;
    const newName = L?.name && m.name.trim() && m.name.trim() !== w.more.name.trim() ? m.name.trim() : undefined;
    const newFrequency = L?.frequency.includes(m.frequency ?? '') && m.frequency !== w.more.frequency ? m.frequency : undefined;
    // The plan's wetness goes again with changed rooms where a room goes by
    // name (Roomba+ up to 4.9.0b4, review b4 #6), so the added one gets it
    // too. By id (4.9.0b5) Roomba+ gives an added room the settings of the
    // plan's first room of its kind; a wetness sent along would make the
    // rooms' own wetness one again (review I33-2 #1).
    const byName = !!newRooms && m.rooms.some(r => !r.id);
    const newWetness = L?.padWetness && m.padWetness !== null && (m.padWetness !== w.more.padWetness || byName) ? m.padWetness : undefined;
    const call = scheduleCall('update_schedule', {
      entity_id: vacuumId, schedule_id: draft.ids[0],
      days: newDays, time: newTime, enabled: newEnabled, replace_day: replaceDay,
      allow_same_day: newSameDay,
      rooms: newRooms, name: newName, frequency: newFrequency, pad_wetness: newWetness,
    });
    for (const k of Object.keys(call.data)) if (call.data[k] === undefined) delete call.data[k];
    return Object.keys(call.data).length > 2 ? [call] : [];
  }
  // Several Classic weekdays as one row (`classic_legacy`: the id is the day).
  const calls: ScheduleCall[] = [];
  const added = days.filter(d => !w.days.includes(d));
  if (w.time !== draft.time) {
    calls.push(scheduleCall('create_schedule', { entity_id: vacuumId, days: days, time: time, replace_day: true }));
  } else if (added.length) {
    calls.push(scheduleCall('create_schedule', { entity_id: vacuumId, days: added, time: time, replace_day: replace }));
  }
  for (const id of draft.ids) {
    const plan = set.plans.find(p => p.id === id);
    if (plan && !plan.days.some(d => days.includes(d))) {
      calls.push(scheduleCall('delete_schedule', { entity_id: vacuumId, schedule_id: id }));
    }
  }
  return calls;
}

/** The calls that delete a row: each plan behind it. */
export function deleteCalls(draft: PlanDraft, vacuumId: string): ScheduleCall[] {
  return draft.ids.map(id => scheduleCall('delete_schedule', { entity_id: vacuumId, schedule_id: id }));
}

/** What the robot answered to the last write (I29): a plan like
 *  `/schedules` lists it, `confirmed`, and the ids the write left. */
export interface SaveAnswer { confirmed?: unknown; time?: unknown; days?: unknown; ids?: unknown }

/**
 * How the stored plan compares with the draft (Z6): `unconfirmed` — sent,
 * but the robot did not report back in time; `differs` — it stored another
 * time or other days (the stored ones given); else `ok`.
 *
 * `answer` is the answer to the last write, `sent` that call's `days`.
 * `classic_legacy` answers with the plan of the first day only; its days
 * are the ids the write left, one per weekday — compared with the days
 * that call sent. Other formats answer with the whole plan.
 */
export function compareSaved(set: PlanSet, draft: PlanDraft, answer: SaveAnswer | null, sent: Weekday[] | null):
  { kind: 'ok' } | { kind: 'unconfirmed' } | { kind: 'differs'; time: string | null; days: Weekday[] } {
  if (!answer || answer.confirmed !== true) return { kind: 'unconfirmed' };
  const time = typeof answer.time === 'string' && HHMM_ONLY.test(answer.time.slice(0, 5)) ? answer.time.slice(0, 5) : null;
  const legacy = set.format === 'classic_legacy';
  const raw = legacy ? answer.ids : answer.days;
  const days = Array.isArray(raw) ? WEEKDAYS.filter(d => (raw as unknown[]).includes(d)) : null;
  const expect = legacy ? (sent ?? draft.days) : draft.days;
  const timeOk = time === null || time === draft.time;
  const daysOk = days === null || sameDays(days, expect);
  return timeOk && daysOk ? { kind: 'ok' } : { kind: 'differs', time, days: days ?? [] };
}

function classicRoomOptions(hass: HomeAssistant, n: string): { name: string; kind: 'room' | 'zone'; map: string | null; id: null }[] {
  const id = zoneSelectId(hass, n);
  const a = id ? hass.states[id]?.attributes ?? {} : {};
  // `pmap_id` is the list's own map only on the account's select; the local
  // one names there the map of the last command.
  const map = a.source === 'cloud' && typeof a.pmap_id === 'string' && a.pmap_id ? a.pmap_id : null;
  const types = a.segment_type && typeof a.segment_type === 'object' ? a.segment_type as Record<string, unknown> : {};
  const names = Array.isArray(a.options) ? (a.options as unknown[]).filter((o): o is string => typeof o === 'string') : [];
  return names.map(name => ({ name, kind: types[name] === 'zone' ? 'zone' as const : 'room' as const, map, id: null }));
}

/** b4 (Z5): the rooms and zones a plan can clean, from the robot's room
 *  list. Prime (`prime_zone_select`): with the map each is on
 *  (`segment_map`) and its id. Classic: the list the card cleans rooms
 *  from, that of the active map, by name — Roomba+ looks a name up there
 *  first. */
export function planRoomOptions(hass: HomeAssistant, n: string): { options: { name: string; kind: 'room' | 'zone'; map: string | null; id: string | null }[]; mapCount: number | null } {
  const sel = robot(hass, n).st('select', 'prime_zone_select');
  // How many maps the robot has: the map select lists them after "follow
  // the robot" — null where it is missing or has not read them.
  const mapSel = robot(hass, n).st('select', 'prime_map');
  const listed = Array.isArray(mapSel?.attributes?.options) ? (mapSel!.attributes.options as unknown[]).length - 1 : 0;
  const mapCount = mapSel && mapSel.state !== 'unavailable' && listed > 0 ? listed : null;
  if (!sel) return { options: classicRoomOptions(hass, n), mapCount };
  if (sel.state === 'unavailable') return { options: [], mapCount };
  const obj = (k: string): Record<string, unknown> => {
    const v = sel.attributes?.[k];
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
  };
  const types = obj('segment_type');
  const maps = obj('segment_map');
  // I33 (Roomba+ 4.9.0b5): each room's id as the plan actions take it
  // (`map/12`, `map/zid_3`); a name two maps share carries its floor.
  const ids = obj('segment_id');
  const names = Array.isArray(sel.attributes?.options) ? (sel.attributes.options as unknown[]).filter((o): o is string => typeof o === 'string') : [];
  return {
    options: names.map(name => ({ name, kind: types[name] === 'zone' ? 'zone' as const : 'room' as const,
      map: typeof maps[name] === 'string' && maps[name] ? maps[name] as string : null,
      id: typeof ids[name] === 'string' && ids[name] ? ids[name] as string : null })),
    mapCount,
  };
}
