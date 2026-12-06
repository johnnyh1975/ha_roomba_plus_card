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
 * 3. **Quiet hours** (Prime), shown, not set (decision D6).
 * 4. **Good times to clean** — the presence-derived and the best window and
 *    the people at home, quieter, at the end.
 *
 * lit-html. Switches go through the card's handlers: a plan's through
 * `data-switch-entity`, the schedule's through `data-hold-action`.
 */
import { html, nothing, TemplateResult } from 'lit-html';
import { HomeAssistant, CardConfig, RobotCapabilities } from '../types.js';
import { t } from '../i18n/index.js';
import { robot } from '../registry.js';
import { weekdayTime, clock, whenText } from '../utils.js';
import { Plan, PlanSet, Weekday, WEEKDAYS } from '../schedules.js';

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

/**
 * One row per time. Plans without a switch of their own (Classic: one
 * entry per weekday) that start at the same time and clean the same are
 * one row with all their days; a plan with a switch stays its own row.
 */
export function planRows(plans: Plan[]): Plan[] {
  const rows: Plan[] = [];
  for (const p of plans) {
    const same = !p.switchId && p.time
      ? rows.find(r => !r.switchId && r.time === p.time && r.enabled === p.enabled && r.frequency === p.frequency
          && JSON.stringify(r.rooms) === JSON.stringify(p.rooms) && r.name === p.name)
      : undefined;
    if (same) same.days = WEEKDAYS.filter(d => same.days.includes(d) || p.days.includes(d));
    else rows.push({ ...p, days: [...p.days] });
  }
  return rows.sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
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
  const holdSensor = R.st('binary_sensor', 'schedule_hold_active');
  const holdSwitch = R.id('switch', 'schedule_hold');
  const held = holdSensor?.state === 'on' || (!!holdSwitch && hass.states[holdSwitch]?.state === 'on');
  const byPresence = held && holdSensor?.attributes?.source === 'presence_manager';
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
  return html`<div class="rpc-plan-days" aria-hidden="true">
    ${orderedWeek(firstWeekday).map(d => html`<span class="rpc-plan-dot${p.days.includes(d) ? ' rpc-plan-dot--on' : ''}">${dayName(d, locale, 'narrow')}</span>`)}
  </div>`;
}

function planRow(props: PlanProps, p: Plan): TemplateResult {
  const { hass, lang } = props;
  const locale = hass.language || 'en';
  const what = [whatText(p, lang, props.robotLabel), frequencyText(p, lang)].filter(Boolean).join(' · ');
  const labelId = `rpc-plan-${p.id.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  const sw = p.switchId ? hass.states[p.switchId] : undefined;
  const on = sw ? sw.state === 'on' : p.enabled;
  const days = p.days.length ? daysText(p.days, lang, locale, props.firstWeekday) : '';
  return html`<div class="rpc-plan-row${on === false ? ' rpc-plan-off' : ''}">
    <div class="rpc-plan-what" id=${labelId}>
      <div class="rpc-plan-time">${p.time ? clock(p.time, locale) : t(lang, 'plan.noTime')}</div>
      ${p.days.length ? dayDots(p, locale, props.firstWeekday) : nothing}
      <span class="rpc-visually-hidden">${days}</span>
      ${what ? html`<div class="rpc-plan-sub">${what}</div>` : nothing}
    </div>
    ${sw ? html`<button class="rpc-setting-toggle${on ? ' rpc-setting-on' : ''}" role="switch"
        aria-checked=${on ? 'true' : 'false'} aria-labelledby=${labelId}
        ?disabled=${sw.state === 'unavailable' || props.pending(`switch:${p.switchId}`)}
        data-switch-entity=${p.switchId!}>
        <span aria-hidden="true">${on ? '●' : '○'}</span> ${t(lang, on ? 'settings.on' : 'settings.off')}
      </button>` : nothing}
  </div>`;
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

export function renderPlanZone(props: PlanProps): TemplateResult {
  const { lang, set } = props;
  const locale = props.hass.language || 'en';
  const retry = html`<div class="rpc-plan-note" role="status">${t(lang, 'plan.loadError')}
    <button class="rpc-btn rpc-btn-quiet" data-plan-retry="1">${t(lang, 'header.retry')}</button></div>`;
  const rows = set ? planRows(set.plans) : [];
  return html`<div class="rpc-zone rpc-plan">
    ${summary(props)}
    <div class="rpc-zone-header">${t(lang, 'plan.plans')}</div>
    ${!set
      ? (props.error ? retry : html`<div class="rpc-plan-note" role="status">${t(lang, props.loading ? 'plan.loading' : 'plan.none')}</div>`)
      : rows.length
        ? html`<div class="rpc-plan-list">${rows.map(p => planRow(props, p))}</div>`
        : html`<div class="rpc-plan-note">${t(lang, 'plan.none')} ${t(lang, 'plan.createInApp')}</div>`}
    ${set?.quietHours.length ? html`<div class="rpc-plan-quiet">
        <span class="rpc-schedule-label">${t(lang, 'plan.quietHours')}</span>
        ${set.quietHours.map(q => html`<span class="rpc-plan-quiet-window${q.enabled === false ? ' rpc-plan-off' : ''}">${clock(q.start, locale)}–${clock(q.end, locale)}</span>`)}
      </div>` : nothing}
    ${set && props.error ? retry : nothing}
    ${goodTimes(props)}
  </div>`;
}
