/**
 * tabs.ts — v2.0 tab bar.
 *
 * Tab set depends on capability tier and mode:
 *   - Standalone with a rooms map (v3.0, both generations) or a coverage
 *     map (hasRoomsMap || hasCoverageImage):             Map, History, Care, ⚙
 *   - Standalone, NONE (no hasCoverageImage):                    History, Health, ⚙
 *   - Companion (any tier):                                      History, Health, ⚙
 *
 * Map tab is the default for standalone SMART/EPHEMERAL robots; History is
 * the default otherwise. Override via config.default_tab.
 */
import { robot } from './registry.js';
import { CardConfig, RobotCapabilities, HomeAssistant } from './types.js';
import { hasAlertForTab } from './zones/alert-zone.js';
import { html, TemplateResult } from 'lit-html';
import { t } from './i18n/index.js';
import { icon } from './icons.js';
import { roomsOverdueId } from './entity-ids.js';
import { hasSchedule } from './schedules.js';

export type TabId = 'map' | 'history' | 'health' | 'plan' | 'settings';

export interface TabDef {
  id: TabId;
  icon: string;
  /** v3.1 (U37): Material Design Icon through `ha-icon`; `icon` is the
   *  emoji fallback. */
  mdi: string;
  label: string;
  /** v3.1 (U32): the name a screen reader reads — the ⚙ tab has no
   *  visible label. */
  name: string;
}

/** Resolved list of tabs for the current config + capability tier. */
export function availableTabs(config: CardConfig, caps: RobotCapabilities, lang = 'en', plan = false): TabDef[] {
  const tabs: TabDef[] = [];
  const showMap = config.mode !== 'companion' && (caps.hasRoomsMap || caps.hasCoverageImage);
  const tab = (id: TabId, emoji: string, mdi: string, label: string, name = label): TabDef => ({ id, icon: emoji, mdi, label, name });
  if (showMap) tabs.push(tab('map', '🗺', 'mdi:floor-plan', t(lang, 'tabs.map')));
  tabs.push(tab('history', '📅', 'mdi:calendar-month-outline', t(lang, 'tabs.history')));
  // v3.0 E6: "Care" (Pflege) — parts, station, robot health; id stays 'health'
  // so existing `default_tab: health` configs keep working.
  tabs.push(tab('health', '🧰', 'mdi:toolbox-outline', t(lang, 'tabs.health')));
  // v3.4 (Z1): the robot's plans, where it has a schedule to show;
  // `show_schedule: false` hides the tab.
  if (plan && config.show_schedule !== false) tabs.push(tab('plan', '🗓', 'mdi:calendar-clock', t(lang, 'tabs.plan')));
  tabs.push(tab('settings', '⚙', 'mdi:cog-outline', '', t(lang, 'tabs.settings')));
  return tabs;
}

/** Whether the Plan tab is offered for this robot (v3.4). */
export function planTabFor(hass: HomeAssistant | undefined, robotName: string): boolean {
  return !!hass && hasSchedule(hass, robotName);
}

/** Default active tab for first render, honouring config.default_tab override.
 *  `default_tab: none` (v3.0.1 #31) still yields the tab a tap on the bar
 *  would expand to first; startsCollapsed() says the panel starts closed. */
export function defaultTab(config: CardConfig, caps: RobotCapabilities, available?: TabId[]): TabId {
  // Review P4: a configured tab this robot does not have (`plan` with
  // `show_schedule: false`, a second robot) falls back to the usual one.
  if (config.default_tab && config.default_tab !== 'none' && (!available || available.includes(config.default_tab))) return config.default_tab;
  const showMap = config.mode !== 'companion' && (caps.hasRoomsMap || caps.hasCoverageImage);
  return showMap ? 'map' : 'history';
}

/** v3.0.1 (#31): `default_tab: none` — the card opens with the tab panel
 *  collapsed (header + tab bar only). */
export function startsCollapsed(config: CardConfig): boolean {
  return config.default_tab === 'none';
}

/**
 * Whether the Health tab should show its attention badge. Fires on:
 * robot_health_score < 60, any maintenance calendar sensor more than 90
 * days old, or any active alert tagged category: 'health' (maintenance due,
 * filter/brush wear rate, navigation quality, consecutive clean skips —
 * see alert-zone.ts collectAlerts() for the shared source of truth on
 * those thresholds, so this never drifts out of sync with the Health tab's
 * own alert banner).
 */
