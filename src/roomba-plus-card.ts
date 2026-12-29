/**
 * roomba-plus-card — HACS Lovelace card for the roomba_plus integration
 * Spec: roomba_plus_card_spec.md + roomba_plus_card_wave_features.md (Wave A)
 */

import { robot, robotIndex, RobotEntities } from './registry.js';
import { html, nothing, render as litRender, TemplateResult } from 'lit-html';
import { CardConfig, HomeAssistant, MissionRecord } from './types.js';
import { detectCapabilities } from './capabilities.js';
import { MissionApiClient, apiVersionSeen } from './mission-api.js';
import {
  parseSchedules, plansFromCalendar, planSwitchIds, comingWeek, PlanSet, CalendarEventLite,
  PlanDraft, Weekday, WEEKDAYS, planRows, rowKey, draftFor, draftReady, canEditPlans, saveCalls, deleteCalls, planRoomOptions,
  compareSaved, ScheduleCall, SaveAnswer, sameRooms, sameDay } from './schedules.js';
import type { PlanNote } from './zones/plan-zone.js';
import { quietReady } from './zones/plan-zone.js';
import { isMetricSystem, localDateKey, formatState } from './utils.js';
import { icon } from './icons.js';
import { applyPrimarySurface } from './theme-contrast.js';
import { resolveLook } from './look.js';
import { maintenanceItems, todoItems } from './maintenance.js';
import { careAttentionCount, doneKey, snoozeKey } from './zones/care-zone.js';
import { renderAlertZone, visibleNotes } from './zones/alert-zone.js';
import { renderHouseholdZone } from './zones/household-zone.js';
import type { OpenPanels, PanelPlace, RetryState } from './zones/mission-view.js';
import { renderHeader, HEADER_OPS } from './header.js';
import { Operations } from './operation.js';
import { HistoryController } from './history-controller.js';
import { Subscriptions } from './subscriptions.js';
import { callService, describeServiceError } from './service.js';
import { availableTabs, planTabFor, defaultTab, startsCollapsed, healthTabHasBadge, historyTabHasBadge, renderTabBar, tabButtonId, tabKeyTarget, TAB_PANEL_ID, TabId } from './tabs.js';
import { resolveClick, resolveKeydownTarget, ClickActionKey } from './actions-resolver.js';
import { buildConfigFormSchema, stubConfig, computeLabel, computeHelper } from './config-form.js';
import { shouldReloadForEvent } from './mission-events.js';
import { renderTabContent, TabContentContext } from './tab-content.js';
import { isWideCard } from './layout.js';
import type { MapLayer } from './zones/map-zone.js';
import { diagnosticsData, diagnosticsMarkdown, renderDiagnostics } from './diagnostics.js';
import { isPureClickKey, clickReducer, ClickState, ClickPayload } from './click-reducers.js';
import { t, resolveLang } from './i18n/index.js';
import { planAction } from './action-plan.js';
import { emptyDraft, started as draftStarted, toggle as draftToggle, confirmSwitch, cancelSwitch, move as draftMove, setFocus, clear as draftClear,
  setOption, setTab, fromNames, pickedList, request as draftRequest, forRun, CleanDraft, DialogTab, RunOptions } from './clean-draft.js';
import { renderCleanDialog, CLEAN_RUN_OP, PlanView, waitKept, precheck } from './dialogs/clean-dialog.js';
import { segmentsRole, cleanOptionsRole, readinessRole, connectivityRole, batteryRole, CleanOptionsRole } from './robot-model.js';
import { favoriteList } from './favorites.js';
import { callServiceWithResponse } from './service.js';
import { roomsOverdueId } from './entity-ids.js';
import { getMapView, setHiddenLayers, setMapZoom } from './map-view-store.js';
import { attachZoom, panBy, zoomBy, zoomStyle, PAN_STEP, WHOLE_MAP, settle, ZoomView, ZOOM_STEP } from './map-zoom.js';
import { rememberedView, rememberView, HOUSEHOLD_VIEW } from './view-memory.js';
import { ActiveRoomRun, advanceActiveRoomRun, nextActiveRoomRunDeadline } from './active-room-run.js';
import { relevantEntityIds, anyEntityChanged } from './relevant-entity-ids.js';
import { checkMinimums, compareVersions, fetchIntegrationVersion, renderVersionNotice, VersionProblem, PRIME_MIXED_RUNS_FROM, CHECK_SNOOZE_FROM, PRIME_SKIP_BUTTON_FROM, SKIP_ROOM_CERTAIN_FROM, SUCTION_PICK_FROM, SUCTION_WITH_START_FROM } from './version-check.js';

import { STYLES } from './styles.js';


// ──────────────────────────────────────────────
// Card
// ──────────────────────────────────────────────

/** Attributes that name a control across re-renders (U30). */
const FOCUS_KEYS = [
  'data-tab', 'data-date', 'data-room-label', 'data-room', 'data-bar', 'data-maint', 'data-maint-done', 'data-maint-later', 'data-maint-snooze', 'data-reset',
  'data-action', 'data-switch-entity', 'data-select-entity', 'data-history-tab',
  'data-map-layer', 'data-map-zoom', 'data-fav-id', 'data-fav-entity', 'data-press-entity', 'data-explain', 'data-replay',
  'data-map', 'data-settings-toggle', 'data-health-details-toggle', 'data-nav-details-toggle',
  'data-lifetime-toggle', 'data-diag-toggle', 'data-diag-copy', 'data-plan-retry',
  'data-plan-edit', 'data-plan-new', 'data-plan-day', 'data-plan-enabled', 'data-plan-save', 'data-plan-delete', 'data-plan-time',
  'data-plan-room', 'data-plan-freq', 'data-plan-wet', 'data-plan-name', 'data-attention', 'data-household-back',
  'data-robot-select', 'data-robot-pick', 'data-household-robot', 'data-history-retry', 'data-skip-room', 'data-retry-rooms', 'data-plan-same-day', 'data-quiet-edit', 'data-quiet-save', 'data-quiet-cancel', 'data-close', 'data-close-day', 'data-close-maint', 'data-hold-action',
  'data-clean-seg', 'data-clean-tab', 'data-clean-focus', 'data-clean-move', 'data-clean-opt', 'data-clean-open',
];

const placeOf = (v: string | undefined): PanelPlace => v === 'last' ? 'last' : 'day';

/** A selector that finds the focused control again after a re-render. */
export function focusKey(el: Element | null): string | null {
  if (!el) return null;
  for (const a of FOCUS_KEYS) {
    if (!el.hasAttribute(a)) continue;
    const v = el.getAttribute(a) ?? '';
    return v === '' ? `[${a}]` : `[${a}="${v.replace(/["\\]/g, '\\$&')}"]`;
  }
  return null;
}

/** Per entity registry: more than one Prime robot of Roomba+ (review 2 #8). */
const SEVERAL_PRIME = new WeakMap<object, boolean>();

class RoombaPlusCard extends HTMLElement {
  private config!: CardConfig;
  private _hass!: HomeAssistant;
  private root!: ShadowRoot;
  /** v3.1 (B1): lit-html renders into this container; it is never replaced. */
  private mount!: HTMLElement;
  private robotName = '';
  /** F3: entity ID of the currently displayed robot (may differ from config.entity in multi-robot mode) */
  private activeRobot = '';
  /** v3.1 (B3): websocket subscriptions, ended with the card. */
  private readonly subs = new Subscriptions();
  /** v3.1 (B3): the robot's history (loads, reloads, time-out). */
  readonly history = new HistoryController(() => this.requestUpdate());
  /** v3.1 (B2): every service call — pending, spinner, still waiting, refused. */
  readonly ops = new Operations(() => this.requestUpdate());
  // v2.0 — tab architecture
  private activeTab: TabId | null = null;   // null until first render picks the default
  /** v3.0.1 (#31): tab panel collapsed — set by tapping the open tab or by
   *  `default_tab: none`; any tab tap opens it again. */
  private tabCollapsed = false;
  /** v3.0.1 (#31): tab the panel showed at the last render (two-column
   *  layout maps an active Map tab to the bar's first tab). */
  private shownTab: TabId | null = null;
  /** v2.0: robot selector dropdown also offers a "All robots" view
   *  that replaces the header + tabs entirely with the combined multi-robot
   *  summary. Independent of activeRobot — does not reset on robot switch. */
  private viewMode: 'robot' | 'household' = 'robot';
  /** v3.5 (G1): the remembered view is taken up once, with the first `hass`. */
  private viewRestored = false;
  /** v3.5 (V6): robot → its config entry, for the household summary. */
  private householdEntries = new Map<string, string>();
  private householdEntriesFor = '';
  private householdEntriesKnown = false;
  private entriesTimer: ReturnType<typeof setTimeout> | null = null;
  /** v3.5 (S1): the room whose "Skip" waits for its second tap. */
  private skipArmed: string | null = null;
  private skipArmTimer: ReturnType<typeof setTimeout> | null = null;
  /** When the last question that a second tap answers was asked. */
  private armedAt = 0;
  /** v3.5: what was just sent and must not go out twice — `skip:` and
   *  `retry:` + robot, until when. Only their own button waits; Pause and
   *  Return to dock stay free. */
  private readonly sentUntil = new Map<string, number>();
  /** v3.5 (P1): quiet hours just saved. Roomba+ reads them again only every
   *  15 minutes; until its answer changes, these are the ones in force. */
  private quietSent: { robot: string; start: string; end: string; before: string; until: number } | null = null;

  // v3.2 (R1): the clean dialog — what is being put together, whether it
  // is open, what opened it (focus goes back there), the plan_clean answer.
  private draft: CleanDraft = emptyDraft();
  private dialogOpen = false;
  private dialogOpener: string | null = null;
  private plan: PlanView | null = null;
  /** v3.4: the robot's plans for the Plan tab (not the clean dialog's
   *  `plan` above), the state of their load, and what they were loaded
   *  against — the calendar, plan switches and hold as they were. */
  private schedulePlans: PlanSet | null = null;
  private schedulePlansLoading = false;
  private schedulePlansError = false;
  private schedulePlansSig = '';
  /** Which load of the plans is the latest; an older answer is dropped. */
  private schedulePlansSeq = 0;
  /** v3.4 b3: the plan being changed or made, Delete armed for the second
   *  tap, and what the last write left (Z6). */
  private planDraft: PlanDraft | null = null;
  /** v3.5 (P1): the quiet hours being changed. One editor at a time. */
  private quietDraft: { start: string; end: string } | null = null;
  private planDeleteArmed = false;
  private planDeleteTimer: ReturnType<typeof setTimeout> | null = null;
  private planNote: PlanNote | null = null;
  private planNoteTimer: ReturnType<typeof setTimeout> | null = null;
  private planKey = '';
  private planTimer: ReturnType<typeof setTimeout> | null = null;
  /** v3.2 (R4): runs the card started, per robot (they outlive a view switch). */
  private runs = new Map<string, ActiveRoomRun>();
  private runTimer: ReturnType<typeof setTimeout> | null = null;
  private settingsPanelOpen = false;     // B3: settings panel expanded state

  // Zone 3 health popovers
  private openPopover: string | null = null;
  /** v3.0.3 (C18): reset key armed by a first tap; a second tap within 5 s runs it. */
  private confirmPending: string | null = null;
  private confirmTimer: ReturnType<typeof setTimeout> | null = null;
  /** The reset last started; running while `ops` has `reset:<key>`. */
  private resettingKey: string | null = null;
  private legendShown = false;   // wear arrow legend shown once per session
  // v2.0 C1-HEALTH / C2-MAINT
  private healthDetailsExpanded = false;
  private navDetailsExpanded = false;  // A1 (v2.1.0): navigation health detail expanded
  private openMaintPopover: string | null = null;
  /** v3.3 (D2): the maintenance entry whose "done" waits for its second tap. */
  private maintArmed: string | null = null;
  /** v3.3: the entry whose "Later" choices are open. */
  private maintLaterOpen: string | null = null;
  private maintArmTimer: ReturnType<typeof setTimeout> | null = null;

  // Zone 4 schedule

  // Zone 5 alerts — 100ms collapse debounce
  private alertsVisible = false;
  private lastAlert: TemplateResult | null = null;
  private alertCollapseTimer: ReturnType<typeof setTimeout> | null = null;

