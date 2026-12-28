/**
 * click-reducers.ts — R2 (refactor)
 *
 * Pure state-transition logic for the click cases that only flip local UI
 * state (no service call, no async). Extracted from dispatchClick so the
 * toggle/popover behaviour — including the sibling-field resets that are easy
 * to get wrong — is unit-testable without a DOM or the custom element.
 *
 * Each reducer takes the relevant current state slice + a payload and returns a
 * patch (Partial slice) of what changes. The imperative shell applies the patch
 * and calls render(). Cases that call services (action, pass, reset,
 * hold-action, switch-entity, cycle-entity, fav-entity) stay in the shell and
 * are NOT represented here.
 *
 * Two cases keep a foot in the shell because they need data the reducer can't
 * compute purely:
 *   - 'bar' legend flip needs a DOM query (`[data-wear-legend]` present?);
 *     the shell passes the boolean in via `wearLegendPresent`.
 *   - 'heatmap-cell' needs the day's summary + per-mission records; the shell
 *     computes those and passes them in via the payload.
 */

/** The subset of card state these reducers read and write. */
export interface ClickState {
  activeTab: string | null;
  /** v3.0.1 (#31): tab panel collapsed (tapping the open tab again). */
  tabCollapsed: boolean;
  viewMode: 'robot' | 'household';
  openPopover: string | null;
  resetError: string | null;
  legendShown: boolean;
  healthDetailsExpanded: boolean;
  navDetailsExpanded: boolean;
  openMaintPopover: string | null;
  settingsPanelOpen: boolean;
  lifetimeExpanded: boolean;
  historyTab: 'calendar' | 'coverage';
  openDay: string | null;
  dayMissions: unknown | null;
  openDaySummary: unknown | null;
  /** v2.2.0 F1 — open inline explanation. Cleared whenever the day popover
   *  closes or changes: an explanation belongs to a mission row that is
   *  about to disappear. */
  openExplain: unknown | null;
  /** v2.2.0 F4 — open inline path replay, same lifecycle. */
  openReplay: unknown | null;
  /** v2.3.0 MISSION-MAP — open inline coverage replay, same lifecycle. */
  openMissionMap: unknown | null;
}

export type ClickPatch = Partial<ClickState>;

/** Pure reducer keys — the click cases that are state-only flips. */
export type PureClickKey =
  | 'tab' | 'household-back' | 'close'
  | 'health-details-toggle' | 'nav-details-toggle' | 'maint' | 'close-maint' | 'close-day'
  | 'settings-toggle' | 'lifetime-toggle' | 'history-tab' | 'bar' | 'heatmap-cell';

/** Is this click key handled by a pure reducer (vs. an effectful shell case)? */
export function isPureClickKey(key: string): key is PureClickKey {
  return PURE_KEYS.has(key);
}
const PURE_KEYS = new Set<string>([
  'tab', 'household-back', 'close',
  'health-details-toggle', 'nav-details-toggle', 'maint', 'close-maint', 'close-day',
  'settings-toggle', 'lifetime-toggle', 'history-tab', 'bar', 'heatmap-cell',
]);

export interface ClickPayload {
  tab?: string;           // tab
  /** v3.0.1 (#31): the tab the panel actually shows. Differs from
   *  state.activeTab in the wide two-column layout, where an active Map tab
   *  lives in its own column and the bar highlights its first tab. */
  shownTab?: string | null;
  bar?: string;           // bar
  maint?: string;         // maint
  historyTab?: 'calendar' | 'coverage';
  // heatmap-cell: the date tapped + shell-computed summary/missions for it
  date?: string;
  daySummaryForDate?: unknown | null;
  dayMissionsForDate?: unknown | null;
}

/** v3.5: a day opens, changes or closes — its panels go with it; what is
 *  open under the last run stays. */
function dayPanelsClosed(state: ClickState): Pick<ClickState, 'openExplain' | 'openReplay' | 'openMissionMap'> {
  const kept = (p: unknown) => (p as { at?: string } | null)?.at === 'last' ? p : null;
  return { openExplain: kept(state.openExplain), openReplay: kept(state.openReplay), openMissionMap: kept(state.openMissionMap) };
}

/**
 * Compute the state patch for a pure click key. v3.2: room taps are not
 * here any more — they go into the clean draft (clean-draft.ts) in the shell.
 */
export function clickReducer(key: PureClickKey, state: ClickState, payload: ClickPayload = {}): ClickPatch {
  switch (key) {
    case 'tab': {
      // v3.0.1 (#31, @djdelorie): tapping the open tab collapses the panel;
      // tapping it again (or any other tab) opens it. No popup, no hidden
      // state — the tab bar always stays visible.
      const tab = payload.tab ?? null;
      if (!tab) return {};
      const shown = payload.shownTab !== undefined ? payload.shownTab : state.activeTab;
      if (tab === shown) return { activeTab: tab, tabCollapsed: !state.tabCollapsed };
      return { activeTab: tab, tabCollapsed: false };
    }

    case 'household-back':
      return { viewMode: 'robot' };

    case 'close':
      return { openPopover: null };

    case 'health-details-toggle':
      return { healthDetailsExpanded: !state.healthDetailsExpanded };

    case 'nav-details-toggle':
      return { navDetailsExpanded: !state.navDetailsExpanded };

    case 'maint': {
      const k = payload.maint!;
      return { openMaintPopover: state.openMaintPopover === k ? null : k };
    }

    case 'close-maint':
      return { openMaintPopover: null };

    case 'close-day':
      return { openDay: null, dayMissions: null, openDaySummary: null, ...dayPanelsClosed(state) };

    case 'settings-toggle':
      return { settingsPanelOpen: !state.settingsPanelOpen };

    case 'lifetime-toggle':
      return { lifetimeExpanded: !state.lifetimeExpanded };

    case 'history-tab':
      // Switching the history sub-tab closes any open day popover — they're
      // mutually exclusive.
      return {
        historyTab: payload.historyTab as 'calendar' | 'coverage',
        openDay: null, dayMissions: null, openDaySummary: null, ...dayPanelsClosed(state),
      };

    case 'bar': {
      // Popover toggle + resetError clear. The legend-shown flip is handled by
      // the shell AFTER render (it needs the freshly-drawn DOM), so it is
      // deliberately NOT part of this pure patch.
      const k = payload.bar!;
      return {
        openPopover: state.openPopover === k ? null : k,
        resetError: null,
      };
    }

    case 'heatmap-cell': {
      const date = payload.date!;
      if (state.openDay === date) {
        return { openDay: null, dayMissions: null, openDaySummary: null, ...dayPanelsClosed(state) };
      }
      return {
        openDay: date,
        openDaySummary: payload.daySummaryForDate ?? null,
        dayMissions: payload.dayMissionsForDate ?? null,
        ...dayPanelsClosed(state),
      };
    }
  }
}
