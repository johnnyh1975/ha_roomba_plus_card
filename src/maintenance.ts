/**
 * maintenance.ts — v3.3 (M1–M3): the integration's maintenance model, read.
 *
 * Since integration 4.5 one calculation decides what a part or a care task
 * needs (maintenance_model.py): one entry per part and per care task, Classic
 * and Prime alike, with a level — ok, soon, due, overdue — what is left, when
 * it is due, our care guide and what "done" resets. `sensor.*_maintenance_status`
 * carries every entry in `items`.
 *
 * Up to 3.2 the card worked it out itself: its own traffic light (over 50 %
 * green, over 10 % amber), its own Prime parts list, its own 90-day rule for
 * wheels and contacts. On a real 980 that showed a filter at 48 % in warning
 * colours while the integration had nothing due and the header no ⚠. Now the
 * card shows what the integration says and has no thresholds of its own.
 *
 * Pure functions over hass.states; the Care tab (zones/care-zone.ts) draws
 * them, the header counts `todoItems`.
 */
import type { HomeAssistant } from './types.js';
import { robot } from './registry.js';
import { t, TranslationKey } from './i18n/index.js';
import { humanizeSlug, careLinkUrl, httpsUrl } from './utils.js';
import { CLEAN_BASE } from './slugs.js';

export type MaintLevel = 'ok' | 'soon' | 'due' | 'overdue';
export type MaintAction = 'replace' | 'clean' | 'check';

export interface MaintItem {
  id: string;
  action: MaintAction;
  part: string;
  level: MaintLevel;
  used: number | null;
  remaining: number | null;
  unit: string | null;
  due: string | null;
  interval: number | null;
  interval_unit: string | null;
  last_done: string | null;
  wear_rate: number | null;
  part_id: string | null;
  guide_url: string | null;
  help_url: string | null;
  /** What "done" resets: local, cloud, both — or none (an entry that only
   *  goes away when the robot stops reporting its error). */
  done: string;
  snoozed_until: string | null;
  /** The robot error or not-ready reason that points to this entry. */
  error: number | null;
  reason: string | null;
}

const LEVELS: readonly MaintLevel[] = ['ok', 'soon', 'due', 'overdue'];
const RANK: Record<MaintLevel, number> = { ok: 0, soon: 1, due: 2, overdue: 3 };
const ACTIONS: readonly MaintAction[] = ['replace', 'clean', 'check'];

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** One entry from the sensor's `items`, or null when it is not one. */
export function parseItem(raw: unknown): MaintItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id);
  const action = str(r.action) as MaintAction | null;
  const part = str(r.part);
  if (!id || !action || !ACTIONS.includes(action) || !part) return null;
  const level = (LEVELS as readonly string[]).includes(String(r.level)) ? r.level as MaintLevel : 'ok';
  return {
    id, action, part, level,
    used: num(r.used), remaining: num(r.remaining), unit: str(r.unit),
    due: str(r.due), interval: num(r.interval), interval_unit: str(r.interval_unit),
    last_done: str(r.last_done), wear_rate: num(r.wear_rate), part_id: str(r.part_id),
    guide_url: careLinkUrl(r.guide_url), help_url: httpsUrl(r.help_url),
    done: str(r.done) ?? 'local', snoozed_until: str(r.snoozed_until),
    error: num(r.error), reason: str(r.reason),
  };
}

/** The status sensor's entity id, or null (integration before 4.5, or the
 *  entity disabled). */
export function maintenanceStatusId(hass: HomeAssistant, n: string): string | null {
  return robot(hass, n).id('sensor', 'maintenance_status');
}

/**
 * Whether the robot's Clean Base says it is not there (card issue #65).
 *
 * The integration lists the Classic bag (`clean_base_bag`) only for a robot
 * it takes to have a Clean Base, and makes `sensor.*_clean_base_status` for
 * the same robots. A plain dock that sends its fields empty (`fwVer: null`,
 * integration #285; before that #249) passed that test: the robot got a bag
 * with a **Replaced** button, while its status sensor read the dock as
 * `unknown`. A Clean Base reports a state the sensor names. So a status
 * sensor that reads `unknown` or `not_available` takes the bag away.
 *
 * Only then. No status sensor (disabled by the user) or one that is
 * `unavailable` (the robot offline) says nothing about the dock, and the
 * bag stays. Prime bags (`bag`) come from the cloud's parts list with their
 * own dock check and are not touched.
 */
