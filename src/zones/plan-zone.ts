/**
 * plan-zone.ts — v3.4: the Plan tab.
 *
 * Built like the alarm list of a phone, because that is the pattern people
 * already know for "things that happen at a time on some weekdays":
 *
 * 1. **When next** — "Tomorrow, 08:30" (today / tomorrow / weekday, in Home
 *    Assistant's time zone) and, where the robot keeps one schedule
 *    (Classic), a real switch for it. A schedule paused by presence says so
 *    and cannot be switched here.
 * 2. **The plans** — one row per time: the time large, seven weekday dots
 *    (the days it runs filled), what it cleans and how often; a Prime plan
 *    has its own switch. Classic entries at the same time are one row
 *    ("08:30 · M W F"), so the list is the week — no second grid repeating
 *    it.
 * 3. **Quiet hours** (Prime): the window, changed here since v3.5, with what
 *    is known about them said beside it (decision E2).
 * 4. **Good times to clean** — the presence-derived and the best window and
 *    the people at home, quieter, at the end.
 *
 * lit-html. Switches go through the card's handlers: a plan's through
 * `data-switch-entity`, the schedule's through `data-hold-action`.
 *
 * b3 (Z4, Z6): with Roomba+ 4.9 a row opens its editor like an alarm —
 * the time, the days, on/off where the format has it, delete with a second
 * tap — and **New plan** makes one. Classic keeps one run a weekday: the
 * editor says so and names the days it would take from another plan before
 * anything is saved. What the robot stored comes back in a line above the
 * plans when it is not what was asked (or not confirmed yet).
 */
import { html, nothing, TemplateResult } from 'lit-html';
import { HomeAssistant, CardConfig, RobotCapabilities } from '../types.js';
import { t } from '../i18n/index.js';
import { robot } from '../registry.js';
import { weekdayTime, clock, whenText } from '../utils.js';
import {
  Plan, PlanSet, PlanRow, PlanDraft, DraftRoom, Weekday, WEEKDAYS, schedulePause, planRows, rowKey,
  canEditPlans, sameDay, draftReady, QuietWindow,
} from '../schedules.js';

/** b4 (Z5): a room or zone a plan can clean. */
export interface PlanRoomOption {
  name: string; kind: 'room' | 'zone'; map: string | null;
  /** I33 (Roomba+ 4.9.0b5): the id the plan actions take (`map/12`,
   *  `map/zid_3`); null or missing with an older Roomba+. */
  id?: string | null;
}

/** The list names the rooms' ids (Roomba+ 4.9.0b5): rooms then go by id,
 *  and only those with one are offered. */
export const roomsById = (options: PlanRoomOption[]) => options.some(o => !!o.id);

/** The map of a room id (`map/12` → `map`); null for one without (`zid_3`). */
const mapOf = (id: string | null | undefined) => {
  const i = id ? id.indexOf('/') : -1;
  return i > 0 ? id!.slice(0, i) : null;
};

const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
const FREQ_KEY: Record<string, Parameters<typeof t>[1]> = {
  weekly: 'plan.weekly', bi_weekly: 'plan.biWeekly', monthly: 'plan.monthly', once: 'plan.once',
};

/**
 * The rooms a plan can take (review b4 #1, #2, #4; b4-2 B1, S1). Roomba+
 * finds a room sent by name by its number and places it on the plan's own
 * map, and its names are one table across all maps — so a room of
 * another floor, or one of two rooms of the same name, would become the
 * room of that number on the plan's floor. Rooms are added only where the
 * robot surely has one map: the map select lists one (`mapCount`), and
 * neither the plans' room ids nor the room list show a second. Zones only
 * those the plan has — a zone by name is found only among the zones of
 * the last command. A new plan only where some plan has rooms to start
 * from (a whole-home template refuses rooms). Null where rooms cannot be
 * added here; a plan's own rooms then stay, sent by id.
 */
export function roomChoices(options: PlanRoomOption[], draft: PlanDraft, set: PlanSet, mapCount: number | null): PlanRoomOption[] | null {
  if (set.limits?.roomsOptional) return classicRoomChoices(options, draft);
  if (roomsById(options)) return roomChoicesById(options, draft, set);
  const planMaps = new Set(set.plans.flatMap(p => p.rooms ?? []).filter(r => r.id.includes('/')).map(r => r.id.split('/')[0]));
  const listMaps = new Set(options.map(o => o.map).filter((m): m is string => !!m));
  if (mapCount !== 1 || planMaps.size > 1 || listMaps.size > 1) return null;
  if (!draft.was) {
    const someWithRooms = set.plans.some(p => (p.rooms ?? []).length > 0);
    return someWithRooms ? options.filter(o => o.kind === 'room') : null;
  }
  const own = new Set(draft.was.more.rooms.map(r => r.name));
  return options.filter(o => o.kind === 'room' || own.has(o.name));
}

/**
 * Classic (Roomba+ 4.9.3): the robot's room list is that of its active map.
 * A plan is for one map, and Roomba+ refuses a mix, so a plan with a room
 * of another map takes none of them. Null where none can be added.
 */
function classicRoomChoices(options: PlanRoomOption[], draft: PlanDraft): PlanRoomOption[] | null {
  if (!options.length) return null;
  const map = options[0].map;
  const elsewhere = [...(draft.was?.more.rooms ?? []), ...draft.more.rooms].some(r => map && mapOf(r.id) && mapOf(r.id) !== map);
  return elsewhere ? null : options;
}

