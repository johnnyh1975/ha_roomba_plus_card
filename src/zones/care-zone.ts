/**
 * care-zone.ts — v3.3: the Care tab on the integration's maintenance model.
 *
 *   To do     due and overdue entries, each with what to do about it (M1)
 *   Parts     every part to replace, always shown (M3)
 *   Care      cleaning on a calendar, and the checks a robot error asks for
 *   Station   its state and buttons, locked while it cannot take them (M4)
 *
 * Levels, colours and what is due come from the integration
 * (maintenance.ts); the card has no thresholds of its own. "Replaced" and
 * "Cleaned" reset counters — on Prime in the iRobot cloud too — and cannot be
 * undone, so the first tap arms the button for 5 s and the second sends
 * (decision D2, 5 Dec). "Later" puts an entry off for a day or a week (D3).
 *
 * lit-html templates; the remaining blocks of the old Health zone (score,
 * rooms, details) stay strings in health-zone.ts until they are moved too.
 */
import { html, nothing, TemplateResult } from 'lit-html';
import type { HomeAssistant } from '../types.js';
import { robot } from '../registry.js';
import { t } from '../i18n/index.js';
import { formatState, timeSince } from '../utils.js';
import { PHASE, STATION_PHASES } from '../slugs.js';
import { primeDockRole, statusRole } from '../robot-model.js';
import { icon } from '../icons.js';
import {
  MaintItem, MaintLevel, todoItems, partItems, taskItems, itemTitle, partName,
  doneAction, remainingText, dueText, levelWord, isSnoozed,
} from '../maintenance.js';

export interface CareProps {
  hass: HomeAssistant;
  n: string;
  lang: string;
  /** null: no maintenance status to read (integration < 4.5, entity off). */
  items: MaintItem[] | null;
  /** The entry whose "done" is armed for the second tap, if any. */
  armed: string | null;
  /** An operation for `key` is waiting for its answer. */
  pending: (key: string) => boolean;
  now?: number;
}

export const doneKey = (id: string) => `maint-done:${id}`;
export const snoozeKey = (id: string) => `maint-snooze:${id}`;

const LEVEL_VAR: Record<MaintLevel, string> = {
  ok: 'var(--rpc-green)', soon: 'var(--rpc-amber)', due: 'var(--rpc-orange)', overdue: 'var(--rpc-red)',
};
const LEVEL_TEXT_VAR: Record<MaintLevel, string> = {
  ok: 'var(--rpc-green-text)', soon: 'var(--rpc-amber-text)', due: 'var(--rpc-orange-text)', overdue: 'var(--rpc-red-text)',
};

function shortDate(iso: string, lang: string, timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short', timeZone }).format(d);
  } catch {
    return d.toLocaleDateString();
  }
}

/** The buttons of an entry: done (armed by the first tap), later, guides. */
function actions(p: CareProps, item: MaintItem, withLater: boolean): TemplateResult {
  const { lang } = p;
  const act = doneAction(item);
  const armed = p.armed === item.id;
  const busy = p.pending(doneKey(item.id));
  const doneLabel = act === 'replace'
    ? t(lang, armed ? 'care.confirmReplace' : 'care.doneReplace')
    : t(lang, armed ? 'care.confirmClean' : 'care.doneClean');
  const cloud = item.done === 'cloud' || item.done === 'both';
  return html`<div class="rpc-care-actions">
    ${act ? html`<button class="rpc-btn rpc-btn-quiet rpc-care-done${armed ? ' rpc-care-done--armed' : ''}${busy ? ' rpc-btn-loading' : ''}"
        data-maint-done=${item.id} data-maint-action=${act} ?disabled=${busy}
        title=${cloud ? t(lang, 'care.cloudNote') : nothing} aria-live="polite">${doneLabel}</button>` : nothing}
    ${withLater ? html`<select class="rpc-select rpc-care-later" data-maint-snooze=${item.id}
        aria-label=${t(lang, 'care.later')} ?disabled=${p.pending(snoozeKey(item.id))}>
        <option value="" selected>${t(lang, 'care.later')}</option>
        <option value="1">${t(lang, 'care.later1d')}</option>
        <option value="7">${t(lang, 'care.later7d')}</option>
      </select>` : nothing}
    ${item.guide_url ? html`<a class="rpc-care-link" href=${item.guide_url} target="_blank" rel="noopener noreferrer">${t(lang, 'care.guide')}</a>` : nothing}
    ${item.help_url ? html`<a class="rpc-care-link" href=${item.help_url} target="_blank" rel="noopener noreferrer">${t(lang, 'care.irobotHelp')}</a>` : nothing}
  </div>`;
}