export function healthTabHasBadge(
  hass: HomeAssistant,
  caps: RobotCapabilities,
  robotName: string,
  /** `show_alerts`: whether the tab shows its notes. */
  notes = true,
): boolean {
  const n = robotName;

  if (caps.hasRobotHealthScore) {
    const entity = robot(hass, n).st('sensor', 'robot_health_score');
    if (entity && entity.state !== 'unknown' && entity.state !== 'unavailable') {
      const score = parseFloat(entity.state);
      if (!isNaN(score) && score < 60) return true;
    }
  }

  // v3.3 (review F6): the card's own 90-day rule for wheels, contacts and the
  // bin is gone — the integration's maintenance model decides (To do).

  // v2.3.0 — Rooms-Overdue: same "needs attention" badge philosophy as the
  // health-score/maintenance checks above.
  if (caps.hasRoomsOverdue) {
    const entity = hass.states[roomsOverdueId(hass, n) ?? ''];
    if (entity && entity.state !== 'unknown' && entity.state !== 'unavailable') {
      const count = parseFloat(entity.state);
      if (!isNaN(count) && count > 0) return true;
    }
  }

  if (notes && hasAlertForTab(hass, caps, robotName, 'health')) return true;

  return false;
}

/**
 * Whether the History tab should show its attention badge. v2.0: currently
 * fires only on the WiFi floor alert (the v2.0 plan's explicit example —
 * "a WiFi floor problem gets a badge on History"), via the same shared
 * collectAlerts() source of truth alert-zone.ts uses for its banner text.
 */
export function historyTabHasBadge(
  hass: HomeAssistant,
  caps: RobotCapabilities,
  robotName: string,
): boolean {
  return hasAlertForTab(hass, caps, robotName, 'history');
}

/** The id of the tab button and of the panel it controls (WAI-ARIA tabs). */
export const tabButtonId = (id: TabId): string => `rpc-tab-${id}`;
export const TAB_PANEL_ID = 'rpc-tab-panel';

/**
 * v3.1 (U31, U32, U21): the tab bar after the WAI-ARIA tabs pattern — one tab
 * in the Tab order (roving tabindex), arrow keys, Home and End move between
 * tabs (the card's keydown handler), each tab names the panel it controls.
 * A badge is part of the tab's name, not only a coloured dot.
 */
export function renderTabBar(tabs: TabDef[], active: TabId | null, badges: Partial<Record<TabId, boolean>> = {}, lang = 'en'): TemplateResult {
  const focusable = active ?? tabs[0]?.id ?? null;
  return html`
    <div class="rpc-tab-bar" role="tablist" aria-label=${t(lang, 'tabs.barLabel')}>
      ${tabs.map(tb => {
        const name = badges[tb.id] ? `${tb.name} — ${t(lang, 'tabs.hasNotes')}` : tb.name;
        return html`
        <button class="rpc-tab-btn${tb.id === active ? ' rpc-tab-btn--active' : ''}${tb.label ? '' : ' rpc-tab-btn--icon'}"
                id=${tabButtonId(tb.id)}
                role="tab" aria-selected=${tb.id === active ? 'true' : 'false'}
                aria-controls=${TAB_PANEL_ID}
                aria-label=${name}
                tabindex=${tb.id === focusable ? '0' : '-1'}
                data-tab=${tb.id}>
          ${icon(tb.mdi, tb.icon, 'rpc-tab-icon')}${tb.label ? html`<span class="rpc-tab-label">${tb.label}</span>` : ''}
          ${badges[tb.id] ? html`<span class="rpc-tab-badge" aria-hidden="true"></span>` : ''}
        </button>`;
      })}
    </div>
  `;
}

/** Arrow keys, Home and End in the tab bar: the tab to move to. */
export function tabKeyTarget(ids: TabId[], current: TabId, key: string): TabId | null {
  const i = ids.indexOf(current);
  if (i < 0 || ids.length === 0) return null;
  switch (key) {
    case 'ArrowRight': return ids[(i + 1) % ids.length];
    case 'ArrowLeft':  return ids[(i - 1 + ids.length) % ids.length];
    case 'Home':       return ids[0];
    case 'End':        return ids[ids.length - 1];
    default:           return null;
  }
}