/**
 * The rooms a plan can take where every room has its id (I33, Roomba+
 * 4.9.0b5). An id carries its map, and Roomba+ refuses a room of another
 * map, so: a plan takes the rooms and zones of its own map — the map its
 * rooms are on. A new plan is made from a plan with rooms on the map of
 * the rooms picked (never another robot's), so it takes those of a map
 * one of the plans has rooms on, and once one is picked, those of that
 * map. A map id is the robot's own, so a plan of the home on another
 * robot's map finds none here. Null where none can be added.
 */
function roomChoicesById(options: PlanRoomOption[], draft: PlanDraft, set: PlanSet): PlanRoomOption[] | null {
  const onMaps = (maps: Set<string | null>) => {
    const list = options.filter(o => maps.has(mapOf(o.id)) && mapOf(o.id) !== null);
    return list.length ? list : null;
  };
  if (draft.was) {
    const maps = new Set(draft.was.more.rooms.map(r => mapOf(r.id)));
    return maps.size === 1 && !maps.has(null) ? onMaps(maps) : null;
  }
  const planMaps = new Set(set.plans.filter(p => p.robot !== 'other').flatMap(p => p.rooms ?? []).map(r => mapOf(r.id)));
  const pickedMaps = new Set(draft.more.rooms.map(r => mapOf(r.id)));
  if (pickedMaps.size === 0) return onMaps(planMaps);
  return pickedMaps.size === 1 && planMaps.has([...pickedMaps][0]) ? onMaps(pickedMaps) : null;
}

/** What the card shows after a write (Z6). */
export type PlanNote =
  | { kind: 'saved'; what?: string } | { kind: 'quiet'; start: string; end: string } | { kind: 'deleted' } | { kind: 'unconfirmed' }
  /** Deleted, but the plans read again still list it. */
  | { kind: 'deleteUnconfirmed' }
  | { kind: 'differs'; time: string | null; days: Weekday[] }
  /** A refusal whose editor closed: of several calls, one went through and
   *  the plans read again no longer have the row (review b3 #5). */
  | { kind: 'error'; message: string };

export interface PlanProps {
  hass: HomeAssistant;
  config: CardConfig;
  caps: RobotCapabilities;
  n: string;
  lang: string;
  set: PlanSet | null;
  loading: boolean;
  error: boolean;
  /** 0 = Sunday … 6 = Saturday (heatmap.firstWeekdayIndex). */
  firstWeekday: number;
  /** The robot's name, cut off the front of a plan switch's name. */
  robotLabel: string;
  pending: (key: string) => boolean;
  now?: number;
  /** b3: the plan being changed or made, if any. */
  draft?: PlanDraft | null;
  /** b3: Delete was tapped once; the second tap deletes. */
  deleteArmed?: boolean;
  /** b3: the refusal of the last write, in the integration's words. */
  writeError?: string | null;
  /** b3: the last write is still waiting for the robot (Classic waits up to 10 s). */
  slow?: (key: string) => boolean;
  note?: PlanNote | null;
  /** b4 (Z5): the rooms and zones a plan can clean, with the map (floor)
   *  each is on, from the robot's room list. */
  planRooms?: PlanRoomOption[];
  /** How many maps the robot has (`select.*_prime_map`), null unknown. */
  mapCount?: number | null;
  /** The robot's pad wetness levels (Prime, `pad_wetness_levels`), 0 when
   *  it has no choice or has not said. */
  wetnessLevels?: number;
  /** Several Prime robots in Home Assistant: their home's plans are listed
   *  for each, and the card cannot tell whose a plan is — it only shows
   *  (review b3 #3, until the integration says, I30). */
  severalPrime?: boolean;
  /** v3.5 (P1): the quiet hours being changed, if any. */
  quietDraft?: Pick<QuietWindow, 'start' | 'end'> | null;
}

/** WEEKDAYS is Monday first; JS (and firstWeekdayIndex) Sunday = 0. */
const jsIndex = (d: Weekday) => (WEEKDAYS.indexOf(d) + 1) % 7;

/** The week from the user's first weekday. */
export function orderedWeek(firstWeekday: number): Weekday[] {
  return [...WEEKDAYS].sort((a, b) => ((jsIndex(a) - firstWeekday + 7) % 7) - ((jsIndex(b) - firstWeekday + 7) % 7));
}

/** A weekday's name in the user's language (2024-01-01 was a Monday). */
export function dayName(d: Weekday, locale: string, style: 'narrow' | 'short' | 'long' = 'short'): string {
  const date = new Date(Date.UTC(2024, 0, 1 + WEEKDAYS.indexOf(d), 12));
  try { return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(date); } catch { return d; }
}

/** "Every day", "Mon–Fri", "Weekends", else the days in week order. */
export function daysText(days: Weekday[], lang: string, locale: string, firstWeekday: number): string {
  if (days.length === 7) return t(lang, 'plan.everyDay');
  const weekdays: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
  if (days.length === 5 && weekdays.every(d => days.includes(d))) return t(lang, 'plan.weekdays');
  if (days.length === 2 && days.includes('sat') && days.includes('sun')) return t(lang, 'plan.weekends');
  return orderedWeek(firstWeekday).filter(d => days.includes(d)).map(d => dayName(d, locale)).join(', ');
}

/**
 * What a plan cleans: its rooms, the whole home, or — before Roomba+ 4.9 —
 * its switch's label. That name is "<robot> Schedule – <rooms> <days>
 * <time>" in every language the integration ships ("Zeitplan – …"); the
 * robot, the word before the dash and the time (shown large already) are
 * left off.
 */
