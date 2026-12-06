/**
 * plan-zone.ts — v3.4: the Plan tab (card plan Z1–Z3, Z7–Z9).
 *
 * The week at a glance: seven columns from the user's first weekday, each
 * with the times its plans start; today marked, switched-off plans faint.
 * Below, each plan with its days, time and what it cleans, and — where the
 * robot keeps plans one by one (Prime) — its own on/off. Quiet hours are
 * shown, not set (decision D6). The next run, the pause and presence keep
 * the 3.3 schedule section on top.
 *
 * lit-html; on/off goes through the card's `data-switch-entity` handler,
 * the same as the switches in ⚙.
 */
import { html, nothing, TemplateResult } from 'lit-html';
import { HomeAssistant } from '../types.js';
import { t } from '../i18n/index.js';
import { Plan, PlanSet, Weekday, WEEKDAYS, plansOn } from '../schedules.js';

export interface PlanProps {
  hass: HomeAssistant;
  lang: string;
  set: PlanSet | null;
  loading: boolean;
  error: boolean;
  /** 0 = Sunday … 6 = Saturday (heatmap.firstWeekdayIndex). */
  firstWeekday: number;
  /** The robot's name, cut off the front of a plan switch's name. */
  robotLabel: string;
  pending: (key: string) => boolean;
}

/** WEEKDAYS is Monday first; JS (and firstWeekdayIndex) Sunday = 0. */
const jsIndex = (d: Weekday) => (WEEKDAYS.indexOf(d) + 1) % 7;

/** The week from the user's first weekday. */
export function orderedWeek(firstWeekday: number): Weekday[] {
  return [...WEEKDAYS].sort((a, b) => ((jsIndex(a) - firstWeekday + 7) % 7) - ((jsIndex(b) - firstWeekday + 7) % 7));
}

/** Short weekday name in the user's language (2024-01-01 was a Monday). */
export function dayName(d: Weekday, locale: string, style: 'short' | 'long' = 'short'): string {
  const date = new Date(Date.UTC(2024, 0, 1 + WEEKDAYS.indexOf(d), 12));
  try { return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(date); } catch { return d; }
}

/** `HH:MM` in the user's clock (12 or 24 h). */
export function clock(time: string, locale: string): string {
  const [h, m] = time.split(':').map(Number);
  try {
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1, h, m)));
  } catch { return time; }
}

/** Today's weekday in Home Assistant's time zone. */
export function today(timeZone?: string, now = new Date()): Weekday {
  try {
    const d = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone }).format(now).slice(0, 3).toLowerCase();
    if ((WEEKDAYS as readonly string[]).includes(d)) return d as Weekday;
  } catch { /* unknown zone */ }
  return WEEKDAYS[(now.getDay() + 6) % 7];
}

/** "Mon, Wed, Fri", "Every day", "Mon–Fri". */
export function daysText(days: Weekday[], lang: string, locale: string, firstWeekday: number): string {
  if (days.length === 7) return t(lang, 'plan.everyDay');
  const weekdays: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
  if (days.length === 5 && weekdays.every(d => days.includes(d))) return t(lang, 'plan.weekdays');
  if (days.length === 2 && days.includes('sat') && days.includes('sun')) return t(lang, 'plan.weekends');
  return orderedWeek(firstWeekday).filter(d => days.includes(d)).map(d => dayName(d, locale)).join(', ');
}

/** What a plan cleans: its rooms, the whole home, or its name. */
function whatText(p: Plan, lang: string, robotLabel: string): string {
  if (p.rooms && p.rooms.length) return p.rooms.map(r => r.name).join(', ');
  if (p.rooms && !p.rooms.length) return t(lang, 'plan.wholeHome');
  if (p.name) {
    const cut = robotLabel && p.name.startsWith(`${robotLabel} `) ? p.name.slice(robotLabel.length + 1) : p.name;
    return cut;
  }
  return '';
}

function frequencyText(p: Plan, lang: string): string {
  switch (p.frequency) {
    case 'bi_weekly': return t(lang, 'plan.biWeekly');
    case 'monthly': return t(lang, 'plan.monthly');
    case 'once': return t(lang, 'plan.once');
    default: return '';
  }
}