/** The level as a dot and, except for ok, a word — never colour alone. */
function levelMark(level: MaintLevel, lang: string): TemplateResult {
  const word = levelWord(level, lang);
  return html`<span class="rpc-care-level rpc-care-level--${level}" style=${`color:${LEVEL_TEXT_VAR[level]}`}>
    <span class="rpc-care-dot" style=${`background:${LEVEL_VAR[level]}`} aria-hidden="true"></span>${word}</span>`;
}

// ── To do (M1) ──────────────────────────────────────────────────────────────

export function renderCareTodo(p: CareProps): TemplateResult | typeof nothing {
  const now = p.now ?? Date.now();
  const todo = todoItems(p.items, now);
  if (todo.length === 0) return nothing;
  const { lang } = p;
  return html`<section class="rpc-care-todo" id="rpc-care-todo" aria-labelledby="rpc-care-todo-h">
    <div class="rpc-zone-header" id="rpc-care-todo-h">${t(lang, 'care.todo')}</div>
    ${todo.map(item => {
      const because = item.error !== null ? t(lang, 'care.robotError', { code: item.error })
        : item.reason ? t(lang, 'care.robotAsks') : null;
      const when = dueText(item, lang, now);
      return html`<div class="rpc-care-item rpc-care-item--${item.level}" data-maint-item=${item.id}>
        <div class="rpc-care-item-head">
          <span class="rpc-care-title">${itemTitle(item, lang)}</span>
          ${levelMark(item.level, lang)}
        </div>
        ${because || when ? html`<div class="rpc-care-sub">${[because, when].filter(Boolean).join(' · ')}</div>` : nothing}
        ${actions(p, item, true)}
      </div>`;
    })}
  </section>`;
}

// ── Parts (M3) and care tasks ───────────────────────────────────────────────