export function cleanBaseAbsent(hass: HomeAssistant, n: string): boolean {
  const id = robot(hass, n).id('sensor', 'clean_base_status');
  const state = id ? hass.states[id]?.state : undefined;
  return state === 'unknown' || state === CLEAN_BASE.NOT_AVAILABLE;
}

/** Every entry, or null when there is no status sensor to read. */
export function maintenanceItems(hass: HomeAssistant, n: string): MaintItem[] | null {
  const id = maintenanceStatusId(hass, n);
  const s = id ? hass.states[id] : undefined;
  // unknown: the sensor exists but has nothing to say yet (review F13) —
  // treated like a missing one, so Care explains instead of staying empty.
  if (!s || s.state === 'unavailable' || s.state === 'unknown') return null;
  const raw = s.attributes?.items;
  if (!Array.isArray(raw)) return [];
  const noBase = cleanBaseAbsent(hass, n);
  return raw.map(parseItem).filter((i): i is MaintItem => i !== null && !(noBase && i.part === 'clean_base_bag'));
}

/** Whether the integration's "Cleaning reminders" are on (attribute
 *  `care_reminders`, integration 4.8.0b2); undefined before that. */
export function careRemindersOn(hass: HomeAssistant, n: string): boolean | undefined {
  const id = maintenanceStatusId(hass, n);
  const v = id ? hass.states[id]?.attributes?.care_reminders : undefined;
  return typeof v === 'boolean' ? v : undefined;
}

export function isSnoozed(item: MaintItem, now = Date.now()): boolean {
  if (!item.snoozed_until) return false;
  const until = Date.parse(item.snoozed_until);
  return Number.isFinite(until) && until > now;
}

/**
 * What needs doing now: due and overdue entries that are not put off —
 * overdue first, then the longest due; the order the integration's list
 * uses. "Soon" is not to do yet (integration E4: the list opens at "due").
 */
export function todoItems(items: MaintItem[] | null, now = Date.now()): MaintItem[] {
  if (!items) return [];
  const dueAt = (i: MaintItem) => { const d = i.due ? Date.parse(i.due) : NaN; return Number.isFinite(d) ? d : now; };
  return items
    .filter(i => RANK[i.level] >= RANK.due && !isSnoozed(i, now))
    .sort((a, b) => RANK[b.level] - RANK[a.level] || dueAt(a) - dueAt(b));
}

/** Parts to replace, in a stable order: the battery last (it has no interval). */
export function partItems(items: MaintItem[] | null): MaintItem[] {
  return (items ?? []).filter(i => i.action === 'replace')
    .sort((a, b) => Number(a.part === 'battery') - Number(b.part === 'battery'));
}

/** Care tasks — cleaning on a calendar, and the checks a robot error asks for. */
export function taskItems(items: MaintItem[] | null): MaintItem[] {
  return (items ?? []).filter(i => i.action !== 'replace');
}

const PART_KEYS: Record<string, TranslationKey> = {
  filter: 'care.part_filter',
  main_brush: 'care.part_main_brush',
  brushes: 'care.part_brushes',
  side_brush: 'care.part_side_brush',
  clean_base_bag: 'care.part_bag',
  // Checks a robot error asks for (integration ERROR_CARE_TASKS_*, REASON_CARE_TASKS).
  bin: 'care.part_bin',
  wash_dock: 'care.part_wash_dock',
  camera: 'care.part_camera',
  bag: 'care.part_bag',
  pad: 'care.part_pad',
  battery: 'care.part_battery',
  wheel: 'care.part_wheel',
  cliff_sensors: 'care.part_cliff_sensors',
  sensor: 'care.part_cliff_sensors',
  contact: 'care.part_contact',
  roller: 'care.part_roller',
  detergent: 'care.part_detergent',
  mop_washing_system: 'care.part_mop_washing_system',
  dock_washing_system: 'care.part_dock_washing_system',
};

/** The part's name: "Filter", "Side brush"; a Prime part the integration
 *  could not name ("part_202") by its id. */