  // Zone 6 history (the data itself lives in `history`)
  private openDay: string | null = null;
  private dayMissions: MissionRecord[] | null = null;
  private openDaySummary: import('./types.js').DaySummary | null = null;
  private openExplain: NonNullable<OpenPanels['explain']> | null = null; // v2.2.0 F1
  private openReplay: NonNullable<OpenPanels['replay']> | null = null;   // v2.2.0 F4
  // v2.3.0 MISSION-MAP — status undefined while loading; 'absent' = honest
  // 404 (no coverage map for this mission); 'error' = 409/502/network.
  private openMissionMap: NonNullable<OpenPanels['map']> | null = null;
  private lifetimeExpanded = false;      // C1: lifetime stats footer expanded
  /** v3.0 C: Map tab layers switched off this session. */
  /** v3.2 (X9): map layers switched off, per robot, kept across reloads
   *  (map-view-store.ts). */
  private hiddenLayersByRobot = new Map<string, Set<MapLayer>>();
  private get hiddenMapLayers(): Set<MapLayer> {
    let s = this.hiddenLayersByRobot.get(this.activeRobot);
    if (!s) {
      s = new Set(getMapView(this.activeRobot)?.hidden ?? []);
      this.hiddenLayersByRobot.set(this.activeRobot, s);
    }
    return s;
  }
  /** v3.6: the excerpt of each map, per robot, kept across reloads. */
  private zoomByRobot = new Map<string, Map<string, ZoomView>>();
  private zoomOf(map: string): ZoomView {
    let views = this.zoomByRobot.get(this.activeRobot);
    if (!views) {
      views = new Map(Object.entries(getMapView(this.activeRobot)?.zoom ?? {}));
      this.zoomByRobot.set(this.activeRobot, views);
    }
    return views.get(map) ?? WHOLE_MAP;
  }
  /** The map frames in the card that listen for gestures. */
  private zoomFrames = new Map<HTMLElement, () => void>();
  /** What a running gesture shows, not yet kept in this browser. */
  private zoomUnkept: { robot: string; map: string; view: ZoomView } | null = null;
  /** v3.2 (U15): map frame width as last drawn, px (0: not yet known). */
  private mapWidthPx = 0;
  private historyTab: 'calendar' | 'coverage' = 'calendar'; // F7: active tab in history zone
  private apiClient: MissionApiClient | null = null;
  /** v2.5.0: components below the card's minimum (version-check.ts). */
  private versionProblems: VersionProblem[] = [];
  /** v3.0 A4: for the card diagnostics. */
  private integrationVersion: string | null = null;
  private diagOpen = false;
  private diagCopied = false;
  private versionCheckStarted = false;
  private prevVacuumState  = '';
  private prevMissionActive = '';   // tracks binary_sensor.*_mission_active across updates
  /** v3.1 (B3): last state of `event.*_mission_completed`. */
  private prevMissionCompleted: string | null = null;
  /** v3.4.1: the last mission's rooms and coverage on the vacuum. */
  private prevCleanedRooms: string | null = null;
  /** v3.1 (B7): a configuration the card cannot show — said in the card,
   *  not thrown (HA would replace the whole card with a red box). */
  private configError: string | null = null;
  /** v3.1 (B1): a render is queued for the next microtask. */
  private updateQueued = false;

  // Tap-outside close
  private readonly handleOutsideClick = (e: Event): void => {
    const path = e.composedPath();
    if (!path.includes(this)) {
      let changed = false;
      if (this.openPopover !== null) { this.openPopover = null; changed = true; }
      if (this.openMaintPopover !== null) { this.openMaintPopover = null; changed = true; }
      if (this.openDay !== null)     { this.openDay = null; this.dayMissions = null; this.openDaySummary = null; this.openExplain = null; this.openReplay = null; this.openMissionMap = null; changed = true; }
      if (changed) this.requestUpdate();
    }
  };

