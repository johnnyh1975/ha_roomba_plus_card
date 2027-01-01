/**
 * values.ts — one place for what the card makes of a value: whether a state
 * says anything, a number, an area and the next run. Every part of the card
 * shows the same thing in the same words.
 */
import type { CardConfig, HAState, HomeAssistant } from './types.js';
import { formatNumber } from './i18n/index.js';
import { robot } from './registry.js';
import { schedulePause } from './schedules.js';

/** A state that says something. */
export const known = (s: string | null | undefined): s is string => !!s && s !== 'unavailable' && s !== 'unknown';

/** An entity that is there and has a state. */
export const live = (s: HAState | undefined): s is HAState => !!s && known(s.state);

/** What a switch says: on, off, or null while it is unavailable. */
export const switchState = (s: HAState | undefined): boolean | null => !s || s.state === 'unavailable' ? null : s.state === 'on';

/** A finite number, else null: `null` and '' are not 0. */
export const num = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null;

/** The number an entity's state is, else null. */
export const stateNumber = (s: HAState | undefined): number | null => live(s) ? num(parseFloat(s.state)) : null;

const SQFT_PER_M2 = 1 / 0.09290304;

/** Areas in m² (else ft²): the `area_unit` option, else Home Assistant's
 *  unit system. */
export const metricArea = (config: Pick<CardConfig, 'area_unit'>, isMetric: boolean): boolean =>
  (config.area_unit ?? 'auto') === 'auto' ? isMetric : config.area_unit === 'm2';

/** An area in ft², as Roomba+ records missions: "1,234 ft²" or "115 m²". */
export const areaText = (sqft: number, metric: boolean, lang: string): string =>
  `${formatNumber(lang, Math.round(metric ? sqft / SQFT_PER_M2 : sqft))} ${metric ? 'm²' : 'ft²'}`;

/** A room's area, which Roomba+ gives in m². */
export const areaTextM2 = (m2: number, metric: boolean, lang: string): string => areaText(m2 * SQFT_PER_M2, metric, lang);

/**
 * The next scheduled run: Classic `next_clean` (an instant, shown in Home
 * Assistant's time zone), else the schedule calendar's next event (both
 * generations; wall time without offset, so no zone). Null while the
 * schedule is held — `next_clean` then says `held`, and the calendar still
 * names a run that will not happen — and where the time has passed.
 */
export function nextRunAt(hass: HomeAssistant, n: string, now: number): { when: Date; timeZone?: string } | null {
  if (schedulePause(hass, n).held) return null;
  const R = robot(hass, n);
  const next = R.st('sensor', 'next_clean');
  if (next?.attributes?.held === true) return null;
  const ahead = (d: Date) => !Number.isNaN(d.getTime()) && d.getTime() >= now;
  if (known(next?.state)) {
    const when = new Date(next!.state);
    if (ahead(when)) return { when, timeZone: hass.config?.time_zone };
  }
  const cal = R.st('calendar', 'schedule');
  const start = cal?.state === 'off' ? cal.attributes?.start_time : undefined;
  if (typeof start !== 'string') return null;
  const when = new Date(start.replace(' ', 'T'));
  return ahead(when) ? { when } : null;
}

/** Whether nobody can say what runs next: everything that would tell it is
 *  unavailable. */
export function nextRunAway(hass: HomeAssistant, n: string): boolean {
  const R = robot(hass, n);
  const tell = [R.st('sensor', 'next_clean'), R.st('calendar', 'schedule')].filter(s => !!s);
  return tell.length > 0 && tell.every(s => s!.state === 'unavailable');
}