export function whatText(p: Plan, lang: string, robotLabel: string): string {
  if (p.rooms && p.rooms.length) return p.rooms.map(r => r.name).join(', ');
  if (p.rooms && !p.rooms.length) return t(lang, 'plan.wholeHome');
  if (!p.name) return '';
  let s = robotLabel && p.name.startsWith(`${robotLabel} `) ? p.name.slice(robotLabel.length + 1) : p.name;
  const dash = s.indexOf(' – ');
  if (dash >= 0) s = s.slice(dash + 3);
  return s.replace(/\s*\d{1,2}:\d{2}(\s?[AaPp]\.?[Mm]\.?)?$/, '').trim();
}

function frequencyText(p: Plan, lang: string): string {
  switch (p.frequency) {
    case 'bi_weekly': return t(lang, 'plan.biWeekly');
    case 'monthly': return t(lang, 'plan.monthly');
    case 'once': return t(lang, 'plan.once');
    default: return '';
  }
}

const known = (s?: string) => !!s && s !== 'unknown' && s !== 'unavailable';

/** The next run as an instant: `next_clean`, else the schedule calendar's
 *  next event (wall time) — the header's source. */
function nextRunAt(hass: HomeAssistant, n: string, now: number): { when: Date; timeZone?: string } | null {
  const R = robot(hass, n);
  const next = R.st('sensor', 'next_clean')?.state;
  if (known(next)) {
    const d = new Date(next!);
    if (!isNaN(d.getTime()) && d.getTime() >= now) return { when: d, timeZone: hass.config?.time_zone };
  }
  const cal = R.st('calendar', 'schedule');
  const start = cal?.state === 'off' ? cal.attributes?.start_time : undefined;
  if (typeof start === 'string') {
    const d = new Date(start.replace(' ', 'T'));
    if (!isNaN(d.getTime()) && d.getTime() >= now) return { when: d };
  }
  return null;
}

function summary(props: PlanProps): TemplateResult {
  const { hass, n, lang } = props;
  const locale = hass.language || 'en';
  const now = props.now ?? Date.now();
  const R = robot(hass, n);
  const holdSwitch = R.id('switch', 'schedule_hold');
  const { held, byPresence } = schedulePause(hass, n);
  const next = held ? null : nextRunAt(hass, n, now);
  const line = held
    ? t(lang, byPresence ? 'plan.pausedPresence' : 'plan.paused')
    : next ? whenText(next.when, locale, next.timeZone, now) : t(lang, 'plan.noNext');
  const pending = props.pending('hold');
  return html`<div class="rpc-plan-summary">
    <div class="rpc-plan-next">
      <div class="rpc-schedule-label">${t(lang, 'plan.nextRun')}</div>
      <div class="rpc-plan-next-when${held ? ' rpc-plan-held' : ''}" role="status">${line}</div>
    </div>
    ${holdSwitch ? html`<div class="rpc-plan-master">
      <span class="rpc-setting-label" id="rpc-plan-master">${t(lang, 'plan.schedule')}</span>
      <button class="rpc-setting-toggle${held ? '' : ' rpc-setting-on'}" role="switch"
          aria-checked=${held ? 'false' : 'true'} aria-labelledby="rpc-plan-master"
          aria-describedby=${byPresence ? 'rpc-plan-next-why' : nothing}
          ?disabled=${byPresence || pending || hass.states[holdSwitch]?.state === 'unavailable'}
          data-hold-action="toggle">
        <span aria-hidden="true">${held ? '○' : '●'}</span> ${t(lang, held ? 'settings.off' : 'settings.on')}
      </button>
    </div>` : nothing}
    ${byPresence ? html`<div class="rpc-plan-why" id="rpc-plan-next-why">${t(lang, 'schedule.holdTooltip')}</div>` : nothing}
  </div>`;
}

function dayDots(p: Plan, locale: string, firstWeekday: number): TemplateResult {
  return html`<span class="rpc-plan-days" aria-hidden="true">
    ${orderedWeek(firstWeekday).map(d => html`<span class="rpc-plan-dot${p.days.includes(d) ? ' rpc-plan-dot--on' : ''}">${dayName(d, locale, 'narrow')}</span>`)}
  </span>`;
}

