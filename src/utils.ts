import type { HomeAssistant, HAState } from './types.js';
import { t, resolveLang } from './i18n/index.js';
import { areaTextM2, metricArea } from './values.js';

/** A link the card may open from an attribute: https only, so a value
 *  cannot put a `javascript:` or other scheme into an `href` (lit does not
 *  filter them). */
export function httpsUrl(v: unknown): string | null {
  return typeof v === 'string' && /^https:\/\/[^\s"'<>]+$/.test(v) ? v : null;
}

/** An image entity's picture, with the time it was drawn in the address.
 *  `entity_picture` stays the same when the picture is redrawn, so the
 *  browser kept the old one: another floor's rooms stood over it until the
 *  token changed (Roomba+ #321, @arielgr). The state is that time; Home
 *  Assistant's own picture cards add it the same way. */
export function imageUrl(s: HAState | undefined): string | null {
  const url = s?.attributes?.entity_picture;
  if (typeof url !== 'string' || !url) return null;
  if (/^(data|blob):/i.test(url) || Number.isNaN(Date.parse(s!.state))) return url;
  return `${url}${url.includes('?') ? '&' : '?'}state=${encodeURIComponent(s!.state)}`;
}

/** A care guide link: iRobot's (https) or the integration's own signed
 *  page under `/api/roomba_plus/` (care_guides.py GUIDE_URL). */
export function careLinkUrl(v: unknown): string | null {
  return httpsUrl(v) ?? (typeof v === 'string' && /^\/api\/roomba_plus\/[^\s"'<>]+$/.test(v) ? v : null);
}

/**
 * Return a locale-aware relative time string: "2 hours ago", "vor 3 Tagen", "il y a 2 heures".
 * Uses Intl.RelativeTimeFormat (available in all ES2020+ environments).
 * Falls back to compact numeric format if the locale is unrecognised.
 *
 * @param isoStr  ISO 8601 date string of the past event
 * @param locale  BCP47 locale tag — pass hass.language (e.g. 'en', 'de', 'fr', 'nl')
 */
export function timeSince(isoStr: string, locale = 'en'): string {
  const diff = Date.now() - new Date(isoStr).getTime();
  const min  = Math.floor(diff / 60000);
  try {
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    if (min < 1)  return rtf.format(0, 'minute');
    if (min < 60) return rtf.format(-min, 'minute');
    const h = Math.floor(min / 60);
    if (h < 24)   return rtf.format(-h, 'hour');
    const d = Math.floor(h / 24);
    if (d < 30)   return rtf.format(-d, 'day');
    return rtf.format(-Math.floor(d / 30), 'month');
  } catch {
    // Fallback for environments without Intl.RelativeTimeFormat — should
    // essentially never fire in a real browser (ES2020+ has universal
    // support), kept translated anyway per this project's own "even rare
    // fallback paths stay correct" discipline rather than leaving a
    // silent English leak in the one code path that's hardest to notice
    // in manual testing (since it practically never runs).
    const lang = resolveLang(locale);
    if (min < 1)  return t(lang, 'utils.justNow');
    if (min < 60) return t(lang, 'utils.minutesAgo', { n: min });
    const h = Math.floor(min / 60);
    if (h < 24)   return t(lang, 'utils.hoursAgo', { n: h });
    return t(lang, 'utils.daysAgo', { n: Math.floor(h / 24) });
  }
}

// ── v2.5.0 P3 — "the integration speaks, the card shows" ───────────────────
//
// Since integration 4.1.x every enum sensor reports a SLUG as its state
// (`ready`, `emptying_bin`, `reusable_wet`, `bag_full`) and ships the display
// text for it in eight languages through its translation files. The card
// used to compare against and print English display strings ('Ready',
// 'Empty', 'evac') — every one of them stopped matching (#17). The card now
// compares only against slugs (see slugs.ts) and DISPLAYS through Home
// Assistant's own formatter, so the text is the integration's, in the
// user's language, maintained where the slug is defined.

/** Turn a slug into readable text: `bag_full` → "Bag full". Last-resort
 *  fallback only — used when hass.formatEntityState is unavailable (test
 *  harnesses, HA < 2024.1) or throws. */
export function humanizeSlug(slug: string): string {
  const s = String(slug ?? '').replace(/_/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Display text for an entity's state, via HA's formatter when present.
 *  Plain text; lit escapes it where it is shown. */
export function formatState(hass: HomeAssistant, entityId: string, state?: string): string {
  const obj = hass.states[entityId];
  const raw = state ?? obj?.state ?? '';
  if (obj && typeof hass.formatEntityState === 'function') {
    try {
      const out = hass.formatEntityState(obj, state);
      if (typeof out === 'string' && out !== '') return out;
    } catch { /* fall through to the humanised slug */ }
  }
  return humanizeSlug(raw);
}

/** Area sensor state normalised to ft² (the unit the card's area formatter
 *  takes), honouring the entity's own unit_of_measurement. Integration ≥ 4.x
 *  reports area sensors in m² (device_class AREA) and HA may convert them for
 *  the user; the card used to read the bare number as ft² regardless.
 *  Returns NaN when the state is not a number. A missing unit keeps the
 *  pre-4.x assumption (ft²). */
export function areaSqftFromEntity(entity: HAState | undefined): number {
  if (!entity) return NaN;
  const v = parseFloat(entity.state);
  if (isNaN(v)) return NaN;
  const unit = String(entity.attributes?.unit_of_measurement ?? '');
  if (unit === 'm²' || unit === 'm2') return v / 0.09290304;
  return v;
}

/** Whether HA runs a metric unit system. v2.5.0: HA reports the length
 *  unit of its unit system — "km" (metric) or "mi" (US customary). The card
 *  compared against "m", which HA never sends, so every metric install saw
 *  areas in ft² unless `area_unit: m2` was set by hand. */
export function isMetricSystem(hass: HomeAssistant): boolean {
  const length = hass.config?.unit_system?.length;
  return length === 'km' || length === 'm';
}

/**
 * v3.0.1: text of a room label on the map — name, and the area when
 * `map_room_labels` is `full` (default). The area arrives in m²
 * (`region_areas_m2`); it follows `area_unit` like every other area in the
 * card (up to 3.0.0 the map always printed m²).
 */
export function roomLabelText(
  name: string,
  areaM2: unknown,
  config: { map_room_labels?: 'full' | 'name' | 'none'; area_unit?: 'auto' | 'sqft' | 'm2' },
  isMetric: boolean,
  lang = 'en',
): string {
  const mode = config.map_room_labels ?? 'full';
  if (mode !== 'full' || typeof areaM2 !== 'number' || !Number.isFinite(areaM2)) return name;
  const metric = metricArea(config, isMetric);
  // One decimal in m²: small rooms differ by less than one.
  const m2 = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${name} / ${metric ? `${m2.format(areaM2)} m²` : areaTextM2(areaM2, false, lang)}`;
}

/**
 * v3.0.3 (C2): the calendar day (YYYY-MM-DD) of an instant in a time zone —
 * Home Assistant's (`hass.config.time_zone`), the zone the integration counts
 * its summary days in. Without a valid zone, the browser's. Unparseable input
 * falls back to the string's own date part.
 */
export function localDateKey(iso: string, timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const fmt = (tz?: string) => new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
  try {
    return fmt(timeZone || undefined);
  } catch {
    return fmt(undefined);   // unknown zone name
  }
}

/**
 * v3.2.1: a run's day and time — "Mo. 09:00", "Sun 09:30 AM", with `~`
 * before the time for an estimate ("So. ~08:00"). One format for the
 * header's next run and the schedule panel: up to 3.2.0 the header said
 * "Mo., 09:00" in Home Assistant's time zone and the panel "Mo 09:00" in
 * the browser's, always on a 24-hour clock. Shown in `timeZone` (Home
 * Assistant's) where it is valid, else the browser's; the clock follows
 * the language.
 */
export function weekdayTime(when: Date, locale: string, timeZone?: string, approx = false): string {
  const fmt = (tz?: string) => {
    const day = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: tz }).format(when);
    const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(when);
    return `${day} ${approx ? '~' : ''}${time}`;
  };
  try {
    return fmt(timeZone || undefined);
  } catch {
    return fmt(undefined);   // unknown zone name or locale
  }
}

// v3.4: one way to say when a run is — the header's next run and the Plan tab.

/** `HH:MM` on the user's clock: "08:30" on a 24-hour clock, "8:30 AM" on a
 *  12-hour one (no leading zero there). */
export function clock(time: string, locale: string): string {
  const [h, m] = time.split(':').map(Number);
  const at = new Date(Date.UTC(2024, 0, 1, h, m));
  try {
    const h24 = new Intl.DateTimeFormat(locale, { hour: 'numeric', timeZone: 'UTC' }).resolvedOptions().hour12 === false;
    return new Intl.DateTimeFormat(locale, { hour: h24 ? '2-digit' : 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(at);
  } catch { return time; }
}

/** The calendar day of an instant in a time zone, as a day number. */
function dayNumber(when: Date, timeZone?: string): number {
  const fmt = (tz?: string) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(when);
  let s: string;
  try { s = fmt(timeZone || undefined); } catch { s = fmt(undefined); }
  return Math.round(Date.parse(`${s}T00:00:00Z`) / 86_400_000);
}

/** "Today, 08:30", "Tomorrow, 08:30", "Wednesday, 08:30", else the
 *  header's "Mon 08:30" — in Home Assistant's time zone. */
export function whenText(when: Date, locale: string, timeZone?: string, now = Date.now()): string {
  const days = dayNumber(when, timeZone) - dayNumber(new Date(now), timeZone);
  const parts = (tz?: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(when);
  let hhmm: string;
  try { hhmm = parts(timeZone || undefined); } catch { hhmm = parts(undefined); }
  const time = clock(hhmm, locale);
  let day: string | null = null;
  try {
    if (days === 0 || days === 1) day = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day');
    else if (days > 1 && days < 7) day = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: timeZone || undefined }).format(when);
  } catch { day = null; }
  if (!day) return weekdayTime(when, locale, timeZone);
  return `${day.charAt(0).toLocaleUpperCase(locale)}${day.slice(1)}, ${time}`;
}

/** v3.5: when a run was — "Today, 08:30", "Yesterday, 08:30", "Tuesday,
 *  08:30" within the last week, else "Dec 3, 08:30"; in Home Assistant's
 *  time zone, on the clock of the language. */
export function pastText(when: Date, locale: string, timeZone?: string, now = Date.now()): string {
  const ago = dayNumber(new Date(now), timeZone) - dayNumber(when, timeZone);
  const fmt = (o: Intl.DateTimeFormatOptions) => {
    try { return new Intl.DateTimeFormat(locale, { ...o, timeZone: timeZone || undefined }).format(when); }
    catch { return new Intl.DateTimeFormat(undefined, o).format(when); }
  };
  let day: string;
  try {
    day = ago === 0 || ago === 1 ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-ago, 'day')
      : ago > 1 && ago < 7 ? fmt({ weekday: 'long' })
      : fmt({ month: 'short', day: 'numeric' });
  } catch { day = fmt({ month: 'short', day: 'numeric' }); }
  return `${capital(day, locale)}, ${timeText(when, locale, timeZone)}`;
}

/** The time of an instant in a time zone, on the clock of the language. */
export function timeText(when: Date, locale: string, timeZone?: string): string {
  const parts = (tz?: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(when);
  let hhmm: string;
  try { hhmm = parts(timeZone || undefined); } catch { hhmm = parts(undefined); }
  return clock(hhmm, locale);
}

/** First letter as a capital, in the language's own way. */
export function capital(text: string, locale?: string): string {
  try { return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1); }
  catch { return text.charAt(0).toUpperCase() + text.slice(1); }
}