function itemRow(p: CareProps, item: MaintItem, now: number): TemplateResult {
  const { lang, hass } = p;
  const pct = item.used === null ? null : Math.round(Math.max(0, 1 - item.used) * 100);
  const snoozed = isSnoozed(item, now);
  const toDo = item.level === 'due' || item.level === 'overdue';
  // A due entry says since when (its buttons are in To do); others what is left.
  const left = toDo ? dueText(item, lang, now) : remainingText(item, lang);
  const last = item.last_done
    ? t(lang, item.action === 'replace' ? 'care.lastReplaced' : 'care.lastCleaned', { ago: timeSince(item.last_done, hass.language) })
    : null;
  const sub = snoozed
    ? t(lang, 'care.snoozedUntil', { date: shortDate(item.snoozed_until!, hass.language || lang, hass.config?.time_zone) })
    : [left, last].filter(Boolean).join(' · ') || t(lang, 'care.neverDone');
  const name = item.action === 'replace' ? partName(item.part, lang) : itemTitle(item, lang);
  // Done early (a filter replaced before it is due): one quiet button on the
  // line; the second tap still asks.
  const act = snoozed || toDo ? null : doneAction(item);
  const armed = p.armed === item.id;
  const busy = p.pending(doneKey(item.id));
  return html`<div class="rpc-care-row${snoozed ? ' rpc-care-row--snoozed' : ''}" data-maint-item=${item.id}>
    <div class="rpc-care-row-head">
      <span class="rpc-care-name">${name}</span>
      ${item.level !== 'ok' ? levelMark(item.level, lang) : nothing}
      ${pct !== null ? html`<span class="rpc-care-pct" style=${`color:${LEVEL_TEXT_VAR[item.level]}`}>${pct} %</span>` : nothing}
    </div>
    ${pct !== null ? html`<div class="rpc-bar-track rpc-care-track" role="img"
        aria-label=${`${name}: ${pct} %${item.level !== 'ok' ? `, ${levelWord(item.level, lang)}` : ''}`}>
        <div class="rpc-bar-fill" style=${`width:${pct}%;background:${LEVEL_VAR[item.level]}`}></div></div>` : nothing}
    <div class="rpc-care-row-foot">
      <span class="rpc-care-sub">${sub}</span>
      ${act ? html`<button class="rpc-care-mini${armed ? ' rpc-care-done--armed' : ''}${busy ? ' rpc-btn-loading' : ''}"
          data-maint-done=${item.id} data-maint-action=${act} ?disabled=${busy}
          title=${item.done === 'cloud' || item.done === 'both' ? t(lang, 'care.cloudNote') : nothing}
          aria-label=${`${act === 'replace' ? t(lang, armed ? 'care.confirmReplace' : 'care.doneReplace') : t(lang, armed ? 'care.confirmClean' : 'care.doneClean')} — ${name}`}
          >${act === 'replace' ? t(lang, armed ? 'care.confirmReplace' : 'care.doneReplace') : t(lang, armed ? 'care.confirmClean' : 'care.doneClean')}</button>` : nothing}
    </div>
  </div>`;
}

export function renderCareParts(p: CareProps): TemplateResult | typeof nothing {
  const parts = partItems(p.items);
  if (parts.length === 0) return nothing;
  const now = p.now ?? Date.now();
  return html`<section class="rpc-care-parts" aria-labelledby="rpc-care-parts-h">
    <div class="rpc-zone-header" id="rpc-care-parts-h">${t(p.lang, 'care.parts')}</div>
    ${parts.map(i => itemRow(p, i, now))}
  </section>`;
}

export function renderCareTasks(p: CareProps): TemplateResult | typeof nothing {
  const tasks = taskItems(p.items);
  if (tasks.length === 0) return nothing;
  const now = p.now ?? Date.now();
  return html`<section class="rpc-care-tasks" aria-labelledby="rpc-care-tasks-h">
    <div class="rpc-zone-header" id="rpc-care-tasks-h">${t(p.lang, 'care.tasks')}</div>
    ${tasks.map(i => itemRow(p, i, now))}
  </section>`;
}

/** Without the integration's maintenance status there is nothing to show
 *  but how to get it. */
export function renderCareMissing(p: CareProps): TemplateResult | typeof nothing {
  return p.items === null ? html`<div class="rpc-care-missing" role="note">${t(p.lang, 'care.noModel')}</div>` : nothing;
}

// ── Station (M4) ────────────────────────────────────────────────────────────

export type StationLock = 'busy' | 'noRobot' | 'problem' | null;

/** Why the station cannot take a command now, or null. */
export function stationLock(hass: HomeAssistant, n: string): StationLock {
  const dock = primeDockRole(hass, n);
  if (dock?.errorId && hass.states[dock.errorId]?.state === 'on') return 'problem';
  const st = statusRole(hass, n);
  const phase = st.dockActivityPhase ?? st.phase;
  if (phase === PHASE.EMPTYING_BIN || STATION_PHASES.has(phase) || STATION_PHASES.has(st.phase) || st.phase === PHASE.EMPTYING_BIN) return 'busy';
  if (hass.states[robot(hass, n).vacuumId]?.state !== 'docked') return 'noRobot';
  return null;
}

const LOCK_TEXT: Record<Exclude<StationLock, null>, 'care.stationBusy' | 'care.stationNoRobot' | 'care.stationProblem'> = {
  busy: 'care.stationBusy', noRobot: 'care.stationNoRobot', problem: 'care.stationProblem',
};