function planRow(props: PlanProps, p: PlanRow, editable: boolean): TemplateResult {
  const { hass, lang } = props;
  const locale = hass.language || 'en';
  // I30: another robot's plan says whose it is.
  const owner = p.robot === 'other'
    ? (p.robotEntity && hass.states[p.robotEntity]?.attributes?.friendly_name
        ? t(lang, 'plan.ofRobot', { name: String(hass.states[p.robotEntity].attributes.friendly_name) })
        : t(lang, 'plan.otherRobot'))
    : '';
  const what = [owner, whatText(p, lang, props.robotLabel), frequencyText(p, lang)].filter(Boolean).join(' · ');
  const labelId = `rpc-plan-${p.id.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  const sw = p.switchId ? hass.states[p.switchId] : undefined;
  const on = sw ? sw.state === 'on' : p.enabled;
  const days = p.days.length ? daysText(p.days, lang, locale, props.firstWeekday) : '';
  const key = rowKey(p);
  const open = props.draft?.key === key;
  // A row without a time or days (a Prime plan the cloud lists oddly) is
  // shown, not changed.
  const canOpen = editable && !!p.time && p.days.length > 0;
  // Spans: the content of a button is phrasing content.
  const content = html`
      <span class="rpc-plan-time">${p.time ? clock(p.time, locale) : t(lang, 'plan.noTime')}</span>
      ${p.days.length ? dayDots(p, locale, props.firstWeekday) : nothing}
      <span class="rpc-visually-hidden">${days}</span>
      ${what ? html`<span class="rpc-plan-sub">${what}</span>` : nothing}`;
  return html`<div class="rpc-plan-row${on === false ? ' rpc-plan-off' : ''}${open ? ' rpc-plan-row--open' : ''}">
    ${canOpen
      ? html`<button class="rpc-plan-what rpc-plan-open" id=${labelId} data-plan-edit=${key}
          aria-expanded=${open ? 'true' : 'false'} aria-controls=${open ? 'rpc-plan-editor' : nothing}
          ?disabled=${props.pending('plan:save') || props.pending('plan:delete')}
          title=${t(lang, 'plan.edit')}>${content}</button>`
      : html`<div class="rpc-plan-what" id=${labelId}>${content}</div>`}
    ${sw ? html`<button class="rpc-setting-toggle${on ? ' rpc-setting-on' : ''}" role="switch"
        aria-checked=${on ? 'true' : 'false'} aria-labelledby=${labelId}
        ?disabled=${sw.state === 'unavailable' || props.pending(`switch:${p.switchId}`) || p.robot === 'other'}
        title=${p.robot === 'other' ? owner : nothing}
        data-switch-entity=${p.switchId!}>
        <span aria-hidden="true">${on ? '●' : '○'}</span> ${t(lang, on ? 'settings.on' : 'settings.off')}
      </button>` : nothing}
  </div>
  ${open ? editor(props, p) : nothing}`;
}

/**
 * b4 (Z5): rooms (in clean order), how often, wetness and name — each only
 * where the format keeps it (`limits`). On Prime a whole-home plan stays
 * whole home (Roomba+ does not turn one into a room plan) and a room plan
 * keeps at least one room; on Classic no rooms means the whole home.
 */
function moreFields(props: PlanProps, row: PlanRow | null, draft: PlanDraft, isNew: boolean, busy: boolean): TemplateResult | typeof nothing {
  const { lang } = props;
  const L = props.set?.limits;
  if (!L) return nothing;
  const m = draft.more;
  const wholeHome = !isNew && draft.was!.more.rooms.length === 0;
  // Review b4 #3, b4-2 N3: with several Prime robots only this robot's own
  // plans take rooms. One Roomba+ cannot place, or the home's, may be on
  // another robot's map, where this robot's room numbers are other rooms.
  // Without ids, rooms are added only to this robot's own plans; with ids
  // a room of another robot's map is never offered (roomChoicesById).
  const options = props.planRooms ?? [];
  const byId = roomsById(options);
  const unplaced = !L.roomsOptional && !!props.severalPrime && row?.robot !== 'own' && !byId;
  const choices = L.rooms && !(wholeHome && !L.roomsOptional) && !unplaced ? roomChoices(options, draft, props.set!, props.mapCount ?? null) : null;
  // A room is known by its id where it has one (two rooms of a plan may
  // share a name, review b4-2 N6), else by its name.
  const key = (r: DraftRoom) => r.id ?? r.name;
  const picked = new Map(m.rooms.map((r, i) => [key(r), i + 1]));
  // The plan's rooms keep their place, also taken out, and can be put back
  // with their id (b4-2 N5); then rooms added here, then the others offered.
  const had = draft.was?.more.rooms ?? [];
  const mine = [...had, ...m.rooms].filter((r, i, all) => all.findIndex(o => key(o) === key(r)) === i);
  // By id where the list has them (I33): a name two maps share carries its
  // floor in the list, and the plan's own rooms come by id.
  const offered = (choices ?? []).filter(c => !mine.some(r => c.id ? key(r) === c.id : r.name === c.name)).map(c => ({ name: c.name, id: c.id ?? null }));
  const listed = new Map(options.filter(o => o.id).map(o => [o.id!, o.name]));
  const roomBtn = (room: DraftRoom) => {
    const name = room.name;
    const n = picked.get(key(room));
    // A room without a name comes with its id as its name: shown by the
    // list's name for that id, else as its number — never as `map/12`. A
    // name with a slash in it (`Kids/Guest`) stays a name.
    const unnamed = name === room.id || /^[^/]+\/(?:zid_)?\d+$/.test(name);
    const num = unnamed ? /(\d+)$/.exec(name) : null;
    const fromList = unnamed && room.id ? listed.get(room.id) : undefined;
    const text = (fromList && !/^(?:[^/]+\/)?(?:zid_)?\d+$/.test(fromList) ? fromList : null) || (num ? `#${num[1]}` : name);
    return html`<button class="rpc-plan-room${n ? ' rpc-plan-room--on' : ''}" data-plan-room=${name}
      data-plan-room-id=${room.id ?? nothing}
      aria-pressed=${n ? 'true' : 'false'} ?disabled=${busy || (!choices && !n && !room.id)}>${n ? html`<span class="rpc-plan-room-n" aria-hidden="true">${n}</span>` : nothing}${text}${n
        ? html`<span class="rpc-visually-hidden">, ${n}</span>` : nothing}</button>`;
  };
  const freqs = L.frequency.length > 1 ? L.frequency : [];
  // Review b4 #6: wetness where the plan mops (its mode is not vacuum only),
  // up to the robot's levels; not for a new plan (its template decides).
  const levels = props.wetnessLevels ?? 0;
  const showWet = L.padWetness && !isNew && draft.was!.more.padWetness !== null && levels >= 2
    && (row?.mode ?? null) !== 'vacuum' && m.rooms.length > 0;
  // A new plan without rooms to pick starts as a copy (`plan.newCopies`).
  // Picked rooms stay in view, also where a reload took the offer away.
  const showRooms = L.rooms && !(isNew && !choices && !m.rooms.length);
  return html`
    ${showRooms ? html`<div class="rpc-plan-field">
      <span class="rpc-schedule-label" id="rpc-plan-rooms-label">${t(lang, 'plan.rooms')}</span>
      ${wholeHome && !choices ? html`<div class="rpc-plan-hint">${t(lang, 'plan.wholeHome')} · ${t(lang, 'plan.wholeHomeStays')}</div>`
        : html`<div class="rpc-plan-room-picks" role="group" aria-labelledby="rpc-plan-rooms-label">
            ${[...mine, ...offered].map(roomBtn)}
          </div>
          ${!choices ? html`<div class="rpc-plan-hint">${t(lang, 'plan.roomsInApp')}</div>` : nothing}
          ${m.rooms.length ? nothing : L.roomsOptional ? html`<div class="rpc-plan-hint">${t(lang, 'plan.noRoomsWholeHome')}</div>`
            : !isNew ? html`<div class="rpc-plan-hint">${t(lang, 'plan.keepOneRoom')}</div>` : nothing}`}
    </div>` : nothing}
    ${freqs.length ? html`<div class="rpc-plan-field">
      <span class="rpc-schedule-label" id="rpc-plan-freq-label">${t(lang, 'plan.frequency')}</span>
      <div class="rpc-plan-chips" role="group" aria-labelledby="rpc-plan-freq-label">
        ${freqs.map(f => html`<button class="rpc-pass-chip${m.frequency === f ? ' rpc-pass-chip--selected' : ''}" data-plan-freq=${f}
          aria-pressed=${m.frequency === f ? 'true' : 'false'} ?disabled=${busy}>${cap(FREQ_KEY[f] ? t(lang, FREQ_KEY[f]) : f)}</button>`)}
      </div>
    </div>` : nothing}
    ${showWet ? html`<div class="rpc-plan-field">
      <span class="rpc-schedule-label" id="rpc-plan-wet-label">${t(lang, 'clean.wetness')}</span>
      <div class="rpc-plan-chips" role="group" aria-labelledby="rpc-plan-wet-label">
        ${[1, 2, 3].slice(0, Math.min(3, levels)).map(v => html`<button class="rpc-pass-chip${m.padWetness === v ? ' rpc-pass-chip--selected' : ''}" data-plan-wet=${String(v)}
          aria-pressed=${m.padWetness === v ? 'true' : 'false'} ?disabled=${busy}>${v}</button>`)}
      </div>
    </div>` : nothing}
    ${L.name ? html`<label class="rpc-plan-field">
      <span class="rpc-schedule-label">${t(lang, 'plan.name')}</span>
      <input class="rpc-plan-name-input" type="text" maxlength="40" data-plan-name .value=${m.name} ?disabled=${busy}
        placeholder=${t(lang, 'plan.namePlaceholder')}>
    </label>` : nothing}`;
}