function weekView(props: PlanProps, plans: Plan[]): TemplateResult {
  const locale = props.hass.language ?? 'en';
  const now = today(props.hass.config?.time_zone);
  return html`<div class="rpc-plan-week" role="list" aria-label=${t(props.lang, 'plan.week')}>
    ${orderedWeek(props.firstWeekday).map(d => {
      const on = plansOn(plans, d).filter(p => p.time);
      return html`<div class="rpc-plan-day${d === now ? ' rpc-plan-today' : ''}" role="listitem"
          aria-label=${`${dayName(d, locale, 'long')}${d === now ? `, ${t(props.lang, 'plan.today')}` : ''}: ${on.length ? on.map(p => clock(p.time!, locale)).join(', ') : t(props.lang, 'plan.noRun')}`}>
        <div class="rpc-plan-dayname" aria-hidden="true">${dayName(d, locale)}</div>
        ${on.map(p => html`<div class="rpc-plan-chip${p.enabled === false ? ' rpc-plan-off' : ''}" aria-hidden="true">${clock(p.time!, locale)}</div>`)}
      </div>`;
    })}
  </div>`;
}

function planRow(props: PlanProps, p: Plan): TemplateResult {
  const locale = props.hass.language ?? 'en';
  const when = [p.days.length ? daysText(p.days, props.lang, locale, props.firstWeekday) : '', p.time ? clock(p.time, locale) : '']
    .filter(Boolean).join(' · ');
  const what = whatText(p, props.lang, props.robotLabel);
  const freq = frequencyText(p, props.lang);
  const labelId = `rpc-plan-${p.id.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  const sw = p.switchId ? props.hass.states[p.switchId] : undefined;
  const on = sw ? sw.state === 'on' : p.enabled;
  const usable = !!sw && sw.state !== 'unavailable';
  return html`<div class="rpc-plan-row${on === false ? ' rpc-plan-off' : ''}">
    <div class="rpc-plan-what" id=${labelId}>
      <div class="rpc-plan-when">${when || t(props.lang, on === false ? 'plan.offNoDays' : 'plan.noTime')}</div>
      ${what || freq ? html`<div class="rpc-plan-sub">${[what, freq].filter(Boolean).join(' · ')}</div>` : nothing}
    </div>
    ${sw ? html`<button class="rpc-setting-toggle${on ? ' rpc-setting-on' : ''}" role="switch"
        aria-checked=${on ? 'true' : 'false'} aria-labelledby=${labelId}
        ?disabled=${!usable || props.pending(`switch:${p.switchId}`)}
        data-switch-entity=${p.switchId!}>
        <span aria-hidden="true">${on ? '●' : '○'}</span> ${t(props.lang, on ? 'settings.on' : 'settings.off')}
      </button>` : nothing}
  </div>`;
}

export function renderPlanZone(props: PlanProps): TemplateResult {
  const { lang, set } = props;
  const locale = props.hass.language ?? 'en';
  if (!set) {
    return html`<div class="rpc-zone rpc-plan">
      ${props.error
        ? html`<div class="rpc-plan-note" role="status">${t(lang, 'plan.loadError')}
            <button class="rpc-btn rpc-btn-quiet" data-plan-retry="1">${t(lang, 'header.retry')}</button></div>`
        : html`<div class="rpc-plan-note" role="status">${t(lang, props.loading ? 'plan.loading' : 'plan.none')}</div>`}
    </div>`;
  }
  const plans = set.plans;
  return html`<div class="rpc-zone rpc-plan">
    <div class="rpc-zone-header">${t(lang, 'plan.week')}</div>
    ${weekView(props, plans)}
    <div class="rpc-zone-header">${t(lang, 'plan.plans')}</div>
    ${plans.length
      ? html`<div class="rpc-plan-list">${plans.map(p => planRow(props, p))}</div>`
      : html`<div class="rpc-plan-note">${t(lang, 'plan.none')} ${t(lang, 'plan.createInApp')}</div>`}
    ${set.quietHours.length ? html`<div class="rpc-plan-quiet">
        <span class="rpc-schedule-label">${t(lang, 'plan.quietHours')}</span>
        ${set.quietHours.map(q => html`<span class="rpc-plan-quiet-window${q.enabled === false ? ' rpc-plan-off' : ''}">${clock(q.start, locale)}–${clock(q.end, locale)}</span>`)}
      </div>` : nothing}
    ${props.error ? html`<div class="rpc-plan-note" role="status">${t(lang, 'plan.loadError')}
        <button class="rpc-btn rpc-btn-quiet" data-plan-retry="1">${t(lang, 'header.retry')}</button></div>` : nothing}
  </div>`;
}