  /** v3.0 A5: card width ≥ WIDE_PX — map column beside the content. */
  private wide = false;
  private resizeObserver: ResizeObserver | null = null;
  /** v3.3: a theme applied to the page (or switched to dark) changes the
   *  variables the look and the readable colours are worked out from. */
  private themeObserver: MutationObserver | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    // v3.1 (B1): the stylesheet once per card through adoptedStyleSheets —
    // up to 3.0.3 the whole CSS (790 lines) was part of every innerHTML
    // write. Old browsers without constructable sheets get a <style>.
    let adopted = false;
    try {
      if (typeof CSSStyleSheet !== 'undefined' && 'adoptedStyleSheets' in this.root) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(STYLES);
        this.root.adoptedStyleSheets = [sheet];
        adopted = true;
      }
    } catch { adopted = false; }
    if (!adopted) {
      const style = document.createElement('style');
      style.textContent = STYLES;
      this.root.appendChild(style);
    }
    this.mount = document.createElement('div');
    this.mount.className = 'rpc-mount';
    this.root.appendChild(this.mount);
  }

  connectedCallback() {
    document.addEventListener('click', this.handleOutsideClick);
    // B3 (v2.1.0): delegated listeners on the persistent ShadowRoot.
    this.root.addEventListener('click', this.handleDelegatedClick);
    this.root.addEventListener('change', this.handleDelegatedChange);
    this.root.addEventListener('input', this.handlePlanNameInput);
    this.root.addEventListener('keydown', this.handleDelegatedKeydown);
    // v3.0 A5: two columns on a wide card. Observed, not a media query —
    // the card's own width counts (a sections dashboard column, a panel
    // view), not the window's.
    if (typeof ResizeObserver !== 'undefined' && !this.resizeObserver) {
      this.resizeObserver = new ResizeObserver(entries => {
        const w = entries[0]?.contentRect?.width ?? 0;
        const wide = isWideCard(w, this.wide);
        if (wide !== this.wide) {
          this.wide = wide;
          this.requestUpdate();
        } else if (this.mapWidthPx > 0) {
          // The map follows the card's width: measure it again after a render.
          this.requestUpdate();
        }
      });
      this.resizeObserver.observe(this);
    }
    // v3.3: Home Assistant applies a theme as inline variables on <html>;
    // Bubble Card watches the same. Theme switch, dark mode, a view's theme
    // set after the first render — the card's look is worked out again.
    if (typeof MutationObserver !== 'undefined' && !this.themeObserver) {
      this.themeObserver = new MutationObserver(() => this.requestUpdate());
      this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    // Back on the page (view switch): subscriptions again, a fresh render.
    if (this._hass && this.config) {
      this.maybeSubscribeMissionEvents();
      this.requestUpdate();
    }
  }

  disconnectedCallback() {
    document.removeEventListener('click', this.handleOutsideClick);
    this.root.removeEventListener('click', this.handleDelegatedClick);
    this.root.removeEventListener('change', this.handleDelegatedChange);
    this.root.removeEventListener('input', this.handlePlanNameInput);
    this.root.removeEventListener('keydown', this.handleDelegatedKeydown);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    for (const off of this.zoomFrames.values()) off();
    this.zoomFrames.clear();
    this.keepZoom();
    this.subs.clear();
    this.clearAllTimers();
    if (this.entriesTimer !== null) { clearTimeout(this.entriesTimer); this.entriesTimer = null; }
    this.householdEntriesFor = '';      // looked up anew when the card is back
  }

  /** B7 (v2.1.0): single source of truth for timer cleanup, called on
   *  disconnect and robot switch. v3.1: service-call timers belong to
   *  `ops`, which forgets its operations here too. */
  private clearAllTimers(): void {
    if (this.maintArmTimer !== null) { clearTimeout(this.maintArmTimer); this.maintArmTimer = null; }
    this.maintArmed = null;
    this.maintLaterOpen = null;
    this.disarmSkip();
    if (this.runTimer !== null) { clearTimeout(this.runTimer); this.runTimer = null; }
    [this.alertCollapseTimer, this.confirmTimer].forEach(t => { if (t !== null) clearTimeout(t); });
    this.alertCollapseTimer = this.confirmTimer = null;
    this.confirmPending = null;
    // v3.4 b3: the plan editor's Delete arming and the timed note.
    this.disarmPlanDelete();
    if (this.planNoteTimer !== null) { clearTimeout(this.planNoteTimer); this.planNoteTimer = null; }
    // v3.0.3 (C3): a running "Locate" pulse or start ends with the robot or
    // view it was for.
    this.ops.clear();
  }

  setConfig(config: CardConfig) {
    // Support both single-entity and multi-entity config
    const entityList = config?.entities && config.entities.length > 0
      ? config.entities
      : [config?.entity];
    // v3.1 (B7): a missing robot is said in the card (and the editor's
    // preview), not thrown — a throw replaces the card with HA's red box
    // and loses the editor preview while the user is still typing.
    this.configError = entityList[0] ? null : 'card.configNoRobot';
    if (this.configError) {
      this.config = config ?? ({ type: 'custom:roomba-plus-card' } as unknown as CardConfig);
      this.requestUpdate();
      return;
    }

    // On first call or when active robot no longer in entity list, pick first
    const prevActive  = this.activeRobot;
    const nextDefault = entityList.includes(prevActive) ? prevActive : entityList[0]!;
    const entityChanged = nextDefault !== prevActive;

    // v3.0.1 (#31): a changed default_tab (card editor preview) applies at
    // once instead of only after a page reload.
    if (this.config && this.config.default_tab !== config.default_tab) this.activeTab = null;
    this.config    = config;
    this.activeRobot = nextDefault;
    this.robotName   = nextDefault.replace('vacuum.', '');

    if (entityChanged) {
      this.resetRobotState();
    }
    if (entityList.length < 2) this.viewMode = 'robot';
    // v3.0: a config edit with hass already set renders right away.
    this.requestUpdate();
  }

  set hass(hass: HomeAssistant) {
    if (!this.config || this.configError) { this._hass = hass; this.requestUpdate(); return; }
    this.restoreView(hass);
    // Compute relevance BEFORE updating reference so we can diff old vs new
    // v2.5.0: some ids are resolved from what exists (entity-ids.ts), so the
    // watch list is taken from BOTH snapshots — an entity that just appeared
    // (or vanished) counts as a change.
    const everyRobot = this.viewMode === 'household' ? this.entityList() : [];
    const relevant = Array.from(new Set([
      // v3.5 (V6): the household view shows every robot live.
      ...everyRobot.flatMap(id => relevantEntityIds(hass, id.replace('vacuum.', ''), id)),
      ...relevantEntityIds(this._hass, this.robotName, this.activeRobot, this.config.robot_selector_helper, this.config.presence_entities ?? []),
      ...relevantEntityIds(hass, this.robotName, this.activeRobot, this.config.robot_selector_helper, this.config.presence_entities ?? []),
    ]));
    // v3.0: last_updated too — it moves on an attribute-only change.
    // v3.1 (B7): a language switch and a changed entity registry (an entity
    // renamed or enabled) re-render as well.
    const prev = this._hass;
    const changed = !prev || anyEntityChanged(prev, hass, relevant)
      || prev.language !== hass.language || prev.entities !== hass.entities
      // v3.3: a theme or dark-mode switch re-renders (look, readable colours).
      || prev.themes !== hass.themes || prev.selectedTheme !== hass.selectedTheme;

    // Always update the hass reference — mission detection and apiClient need current data
    this._hass = hass;

    this.detectMissionEnd(hass);
    this.detectLateReport(hass);
    if (this.runs.size) this.advanceRuns();

    // Initial history load
    if (this.apiClient === null) {
      if (this.config.show_history !== false) {
        this.apiClient = new MissionApiClient(hass, this.config, this.activeRobot);
        this.loadHistory();
      }
    } else {
      this.apiClient.updateHass(hass);
    }

    this.maybeSubscribeMissionEvents();

    // v2.5.0: minimum versions (HA 2025.5, integration 4.2) — once per card.
    this.maybeCheckVersions();

    if (changed) this.requestUpdate();
  }

  /**
   * History reload at a mission's end. v3.1 (B3): first choice is the
   * integration's `event.*_mission_completed` (4.2.19): an ordinary state
   * every user can see change. The bus event `roomba_plus_mission_completed`
   * reaches admins only — Home Assistant lets other users subscribe to its
   * own event types alone — so up to 3.0.3 a card opened by a non-admin
   * never heard a mission end. Older integrations: the `mission_active`
   * on→off edge, else cleaning→docked.
   */
  private detectMissionEnd(hass: HomeAssistant): void {
    const completed = robot(hass, this.robotName).st('event', 'mission_completed');
    if (completed) {
      const now = completed.state;
      if (this.prevMissionCompleted !== null && now !== this.prevMissionCompleted && now !== 'unavailable' && now !== 'unknown') {
        this.loadHistory();
      }
      this.prevMissionCompleted = now;
      return;
    }
    const missionActiveId    = (robot(hass, this.robotName).id('binary_sensor', 'mission_active') ?? '');
    const missionActiveState = hass.states[missionActiveId]?.state ?? '';
    if (missionActiveState) {
      if (this.prevMissionActive === 'on' && missionActiveState === 'off') this.loadHistory();
      this.prevMissionActive = missionActiveState;
    } else {
      const vacState = hass.states[this.activeRobot]?.state ?? '';
      if (this.prevVacuumState === 'cleaning' && vacState === 'docked') this.loadHistory();
      this.prevVacuumState = vacState;
    }
  }

  /**
   * v3.4.1: iRobot's cloud files which rooms a mission cleaned, and how much
   * of each, minutes after its end — after the reload above. The vacuum's
   * attributes change when Roomba+ has it, so the history loads again then.
   * Not `roomba_plus_mission_reported` (Roomba+ 4.9): a bus event reaches
   * admins only.
   *
   * During a mission and while Home Assistant starts the attributes are
   * missing: that says nothing, so the last value stays. An empty report is
   * remembered but loads nothing, so the same rooms again after it count as
   * new.
   */
  private detectLateReport(hass: HomeAssistant): void {
    const attrs = hass.states[this.activeRobot]?.attributes;
    if (!attrs || !('last_cleaned_rooms' in attrs)) return;
    const rooms = attrs.last_cleaned_rooms;
    const now = JSON.stringify([rooms ?? null, attrs.room_coverage ?? null]);
    const changed = this.prevCleanedRooms !== null && now !== this.prevCleanedRooms;
    this.prevCleanedRooms = now;
    if (changed && Array.isArray(rooms) && rooms.length > 0) this.loadHistory();
  }

  /** v3.1 (B1): render once in the next microtask, however many state
   *  changes asked for it in this one. */
  requestUpdate(): void {
    if (this.updateQueued) return;
    this.updateQueued = true;
    queueMicrotask(() => {
      this.updateQueued = false;
      this.render();
    });
  }

  /** F3: Resolved list of robot entity IDs (entities[] takes precedence over entity). */
  private entityList(): string[] {
    return this.config.entities && this.config.entities.length > 0
      ? this.config.entities
      : [this.config.entity];
  }

  /** F3: Reset all per-robot state — called when switching active robot. */
  private resetRobotState(): void {
    this.apiClient         = null;
    this.history.reset();
    this.draft             = emptyDraft();
    this.closeDialog(false);
    this.plan              = null;
    this.planKey           = '';
    this.schedulePlans     = null;
    this.schedulePlansLoading = false;
    this.schedulePlansError = false;
    this.schedulePlansSig  = '';
    this.planDraft         = null;
    this.quietDraft        = null;
    this.disarmPlanDelete();
    this.setPlanNote(null);
    this.openPopover       = null;
    this.legendShown       = false;
    this.healthDetailsExpanded = false;
    this.openMaintPopover  = null;
    this.activeTab          = null;   // re-pick default for the new robot's capability tier
    this.openDay           = null;
    this.dayMissions       = null;
    this.openDaySummary    = null;
    this.openExplain       = null;
    this.openReplay        = null;
    this.openMissionMap    = null;
    this.settingsPanelOpen = false;
    this.lifetimeExpanded  = false;
    this.historyTab        = 'calendar';      // F7: reset to default tab
    this.prevVacuumState   = '';
    this.prevMissionActive = '';
    this.prevMissionCompleted = null;
    this.prevCleanedRooms = null;
    this.alertsVisible     = false;
    this.lastAlert         = null;
    // v3.0.3 (C5) / v3.1: errors and running calls belong to the robot they
    // were for; `ops.clear()` (in clearAllTimers) drops them.
    this.clearAllTimers();
  }

  /**
   * v3.5 (G1): open with the view last chosen in this browser. With a
   * `robot_selector_helper` the helper says which robot — other cards on the
   * dashboard follow it, and this one agrees with them.
   */
  private restoreView(hass: HomeAssistant): void {
    if (this.viewRestored) return;
    this.viewRestored = true;
    const list = this.entityList();
    if (list.length < 2) return;
    const kept = rememberedView(list);
    const helper = this.config.robot_selector_helper;
    const said = helper ? hass.states[helper]?.state : undefined;
    const robotId = said && list.includes(said) ? said : kept !== HOUSEHOLD_VIEW ? kept : null;
    if (kept === HOUSEHOLD_VIEW && !robotId) this.viewMode = 'household';
    if (robotId && robotId !== this.activeRobot) {
      this.activeRobot = robotId;
      this.robotName = robotId.replace('vacuum.', '');
    }
  }

  /** v3.5: the user picked a robot or the household view. */
  private chooseView(view: string): void {
    rememberView(this.entityList(), view);
    if (view === HOUSEHOLD_VIEW) {
      this.viewMode = 'household';
    } else {
      this.viewMode = 'robot';
      void this.switchRobot(view);
    }
    this.requestUpdate();
  }

  /** v3.5 (V6): which row of the household summary is which robot. */
  private maybeLoadHouseholdEntries(): void {
    const key = this.entityList().join(',');
    if (this.householdEntriesFor === key) return;
    this.householdEntriesFor = key;
    this.householdEntries = new Map();
    this.householdEntriesKnown = false;
    void this.lookUpEntries(key, 3);
  }

  /** A lookup that failed is tried again, twice; until then that robot's sums
   *  stand under its own name below. What is known stays. */
  private async lookUpEntries(key: string, tries: number): Promise<void> {
    const missing = this.entityList().filter(id => !this.householdEntries.has(id));
    const found = await Promise.allSettled(missing.map(id => new MissionApiClient(this._hass, this.config, id).getEntryId()));
    if (this.householdEntriesFor !== key) return;
    found.forEach((f, i) => { if (f.status === 'fulfilled' && f.value) this.householdEntries.set(missing[i], f.value); });
    this.householdEntriesKnown = true;
    this.requestUpdate();
    if (tries > 1 && this.householdEntries.size < this.entityList().length) {
      this.entriesTimer = setTimeout(() => void this.lookUpEntries(key, tries - 1), 30000);
    }
  }

  /** v3.5 (I37): Roomba+ before 4.9.1b6 — not while its version is unknown. */
  private primeSkipByCommand(): boolean {
    return compareVersions(this.integrationVersion, PRIME_SKIP_BUTTON_FROM) === -1;
  }

  /** v3.5: hold the button of what was just sent, unless it was refused. */
  private holdSent(op: 'skip' | 'retry', robotId: string, ms: number): void {
    if (this.ops.error()?.key === `${op}-room` || this.ops.error()?.key === `${op}-rooms`) return;
    this.sentUntil.set(`${op}:${robotId}`, Date.now() + ms);
    this.requestUpdate();
    setTimeout(() => this.requestUpdate(), ms + 50);
  }
  private justSent(op: 'skip' | 'retry'): boolean { return Date.now() < (this.sentUntil.get(`${op}:${this.activeRobot}`) ?? 0); }

  private withQuietSent(set: PlanSet | null): PlanSet | null {
    const q = this.quietSent;
    if (!set || !q || q.robot !== this.activeRobot) return set;
    if (Date.now() > q.until || JSON.stringify(set.quietHours) !== q.before) { this.quietSent = null; return set; }
    return { ...set, quietHours: [{ ...set.quietHours[0], start: q.start, end: q.end, enabled: true }] };
  }

  private disarmSkip(): void {
    if (this.skipArmTimer !== null) { clearTimeout(this.skipArmTimer); this.skipArmTimer = null; }
    this.skipArmed = null;
  }

  /** F3: Switch active robot, reset state, trigger history reload, write helper. */
  private async switchRobot(entityId: string): Promise<void> {
    if (entityId === this.activeRobot) return;
    this.activeRobot = entityId;
    this.robotName   = entityId.replace('vacuum.', '');
    this.resetRobotState();
    if (this.config.show_history !== false && this._hass) {
      this.apiClient = new MissionApiClient(this._hass, this.config, entityId);
      this.loadHistory();
    }
    this.requestUpdate();

    // F3b: write robot_selector_helper so conditional xiaomi cards can follow
    const helper = this.config.robot_selector_helper;
    if (helper && this._hass.states[helper]) {
      const domain  = helper.split('.')[0];
      const service = domain === 'input_select' ? 'select_option' : 'set_value';
      const data    = domain === 'input_select'
        ? { entity_id: helper, option: entityId }
        : { entity_id: helper, value: entityId };
      try {
        await callService(this._hass, domain, service, data);
      } catch (err) {
        // Non-fatal — helper write failure must never break robot switching.
        console.warn('roomba-plus-card: robot_selector_helper write failed', err);
      }
    }
  }

  /** v2.5.0: compare HA and integration with the card's minimums once; a
   *  notice appears at the top of the card only when something is below. */
  private maybeCheckVersions(): void {
    if (this.versionCheckStarted || !this._hass || typeof this._hass.callWS !== 'function') return;
    this.versionCheckStarted = true;
    const haVersion = this._hass.config?.version;
    fetchIntegrationVersion(this._hass).then(integrationVersion => {
      this.integrationVersion = integrationVersion;
      const problems = checkMinimums(haVersion, integrationVersion);
      if (problems.length > 0) this.versionProblems = problems;
      // v3.3: what depends on the version (mixed Prime runs, Later for a
      // check) shows now, not only at the next state change.
      this.requestUpdate();
    }).catch(() => { /* no version, no notice */ });
  }

  /**
   * v2.1.0 A5 — the bus event `roomba_plus_mission_completed`, for
   * integrations without `event.*_mission_completed` (< 4.2.19). Admins
   * only (see detectMissionEnd). Filtered by this robot's config entry.
   */
  private maybeSubscribeMissionEvents(): void {
    const conn = this._hass?.connection;
    if (!conn || !this.apiClient || !this.isConnected) return;
    if (robot(this._hass, this.robotName).st('event', 'mission_completed')) return;
    this.subs.add('mission_completed', () => conn.subscribeMessage<{ data?: { entry_id?: string } }>(
      (msg) => { void this.onMissionCompletedEvent(msg?.data?.entry_id); },
      { type: 'subscribe_events', event_type: 'roomba_plus_mission_completed' },
    ));
  }

  /** Handle a roomba_plus_mission_completed event; reload only when it belongs
   *  to the robot this card is currently showing. */
  private async onMissionCompletedEvent(entryId?: string): Promise<void> {
    if (!this.apiClient) return;
    let myEntryId: string | null = null;
    try {
      myEntryId = await this.apiClient.getEntryId();
    } catch {
      myEntryId = null;
    }
    if (shouldReloadForEvent(myEntryId, entryId)) this.loadHistory();
  }

  /** v3.4: what the plans were loaded against — the schedule calendar, the
   *  plan switches and the hold. A change (a plan switched, the app edited
   *  the schedule) loads them again. */
  private plansSignature(): string {
    const hass = this._hass;
    const r = robot(hass, this.robotName);
    const ids = [r.id('calendar', 'schedule'), r.id('switch', 'schedule_hold'), r.id('binary_sensor', 'prime_quiet_hours'),
      ...planSwitchIds(hass, this.robotName)]
      .filter((id): id is string => !!id);
    return ids.map(id => `${id}=${hass.states[id]?.state}@${hass.states[id]?.last_updated}`).join('|');
  }

  /** v3.4: load the plans while the Plan tab shows, once per change. */
  private maybeLoadPlans(): void {
    if (!this._hass || this.schedulePlansLoading) return;
    const sig = this.plansSignature();
    if (sig === this.schedulePlansSig && (this.schedulePlans || this.schedulePlansError)) return;
    this.schedulePlansSig = sig;
    void this.loadPlans();
  }

  /** v3.4: the integration's `/schedules` (Roomba+ 4.9, I27); before
   *  that, the schedule calendar's coming week and the plan switches. */
  private async loadPlans(): Promise<void> {
    const hass = this._hass;
    const n = this.robotName;
    const robotAtStart = this.activeRobot;
    const client = this.apiClient ?? new MissionApiClient(hass, this.config, this.activeRobot);
    const seq = ++this.schedulePlansSeq;
    this.schedulePlansLoading = true;
    this.schedulePlansError = false;
    this.requestUpdate();
    let set: PlanSet | null = null;
    let failed = false;
    try {
      const json = await client.fetchSchedules();
      if (json !== undefined) set = parseSchedules(json);
      if (!set) {
        const cal = robot(hass, n).id('calendar', 'schedule');
        const { start, end } = comingWeek();
        const events = cal ? await client.fetchCalendarEvents(cal, start, end) : [];
        set = plansFromCalendar(events as CalendarEventLite[], hass, n, hass.config?.time_zone);
      }
    } catch {
      failed = true;
    }
    // Another robot, or a newer load started meanwhile (review 2 #12).
    if (this.activeRobot !== robotAtStart || seq !== this.schedulePlansSeq) return;
    this.schedulePlansLoading = false;
    if (failed) this.schedulePlansError = true;
    else {
      this.schedulePlans = this.withQuietSent(set);
      // b3: a plan open in the editor that is gone (changed in the app,
      // deleted) closes; its draft would change something that is not there.
      const open = this.planDraft;
      // Not while a write runs (review 2 #3): a Classic robot's report
      // between two calls changes the rows; the write closes it itself.
      const writing = this.ops.pending('plan:save') || this.ops.pending('plan:delete');
      if (open && !writing && open.key !== 'new' && !(set && canEditPlans(set) && planRows(set).some(r => rowKey(r) === open.key))) {
        this.planDraft = null;
        this.disarmPlanDelete();
        // A refusal shown in that editor goes to the line above the plans
        // (review b3 #5: a create went through, a delete did not).
        const err = this.ops.error();
        if (err?.key.startsWith('plan:')) {
          this.setPlanNote({ kind: 'error', message: err.message });
          this.ops.dismissError();
        }
      }
    }
    this.requestUpdate();
  }

  /** v3.4 b3: read the plans again, now (after a write: ids change). */
  private reloadPlans(): Promise<void> {
    this.schedulePlansSig = this.plansSignature();
    return this.loadPlans();
  }

  /** The line after a write. "Saved." and "Deleted." go after 10 s; what
   *  needs reading — stored otherwise, not confirmed, a refusal — stays
   *  until the next change. */
  private setPlanNote(note: PlanNote | null): void {
    if (this.planNoteTimer !== null) { clearTimeout(this.planNoteTimer); this.planNoteTimer = null; }
    this.planNote = note;
    if (note && (note.kind === 'saved' || note.kind === 'deleted')) {
      this.planNoteTimer = setTimeout(() => {
        this.planNoteTimer = null;
        if (this.planNote !== note) return;
        // Focus on the line that goes moves on, not to the page (review 2 #4).
        const hadFocus = this.root.activeElement?.classList?.contains('rpc-plan-result');
        this.planNote = null;
        this.requestUpdate();
        if (hadFocus) queueMicrotask(() => this.root.querySelector<HTMLElement>('[data-plan-new], [data-plan-edit], .rpc-plan .rpc-btn')?.focus());
      }, 10000);
    }
  }

  /** A refusal for an editor that is no longer open (the plans were read
   *  again while the write ran, review 2 #3): to the line above the plans,
   *  so it is not lost — the header leaves plan errors to the Plan tab. */
  private keepPlanError(draft: PlanDraft, done: unknown): void {
    if (done !== undefined || this.planDraft === draft) return;
    const err = this.ops.error();
    if (!err?.key.startsWith('plan:')) return;
    this.setPlanNote({ kind: 'error', message: err.message });
    this.ops.dismissError();
  }

  /** The editor closed with its Save or Delete: focus to the line that
   *  says what happened (it is read out), not lost to the page. */
  private focusPlanResult(): void {
    this.requestUpdate();
    queueMicrotask(() => this.root.querySelector<HTMLElement>('.rpc-plan-result')?.focus());
  }

  /** More than one Prime robot of Roomba+ in Home Assistant (review b3 #3). */
  private severalPrimeRobots(): boolean {
    const hass = this._hass;
    const entities = hass?.entities;
    if (!entities) return false;
    const known = SEVERAL_PRIME.get(entities);
    if (known !== undefined) return known;
    const vacs = Object.values(entities)
      .filter(e => e.entity_id.startsWith('vacuum.') && e.platform === 'roomba_plus')
      .map(e => e.entity_id);
    const several = vacs.filter(id => robotIndex(hass, id).generation === 'prime').length > 1;
    SEVERAL_PRIME.set(entities, several);
    return several;
  }

  private disarmPlanDelete(): void {
    if (this.planDeleteTimer !== null) { clearTimeout(this.planDeleteTimer); this.planDeleteTimer = null; }
    this.planDeleteArmed = false;
  }

  /** v3.4 b3: run schedule actions one after the other, as one operation.
   *  Returns the answer to the last write and that call, or undefined when
   *  one was refused (the reason shows in the editor). */
  private runPlanCalls(key: string, calls: ScheduleCall[]): Promise<{ answer: SaveAnswer | null; call: ScheduleCall | null } | undefined> {
    const hass = this._hass;
    return this.ops.run(key, async () => {
      let answer: SaveAnswer | null = null;
      let call: ScheduleCall | null = null;
      for (const c of calls) {
        const r = await callServiceWithResponse<SaveAnswer>(hass, 'roomba_plus', c.service, c.data);
        if (c.service !== 'delete_schedule') { answer = r; call = c; }
      }
      return { answer, call };
    }, { describeError: e => describeServiceError(hass, e) });
  }

  /** v3.4 b3 (Z4, Z6): save the editor, then read the plans again and say
   *  what the robot stored when it is not what was asked. */
  private async savePlan(): Promise<void> {
    const set = this.schedulePlans;
    const draft = this.planDraft;
    if (!canEditPlans(set) || !draft || !draftReady(draft) || sameDay(set, draft).blocked) return;
    const calls = saveCalls(set, draft, this.activeRobot);
    this.setPlanNote(null);
    if (!calls.length) { this.planDraft = null; this.requestUpdate(); return; }
    const robotAtStart = this.activeRobot;
    const done = await this.runPlanCalls('plan:save', calls);
    if (this.activeRobot !== robotAtStart) return;
    this.keepPlanError(draft, done);
    if (done) {
      const sent = done.call && Array.isArray(done.call.data.days) ? done.call.data.days as Weekday[] : null;
      const cmp = done.call ? compareSaved(set, draft, done.answer, sent) : { kind: 'ok' as const };
      // A new plan where plans have rooms (Prime) cleans what its template
      // cleaned (review b3 #2), and changed rooms are what Roomba+ made of
      // the names (review b4-2 S5): say what it stored.
      const roomsChanged = !draft.was || !sameRooms(draft.was.more.rooms, draft.more.rooms);
      const rooms = roomsChanged && set.limits.rooms && Array.isArray((done.answer as { rooms?: unknown } | null)?.rooms)
        ? ((done.answer as { rooms: unknown[] }).rooms) : null;
      // Names where the integration has them all; else how many (review 2
      // #7: never a room id like "map1/12").
      const lang = resolveLang(this._hass.language);
      const names = (rooms ?? []).map(r => (r as { name?: unknown })?.name).filter((x): x is string => typeof x === 'string' && x.trim() !== '');
      const what = rooms === null ? undefined
        : !rooms.length ? t(lang, 'plan.wholeHome')
        : names.length === rooms.length ? names.join(', ')
        : t(lang, 'plan.roomsCount', { count: rooms.length });
      this.setPlanNote(cmp.kind === 'ok' ? { kind: 'saved', what } : cmp);
      this.planDraft = null;
      this.focusPlanResult();
    }
    // Also after a refusal: of several calls, the first may have gone through.
    void this.reloadPlans();
  }

  private async deletePlan(): Promise<void> {
    const draft = this.planDraft;
    if (!draft || !draft.ids.length) return;
    const robotAtStart = this.activeRobot;
    const done = await this.runPlanCalls('plan:delete', deleteCalls(draft, this.activeRobot));
    if (this.activeRobot !== robotAtStart) return;
    this.keepPlanError(draft, done);
    if (done) {
      this.planDraft = null;
      this.setPlanNote({ kind: 'deleted' });
      this.focusPlanResult();
    }
    await this.reloadPlans();
    if (!done || this.activeRobot !== robotAtStart || this.schedulePlansError) return;
    // delete answers only with the id; the plans read again say whether it
    // is gone. By id, time and days: classic_rooms renumbers ("mon-wed~2"
    // becomes "mon-wed" when its twin goes, review 2 #2). Not after a
    // failed read — the list is the old one.
    const was = draft.was;
    const still = !!was && !!this.schedulePlans?.plans.some(p => draft.ids.includes(p.id)
      && p.time === was.time && p.days.length > 0 && p.days.every(d => was.days.includes(d)));
    if (still && this.planNote?.kind === 'deleted') {
      this.setPlanNote({ kind: 'deleteUnconfirmed' });
      this.requestUpdate();
    }
  }

  /** Load (or reload) the history of the robot shown. */
  loadHistory(): Promise<void> {
    if (!this.apiClient) return Promise.resolve();
    return this.history.load(this.apiClient, {
      days: this.config.history_days ?? 28,
      household: (this.config.entities?.length ?? 0) >= 2,
      timeZone: this._hass?.config?.time_zone,
    });
  }

  render(): void {
    if (!this.config) return;
    const lang = resolveLang(this._hass?.language ?? (typeof navigator !== 'undefined' ? navigator.language : 'en'));
    if (this.configError) {
      litRender(html`<ha-card class="rpc-card"><div class="rpc-config-error" role="alert">${t(lang, 'card.configNoRobot')}</div></ha-card>`, this.mount);
      return;
    }
    if (!this._hass) {
      litRender(html`<ha-card class="rpc-card"><div class="rpc-loading">${t(lang, 'card.loading')}</div></ha-card>`, this.mount);
      return;
    }
    const hs = this.history.state;
    const caps     = detectCapabilities(this._hass, this.robotName, this.config, hs.firstRecord, hs.firstSummary);
    const isMetric = isMetricSystem(this._hass);

    // Today's mission count for the context line (HA's day, not UTC).
    const todayIso = localDateKey(new Date().toISOString(), this._hass.config?.time_zone);
    const todaySummary = hs.missionData?.find(d => d.date === todayIso) ?? null;
    const todayMissionCount = todaySummary?.total ?? null;

    // v2.0: pick the default tab on first render / after a robot switch reset it to null.
    const tabs = availableTabs(this.config, caps, lang, planTabFor(this._hass, this.robotName));
    const tabIds = tabs.map(tb => tb.id);
    if (this.activeTab === null) {
      this.activeTab = defaultTab(this.config, caps, tabIds);
      this.tabCollapsed = startsCollapsed(this.config);
    }
    if (!tabIds.includes(this.activeTab!)) {
      this.activeTab = defaultTab(this.config, caps, tabIds);
    }

    // Alerts live in the Care tab, debounced by 100 ms so they do not flap.
    const freshAlert = renderAlertZone(this._hass, this.config, caps, this.robotName);
    let alertZone = freshAlert;
    if (freshAlert) {
      if (this.alertCollapseTimer !== null) { clearTimeout(this.alertCollapseTimer); this.alertCollapseTimer = null; }
      this.alertsVisible = true;
      this.lastAlert = freshAlert;
    } else if (this.alertsVisible) {
      if (this.alertCollapseTimer === null) {
        this.alertCollapseTimer = setTimeout(() => {
          this.alertsVisible      = false;
          this.alertCollapseTimer = null;
          this.requestUpdate();
        }, 100);
      }
      alertZone = this.lastAlert; // keep showing during debounce window
    }

    // The chip and the Care tab's badge agree: the badge also fires on
    // conditions that are no alert (a low health score, rooms overdue).
    const segs = this.segs();
    // v3.3 (M1): what Care has to do — the integration's due entries and an
    // obstacle review waiting — plus the notes at its top.
    const maintItems = maintenanceItems(this._hass, this.robotName);
    // Only what the tab shows counts: its notes (`show_alerts`) and the rest
    // of it (`show_health`).
    const withNotes = this.config.show_alerts !== false;
    const withCare  = this.config.show_health !== false;
    const todo = withCare ? todoItems(maintItems) : [];
    // Review F3: a full or missing bin and a robot error are one thing to
    // do — the integration lists them as a check too; the note does not
    // count a second time.
    const careNotes = visibleNotes(this._hass, this.config, caps, this.robotName)
      .filter(a => !(a.about === 'bin' && todo.some(i => i.part === 'bin'))
        && !(a.about === 'error' && todo.some(i => i.error !== null))).length;
    const careTodo = withCare ? careAttentionCount(this._hass, this.robotName, maintItems, Date.now(), withNotes) : 0;
    const careBadge = careNotes + careTodo > 0 || (withCare && healthTabHasBadge(this._hass, caps, this.robotName, withNotes));
    const attentionCount = Math.max(careNotes + careTodo, careBadge ? 1 : 0);
    const header = renderHeader({
      hass: this._hass, config: this.config, caps,
      robotName: this.robotName,
      todayMissionCount,
      missionData: hs.missionData,
      canChoose: segs.segments.length > 0 || favoriteList(this._hass, this.robotName).length > 0,
      activeRobot: this.activeRobot,
      ops: this.ops,
      attentionCount,
      sentRun: this.runs.get(this.activeRobot)?.names ?? null,
      skipArmed: this.skipArmed,
      skipByCommand: this.primeSkipByCommand(),
      skipRoomCertain: (compareVersions(this.integrationVersion, SKIP_ROOM_CERTAIN_FROM) ?? -1) >= 0,
      skipLocked: this.justSent('skip'),
    });

    // v3.2: the selection as the map shows it — name → number in the run.
    const mapOrder = new Map<string, number>();
    for (const p of pickedList(this.draft, segs.segments)) if (p.segment && p.n !== null) mapOrder.set(p.segment.name, p.n);

    const badges = {
      health:  careBadge,
      history: withNotes && historyTabHasBadge(this._hass, caps, this.robotName),
    };
    // v3.0 A5: a wide card shows the map in its own column.
    const twoCol   = this.wide && this.viewMode !== 'household' && tabs.some(tb => tb.id === 'map');
    const barTabs  = twoCol ? tabs.filter(tb => tb.id !== 'map') : tabs;
    const panelTab: TabId | null = twoCol && this.activeTab === 'map' ? (barTabs[0]?.id ?? null) : this.activeTab;
    this.shownTab = panelTab;
    const tabBar = renderTabBar(barTabs, this.tabCollapsed ? null : panelTab, badges, lang);

    const err = this.ops.error();
    const tabCtx: TabContentContext = {
      hass: this._hass, config: this.config, caps, robotName: this.robotName, isMetric,
      missionData: hs.missionData, historyLoading: hs.loading,
      historyError: hs.error === null ? null : t(lang, hs.error === 'not_available' ? 'card.historyNotAvailable' : 'card.historyUnavailable'),
      historyCanRetry: hs.error === 'unavailable',
      retryRooms: panelTab === 'history' ? this.retryRooms(lang) : null,
      openDay: this.openDay, dayMissions: this.dayMissions, openDaySummary: this.openDaySummary,
      openExplain: this.openExplain, openReplay: this.openReplay, openMissionMap: this.openMissionMap,
      lifetimeExpanded: this.lifetimeExpanded, historyTab: this.historyTab, hazards: hs.hazards,
      mapOrder, hiddenMapLayers: this.hiddenMapLayers, mapWidthPx: this.mapWidthPx, zoomOf: map => this.zoomOf(map),
      openPopover: this.openPopover,
      resetting: this.resettingKey && this.ops.pending(`reset:${this.resettingKey}`) ? this.resettingKey : null,
      resetError: err && err.key.startsWith('reset:') ? err.key.slice('reset:'.length) : null,
      confirmPending: this.confirmPending,
      legendShown: this.legendShown, healthDetailsExpanded: this.healthDetailsExpanded,
      openMaintPopover: this.openMaintPopover, navDetailsExpanded: this.navDetailsExpanded,
      settingsPanelOpen: this.settingsPanelOpen,
      plan: {
        set: this.schedulePlans, loading: this.schedulePlansLoading, error: this.schedulePlansError,
        robotLabel: String(this._hass.states[this.activeRobot]?.attributes?.friendly_name ?? ''),
        pending: (k: string) => this.ops.pending(k),
        slow: (k: string) => this.ops.slow(k),
        quietDraft: this.quietDraft,
        draft: this.planDraft, deleteArmed: this.planDeleteArmed, note: this.planNote,
        severalPrime: panelTab === 'plan' && this.severalPrimeRobots(),
        ...(panelTab === 'plan' && this.planDraft ? (() => {
          const o = planRoomOptions(this._hass, this.robotName);
          return { planRooms: o.options, mapCount: o.mapCount,
            wetnessLevels: cleanOptionsRole(this._hass, this.robotName).run.wetnessLevels };
        })() : {}),
        writeError: err && err.key.startsWith('plan:') ? err.message : null,
      },
      care: {
        items: maintItems, armed: this.maintArmed, laterOpen: this.maintLaterOpen,
        checkSnooze: (compareVersions(this.integrationVersion, CHECK_SNOOZE_FROM) ?? -1) >= 0,
        pending: (k: string) => this.ops.pending(k),
      },
      diagnostics: panelTab === 'settings' && !this.tabCollapsed
        ? renderDiagnostics(this.diagOpen ? diagnosticsData(this._hass, this.robotName, this.integrationVersion, apiVersionSeen()) : null,
            this.diagOpen, this.diagCopied, lang)
        : nothing,
      alertZone,
    };
    if (panelTab === 'plan' && !this.tabCollapsed) this.maybeLoadPlans();
    const tabPanel = this.tabCollapsed || panelTab === null ? nothing : html`
      <div class="rpc-tab-panel" id=${TAB_PANEL_ID} role="tabpanel" aria-labelledby=${tabButtonId(panelTab)}>
        ${renderTabContent(panelTab, tabCtx)}
      </div>`;
    const mapColumn = twoCol ? renderTabContent('map', { ...tabCtx, mapColumn: true }) : nothing;

    // v3.0.3 (C7): the household summary is built for its view only.
    let body: TemplateResult;
    if (this.viewMode === 'household') {
      this.maybeLoadHouseholdEntries();
      body = html`
        ${this.robotBarShown() ? nothing : html`<button class="rpc-household-back" data-household-back>${icon('mdi:arrow-left', '←')}<span>${t(lang, 'card.back')}</span></button>`}
        ${renderHouseholdZone({ hass: this._hass, config: this.config, data: hs.household, loading: hs.loading, isMetric,
          entries: this.householdEntries, entriesKnown: this.householdEntriesKnown })}`;
    } else {
      const main = html`${header}${tabBar}${tabPanel}`;
      body = twoCol
        ? html`<div class="rpc-two-col"><div class="rpc-col-map">${mapColumn}</div><div class="rpc-col-main">${main}</div></div>`
        : main;
    }

    applyPrimarySurface(this, this.mount);
    // v3.3: Bubble Card's or Mushroom's look, by option or by the theme.
    const look = resolveLook(this.config?.look, typeof getComputedStyle === 'function' ? getComputedStyle(this) : null);
    if (this.getAttribute('data-look') !== look) this.setAttribute('data-look', look);
    const refocus = focusKey(this.root.activeElement);
    litRender(html`
      <ha-card class="rpc-card">
        ${this.renderRobotSelectorBar(lang)}
        ${renderVersionNotice(this.versionProblems, lang)}
        ${body}
      </ha-card>
      ${this.dialogOpen ? html`<dialog class="rpc-clean-dialog" aria-labelledby="rpc-clean-title"
          @close=${() => this.closeDialog(true)}>${renderCleanDialog(this.dialogProps(caps, segs, lang))}</dialog>` : nothing}
    `, this.mount);
    this.syncDialog();
    this.measureMap();
    this.syncZoom();
    // v3.1 (U30): the header and the tab bar keep their elements across
    // renders. The zones still built as strings are replaced when their
    // markup changes; the control that had focus there gets it back.
    if (refocus && !this.root.activeElement) {
      this.root.querySelector<HTMLElement>(refocus)?.focus();
    }
  }

  private robotBarShown(): boolean {
    const n = this.entityList().length;
    return n >= 2 && n <= 4;
  }

  /** F3: Renders the robot selector dropdown bar when entities[] has 2+ entries.
   *  v2.0: also offers a "All robots" option that switches the
   *  whole card into the combined household view (renderRobotSelectorBar
   *  itself stays visible in that mode so the user can switch back). */
  private renderRobotSelectorBar(lang: string): TemplateResult | typeof nothing {
    const list = this.entityList();
    if (list.length < 2) return nothing;
    const name = (id: string) => String(this._hass.states[id]?.attributes?.['friendly_name'] ?? id);
    // v3.5 (V6): up to four robots side by side — one tap instead of two,
    // and every name in sight.
    if (this.robotBarShown()) {
      const pick = (view: string, label: string, on: boolean) => html`<button class="rpc-robot-pick${on ? ' active' : ''}" data-robot-pick=${view} aria-pressed=${on ? 'true' : 'false'}>${label}</button>`;
      return html`
        <div class="rpc-robot-bar" role="group" aria-label=${t(lang, 'card.robotSelectLabel')}>
          ${list.map(id => pick(id, name(id), this.viewMode === 'robot' && id === this.activeRobot))}
          ${pick(HOUSEHOLD_VIEW, t(lang, 'card.allRobots'), this.viewMode === 'household')}
        </div>`;
    }
    // v3.1 (U32): the select has a name.
    return html`
      <div class="rpc-robot-selector">
        <label class="rpc-visually-hidden" for="rpc-robot-select">${t(lang, 'card.robotSelectLabel')}</label>
        <select class="rpc-robot-select" id="rpc-robot-select" data-robot-select>
          <optgroup label=${t(lang, 'card.myRobots')}>
            ${list.map(id => html`<option value=${id} ?selected=${this.viewMode === 'robot' && id === this.activeRobot}>${name(id)}</option>`)}
          </optgroup>
          <optgroup label=${t(lang, 'card.viewLabel')}>
            <option value=${HOUSEHOLD_VIEW} ?selected=${this.viewMode === 'household'}>${t(lang, 'card.allRobots')}</option>
          </optgroup>
        </select>
      </div>`;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // B3 (v2.1.0) — Delegated event handling.
  //
  // Three listeners on this.root (registered once in connectedCallback) replace
  // the former ~22 per-element listener groups that were re-attached on every
  // render. resolveClick()/resolveKeydownTarget() (pure, unit-tested in
  // tests/delegation.test.ts) map a clicked element to an action key; the
  // switch below carries the original handler bodies verbatim.
  //
  // Outside-click closing is handled separately by handleOutsideClick on
  // document, which uses composedPath().includes(this) — it does not depend on
  // propagation being stopped, so the per-handler stopPropagation calls are no
  // longer needed. One stopPropagation at the top guards against nested
  // re-dispatch within the shadow root.
  // ─────────────────────────────────────────────────────────────────────────

  /** A double click is one tap, not a question and its answer. */
  private sameTap(): boolean { return Date.now() - this.armedAt < 500; }
  /** When the clean dialog went, and which opening of it is the present one. */
  private dialogClosedAt = 0;
  private dialogNo = 0;

  private readonly handleDelegatedClick = (e: Event): void => {
    const target = e.target as Element | null;
    const hit = resolveClick(target);
    if (!hit) return;
    e.stopPropagation();
    // The second click of a double click on Start: the dialog is gone, and it
    // would press what lay under it, such as "Start full clean". Not for a
    // key or a screen reader (detail 0).
    const { detail, clientX: x, clientY: y } = e as MouseEvent;
    const t0 = Date.now();
    if (detail > 0 && t0 - this.dialogClosedAt < 500) return;
    // The same for anything else that changed under the pointer: where
    // "Cancel" of a waiting start was, "Start full clean" is now.
    if (detail > 0) {
      const id = focusKey(hit.el) ?? hit.key;
      const last = this.lastClick;
      if (last && t0 - last.t < 500 && last.id !== id && Math.hypot(x - last.x, y - last.y) < 10) return;
      this.lastClick = { t: t0, x, y, id };
    }
    this.dispatchClick(hit.key, hit.el);
  };
  /** The last click that counted: when, where and on which control. */
  private lastClick: { t: number; x: number; y: number; id: string } | null = null;

  /** b4 (review #8): the plan's name as it is typed, so Save knows of it
   *  before the field loses focus. Only the draft — no render needed for
   *  the field itself; Save's state follows. */
  private readonly handlePlanNameInput = (e: Event): void => {
    const input = (e.target as Element | null)?.closest?.('[data-plan-name]') as HTMLInputElement | null;
    if (!input || !this.planDraft) return;
    this.planDraft = { ...this.planDraft, more: { ...this.planDraft.more, name: input.value } };
    this.requestUpdate();
  };

  private readonly handleDelegatedChange = (e: Event): void => {
    // v3.4 b4 (Z5): the plan's name.
    const nameInput = (e.target as Element | null)?.closest('[data-plan-name]') as HTMLInputElement | null;
    if (nameInput) {
      e.stopPropagation();
      if (this.planDraft) {
        this.planDraft = { ...this.planDraft, more: { ...this.planDraft.more, name: nameInput.value } };
        this.requestUpdate();
      }
      return;
    }
    // v3.4 b3: the time in the plan editor.
    const time = (e.target as Element | null)?.closest('[data-plan-time]') as HTMLInputElement | null;
    if (time) {
      e.stopPropagation();
      if (this.planDraft) {
        this.planDraft = { ...this.planDraft, time: time.value.slice(0, 5) };
        this.requestUpdate();
      }
      return;
    }
    // v3.5 (P1): the start or end of the quiet hours.
    const quiet = (e.target as Element | null)?.closest('[data-quiet-time]') as HTMLInputElement | null;
    if (quiet) {
      e.stopPropagation();
      if (this.quietDraft) {
        this.quietDraft = { ...this.quietDraft, [quiet.dataset.quietTime === 'end' ? 'end' : 'start']: quiet.value.slice(0, 5) };
        this.requestUpdate();
      }
      return;
    }
    // v3.2 (U16): a select entity's menu (floor, carpet boost, passes).
    const sel = (e.target as Element | null)?.closest('[data-select-entity]') as HTMLSelectElement | null;
    if (sel) {
      e.stopPropagation();
      const entityId = sel.dataset.selectEntity!;
      const before = sel.dataset.current ?? '';
      const option = sel.value;
      if (option === before) return;
      void this.runService(`select:${entityId}`, 'select', 'select_option', { entity_id: entityId, option }).then(() => {
        // Refused: back to the robot's value (the markup did not change, so
        // a render would not reset it).
        if (this.ops.error()?.key === `select:${entityId}`) sel.value = before;
      });
      return;
    }
    const el = (e.target as Element | null)?.closest('[data-robot-select]') as HTMLSelectElement | null;
    if (!el) return;
    e.stopPropagation();
    this.chooseView(el.value);
  };

  private readonly handleDelegatedKeydown = (e: Event): void => {
    const ke = e as KeyboardEvent;
    // v3.3: Esc closes the clean dialog (natively) — and only the dialog. A
    // Bubble Card pop-up around the card closes on any Escape that reaches
    // window; without this it closed together with the dialog.
    if (ke.key === 'Escape' && this.dialogOpen) e.stopPropagation();
    // v3.4 b3: Esc in the plan editor closes it, like Cancel.
    if (ke.key === 'Escape' && !this.dialogOpen && this.planDraft && (e.target as Element | null)?.closest?.('.rpc-plan-editor')) {
      e.stopPropagation();
      // Not while a write runs (review 2 #6): Cancel is disabled then too.
      if (this.ops.pending('plan:save') || this.ops.pending('plan:delete')) return;
      const cancel = this.root.querySelector('[data-plan-cancel]');
      if (cancel) this.dispatchClick('plan-cancel', cancel);
      return;
    }
    // v3.5: the same for the quiet hours.
    if (ke.key === 'Escape' && !this.dialogOpen && this.quietDraft && (e.target as Element | null)?.closest?.('.rpc-plan-quiet-block')) {
      e.stopPropagation();
      const cancel = this.root.querySelector('[data-quiet-cancel]');
      if (cancel && !this.ops.pending('plan:quiet')) this.dispatchClick('quiet-cancel', cancel);
      return;
    }
    // v3.2 (X2): in the clean dialog's order list, the arrow keys move the
    // focused room one place earlier or later; focus stays on it.
    const chip = (e.target as Element | null)?.closest?.('[data-clean-focus]') as HTMLElement | null;
    if (chip && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ke.key)) {
      e.preventDefault();
      const key = chip.dataset.cleanFocus!;
      const dir = ke.key === 'ArrowLeft' || ke.key === 'ArrowUp' ? -1 : 1;
      this.updateDraft(d => draftMove(setFocus(d, key), dir));
      return;
    }
    // v3.6: the arrow keys move a zoomed map, from one of its rooms or its
    // zoom buttons.
    const at = (e.target as Element | null)?.closest?.('[data-map-frame], [data-zoom-map]') as HTMLElement | null;
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[ke.key];
    // With a modifier they are the browser's (Alt + ←: back).
    if (at && step && !ke.altKey && !ke.ctrlKey && !ke.metaKey) {
      const map = (at.dataset.mapFrame ?? at.dataset.zoomMap)!, view = this.zoomOf(map);
      if (view.z <= 1) return;
      e.preventDefault();
      this.setZoom(map, panBy(view, step[0] * PAN_STEP, step[1] * PAN_STEP), true);
      return;
    }
    // v3.1 (U31): WAI-ARIA tabs — arrows, Home and End move and select.
    const tabEl = (e.target as Element | null)?.closest?.('[role="tab"][data-tab]') as HTMLElement | null;
    if (tabEl && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ke.key)) {
      const ids = [...this.root.querySelectorAll<HTMLElement>('[role="tab"][data-tab]')].map(b => b.dataset.tab as TabId);
      const next = tabKeyTarget(ids, tabEl.dataset.tab as TabId, ke.key);
      if (next) {
        e.preventDefault();
        this.activeTab = next;
        this.tabCollapsed = false;
        this.render();
        this.root.getElementById(tabButtonId(next))?.focus();
      }
      return;
    }
    // v3.1 (U31): calendar days — arrows move a day or a week, Home/End
    // to the first/last day; one day stays in the Tab order.
    const day = (e.target as Element | null)?.closest?.('[role="gridcell"][data-date]') as HTMLElement | null;
    if (day && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(ke.key)) {
      const all = [...this.root.querySelectorAll<HTMLElement>('[role="gridcell"][data-date]')];
      const i = all.indexOf(day);
      const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      const j = ke.key === 'Home' ? 0 : ke.key === 'End' ? all.length - 1 : i + step[ke.key];
      const next = all[j];
      if (next) {
        e.preventDefault();
        day.setAttribute('tabindex', '-1');
        next.setAttribute('tabindex', '0');
        next.focus();
      }
      return;
    }
    if (ke.key !== 'Enter' && ke.key !== ' ') return;
    const hit = resolveKeydownTarget(e.target as Element | null);
    // A key held down is one press. The browser clicks a button again for
    // each repeat of Enter, which answered "Really delete?" by itself.
    if (ke.repeat && (hit || (ke.key === 'Enter' && (e.target as Element | null)?.closest?.('button')))) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    this.dispatchClick(hit.key, hit.el);
  };

  /** Run the action body for a resolved click/keydown target. */
  private dispatchClick(key: ClickActionKey, el: Element): void {
    const ds = (el as HTMLElement).dataset;

    // R2: pure UI-state cases go through the tested reducer; the shell computes
    // the two impure inputs (wear-legend presence, day summary/missions) and
    // applies the returned patch, then renders once.
    if (isPureClickKey(key)) {
      const payload: ClickPayload = {
        tab: ds.tab,
        shownTab: key === 'tab' ? this.shownTab : undefined,
        bar: ds.bar,
        maint: ds.maint,
        historyTab: ds.historyTab as 'calendar' | 'coverage' | undefined,
      };
      if (key === 'heatmap-cell') {
        const date = (el as HTMLElement).getAttribute('data-date')!;
        payload.date = date;
        if (this.openDay !== date) {
          payload.daySummaryForDate = this.history.state.missionData?.find(d => d.date === date) ?? null;
          payload.dayMissionsForDate = this.buildDayMissions(date);
        }
      }
      const patch = clickReducer(key, this as unknown as ClickState, payload);
      Object.assign(this, patch);
      if (key === 'household-back') rememberView(this.entityList(), this.activeRobot);
      this.render();
      // 'bar' legend-shown is decided AFTER render, against the freshly-drawn
      // DOM — the legend element only exists once the popover is open. Matches
      // the original dispatchClick timing (render → then query → then flip).
      if (key === 'bar' && !this.legendShown && this.root.querySelector('[data-wear-legend]')) {
        this.legendShown = true;
      }
      return;
    }

    // Effectful cases — service calls / async — stay imperative.
    switch (key) {
      case 'action':
        this.handleAction(ds.action!);
        return;

      case 'pick-robot':
        this.chooseView((ds.robotPick ?? ds.householdRobot)!);
        // The row that had the focus is gone: on to the robot's own button
        // or the menu, for whoever came by keyboard.
        if (ds.householdRobot) queueMicrotask(() => this.root.querySelector<HTMLElement>('.rpc-robot-pick.active, [data-robot-select]')?.focus());
        return;

      case 'history-retry':
        void this.loadHistory();
        return;

      case 'skip-room': {
        // v3.5 (S1, E3): a skipped room cannot be taken back, so the first
        // tap arms. The room is part of it: the robot may have moved on
        // between the taps, and then the new room is asked about.
        const room = ds.skipRoom!, id = this.activeRobot;
        if (this.justSent('skip')) return;
        if (this.skipArmed !== room) {
          this.disarmSkip();
          this.skipArmed = room;
          this.armedAt = Date.now();
          this.skipArmTimer = setTimeout(() => { this.disarmSkip(); this.requestUpdate(); }, 5000);
          this.requestUpdate();
          return;
        }
        if (this.sameTap()) return;
        this.disarmSkip();
        const R = robot(this._hass, this.robotName);
        // How, the header worked out with the room it shows (`skip.by`).
        const button = R.id('button', 'skip_room');
        const sent = ds.skipBy === 'button'
          ? (button ? this.runService('skip-room', 'button', 'press', { entity_id: button }) : null)
          : this.runService('skip-room', 'vacuum', 'send_command', ds.skipBy === 'name'
            ? { entity_id: id, command: 'skip', params: { room } } : { entity_id: id, command: 'skip' });
        // 20 s: how long the robot may take until it reports the next room.
        void sent?.then(() => this.holdSent('skip', id, 20000));
        return;
      }

      case 'retry-rooms':
        // Held: the robot still says "docked" for some seconds after the
        // start, and a second tap would send the rooms again.
        if (this.justSent('retry')) return;
        { const id = this.activeRobot;
          void this.runService('retry-rooms', 'roomba_plus', 'retry_missed_rooms', { entity_id: id, mission_id: ds.retryRooms! }).then(() => this.holdSent('retry', id, 15000)); }
        return;

      case 'plan-same-day':
        if (!this.planDraft) return;
        this.planDraft = { ...this.planDraft, sameDay: ds.planSameDay === 'replace' ? 'replace' : 'keep' };
        this.requestUpdate();
        return;

      case 'quiet-edit': {
        if (this.ops.error()?.key.startsWith('plan:')) this.ops.dismissError();
        const w = this.schedulePlans?.quietHours[0];
        this.quietDraft = this.quietDraft ? null : { start: w?.start ?? '22:00', end: w?.end ?? '07:00' };
        this.planDraft = null;
        this.disarmPlanDelete();
        this.setPlanNote(null);
        this.requestUpdate();
        if (this.quietDraft) queueMicrotask(() => this.root.querySelector<HTMLElement>('[data-quiet-time="start"]')?.focus());
        return;
      }

      case 'quiet-cancel':
        this.quietDraft = null;
        if (this.ops.error()?.key.startsWith('plan:')) this.ops.dismissError();
        this.requestUpdate();
        queueMicrotask(() => this.root.querySelector<HTMLElement>('[data-quiet-edit]')?.focus());
        return;

      case 'quiet-save':
        void this.saveQuietHours();
        return;

      case 'attention':
        // v3.1 (U1, U21): the header's "⚠ n" opens the Care tab; v3.3 (M1):
        // at its "To do".
        this.viewMode = 'robot';
        this.activeTab = 'health';
        this.tabCollapsed = false;
        this.requestUpdate();
        // The render is queued first; this runs after it.
        queueMicrotask(() => this.root.getElementById?.('rpc-care-todo')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
        return;

      case 'maint-done': {
        // v3.3 (D2): the first tap arms, the second sends — maintenance_done
        // resets counters (on Prime in the iRobot cloud too) and cannot be
        // undone.
        const id = ds.maintDone!;
        const act = ds.maintAction === 'replace' ? 'replace' : 'clean';
        if (this.maintArmed === id && this.sameTap()) return;
        if (this.maintArmTimer !== null) { clearTimeout(this.maintArmTimer); this.maintArmTimer = null; }
        if (this.maintArmed !== id) {
          this.armedAt = Date.now();
          this.maintArmed = id;
          this.maintArmTimer = setTimeout(() => { this.maintArmed = null; this.maintArmTimer = null; this.requestUpdate(); }, 5000);
          this.requestUpdate();
          return;
        }
        this.maintArmed = null;
        void this.runService(doneKey(id), 'roomba_plus', 'maintenance_done', { entity_id: this.activeRobot, item: id, action: act });
        return;
      }

      case 'maint-later': {
        // v3.3 (D3, review F10): "Later" opens 1 day / 1 week; a second tap closes.
        const id = ds.maintLater!;
        this.maintLaterOpen = this.maintLaterOpen === id ? null : id;
        this.requestUpdate();
        return;
      }

      case 'maint-snooze': {
        const item = ds.maintSnooze!;
        const days = parseInt(ds.days ?? '', 10);
        this.maintLaterOpen = null;
        this.requestUpdate();
        if (days > 0) void this.runService(snoozeKey(item), 'roomba_plus', 'maintenance_snooze', { entity_id: this.activeRobot, item, days });
        return;
      }

      case 'room':
      case 'room-overlay': {
        // v3.2 (R1, X2): a room tapped on the map joins the run with its
        // number, the same selection the dialog shows.
        const name = ds.room ?? ds.roomPoly ?? ds.roomLabel;
        const seg = name ? segmentsRole(this._hass, this.robotName).segments.find(sg => sg.name === name) : undefined;
        if (seg) this.updateDraft(d => draftToggle(d, seg.key, this.segs().segments, this.segs().zonesWithRooms));
        return;
      }

      case 'clean-open':
        this.openDialog((ds.cleanOpen as DialogTab | undefined) || 'rooms', el);
        return;

      case 'clean-close':
        this.closeDialog(true);
        return;

      case 'clean-seg':
        this.updateDraft(d => draftToggle(d, ds.cleanSeg!, this.segs().segments, this.segs().zonesWithRooms));
        return;

      case 'clean-tab':
        this.updateDraft(d => setTab(d, ds.cleanTab as DialogTab));
        return;

      case 'clean-switch':
        this.updateDraft(d => ds.cleanSwitch === 'yes' ? confirmSwitch(d) : cancelSwitch(d));
        return;

      case 'clean-move':
        this.updateDraft(d => draftMove(d, ds.cleanMove === '-1' ? -1 : 1));
        return;

      case 'clean-focus':
        this.updateDraft(d => setFocus(d, ds.cleanFocus!));
        return;

      case 'clean-clear':
        this.updateDraft(d => draftClear(d));
        return;

      case 'clean-opt': {
        const k = ds.cleanOpt as keyof RunOptions;
        const v = ds.cleanVal || null;
        this.updateDraft(d => setOption(d, k, ((k === 'twoPass' || k === 'smartScrub' || k === 'waitBattery') ? (v ? true : null) : v) as never));
        return;
      }

      case 'clean-take': {
        const overdue = this.overdueRooms();
        this.updateDraft(d => fromNames(d, overdue, this.segs().segments));
        return;
      }

      case 'clean-start':
        void this.runCleanRun();
        return;

      case 'reset': {
        const key     = ds.reset!;
        const service = ds.service!;
        // v3.0.3 (C18): starting a whole-home clean from the Care tab takes
        // two taps. The first only arms it for 5 s.
        if (key === 'auto-clean-dirty' && this.confirmPending !== key) {
          this.confirmPending = key;
          this.armedAt = Date.now();
          if (this.confirmTimer !== null) clearTimeout(this.confirmTimer);
          this.confirmTimer = setTimeout(() => {
            this.confirmPending = null; this.confirmTimer = null; this.requestUpdate();
          }, 5000);
          this.requestUpdate();
          return;
        }
        if (key === 'auto-clean-dirty' && this.sameTap()) return;
        if (this.confirmTimer !== null) { clearTimeout(this.confirmTimer); this.confirmTimer = null; }
        this.confirmPending = null;
        this.resettingKey = key;
        const entity = this.activeRobot, dialogNo = this.dialogNo;
        void this.ops.run(`reset:${key}`, () => callService(this._hass, 'roomba_plus', service, { entity_id: entity }), {
          describeError: e => describeServiceError(this._hass, e),
        }).then(() => {
          // Only the popover this reset lives in closes (bug-hunt round 1);
          // `ops` keeps it open on failure, with the reason.
          const ok = this.ops.error()?.key !== `reset:${key}`;
          if (this.openPopover === key && ok) { this.openPopover = null; this.requestUpdate(); }
          // v3.2: a suggestion started from the clean dialog closes it.
          if (service === 'clean_overdue_rooms' || service === 'auto_clean_dirty_rooms') this.closeDialogIfOk(`reset:${key}`, dialogNo);
        });
        return;
      }

      case 'hold-action': {
        // v3.4: the Plan tab's schedule switch. A pause the presence
        // automation set is explained there and not switchable.
        const switchId = (robot(this._hass, this.robotName).id('switch', 'schedule_hold') ?? '');
        const isOn     = this._hass.states[switchId]?.state === 'on';
        this.runService('hold', 'switch', isOn ? 'turn_off' : 'turn_on', { entity_id: switchId });
        return;
      }

      case 'switch-entity': {
        const entityId = ds.switchEntity!;
        const isOn     = this._hass.states[entityId]?.state === 'on';
        this.runService(`switch:${entityId}`, 'switch', isOn ? 'turn_off' : 'turn_on', { entity_id: entityId });
        return;
      }

      case 'fav-id': {
        // v3.0 B4: favourites from the vacuum's `favorites` attribute, both
        // generations, started through the integration's service.
        const dialogNo = this.dialogNo;
        void this.runService('favorite', 'roomba_plus', 'run_favorite', { entity_id: this.activeRobot, favorite_id: ds.favId! })
          .then(() => this.closeDialogIfOk('favorite', dialogNo));
        return;
      }

      case 'diag-toggle':
        this.diagOpen = !this.diagOpen;
        this.diagCopied = false;
        this.requestUpdate();
        // v3.3 (M7): the REST API version comes with any answer; before the
        // first one (History not opened yet) ask for one day of summary.
        if (this.diagOpen && apiVersionSeen() === undefined && this._hass && this.config) {
          // Also with show_history: false, where the card keeps no client.
          const client = this.apiClient ?? new MissionApiClient(this._hass, this.config, this.activeRobot);
          client.fetchSummary(1).catch(() => undefined).finally(() => this.requestUpdate());
        }
        return;

      case 'plan-retry':
        this.schedulePlansSig = '';
        this.schedulePlansError = false;
        this.maybeLoadPlans();
        return;

      // v3.4 b3 (Z4): a row opens its editor (again: closes it); New plan.
      case 'plan-edit':
      case 'plan-new': {
        const k = key === 'plan-new' ? 'new' : ds.planEdit!;
        this.quietDraft = null;
        this.disarmPlanDelete();
        this.setPlanNote(null);
        if (this.ops.error()?.key.startsWith('plan:')) this.ops.dismissError();
        if (this.planDraft?.key === k) {
          this.planDraft = null;
        } else {
          const row = k === 'new' || !this.schedulePlans ? null : planRows(this.schedulePlans).find(r => rowKey(r) === k) ?? null;
          if (k !== 'new' && !row) return;
          this.planDraft = draftFor(row);
        }
        this.requestUpdate();
        // Into the editor, its first field — after the render that makes it
        // (review b3 #4: queued before it, focus stayed or fell to the page).
        if (this.planDraft) queueMicrotask(() => this.root.querySelector<HTMLElement>('[data-plan-time]')?.focus());
        return;
      }

      case 'plan-day': {
        const d = ds.planDay as Weekday;
        if (!this.planDraft || !WEEKDAYS.includes(d)) return;
        const days = this.planDraft.days.includes(d) ? this.planDraft.days.filter(x => x !== d) : [...this.planDraft.days, d];
        this.planDraft = { ...this.planDraft, days: WEEKDAYS.filter(x => days.includes(x)) };
        this.requestUpdate();
        return;
      }

      // b4 (Z5): rooms in tap order, how often, wetness.
      case 'plan-room': {
        const name = ds.planRoom;
        if (!this.planDraft || !name) return;
        // By its id where it has one: two rooms of a plan may share a name.
        const id = ds.planRoomId ?? null;
        const same = (r: { name: string; id: string | null }) => id ? r.id === id : (r.id === null && r.name === name);
        const m = this.planDraft.more;
        const has = m.rooms.some(same);
        // Put back or added with its id: the plan's own, or the list's (I33).
        const rooms = has ? m.rooms.filter(r => !same(r)) : [...m.rooms, { name, id }];
        this.planDraft = { ...this.planDraft, more: { ...m, rooms } };
        this.requestUpdate();
        return;
      }
      case 'plan-freq':
        if (!this.planDraft || !ds.planFreq) return;
        this.planDraft = { ...this.planDraft, more: { ...this.planDraft.more, frequency: ds.planFreq } };
        this.requestUpdate();
        return;
      case 'plan-wet': {
        const v = Number(ds.planWet);
        if (!this.planDraft || !(v >= 1 && v <= 3)) return;
        this.planDraft = { ...this.planDraft, more: { ...this.planDraft.more, padWetness: v } };
        this.requestUpdate();
        return;
      }

      case 'plan-enabled':
        if (!this.planDraft || this.planDraft.enabled === null) return;
        this.planDraft = { ...this.planDraft, enabled: !this.planDraft.enabled };
        this.requestUpdate();
        return;

      case 'plan-cancel': {
        const back = this.planDraft && this.planDraft.key !== 'new' ? `[data-plan-edit="${this.planDraft.key}"]` : '[data-plan-new]';
        this.planDraft = null;
        this.disarmPlanDelete();
        if (this.ops.error()?.key.startsWith('plan:')) this.ops.dismissError();
        this.requestUpdate();
        queueMicrotask(() => this.root.querySelector<HTMLElement>(back)?.focus());
        return;
      }

      case 'plan-save':
        void this.savePlan();
        return;

      case 'plan-delete':
        // D8: the first tap arms, the second deletes.
        if (!this.planDeleteArmed) {
          this.planDeleteArmed = true;
          this.armedAt = Date.now();
          this.planDeleteTimer = setTimeout(() => { this.planDeleteArmed = false; this.planDeleteTimer = null; this.requestUpdate(); }, 5000);
          this.requestUpdate();
          return;
        }
        if (this.sameTap()) return;
        this.disarmPlanDelete();
        void this.deletePlan();
        return;

      case 'diag-copy': {
        // v3.0 A4: Markdown for an issue. Clipboard needs a secure context
        // (https or localhost); without it the text is selected in a dialog
        // so it can be copied by hand.
        const md = diagnosticsMarkdown(diagnosticsData(this._hass, this.robotName, this.integrationVersion, apiVersionSeen()));
        const done = () => { this.diagCopied = true; this.requestUpdate(); };
        const clip = (navigator as Navigator | undefined)?.clipboard;
        if (clip?.writeText) clip.writeText(md).then(done, () => window.prompt('', md));
        else window.prompt('', md);
        return;
      }

      case 'map-layer': {
        // v3.0 C: switch a Map tab layer on/off; v3.2 (X9): kept per robot.
        const layer = ds.mapLayer as MapLayer;
        const hidden = this.hiddenMapLayers;
        if (hidden.has(layer)) hidden.delete(layer);
        else hidden.add(layer);
        setHiddenLayers(this.activeRobot, [...hidden]);
        this.requestUpdate();
        return;
      }

      case 'map-zoom': {
        // v3.6: the buttons go by the middle of the excerpt.
        if (el.getAttribute('aria-disabled') === 'true') return;
        const map = ds.zoomMap!, view = this.zoomOf(map);
        this.setZoom(map, ds.mapZoom === 'reset' ? { ...WHOLE_MAP } : zoomBy(view, ds.mapZoom === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP), true);
        // "Whole map" goes with the zoom: the focus moves on to "+".
        if (ds.mapZoom === 'reset') queueMicrotask(() => this.zoomButton(map)?.focus());
        return;
      }

      case 'press-entity':
        // v3.0: station actions (Prime empty bin / wash pad) — button.press.
        this.runService(`press:${ds.pressEntity}`, 'button', 'press', { entity_id: ds.pressEntity! });
        return;

      case 'fav-entity': {
        // A3 (v2.1.0): favourite routines — stateless button.press.
        const dialogNo = this.dialogNo;
        void this.runService(`press:${ds.favEntity}`, 'button', 'press', { entity_id: ds.favEntity! })
          .then(() => this.closeDialogIfOk(`press:${ds.favEntity}`, dialogNo));
        return;
      }

      // Why?, Route and Map: a second tap closes; an answer that comes after
      // another mission was tapped or the day closed is dropped. The panel
      // opens where it was tapped — the last run and a day can show the same
      // mission.
      case 'replay': {
        const nMssn = parseInt(ds.replay!, 10);
        const at = placeOf(ds.place);
        if (this.openReplay?.nMssn === nMssn && this.openReplay.at === at) { this.openReplay = null; this.requestUpdate(); return; }
        void this.openPanel(() => this.openReplay, p => { this.openReplay = p; }, { nMssn, data: null, at },
          c => c.fetchPath(nMssn).then(data => data === null ? { error: true } : { data }), { error: true });
        return;
      }

      case 'map': {
        // 'absent' (404) is a calm answer ("no coverage map for this
        // mission"), not a failure.
        const recordId = ds.map!;
        const at = placeOf(ds.place);
        if (this.openMissionMap?.recordId === recordId && this.openMissionMap.at === at) { this.openMissionMap = null; this.requestUpdate(); return; }
        void this.openPanel(() => this.openMissionMap, p => { this.openMissionMap = p; }, { recordId, data: null, at },
          c => c.fetchMissionMap(recordId).then(r => r.status === 'ok' ? { data: r.data } : { status: r.status }), { status: 'error' as const });
        return;
      }

      case 'explain': {
        const missionId = ds.explain!;
        const at = placeOf(ds.place);
        if (this.openExplain?.missionId === missionId && this.openExplain.at === at) { this.openExplain = null; this.requestUpdate(); return; }
        void this.openPanel(() => this.openExplain, p => { this.openExplain = p; }, { missionId, data: null, at },
          c => c.fetchExplain(missionId).then(data => data === null ? { error: true } : { data }), { error: true });
        return;
      }
    }
  }

  /** Open a mission's panel: loading at once, then the answer — if that
   *  panel is still the one open. */
  private async openPanel<P extends object>(get: () => P | null, set: (p: P) => void, opened: P,
    load: (c: MissionApiClient) => Promise<Partial<P>>, failed: Partial<P>): Promise<void> {
    set(opened);
    this.requestUpdate();
    const client = this.apiClient;
    const answer = client ? await load(client).catch(() => failed) : failed;
    if (get() !== opened) return;
    set({ ...opened, ...answer });
    this.requestUpdate();
  }

  /** Derive per-mission records for the day detail popover */
  private buildDayMissions(date: string): MissionRecord[] {
    const summary = this.history.state.missionData?.find(d => d.date === date);
    if (!summary || summary.total === 0) return [];
    if (summary.missions && summary.missions.length > 0) return summary.missions;
    return [];
  }

  private async handleAction(action: string): Promise<void> {
    const plan = planAction(action);
    switch (plan.kind) {
      case 'open-clean':
        this.openDialog('rooms', this.root.querySelector('[data-action="open-clean"]'));
        return;
      case 'repeat-last': {
        const dialogNo = this.dialogNo;
        await this.runRepeatLast();
        this.closeDialogIfOk('repeat-last', dialogNo);
        return;
      }
      case 'vacuum':         return this.runVacuumAction(plan.domain, plan.service, plan.action, plan.pulse);
      case 'noop':           return;
    }
  }

  /** v3.1 (B2, B4): one service call as an operation — pending, spinner,
   *  "still waiting", and a refusal in the integration's words. */
  private runService(key: string, domain: string, service: string, data: Record<string, unknown>, holdMs?: number): Promise<unknown> {
    return this.ops.run(key, () => callService(this._hass, domain, service, data), {
      holdMs,
      describeError: e => describeServiceError(this._hass, e),
    });
  }

  // ── v3.2 clean dialog ────────────────────────────────────────────────

  /** What the dialog offers; `show_rooms: false` keeps rooms and zones out
   *  (favourites and suggestions stay). */
  private segs(): ReturnType<typeof segmentsRole> {
    // v3.3 (I19/I20): from integration 4.8 a Prime run mixes rooms and zones.
    const primeMixed = !!this.integrationVersion && (compareVersions(this.integrationVersion, PRIME_MIXED_RUNS_FROM) ?? -1) >= 0;
    const r = segmentsRole(this._hass, this.robotName, undefined, { primeMixed });
    return this.config.show_rooms === false ? { ...r, segments: [] } : r;
  }

  private updateDraft(f: (d: CleanDraft) => CleanDraft): void {
    this.draft = f(this.draft);
    this.schedulePlan();
    this.requestUpdate();
  }

  /** Rooms the integration calls overdue, worst first (`rooms_overdue`). */
  private overdueRooms(): string[] {
    const s = this._hass.states[roomsOverdueId(this._hass, this.robotName) ?? ''];
    const list = s?.attributes?.overdue_rooms;
    return Array.isArray(list) ? list.map(String) : [];
  }

  private openDialog(tab: DialogTab, opener: Element | null): void {
    // Without rooms to choose from, what there is to start comes first.
    if (tab === 'rooms' && this.segs().segments.length === 0
      && favoriteList(this._hass, this.robotName).length > 0) tab = 'favorites';
    this.dialogNo++;
    this.dialogOpener = focusKey(opener);
    this.draft = setTab(this.draft, tab);
    this.dialogOpen = true;
    // The finish time counts from now: ask again, also for the same rooms.
    this.plan = null;
    this.planKey = '';
    this.schedulePlan();
    this.requestUpdate();
  }

  /** Close the dialog; `restoreFocus` puts focus back on what opened it. */
  private closeDialog(restoreFocus: boolean): void {
    if (!this.dialogOpen) return;
    this.dialogOpen = false;
    this.dialogClosedAt = Date.now();
    if (this.planTimer !== null) { clearTimeout(this.planTimer); this.planTimer = null; }
    const el = this.root?.querySelector?.('dialog.rpc-clean-dialog') as HTMLDialogElement | null;
    if (el?.open && typeof el.close === 'function') el.close();
    this.requestUpdate();
    if (restoreFocus && this.dialogOpener) {
      const sel = this.dialogOpener;
      queueMicrotask(() => queueMicrotask(() => this.root.querySelector<HTMLElement>(sel)?.focus()));
    }
  }

  /** After what was started from the dialog — unless that dialog is gone and
   *  another one is open now (a slow answer, perhaps another robot's). */
  private closeDialogIfOk(opKey: string, dialogNo: number): void {
    if (this.dialogOpen && this.dialogNo === dialogNo && this.ops.error()?.key !== opKey) this.closeDialog(true);
  }

  /** v3.2 (U15): the map frame's width decides which labels fit. Measured
   *  after a render; a change of more than a few px draws again (once —
   *  the width does not depend on the labels). */
  private measureMap(): void {
    const w = Math.round((this.root.querySelector('.rpc-map-wrap') as HTMLElement | null)?.clientWidth ?? 0);
    if (w > 0 && Math.abs(w - this.mapWidthPx) > 8) {
      this.mapWidthPx = w;
      this.requestUpdate();
    }
  }

  private zoomButton(map: string): HTMLElement | undefined {
    return [...this.root.querySelectorAll<HTMLElement>('[data-map-zoom="in"]')].find(b => b.dataset.zoomMap === map);
  }

  /** v3.6: show another excerpt of a map. While a gesture runs (`done`
   *  false) only the content moves; then the card draws again, for the
   *  labels that fit now, and keeps the excerpt in this browser. */
  private setZoom(map: string, view: ZoomView, done: boolean): void {
    if (done) view = settle(view);
    this.zoomOf(map);
    this.zoomByRobot.get(this.activeRobot)!.set(map, view);
    for (const frame of this.zoomFrames.keys()) {
      if (frame.dataset.mapFrame === map) frame.querySelector('.rpc-map-content')?.setAttribute('style', zoomStyle(view));
    }
    const { robot: r, map: m } = this.zoomUnkept ?? {};
    if (this.zoomUnkept && (r !== this.activeRobot || m !== map)) this.keepZoom();
    this.zoomUnkept = { robot: this.activeRobot, map, view };
    if (!done) return;
    this.keepZoom();
    this.requestUpdate();
  }

  /** Also when the map goes in the middle of a gesture (another tab, the card
   *  removed). */
  private keepZoom(): void {
    const u = this.zoomUnkept;
    this.zoomUnkept = null;
    if (u) setMapZoom(u.robot, u.map, settle(u.view));
  }

  /** Gestures on the maps drawn now. A frame that shows another map after an
   *  update keeps its listeners: they ask which map it is. */
  private syncZoom(): void {
    // A render that was still due when the card was removed: nothing would
    // take the listeners off again. connectedCallback draws anew.
    if (!this.isConnected) return;
    const frames = new Set(this.root.querySelectorAll<HTMLElement>('[data-map-frame]'));
    for (const [frame, off] of this.zoomFrames) {
      if (!frames.has(frame)) { off(); this.zoomFrames.delete(frame); this.keepZoom(); }
    }
    for (const frame of frames) {
      if (this.zoomFrames.has(frame)) continue;
      this.zoomFrames.set(frame, attachZoom(frame, {
        view: () => this.zoomOf(frame.dataset.mapFrame!),
        set: (v, done) => this.setZoom(frame.dataset.mapFrame!, v, done),
      }));
    }
  }

  /** Open the native dialog modally once it is in the DOM. */
  private syncDialog(): void {
    const el = this.root.querySelector('dialog.rpc-clean-dialog') as HTMLDialogElement | null;
    if (!el || el.open) return;
    try {
      if (typeof el.showModal === 'function') el.showModal();
      else el.setAttribute('open', '');
    } catch { el.setAttribute('open', ''); }
  }

  /** v3.5 (V2): whether the rooms the last run left out can be cleaned now —
   *  only at rest, with the clean dialog's checks before a start. */
  private retryRooms(lang: string): RetryState | null {
    const state = this._hass.states[this.activeRobot]?.state;
    if (state !== 'docked' && state !== 'idle') return null;
    const R = robot(this._hass, this.robotName);
    const readiness = readinessRole(this._hass, this.robotName, R);
    const check = precheck({
      lang, readiness, connectivity: connectivityRole(this._hass, this.robotName, R), draft: emptyDraft(), run: this.runOptions(R),
      notReadyText: readiness.notReady ? formatState(this._hass, readiness.notReady.entityId, readiness.notReady.slug) : null,
    });
    return { ...check, pending: this.ops.anyPending(HEADER_OPS) || this.justSent('retry'), busy: this.ops.busy('retry-rooms') };
  }

  /** v3.5 (P1): send the quiet hours. They are the household's, and Roomba+
   *  reads them back later, so the line above says what was sent. */
  private async saveQuietHours(): Promise<void> {
    const draft = this.quietDraft;
    if (!draft || !quietReady(draft)) return;
    const robotAtStart = this.activeRobot;
    this.setPlanNote(null);
    await this.runService('plan:quiet', 'roomba_plus', 'set_quiet_hours', { entity_id: robotAtStart, start: `${draft.start}:00`, end: `${draft.end}:00` });
    if (this.activeRobot !== robotAtStart || this.ops.error()?.key === 'plan:quiet') return;
    if (this.quietDraft === draft) this.quietDraft = null;
    const before = this.quietSent?.robot === robotAtStart ? this.quietSent.before : JSON.stringify(this.schedulePlans?.quietHours ?? []);
    this.quietSent = { robot: robotAtStart, start: draft.start, end: draft.end, before, until: Date.now() + 20 * 60 * 1000 };
    this.setPlanNote({ kind: 'quiet', start: draft.start, end: draft.end });
    this.focusPlanResult();
    void this.reloadPlans();
  }

  private dialogProps(caps: import('./types.js').RobotCapabilities, segs: ReturnType<typeof segmentsRole>, lang: string) {
    const R = robot(this._hass, this.robotName);
    const repeat = R.st('button', 'repeat_mission');
    const readiness = readinessRole(this._hass, this.robotName, R);
    return {
      lang,
      locale: this._hass.language || 'en',
      timeZone: this._hass.config?.time_zone,
      entityId: this.activeRobot,
      robotLabel: String(this._hass.states[this.activeRobot]?.attributes?.friendly_name ?? this.robotName),
      draft: this.draft,
      segs,
      run: this.runOptions(R),
      readiness,
      connectivity: connectivityRole(this._hass, this.robotName, R),
      favorites: favoriteList(this._hass, this.robotName),
      canRepeat: !!repeat && repeat.state !== 'unavailable',
      overdue: this.overdueRooms(),
      hasSuggestions: caps.hasRoomsOverdue,
      plan: this.plan,
      hideRooms: this.config.show_rooms === false,
      battery: batteryRole(this._hass, this.robotName, R)?.level ?? null,
      docked: this._hass.states[this.activeRobot]?.state === 'docked',
      notReadyText: readiness.notReady ? formatState(this._hass, readiness.notReady.entityId, readiness.notReady.slug) : null,
      ops: this.ops,
      confirmPending: this.confirmPending,
    };
  }

  /**
   * R3: ask `plan_clean` what the selection takes (integration ≥ 4.6.0),
   * 400 ms after the last change; a late answer for an older selection is
   * dropped. Zone runs have no plan.
   */
  private schedulePlan(): void {
    if (this.planTimer !== null) { clearTimeout(this.planTimer); this.planTimer = null; }
    const segs = this.segs();
    const req = draftRequest(this.draft, segs.segments, this.activeRobot, segs.zonesWithRooms);
    const has = !!this._hass?.services?.roomba_plus?.plan_clean;
    if (!this.dialogOpen || !req || req.service !== 'clean_room' || !has) { this.plan = null; this.planKey = ''; return; }
    const key = JSON.stringify(req.names);
    if (key === this.planKey && this.plan && !this.plan.loading) return;
    this.planKey = key;
    this.plan = { loading: true, totalSec: null, end: null, withoutEstimate: [], batteryNeeded: null };
    this.planTimer = setTimeout(() => {
      this.planTimer = null;
      callServiceWithResponse<{ total_sec?: number | null; end?: string | null; rooms_without_estimate?: string[]; battery_needed?: number | null }>(
        this._hass, 'roomba_plus', 'plan_clean', { entity_id: this.activeRobot, room_name: req.names })
        .then(r => {
          if (this.planKey !== key) return;
          this.plan = {
            loading: false,
            totalSec: typeof r?.total_sec === 'number' ? r.total_sec : null,
            end: typeof r?.end === 'string' ? r.end : null,
            withoutEstimate: Array.isArray(r?.rooms_without_estimate) ? r.rooms_without_estimate.map(String) : [],
            batteryNeeded: typeof r?.battery_needed === 'number' ? r.battery_needed : null,
          };
          this.requestUpdate();
        })
        .catch(() => {
          if (this.planKey !== key) return;
          this.plan = null;          // no estimate — the start still works
          this.requestUpdate();
        });
    }, 400);
  }

  /** Start what the dialog holds: `clean_room` (rooms, Classic zones) in the
   *  tapped order, or `clean_zone` (Prime zones). Closes the dialog on
   *  success; a refusal stays in it with the integration's reason. */
  /** The run's options as the robot offers them; suction only where the
   *  select is a pick for the next start (Roomba+ 4.8 on) — before, it is
   *  the robot's stored setting, and a run would change it for good. */
  private runOptions(R?: RobotEntities): CleanOptionsRole['run'] {
    const run = (R ? cleanOptionsRole(this._hass, this.robotName, R) : cleanOptionsRole(this._hass, this.robotName)).run;
    const pick = !!this.integrationVersion && (compareVersions(this.integrationVersion, SUCTION_PICK_FROM) ?? -1) >= 0;
    return pick ? run : { ...run, suction: null };
  }

  private async runCleanRun(): Promise<void> {
    const segs = this.segs();
    // Only what the robot is offered now and fits the run's mode (review b3
    // #11, b4): see forRun.
    const run = this.runOptions();
    const draft = { ...this.draft, options: forRun(this.draft.options, run) };
    // I33: from Roomba+ 4.9.0b5 the suction goes with the start (see request).
    const withStart = !!this.integrationVersion && (compareVersions(this.integrationVersion, SUCTION_WITH_START_FROM) ?? -1) >= 0;
    // I34: only `clean_room` waits for the battery (the dialog offers it there).
    const waitFor = draftRequest(draft, segs.segments, this.activeRobot, segs.zonesWithRooms)?.service === 'clean_room' && waitKept({
      plan: this.plan, battery: batteryRole(this._hass, this.robotName)?.level ?? null,
      readiness: readinessRole(this._hass, this.robotName),
      docked: this._hass.states[this.activeRobot]?.state === 'docked',
    }, !!draft.options.waitBattery);
    const req = draftRequest(draft, segs.segments, this.activeRobot, segs.zonesWithRooms, withStart, waitFor);
    if (!req) return;
    // v3.4 b4 (#67): otherwise the suction is a pick the next start carries.
    const suction = draft.options.suction && run.suction && !('suction_level' in req.data)
      ? { id: run.suction.id, option: draft.options.suction } : null;
    // R4: the state shown when the call goes out — that report predates it.
    const entity = this.activeRobot;
    const before = this._hass.states[entity];
    const startedAt = Date.now();
    const dialogNo = this.dialogNo;
    const ok = await this.ops.run(CLEAN_RUN_OP, async () => {
      if (suction) await callService(this._hass, 'select', 'select_option', { entity_id: suction.id, option: suction.option });
      await callService(this._hass, 'roomba_plus', req.service, req.data);
      return true;
    }, { describeError: e => describeServiceError(this._hass, e) });
    if (ok) {
      // A start that waits for the battery is not a run yet: the header
      // shows the wait (`waiting_start`) and the run when the robot goes.
      if (!waitFor) {
        this.runs.set(entity, {
          entity, names: req.names, startedAt, seenActive: false,
          reportedState: before?.state, reportedChangedAt: before?.last_changed,
        });
        this.advanceRuns();
      }
      this.draft = draftStarted(this.draft, draft.picked);
      // Rooms tapped meanwhile are another run: they stay, and so does the
      // dialog, as does one opened since.
      if (this.draft.picked.length === 0 && this.dialogNo === dialogNo) this.closeDialog(false);
      else this.schedulePlan();
      this.requestUpdate();
    }
  }

  /**
   * R4: move every started run on with its robot's state (active-room-run.ts):
   * it shows from the start until the robot is done, and goes when the robot
   * never started. A quiet Home Assistant sends no update at the deadline, so
   * a timer re-checks then.
   */
  private advanceRuns(): void {
    if (this.runTimer !== null) { clearTimeout(this.runTimer); this.runTimer = null; }
    const now = Date.now();
    let next = Infinity;
    for (const [entity, run] of [...this.runs]) {
      const s = this._hass?.states[entity];
      const r = advanceActiveRoomRun(run, s?.state, now, s?.last_changed);
      if (r) { this.runs.set(entity, r); next = Math.min(next, nextActiveRoomRunDeadline(r)); }
      else this.runs.delete(entity);
    }
    if (next !== Infinity) {
      this.runTimer = setTimeout(() => { this.runTimer = null; this.advanceRuns(); this.requestUpdate(); },
        Math.max(0, Math.min(next - now, 2 ** 31 - 1)));
    }
  }

  /** Repeat the last mission. */
  private async runRepeatLast(): Promise<void> {
    await this.runService('repeat-last', 'button', 'press', { entity_id: (robot(this._hass, this.robotName).id('button', 'repeat_mission') ?? '') });
  }

  /** A vacuum-domain action. "Locate" stays pending 2 s — the beep is the
   *  confirmation, the button should not flicker. */
  private async runVacuumAction(domain: string, service: string, action: string, pulse: boolean): Promise<void> {
    await this.runService(action, domain, service, { entity_id: this.activeRobot }, pulse ? 2000 : undefined);
  }

  getCardSize(): number {
    if (!this.config || !this._hass) return 10;
    const caps = detectCapabilities(this._hass, this.robotName, this.config, this.history.state.firstRecord, this.history.state.firstSummary);
    let size = 4;
    if (caps.hasSmartZones && this.config.show_rooms !== false) size += 3;
    if (this.config.show_health   !== false) size += 2;
    if (this.config.show_schedule !== false) size += 2;
    if (this.config.show_history  !== false) size += 4;
    return size;
  }

  /**
   * Built-in form editor — lets HA render a config UI without a custom editor element.
   * Covers the most commonly changed options; advanced options remain YAML-only.
   */
  static getConfigForm() {
    // B4 (v2.1.0): schema lives in ./config-form.ts (pure, unit-tested).
    // v3.1 (U41): labels and help texts in the user's language.
    return {
      schema: buildConfigFormSchema(),
      computeLabel: (schema: { name: string }) => computeLabel(schema),
      computeHelper: (schema: { name: string }) => computeHelper(schema),
    };
  }

  static getStubConfig(hass?: HomeAssistant) { return stubConfig(hass); }

  /** v3.0 A5: sections dashboards — full width by default, never narrower
   *  than half; height follows the content. */
  getGridOptions(): { columns: number; min_columns: number } {
    return { columns: 12, min_columns: 6 };
  }
}

// v3.1 (B7): loaded twice (a resource listed twice, a cached and a new
// bundle side by side), the second define threw and the whole dashboard
// logged an error; the card list got a second entry.
if (typeof customElements !== 'undefined' && !customElements.get('roomba-plus-card')) {
  customElements.define('roomba-plus-card', RoombaPlusCard);
}

if (typeof window !== 'undefined') {
  const cards = ((window as unknown as Record<string, unknown[]>).customCards ??= []);
  if (!cards.some(c => (c as { type?: string }).type === 'roomba-plus-card')) {
    cards.push({
      type:             'roomba-plus-card',
      name:             'Roomba+ Card',
      description:      'Full-featured card for the roomba_plus integration',
      preview:          true,
      documentationURL: 'https://github.com/johnnyh1975/ha_roomba_plus_card',
    });
  }
}