/** "Mon 08:00, Fri" — the days a Classic plan would take from another. */
function conflictText(list: { day: Weekday; time: string | null; off: boolean }[], locale: string, lang: string): string {
  return list.map(c => `${dayName(c.day, locale)}${c.time ? ` ${clock(c.time, locale)}` : ''}${c.off ? ` (${t(lang, 'settings.off')})` : ''}`).join(', ');
}

/**
 * The editor under a row, or at the end for a new plan: time, days, on/off
 * where the format keeps it per plan without a switch of its own
 * (`classic_rooms`), the Classic rule, the days it would take, the
 * refusal, and Save / Cancel / Delete.
 */
function editor(props: PlanProps, row: PlanRow | null): TemplateResult {
  const { hass, lang } = props;
  const set = props.set!;
  const draft = props.draft!;
  const locale = hass.language || 'en';
  const isNew = !draft.was;
  const saving = props.pending('plan:save');
  const deleting = props.pending('plan:delete');
  const busy = saving || deleting;
  const both = sameDay(set, draft);
  const replacing = both.taken.length > 0 && !both.keep;
  const ready = draftReady(draft, set.limits) && !both.blocked;
  const showEnabled = !isNew && !!set.limits?.enabled && !row?.switchId && draft.enabled !== null;
  const slow = props.slow?.('plan:save') || props.slow?.('plan:delete');
  const deleteLabel = t(lang, props.deleteArmed ? 'plan.deleteConfirm' : 'plan.delete');
  return html`<div class="rpc-plan-editor" id="rpc-plan-editor" role="group"
      aria-label=${t(lang, isNew ? 'plan.add' : 'plan.edit')}>
    <label class="rpc-plan-field">
      <span class="rpc-schedule-label">${t(lang, 'plan.time')}</span>
      <input class="rpc-plan-time-input" type="time" step="60" required data-plan-time .value=${draft.time} ?disabled=${busy}>
    </label>
    <div class="rpc-plan-field">
      <span class="rpc-schedule-label" id="rpc-plan-days-label">${t(lang, 'plan.days')}</span>
      <div class="rpc-plan-day-picks" role="group" aria-labelledby="rpc-plan-days-label">
        ${orderedWeek(props.firstWeekday).map(d => {
          const on = draft.days.includes(d);
          return html`<button class="rpc-plan-day${on ? ' rpc-plan-day--on' : ''}" data-plan-day=${d}
            aria-pressed=${on ? 'true' : 'false'} aria-label=${dayName(d, locale, 'long')} ?disabled=${busy}
            >${dayName(d, locale, 'narrow')}</button>`;
        })}
      </div>
    </div>
    ${showEnabled ? html`<div class="rpc-plan-field rpc-plan-field--row">
      <span class="rpc-setting-label" id="rpc-plan-enabled-label">${t(lang, 'plan.active')}</span>
      <button class="rpc-setting-toggle${draft.enabled ? ' rpc-setting-on' : ''}" role="switch"
          aria-checked=${draft.enabled ? 'true' : 'false'} aria-labelledby="rpc-plan-enabled-label"
          data-plan-enabled ?disabled=${busy}>
        <span aria-hidden="true">${draft.enabled ? '●' : '○'}</span> ${t(lang, draft.enabled ? 'settings.on' : 'settings.off')}
      </button>
    </div>` : nothing}
    ${moreFields(props, row, draft, isNew, busy)}
    ${both.gapH !== null ? html`<div class="rpc-plan-hint">${t(lang, 'plan.sameDayGap', { hours: both.gapH })}</div>`
      : set.limits?.onePerDay ? html`<div class="rpc-plan-hint">${t(lang, 'plan.onePerDay')}</div>` : nothing}
    ${isNew && set.limits?.rooms && !set.limits.roomsOptional && !draft.more.rooms.length ? html`<div class="rpc-plan-hint">${t(lang, 'plan.newCopies')}</div>` : nothing}
    ${isNew && set.hold?.on && set.hold.byPresence ? html`<div class="rpc-plan-hint">${t(lang, 'plan.newWhilePaused')}</div>` : nothing}
    ${both.close.length ? html`<div class="rpc-plan-warn" role="status">${t(lang, 'plan.tooClose', { hours: both.gapH!, days: conflictText(both.close, locale, lang) })}</div>` : nothing}
    ${both.choice ? html`<div class="rpc-plan-field">
      <span class="rpc-plan-same-day" id="rpc-plan-same-day" role="status">${t(lang, 'plan.sameDay', { days: conflictText(both.taken, locale, lang) })}</span>
      <div class="rpc-plan-chips" role="group" aria-labelledby="rpc-plan-same-day">
        ${(['keep', 'replace'] as const).map(v => html`<button class="rpc-pass-chip${both.keep === (v === 'keep') ? ' rpc-pass-chip--selected' : ''}" data-plan-same-day=${v}
          aria-pressed=${both.keep === (v === 'keep') ? 'true' : 'false'} ?disabled=${busy}>${t(lang, v === 'keep' ? 'plan.keepBoth' : 'plan.replace')}</button>`)}
      </div>
    </div>` : nothing}
    ${replacing && !both.blocked ? html`<div class="rpc-plan-warn" role="status">${t(lang, 'plan.replaces', { days: conflictText(both.taken, locale, lang) })}</div>` : nothing}
    ${props.writeError ? html`<div class="rpc-send-error" role="alert">${props.writeError}</div>`
      : slow ? html`<div class="rpc-send-waiting" role="status">${t(lang, 'card.stillWaiting')}</div>` : nothing}
    <div class="rpc-plan-editor-actions">
      <button class="rpc-btn${saving ? ' rpc-btn-loading' : ''}" data-plan-save ?disabled=${!ready || busy}
        aria-busy=${saving ? 'true' : 'false'}>${t(lang, replacing ? 'plan.replaceSave' : 'plan.save')}</button>
      <button class="rpc-btn rpc-btn-quiet" data-plan-cancel ?disabled=${busy}>${t(lang, 'plan.cancel')}</button>
      ${isNew ? nothing : html`<button class="rpc-btn rpc-btn-quiet rpc-plan-delete${props.deleteArmed ? ' rpc-care-done--armed' : ''}${deleting ? ' rpc-btn-loading' : ''}"
        data-plan-delete ?disabled=${busy} aria-live="polite">${deleteLabel}</button>`}
    </div>
  </div>`;
}