export function renderCareStation(p: CareProps): TemplateResult | typeof nothing {
  const { hass, n, lang } = p;
  const dock = primeDockRole(hass, n);
  const R = robot(hass, n);
  const cleanBase = R.id('sensor', 'clean_base_status');
  const tank = R.id('sensor', 'mop_tank_level') ?? R.id('sensor', 'dock_tank_level');
  if (!dock && !cleanBase && !tank) return nothing;
  const lock = dock ? stationLock(hass, n) : null;
  const line = (id: string | null) => {
    if (!id) return nothing;
    const s = hass.states[id];
    if (!s || s.state === 'unknown' || s.state === 'unavailable') return nothing;
    const name = String(s.attributes?.friendly_name ?? '');
    const dev = String(hass.states[R.vacuumId]?.attributes?.friendly_name ?? '');
    const label = dev && name.startsWith(dev + ' ') ? name.slice(dev.length + 1) : name;
    return html`<div class="rpc-dock-line">${label ? `${label}: ` : ''}${formatState(hass, id)}</div>`;
  };
  const btn = (id: string | null, label: string) => {
    if (!id) return nothing;
    const busy = p.pending(`press:${id}`);
    return html`<button class="rpc-btn rpc-btn-secondary${busy ? ' rpc-btn-loading' : ''}" data-press-entity=${id}
      ?disabled=${lock !== null || busy} aria-describedby=${lock ? 'rpc-station-lock' : nothing}>${label}</button>`;
  };
  const dryOn = dock?.padDrySwitch ? hass.states[dock.padDrySwitch]?.state === 'on' : false;
  return html`<section class="rpc-care-station" aria-labelledby="rpc-care-station-h">
    <div class="rpc-zone-header" id="rpc-care-station-h">${t(lang, 'care.station')}</div>
    ${line(cleanBase)}
    ${line(tank)}
    ${dock ? html`
      ${line(dock.statusId)}
      ${line(dock.padWashId)}
      ${line(dock.padDryId)}
      ${dock.padDrySwitch ? html`<div class="rpc-setting-item">
          <span class="rpc-setting-label">${t(lang, 'health.dockPadDrying')}</span>
          <button class="rpc-setting-toggle${dryOn ? ' rpc-setting-on' : ''}" data-switch-entity=${dock.padDrySwitch}
            aria-pressed=${String(dryOn)}>${dryOn ? '●' : '○'}</button></div>` : nothing}
      ${dock.emptyBinButton || dock.washPadButton ? html`<div class="rpc-dock-actions">
          ${btn(dock.emptyBinButton, t(lang, 'health.dockEmptyBin'))}
          ${btn(dock.washPadButton, t(lang, 'health.dockWashPad'))}
        </div>` : nothing}
      ${lock ? html`<div class="rpc-care-sub${lock === 'problem' ? ' rpc-dock-line--warn' : ''}" id="rpc-station-lock">
          ${lock === 'problem' ? html`${icon('mdi:alert', '⚠')} ` : nothing}${t(lang, LOCK_TEXT[lock])}</div>` : nothing}
    ` : nothing}
  </section>`;
}

// ── Obstacle review (M6) ────────────────────────────────────────────────────

/** "The robot photographed obstacles …" while a review waits in the app. */
export function renderObstacleReview(p: CareProps): TemplateResult | typeof nothing {
  const s = robot(p.hass, p.n).st('sensor', 'obstacle_review');
  if (s?.state !== 'ready_for_review') return nothing;
  return html`<div class="rpc-care-note" role="note">${icon('mdi:camera-outline', '📷')} ${t(p.lang, 'care.obstacleReview')}</div>`;
}

/** What the header's ⚠ counts from Care: the entries to do, and an
 *  obstacle review waiting. */
export function careAttentionCount(hass: HomeAssistant, n: string, items: MaintItem[] | null, now = Date.now()): number {
  return todoItems(items, now).length + (robot(hass, n).st('sensor', 'obstacle_review')?.state === 'ready_for_review' ? 1 : 0);
}