export function partName(part: string, lang: string): string {
  const key = PART_KEYS[part];
  if (key) return t(lang, key);
  const m = /^part_(.+)$/.exec(part);
  return m ? t(lang, 'care.part_unknown', { id: m[1] }) : humanizeSlug(part);
}

/** "Replace filter", "Clean wheels", "Check main brushes". */
export function itemTitle(item: MaintItem, lang: string): string {
  const key: TranslationKey = item.action === 'replace' ? 'care.titleReplace'
    : item.action === 'clean' ? 'care.titleClean' : 'care.titleCheck';
  const part = partName(item.part, lang);
  // Templates put the name first ("Filter ersetzen") or after the verb, in
  // lower case where the language writes it so ("Replace filter").
  return t(lang, key, { part, partLower: part.toLocaleLowerCase(lang) });
}

/** The action "done" sends for an entry (maintenance_done `action`), or null
 *  when it cannot be marked done here (`done: none`: a check that ends when
 *  the robot stops reporting its error). A check is done by cleaning
 *  (maintenance_model.py `done()` accepts clean for a check). */
export function doneAction(item: MaintItem): 'replace' | 'clean' | null {
  if (item.done === 'none') return null;
  return item.action === 'replace' ? 'replace' : 'clean';
}

/** #70: the hours of use a robot runs per day, for a part whose own rate is
 *  not known yet (Roomba+ needs three days after a reset): the average of
 *  the other parts counted in hours. All of them count the same robot's
 *  hours, only since a different reset. null when none has one. */
export function fallbackWearRate(items: MaintItem[] | null): number | null {
  const rates = (items ?? []).filter(i => i.unit === 'hours' && i.wear_rate !== null && i.wear_rate > 0).map(i => i.wear_rate!);
  return rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null;
}

/** What is left, in its unit: "29 h left", "3 days left", "12 missions left",
 *  "8 emptyings left" (a Prime bag), "120 m² left". Every unit the
 *  integration counts in (maintenance_model.py `_COUNT_UNITS`); an area in
 *  m² or ft² by `areaMetric`. With `hoursAsDays` (#70, `care_time_unit:
 *  days`), hours of use become days by the part's wear rate (hours of use
 *  per day since it was last replaced), else `fallbackRate`; with neither
 *  it stays in hours. */
export function remainingText(item: MaintItem, lang: string, areaMetric = true,
  hoursAsDays = false, fallbackRate: number | null = null): string | null {
  if (item.remaining === null) return null;
  const count = Math.max(0, Math.round(item.remaining));
  switch (item.unit) {
    case 'hours': {
      const rate = item.wear_rate !== null && item.wear_rate > 0 ? item.wear_rate : fallbackRate;
      if (hoursAsDays && rate !== null && rate > 0) {
        return t(lang, 'care.leftDays', { count: Math.max(0, Math.round(item.remaining / rate)) });
      }
      return t(lang, 'care.leftHours', { count });
    }
    case 'days': return t(lang, 'care.leftDays', { count });
    case 'missions': return t(lang, 'care.leftMissions', { count });
    case 'evacuations': return t(lang, 'care.leftEvacuations', { count });
    case 'pad_washes': return t(lang, 'care.leftPadWashes', { count });
    case 'charge_cycles': return t(lang, 'care.leftCycles', { count });
    case 'sqft': {
      const n = areaMetric ? Math.round(item.remaining * 0.09290304) : count;
      return t(lang, 'care.leftArea', { area: `${new Intl.NumberFormat(lang).format(Math.max(0, n))} ${areaMetric ? 'm²' : 'ft²'}` });
    }
    default: return null;
  }
}

/** For an entry to do: "due today", "due for 3 days". */
export function dueText(item: MaintItem, lang: string, now = Date.now()): string | null {
  if (!item.due) return null;
  const at = Date.parse(item.due);
  if (!Number.isFinite(at)) return null;
  const days = Math.floor((now - at) / 86_400_000);
  if (days < 1) return t(lang, 'care.dueToday');
  return t(lang, 'care.dueFor', { count: days });
}

/** The word for a level, or '' for ok (shown by colour alone, never only). */
export function levelWord(level: MaintLevel, lang: string): string {
  return level === 'soon' ? t(lang, 'care.levelSoon')
    : level === 'due' ? t(lang, 'care.levelDue')
    : level === 'overdue' ? t(lang, 'care.levelOverdue') : '';
}