/** The line after a write (Z6). */
function noteLine(props: PlanProps): TemplateResult | typeof nothing {
  const { note, lang } = props;
  if (!note) return nothing;
  const locale = props.hass.language || 'en';
  const text = note.kind === 'differs'
    ? t(lang, 'plan.savedAs', { when: [note.time ? clock(note.time, locale) : '', note.days.length ? daysText(note.days, lang, locale, props.firstWeekday) : '']
        .filter(Boolean).join(' · ') })
    : note.kind === 'error' ? note.message
    : note.kind === 'quiet' ? t(lang, 'plan.quietSaved', { when: `${clock(note.start, locale)}–${clock(note.end, locale)}` })
    : note.kind === 'saved' && note.what ? t(lang, 'plan.savedWhat', { what: note.what })
    : t(lang, note.kind === 'saved' ? 'plan.saved' : note.kind === 'deleted' ? 'plan.deleted'
        : note.kind === 'deleteUnconfirmed' ? 'plan.deleteUnconfirmed' : 'plan.unconfirmed');
  const warn = note.kind !== 'saved' && note.kind !== 'deleted' && note.kind !== 'quiet';
  // Two elements, not one whose role changes (review 2 #13): a refusal is
  // an alert, the rest a status.
  return note.kind === 'error'
    ? html`<div class="rpc-plan-result rpc-plan-result--warn" role="alert" tabindex="-1">${text}</div>`
    : html`<div class="rpc-plan-result${warn ? ' rpc-plan-result--warn' : ''}" role="status" tabindex="-1">${text}</div>`;
}

