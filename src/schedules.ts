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
}

export interface QuietWindow { start: string; end: string; enabled: boolean | null }

export interface PlanSet {
  source: 'integration' | 'calendar';
  format: string | null;
  canCreate: boolean;
  cannotCreateReason: string | null;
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
    });
  }
  const quiet = Array.isArray(j.quiet_hours) ? (j.quiet_hours as unknown[]) : [];
  return {
    source: 'integration',
    format: str(j.format),
    canCreate: j.can_create === true,
    cannotCreateReason: str(j.cannot_create_reason),
    plans: sortPlans(plans),
    quietHours: quiet.flatMap(q => quietWindow(q)),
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
    if (!s || s.state === 'unavailable' || s.state === 'unknown') continue;
    const name = str(s.attributes?.friendly_name);
    const stamp = name?.match(/(?:^|\s)(\d{2}:\d{2})$/)?.[1] ?? null;
    plans.push({
      id: sw, enabled: s.state === 'on', name, days: [], time: stamp && HHMM.test(stamp) ? stamp : null,
      frequency: null, rooms: null, mode: null, padWetness: null, switchId: sw, nextRun: null,
    });
  }
  const quiet = robot(hass, n).st('binary_sensor', 'prime_quiet_hours')?.attributes?.windows;
  return {
    source: 'calendar', format: null, canCreate: false, cannotCreateReason: null,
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