/** The presence-derived window, the best window, the people at home —
 *  the 3.3 schedule section's analytics, quieter, at the end. */
function goodTimes(props: PlanProps): TemplateResult | typeof nothing {
  const { hass, n, lang, config, caps } = props;
  const locale = hass.language || 'en';
  const tz = hass.config?.time_zone;
  const R = robot(hass, n);
  const at = (s?: string) => { if (!known(s)) return null; const d = new Date(s!); return isNaN(d.getTime()) ? null : d; };
  const likely = at(R.st('sensor', 'next_likely_clean_window')?.state);
  const optimal = caps.hasOptimalWindow ? at(R.st('sensor', 'optimal_clean_window')?.state) : null;
  const opps = R.st('sensor', 'presence_clean_opportunities_7d');
  const util = R.st('sensor', 'presence_clean_utilisation_7d');
  let usage: string | null = null;
  if (known(opps?.state) && known(util?.state)) {
    const o = parseInt(opps!.state, 10), u = parseInt(util!.state, 10);
    if (!isNaN(o) && !isNaN(u)) {
      const cleans = typeof util!.attributes?.cleans_7d === 'number' ? util!.attributes.cleans_7d as number : Math.round(o * u / 100);
      usage = `${t(lang, 'schedule.cleans', { count: cleans })} · ${t(lang, 'schedule.opportunities', { count: o })}`;
    }
  }
  const people = (config.presence_entities ?? []).flatMap(id => {
    const p = hass.states[id];
    if (!p) return [];
    const name = String(p.attributes?.friendly_name ?? id).split(' ')[0];
    return [{ name, home: p.state === 'home' }];
  });
  if (!likely && !optimal && !usage && !people.length) return nothing;
  return html`<div class="rpc-plan-good">
    <div class="rpc-zone-header">${t(lang, 'plan.goodTimes')}</div>
    ${likely ? html`<div class="rpc-plan-good-row"><span class="rpc-schedule-label">${t(lang, 'schedule.nextLikelyWindow')}</span>
      <span class="rpc-schedule-time--approx">${weekdayTime(likely, locale, tz, true)}</span></div>` : nothing}
    ${optimal ? html`<div class="rpc-plan-good-row"><span class="rpc-schedule-label">${t(lang, 'schedule.optimalWindow')}</span>
      <span>${weekdayTime(optimal, locale, tz)} <span class="rpc-optimal-star" title=${t(lang, 'schedule.optimalWindowTitle')}>★</span></span></div>` : nothing}
    ${usage ? html`<div class="rpc-plan-good-row rpc-presence-analytics" aria-label=${t(lang, 'schedule.presenceAnalyticsLabel')}>${usage}</div>` : nothing}
    ${people.length ? html`<div class="rpc-presence-row">${people.map(p => html`<span class="rpc-presence-dot">
        <span class="rpc-dot ${p.home ? 'rpc-dot-amber' : 'rpc-dot-green'}" aria-hidden="true"></span>
        ${p.name} <span class="rpc-presence-label">${t(lang, p.home ? 'schedule.home' : 'schedule.away')}</span></span>`)}</div>` : nothing}
  </div>`;
}

export { clock, whenText };

/** Whether both ends are times and the window is not empty. */
export const quietReady = (q: Pick<QuietWindow, 'start' | 'end'>): boolean =>
  /^\d{2}:\d{2}$/.test(q.start) && /^\d{2}:\d{2}$/.test(q.end) && q.start !== q.end;

/**
 * v3.5 (P1, E2): the quiet hours of a Prime robot — the window, its editor,
 * and the switch that starts and stops *do not disturb* now. The two things
 * a user has to know before relying on it stand here always, not only in
 * the editor: it is the whole account's, and nobody has yet confirmed that
 * a robot keeps to it.
 */
function quietHours(props: PlanProps): TemplateResult | typeof nothing {
  const { hass, n, lang, set } = props;
  const R = robot(hass, n);
  const windows = set?.quietHours ?? [];
  const prime = R.generation === 'prime' && !!set;
  if (!windows.length && !prime) return nothing;
  const locale = hass.language || 'en';
  const draft = props.quietDraft ?? null;
  const saving = props.pending('plan:quiet');
  const nowId = R.id('switch', 'prime_quiet_hours_active');
  const now = nowId ? hass.states[nowId]?.state : undefined;
  return html`<div class="rpc-plan-quiet-block">
    <div class="rpc-plan-quiet">
      <span class="rpc-schedule-label">${t(lang, 'plan.quietHours')}</span>
      ${windows.length
        ? windows.map(q => html`<span class="rpc-plan-quiet-window${q.enabled === false ? ' rpc-plan-off' : ''}">${clock(q.start, locale)}–${clock(q.end, locale)}</span>`)
        : html`<span>${t(lang, 'plan.quietNone')}</span>`}
      ${prime ? html`<button class="rpc-btn rpc-btn-quiet rpc-plan-quiet-edit" data-quiet-edit aria-expanded=${draft ? 'true' : 'false'}
        ?disabled=${saving}>${t(lang, 'plan.quietChange')}</button>` : nothing}
    </div>
    ${draft ? html`<div class="rpc-plan-editor" role="group" aria-label=${t(lang, 'plan.quietHours')}>
      <div class="rpc-plan-quiet-times">
        ${(['start', 'end'] as const).map(k => html`<label class="rpc-plan-field">
          <span class="rpc-schedule-label">${t(lang, k === 'start' ? 'plan.quietFrom' : 'plan.quietTo')}</span>
          <input class="rpc-plan-time-input" type="time" step="60" required data-quiet-time=${k} .value=${draft[k]} ?disabled=${saving}>
        </label>`)}
      </div>
      ${props.writeError ? html`<div class="rpc-send-error" role="alert">${props.writeError}</div>`
        : props.slow?.('plan:quiet') ? html`<div class="rpc-send-waiting" role="status">${t(lang, 'card.stillWaiting')}</div>` : nothing}
      <div class="rpc-plan-editor-actions">
        <button class="rpc-btn${saving ? ' rpc-btn-loading' : ''}" data-quiet-save ?disabled=${saving || !quietReady(draft)}
          aria-busy=${saving ? 'true' : 'false'}>${t(lang, 'plan.save')}</button>
        <button class="rpc-btn rpc-btn-quiet" data-quiet-cancel ?disabled=${saving}>${t(lang, 'plan.cancel')}</button>
      </div>
    </div>` : nothing}
    ${nowId && now !== undefined && now !== 'unavailable' ? html`<div class="rpc-plan-field rpc-plan-field--row">
      <span class="rpc-setting-label" id="rpc-quiet-now">${t(lang, 'plan.quietNow')}</span>
      ${now === 'on' || now === 'off'
        ? html`<button class="rpc-setting-toggle${now === 'on' ? ' rpc-setting-on' : ''}" role="switch" aria-checked=${now === 'on' ? 'true' : 'false'}
            aria-labelledby="rpc-quiet-now" ?disabled=${props.pending(`switch:${nowId}`)} data-switch-entity=${nowId}>
            <span aria-hidden="true">${now === 'on' ? '●' : '○'}</span> ${t(lang, now === 'on' ? 'settings.on' : 'settings.off')}</button>`
        // The robot does not report it: before the first tap nobody knows.
        : html`<button class="rpc-btn rpc-btn-quiet" ?disabled=${props.pending(`switch:${nowId}`)} data-switch-entity=${nowId}>${t(lang, 'plan.quietTurnOn')}</button>`}
    </div>` : nothing}
    ${prime ? html`<div class="rpc-plan-hint">${t(lang, 'plan.quietNote')}</div>` : nothing}
  </div>`;
}

export function renderPlanZone(props: PlanProps): TemplateResult {
  const { lang, set } = props;
  const retry = html`<div class="rpc-plan-note" role="status">${t(lang, 'plan.loadError')}
    <button class="rpc-btn rpc-btn-quiet" data-plan-retry="1">${t(lang, 'header.retry')}</button></div>`;
  const rows = set ? planRows(set) : [];
  const editableSet = canEditPlans(set);
  // I30: another robot's plan is only shown — the integration says so
  // with `robot: "other"` where it can prove it, refuses changing it, and
  // allows the rest (Roomba+ 4.9.0b2: `null` is "not provably another
  // robot's"; decision 9.12. to follow it). Before 4.9.0b2 there is no
  // `robot` field: with several Prime robots in Home Assistant the card
  // then only shows, as it cannot tell (fallback).
  const noOwners = !!set && set.plans.length > 0 && set.plans.every(p => p.robot === undefined);
  const guarded = editableSet && set.format === 'prime' && !!props.severalPrime && noOwners;
  const rowEditable = (p: Plan) => editableSet && p.robot !== 'other' && !guarded;
  const creating = editableSet && props.draft?.key === 'new';
  // Create: where the integration can (Prime needs a plan to start from —
  // without one, the app makes the first; never another robot's, I30).
  // Review b4 #3: with several Prime robots only once a plan is this
  // robot's — else Roomba+ may start it from another robot's plan.
  const canCreate = editableSet && set.canCreate && !guarded
    && (!(set.format === 'prime' && props.severalPrime) || set.plans.some(p => p.robot === 'own'));
  const unknownOwner = guarded;
  const noPlanHint = set && !canCreate && set.cannotCreateReason !== 'no_robot_schedule' ? ` ${t(lang, 'plan.createInApp')}` : '';
  return html`<div class="rpc-zone rpc-plan">
    ${summary(props)}
    <div class="rpc-zone-header">${t(lang, 'plan.plans')}</div>
    ${noteLine(props)}
    ${!set
      ? (props.error ? retry : html`<div class="rpc-plan-note" role="status">${t(lang, props.loading ? 'plan.loading' : 'plan.none')}</div>`)
      : rows.length
        ? html`<div class="rpc-plan-list">${rows.map(p => planRow(props, p, rowEditable(p)))}</div>`
        : html`<div class="rpc-plan-note">${t(lang, 'plan.none')}${noPlanHint}</div>`}
    ${unknownOwner ? html`<div class="rpc-plan-note">${t(lang, 'plan.severalPrime')}</div>` : nothing}
    ${creating ? editor(props, null)
      : canCreate ? html`<button class="rpc-btn rpc-btn-quiet rpc-plan-add" data-plan-new
          ?disabled=${props.pending('plan:save') || props.pending('plan:delete')}>+ ${t(lang, 'plan.add')}</button>` : nothing}
    ${quietHours(props)}
    ${set && props.error ? retry : nothing}
    ${goodTimes(props)}
  </div>`;
}
